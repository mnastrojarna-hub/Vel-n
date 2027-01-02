import 'package:flutter/material.dart';

import '../../../core/v2/tokens/mg_colors.dart';
import '../../../core/v2/tokens/mg_space.dart';
import '../../../core/v2/tokens/mg_type.dart';
import '../../../core/v2/widgets/mg_word_fit.dart';
import '../../booking/v2/booking_v2_parts.dart' show bkNbAmounts;
import '../../shop/v2/qty_stepper_v2.dart';
import '../gear_extras.dart';

/// v2 vzhled doplňků s počítadlem (stejný obsah jako `GearExtrasOld`):
/// název, popis, cena kusu a − / + pro každou velikost.
class GearExtrasV2 extends StatelessWidget {
  final List<GearExtra> offer;
  final Map<String, int> sel;
  final void Function(GearExtra e, GearExtraSlot slot, int by) onStep;
  final String Function(GearExtra e) priceOf;

  /// U motorky (rezervace, úprava) vypadají karty jako sousední řádky doplňků
  /// (`BookingExtraRowV2`), v objednávce výbavy jako karty kusů.
  final bool moto;
  const GearExtrasV2({
    super.key,
    required this.offer,
    required this.sel,
    required this.onStep,
    required this.priceOf,
    this.moto = false,
  });

  @override
  Widget build(BuildContext context) =>
      Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [for (final e in offer) _card(e)]);

  Widget _card(GearExtra e) {
    final on = gearExtraCount(e, sel) > 0;
    return Container(
      key: ValueKey('gear-extra-${e.key}'),
      margin: EdgeInsets.only(bottom: moto ? 8 : 6),
      padding: const EdgeInsets.fromLTRB(12, 8, 8, 8),
      decoration: BoxDecoration(
        color: on || moto ? MgColors.surface : MgColors.well,
        borderRadius: BorderRadius.circular(MgRadius.button),
        border: Border.all(color: on ? (moto ? MgColors.tintOkBorder : MgColors.ink) : MgColors.line, width: on ? 1.5 : 1),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (e.sizes.isNotEmpty) ...[_texts(e), const SizedBox(height: 6)],
        for (final (i, s) in e.slots.indexed) ...[
          if (i > 0) const SizedBox(height: 6),
          Row(children: [
            Expanded(
              child: e.sizes.isEmpty
                  ? _texts(e)
                  : Text(s.size, style: MgType.small.copyWith(fontWeight: FontWeight.w800, color: MgColors.ink)),
            ),
            const SizedBox(width: 8),
            _stepper(e, s),
          ]),
        ],
      ]),
    );
  }

  Widget _texts(GearExtra e) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        MgWordFit(child: Text(e.label, style: MgType.body.copyWith(fontWeight: FontWeight.w800, color: MgColors.ink))),
        if (e.desc.isNotEmpty) Text(e.desc, style: MgType.small.copyWith(color: MgColors.lead)),
        Text(bkNbAmounts(priceOf(e)),
            style: MgType.tab(MgType.small.copyWith(fontWeight: FontWeight.w800, color: moto ? MgColors.price : MgColors.link))),
      ]);

  Widget _stepper(GearExtra e, GearExtraSlot s) {
    final id = gearExtraId(e.key, s.size);
    final q = sel[id] ?? 0;
    return Semantics(
      container: true,
      label: [e.label, s.size].where((x) => x.isNotEmpty).join(' '),
      child: QtyStepperV2(
        key: ValueKey('gear-extra-step-$id'),
        qty: q,
        onMinus: q > 0 ? () => onStep(e, s, -1) : null,
        onPlus: gearExtraCanAdd(e, s, sel) ? () => onStep(e, s, 1) : null,
      ),
    );
  }
}
