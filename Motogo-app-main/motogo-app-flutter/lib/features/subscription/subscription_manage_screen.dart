import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/router.dart' show MotoGoBackNav, Routes;
import 'sub_company_card.dart';
import 'sub_discount_section.dart';
import 'sub_info_blocks.dart';
import 'sub_pay.dart';
import 'sub_pending.dart';
import 'sub_ui.dart';
import 'subscription_manage_actions.dart';
import 'subscription_manage_none.dart';
import 'subscription_manage_parts.dart';
import 'subscription_models.dart';
import 'subscription_provider.dart';

/// Spravovat předplatné (P3 §1.5 / §2, P13): přehled, čerpání a všechny akce
/// samoobslužně. Funguje i při vypnutém prodeji (P11b §5.9). Stav se čte
/// VŽDY ze serveru (po návratu do appky znovu) — nedokončená platba, zabitá
/// appka i platba z jiného zařízení se ukážou tak, jak je server vidí.
class SubscriptionManageScreen extends ConsumerWidget {
  const SubscriptionManageScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tr = t(context);
    final a = ref.watch(mySubscriptionProvider);
    final offer = ref.watch(subscriptionOfferProvider).valueOrNull ?? SubOffer.empty;
    final busy = ref.watch(subBusyProvider);
    void back() => context.backOr(Routes.profile);
    Future<void> refresh() async {
      ref.invalidate(mySubscriptionProvider);
      ref.invalidate(subscriptionOfferProvider);
      try {
        await ref.read(mySubscriptionProvider.future);
      } catch (_) {/* chybu ukáže obrazovka sama */}
    }

    final s = a.valueOrNull;
    if (s == null) {
      return SubScaffold(title: tr.tr('subManageTitle'), onBack: back, onRefresh: refresh, children: [
        if (a.isLoading)
          const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()))
        else
          SubCard(
            key: const ValueKey('sub-manage-error'),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              SubText.title(tr.tr('subWhy_unavailable')),
              const SizedBox(height: 4),
              SubText(tr.tr('subHow_unavailable')),
              const SizedBox(height: 12),
              SubPrimaryButton(label: tr.tr('subBtn_retry'), onTap: refresh),
            ]),
          ),
      ]);
    }
    if (!s.has) {
      return SubScaffold(title: tr.tr('subManageTitle'), onBack: back, onRefresh: refresh, children: [
        if (busy) const LinearProgressIndicator(key: ValueKey('sub-manage-busy'), minHeight: 3),
        IgnorePointer(ignoring: busy, child: SubManageNone(s: s, canBuy: offer.canBuy)),
        SubSecondaryButton(label: tr.tr('subBtn_myReservations'), onTap: () => context.go(Routes.reservations)),
      ]);
    }
    return SubScaffold(
      title: tr.tr('subManageTitle'),
      onBack: back,
      onRefresh: refresh,
      children: [
        if (busy) const LinearProgressIndicator(key: ValueKey('sub-manage-busy'), minHeight: 3),
        // Karta už není připojená (P13 FK1) — nahoře, ať ji nejde přehlédnout.
        if (s.needsCard) IgnorePointer(ignoring: busy, child: SubNeedsCardCard(s: s)),
        if (s.adminSuspended) const SubAdminSuspendedCard(),
        // Nezaplacená objednávka: nahoře, co je objednané a jak dokončit.
        if (s.isPending) SubManagePending(s: s, offer: offer),
        SubCard(
          key: const ValueKey('sub-manage-status'),
          highlight: s.isActive,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            SubText.big(s.planName),
            SubText.meta(
                '${tr.tr(s.adminSuspended ? 'subAdminSuspStatus' : 'subStatus_${subStatusKey(s.status)}')} · ${s.number ?? ''}'),
            const SizedBox(height: 8),
            // Nezaplacené předplatné ještě nemá období ani čerpání (jen „–“).
            if (!s.isPending || s.startsAt != null) SubRow(tr.tr('subPeriod'), '${subDate(s.startsAt)} – ${subDate(s.endsAt)}'),
            SubRow(
                tr.tr('subPrice'),
                s.isAnnual
                    ? tr.trArgs('subPerYear', {'price': Money.czk(s.pricePeriod)})
                    : tr.trArgs('subPerMonth', {'price': Money.czk(s.monthlyPrice)})),
            if (!s.isPending || s.paidUntil != null) SubRow(tr.tr('subPaidUntil'), subDate(s.paidUntil)),
            // Skutečná příští splátka (po slevě z kódu) — `next_installment_amount`.
            if (s.nextInstallmentDate != null)
              SubRow(
                  tr.tr('subNextInstallment'),
                  s.nextInstallmentAmount == null
                      ? subDate(s.nextInstallmentDate)
                      : '${subDate(s.nextInstallmentDate)} · ${Money.czk(s.nextInstallmentAmount!)}'),
            if (s.discount case final SubMyDiscount d when d.label.isNotEmpty) SubMyDiscountLines(d),
            if (s.usableFrom != null) SubRow(tr.tr('subUsableFrom'), subDate(s.usableFrom)),
            if (s.nextPossible != null) SubRow(tr.tr('subNextPossible'), subDate(s.nextPossible)),
            if (s.hasDebt) SubRow(tr.tr('subDebt'), Money.czk(s.debtOpen)),
            if (!s.isPending) ...[
              SubRow(tr.tr('subRides'), '${s.ridesPeriod}'),
              SubRow(tr.tr('subListValue'), Money.czk(s.listValuePeriod)),
            ],
            if (s.switchedMonthly) ...[
              const SizedBox(height: 6),
              SubText.meta(tr.tr('subSwitchedNote'), key: const ValueKey('sub-switched-note')),
            ],
            if (s.hasDebt) ...[
              const SizedBox(height: 6),
              SubText.meta(tr.tr('subDebtNote')),
            ],
          ]),
        ),
        if (s.revivedRecently()) SubManageRevived(s: s),
        if (s.freeCancel && s.isActive) const SubFreeCancelCard(),
        if (s.isActive || s.isSuspended)
          SubCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              SwitchListTile(
                key: const ValueKey('sub-autorenew'),
                contentPadding: EdgeInsets.zero,
                value: s.autoRenew,
                onChanged: busy ? null : (v) => subSetAutoRenew(context, ref, v),
                title: SubText.title(tr.tr('subAutoRenew')),
                subtitle: SubText.meta(s.willRenew && s.renewalChargeDate != null
                    ? tr.trArgs('subRenewOn', {'date': subDate(s.renewalChargeDate), 'price': Money.czk(s.pricePeriod)})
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
        // Během volání serveru tlačítka počkají (dvojí klepnutí nic nezdvojí).
        IgnorePointer(
          ignoring: busy,
          child: Opacity(
            opacity: busy ? 0.5 : 1,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              for (final w in subManageButtons(context, ref, s, offer))
                Padding(padding: const EdgeInsets.only(bottom: 12), child: w),
            ]),
          ),
        ),
        SubCompanyCard(offer: offer),
        SubSecondaryButton(label: tr.tr('subBtn_myReservations'), onTap: () => context.go(Routes.reservations)),
        // Co předplatné umí / na co si dát pozor (zadání majitele 2026-12-17).
        if (offer.plans.isNotEmpty) SubInfoBlocks(offer: offer, faq: false, expanded: false),
      ],
    );
  }
}
