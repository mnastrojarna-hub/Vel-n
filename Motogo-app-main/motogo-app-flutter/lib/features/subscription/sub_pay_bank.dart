import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/i18n/i18n_provider.dart';
import '../../core/router.dart' show Routes;
import '../auth/widgets/toast_helper.dart';
import '../payment/bank/bank_api.dart';
import '../payment/bank/bank_models.dart';
import '../payment/bank/bank_pay_vm.dart';
import '../payment/bank/pay_caps.dart';
import 'sub_pay.dart';
import 'subscription_api.dart';
import 'subscription_models.dart';
import 'subscription_provider.dart';
import 'subscription_refusal.dart' show SubWhere;

// Předplatné převodem v appce (rozhodnutí majitele 2026-12-17, KONTRAKT §3):
// roční koupě (`bank_transfer.subscription_annual`) a jednorázové úhrady
// (`bank_transfer.subscription_payment`) přes `subscription-checkout`
// s `pay_method:'bank'`. Server nehlásí → beze změny (převod na webu).

/// Převod jde pro tento druh platby předplatného v appce?
bool subBankOn(WidgetRef ref, {bool annual = false}) =>
    readPayCaps(ref).bankFor(annual ? 'subscription_annual' : 'subscription_payment');

/// Druh platby předplatného podle účelu objednávky (`annual` = koupě).
bool subBankPurposeOk(WidgetRef ref, String purpose) => switch (purpose) {
      'annual' => subBankOn(ref, annual: true),
      'renewal' || 'accelerated' || 'installments' => subBankOn(ref),
      _ => false,
    };

SubResult _bankRefusal(SubResult r) =>
    r.error == 'bank_unavailable' || r.error == 'bank_not_available' || r.error == 'bank_not_allowed'
        ? const SubResult(success: false, error: 'unavailable')
        : r;

/// Odpověď `subscription-checkout` s `pay_method:'bank'` → obrazovka platby
/// převodem. [again] = totéž volání znovu („Vystavit nové platební údaje“;
/// server vrátí tutéž objednávku s novým požadavkem). true = obrazovka se
/// otevřela a zákazník neodešel „Zaplatit jinak“ / zrušením.
Future<bool> subPayBank(BuildContext context, WidgetRef ref, SubResult r,
    {required String title,
    required Future<SubResult> Function() again,
    VoidCallback? onRetry,
    SubWhere where = SubWhere.edit}) async {
  if (!r.success) {
    subShowRefusal(context, _bankRefusal(r), onRetry: onRetry, where: where);
    return false;
  }
  final req = BankRequest.fromJson(r.data);
  if (req == null) {
    subShowRefusal(context, const SubResult(success: false, error: 'unavailable'), onRetry: onRetry, where: where);
    return false;
  }
  return subOpenBank(context, ref, req, title: title, renew: () async {
    final n = await again();
    return n.success ? BankRequest.fromJson(n.data) : null;
  });
}

/// Obrazovka platby převodem + vyhodnocení, jak skončila.
Future<bool> subOpenBank(BuildContext context, WidgetRef ref, BankRequest req,
    {required String title, Future<BankRequest?> Function()? renew}) async {
  final res = await context.push<BankPayResult>(Routes.bankPay,
      extra: BankPayArgs(request: req, title: title, renew: renew));
  if (!context.mounted) return false;
  ref.invalidate(mySubscriptionProvider);
  final tr = t(context);
  switch (res?.exit ?? BankPayExit.later) {
    case BankPayExit.paid:
      showMotoGoToast(context, icon: '✅', title: tr.tr('paid'));
      return true;
    case BankPayExit.cancelled:
      showMotoGoToast(context, icon: 'ℹ️', title: tr.tr('bankCancelledToast'), message: tr.tr('bankCancelledToastSub'));
      return false;
    case BankPayExit.other:
      return false;
    case BankPayExit.later:
    case BankPayExit.expired:
    case BankPayExit.cancelBooking:
      showMotoGoToast(context, icon: '⌛', title: tr.tr('bankAwaiting'), message: tr.tr('subBankLater'));
      return true;
  }
}

/// Jednorázová úhrada převodem ([purpose] `renewal` / `accelerated` /
/// `installments`).
Future<void> subPayOneOffBank(BuildContext context, WidgetRef ref, {required String purpose}) async {
  final tr = t(context);
  Future<SubResult> call() => SubscriptionApi.pay(purpose, method: 'bank', locale: tr.lang);
  final r = await subOnce(ref, call);
  if (r == null || !context.mounted) return;
  await subPayBank(context, ref, r,
      title: tr.tr('subManageTitle'), again: call, onRetry: () => subPayOneOffBank(context, ref, purpose: purpose));
}

/// Rozpracovaná objednávka převodem: otevřený požadavek → jeho obrazovka;
/// vypršel / chybí → u úhrad nové údaje, jinak false (dnešní cesta: web).
Future<bool> subResumeBank(BuildContext context, WidgetRef ref, String orderId, String purpose) async {
  if (!subBankPurposeOk(ref, purpose)) return false;
  final tr = t(context);
  final title = tr.tr('subManageTitle');
  final req = await subOnce<_Req>(ref, () async => _Req(await BankApi.request(orderId: orderId)));
  if (req == null || !context.mounted) return true;
  final payable = purpose != 'annual';
  Future<SubResult> again() => SubscriptionApi.pay(purpose, method: 'bank', locale: tr.lang);
  Future<BankRequest?> renew() async {
    final n = await again();
    return n.success ? BankRequest.fromJson(n.data) : null;
  }

  final open = req.r;
  if (open != null && open.open) {
    await subOpenBank(context, ref, open, title: title, renew: payable ? renew : null);
    return true;
  }
  if (!payable) return false;
  await subPayOneOffBank(context, ref, purpose: purpose);
  return true;
}

class _Req {
  final BankRequest? r;
  const _Req(this.r);
}
