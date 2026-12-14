import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import '../auth/widgets/toast_helper.dart';
import 'sub_pay.dart';
import 'subscription_api.dart';
import 'subscription_models.dart';
import 'subscription_provider.dart';

// Akce správy předplatného (P3 §1.5): vše samoobslužně, každé zamítnutí
// s důvodem a dalším krokem (`subShowRefusal`). Částky a stavy VŽDY ze
// serveru (náhledy `*_quote`), appka jen potvrzuje volbu zákazníka.

String _d(DateTime? d) => d == null ? '' : '${d.day}. ${d.month}. ${d.year}';

Future<bool> _confirm(BuildContext context, String title, String text, String ok, {Widget? extra}) async {
  final tr = t(context);
  final r = await showDialog<bool>(
    context: context,
    builder: (c) => AlertDialog(
      title: Text(title),
      content: SingleChildScrollView(
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(text),
          if (extra != null) ...[const SizedBox(height: 12), extra],
        ]),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(c).pop(false), child: Text(tr.tr('subBtn_back'))),
        TextButton(key: const ValueKey('sub-confirm-ok'), onPressed: () => Navigator.of(c).pop(true), child: Text(ok)),
      ],
    ),
  );
  return r ?? false;
}

void _done(BuildContext context, WidgetRef ref, [String? key]) {
  ref.invalidate(mySubscriptionProvider);
  showMotoGoToast(context, icon: '✅', title: t(context).tr(key ?? 'subDone'));
}

/// Podmíněné rezervace, které změna zruší (`confirm_required` + `bookings`).
String _bookingsLine(BuildContext context, SubResult r) {
  final list = r.listOf('bookings');
  if (list.isEmpty) return '';
  final days = [for (final b in list) '${_d(DateTime.tryParse('${b['start_date']}'))} – ${_d(DateTime.tryParse('${b['end_date']}'))}'];
  return t(context).trArgs('subConfirmBookings', {'list': days.join(', ')});
}

Future<void> subStartNow(BuildContext context, WidgetRef ref) async {
  final tr = t(context);
  if (!await _confirm(context, tr.tr('subStartNowTitle'), tr.tr('subStartNowText'), tr.tr('subBtn_startNow'))) return;
  final r = await SubscriptionApi.startNow();
  if (!context.mounted) return;
  r.success ? _done(context, ref) : subShowRefusal(context, r);
}

Future<void> subSetAutoRenew(BuildContext context, WidgetRef ref, bool on, {bool confirm = false}) async {
  final r = await SubscriptionApi.setAutoRenew(on, confirm: confirm);
  if (!context.mounted) return;
  if (r.error == 'confirm_required' || r.flag('confirm_required')) {
    final tr = t(context);
    if (await _confirm(context, tr.tr('subRenewOffTitle'), _bookingsLine(context, r), tr.tr('subConfirmGo')) &&
        context.mounted) {
      await subSetAutoRenew(context, ref, on, confirm: true);
    }
    return;
  }
  r.success ? _done(context, ref) : subShowRefusal(context, r);
}

Future<void> subSetNextPlan(BuildContext context, WidgetRef ref, String plan, {bool confirm = false}) async {
  final r = await SubscriptionApi.setNextPlan(plan, confirm: confirm);
  if (!context.mounted) return;
  if (r.error == 'confirm_required' || r.flag('confirm_required')) {
    final tr = t(context);
    if (await _confirm(context, tr.tr('subNextPlanTitle'), _bookingsLine(context, r), tr.tr('subConfirmGo')) &&
        context.mounted) {
      await subSetNextPlan(context, ref, plan, confirm: true);
    }
    return;
  }
  r.success ? _done(context, ref) : subShowRefusal(context, r);
}

/// Přechod na vyšší tarif: náhled doplatku → karta (Stripe) / krypto.
Future<void> subUpgrade(BuildContext context, WidgetRef ref, MySubscription s, SubPlan plan) async {
  final tr = t(context);
  final q = await SubscriptionApi.upgradeQuote(plan.code);
  if (!context.mounted) return;
  if (!q.success) {
    subShowRefusal(context, q);
    return;
  }
  final amount = q.numOf('amount');
  final ok = await _confirm(
    context,
    tr.trArgs('subUpgradeTitle', {'plan': plan.nameFor(tr.lang)}),
    tr.trArgs('subUpgradeText', {'price': Money.czk(amount), 'days': q.numOf('days_left').toInt()}),
    tr.tr('subCheckoutPay'),
  );
  if (!ok || !context.mounted) return;
  if (q.str('via') == 'order') {
    final asset = await subPickAsset(context, ref, amount);
    if (asset == null || !context.mounted) return;
    final o = await SubscriptionApi.createOrder(s.id ?? '', 'upgrade', plan: plan.code);
    if (!context.mounted) return;
    await subPayCrypto(context, ref, o, asset, title: tr.trArgs('subUpgradeTitle', {'plan': plan.nameFor(tr.lang)}));
    return;
  }
  final r = await SubscriptionApi.manage('upgrade', {'plan': plan.code});
  if (context.mounted) await subFinishCard(context, ref, r);
}

/// Karetní akce přes edge `subscription-manage` (portál karty, dlužná
/// splátka, zbývající cena, přechod na měsíční platbu).
Future<void> subManageCard(BuildContext context, WidgetRef ref, String action) async {
  final r = await SubscriptionApi.manage(action);
  if (context.mounted) await subFinishCard(context, ref, r, onRetry: () => subManageCard(context, ref, action));
}

/// Úhrada kryptem (obnovení roční platby / dluh / zbývající cena).
Future<void> subPayOrder(BuildContext context, WidgetRef ref, MySubscription s, String purpose, num amount) async {
  final asset = await subPickAsset(context, ref, amount);
  if (asset == null || !context.mounted) return;
  final o = await SubscriptionApi.createOrder(s.id ?? '', purpose);
  if (!context.mounted) return;
  await subPayCrypto(context, ref, o, asset, title: t(context).tr('subManageTitle'));
}

/// Odstoupení od smlouvy (prvních 14 dnů): náhled → číslo účtu (převod) → potvrzení.
Future<void> subWithdraw(BuildContext context, WidgetRef ref) async {
  final tr = t(context);
  final q = await SubscriptionApi.withdrawQuote();
  if (!context.mounted) return;
  if (!q.success) {
    subShowRefusal(context, q);
    return;
  }
  final account = TextEditingController();
  final needsAccount = q.flag('needs_bank_account');
  final ok = await _confirm(
    context,
    tr.tr('subWithdrawTitle'),
    tr.trArgs('subWithdrawText', {
      'paid': Money.czk(q.numOf('paid')),
      'used': Money.czk(q.numOf('used_part')),
      'days': q.numOf('used_days').toInt(),
      'refund': Money.czk(q.numOf('refund')),
    }),
    tr.tr('subWithdrawGo'),
    extra: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (q.numOf('cancel_bookings') > 0)
        Text(tr.trArgs('subWithdrawBookings', {'n': q.numOf('cancel_bookings').toInt()})),
      if (q.flag('needs_crypto_address')) Text(tr.tr('subWithdrawCrypto')),
      if (needsAccount)
        TextField(
          key: const ValueKey('sub-withdraw-account'),
          controller: account,
          decoration: InputDecoration(labelText: tr.tr('subWithdrawAccount')),
        ),
    ]),
  );
  final acc = account.text.trim();
  account.dispose();
  if (!ok || !context.mounted) return;
  if (needsAccount && acc.isEmpty) {
    showMotoGoToast(context, icon: '⚠️', title: tr.tr('subWithdrawAccount'), message: tr.tr('subWithdrawAccountMissing'));
    return;
  }
  final r = await SubscriptionApi.withdraw(bankAccount: needsAccount ? acc : null);
  if (!context.mounted) return;
  r.success ? _done(context, ref, 'subWithdrawDone') : subShowRefusal(context, r);
}
