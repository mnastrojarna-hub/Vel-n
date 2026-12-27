import 'package:flutter/material.dart';

import '../../core/i18n/i18n_provider.dart';
import '../../core/supabase_client.dart';
import '../../core/theme.dart';
import '../../core/v2/flag/v2_scope.dart';
import '../../core/v2/tokens/mg_colors.dart';
import '../../core/v2/tokens/mg_shadows.dart';
import '../../core/v2/tokens/mg_space.dart';
import '../../core/v2/tokens/mg_type.dart';

/// Odpovědi, ke kterým má appka text (`heardO_<kód>`); jiný kód ze serveru
/// se nezobrazí.
const kHeardCodes = <String>{
  'google', 'seznam', 'facebook', 'instagram', 'tiktok', 'youtube', 'ai', 'doporuceni', 'doslech',
  'nazivo', 'poukaz', 'kudyznudy', 'motoweb', 'jiny_web', 'radio', 'tisk', 'jinde',
};

/// Server otázky „Odkud o nás víš?“ (v testech se nahrazuje).
class HeardFromApi {
  const HeardFromApi();

  /// Nabízené odpovědi, nebo null = neptat se (zákazník už odpověděl, má
  /// starší rezervaci, rezervace není zaplacená, nebo databáze otázku
  /// ještě neumí).
  Future<List<String>?> ask(String bookingId) async {
    final r = await MotoGoSupabase.client.rpc('heard_from_ask', params: {'p_booking_id': bookingId});
    if (r is! Map || r['ask'] != true || r['options'] is! List) return null;
    return [for (final c in r['options'] as List) if (c is String && kHeardCodes.contains(c)) c];
  }

  Future<bool> answer(String bookingId, String code, String? note) async {
    final r = await MotoGoSupabase.client.rpc('heard_from_answer',
        params: {'p_booking_id': bookingId, 'p_source': code, 'p_note': note, 'p_channel': 'app'});
    return r is Map && r['success'] == true;
  }
}

/// Karta „Odkud o nás víš?“ na obrazovce po zaplacení (rozhodnutí majitele
/// 2026-12-27). Ukáže se JEN novému zákazníkovi po zaplacení první
/// rezervace — rozhoduje server; do té doby a při jakékoli chybě nezabírá
/// žádné místo. Jedno klepnutí = odpověď; „Jinde“ nabídne krátký text.
class HeardFromCard extends StatefulWidget {
  final String? bookingId;
  final EdgeInsetsGeometry padding;
  final HeardFromApi api;
  const HeardFromCard({super.key, required this.bookingId, this.padding = EdgeInsets.zero, this.api = const HeardFromApi()});

  @override
  State<HeardFromCard> createState() => _HeardFromCardState();
}

class _HeardFromCardState extends State<HeardFromCard> {
  List<String>? _opts;
  bool _busy = false, _done = false, _other = false;
  final _note = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final id = widget.bookingId;
    if (id == null || id.isEmpty) return;
    try {
      final o = await widget.api.ask(id);
      if (mounted && o != null && o.isNotEmpty) setState(() => _opts = o);
    } catch (_) {
      // Otázka je navíc — chyba ani chybějící databázová část nesmí
      // potvrzení rezervace nijak změnit.
    }
  }

  Future<void> _send(String code) async {
    if (_busy) return;
    setState(() => _busy = true);
    var ok = false;
    try {
      ok = await widget.api.answer(widget.bookingId!, code, code == 'jinde' ? _note.text.trim() : null);
    } catch (_) {}
    if (!mounted) return;
    // Nejde uložit → kartu schovat, zákazníka nezdržovat.
    setState(() {
      _busy = false;
      if (ok) {
        _done = true;
      } else {
        _opts = null;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final opts = _opts;
    if (opts == null) return const SizedBox.shrink();
    final tr = t(context);
    final v2 = MgV2.on(context);
    final fg = v2 ? MgColors.ink : Colors.white;
    final sub = v2 ? MgColors.meta : Colors.white.withValues(alpha: 0.7);
    final line = v2 ? MgColors.line : Colors.white.withValues(alpha: 0.25);
    final fill = v2 ? MgColors.well : Colors.white.withValues(alpha: 0.08);

    Widget pill(String label, VoidCallback? onTap, {bool on = false, Key? key}) => Material(
          key: key,
          color: on ? MotoGoColors.green : fill,
          shape: StadiumBorder(side: BorderSide(color: on ? MotoGoColors.green : line)),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: _busy ? null : onTap,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 44),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                child: Text(label,
                    textAlign: TextAlign.center,
                    style: MgType.body.copyWith(color: on ? MgColors.onNeon : fg, fontWeight: FontWeight.w700, height: 1.25)),
              ),
            ),
          ),
        );

    final body = _done
        ? Column(mainAxisSize: MainAxisSize.min, children: [
            Text(tr.tr('heardThanks'), textAlign: TextAlign.center, style: MgType.title.copyWith(color: fg)),
            TextButton(
              key: const ValueKey('heard-change'),
              onPressed: () => setState(() {
                _done = false;
                _other = false;
              }),
              child: Text(tr.tr('heardChange'),
                  style: MgType.small.copyWith(color: sub, decoration: TextDecoration.underline, decorationColor: sub)),
            ),
          ])
        : Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(tr.tr('heardTitle'), textAlign: TextAlign.center, style: MgType.section.copyWith(color: fg)),
            const SizedBox(height: 2),
            Text(tr.tr('heardHint'), textAlign: TextAlign.center, style: MgType.small.copyWith(color: sub)),
            const SizedBox(height: MgSpace.s12),
            Wrap(alignment: WrapAlignment.center, spacing: 8, runSpacing: 8, children: [
              for (final c in opts)
                pill(tr.tr('heardO_$c'), c == 'jinde' ? () => setState(() => _other = true) : () => _send(c),
                    on: c == 'jinde' && _other, key: ValueKey('heard-$c')),
            ]),
            if (_other) ...[
              const SizedBox(height: MgSpace.s12),
              TextField(
                key: const ValueKey('heard-note'),
                controller: _note,
                maxLength: 120,
                autofocus: true,
                textInputAction: TextInputAction.send,
                onSubmitted: (_) => _send('jinde'),
                style: MgType.body.copyWith(color: fg),
                cursorColor: fg,
                decoration: InputDecoration(
                  hintText: tr.tr('heardOther'),
                  hintStyle: MgType.body.copyWith(color: sub),
                  counterText: '',
                  isDense: true,
                  filled: true,
                  fillColor: fill,
                  contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                  enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(MgRadius.button), borderSide: BorderSide(color: line)),
                  focusedBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(MgRadius.button), borderSide: const BorderSide(color: MotoGoColors.green, width: 2)),
                ),
              ),
              const SizedBox(height: MgSpace.s8),
              Center(child: pill(tr.tr('heardSend'), () => _send('jinde'), on: true, key: const ValueKey('heard-send'))),
            ],
          ]);

    return Padding(
      padding: widget.padding,
      child: Container(
        padding: const EdgeInsets.all(MgSpace.card),
        decoration: BoxDecoration(
          color: v2 ? MgColors.surface : Colors.white.withValues(alpha: 0.06),
          borderRadius: BorderRadius.circular(MgRadius.card),
          border: Border.all(color: line),
          boxShadow: v2 ? MgShadows.card : null,
        ),
        child: body,
      ),
    );
  }
}
