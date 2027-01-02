import 'package:flutter/material.dart';

import '../../../core/i18n/i18n_provider.dart';
import '../../../core/theme.dart';
import '../gear_extras.dart';

/// Doplňky s počítadlem (starý vzhled) — výpůjčka výbavy i rezervace motorky
/// ([priceOf] = cena kusu, u motorky „Zdarma“). Prázdná nabídka = nic.
class GearExtrasOld extends StatelessWidget {
  final List<GearExtra> offer;
  final Map<String, int> sel;
  final void Function(GearExtra e, GearExtraSlot slot, int by) onStep;
  final String Function(GearExtra e) priceOf;
  const GearExtrasOld({super.key, required this.offer, required this.sel, required this.onStep, required this.priceOf});

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        for (final e in offer) _row(t(context), e),
      ]);

  Widget _row(AppTranslations tr, GearExtra e) {
    final on = gearExtraCount(e, sel) > 0;
    return Container(
      key: ValueKey('gear-extra-${e.key}'),
      margin: const EdgeInsets.only(bottom: 6),
      padding: const EdgeInsets.fromLTRB(12, 8, 6, 6),
      decoration: BoxDecoration(
        color: on ? MotoGoColors.greenPale : Colors.white,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: on ? MotoGoColors.green : MotoGoColors.g200, width: on ? 2 : 1),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (e.sizes.isNotEmpty) ...[_texts(e), const SizedBox(height: 2)],
        for (final s in e.slots)
          Row(children: [
            Expanded(
              child: e.sizes.isEmpty
                  ? _texts(e)
                  : Text(s.size, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: MotoGoColors.black)),
            ),
            _btn(tr, e, s, -1),
            SizedBox(
              width: 24,
              child: Text('${sel[gearExtraId(e.key, s.size)] ?? 0}',
                  key: ValueKey('gear-extra-qty-${gearExtraId(e.key, s.size)}'),
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w900, color: MotoGoColors.black)),
            ),
            _btn(tr, e, s, 1),
          ]),
      ]),
    );
  }

  Widget _texts(GearExtra e) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(e.label, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: MotoGoColors.black)),
        if (e.desc.isNotEmpty) Text(e.desc, style: const TextStyle(fontSize: 11, color: MotoGoColors.g600)),
        Text(priceOf(e),
            style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: MotoGoColors.greenDarker)),
      ]);

  Widget _btn(AppTranslations tr, GearExtra e, GearExtraSlot s, int by) {
    final ok = by > 0 ? gearExtraCanAdd(e, s, sel) : (sel[gearExtraId(e.key, s.size)] ?? 0) > 0;
    final item = [e.label, s.size].where((x) => x.isNotEmpty).join(' ');
    return IconButton(
      key: ValueKey('gear-extra-${by > 0 ? 'plus' : 'minus'}-${gearExtraId(e.key, s.size)}'),
      onPressed: ok ? () => onStep(e, s, by) : null,
      tooltip: tr.trArgs(by > 0 ? 'groExtraMore' : 'groExtraLess', {'item': item}),
      icon: Icon(by > 0 ? Icons.add_circle_outline : Icons.remove_circle_outline, size: 24),
      color: MotoGoColors.greenDarker,
      disabledColor: MotoGoColors.g200,
    );
  }
}
