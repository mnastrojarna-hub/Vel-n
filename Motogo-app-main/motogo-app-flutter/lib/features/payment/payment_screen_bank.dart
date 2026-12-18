part of 'payment_screen.dart';

/// Platba převodem / QR, okno na zaplacení ze serveru a firemní údaje
/// (5.0.6 — výjimka majitele 2026-12-17: „v aplikaci musí jít všechno
/// stejně jako na webu“). Vše je nečinné, dokud to server neohlásí
/// (`get_payment_capabilities`); bez něj appka beze změny (30 min, karta,
/// krypto). Kartová cesta se nemění.
extension _PaymentBank on _PaymentScreenState {
  /// Druh platby pro schopnosti serveru (KONTRAKT §1).
  String? get _bankKind {
    final c = _ctx;
    if (c == null) return 'booking';
    switch (c.flowType) {
      case PaymentFlowType.booking:
        return c.gear ? 'gear' : 'booking';
      case PaymentFlowType.extension:
        // Dny navíc / výměna z předplatného: převod ne (`subscription_booking`).
        if (isSubChange(c.pendingEditChanges)) return 'subscription_booking';
        return _isGearAdd ? 'gear_add' : 'change';
      case PaymentFlowType.shop:
        return 'shop';
      case PaymentFlowType.sos:
        return null;
    }
  }

  /// Druh nákupu pro volbu „Fakturovat na firmu“ (rezervace motorky, e-shop).
  String? get _companyKind {
    final c = _ctx;
    if (c == null || (c.flowType == PaymentFlowType.booking && !c.gear)) return 'booking';
    return c.flowType == PaymentFlowType.shop ? 'shop' : null;
  }

  bool get _companyShown {
    final k = _companyKind;
    return k != null && watchPayCaps(ref).companyFor(k);
  }

  /// Před každou platbou: firemní údaje uložit / smazat (jen když se volba
  /// ukazuje). false = chyba v údajích, platba nezačne.
  Future<bool> _commitCompany() async {
    final k = _companyKind;
    if (k == null || !readPayCaps(ref).companyFor(k)) return true;
    return _company.commit(context);
  }

  /// Další způsoby platby pod kartou: krypto + převod (stejné výjimky).
  Widget? _extraMethods(CardCharge charge) {
    if (!_cryptoAllowed(charge)) return null;
    final kind = _bankKind;
    final enabled = !_processing && !_expired;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      CryptoMethodRow(amountCzk: _bookingDue, enabled: enabled, onPick: _startCryptoPayment),
      if (kind != null) BankMethodRow(kind: kind, enabled: enabled, onTap: _startBankPayment),
    ]);
  }

  // -- Okno na zaplacení (booking_pay_window) --

  /// Hned po založení rezervace: vyžádat okno pro appku. Jen se SQL na
  /// serveru (jinak žádné volání navíc — dnešní 30 min).
  Future<void> _claimPayWindow(String bookingId) async {
    if (!readPayCaps(ref).fromServer) return;
    final w = await BankApi.payWindow(bookingId, claim: true);
    if (!mounted || w == null) return;
    _applyWindow(w);
  }

  /// Návrat k rozdělané rezervaci (panel, odkaz z e-mailu): skutečné okno
  /// serveru místo výpočtu z času vzniku.
  Future<void> _readPayWindow() async {
    final bid = _ctx?.bookingId;
    if (bid == null || _ctx?.flowType != PaymentFlowType.booking) return;
    PayCaps caps;
    try {
      caps = await ref.read(payCapsProvider.future).timeout(const Duration(seconds: 6));
    } catch (_) {
      return;
    }
    if (!mounted || !caps.fromServer) return;
    final w = await BankApi.payWindow(bid);
    if (!mounted || w == null || _completed) return;
    _applyWindow(w);
  }

  /// Odpočet a kartové okno podle serveru (`expires_at` proti `server_time`).
  void _applyWindow(PayWindow w) {
    if (w.claimed) _windowClaimed = true;
    final exp = w.expiresAt;
    if (exp == null || _cryptoUntil != null) return;
    _set(() {
      _deadline = exp;
      _cardDeadline = exp;
      _timeRemaining = _PaymentScreenState._fmtRemaining(exp.difference(DateTime.now()));
      if (exp.isAfter(DateTime.now())) _expired = false;
    });
    _countdownTimer?.cancel();
    _startCountdown();
  }

  /// Odpočet doběhl u rezervace, kterou drží server (okno / převod): appka ji
  /// neruší — zeptá se serveru. true = vyřízeno (zaplaceno / okno běží dál),
  /// false = vypršelo → hláška bez rušení.
  Future<bool> _serverStillHolds() async {
    final bid = _pendingBookingId;
    if (bid == null) return false;
    final w = await BankApi.payWindow(bid);
    if (!mounted || _completed) return true;
    if (w == null) return false;
    if (w.paid) {
      if (w.payChannel == 'qr' || w.payChannel == 'crypto') _cryptoPaid = true;
      await _onPaymentSuccess();
      return true;
    }
    final exp = w.expiresAt;
    if (w.open && exp != null && exp.isAfter(DateTime.now())) {
      _applyWindow(w);
      return true;
    }
    return false;
  }

  // -- Platba převodem --

  Future<void> _startBankPayment() async {
    if (_processing || _expired || _completed) return;
    if (!await _commitCompany()) return;
    if (!mounted) return;
    final locale = t(context).lang;
    _setProcessing(true);
    if (_isNewBooking) {
      _pendingBookingId ??= await _createDraftWithRecovery();
      if (_pendingBookingId == null) {
        if (!mounted) return;
        _setProcessing(false);
        if (!_completed) _showDraftFailure();
        return;
      }
      if (!mounted) return;
    }
    final r = await _createBankRequest(locale);
    if (!mounted) return;
    _setProcessing(false);
    final req = r.request;
    if (req == null) {
      _bankRefused(r);
      return;
    }
    await _openBank(req);
  }

  Future<BankCreateResult> _createBankRequest(String locale) {
    final bid = _pendingBookingId;
    final oid = _pendingOrderId;
    if (_ctx?.flowType == PaymentFlowType.extension && bid != null) {
      return BankApi.createChange(bookingId: bid, amount: _bookingDue, locale: locale, change: _extensionChangePayload);
    }
    if (_ctx?.flowType == PaymentFlowType.shop && oid != null) {
      return BankApi.createShop(orderId: oid, amount: _bookingDue, locale: locale);
    }
    if (bid != null) return BankApi.createBooking(bookingId: bid, locale: locale);
    return Future.value(const BankCreateResult(code: 'bank_unavailable'));
  }

  void _bankRefused(BankCreateResult r) {
    final refusal = r.refusal;
    if (refusal != null && !r.bankProblem) {
      _handleIntentError(refusal);
      return;
    }
    final tr = t(context);
    ref.invalidate(payCapsProvider);
    _showError(
      title: tr.tr('bankUnavailableTitle'),
      message: tr.tr(r.network ? 'bankNetBody' : 'bankUnavailableBody'),
      buttonLabel: tr.tr(r.network ? 'retry' : 'close'),
      onButton: r.network ? _startBankPayment : null,
      secondaryLabel: r.network ? tr.tr('close') : null,
    );
  }

  Future<void> _openBank(BankRequest req) async {
    final holds = _cryptoHolds;
    final bid = _pendingBookingId;
    final shown = holds && bid != null ? req.forBooking(bid) : req;
    _bankActive = true;
    final exp = shown.expiresAt;
    if (holds && exp != null) {
      // Volba QR posunula okno rezervace na „teď + lhůta“ (jako web).
      _windowClaimed = true;
      _set(() {
        _deadline = exp;
        _cardDeadline = exp;
        _timeRemaining = _PaymentScreenState._fmtRemaining(exp.difference(DateTime.now()));
      });
    }
    ref.invalidate(pendingBookingFabProvider);
    final locale = t(context).lang;
    final res = await context.push<BankPayResult>(
      Routes.bankPay,
      extra: BankPayArgs(
        request: shown,
        title: _displayLabel,
        holdsBooking: holds,
        renew: holds ? null : () async => (await _createBankRequest(locale)).request,
      ),
    );
    if (!mounted) return;
    _bankActive = false;
    final tr = t(context);
    switch (res?.exit ?? BankPayExit.later) {
      case BankPayExit.paid:
        await _onServerPaid('${_ctx?.label ?? tr.tr('bookingReservation')}: ${Money.czk(res!.request.amount)} (${tr.tr('bankPayTitle')})');
      case BankPayExit.other:
        ref.invalidate(pendingBookingFabProvider);
      case BankPayExit.cancelled:
        showMotoGoToast(context, icon: '✓', title: tr.tr('bankCancelledToast'), message: tr.tr('bankCancelledToastSub'));
      case BankPayExit.cancelBooking:
        if (bid == null) return;
        final done = await cancelPendingBookingFlow(
            context, ref, PendingBooking(id: bid, totalPrice: _bookingDue, createdAt: DateTime.now()));
        if (!done || !mounted) return;
        _completed = true;
        _countdownTimer?.cancel();
        ref.read(paymentContextProvider.notifier).state = null;
        ref.invalidate(reservationsProvider);
        context.go(Routes.reservations);
      case BankPayExit.expired:
        _onTimeout();
      case BankPayExit.later:
        _onCryptoEnded(failed: false, bank: true);
    }
  }
}
