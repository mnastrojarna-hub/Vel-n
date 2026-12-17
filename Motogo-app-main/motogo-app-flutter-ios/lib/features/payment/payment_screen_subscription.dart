part of 'payment_screen.dart';

/// MotoGo24 Předplatné při platbě NOVÉ rezervace (5.0.5, P3 §2, P11a §2):
/// rezervace vzniká beze změny (`_createDraftBooking`, běžná cena), doplňky
/// se uloží PŘED uplatněním (P11a §2.3) a hned potom:
///  • výpůjčka z předplatného → `apply_subscription_to_booking` (0 Kč =
///    server rovnou potvrdí; s dopravou zaplatit serverovou částku),
///  • běžná rezervace aktivního předplatitele s dopravou →
///    `apply_subscriber_delivery` (sleva na dopravu, platí se částka serveru).
/// Zamítnutí = důvod + další krok (běžná cena / jiný termín) + Zpět.
extension _PaymentSubscription on _PaymentScreenState {
  SubBookingState? get _subState => _isNewBooking ? ref.read(bookingSubStateProvider) : null;

  /// Výpůjčka se uhradí z předplatného (ještě neuplatněno).
  bool get _subWillApply => !_subDone && (_subState?.applies ?? false);

  /// Běžná rezervace předplatitele s dopravou čeká na slevu serveru.
  bool get _subDeliveryPending =>
      !_subDone &&
      !(_subState?.applies ?? false) &&
      (_subState?.sub.deliveryDiscount ?? false) &&
      ref.read(priceBreakdownProvider).deliveryFee > 0;

  /// Krok předplatného před platbou. true = tok vyřízen (úspěch / hláška),
  /// false = pokračovat běžnou platbou (s částkou serveru v `_serverAmount`).
  Future<bool> _subscriptionStep() async {
    _setProcessing(true);
    _pendingBookingId ??= await _createDraftWithRecovery();
    if (!mounted) return true;
    if (_pendingBookingId == null) {
      _setProcessing(false);
      if (!_completed) _showDraftFailure();
      return true;
    }
    final id = _pendingBookingId!;
    await (_extrasSave ?? Future<void>.value());
    if (!mounted) return true;
    if (!_subWillApply) {
      await _subscriptionDelivery(id);
      if (!mounted) return true;
      _setProcessing(false);
      return false;
    }
    final r = await SubscriptionApi.applyToBooking(id);
    if (!mounted) return true;
    if (!r.success) {
      _setProcessing(false);
      _showSubRefusal(r);
      return true;
    }
    _subDone = true;
    // „Doplatit dny navíc“ z formuláře → nabídne se hned po potvrzení.
    final wish = subExtraWishFor(_subState, ref.read(bookingSubExtraProvider));
    ref.read(subExtraAfterProvider.notifier).state = wish == null ? null : SubExtraAfter(id, wish);
    ref.read(bookingSubExtraProvider.notifier).state = null;
    final total = r.numOf('total').toDouble();
    if (r.flag('confirmed') || r.str('payment_status') == 'paid') {
      // Server výpůjčku za 0 Kč rovnou potvrdil — žádná platba ani karta.
      _markSubmitted();
      showMotoGoToast(context,
          icon: '✓',
          title: t(context).tr('confirmed'),
          message: t(context).trArgs('subPaidFree', {'plan': subPriceInfoOf(_subState)?.plan ?? ''}).trim());
      ref.invalidate(mySubscriptionProvider);
      await _onPaymentSuccess();
      return true;
    }
    // K úhradě zbývá jen doprava se slevou tarifu (nebo 0 → potvrzení
    // přes `process-payment` jako u rezervace zdarma).
    _set(() => _serverAmount = total < 0 ? 0 : total);
    _setProcessing(false);
    return false;
  }

  /// Sleva na dopravu předplatitele (P9 část A). Chyba = běžná cena (nic
  /// se nerozbije; `process-payment` slevu přizná sám — P11a §2.6).
  Future<void> _subscriptionDelivery(String id) async {
    final r = await SubscriptionApi.applyDelivery(id);
    _subDone = true;
    if (!mounted || !r.success) return;
    final total = r.data['total'];
    if (total is num) _set(() => _serverAmount = total.toDouble());
  }

  /// Zamítnutí při uplatnění (pravidla se mohla změnit od kontroly ve
  /// formuláři): důvod + „Pokračovat za běžnou cenu“ / změnit termín + Zpět.
  void _showSubRefusal(SubResult r) {
    final code = r.error;
    if (code == 'network') {
      _showError(
        title: t(context).tr('subPayFailTitle'),
        message: subRefusal('network', tr: t(context).trArgs).why,
        buttonLabel: t(context).tr('retry'),
        onButton: _doPayment,
        secondaryLabel: t(context).tr('close'),
      );
      return;
    }
    final key = _subState?.key;
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheet) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
          child: Material(
            color: Colors.white,
            borderRadius: BorderRadius.circular(18),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: SubRefusalCard.of(
                sheet,
                code: code,
                params: r.params,
                nextPossible: r.nextPossible,
                args: {
                  'date': r.nextPossible == null ? '' : '${r.nextPossible!.day}. ${r.nextPossible!.month}. ${r.nextPossible!.year}',
                  'n': r.params['max_days'] ?? '',
                },
                on: {
                  SubNext.regular: () {
                    Navigator.of(sheet).pop();
                    // Výslovná volba běžné ceny: rezervace zůstává běžná a platí
                    // se jako dnes (částka z formuláře, sleva na dopravu serverem).
                    ref.read(bookingSubOptOutProvider.notifier).state = key;
                    _set(() => _serverAmount = null);
                  },
                  SubNext.otherDates: () {
                    Navigator.of(sheet).pop();
                    _onBack();
                  },
                  SubNext.bookFrom: () {
                    Navigator.of(sheet).pop();
                    _onBack();
                  },
                  SubNext.shorten: () {
                    Navigator.of(sheet).pop();
                    _onBack();
                  },
                  SubNext.retry: () {
                    Navigator.of(sheet).pop();
                    _doPayment();
                  },
                  SubNext.manage: () {
                    Navigator.of(sheet).pop();
                    context.push(kSubManageRoute);
                  },
                },
                onBack: () => Navigator.of(sheet).pop(),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
