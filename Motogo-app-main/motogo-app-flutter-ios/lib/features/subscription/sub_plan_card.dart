import 'package:flutter/material.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/v2/icons/mg_icon.dart';
import '../../core/v2/tokens/mg_colors.dart';
import '../../core/v2/tokens/mg_type.dart';
import 'sub_premium.dart';
import 'sub_terms_text.dart';
import 'subscription_models.dart';
import 'subscription_offer_screen.dart' show subDaysLabel, subDeliveryLabel;

/// Karta tarifu: výběr klepnutím (zelený rámeček + kroužek), cena podle
/// zvolené úhrady, roční úspora, pět hlavních parametrů s ikonami,
/// doporučený tarif se štítkem, vyprodaný tlumeně a bez výběru.
class SubPlanCard extends StatelessWidget {
  final SubPlan plan;
  final String billing;
  final bool selected;
  final bool recommended;
  final VoidCallback? onSelect;
  const SubPlanCard(
      {super.key, required this.plan, required this.billing, required this.selected, this.recommended = false, this.onSelect});

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final annual = billing == 'annual';
    final price = annual ? plan.annualPrice : plan.monthlyPrice;
    final on = selected && !plan.soldOut;
    final card = AnimatedContainer(
      duration: const Duration(milliseconds: 200),
      decoration: BoxDecoration(
        color: MgColors.surface,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: on ? MgColors.neonLo : MgColors.line, width: on ? 2.5 : 1),
        gradient: recommended && !plan.soldOut
            ? const LinearGradient(
                begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [MgColors.offerA, MgColors.surface], stops: [0, 0.45])
            : null,
        boxShadow: on ? [BoxShadow(color: MgColors.neonA(0.28), blurRadius: 18, offset: const Offset(0, 6))] : null,
      ),
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          _Radio(on: on, disabled: plan.soldOut),
          const SizedBox(width: 10),
          Expanded(
            child: Text(plan.nameFor(tr.lang),
                style: MgType.h3.copyWith(color: MgColors.ink, letterSpacing: 0.5), overflow: TextOverflow.ellipsis),
          ),
          if (plan.soldOut)
            SubBadge(tr.tr('subSoldOutBadge'), muted: true)
          else if (recommended)
            SubBadge(tr.tr('subRecommended'), neon: true),
        ]),
        const SizedBox(height: 10),
        Wrap(crossAxisAlignment: WrapCrossAlignment.end, spacing: 6, children: [
          Text(Money.czk(price), style: MgType.tab(MgType.display.copyWith(fontSize: 30, color: MgColors.ink))),
          Padding(
            padding: const EdgeInsets.only(bottom: 3),
            child: Text(tr.tr(annual ? 'subPerYearSfx' : 'subPerMonthSfx'), style: MgType.body.copyWith(color: MgColors.meta)),
          ),
        ]),
        if (annual && plan.annualSaving > 0) ...[
          const SizedBox(height: 8),
          Align(
            alignment: Alignment.centerLeft,
            child: SubBadge(tr.trArgs('subAnnualSaving', {'price': Money.czk(plan.annualSaving)}), caps: false),
          ),
        ] else if (!annual && plan.annualPrice > 0 && plan.annualSaving > 0) ...[
          const SizedBox(height: 4),
          Text(
              tr.trArgs('subOrAnnual',
                  {'price': Money.czk(plan.annualPrice), 'saving': Money.czk(plan.annualSaving)}),
              style: MgType.small.copyWith(color: MgColors.link)),
        ],
        const Padding(padding: EdgeInsets.symmetric(vertical: 10), child: Divider(height: 1, color: MgColors.line)),
        SubParamLine(icon: MgIcons.calendarCheck, label: tr.tr('subParamMaxDays'), value: subDaysLabel(tr, plan.maxRentalDays)),
        SubParamLine(icon: MgIcons.pause, label: tr.tr('subParamPause'), value: subDaysLabel(tr, plan.pauseDays)),
        SubParamLine(icon: MgIcons.list, label: tr.tr('subParamFuture'), value: '${plan.maxFutureBookings}'),
        SubParamLine(icon: MgIcons.pin, label: tr.tr('subParamBranches'), value: tr.tr(subBranchesKey(plan.staffedBranches))),
        SubParamLine(icon: MgIcons.truck, label: tr.tr('subParamDelivery'), value: subDeliveryLabel(tr, plan)),
        if (plan.soldOut) ...[
          const SizedBox(height: 6),
          Text(tr.tr('subSoldOut'), style: MgType.small.copyWith(color: MgColors.meta)),
        ],
      ]),
    );
    return Semantics(
      selected: on,
      button: onSelect != null,
      child: Opacity(
        opacity: plan.soldOut ? 0.6 : 1,
        child: GestureDetector(
          key: ValueKey('sub-plan-${plan.code}'),
          behavior: HitTestBehavior.opaque,
          onTap: plan.soldOut ? null : onSelect,
          child: card,
        ),
      ),
    );
  }
}

class _Radio extends StatelessWidget {
  final bool on;
  final bool disabled;
  const _Radio({required this.on, required this.disabled});

  @override
  Widget build(BuildContext context) => AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        width: 24,
        height: 24,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: on ? MgColors.neon : MgColors.surface,
          border: Border.all(color: on ? MgColors.neonLo : (disabled ? MgColors.line : MgColors.lineInput), width: 2),
        ),
        child: on ? const MgIcon(MgIcons.check, size: 14, stroke: 3, color: MgColors.onNeon) : null,
      );
}

/// Tarify vedle sebe (kompaktní tabulka, doporučený sloupec zvýrazněný).
class SubCompareTable extends StatelessWidget {
  final List<SubPlan> plans;
  final String? recommended;
  const SubCompareTable({super.key, required this.plans, this.recommended});

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final rows = <(String, String Function(SubPlan))>[
      (tr.tr('subCmpPriceMonth'), (p) => Money.czk(p.monthlyPrice)),
      (tr.tr('subParamMaxDays'), (p) => subDaysLabel(tr, p.maxRentalDays)),
      (tr.tr('subParamPause'), (p) => subDaysLabel(tr, p.pauseDays)),
      (tr.tr('subParamFuture'), (p) => '${p.maxFutureBookings}'),
      (tr.tr('subParamBranches'), (p) => tr.tr(p.staffedBranches ? 'subCmpStaffed' : 'subCmpSelf')),
      (tr.tr('subParamDelivery'), (p) => tr.trArgs('subKmRate', {'rate': p.deliveryKmRate})),
    ];
    // Popisek parametru má celý řádek (dlouhá slova v 8 jazycích se nelámou
    // uprostřed), hodnoty tarifů pod ním ve sloupcích; hodnota se nikdy
    // nezalomí uprostřed slova — raději se zmenší.
    Widget cell(SubPlan p, String s, {bool head = false}) => Expanded(
          child: Container(
            color: p.code == recommended ? MgColors.neonA(0.12) : null,
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 8),
            alignment: Alignment.center,
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(s,
                  maxLines: 1,
                  style: (head ? MgType.meta.copyWith(letterSpacing: 0.4) : MgType.small)
                      .copyWith(fontWeight: FontWeight.w800, color: MgColors.ink)),
            ),
          ),
        );

    return Column(
      key: const ValueKey('sub-compare'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(children: [for (final p in plans) cell(p, p.nameFor(tr.lang), head: true)]),
        for (final r in rows) ...[
          const Divider(height: 1, thickness: 1, color: MgColors.line),
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 9, 4, 0),
            child: Text(r.$1, style: MgType.small.copyWith(fontWeight: FontWeight.w600, color: MgColors.meta)),
          ),
          Row(children: [for (final p in plans) cell(p, r.$2(p))]),
        ],
      ],
    );
  }
}
