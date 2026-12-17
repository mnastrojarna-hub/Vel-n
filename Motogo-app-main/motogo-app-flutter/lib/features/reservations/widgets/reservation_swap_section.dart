import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme.dart';
import '../../../core/router.dart';
import '../../../core/currency.dart';
import '../../../core/widgets/net_image.dart';
import '../../../core/i18n/i18n_provider.dart';
import '../../../core/supabase_client.dart';
import '../../auth/widgets/toast_helper.dart';
import '../../catalog/moto_model.dart';
import '../../catalog/catalog_provider.dart';
import '../../booking/booking_validator.dart';
import '../../payment/payment_provider.dart';
import '../../payment/net_error.dart';
import '../../payment/payment_refusals.dart' show PaymentRefusals;
import '../../subscription/subscription_refusal.dart';
import '../../payment/widgets/card_rounding_note.dart';
import 'reservation_edit_states.dart' show blockIfSurchargePending;
import '../reservation_models.dart';
import 'reservation_edit_widgets.dart';
import '../../../core/v2/flag/v2_scope.dart';
import '../v2/res_edit_swap_v2.dart';
import '../v2/res_swap_date_sheet_v2.dart';
import '../../../core/date_days.dart';
import '../../../core/booking_rules.dart';

/// Výměna motorky uprostřed rezervace.
/// Zákazník od zvoleného data (a času) přejede na novou motorku. Na pozadí vznikne
/// DRUHÁ navazující rezervace na novou motorku (RPC split_booking_moto_swap) —
/// tu je potřeba zaplatit (dokončí se z přehledu rezervací); nevyužité dny původní
/// motorky se po zaplacení vrátí. Switch proběhne předávacím protokolem na pobočce.
class SwapMotoSection extends ConsumerStatefulWidget {
  final Reservation booking;
  /// Skupiny ŘP zákazníka (`profiles.license_group[]`); prázdné = nefiltrovat.
  final List<String> userLicenseGroups;

  /// Volá se po úspěšné výměně — parent zobrazí potvrzení / refresh.
  final void Function(DateTime swapDate, String swapTime, String newMotoName, String newMotoId) onSwapped;

  const SwapMotoSection({
    super.key,
    required this.booking,
    required this.userLicenseGroups,
    required this.onSwapped,
  });

  @override
  ConsumerState<SwapMotoSection> createState() => _SwapMotoSectionState();
}

class _SwapMotoSectionState extends ConsumerState<SwapMotoSection> {
  DateTime? _swapDate;
  String _swapTime = '09:00';
  String? _newMotoId;
  bool _saving = false;
  String? _branch; // filtr dle pobočky (null = všechny)

  // Dostupnost kandidátních motorek od data výměny do konce rezervace.
  // motoId -> volná? (null = ještě nezjištěno / počítá se).
  final Map<String, bool> _avail = {};
  bool _availLoading = false;
  bool _availInit = false;
  int _availToken = 0; // proti zápisu zastaralého výsledku při rychlé změně data

  // Náhled cenového rozdílu (net z dry-run): >0 doplatek, <0 vratka, 0 beze změny.
  double? _net;
  bool _netLoading = false;
  int _netToken = 0;

  DateTime get _rangeStart {
    final b = widget.booking.startDate;
    final start = DateTime(b.year, b.month, b.day);
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    // U probíhající rezervace nelze měnit do minulosti — nejdříve dnes.
    return start.isBefore(today) ? today : start;
  }

  DateTime get _rangeEnd {
    final b = widget.booking.endDate;
    return DateTime(b.year, b.month, b.day);
  }

  @override
  void initState() {
    super.initState();
    // Stará značka 00:01 („kdykoliv během prvního dne“) — jako výchozí čas
    // výměny nedává smysl, nabídnout běžných 09:00.
    final pt = widget.booking.pickupTime ?? '09:00';
    _swapTime = isLegacyAllDayPickupTime(pt) ? '09:00' : pt;
    // Default: den po začátku dostupného rozsahu (výměna „uprostřed"),
    // clamp do rozsahu; u jednodenního rozsahu = první den.
    final first = _rangeStart;
    var d = nextCalendarDay(first);
    if (d.isAfter(_rangeEnd)) d = first;
    _swapDate = d;
  }

  bool _licenseOk(Motorcycle m) {
    if (widget.userLicenseGroups.isEmpty) return true;
    return BookingValidator.checkLicense(
          userLicenseGroups: widget.userLicenseGroups,
          motoLicenseGroups: m.licenseGroupsOrFallback,
        ) ==
        null;
  }

  /// Kandidáti = active/maintenance motorky (motorcyclesProvider), bez aktuální,
  /// filtr dle ŘP zákazníka.
  List<Motorcycle> _candidates(List<Motorcycle> motos) => motos
      .where((m) => m.id != widget.booking.motoId)
      .where(_licenseOk)
      .toList();

  /// Přepočítá dostupnost všech kandidátů od data výměny do konce rezervace.
  Future<void> _recomputeAvail(List<Motorcycle> motos) async {
    final date = _swapDate;
    if (date == null) return;
    final token = ++_availToken;
    setState(() => _availLoading = true);
    final cands = _candidates(motos);
    final results = await Future.wait(cands.map((m) => checkMotoAvailability(
          m.id,
          date,
          _rangeEnd,
          excludeBookingId: widget.booking.id,
        )));
    if (!mounted || token != _availToken) return;
    final map = <String, bool>{};
    for (var i = 0; i < cands.length; i++) {
      map[cands[i].id] = results[i];
    }
    setState(() {
      _avail
        ..clear()
        ..addAll(map);
      _availLoading = false;
    });
  }

  /// Náhled cenového rozdílu pro zvolené datum + motorku (server-side dry-run,
  /// stejná RPC jako potvrzení — zahrnuje i věrnostní slevu). Nic nezapisuje.
  Future<void> _recomputeNet() async {
    final date = _swapDate;
    final motoId = _newMotoId;
    final token = ++_netToken;
    if (date == null || motoId == null) {
      setState(() { _net = null; _netLoading = false; });
      return;
    }
    setState(() { _net = null; _netLoading = true; });
    try {
      final res = await MotoGoSupabase.client.rpc('split_booking_moto_swap', params: {
        'p_booking_id': widget.booking.id,
        'p_new_moto_id': motoId,
        'p_swap_date': date.toIso8601String().substring(0, 10),
        'p_swap_time': _swapTime,
        'p_dry_run': true,
      });
      if (!mounted || token != _netToken) return;
      setState(() {
        _net = (res is Map && res['success'] == true) ? ((res['net'] as num?)?.toDouble() ?? 0) : null;
        _netLoading = false;
      });
    } catch (_) {
      if (mounted && token == _netToken) setState(() => _netLoading = false);
    }
  }

  Future<void> _pickDate() async {
    // v2: light calendar sheet (same range, same result path); v1: dialog.
    final picked = MgV2.on(context)
        ? await showSwapDateSheetV2(context,
            first: _rangeStart, last: _rangeEnd, initial: _swapDate ?? _rangeStart, title: t(context).tr('swap.pickDate'))
        : await showDatePicker(
      context: context,
      initialDate: _swapDate ?? _rangeStart,
      firstDate: _rangeStart,
      lastDate: _rangeEnd,
      helpText: t(context).tr('swap.pickDate'),
    );
    if (picked != null && mounted) {
      setState(() {
        _swapDate = DateTime(picked.year, picked.month, picked.day);
        _newMotoId = null; // dostupnost se změnou data přepočítá
      });
      _recomputeNet(); // reset náhledu ceny (motorka zrušena)
      final motos = ref.read(motorcyclesProvider).valueOrNull;
      if (motos != null) _recomputeAvail(motos);
    }
  }

  bool _rpcOk(dynamic res) => res is Map && res['success'] == true;

  /// Po ztracené odpovědi COMMITu: true = výměna je zapsaná (dry-run hlásí
  /// `already_split` / `invalid_new_moto`, stejně jako PaymentScreen), false =
  /// prokazatelně nezapsaná, null = nejde ověřit (pořád bez spojení).
  Future<bool?> _swapCommittedAfterNetError(Map<String, dynamic> params) async {
    try {
      final res = await MotoGoSupabase.client.rpc('split_booking_moto_swap',
          params: {...params, 'p_dry_run': true}).timeout(const Duration(seconds: 15));
      final code = res is Map ? res['error']?.toString() : null;
      if (code == 'already_split' || code == 'invalid_new_moto') return true;
      return _rpcOk(res) ? false : null;
    } catch (_) {
      return null;
    }
  }

  /// Hláška DB pojistky „vozík jen na obslužné pobočce" (ERRCODE 23514,
  /// `trg_check_trailer_overlap`, 20260921g). Do klienta nechodí jako kód, jen
  /// jako text. Tentýž trigger hlásí ještě obsazenost kusu vozíku —
  /// `trailer_unavailable: <uuid>` (23505), viz `_isTrailerOccupiedError`.
  static bool _isTrailerBranchError(String e) => e.contains('obslužné pobočky');

  /// Dvojí rezervace téhož kusu vozíku (`trailer_unavailable: <uuid>`, 23505) —
  /// bez mapování by se zákazníkovi ukázal kód s UUID.
  static bool _isTrailerOccupiedError(String e) => e.contains('trailer_unavailable');

  /// Namapuje chybový kód RPC na hlášku a zobrazí toast.
  void _showSwapError(dynamic res) {
    if (!mounted) return;
    final code = (res is Map ? res['error']?.toString() : null) ?? '';
    // Stejné přesné texty jako odmítnutí platby (co se stalo, že se nic
    // nestrhlo, co udělat — D5), viz PaymentRefusals.swapCodes.
    final key = PaymentRefusals.swapCodes[code];
    // Výpůjčka z předplatného: pravidla tarifu (pobočka, ŘP, navazující
    // výměna…) → důvod a rada z hlášek předplatného.
    final sub = key == null && widget.booking.isSubscription && kSubKnownCodes.contains(code)
        ? subRefusal(code, tr: t(context).trArgs, params: res is Map && res['params'] is Map
            ? Map<String, dynamic>.from(res['params'] as Map) : const {}, where: SubWhere.edit)
        : null;
    final msg = (key != null ? t(context).tr(key) : null) ??
        (sub != null ? '${sub.why} ${sub.how}' : null) ??
        <String, String>{
          // 20260921d: rezervace s vozíkem nesmí přejet na samoobslužnou
          // pobočku — RPC to vrátí už v dry-runu, tedy PŘED platbou.
          'trailer_staffed_only': t(context).tr('fxTrailerStaffedOnly'),
        }[code] ??
        // RPC vrací jen KÓDY; texty triggeru (trg_check_trailer_overlap) chodí
        // jako PostgrestException a mapuje je vnější catch přes
        // _isTrailerBranchError / _isTrailerOccupiedError. Neznámý kód →
        // srozumitelná rada místo holého „Chyba".
        t(context).tr('pdSwapUnknown');
    showMotoGoToast(context, icon: '⚠️', title: t(context).error, message: msg);
  }

  /// Dvoukrokový flow výměny — POŘADÍ: dry-run → net>0 vypořádej platbou → COMMIT.
  ///  1) `p_dry_run:true` zjistí `net` (kolik zákazník doplatí >0 / dostane <0), nic nezapíše.
  ///  2) net>0 → doplatek přes STÁVAJÍCÍ edit-platbu (extension) a COMMIT až PO úspěšné platbě
  ///     (řeší payment_screen přes speciální klíč `_swap_commit`).
  ///  3) net<=0 → rovnou COMMIT s `p_settle_refund:true` — vratku na PŮVODNÍ rezervaci
  ///     dispatchne RPC server-side AŽ PO úspěšném zápisu. Klientský refund před commitem
  ///     nechával při selhaném commitu „osiřelou" vratku a vedl k duplicitním dobropisům
  ///     (incident DB-2026-0008/-0009, 21.8.2026 — parita s webem).
  Future<void> _confirm() async {
    final date = _swapDate;
    final motoId = _newMotoId;
    if (date == null || motoId == null || _saving) return;
    setState(() => _saving = true);
    final swapDateStr = date.toIso8601String().substring(0, 10);
    final swapParams = <String, dynamic>{
      'p_booking_id': widget.booking.id,
      'p_new_moto_id': motoId,
      'p_swap_date': swapDateStr,
      'p_swap_time': _swapTime,
    };
    try {
      // 1) DRY RUN — spočítej net, nic nezapisuj.
      final dry = await MotoGoSupabase.client.rpc('split_booking_moto_swap', params: {
        ...swapParams,
        'p_dry_run': true,
      }).timeout(const Duration(seconds: 15));
      if (!_rpcOk(dry)) {
        _showSwapError(dry);
        return;
      }
      final net = (dry is Map ? (dry['net'] as num?)?.toDouble() : null) ?? 0;

      // 2a) DOPLATEK (net>0) — přes stávající edit-platbu (extension). COMMIT provede
      // server po úspěšné platbě (webhook / complete_extension), NIKDY před ní.
      // D1: doplatek do 1 Kč se neúčtuje (server výměnu zapíše bez platby),
      // 1–15 Kč se platí 15 Kč — platební obrazovka to ukáže předem.
      if (net > 0) {
        if (!mounted) return;
        // Předchozí doplatek této rezervace se ještě ověřuje → žádný druhý.
        if (await blockIfSurchargePending(context, widget.booking.id)) return;
        if (!mounted) return;
        final motos = ref.read(motorcyclesProvider).valueOrNull ?? const [];
        final newMoto = motos.where((m) => m.id == motoId).firstOrNull;
        ref.read(paymentContextProvider.notifier).state = PaymentContext(
          flowType: PaymentFlowType.extension,
          bookingId: widget.booking.id,
          amount: net,
          label: t(context).tr('swap.surchargeLabel'),
          pendingEditChanges: {
            // Nese parametry pro server-side COMMIT po zaplacení doplatku.
            // NEobsahuje žádné bookings sloupce → payment_screen nepošle `change`
            // do Stripe metadat a webhook původní rezervaci nezmění.
            '_swap_commit': {
              ...swapParams,
              // Výpůjčka z předplatného: server uzná jen `_sub_swap` (R2 6).
              if (widget.booking.isSubscription) 'sub': true,
              'new_moto_name': newMoto?.model ?? '',
              'swap_date': swapDateStr,
              'swap_time': _swapTime,
            },
          },
        );
        context.push(Routes.payment);
        return;
      }

      // 2b+3) net<=0 → rovnou COMMIT; vratku dispatchne server po úspěšném zápisu.
      // Předchozí ZAPLACENÁ výměna / úprava téže rezervace se ještě dokončuje
      // (webhook / fronta) → teď nic nezapisovat, jinak by ji dokončení přepsalo.
      if (!mounted) return;
      if (await blockIfSurchargePending(context, widget.booking.id)) return;
      dynamic commit;
      try {
        commit = await MotoGoSupabase.client.rpc('split_booking_moto_swap', params: {
          ...swapParams,
          'p_dry_run': false,
          'p_settle_refund': true,
        }).timeout(const Duration(seconds: 20));
      } catch (e) {
        if (!isNetworkError(e)) rethrow;
        // Odpověď se ztratila — výměna (i s vratkou) mohla na serveru proběhnout.
        // Než řekneme „nic se nezměnilo", ověříme to dry-runem.
        final done = await _swapCommittedAfterNetError(swapParams);
        if (done == false) rethrow; // prokazatelně nezapsáno → psEditNet
        if (done == null) {
          if (mounted) {
            showMotoGoToast(context,
                icon: '⏳',
                title: t(context).tr('psUncertainTitle'),
                message: t(context).tr('fxEditUncertain'),
                duration: const Duration(seconds: 8));
          }
          return;
        }
        commit = const {'success': true};
      }
      if (!_rpcOk(commit)) {
        _showSwapError(commit);
        return;
      }
      if (mounted) {
        final motos = ref.read(motorcyclesProvider).valueOrNull ?? const [];
        final newMoto = motos.where((m) => m.id == motoId).firstOrNull;
        widget.onSwapped(date, _swapTime, newMoto?.model ?? '', motoId);
      }
    } catch (e) {
      if (mounted) {
        // Výjimka z DB pojistky chodí jako PostgrestException s českým textem —
        // bez tohohle by se do toastu vypsala syrová včetně UUID motorky.
        final raw = '$e';
        debugPrint('[Swap] confirm failed: $e');
        showMotoGoToast(context,
            icon: '✗',
            title: t(context).error,
            message: _isTrailerBranchError(raw)
                ? t(context).tr('fxTrailerStaffedOnly')
                : _isTrailerOccupiedError(raw)
                    ? t(context).tr('swap.trailerOccupied')
                    : isNetworkError(e)
                        ? t(context).tr('psEditNet')
                        : t(context).tr('pdSwapUnknown'));
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  String _fmt(DateTime? d) => d == null ? '–' : '${d.day}.${d.month}.${d.year}';

  // Akce sdílené starým i v2 vzhledem (logika beze změny, jen vytažená).

  /// Čas výměny mění cenu (late sleva nového kusu) → nový náhled.
  void _onTime(String v) {
    setState(() => _swapTime = v);
    _recomputeNet();
  }

  /// Filtr dle pobočky — zvolená motorka mimo pobočku se odznačí.
  void _onBranch(String? v, AsyncValue<List<Motorcycle>> motosAsync) {
    final list = motosAsync.valueOrNull ?? const <Motorcycle>[];
    final keep = v == null || _newMotoId == null ||
        list.any((m) => m.id == _newMotoId && m.branchId == v);
    setState(() {
      _branch = v;
      if (!keep) _newMotoId = null;
    });
    if (!keep) _recomputeNet();
  }

  bool _trailerBlocked(Motorcycle m) => widget.booking.trailerMotoId != null && m.branchType == 'samoobslužná';

  void _tapMoto(Motorcycle m, bool selected) {
    setState(() => _newMotoId = selected ? null : m.id);
    _recomputeNet();
  }

  @override
  Widget build(BuildContext context) {
    final motosAsync = ref.watch(motorcyclesProvider);

    // První načtení dostupnosti po dodání seznamu motorek.
    final motosData = motosAsync.valueOrNull;
    if (motosData != null && !_availInit) {
      _availInit = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _recomputeAvail(motosData);
      });
    }

    final canConfirm = !_saving && _swapDate != null && _newMotoId != null;

    // v2 vzhled: tentýž stav, tytéž akce (res_edit_swap_v2.dart).
    if (MgV2.on(context)) {
      return SwapMotoViewV2(
        rangeText: '${t(context).tr('swap.rangeLabel')}: ${_fmt(widget.booking.startDate)} – ${_fmt(widget.booking.endDate)}',
        dateText: _fmt(_swapDate),
        onPickDate: _pickDate,
        timePicker: EditTimePicker(label: t(context).tr('swap.pickTime'), value: _swapTime, onChanged: _onTime),
        currentMotoName: widget.booking.motoName,
        branchFilter: EditBranchFilter(value: _branch, onChanged: (v) => _onBranch(v, motosAsync)),
        motos: motosAsync,
        candidates: (motos) => _candidates(motos).where((m) => _branch == null || m.branchId == _branch).toList(),
        avail: _avail,
        availLoading: _availLoading,
        selectedId: _newMotoId,
        trailerBlocked: _trailerBlocked,
        onTapMoto: _tapMoto,
        net: _net,
        netLoading: _netLoading,
        saving: _saving,
        canConfirm: canConfirm,
        onConfirm: _confirm,
      );
    }

    return Column(children: [
      // === INFO / CENA ===
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
        child: Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            color: MotoGoColors.greenPale,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: MotoGoColors.green, width: 1),
          ),
          child: Row(children: [
            const Icon(Icons.sync_alt, size: 18, color: MotoGoColors.greenDarker),
            const SizedBox(width: 8),
            Expanded(
                child: Text(t(context).tr('swap.priceNote'),
                    style: const TextStyle(
                        fontSize: 12, fontWeight: FontWeight.w700, color: MotoGoColors.greenDarker))),
          ]),
        ),
      ),

      // === DATUM + ČAS VÝMĚNY ===
      EditCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            const Icon(Icons.event, size: 16, color: MotoGoColors.dark),
            const SizedBox(width: 6),
            Text(t(context).tr('swap.title'),
                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: MotoGoColors.black)),
          ]),
          const SizedBox(height: 4),
          Text(t(context).tr('swap.subtitle'),
              style: const TextStyle(fontSize: 11, color: MotoGoColors.g400)),
          const SizedBox(height: 8),
          // Rozsah rezervace pro orientaci.
          Text(
            '${t(context).tr('swap.rangeLabel')}: ${_fmt(widget.booking.startDate)} – ${_fmt(widget.booking.endDate)}',
            style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: MotoGoColors.greenDark),
          ),
          const SizedBox(height: 8),
          GestureDetector(
            onTap: _pickDate,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: MotoGoColors.greenPale,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: MotoGoColors.green, width: 1.5),
              ),
              child: Row(children: [
                const Icon(Icons.calendar_month, size: 18, color: MotoGoColors.greenDarker),
                const SizedBox(width: 8),
                Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(t(context).tr('swap.pickDate'),
                      style: const TextStyle(fontSize: 9, fontWeight: FontWeight.w700, color: MotoGoColors.greenDark)),
                  Text(_fmt(_swapDate),
                      style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: MotoGoColors.black)),
                ])),
                const Icon(Icons.edit_calendar, size: 18, color: MotoGoColors.greenDark),
              ]),
            ),
          ),
          const SizedBox(height: 10),
          EditTimePicker(
            label: t(context).tr('swap.pickTime'),
            value: _swapTime,
            // Čas výměny mění cenu (late sleva nového kusu) → nový náhled.
            onChanged: _onTime,
          ),
        ]),
      ),

      // === NOVÁ MOTORKA ===
      EditCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            const Icon(Icons.motorcycle, size: 16, color: MotoGoColors.greenDark),
            const SizedBox(width: 6),
            Expanded(
                child: Text(t(context).tr('swap.pickMoto'),
                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: MotoGoColors.black))),
            if (_availLoading)
              const SizedBox(
                  width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: MotoGoColors.green)),
          ]),
          const SizedBox(height: 4),
          Text(
            '${t(context).tr('currentMoto')}: ${widget.booking.motoName}',
            style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: MotoGoColors.g400),
          ),
          const SizedBox(height: 8),
          // Filtr dle pobočky — zvolená motorka mimo pobočku se odznačí.
          EditBranchFilter(
            value: _branch,
            onChanged: (v) => _onBranch(v, motosAsync),
          ),
          motosAsync.when(
            data: (motos) {
              final cands = _candidates(motos)
                  .where((m) => _branch == null || m.branchId == _branch)
                  .toList();
              if (cands.isEmpty) {
                return Text(t(context).tr('swap.noMoto'),
                    style: const TextStyle(fontSize: 12, color: MotoGoColors.g400));
              }
              return Column(
                children: cands.map((m) {
                  final free = _avail[m.id];
                  // Vozík vydává jen OBSLUŽNÁ pobočka → s přiřazeným vozíkem
                  // nelze přejet na motorku ze samoobslužné — u REPLACE i SPLITu.
                  // Datově sice u SPLITu vozík zůstává na původní rezervaci,
                  // ale FYZICKY s ním zákazník dojede na samoobslužnou pobočku,
                  // kde ho nemá kdo převzít. Server to vrací už v dry-runu
                  // (split_booking_moto_swap rev.10, 20260921h), tedy PŘED platbou.
                  final trailerBlocked = _trailerBlocked(m);
                  final selectable = free == true && !trailerBlocked;
                  final selected = _newMotoId == m.id;
                  return GestureDetector(
                    onTap: selectable ? () => _tapMoto(m, selected) : null,
                    child: Opacity(
                      opacity: (free == false || trailerBlocked) ? 0.45 : 1,
                      child: Container(
                        margin: const EdgeInsets.only(bottom: 6),
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: selected ? MotoGoColors.greenPale : Colors.white,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(
                              color: selected ? MotoGoColors.green : MotoGoColors.g200, width: selected ? 2 : 1),
                        ),
                        child: Row(children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(6),
                            child: m.displayImage.isNotEmpty
                                ? MgImage(m.displayImage,
                                    thumbWidth: 150,
                                    width: 48,
                                    height: 36,
                                    fit: BoxFit.cover,
                                    error: Container(width: 48, height: 36, color: MotoGoColors.g200))
                                : Container(width: 48, height: 36, color: MotoGoColors.g200),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(m.model,
                                style: const TextStyle(
                                    fontSize: 12, fontWeight: FontWeight.w700, color: MotoGoColors.black)),
                            Text(
                              '${m.licenseGroupsOrFallback.where((g) => g != 'N').join(' / ').isEmpty ? '–' : m.licenseGroupsOrFallback.where((g) => g != 'N').join(' / ')} · ${m.priceLabel}/den',
                              style: const TextStyle(fontSize: 10, color: MotoGoColors.g400),
                            ),
                          ])),
                          const SizedBox(width: 6),
                          if (trailerBlocked)
                            // Pevný strop místo Flexible — Flexible by si ve Flex
                            // vzal polovinu řádku a stlačil sloupec s názvem motorky.
                            ConstrainedBox(
                                constraints: const BoxConstraints(maxWidth: 120),
                                child: Text(t(context).tr('swap.trailerStaffedOnly'),
                                    textAlign: TextAlign.end,
                                    style: const TextStyle(
                                        fontSize: 9,
                                        fontWeight: FontWeight.w800,
                                        color: MotoGoColors.red)))
                          else if (free == false)
                            Text(t(context).tr('swap.occupied'),
                                style: const TextStyle(
                                    fontSize: 10, fontWeight: FontWeight.w800, color: MotoGoColors.red))
                          else if (free == null && _availLoading)
                            const SizedBox(
                                width: 12,
                                height: 12,
                                child: CircularProgressIndicator(strokeWidth: 2, color: MotoGoColors.green))
                          else if (free == true)
                            const Icon(Icons.check_circle, size: 18, color: MotoGoColors.greenDarker),
                        ]),
                      ),
                    ),
                  );
                }).toList(),
              );
            },
            loading: () => const Center(child: CircularProgressIndicator(color: MotoGoColors.green)),
            error: (_, __) =>
                Text(t(context).tr('loadingError'), style: const TextStyle(color: MotoGoColors.red)),
          ),
        ]),
      ),

      // === CENOVÝ ROZDÍL (živý náhled z dry-run — doplatek / vratka) ===
      if (_newMotoId != null)
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            decoration: BoxDecoration(
              color: MotoGoColors.greenPale,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: MotoGoColors.green, width: 1.5),
            ),
            child: Row(children: [
              Icon(
                _net == null
                    ? Icons.payments
                    : _net! > 0.5
                        ? Icons.add_card
                        : _net! < -0.5
                            ? Icons.savings
                            : Icons.check_circle,
                size: 18,
                color: MotoGoColors.greenDarker,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  _net == null
                      ? t(context).tr('swap.net.title')
                      : _net! > 0.5
                          ? t(context).tr('swap.net.surcharge')
                          : _net! < -0.5
                              ? t(context).tr('swap.net.refund')
                              : t(context).tr('swap.net.same'),
                  style: const TextStyle(
                      fontSize: 12, fontWeight: FontWeight.w700, color: MotoGoColors.greenDarker),
                ),
              ),
              if (_netLoading)
                const SizedBox(
                    width: 16, height: 16,
                    child: CircularProgressIndicator(strokeWidth: 2, color: MotoGoColors.green))
              else if (_net != null && _net!.abs() > 0.5)
                Text(
                  '${_net! > 0 ? '+' : '−'}${Money.czk(_net!.abs())}',
                  style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w900, color: MotoGoColors.black),
                ),
            ]),
          ),
        ),
      // Minimum karty (D1): doplatek 1–15 Kč → kartou 15 Kč; do 1 Kč bez platby.
      if (_newMotoId != null && !_netLoading && (_net ?? 0) > 0)
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: CardRoundingNote(
              due: _net!, roundKey: 'pdRoundSwapHint', waiveKey: 'pdWaiveSwapHint', showLine: false),
        ),

      // === POTVRDIT ===
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
        child: SizedBox(
          height: 52,
          child: ElevatedButton(
            onPressed: canConfirm ? _confirm : null,
            style: ElevatedButton.styleFrom(
              backgroundColor: MotoGoColors.green,
              foregroundColor: Colors.black,
              disabledBackgroundColor: MotoGoColors.g200,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(50)),
            ),
            child: _saving
                ? const SizedBox(
                    width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.black))
                : Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Text(t(context).tr('swap.confirm'),
                        style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, letterSpacing: 0.3)),
                    const SizedBox(width: 6),
                    const Icon(Icons.arrow_forward, size: 16),
                  ]),
          ),
        ),
      ),
    ]);
  }
}
