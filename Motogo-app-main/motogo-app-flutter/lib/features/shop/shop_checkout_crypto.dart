part of 'shop_checkout_screen.dart';

/// Platba objednávky e-shopu / poukazu kryptoměnou (K6, 5.0.5). Objednávka
/// vzniká stejně jako u karty (`_finalize`); pak `process-payment`
/// s `pay_method: crypto` a obrazovka krypta. Objednávka čeká 24 h a nic
/// neblokuje; potvrzení, doklady i poukazy posílá server po zaplacení.
extension _CheckoutCrypto on _CheckoutState {
  Future<void> _payCrypto(String orderId, double total, CryptoAsset asset) async {
    final tr = t(context);
    final r = await CryptoApi.createShop(orderId: orderId, amount: total, asset: asset.code, locale: tr.lang);
    if (!mounted) return;
    _setProcessing(false);
    final req = r.request;
    if (req == null) {
      ref.invalidate(cryptoOptionsProvider);
      final refusal = r.refusal;
      if (refusal != null && !r.cryptoProblem) {
        final p = PaymentRefusals.resolve(tr.lang, refusal, PayFlow.shop, amount: total);
        if (p.action == PayAction.toCart) {
          // Objednávka už neplatí / cena se změnila → příště založit novou.
          _orderId = null;
          _orderSig = null;
        }
        PaymentErrorSheet.show(context, title: p.title, message: p.message, buttonLabel: tr.tr('close'));
        return;
      }
      PaymentErrorSheet.show(
        context,
        title: tr.tr('cryptoUnavailableTitle'),
        message: tr.tr(r.network
            ? 'cryptoNetBody'
            : (r.code == 'below_minimum' ? 'cryptoBelowMinBody' : 'cryptoUnavailableBody')),
        buttonLabel: tr.tr('close'),
      );
      return;
    }
    final res = await context.push<CryptoPayResult>(
      Routes.cryptoPay,
      extra: CryptoPayArgs(request: req, title: tr.tr('checkout')),
    );
    if (!mounted) return;
    switch (res?.exit ?? CryptoPayExit.later) {
      case CryptoPayExit.paid:
        await StripeService.pollOrderPaymentStatus(orderId, maxAttempts: 5, interval: const Duration(seconds: 1));
        if (mounted) _onSuccess(orderId);
      case CryptoPayExit.card:
        // Požadavek je zrušený, objednávka zůstává — „Zaplatit“ = kartou.
        break;
      case CryptoPayExit.failed:
        _clearCheckout();
        ref.read(paymentOutcomeProvider.notifier).state = PaymentOutcome(
          kind: PaymentOutcomeKind.failed,
          title: tr.tr('cryptoStateFailed'),
          subtitle: tr.tr('cryptoStateFailedSub'),
          ctaLabel: tr.tr('close'),
          ctaRoute: Routes.shop,
        );
        context.go(Routes.paymentResult);
      case CryptoPayExit.later:
        // Nezaplaceno (zatím) → „Platba se ověřuje“, košík pryč (žádná
        // druhá objednávka); potvrzení přijde e-mailem, jakmile síť platbu potvrdí.
        await _goPending(orderId);
    }
  }
}
