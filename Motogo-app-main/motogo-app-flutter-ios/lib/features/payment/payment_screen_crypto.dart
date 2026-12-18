part of 'payment_screen.dart';

/// Platba kryptoměnou z platební obrazovky (K6, 5.0.5 — výjimka majitele
/// 2026-12-13). Kartová cesta se nemění: krypto jde vlastní větví, stejnými
/// serverovými rutinami jako převod (edge `crypto-payment` / `process-payment`
/// s `pay_method: crypto`). Doklady, e-maily i zápis úpravy po zaplacení
/// dělá výhradně server; appka jen ukáže výsledek.
extension _PaymentCrypto on _PaymentScreenState {
  /// Krypto se nabízí: placená částka (ne 0 / prominuté), ne SOS, ne
  /// s přibaleným doprodejem e-shopu (ten jde jen kartou).
  bool _cryptoAllowed(CardCharge charge) =>
      !charge.noCharge &&
      _ctx?.flowType != PaymentFlowType.sos &&
      !_upsellBundled &&
      // Výpůjčka z předplatného (doprava) jde jen kartou.
      !(_subState?.applies ?? false);

  Future<void> _startCryptoPayment(CryptoAsset asset) async {
    if (_processing || _expired || _completed) return;
    if (!await _commitCompany() || !mounted) return;
    final locale = t(context).lang;
    _setProcessing(true);
    if (_isNewBooking) {
      // Rezervace vzniká STEJNĚ jako u karty (chyby přes _showDraftFailure).
      _pendingBookingId ??= await _createDraftWithRecovery();
      if (_pendingBookingId == null) {
        if (!mounted) return;
        _setProcessing(false);
        if (!_completed) _showDraftFailure();
        return;
      }
      if (!mounted) return;
      // Sleva na dopravu předplatitele dřív, než server spočítá krypto částku.
      if (_subDeliveryPending) {
        await (_extrasSave ?? Future<void>.value());
        await _subscriptionDelivery(_pendingBookingId!);
        if (!mounted) return;
      }
    }
    final bid = _pendingBookingId;
    final oid = _pendingOrderId;
    final CryptoCreateResult r;
    if (_ctx?.flowType == PaymentFlowType.extension && bid != null) {
      r = await CryptoApi.createChange(
          bookingId: bid, amount: _bookingDue, asset: asset.code, locale: locale, change: _extensionChangePayload);
    } else if (_ctx?.flowType == PaymentFlowType.shop && oid != null) {
      r = await CryptoApi.createShop(orderId: oid, amount: _bookingDue, asset: asset.code, locale: locale);
    } else if (bid != null) {
      r = await CryptoApi.createBooking(bookingId: bid, asset: asset.code, locale: locale);
    } else {
      r = const CryptoCreateResult(code: 'crypto_unavailable');
    }
    if (!mounted) return;
    _setProcessing(false);
    final req = r.request;
    if (req == null) {
      _cryptoRefused(r, asset);
      return;
    }
    await _openCrypto(req);
  }

  /// Server požadavek nezaložil: důvod úpravy / rezervace → obecná pravidla
  /// (`payment_refusals.dart`); důvod v kryptu → „teď nejde, zaplať kartou“.
  void _cryptoRefused(CryptoCreateResult r, CryptoAsset asset) {
    final refusal = r.refusal;
    if (refusal != null && !r.cryptoProblem) {
      _handleIntentError(refusal);
      return;
    }
    final tr = t(context);
    ref.invalidate(cryptoOptionsProvider);
    if (r.network) {
      _showError(
        title: tr.tr('cryptoUnavailableTitle'),
        message: tr.tr('cryptoNetBody'),
        buttonLabel: tr.tr('retry'),
        onButton: () => _startCryptoPayment(asset),
        secondaryLabel: tr.tr('close'),
      );
      return;
    }
    // Souběh, který se nevyřešil sám (jiný požadavek na tutéž platbu se
    // právě zakládá) → za chvíli to půjde: „Zkusit znovu“.
    if (r.conflict) {
      _showError(
        title: tr.tr('cryptoUnavailableTitle'),
        message: tr.tr(cryptoRefusalKey(r.code)),
        buttonLabel: tr.tr('retry'),
        onButton: () => _startCryptoPayment(asset),
        secondaryLabel: tr.tr('close'),
      );
      return;
    }
    // Strop požadavků (`too_many_requests`), pod minimem, krypto nedostupné.
    _showError(
      title: tr.tr('cryptoUnavailableTitle'),
      message: tr.tr(cryptoRefusalKey(r.code)),
      buttonLabel: tr.tr('close'),
    );
  }

  /// Rezervaci drží krypto požadavek (K1 §5, 3 h) → odpočet podle jeho
  /// platnosti, vypršení karty (`_onTimeout`) rezervaci nezruší.
  bool get _cryptoHolds => _ctx == null || _ctx!.flowType == PaymentFlowType.booking;

  Future<void> _openCrypto(CryptoRequest req) async {
    _cryptoActive = true;
    final exp = req.expiresAt;
    if (_cryptoHolds && exp != null) {
      _cryptoUntil = exp;
      _set(() {
        _deadline = exp;
        _timeRemaining = _PaymentScreenState._fmtRemaining(exp.difference(DateTime.now()));
      });
    }
    ref.invalidate(pendingBookingFabProvider);
    final res = await context.push<CryptoPayResult>(
      Routes.cryptoPay,
      extra: CryptoPayArgs(
        request: req,
        title: _displayLabel,
        holdsBooking: _cryptoHolds,
        // Kartou jen dokud kartové okno serveru běží (jinak by cron
        // rezervaci po zrušení požadavku hned zrušil).
        allowCard: !_cryptoHolds || _cardDeadline.isAfter(DateTime.now()),
      ),
    );
    if (!mounted) return;
    _cryptoActive = false;
    switch (res?.exit ?? CryptoPayExit.later) {
      case CryptoPayExit.paid:
        await _onCryptoPaid(res!.request);
      case CryptoPayExit.card:
        if (_pendingBookingId != null) forgetPendingCrypto(_pendingBookingId!);
        _cryptoUntil = null;
        _set(() => _deadline = _cardDeadline);
        ref.invalidate(pendingBookingFabProvider);
      case CryptoPayExit.failed:
        _onCryptoEnded(failed: true);
      case CryptoPayExit.later:
        _onCryptoEnded(failed: false);
    }
  }

  /// Síť platbu potvrdila. Úprava: server změnu zapsal sám (žádné
  /// `complete_extension`). Rezervace / e-shop: dokončení jako u karty, jen
  /// bez e-mailu a dokladů z appky (poslal je server).
  Future<void> _onCryptoPaid(CryptoRequest req) => _onServerPaid(
      '${_ctx?.label ?? ''}: ${Money.czk(req.amountCzk)} (${req.amountText} ${req.info.ticker})');

  /// Platbu potvrdil server (krypto / převod): dokončení bez e-mailu a
  /// dokladů z appky; u úpravy změnu zapsal server sám.
  Future<void> _onServerPaid(String paidLine) async {
    _cryptoPaid = true;
    if (_ctx?.flowType != PaymentFlowType.extension) {
      await _onPaymentSuccess();
      return;
    }
    if (_completed) return;
    _completed = true;
    _countdownTimer?.cancel();
    final tr = t(context);
    final bid = _pendingBookingId;
    ref.invalidate(reservationsProvider);
    if (bid != null) ref.invalidate(reservationByIdProvider(bid));
    final add = _isGearAdd ? gearAddItemOf(_ctx?.pendingEditChanges) : null;
    ref.read(paymentContextProvider.notifier).state = null;
    _goResult(PaymentOutcome(
      title: tr.tr(add != null ? 'gearAddPaidDoneTitle' : 'paid'),
      subtitle: add != null
          ? tr.trArgs('gearAddPaidDone', {'item': add.label, 'size': add.size})
          : tr.tr(_flow == PayFlow.swap ? 'swap.successTitle' : 'bookingChangesConfirmed'),
      lines: [PaymentOutcomeLine('💳', paidLine)],
      nextStepNote: tr.tr('successEmailSent'),
      ctaLabel: tr.tr('successCta'),
      ctaRoute: bid != null ? '/reservations/$bid' : Routes.reservations,
    ));
  }

  /// Zákazník odešel před zaplacením ([failed] = peníze přišly, ale cíl už
  /// nešel potvrdit → vratka v kryptoměně). Rezervace / objednávka dál čeká
  /// (drží ji krypto požadavek), stav uvidí v Rezervacích.
  void _onCryptoEnded({required bool failed, bool bank = false}) {
    if (_completed) return;
    _completed = true;
    _countdownTimer?.cancel();
    final tr = t(context);
    final bid = _pendingBookingId;
    final edit = _ctx?.flowType == PaymentFlowType.extension;
    final shop = _ctx?.flowType == PaymentFlowType.shop;
    ref.read(paymentContextProvider.notifier).state = null;
    ref.invalidate(pendingBookingFabProvider);
    ref.invalidate(reservationsProvider);
    final route = shop ? Routes.shop : (bid != null ? '/reservations/$bid' : Routes.reservations);
    if (failed) {
      _goResult(PaymentOutcome(
        kind: PaymentOutcomeKind.failed,
        title: tr.tr(edit ? 'cryptoChangeFailedTitle' : 'cryptoStateFailed'),
        subtitle: tr.tr(edit ? 'cryptoChangeFailedBody' : 'cryptoStateFailedSub'),
        ctaLabel: tr.tr('successCta'),
        ctaRoute: route,
      ));
      return;
    }
    showMotoGoToast(context,
        icon: '⌛',
        title: tr.tr(bank ? 'bankAwaiting' : 'cryptoAwaiting'),
        message: tr.tr(bank ? (shop ? 'bankLaterShop' : 'bankLaterToast') : 'cryptoLaterToast'));
    context.go(route);
  }
}
