import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import '../payment/crypto/crypto_provider.dart' show cryptoOffered;
import 'sub_pay.dart';
import 'sub_pay_methods.dart';
import 'sub_ui.dart';
import 'subscription_manage_actions.dart';
import 'subscription_models.dart';
import 'subscription_offer_screen.dart' show SubCheckoutArgs;
import 'subscription_routes.dart';

// Části obrazovky „Spravovat předplatné“ (oba vzhledy — karty a tlačítka
// jsou ze stavebnice `sub_ui.dart`): stav bez předplatného, čekající
// platba, obnovené předplatné, výhoda storna zdarma a tlačítka akcí.

String subDate(DateTime? d) => d == null ? '–' : '${d.day}. ${d.month}. ${d.year}';

String subStatusKey(String s) =>
    const {'active', 'pending', 'suspended', 'defaulted', 'ended', 'cancelled', 'withdrawn'}.contains(s) ? s : 'other';

/// Bez běžícího předplatného: poslední skončené + cesta dál (P13 A2:
/// pozdní platba se nevrací — předplatné se obnoví).
class SubManageNone extends StatelessWidget {
  final MySubscription s;
  final bool canBuy;
  const SubManageNone({super.key, required this.s, required this.canBuy});

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final plan = s.lastPlanName;
    return SubCard(
      key: const ValueKey('sub-manage-none'),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        SubText.title(plan != null && s.lastEndedAt != null
            ? tr.trArgs('subLastEnded', {'plan': plan, 'date': subDate(s.lastEndedAt)})
            : tr.tr('subWhy_sub_ended')),
        if (s.lastStatus == 'ended') ...[
          const SizedBox(height: 4),
          SubText(tr.tr('subLastLate'), key: const ValueKey('sub-last-late')),
        ],
        const SizedBox(height: 4),
        SubText(canBuy ? tr.tr('subManageNoneBuy') : tr.tr('subOfferClosedHow')),
        if (canBuy) ...[
          const SizedBox(height: 12),
          SubPrimaryButton(label: tr.tr('subBtn_buy'), onTap: () => context.push(kSubOfferRoute)),
        ],
      ]),
    );
  }
}

/// Pozdní platba předplatné obnovila (P13 A2 / C2).
class SubManageRevived extends StatelessWidget {
  final MySubscription s;
  const SubManageRevived({super.key, required this.s});

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    return SubCard(
      key: const ValueKey('sub-manage-revived'),
      highlight: true,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        SubText.title(tr.tr('subRevivedTitle')),
        const SizedBox(height: 4),
        SubText(tr.trArgs('subRevivedText', {'date': subDate(s.revivedAt), 'until': subDate(s.endsAt)})),
      ]),
    );
  }
}

/// Měsíční předplatné bez připojené karty (P13 FK1): výrazné upozornění +
/// „Zadat kartu znovu“. Předplatné běží dál do zaplaceného data.
class SubNeedsCardCard extends ConsumerWidget {
  final MySubscription s;
  const SubNeedsCardCard({super.key, required this.s});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tr = t(context);
    final until = s.paidUntil;
    return SubCard(
      key: const ValueKey('sub-needs-card'),
      warn: true,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const SubWarnIcon(),
          const SizedBox(width: 8),
          Expanded(child: SubText.title(tr.tr('subNeedsCardTitle'))),
        ]),
        const SizedBox(height: 4),
        SubText(until == null
            ? tr.tr('subNeedsCardTextPlain')
            : tr.trArgs('subNeedsCardText', {'date': subDate(until)})),
        const SizedBox(height: 12),
        SubPrimaryButton(
            key: const ValueKey('sub-rebind-card'),
            label: tr.tr('subRebindCard'),
            onTap: () => subRebindCard(context, ref)),
      ]),
    );
  }
}

/// Výhoda předplatitele: storno / zkrácení zdarma (P13 A1).
class SubFreeCancelCard extends StatelessWidget {
  const SubFreeCancelCard({super.key});

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    return SubCard(
      key: const ValueKey('sub-free-cancel'),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        SubText.title(tr.tr('subFreeCancelTitle')),
        const SizedBox(height: 4),
        SubText(tr.tr('subFreeCancelText')),
      ]),
    );
  }
}

/// Předplatné čeká na zaplacení (nedokončená stránka Stripe, zabitá appka,
/// rozpracovaný převod / krypto): nic se nestrhlo, platbu jde dokončit.
class SubManagePending extends ConsumerWidget {
  final MySubscription s;
  final SubOffer offer;
  const SubManagePending({super.key, required this.s, required this.offer});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tr = t(context);
    final plan = offer.plan(s.planCode);
    final canRebuy = offer.salesOpen && plan != null && !plan.soldOut;
    return SubCard(
      key: const ValueKey('sub-manage-pending'),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        SubText.title(tr.tr('subPendingTitle')),
        const SizedBox(height: 4),
        SubText(tr.tr('subPendingText')),
        for (final o in s.openOrders) ...[
          const SizedBox(height: 10),
          SubPrimaryButton(
              key: ValueKey('sub-open-order-${o['order_id']}'),
              label: tr.trArgs('subOpenOrder', {'price': Money.czk(num.tryParse('${o['amount'] ?? ''}') ?? 0)}),
              onTap: () => subResumeOrder(context, ref, o)),
        ],
        if (canRebuy) ...[
          const SizedBox(height: 10),
          SubSecondaryButton(
              key: const ValueKey('sub-pending-finish'),
              label: tr.tr('subPendingFinish'),
              onTap: () => context.push(kSubCheckoutRoute, extra: SubCheckoutArgs(plan.code, s.billing))),
        ],
      ]),
    );
  }
}

/// Tlačítka akcí správy (pořadí: nejdřív co hoří — čerpání, dluh).
List<Widget> subManageButtons(BuildContext context, WidgetRef ref, MySubscription s, SubOffer offer) {
  final tr = t(context);
  final upgrades = [for (final p in offer.plans) if (p.monthlyPrice > s.monthlyPrice && !p.soldOut) p];
  final debtAmount = s.debtOpen > 0 ? s.debtOpen : s.monthlyPrice;
  // Další rok předem: u předplatného na kartě se strhne samo — jednorázově
  // jde zaplatit kryptoměnou (nebo převodem na webu), když ji server nabízí.
  // Jen když by server platbu přijal (R2 12d): obnovení zapnuté a prodej
  // běží (`renewal.will_renew`), bez dluhu, další období ročně.
  final renewal = s.isAnnual &&
      s.isActive &&
      s.renewalPaidAt == null &&
      !s.switchedMonthly &&
      s.willRenew &&
      !s.hasDebt &&
      (s.nextBilling ?? s.billing) == 'annual';
  final renewalHere = renewal && (!s.isCard || cryptoOffered(ref, s.pricePeriod));
  return [
    if (s.canStartNow) SubPrimaryButton(label: tr.tr('subBtn_startNow'), onTap: () => subStartNow(context, ref)),
    // Zesplatněný zbytek (R2 2): jedna úhrada cestou objednávky — kartou,
    // kryptoměnou i převodem na webu. Jinak dlužná splátka.
    if (s.status == 'defaulted')
      SubPrimaryButton(
          key: const ValueKey('sub-pay-rest'),
          label: tr.tr('subPayRest'),
          onTap: () => subPayOneOff(context, ref, purpose: 'accelerated', amount: debtAmount))
    else if (s.hasDebt)
      SubPrimaryButton(
          key: const ValueKey('sub-pay-due'),
          label: tr.tr('subPayDue'),
          onTap: () => subPayOneOff(context, ref, purpose: 'installments', amount: debtAmount)),
    // Rozpracované objednávky běžícího předplatného (další rok, vyšší tarif…).
    if (!s.isPending)
      for (final o in s.openOrders)
        SubSecondaryButton(
            key: ValueKey('sub-open-order-${o['order_id']}'),
            label: tr.trArgs('subOpenOrder', {'price': Money.czk(num.tryParse('${o['amount'] ?? ''}') ?? 0)}),
            onTap: () => subResumeOrder(context, ref, o)),
    if (s.canUpgrade)
      for (final p in upgrades)
        SubSecondaryButton(
            key: ValueKey('sub-upgrade-${p.code}'),
            label: tr.trArgs('subUpgradeTo', {'plan': p.nameFor(tr.lang)}),
            onTap: () => subUpgrade(context, ref, s, p)),
    // Bez připojené karty není co aktualizovat — nahoře je „Zadat kartu znovu“.
    if (s.isCard && !s.isPending && !s.needsCard)
      SubSecondaryButton(
          key: const ValueKey('sub-update-card'),
          label: tr.tr('subUpdateCard'),
          onTap: () => subUpdateCard(context, ref)),
    if (renewalHere)
      SubSecondaryButton(
          key: const ValueKey('sub-pay-next-year'),
          label: tr.tr('subPayNextYear'),
          onTap: () => subPayOneOff(context, ref, purpose: 'renewal', amount: s.pricePeriod, card: !s.isCard)),
    if (s.canSwitchMonthly)
      SubSecondaryButton(
          key: const ValueKey('sub-switch-monthly'),
          label: tr.tr('subSwitchMonthly'),
          onTap: () => subSwitchMonthly(context, ref, s)),
    if (s.canWithdraw)
      SubSecondaryButton(
          key: const ValueKey('sub-withdraw'),
          label: tr.trArgs('subWithdrawBtn', {'date': subDate(s.withdrawalUntil)}),
          onTap: () => subWithdraw(context, ref)),
    SubSecondaryButton(label: tr.tr('subBtn_web'), onTap: () => subOpenUrl(subWebUrl(context, kSubWebManagePath))),
  ];
}
