part of 'shop_checkout_screen.dart';

/// Platba objednávky e-shopu / poukazu převodem (5.0.6, KONTRAKT §3):
/// objednávka vzniká stejně jako u karty (`_finalize`), pak
/// `process-payment` s `pay_method: bank` a obrazovka převodu. Potvrzení,
/// doklady i poukazy posílá server po připsání platby (Fio). Nečinné, dokud
/// server převod pro appku nehlásí (`PayCaps.bankFor`).
extension _CheckoutBank on _CheckoutState {
  /// Druh nákupu pro schopnosti serveru: samé poukazy = `voucher`.
  String get _shopKind => isCartDigitalOnly(ref.read(cartProvider)) ? 'voucher' : 'shop';

  /// Pole pro kód bere i dárkový poukaz (`codes.<druh>.voucher`).
  bool get _codesTakeVoucher => watchPayCaps(ref).code(_shopKind == 'voucher' ? 'voucher_order' : 'shop').voucher;

  /// Firemní údaje pro doklady: před platbou uložit / smazat.
  Future<bool> _commitCompany() async {
    if (!readPayCaps(ref).companyFor(_shopKind)) return true;
    return _company.commit(context);
  }

  Future<void> _payBank(String orderId, double total) async {
    final tr = t(context);
    final r = await BankApi.createShop(orderId: orderId, amount: total, locale: tr.lang);
    if (!mounted) return;
    _setProcessing(false);
    final req = r.request;
    if (req == null) {
      ref.invalidate(payCapsProvider);
      final refusal = r.refusal;
      if (refusal != null && !r.bankProblem) {
        final p = PaymentRefusals.resolve(tr.lang, refusal, PayFlow.shop, amount: total);
        if (p.action == PayAction.toCart) {
          _orderId = null;
          _orderSig = null;
        }
        PaymentErrorSheet.show(context, title: p.title, message: p.message, buttonLabel: tr.tr('close'));
        return;
      }
      PaymentErrorSheet.show(
        context,
        title: tr.tr('bankUnavailableTitle'),
        message: tr.tr(r.network ? 'bankNetBody' : 'bankUnavailableBody'),
        buttonLabel: tr.tr('close'),
      );
      return;
    }
    final res = await context.push<BankPayResult>(
      Routes.bankPay,
      extra: BankPayArgs(
        request: req,
        title: tr.tr('checkout'),
        renew: () async => (await BankApi.createShop(orderId: orderId, amount: total, locale: tr.lang)).request,
      ),
    );
    if (!mounted) return;
    switch (res?.exit ?? BankPayExit.later) {
      case BankPayExit.paid:
        await StripeService.pollOrderPaymentStatus(orderId, maxAttempts: 5, interval: const Duration(seconds: 1));
        if (mounted) _onSuccess(orderId);
      case BankPayExit.other:
        // Požadavek je zrušený, objednávka zůstává — „Zaplatit“ = kartou.
        break;
      case BankPayExit.cancelled:
        showMotoGoToast(context, icon: '✓', title: tr.tr('bankCancelledToast'), message: tr.tr('bankCancelledToastSub'));
      default:
        // Čeká se na převod (údaje má zákazník i v e-mailu) → košík pryč,
        // ať nevznikne druhá objednávka; potvrzení přijde e-mailem.
        _clearCheckout();
        showMotoGoToast(context, icon: '⌛', title: tr.tr('bankAwaiting'), message: tr.tr('bankLaterShop'));
        context.go(Routes.shop);
    }
  }
}
