import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/router.dart' show Routes;
import '../../core/widgets/error_feedback.dart' show callMotoGo, kMotoGoPhoneLabel;
import 'sub_pay_methods.dart';
import 'sub_ui.dart';
import 'subscription_models.dart';
import 'subscription_routes.dart';

// „Spravovat předplatné“ bez běžícího předplatného (kontrakt P12c §4,
// `last{…}`): vratka pozdní platby, která ho neobnovila, dluh skončeného
// předplatného, obnovení zaplacením, rozpracovaná objednávka — stejnými
// platebními cestami jako u běžícího (karta / kryptoměna / převod na webu).
// A karta „pozastaveno obsluhou“ běžícího předplatného. Oba vzhledy.

String _date(DateTime? d) => d == null ? '–' : '${d.day}. ${d.month}. ${d.year}';

/// Věta, proč pozdní platba předplatné neobnovila (neznámý kód = obecná).
String subNotRevivedWhy(AppTranslations tr, String? code) =>
    tr.tr(kSubNotRevivedReasons.contains(code) ? 'subWhy_sub_nr_$code' : 'subWhy_sub_not_revived');

/// Bez běžícího předplatného: poslední skončené + vše, co s ním jde udělat.
class SubManageNone extends ConsumerWidget {
  final MySubscription s;
  final bool canBuy;
  const SubManageNone({super.key, required this.s, required this.canBuy});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tr = t(context);
    final last = s.last;
    final plan = s.lastPlanName;
    final nr = last?.notRevived;
    final debt = last?.debt;
    final revive = last?.revive;
    final orders = last?.openOrders ?? const <Map<String, dynamic>>[];
    final action = last?.actionable ?? false;
    final cards = <Widget>[
      SubCard(
        key: const ValueKey('sub-manage-none'),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          SubText.title(plan != null && s.lastEndedAt != null
              ? tr.trArgs('subLastEnded', {'plan': plan, 'date': _date(s.lastEndedAt)})
              : tr.tr('subWhy_sub_ended')),
          // Pozdní platba předplatné obnoví (P13 A2) — jen když tu není
          // konkrétní krok (obnovit / dluh / vratka), který to říká přesně.
          if (s.lastStatus == 'ended' && !action) ...[
            const SizedBox(height: 4),
            SubText(tr.tr('subLastLate'), key: const ValueKey('sub-last-late')),
          ],
          if (!action) ...[
            const SizedBox(height: 4),
            SubText(canBuy ? tr.tr('subManageNoneBuy') : tr.tr('subOfferClosedHow')),
          ],
        ]),
      ),
      if (nr != null)
        SubCard(
          key: const ValueKey('sub-last-not-revived'),
          warn: true,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const SubWarnIcon(),
              const SizedBox(width: 8),
              Expanded(
                  child: SubText.title(nr.refundAmount > 0
                      ? tr.trArgs('subNrTitle', {'price': Money.czk(nr.refundAmount)})
                      : tr.tr('subNrTitlePlain'))),
            ]),
            const SizedBox(height: 4),
            SubText(subNotRevivedWhy(tr, nr.code), key: ValueKey('sub-nr-${nr.known ? nr.code : 'other'}')),
            const SizedBox(height: 4),
            SubText.meta(tr.tr(switch (nr.refundStatus) {
              'sent' => 'subNrSent',
              'failed' => 'subNrFailed',
              _ => 'subNrPending',
            })),
          ]),
        ),
      if (debt != null)
        SubCard(
          key: const ValueKey('sub-last-debt'),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            SubText.title(tr.trArgs('subLastDebtTitle', {'price': Money.czk(debt.amount)})),
            const SizedBox(height: 4),
            SubText(tr.tr('subLastDebtText')),
            const SizedBox(height: 12),
            SubPrimaryButton(
                key: const ValueKey('sub-last-pay-debt'),
                label: tr.trArgs('subLastPayDebt', {'price': Money.czk(debt.amount)}),
                onTap: () => subPayOneOff(context, ref, purpose: debt.purpose, amount: debt.amount)),
          ]),
        ),
      if (revive != null)
        SubCard(
          key: const ValueKey('sub-last-revive'),
          highlight: true,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            SubText.title(tr.trArgs('subReviveTitle', {'plan': plan ?? ''})),
            const SizedBox(height: 4),
            SubText(tr.trArgs('subReviveText', {'price': Money.czk(revive.amount)})),
            const SizedBox(height: 12),
            SubPrimaryButton(
                key: const ValueKey('sub-last-revive-pay'),
                label: tr.trArgs('subReviveGo', {'price': Money.czk(revive.amount)}),
                onTap: () => subPayOneOff(context, ref, purpose: 'renewal', amount: revive.amount)),
          ]),
        ),
      if (orders.isNotEmpty)
        SubCard(
          key: const ValueKey('sub-last-orders'),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            SubText.title(tr.tr('subLastOrdersTitle')),
            const SizedBox(height: 4),
            SubText(tr.tr('subLastOrdersText')),
            for (final o in orders) ...[
              const SizedBox(height: 10),
              SubSecondaryButton(
                  key: ValueKey('sub-open-order-${o['order_id']}'),
                  label: tr.trArgs('subOpenOrder', {'price': Money.czk(num.tryParse('${o['amount'] ?? ''}') ?? 0)}),
                  onTap: () => subResumeOrder(context, ref, o)),
            ],
          ]),
        ),
      // Koupě jen při otevřeném prodeji; vedle obnovení / dluhu vedlejší.
      if (canBuy)
        action
            ? SubSecondaryButton(
                key: const ValueKey('sub-last-buy'),
                label: tr.tr('subBtn_buy'),
                onTap: () => context.push(kSubOfferRoute))
            : SubPrimaryButton(
                key: const ValueKey('sub-last-buy'),
                label: tr.tr('subBtn_buy'),
                onTap: () => context.push(kSubOfferRoute)),
    ];
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      for (var i = 0; i < cards.length; i++)
        Padding(padding: EdgeInsets.only(top: i == 0 ? 0 : 12), child: cards[i]),
    ]);
  }
}

/// Předplatné pozastavila obsluha (`admin_suspended`): platbou se samo
/// nerozběhne → místo platebních tlačítek kontakt na obsluhu.
class SubAdminSuspendedCard extends StatelessWidget {
  const SubAdminSuspendedCard({super.key});

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    return SubCard(
      key: const ValueKey('sub-admin-suspended'),
      warn: true,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const SubWarnIcon(),
          const SizedBox(width: 8),
          Expanded(child: SubText.title(tr.tr('subAdminSuspTitle'))),
        ]),
        const SizedBox(height: 4),
        SubText(tr.tr('subAdminSuspText')),
        const SizedBox(height: 12),
        SubPrimaryButton(
            key: const ValueKey('sub-admin-call'),
            label: tr.trArgs('subAdminCall', {'phone': kMotoGoPhoneLabel}),
            onTap: () => callMotoGo()),
        const SizedBox(height: 8),
        SubSecondaryButton(
            key: const ValueKey('sub-admin-write'),
            label: tr.tr('subAdminWrite'),
            onTap: () => context.push(Routes.messages)),
      ]),
    );
  }
}
