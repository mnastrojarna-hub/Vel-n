import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import '../auth/widgets/toast_helper.dart';
import 'sub_pay.dart';
import 'sub_pay_bank.dart';
import 'sub_pay_methods.dart';
import 'sub_terms_text.dart';
import 'subscription_api.dart';
import 'subscription_models.dart';
import 'subscription_provider.dart';

// Akce správy předplatného (P3 §1.5, P13): vše samoobslužně, každé zamítnutí
// s důvodem a dalším krokem (`subShowRefusal`). Částky a stavy VŽDY ze
// serveru (náhledy `*_quote`), appka jen potvrzuje volbu zákazníka. Každé
// volání serveru jde přes `subOnce` (dvojí klepnutí nic nezdvojí).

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
  // Lhůta pro odstoupení z nabídky Velína (předplatitel ji v přehledu nemá).
  final text = tr.trArgs('subStartNowText', subTermArgs(offer: ref.read(subscriptionOfferProvider).valueOrNull));
  if (!await _confirm(context, tr.tr('subStartNowTitle'), text, tr.tr('subBtn_startNow'))) return;
  final r = await subOnce(ref, SubscriptionApi.startNow);
  if (r == null || !context.mounted) return;
  r.success ? _done(context, ref) : subShowRefusal(context, r, onRetry: () => subStartNow(context, ref));
}

Future<void> subSetAutoRenew(BuildContext context, WidgetRef ref, bool on, {bool confirm = false}) async {
  final r = await subOnce(ref, () => SubscriptionApi.setAutoRenew(on, confirm: confirm));
  if (r == null || !context.mounted) return;
  if (r.error == 'confirm_required' || r.flag('confirm_required')) {
    final tr = t(context);
    if (await _confirm(context, tr.tr('subRenewOffTitle'), _bookingsLine(context, r), tr.tr('subConfirmGo')) &&
        context.mounted) {
      await subSetAutoRenew(context, ref, on, confirm: true);
    }
    return;
  }
  r.success ? _done(context, ref) : subShowRefusal(context, r, onRetry: () => subSetAutoRenew(context, ref, on));
}

Future<void> subSetNextPlan(BuildContext context, WidgetRef ref, String plan, {bool confirm = false}) async {
  final r = await subOnce(ref, () => SubscriptionApi.setNextPlan(plan, confirm: confirm));
  if (r == null || !context.mounted) return;
  if (r.error == 'confirm_required' || r.flag('confirm_required')) {
    final tr = t(context);
    if (await _confirm(context, tr.tr('subNextPlanTitle'), _bookingsLine(context, r), tr.tr('subConfirmGo')) &&
        context.mounted) {
      await subSetNextPlan(context, ref, plan, confirm: true);
    }
    return;
  }
  r.success ? _done(context, ref) : subShowRefusal(context, r, onRetry: () => subSetNextPlan(context, ref, plan));
}

/// Je částka z `subscription_upgrade_quote` přesná? U předplatného na kartě
/// (`via:'stripe', exact:false`) doplatek dopočítá Stripe — `amount` je jen
/// odhad a `days_left` míří na konec celého období (P12c).
bool subQuoteExact(SubResult q) => q.data['exact'] != false;

/// Text potvrzení přechodu na vyšší tarif: přesná částka + zbývající dny,
/// nebo „přibližně“ s odkazem na platební stránku (bez dnů).
String subUpgradeBody(AppTranslations tr, SubResult q) {
  final base = subQuoteExact(q)
      ? tr.trArgs('subUpgradeText', {'price': Money.czk(q.numOf('amount')), 'days': q.numOf('days_left').toInt()})
      : tr.trArgs('subUpgradeTextApprox', {'price': Money.czk(q.numOf('amount'))});
  // Zbývající sleva z kódu přechodem zaniká (`discount_lost`, spec §4) — říct předem.
  final lost = q.numOf('discount_lost');
  return lost > 0 ? '$base\n\n${tr.trArgs('subDcUpLost', {'price': Money.czk(lost)})}' : base;
}

/// Přechod na vyšší tarif (platí hned — P13 A3): náhled doplatku →
/// kartou (Stripe) nebo kryptoměnou, i když předplatné běží na kartě.
Future<void> subUpgrade(BuildContext context, WidgetRef ref, MySubscription s, SubPlan plan) async {
  final tr = t(context);
  final name = plan.nameFor(tr.lang);
  void retry() => subUpgrade(context, ref, s, plan);
  final q = await subOnce(ref, () => SubscriptionApi.upgradeQuote(plan.code));
  if (q == null || !context.mounted) return;
  if (!q.success) {
    subShowRefusal(context, q, onRetry: retry);
    return;
  }
  final amount = q.numOf('amount');
  final ok = await _confirm(
    context,
    tr.trArgs('subUpgradeTitle', {'plan': name}),
    subUpgradeBody(tr, q),
    tr.tr('subCheckoutPay'),
  );
  if (!ok || !context.mounted) return;
  final c = await subPickMethod(context, ref, amount, approx: !subQuoteExact(q));
  if (c == null || !context.mounted) return;
  final r = await subOnce(
      ref, () => SubscriptionApi.upgrade(plan.code, method: c.method, asset: c.asset?.code, locale: tr.lang));
  if (r == null || !context.mounted) return;
  if (c.bank) {
    await subPayBank(context, ref, r,
        title: tr.trArgs('subUpgradeTitle', {'plan': name}),
        again: () => SubscriptionApi.upgrade(plan.code, method: 'bank', locale: tr.lang),
        onRetry: retry);
  } else if (c.asset != null) {
    await subPayCrypto(context, ref, r, c.asset!, title: tr.trArgs('subUpgradeTitle', {'plan': name}), onRetry: retry);
  } else {
    await subFinishCard(context, ref, r, onRetry: retry);
  }
}

/// Stripe portál: výměna karty předplatného.
Future<void> subUpdateCard(BuildContext context, WidgetRef ref) async {
  final lang = t(context).lang;
  final r = await subOnce(ref, () => SubscriptionApi.portal(locale: lang));
  if (r == null || !context.mounted) return;
  await subFinishCard(context, ref, r, onRetry: () => subUpdateCard(context, ref));
}

/// Přechod roční → měsíční platba kartou od dalšího období (P13 A4 / B3):
/// vysvětlení + souhlas se strháváním → zadání karty na stránce Stripe.
/// První splátku server strhne první den dalšího období; do té doby nic.
Future<void> subSwitchMonthly(BuildContext context, WidgetRef ref, MySubscription s) async {
  final tr = t(context);
  final price = s.nextPriceMonthly ?? s.monthlyPrice;
  final ok = await _confirm(
    context,
    tr.tr('subSwitchTitle'),
    tr.trArgs('subSwitchText', {'date': _d(s.endsAt), 'price': Money.czk(price)}),
    tr.tr('subSwitchGo'),
  );
  if (!ok || !context.mounted) return;
  final r = await subOnce(ref, () => SubscriptionApi.switchMonthly(locale: tr.lang));
  if (r == null || !context.mounted) return;
  await subFinishCard(context, ref, r, onRetry: () => subSwitchMonthly(context, ref, s));
}

/// Kódy, při kterých server „Zadat kartu znovu“ (zatím) neumí nebo teď
/// neodpovídá: starší edge (`unknown_action`, 404 = `unavailable`), výpadek.
const _kRebindLater = {
  'unknown_action', 'unavailable', 'invalid_input', 'invalid_json', 'internal_error', 'subscription_unavailable',
};

/// Odpověď `rebind_card` → co ukázat: `card_active` není chyba (null),
/// jinak zamítnutí s důvodem a krokem dál (čistá funkce, testy).
SubResult? subRebindRefusal(SubResult r) {
  if (r.success || r.error == 'card_active') return null;
  final e = r.error;
  if (e == 'wrong_status') return const SubResult(success: false, error: 'rebind_wrong_status');
  if (e == null || _kRebindLater.contains(e)) return const SubResult(success: false, error: 'rebind_later');
  return r;
}

/// Karta měsíčního předplatného už není připojená (P13 FK1): zadat ji znovu
/// na stránce Stripe (jako přechod na měsíční platbu). Po návratu do appky
/// se stav načte ze serveru sám; `card_active` = karta už zase je → jen
/// načíst znovu.
Future<void> subRebindCard(BuildContext context, WidgetRef ref) async {
  final tr = t(context);
  final r = await subOnce(ref, () => SubscriptionApi.rebindCard(locale: tr.lang));
  if (r == null || !context.mounted) return;
  if (r.error == 'card_active') {
    ref.invalidate(mySubscriptionProvider);
    showMotoGoToast(context, icon: '✅', title: tr.tr('subCardActive'), message: tr.tr('subCardActiveNote'));
    return;
  }
  final refusal = subRebindRefusal(r);
  if (refusal != null) {
    // Stav se mohl změnit (předplatné skončilo, platí se jinak) → načíst.
    ref.invalidate(mySubscriptionProvider);
    subShowRefusal(context, refusal, onRetry: () => subRebindCard(context, ref));
    return;
  }
  await subFinishCard(context, ref, r, onRetry: () => subRebindCard(context, ref));
}

/// Odstoupení od smlouvy (prvních 14 dnů): náhled → číslo účtu (převod) → potvrzení.
Future<void> subWithdraw(BuildContext context, WidgetRef ref) async {
  final tr = t(context);
  final q = await subOnce(ref, SubscriptionApi.withdrawQuote);
  if (q == null || !context.mounted) return;
  if (!q.success) {
    subShowRefusal(context, q, onRetry: () => subWithdraw(context, ref));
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
  final r = await subOnce(ref, () => SubscriptionApi.withdraw(bankAccount: needsAccount ? acc : null));
  if (r == null || !context.mounted) return;
  r.success ? _done(context, ref, 'subWithdrawDone') : subShowRefusal(context, r, onRetry: () => subWithdraw(context, ref));
}
