part of 'reservation_edit_screen.dart';

// Úprava výpůjčky z PŘEDPLATNÉHO (5.0.5, P10 §4, P11a §3.1–3.5, P12 §6).
//  • Termín, motorka a čas vyzvednutí = pravidla tarifu → VÝHRADNĚ server:
//    `subscription_change_booking` (suchý běh = náhled; dny navíc nad limit
//    za běžnou cenu se doplácí kartou cestou doplatku úpravy s `_sub_change`,
//    zapisuje server; jinak se změna uloží rovnou RPC, vratku za odebrané
//    placené dny posílá server).
//  • Místo / přistavení / čas vrácení / výbava = dnešní cesta (pojistka pustí
//    jen Δcena = Δdoprava; výbava 0 Kč). Obojí najednou → dva kroky
//    (`sub_two_steps`, nejdřív termín, pak místo).
//  • Doprava se slevou předplatitele podle sazby zamčené na rezervaci.

extension _EditSub on _EditState {
  bool get _isSub => _booking?.isSubscription ?? false;

  /// Strana dopravy se slevou předplatitele (sazba z rezervace, P9 §2).
  double _subFee(double regular) {
    final s = _booking?.sub;
    if (s == null || !s.deliveryDiscount || regular <= 0) return regular;
    return subscriberDeliverySide(regular, s.deliveryKmRate!, base: s.deliveryBaseFee ?? 1000);
  }

  /// Storno zdarma předplatitele (P13 A1): zkrácení / posun NEAKTIVNÍ
  /// rezervace se 100% vratkou; null = dnešní pásma (i když RPC chybí).
  int? get _freeStornoPct {
    if (_isActive || _booking == null) return null;
    final terms = ref.read(bookingCancelTermsProvider(widget.bookingId)).valueOrNull;
    return terms != null && terms.freeCancel ? 100 : null;
  }

  bool get _subPickupTimeChanged =>
      !_isActive && _pickupTouched && _hm(_pickupTime) != _hm(_booking!.pickupTime ?? '09:00');

  /// Změněná část, kterou posuzují pravidla tarifu (termín / motorka / čas).
  bool get _subRentalChanged {
    final b = _booking;
    if (b == null || !b.isSubscription || _newStart == null || _newEnd == null) return false;
    return !_sameDay(_newStart!, b.startDate) ||
        !_sameDay(_newEnd!, b.endDate) ||
        (_newMotoId != null && _newMotoId != b.motoId) ||
        _subPickupTimeChanged;
  }

  /// Změna místa / dopravy / času vrácení / výbavy (dnešní cesta úpravy).
  bool _subOtherChanged(EditPriceCalc c) {
    final b = _booking!;
    bool del(String? m) => m == 'delivery';
    return del(_pickupMethod) != del(b.pickupMethod) ||
        del(_returnMethod) != del(b.returnMethod) ||
        c.pickupAddressChanged ||
        c.returnAddressChanged ||
        c.deliveryFeeDelta != 0 ||
        _hm(_returnTime) != _hm(b.returnTime ?? '19:00') ||
        c.extrasChanged ||
        _ownGearChanged ||
        _riderSize(_helmetSize) != b.helmetSize ||
        _riderSize(_jacketSize) != b.jacketSize ||
        _riderSize(_pantsSize) != b.pantsSize ||
        _bootsSize != b.bootsSize ||
        _riderSize(_glovesSize) != b.glovesSize ||
        _passengerHelmetSize != b.passengerHelmetSize ||
        _passengerJacketSize != b.passengerJacketSize ||
        _passengerPantsSize != b.passengerPantsSize ||
        _passengerBootsSize != b.passengerBootsSize ||
        _passengerGlovesSize != b.passengerGlovesSize;
  }

  /// Jen zkrácení: stejná motorka a méně dní než dosud.
  bool get _subShortening {
    final b = _booking;
    if (b == null || _newStart == null || _newEnd == null) return false;
    if (_newMotoId != null && _newMotoId != b.motoId) return false;
    return _newEnd!.difference(_newStart!).inDays < b.endDate.difference(b.startDate).inDays;
  }

  String get _subKey =>
      '${subDay(_newStart!)}|${subDay(_newEnd!)}|${_newMotoId ?? ''}|${_subPickupTimeChanged ? _hm(_pickupTime) : ''}';

  /// Náhled serveru platí pro aktuální výběr.
  bool get _subQuoteFresh => _subQuote != null && _subQuoteKey == _subKey && !_subQuoting;

  /// Rozdíl ceny ze suchého běhu (kladný = doplatek dnů navíc).
  double get _subNet {
    if (!_subRentalChanged || !_subQuoteFresh || !_subQuote!.success) return 0;
    final q = _subQuote!;
    return q.flag('payment_required') ? q.numOf('net_diff').toDouble() : -q.numOf('refund_amount').toDouble();
  }

  /// Vyžádá suchý běh pro aktuální výběr (jednou na kombinaci).
  void _subEnsureQuote() {
    if (!_subRentalChanged) return;
    final k = _subKey;
    if (k == _subQuoteKey) return;
    _subQuoteKey = k;
    _subQuoting = true;
    final b = _booking!;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final r = await SubscriptionApi.changeBooking(b.id,
          start: _newStart, end: _newEnd,
          motoId: _newMotoId != b.motoId ? _newMotoId : null,
          pickupTime: _subPickupTimeChanged ? _hm(_pickupTime) : null);
      if (_subQuoteKey != k) return;
      _set(() {
        _subQuote = r;
        _subQuoting = false;
      });
    });
  }

  void _subRequote() => _set(() => _subQuoteKey = null);

  void _subResetRental() => _set(() {
        final b = _booking!;
        _newStart = b.startDate;
        _newEnd = b.endDate;
        _newMotoId = b.motoId;
        _pickupTime = _hm(b.pickupTime ?? '09:00');
        _pickupTouched = false;
      });

  /// Vrátí změnu místa / dopravy (krok 1 ze dvou: nejdřív termín).
  void _subResetPlace() => _set(() {
        final b = _booking!;
        _pickupMethod = b.pickupMethod == 'delivery' ? 'delivery' : 'store';
        _returnMethod = b.returnMethod == 'delivery' ? 'delivery' : 'store';
        _pickupAddrNew = null;
        _returnAddrNew = null;
        _pickupDelivFee = 0;
        _returnDelivFee = 0;
      });

  Map<SubNext, VoidCallback> _subActions(VoidCallback close) => {
        SubNext.otherDates: () {
          close();
          _subResetRental();
        },
        SubNext.otherMoto: () {
          close();
          _set(() => _newMotoId = _booking!.motoId);
        },
        SubNext.upgrade: () {
          close();
          context.push(kSubManageRoute);
        },
        SubNext.manage: () {
          close();
          context.push(kSubManageRoute);
        },
        SubNext.newRegular: () {
          close();
          context.push(Routes.search);
        },
        SubNext.myReservations: () {
          close();
          context.go(Routes.reservations);
        },
        SubNext.retry: () {
          close();
          _subRequote();
        },
        SubNext.datesFirst: () {
          close();
          _subResetPlace();
        },
      };

  void _subSheet(String? code, {Map<String, dynamic> params = const {}, DateTime? next}) {
    showSubRefusalSheet(
      context,
      (sheet) => SubRefusalCard.of(sheet,
          code: code,
          params: params,
          nextPossible: next,
          where: SubWhere.edit,
          on: _subActions(() => Navigator.of(sheet).pop()),
          onBack: () => Navigator.of(sheet).pop()),
    );
  }

  /// Karta v úpravě: náhled pravidel tarifu / zamítnutí s dalším krokem.
  Widget? _subSection() {
    if (!_isSub) return null;
    final tr = t(context);
    Widget wrap(Widget child) => Padding(padding: const EdgeInsets.fromLTRB(16, 12, 16, 0), child: child);
    if (!_subRentalChanged) return wrap(_subNote(tr.tr('subEdCoveredNote')));
    _subEnsureQuote();
    final q = _subQuote;
    if (!_subQuoteFresh || q == null) return wrap(_subNote(tr.tr('subBkChecking')));
    if (!q.success) {
      return wrap(SubRefusalCard.of(context,
          key: const ValueKey('sub-edit-refusal'),
          code: q.error,
          params: q.params,
          nextPossible: q.nextPossible,
          where: SubWhere.edit,
          on: _subActions(() {}),
          onBack: _subResetRental));
    }
    final lines = <String>[
      subEditPriceLine(tr, q, shortening: _subShortening),
      if (q.dateOf('conditional_until') != null)
        tr.trArgs('subBkConditional', {'date': _fmt(q.dateOf('conditional_until'))}),
    ];
    return wrap(_subNote(lines.join('\n'), ok: true));
  }

  Widget _subNote(String text, {bool ok = false}) {
    if (MgV2.on(context)) return ResEditNoteV2(text, ok: ok);
    return Container(
      key: const ValueKey('sub-edit-note'),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: MotoGoColors.greenPale, borderRadius: BorderRadius.circular(12)),
      child: Text(text, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: MotoGoColors.greenDarker)),
    );
  }

  /// Uložení změny termínu / motorky / času výpůjčky z předplatného.
  /// Termín + místo naráz (P13 D): server je ukládá zvlášť (`sub_two_steps`),
  /// appka proto oba kroky udělá sama — nejdřív termín (pravidla tarifu),
  /// hned potom místo dnešní cestou. Jen když termín nic nestojí a nemění se
  /// motorka; s doplatkem dnů navíc zůstávají dva kroky (nejdřív zaplatit).
  Future<void> _subSave(EditPriceCalc calc) async {
    final tr = t(context);
    final other = _subOtherChanged(calc);
    final q = _subQuote;
    if (!_subQuoteFresh || q == null) {
      showMotoGoToast(context, icon: '⏳', title: tr.tr('subBkChecking'), message: '');
      return;
    }
    if (!q.success) {
      _subSheet(q.error, params: q.params, next: q.nextPossible);
      return;
    }
    final b = _booking!;
    final moto = _newMotoId != b.motoId ? _newMotoId : null;
    if (other && (q.flag('payment_required') || moto != null)) {
      _subSheet('sub_two_steps');
      return;
    }
    if (!await _baselineStillValid()) return;
    if (!mounted || await blockIfSurchargePending(context, widget.bookingId)) return;
    if (!mounted) return;
    final pt = _subPickupTimeChanged ? _hm(_pickupTime) : null;
    if (q.flag('payment_required')) {
      // Dny navíc za běžnou cenu — částku určil server; zapíše ji server po platbě.
      ref.read(paymentContextProvider.notifier).state = PaymentContext(
        flowType: PaymentFlowType.extension,
        bookingId: b.id,
        amount: q.numOf('net_diff').toDouble(),
        label: tr.tr('subEdExtraLabel'),
        pendingEditChanges: subChangePending(
          start: _newStart!,
          end: _newEnd!,
          motoId: moto,
          pickupTime: pt,
          oldTotal: b.totalPrice,
          newTotal: q.numOf('new_total'),
          extraDays: q.payableExtraDays,
        ),
      );
      context.push(Routes.payment);
      return;
    }
    _set(() => _saving = true);
    final r = await SubscriptionApi.changeBooking(b.id,
        start: _newStart, end: _newEnd, motoId: moto, pickupTime: pt, dryRun: false);
    if (!mounted) return;
    _set(() => _saving = false);
    if (!r.success) {
      _subQuoteKey = null;
      _subSheet(r.error, params: r.params, next: r.nextPossible);
      return;
    }
    ref.invalidate(reservationsProvider);
    ref.invalidate(reservationByIdProvider(widget.bookingId));
    ref.invalidate(doorCodesProvider(widget.bookingId));
    ref.invalidate(bookingGateInfoProvider(widget.bookingId));
    ref.invalidate(mySubscriptionProvider);
    final refund = r.numOf('refund_amount');
    if (other) {
      // Krok 2: termín je zapsaný → nový výchozí stav rezervace (volby
      // místa / výbavy zůstávají) a uložení místa dnešní cestou.
      Reservation? fresh;
      try {
        fresh = await ref.read(reservationByIdProvider(widget.bookingId).future).timeout(const Duration(seconds: 15));
      } catch (_) {
        fresh = null;
      }
      if (!mounted) return;
      showMotoGoToast(context,
          icon: '✓',
          title: tr.tr('subEdTermSaved'),
          message: refund > 0 ? tr.trArgs('subEdRefundDone', {'amount': Money.czk(refund)}) : '');
      if (fresh == null) {
        // Nový stav se nepodařilo načíst — termín platí, místo uloží
        // zákazník znovu po načtení (nic se neztratilo).
        await _loadBooking();
        return;
      }
      final f = fresh;
      _set(() {
        _booking = f;
        _newStart = f.startDate;
        _newEnd = f.endDate;
        _pickupTouched = false;
        _subQuote = null;
        _subQuoteKey = null;
      });
      await _save();
      return;
    }
    _showConfirmation(
      title: tr.tr('changesSavedTitle'),
      message: [
        tr.tr('changesSaved'),
        tr.tr('reservationRange').replaceAll('{start}', _fmt(_newStart)).replaceAll('{end}', _fmt(_newEnd)),
        if (refund > 0) tr.trArgs('subEdRefundDone', {'amount': Money.czk(refund)}),
      ].join('\n'),
      isRefund: refund > 0,
      pickupMotoId: moto,
    );
  }
}
