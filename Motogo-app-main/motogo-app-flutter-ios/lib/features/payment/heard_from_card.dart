import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/i18n/i18n_provider.dart';
import '../../core/supabase_client.dart';
import '../../core/theme.dart';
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
/// Odkud karta bere odpovědi serveru (testy ho nahrazují).
final heardFromApiProvider = Provider<HeardFromApi>((_) => const HeardFromApi());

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
/// Patří na KAŽDOU děkovací obrazovku rezervace (motorka i jen výbava).
class HeardFromCard extends StatefulWidget {
  final String? bookingId;
  final EdgeInsetsGeometry padding;
  final HeardFromApi api;

  /// true = karta leží na tmavé stránce (starý vzhled potvrzení motorky);
  /// jinak světlá karta (nový vzhled, starý vzhled potvrzení výbavy).
  final bool onDark;

  /// Kdy se zeptat znovu, když server řekne „neptat se“ — platba se u něj
  /// může potvrdit o chvíli později než v appce.
  final List<Duration> retry;
  const HeardFromCard({
    super.key,
    required this.bookingId,
    this.padding = EdgeInsets.zero,
    this.api = const HeardFromApi(),
    this.onDark = false,
    this.retry = const [Duration(seconds: 3), Duration(seconds: 8), Duration(seconds: 20)],
  });

  @override
  State<HeardFromCard> createState() => _HeardFromCardState();
}

class _HeardFromCardState extends State<HeardFromCard> {
  List<String>? _opts;
  bool _busy = false, _done = false, _other = false;
  final _note = TextEditingController();
  Timer? _again;
  int _tries = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _again?.cancel();
    _note.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final id = widget.bookingId;
    if (id == null || id.isEmpty) return;
    try {
      final o = await widget.api.ask(id);
      if (!mounted) return;
      if (o == null) {
        if (_tries < widget.retry.length) _again = Timer(widget.retry[_tries++], _load);
      } else if (o.isNotEmpty) {
        setState(() => _opts = o);
      }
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
    final light = !widget.onDark;
    final fg = light ? MgColors.ink : Colors.white;
    final sub = light ? MgColors.meta : Colors.white.withValues(alpha: 0.7);
    final line = light ? MgColors.line : Colors.white.withValues(alpha: 0.25);
    final fill = light ? MgColors.well : Colors.white.withValues(alpha: 0.08);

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
          color: light ? MgColors.surface : Colors.white.withValues(alpha: 0.06),
          borderRadius: BorderRadius.circular(MgRadius.card),
          border: Border.all(color: line),
          boxShadow: light ? MgShadows.card : null,
        ),
        child: body,
      ),
    );
  }
}
