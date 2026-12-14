import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/router.dart' show MotoGoBackNav, Routes;
import 'sub_pay.dart';
import 'sub_ui.dart';
import 'subscription_manage_actions.dart';
import 'subscription_models.dart';
import 'subscription_provider.dart';
import 'subscription_routes.dart';

String _d(DateTime? d) => d == null ? '–' : '${d.day}. ${d.month}. ${d.year}';

/// Spravovat předplatné (P3 §1.5 / §2): přehled, čerpání a všechny akce
/// samoobslužně. Funguje i při vypnutém prodeji (P11b §5.9).
class SubscriptionManageScreen extends ConsumerWidget {
  const SubscriptionManageScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tr = t(context);
    final a = ref.watch(mySubscriptionProvider);
    final offer = ref.watch(subscriptionOfferProvider).valueOrNull ?? SubOffer.empty;
    void back() => context.backOr(Routes.profile);
    Future<void> refresh() async {
      ref.invalidate(mySubscriptionProvider);
      await ref.read(mySubscriptionProvider.future);
    }

    final s = a.valueOrNull;
    if (s == null) {
      return SubScaffold(title: tr.tr('subManageTitle'), onBack: back, children: const [
        Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator())),
      ]);
    }
    if (!s.has) {
      return SubScaffold(title: tr.tr('subManageTitle'), onBack: back, onRefresh: refresh, children: [
        SubCard(
          key: const ValueKey('sub-manage-none'),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            SubText.title(tr.tr('subWhy_sub_ended')),
            const SizedBox(height: 4),
            SubText(offer.canBuy ? tr.tr('subManageNoneBuy') : tr.tr('subOfferClosedHow')),
            if (offer.canBuy) ...[
              const SizedBox(height: 12),
              SubPrimaryButton(label: tr.tr('subBtn_buy'), onTap: () => context.push(kSubOfferRoute)),
            ],
          ]),
        ),
      ]);
    }
    final upgrades = [for (final p in offer.plans) if (p.monthlyPrice > s.monthlyPrice && !p.soldOut) p];
    final debt = s.debtOpen > 0 || s.overdueSince != null;
    final actions = <Widget>[
      if (s.canStartNow) SubPrimaryButton(label: tr.tr('subBtn_startNow'), onTap: () => subStartNow(context, ref)),
      if (debt && s.isCard)
        SubPrimaryButton(label: tr.tr('subPayDue'), onTap: () => subManageCard(context, ref, 'pay_due')),
      if (debt && !s.isCard)
        SubPrimaryButton(
            label: tr.tr('subPayDue'), onTap: () => subPayOrder(context, ref, s, 'installments', s.debtOpen)),
      if (s.status == 'defaulted')
        SubSecondaryButton(
            label: tr.tr('subPayRest'),
            onTap: () => s.isCard
                ? subManageCard(context, ref, 'pay_accelerated')
                : subPayOrder(context, ref, s, 'accelerated', s.debtOpen)),
      if (s.canUpgrade)
        for (final p in upgrades)
          SubSecondaryButton(
              label: tr.trArgs('subUpgradeTo', {'plan': p.nameFor(tr.lang)}),
              onTap: () => subUpgrade(context, ref, s, p)),
      if (s.isCard) SubSecondaryButton(label: tr.tr('subUpdateCard'), onTap: () => subManageCard(context, ref, 'portal')),
      if (s.isAnnual && !s.isCard && s.isActive && s.renewalPaidAt == null) ...[
        SubSecondaryButton(
            label: tr.tr('subPayNextYear'), onTap: () => subPayOrder(context, ref, s, 'renewal', s.pricePeriod)),
        SubSecondaryButton(
            label: tr.tr('subSwitchMonthly'), onTap: () => subManageCard(context, ref, 'switch_to_monthly')),
      ],
      if (s.canWithdraw)
        SubSecondaryButton(
            key: const ValueKey('sub-withdraw'),
            label: tr.trArgs('subWithdrawBtn', {'date': _d(s.withdrawalUntil)}),
            onTap: () => subWithdraw(context, ref)),
      SubSecondaryButton(
          label: tr.tr('subBtn_web'), onTap: () => subOpenUrl(subWebUrl(context, kSubWebManagePath))),
    ];
    return SubScaffold(
      title: tr.tr('subManageTitle'),
      onBack: back,
      onRefresh: refresh,
      children: [
        SubCard(
          key: const ValueKey('sub-manage-status'),
          highlight: s.isActive,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            SubText.big(s.planName),
            SubText.meta('${tr.tr('subStatus_${_statusKey(s.status)}')} · ${s.number ?? ''}'),
            const SizedBox(height: 8),
            SubRow(tr.tr('subPeriod'), '${_d(s.startsAt)} – ${_d(s.endsAt)}'),
            SubRow(tr.tr('subPrice'),
                s.isAnnual ? tr.trArgs('subPerYear', {'price': Money.czk(s.pricePeriod)}) : tr.trArgs('subPerMonth', {'price': Money.czk(s.monthlyPrice)})),
            SubRow(tr.tr('subPaidUntil'), _d(s.paidUntil)),
            if (s.nextInstallmentDate != null) SubRow(tr.tr('subNextInstallment'), _d(s.nextInstallmentDate)),
            if (s.usableFrom != null) SubRow(tr.tr('subUsableFrom'), _d(s.usableFrom)),
            if (s.nextPossible != null) SubRow(tr.tr('subNextPossible'), _d(s.nextPossible)),
            if (debt) SubRow(tr.tr('subDebt'), Money.czk(s.debtOpen)),
            SubRow(tr.tr('subRides'), '${s.ridesPeriod}'),
            SubRow(tr.tr('subListValue'), Money.czk(s.listValuePeriod)),
          ]),
        ),
        if (s.isActive || s.isSuspended)
          SubCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              SwitchListTile(
                key: const ValueKey('sub-autorenew'),
                contentPadding: EdgeInsets.zero,
                value: s.autoRenew,
                onChanged: (v) => subSetAutoRenew(context, ref, v),
                title: SubText.title(tr.tr('subAutoRenew')),
                subtitle: SubText.meta(s.willRenew && s.renewalChargeDate != null
                    ? tr.trArgs('subRenewOn', {'date': _d(s.renewalChargeDate), 'price': Money.czk(s.pricePeriod)})
                    : tr.tr('subRenewOff')),
              ),
              if (s.canChangeNextPlan && offer.plans.isNotEmpty) ...[
                const SizedBox(height: 4),
                SubText.meta(tr.tr('subNextPlanTitle')),
                const SizedBox(height: 6),
                SubChoice<String>(
                  options: {for (final p in offer.plans) p.code: p.nameFor(tr.lang)},
                  value: s.nextPlanCode ?? s.planCode ?? '',
                  onChanged: (v) => subSetNextPlan(context, ref, v),
                ),
              ],
            ]),
          ),
        for (final w in actions) w,
        SubSecondaryButton(label: tr.tr('subBtn_myReservations'), onTap: () => context.go(Routes.reservations)),
      ],
    );
  }

  static String _statusKey(String s) =>
      const {'active', 'pending', 'suspended', 'defaulted', 'ended', 'cancelled', 'withdrawn'}.contains(s) ? s : 'other';
}
