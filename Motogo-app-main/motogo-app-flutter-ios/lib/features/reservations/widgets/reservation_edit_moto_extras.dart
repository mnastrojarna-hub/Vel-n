import 'dart:async';

import 'package:flutter/foundation.dart' show mapEquals;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/i18n/i18n_provider.dart';
import '../../../core/theme.dart';
import '../../../core/v2/flag/v2_scope.dart';
import '../../../core/v2/icons/mg_icon.dart';
import '../../../core/v2/tokens/mg_colors.dart';
import '../../../core/v2/tokens/mg_type.dart';
import '../../../core/v2/widgets/mg_word_fit.dart';
import '../../gear_rental/gear_extras.dart';
import '../../gear_rental/gear_quote.dart' show gearIso;
import '../../gear_rental/v2/gear_extras_v2.dart';
import '../../gear_rental/widgets/gear_extras_old.dart';
import '../reservation_provider.dart';
import 'reservation_edit_widgets.dart';

/// Doplňky zdarma v ÚPRAVĚ rezervace motorky (oba vzhledy, jako web). Jsou
/// zdarma a s cenou ani termínem nesouvisí, proto se ukládají samy hned po
/// klepnutí — nečekají na „Uložit změny“ a výběr se nemůže ztratit. Prázdná
/// nabídka (samoobslužná pobočka, nic volného, server bez RPC) = nic.
class EditMotoExtras extends ConsumerStatefulWidget {
  final String bookingId;
  final String motoId;

  /// Uložený termín rezervace — podle něj server hlídá volné kusy.
  final DateTime start;
  final DateTime end;
  final Map<String, int> initial;

  /// Výběr hned po klepnutí (obrazovka ho drží při přepnutí záložky).
  final ValueChanged<Map<String, int>> onChanged;

  /// Jen pro testy.
  final GearExtrasRpc? rpc;
  const EditMotoExtras({
    super.key,
    required this.bookingId,
    required this.motoId,
    required this.start,
    required this.end,
    required this.initial,
    required this.onChanged,
    this.rpc,
  });

  @override
  ConsumerState<EditMotoExtras> createState() => _EditMotoExtrasState();
}

enum _Note { none, saving, saved, gone, failed }

class _EditMotoExtrasState extends ConsumerState<EditMotoExtras> {
  late Map<String, int> _sel = widget.initial;

  /// Co je opravdu uložené na serveru.
  late Map<String, int> _saved = widget.initial;
  _Note _note = _Note.none;
  Timer? _timer;
  bool _busy = false;
  late ProviderContainer _box;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _box = ProviderScope.containerOf(context, listen: false);
  }

  @override
  void dispose() {
    _timer?.cancel();
    // Odchod z obrazovky hned po klepnutí: výběr se přesto uloží.
    if (!_busy && !mapEquals(_sel, _saved)) unawaited(_flush());
    super.dispose();
  }

  void _step(List<GearExtra> offer, GearExtra e, GearExtraSlot s, int by) {
    final next = gearExtraStep(e, s, gearExtraPrune(offer, _sel), by);
    if (mapEquals(next, _sel)) return;
    setState(() {
      _sel = next;
      _note = _Note.saving;
    });
    widget.onChanged(next);
    _timer?.cancel();
    _timer = Timer(const Duration(milliseconds: 600), _flush);
  }

  /// Zapíše poslední výběr; klepnutí během zápisu se dopíše hned po něm.
  Future<void> _flush() async {
    if (_busy) return;
    _busy = true;
    var note = _Note.saved;
    while (!mapEquals(_sel, _saved)) {
      final want = _sel;
      final r = await updateMotoGearExtras(widget.bookingId, want, rpc: widget.rpc);
      if (r == null) {
        // Nezapsalo se: vrátit na to, co server opravdu má.
        _sel = _saved;
        note = _Note.failed;
        break;
      }
      _saved = r;
      if (mapEquals(_sel, want)) _sel = r;
      note = mapEquals(r, want) ? _Note.saved : _Note.gone;
    }
    _busy = false;
    widget.onChanged(_sel);
    _box.invalidate(reservationByIdProvider(widget.bookingId));
    if (note == _Note.gone) _box.invalidate(motoGearExtrasProvider);
    if (mounted) setState(() => _note = note);
  }

  @override
  Widget build(BuildContext context) {
    final offer = ref
            .watch(motoGearExtrasProvider((
              motoId: widget.motoId,
              start: gearIso(widget.start),
              end: gearIso(widget.end),
              exclude: widget.bookingId,
            )))
            .valueOrNull ??
        const <GearExtra>[];
    if (offer.isEmpty) return const SizedBox.shrink();
    final tr = t(context);
    final v2 = MgV2.on(context);
    void step(GearExtra e, GearExtraSlot s, int by) => _step(offer, e, s, by);
    String free(GearExtra _) => tr.tr('gearFree');
    final text = switch (_note) {
      _Note.none || _Note.saving => tr.tr('motoExtrasHint'),
      _Note.saved => tr.tr('saved'),
      _Note.gone => tr.tr('motoExtrasGone'),
      _Note.failed => tr.tr('tryAgainPlease'),
    };
    final bad = _note == _Note.gone || _note == _Note.failed;
    final ok = _note == _Note.saved;
    return EditCard(
      child: Column(
        key: const ValueKey('edit-moto-extras'),
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: v2
            ? [
                // Hlavička jako u sousední karty „Doplňky“ (EditAddonsV2).
                Row(children: [
                  const MgIcon(MgIcons.bag, size: 18, color: MgColors.link),
                  const SizedBox(width: 8),
                  Expanded(
                    child: MgWordFit(
                        child: Text(tr.tr('motoExtrasTitle').toUpperCase(), style: MgType.eyebrow.copyWith(color: MgColors.ink))),
                  ),
                ]),
                const SizedBox(height: 10),
                Semantics(
                  liveRegion: true,
                  child: Text(text,
                      style: MgType.small.copyWith(
                          color: bad ? MgColors.warn : (ok ? MgColors.onTintOk : MgColors.lead),
                          fontWeight: bad || ok ? FontWeight.w800 : null)),
                ),
                const SizedBox(height: 8),
                GearExtrasV2(offer: offer, sel: _sel, onStep: step, priceOf: free, moto: true),
              ]
            : [
                Row(children: [
                  const Icon(Icons.backpack, size: 16, color: MotoGoColors.greenDark),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(tr.tr('motoExtrasTitle').toUpperCase(),
                        style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: MotoGoColors.black)),
                  ),
                ]),
                const SizedBox(height: 6),
                Text(text,
                    style: TextStyle(
                        fontSize: 11,
                        fontWeight: bad || ok ? FontWeight.w700 : FontWeight.w400,
                        color: bad ? MotoGoColors.red : MotoGoColors.greenDarker)),
                const SizedBox(height: 8),
                GearExtrasOld(offer: offer, sel: _sel, onStep: step, priceOf: free),
              ],
      ),
    );
  }
}
