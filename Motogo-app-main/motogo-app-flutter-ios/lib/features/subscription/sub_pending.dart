import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/v2/icons/mg_icon.dart';
import '../../core/v2/tokens/mg_colors.dart';
import '../../core/v2/tokens/mg_type.dart';
import '../auth/widgets/toast_helper.dart';
import 'sub_pay.dart';
import 'sub_pay_methods.dart';
import 'sub_premium.dart';
import 'sub_ui.dart';
import 'subscription_api.dart';
import 'subscription_models.dart';
import 'subscription_offer_screen.dart' show SubCheckoutArgs;
import 'subscription_provider.dart';
import 'subscription_routes.dart';

/// Předplatné čeká na zaplacení (nedokončená stránka Stripe, zabitá appka,
/// rozpracovaný převod / krypto): co je objednané, kolik a jak dokončit —
/// „Dokončit platbu“ a (nabízí-li to server) „Zrušit objednávku“.
class SubManagePending extends ConsumerWidget {
  final MySubscription s;
  final SubOffer offer;
  const SubManagePending({super.key, required this.s, required this.offer});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tr = t(context);
    final plan = offer.plan(s.planCode);
    final canRebuy = offer.salesOpen && plan != null && !plan.soldOut;
    final amount = s.isAnnual
        ? tr.trArgs('subPerYear', {'price': Money.czk(s.pricePeriod)})
        : tr.trArgs('subPerMonth', {'price': Money.czk(s.monthlyPrice)});
    void rebuy() => context.push(kSubCheckoutRoute, extra: SubCheckoutArgs(plan!.code, s.billing));
    return SubCard(
      key: const ValueKey('sub-manage-pending'),
      warn: true,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(
            width: 40,
            height: 40,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: MgColors.warnBg, borderRadius: BorderRadius.circular(12)),
            child: const MgIcon(MgIcons.clock, size: 22, color: MgColors.warn),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              SubText.title(tr.tr('subPendingTitle')),
              const SizedBox(height: 4),
              SubText(tr.tr('subPendingText')),
            ]),
          ),
        ]),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          decoration: BoxDecoration(color: MgColors.surface, borderRadius: BorderRadius.circular(12), border: Border.all(color: MgColors.line)),
          child: Column(children: [
            SubParamLine(icon: MgIcons.crown, label: tr.tr('subPendingPlan'), value: s.planName),
            SubParamLine(icon: MgIcons.card, label: tr.tr('subPendingAmount'), value: amount),
            if (s.number != null) SubParamLine(icon: MgIcons.receipt, label: tr.tr('subPendingNumber'), value: s.number!),
          ]),
        ),
        for (final o in s.openOrders) ...[
          const SizedBox(height: 12),
          SubPrimaryButton(
              key: ValueKey('sub-open-order-${o['order_id']}'),
              label: tr.trArgs('subOpenOrder', {'price': Money.czk(num.tryParse('${o['amount'] ?? ''}') ?? 0)}),
              onTap: () => subResumeOrder(context, ref, o)),
        ],
        if (canRebuy) ...[
          const SizedBox(height: 12),
          if (s.openOrders.isEmpty)
            SubPrimaryButton(key: const ValueKey('sub-pending-finish'), label: tr.tr('subPendingPay'), onTap: rebuy)
          else
            SubSecondaryButton(key: const ValueKey('sub-pending-finish'), label: tr.tr('subPendingFinish'), onTap: rebuy),
        ],
        if (s.canCancelPending) ...[
          const SizedBox(height: 4),
          TextButton(
            key: const ValueKey('sub-pending-cancel'),
            onPressed: () => subCancelPending(context, ref, s),
            style: TextButton.styleFrom(foregroundColor: MgColors.err, minimumSize: const Size.fromHeight(46)),
            child: Text(tr.tr('subPendingCancel'), style: MgType.button.copyWith(color: MgColors.err)),
          ),
        ],
      ]),
    );
  }
}

/// Zrušení nezaplacené objednávky: potvrzení → server ([kSubCancelPendingRpc])
/// → stav znovu ze serveru. Odmítnutí = důvod a další krok jako jinde.
Future<void> subCancelPending(BuildContext context, WidgetRef ref, MySubscription s) async {
  final tr = t(context);
  final ok = await showDialog<bool>(
    context: context,
    builder: (c) => AlertDialog(
      title: Text(tr.tr('subPendingCancelQ')),
      content: Text(tr.trArgs('subPendingCancelText', {'plan': s.planName})),
      actions: [
        TextButton(onPressed: () => Navigator.of(c).pop(false), child: Text(tr.tr('subPendingCancelKeep'))),
        TextButton(
            key: const ValueKey('sub-pending-cancel-ok'),
            onPressed: () => Navigator.of(c).pop(true),
            child: Text(tr.tr('subPendingCancel'))),
      ],
    ),
  );
  if (ok != true || !context.mounted) return;
  final r = await subOnce(ref, () => SubscriptionApi.cancelPending(s.id));
  if (r == null || !context.mounted) return;
  if (!r.success) {
    subShowRefusal(context, r, onRetry: () => subCancelPending(context, ref, s));
    return;
  }
  ref.invalidate(mySubscriptionProvider);
  showMotoGoToast(context, icon: '✅', title: tr.tr('subPendingCancelled'));
}
