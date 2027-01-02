import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import '../../core/widgets/moto_fx.dart';
import '../../core/router.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/supabase_client.dart';
import '../auth/auth_provider.dart';
import '../auth/widgets/toast_helper.dart';
import '../booking/booking_models.dart';
import '../booking/self_service_gear.dart';
import '../booking/booking_validator.dart';
import '../booking/widgets/address_picker.dart';
import '../catalog/moto_model.dart';
import '../catalog/catalog_provider.dart';
import '../loyalty/loyalty_provider.dart';
import '../payment/payment_provider.dart';
import '../payment/net_error.dart' show isNetworkError;
import 'reservation_models.dart';
import 'booking_extras_sync.dart';
import 'reservation_edit_price_calc.dart';
import 'reservation_edit_address.dart';
import 'reservation_provider.dart';
import 'booking_gate_provider.dart';
import 'widgets/reservation_edit_widgets.dart';
import 'widgets/reservation_edit_confirm_page.dart';
import 'widgets/reservation_edit_moto_section.dart';
import 'widgets/reservation_edit_extras_section.dart';
import 'widgets/reservation_edit_moto_extras.dart';
import '../gear_rental/gear_extras.dart' show gearExtraSel;
import 'widgets/reservation_edit_calendar_section.dart';
import 'widgets/reservation_swap_section.dart';
import 'edit_write_check.dart';
import 'widgets/reservation_edit_states.dart';
import '../payment/card_minimum.dart';
import '../payment/widgets/card_rounding_note.dart';
import '../../core/currency.dart';
import '../../core/booking_rules.dart';
import '../../core/feature_flags.dart';
import '../../core/widgets/pickup_location_link.dart';
import '../../core/widgets/mg_nav_controls.dart';
import '../../core/v2/flag/v2_scope.dart';
import 'v2/res_edit_view_v2.dart';
import 'gear/gear_edit_screen.dart';
import 'v2/res_edit_address_v2.dart';
import 'v2/res_edit_notes_v2.dart' show ResEditNoteV2;
import '../payment/sub_change.dart';
import '../subscription/subscription_api.dart';
import '../subscription/subscription_models.dart' show SubResult, subDay, subscriberDeliverySide;
import '../subscription/subscription_provider.dart' show mySubscriptionProvider, bookingCancelTermsProvider;
import '../subscription/sub_edit_lines.dart';
import '../subscription/subscription_refusal.dart';
import '../subscription/subscription_refusal_view.dart';
import '../subscription/subscription_routes.dart';

part 'reservation_edit_sub.dart';

/// Edit upcoming reservation — compact single-page layout.
/// Calendar supports both extend and shorten in one view.
/// Moto change with ŘP validation. Price diff with payment gate.
class ReservationEditScreen extends ConsumerStatefulWidget {
  final String bookingId;
  const ReservationEditScreen({super.key, required this.bookingId});

  @override
  ConsumerState<ReservationEditScreen> createState() => _EditState();
}

class _EditState extends ConsumerState<ReservationEditScreen> {
  String _tab = 'extend'; // 'extend' or 'shorten'
  String? _shortenDir; // 'start' or 'end' — direction for shortening (upcoming)
  DateTime? _newStart;
  DateTime? _newEnd;
  bool _saving = false;
  bool _motoExpanded = false;
  String? _newMotoId;
  String _pickupMethod = 'store';
  String _returnMethod = 'store';
  String _pickupTime = '09:00';
  String _returnTime = '19:00';
  // Zákazník sám změnil výběr času vyzvednutí — do té doby se stará značka
  // 00:01 („kdykoliv během prvního dne“) nepřepisuje (žádná fantomová změna).
  bool _pickupTouched = false;
  double _pickupDelivFee = 0;
  double _returnDelivFee = 0;
  // Nově zadaná adresa („ulice, město") — dřív se zahazovala (onAddressChanged
  // prázdné) a cena se počítala za adresu, která se neuložila.
  String? _pickupAddrNew;
  String? _returnAddrNew;
  final Set<String> _selectedExtras = {};
  // Původní zaplacené doplňky (baseline) — přidání = doplatek, odebrání = refund.
  final Set<String> _origExtras = {};

  /// Skutečně zaplacená suma za modelované doplňky (`booking_extras.unit_price`).
  /// NULL = ještě nenačteno / načtení selhalo → EditPriceCalc použije ceník.
  double? _origExtrasPaid;
  String? _helmetSize;
  String? _jacketSize;
  String? _pantsSize;
  String? _bootsSize;
  String? _glovesSize;
  String? _passengerHelmetSize;
  String? _passengerJacketSize;
  String? _passengerPantsSize;
  String? _passengerBootsSize;
  // Rukavice spolujezdce se v úpravě nevybírají, ale rezervace je mít může
  // (formulář dovolí i jen rukavice) — počítají se jako zvolený kus výbavy;
  // odebráním výbavy spolujezdce se mažou i ony (a ukládají se jako ostatní).
  String? _passengerGlovesSize;
  // „Mám vlastní výbavu" — skryje výběr velikostí základní výbavy řidiče.
  // Od 2026-09-25 se načítá z `bookings.own_gear` a při uložení zapisuje
  // (rozhoduje o kódu šatny; trigger `trg_sync_locker_code` kód přidá/odebere).
  bool _ownGear = false;
  // Výchozí stav přepínače z rezervace (2026-10-05) = `Reservation.ownGearEffective`
  // (zrcadlo DB `_booking_needs_locker`: explicitní own_gear, NULL → prázdné velikosti řidiče).
  bool _ownGearInitial = false;
  DayPrices? _motoPrices;

  Reservation? _booking;
  bool _isActive = false;

  /// Doplňky zdarma k motorce vybrané tady (null = jak jsou v rezervaci).
  Map<String, int>? _motoExtras;
  // Typ slevy ('percent'/'fixed') pro variantu B přepočtu ceny při úpravě.
  String? _discountType;

  // Confirmation page state — rendered inline (declaratively) so navigation
  // stays inside go_router. Imperative Navigator.push here would leave a
  // route go_router doesn't know about, freezing the back-to-reservations CTA.
  bool _confirmed = false;
  String _confirmTitle = '';
  String _confirmMessage = '';
  bool _confirmIsRefund = false;
  PickupInfo? _confirmPickup;
  /// Chyba PRVNÍHO načtení (síť / rezervace neexistuje) → obrazovka s
  /// „Zkusit znovu" a cestou zpět místo nekonečného spinneru.
  String? _loadError;

  /// Záložka z adresy (`?tab=swap` — „Vybrat jinou motorku" po nezapsané výměně).
  String? _wantTab;
  bool _wantTabRead = false;

  /// Konec z adresy (`?end=RRRR-MM-DD` — „Doplatit dny navíc“ hned po
  /// vytvoření výpůjčky z předplatného přes limit tarifu, P13 D).
  DateTime? _wantEnd;

  /// Předplatné: suchý běh `subscription_change_booking` pro aktuální výběr.
  SubResult? _subQuote;
  String? _subQuoteKey;
  bool _subQuoting = false;

  void _set(VoidCallback f) {
    if (mounted) setState(f);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_wantTabRead) return;
    _wantTabRead = true;
    try {
      final q = GoRouterState.of(context).uri.queryParameters;
      _wantTab = q['tab'];
      _wantEnd = DateTime.tryParse(q['end'] ?? '');
    } catch (_) {/* mimo router (test) */}
    // První načtení — dřív v initState. Flutter volá didChangeDependencies
    // hned po initState ve stejném synchronním kroku (před prvním build),
    // takže časování je stejné; `ref.invalidate` ale v initState shazoval
    // debug assert (dependOnInheritedWidgetOfExactType před dokončením
    // initState). Guard `_wantTabRead` = jen jednou za život obrazovky.
    _loadBooking();
  }

  Future<void> _loadBooking() async {
    // Vždy čerstvě z DB — reservationByIdProvider je cachovaný a bez invalidace
    // by obrazovka úprav pracovala se stavem před změnou z webu / jiného
    // zařízení (incident 0DC12164: appka poslala starý konec termínu).
    ref.invalidate(reservationByIdProvider(widget.bookingId));
    final Reservation? loaded;
    try {
      loaded = await ref
          .read(reservationByIdProvider(widget.bookingId).future)
          .timeout(const Duration(seconds: 15));
    } catch (_) {
      // Přenačtení po uložení nesmí shodit rozpracovanou obrazovku — chyba
      // se ukáže jen při prvním načtení.
      if (mounted && _booking == null) {
        setState(() => _loadError = t(context).tr('psResLoadFail'));
      }
      return;
    }
    if (loaded == null) {
      if (mounted && _booking == null) {
        setState(() => _loadError = t(context).tr('psResNotFound'));
      }
      return;
    }
    final res = loaded;
    // Výpůjčka jen výbavy: vlastní obrazovka úprav (jen RPC) — žádné
    // načítání motorky / doplňků / cen ani přímý zápis do bookings.
    if (res.isGearOnly) {
      if (mounted) {
        setState(() {
          _loadError = null;
          _booking = res;
        });
      }
      return;
    }
    if (mounted) {
      setState(() {
        _loadError = null;
        _booking = res;
        // POZOR: _isActive se řídí DB stavem, NE kalendářem (2026-09-20).
        // Server zamyká začátek a motorku až při status='active' (= motorka je
        // fyzicky převzatá: kód do boxu / předávací protokol). Dokud je rezervace
        // 'reserved', smí zákazník měnit i začátek — a to i v DEN vyzvednutí.
        // (displayStatus je datumový a překlápěl obrazovku o půlnoci.)
        _isActive = res.status == 'active';
        _newStart = res.startDate;
        _newEnd = res.endDate;
        // DB hodnoty metod nejsou jednotné ('store'/'pickup'/'branch'/'rental'/
        // NULL = pobočka, jen 'delivery' = adresa) — picker zná jen store/delivery.
        _pickupMethod = res.pickupMethod == 'delivery' ? 'delivery' : 'store';
        _returnMethod = res.returnMethod == 'delivery' ? 'delivery' : 'store';
        _pickupTime = res.pickupTime ?? '09:00';
        _pickupTouched = false;
        _returnTime = res.returnTime ?? '19:00';
        _helmetSize = res.helmetSize;
        _jacketSize = res.jacketSize;
        _pantsSize = res.pantsSize;
        _bootsSize = res.bootsSize;
        _glovesSize = res.glovesSize;
        _passengerHelmetSize = res.passengerHelmetSize;
        _passengerJacketSize = res.passengerJacketSize;
        _passengerPantsSize = res.passengerPantsSize;
        _passengerBootsSize = res.passengerBootsSize;
        _passengerGlovesSize = res.passengerGlovesSize;
        _ownGear = _ownGearInitial = res.ownGearEffective;
        // „Vybrat jinou motorku" → záložka Výměna (jen kde ji obrazovka nabízí).
        if (_wantTab == 'swap' &&
            (res.status == 'reserved' || res.status == 'active') &&
            res.paymentStatus == 'paid') {
          _tab = 'swap';
        }
        _wantTab = null;
        // Předvolený pozdější konec (dny navíc) — jen prodloužení.
        final we = _wantEnd;
        if (we != null && DateTime(we.year, we.month, we.day).isAfter(res.endDate)) {
          _newEnd = DateTime(we.year, we.month, we.day);
        }
        _wantEnd = null;
      });
      _loadDiscountType(res);
      _loadOriginalExtras();
      // Load motorcycle per-day prices for accurate pricing
      if (res.motoId != null) {
        final motos = ref.read(motorcyclesProvider).valueOrNull ?? [];
        final moto = motos.where((m) => m.id == res.motoId).firstOrNull;
        if (moto?.prices != null && mounted) {
          setState(() => _motoPrices = moto!.prices);
        }
      }
    }
  }

  /// Varianta B: zjisti typ slevy rezervace pro přepočet ceny při úpravě.
  /// Voucher kódy v promo_codes nejsou → RPC vrátí null → 'fixed'
  /// (konzervativní default, shodný se SQL helperem _booking_discount_type).
  /// Čte přes SECURITY DEFINER RPC `get_promo_code_type` — promo_codes už
  /// není čitelné anon/authenticated klíčem napřímo (RLS security fix).
  Future<void> _loadDiscountType(Reservation res) async {
    if ((res.discountAmount ?? 0) <= 0) return;
    var type = 'fixed';
    final code = res.discountCode;
    if (code != null && code.isNotEmpty) {
      try {
        final result = await MotoGoSupabase.client
            .rpc('get_promo_code_type', params: {'p_code': code.toUpperCase()});
        type = (result as String?) ?? 'fixed';
      } catch (_) { /* fallback fixed */ }
    }
    if (mounted) setState(() => _discountType = type);
  }

  /// id původních řádků `booking_extras` modelovaných doplňků (baseline) —
  /// při uložení se mažou PODLE ID (jazykově nezávislé, viz booking_extras_sync).
  final List<String> _origModeledRowIds = [];
  /// Výchozí stav doplňků se podařilo načíst — bez něj se změna doplňků
  /// neukládá (prázdný baseline by zaplacený doplněk vložil a účtoval znovu).
  bool _extrasBaselineOk = false;
  static const _extraDefs = {
    'spolujezdec': ('Výbava spolujezdce', 690.0),
    'boty_ridic': ('Boty řidiče', 290.0),
    'boty_spolujezdec': ('Boty spolujezdce', 290.0),
  };

  /// Věrnostní rank pro cenu doplňků — VÝHRADNĚ u app rezervací
  /// (`booking_source='app'`). Web rezervace žádnou věrnostní výhodu nemají,
  /// ani když je zákazník upravuje v aplikaci (parita s `loyaltyPercent`
  /// a se serverem: `update_booking_gear` / `_apply_booking_changes_core`).
  int _appOnlyLevel(int level) =>
      _booking?.bookingSource == 'app' ? level : 0;

  /// Rank mimo `build` (výpočet ceny, uložení) — `read`.
  int get _effectiveLoyaltyLevel =>
      _appOnlyLevel(ref.read(loyaltyStatusProvider).valueOrNull?.level ?? 0);

  static bool _setEq(Set<String> a, Set<String> b) =>
      a.length == b.length && a.containsAll(b);

  /// Načte původní zaplacené doplňky → předzaškrtne je a uloží jako baseline.
  /// Při chybě sítě jeden opakovaný pokus; když selže i ten, zůstává
  /// `_extrasBaselineOk = false` a změnu doplňků `_save` odmítne.
  Future<void> _loadOriginalExtras({bool retry = true}) async {
    try {
      final rows = await MotoGoSupabase.client
          .from('booking_extras')
          .select('id, name, unit_price, quantity')
          .eq('booking_id', widget.bookingId);
      final orig = <String>{};
      final rowIds = <String>[];
      // Skutečně zaplacená suma MODELOVANÝCH doplňků — jen z nich se počítá
      // rozdíl, ostatní řádky (vozík…) zůstávají v `extras_price` nedotčené.
      double paid = 0;
      for (final r in (rows as List)) {
        // Jazykově nezávisle (web ukládá název v jazyce zákazníka).
        final id = extraIdFromExtrasName((r['name'] ?? '').toString());
        if (id == null) continue;
        orig.add(id);
        if (r['id'] != null) rowIds.add(r['id'].toString());
        final up = (r['unit_price'] as num?)?.toDouble() ?? 0;
        final qty = (r['quantity'] as num?)?.toDouble() ?? 1;
        paid += up * qty;
      }
      if (mounted) {
        setState(() {
          _origExtrasPaid = paid;
          _extrasBaselineOk = true;
          _origModeledRowIds
            ..clear()
            ..addAll(rowIds);
          _origExtras
            ..clear()
            ..addAll(orig);
          _selectedExtras
            ..clear()
            ..addAll(orig);
        });
      }
    } catch (e) {
      debugPrint('[Edit] extras baseline load failed: $e');
      if (retry && mounted) {
        await Future<void>.delayed(const Duration(seconds: 2));
        if (mounted) await _loadOriginalExtras(retry: false);
      }
    }
  }

  /// Nahradí modelované řádky booking_extras aktuálním výběrem — mazání podle
  /// id původních řádků + ověření počtu (viz booking_extras_sync.dart).
  /// Vrací false, když se původní řádky nepodařilo všechny odstranit
  /// (odebrání doplňku se pak neprojevilo — vyřídí obsluha).
  Future<bool> _replaceModeledExtras(List<Map<String, dynamic>>? rows) async {
    try {
      return await replaceModeledExtras(
        bookingId: widget.bookingId,
        origRowIds: _origModeledRowIds,
        origExtraIds: _origExtras,
        rows: rows ?? const [],
      ).timeout(const Duration(seconds: 20));
    } catch (e) {
      debugPrint('[Edit] extras replace failed: $e');
      return false;
    }
  }

  /// Typ pobočky motorky, se kterou se rezervace uloží (i po výměně motorky).
  String? get _effBranchType {
    if (_newMotoId != null && _newMotoId != _booking!.motoId) {
      final motos = ref.read(motorcyclesProvider).valueOrNull ?? [];
      final m = motos.where((mm) => mm.id == _newMotoId).firstOrNull;
      if (m != null) return m.branchType;
    }
    return _booking!.branchType;
  }

  /// „Na pobočce“ = adresa samoobslužné pobočky motorky, se kterou se
  /// rezervace uloží (i po výměně); obslužná pobočka = dosavadní text.
  String? get _effBranchLabel {
    String? n = _booking!.branchName,
        a = _booking!.branchAddress,
        c = _booking!.branchCity;
    if (_newMotoId != null && _newMotoId != _booking!.motoId) {
      final motos = ref.read(motorcyclesProvider).valueOrNull ?? [];
      final m = motos.where((mm) => mm.id == _newMotoId).firstOrNull;
      if (m != null) {
        n = m.branchName;
        a = m.branchAddress;
        c = m.branchCity;
      }
    }
    return selfServiceBranchLabel(
        branchType: _effBranchType, name: n, address: a, city: c);
  }

  static String? _addrText(AddressResult a) {
    final s = [a.street, a.city].map((e) => e.trim()).where((e) => e.isNotEmpty).join(', ');
    return s.isEmpty ? null : s;
  }

  EditPriceCalc get _calc {
    DayPrices? newMotoPrices;
    if (_newMotoId != null && _newMotoId != _booking!.motoId) {
      final motos = ref.read(motorcyclesProvider).valueOrNull ?? [];
      final newMoto = motos.where((m) => m.id == _newMotoId).firstOrNull;
      newMotoPrices = newMoto?.prices;
    }
    return EditPriceCalc(
      booking: _booking!,
      newStart: _newStart, newEnd: _newEnd,
      motoPrices: _motoPrices,
      newMotoId: _newMotoId,
      newMotoPrices: newMotoPrices,
      // Předplatitel: doprava se slevou podle sazby zamčené na rezervaci.
      pickupDelivFee: _isSub ? _subFee(_pickupDelivFee) : _pickupDelivFee,
      returnDelivFee: _isSub ? _subFee(_returnDelivFee) : _returnDelivFee,
      subscription: _isSub,
      subQuoteNet: _subNet,
      stornoOverride: _freeStornoPct,
      selectedExtras: _selectedExtras,
      origExtras: _origExtras,
      origExtrasPaidTotal: _origExtrasPaid,
      pickupMethod: _pickupMethod,
      returnMethod: _returnMethod,
      pickupAddressNew: _pickupAddrNew,
      returnAddressNew: _returnAddrNew,
      pickupTime: _pickupTime,
      returnTime: _returnTime,
      helmetSize: _helmetSize, jacketSize: _jacketSize, pantsSize: _pantsSize,
      bootsSize: _bootsSize, glovesSize: _glovesSize,
      passengerHelmetSize: _passengerHelmetSize,
      passengerJacketSize: _passengerJacketSize,
      passengerPantsSize: _passengerPantsSize,
      passengerBootsSize: _passengerBootsSize,
      discountType: _discountType,
      loyaltyLevel: _effectiveLoyaltyLevel,
      // Věrnostní % sleva na doplatek — JEN pro app rezervace (parita se
      // serverem; web rezervace loyalty nemají).
      loyaltyPercent: _booking!.bookingSource == 'app'
          ? (ref.read(loyaltyStatusProvider).valueOrNull?.percent ?? 0)
          : 0,
    );
  }

  String _fmt(DateTime? d) {
    if (d == null) return '–';
    return '${d.day}.${d.month}.${d.year}';
  }

  bool _sameDay(DateTime a, DateTime b) =>
      a.year == b.year && a.month == b.month && a.day == b.day;

  String _hm(String? v) {
    final s = v ?? '';
    return s.length >= 5 ? s.substring(0, 5) : s;
  }

  /// Přistavení na adresu = vyzvednutí min. +6 h od teď (parita s rezervačním
  /// formulářem, [BookingValidator.checkPickupLeadTime]). Hlídá se jen, když
  /// úprava mění začátek, čas vyzvednutí nebo přepíná na přistavení — dřív
  /// rezervovaný termín tak jiná úprava (prodloužení konce…) nezablokuje.
  String? _deliveryLeadError(
      {required DateTime start, required String? time, required String method}) {
    final b = _booking!;
    final methodChanged = (method == 'delivery') != (b.pickupMethod == 'delivery');
    final delivery = method == 'delivery' ||
        (!methodChanged && (b.pickupAddress ?? '').trim().isNotEmpty);
    if (_isActive || !delivery) return null;
    final changed = !_sameDay(start, b.startDate) || methodChanged ||
        _hm(time ?? '09:00') != _hm(b.pickupTime ?? '09:00');
    if (!changed) return null;
    return BookingValidator.checkPickupLeadTime(
        startDate: start, pickupTime: _hm(time ?? '09:00'), isDelivery: true,
        lang: ref.read(localeProvider).languageCode);
  }

  /// Před placenou úpravou ověří, že rezervace v DB je stále ta, proti které
  /// byl doplatek naceněn (termín, čas vyzvednutí, motorka, cena, late sleva).
  /// Změnila-li se mezitím (web / jiné zařízení), načte nový stav a úpravu
  /// nepustí — zákazník ji zopakuje nad aktuálními daty. Výpadek sítě
  /// neblokuje (server má vlastní kontrolu přes `_base`).
  Future<bool> _baselineStillValid() async {
    final old = _booking;
    if (old == null) return false;
    Reservation? fresh;
    try {
      ref.invalidate(reservationByIdProvider(widget.bookingId));
      fresh = await ref
          .read(reservationByIdProvider(widget.bookingId).future)
          .timeout(const Duration(seconds: 15));
    } catch (_) {
      return true;
    }
    if (fresh == null) return true;
    // status: mezitím vyzvednutá (active) rezervace už čas vyzvednutí nemění
    // (server active_pickup_time_locked, 20261001h) — přenačíst a zamknout.
    final same = fresh.status == old.status &&
        _sameDay(fresh.startDate, old.startDate) &&
        _sameDay(fresh.endDate, old.endDate) &&
        _hm(fresh.pickupTime) == _hm(old.pickupTime) &&
        fresh.motoId == old.motoId &&
        fresh.totalPrice.round() == old.totalPrice.round() &&
        (fresh.latePickupDiscount ?? 0).round() ==
            (old.latePickupDiscount ?? 0).round();
    if (same) return true;
    if (mounted) {
      await _loadBooking();
      showMotoGoToast(context,
          icon: '🔄',
          title: t(context).tr('editStaleTitle'),
          message: t(context).tr('editStaleReloaded'));
    }
    return false;
  }

  Widget _buildStornoWarning(BuildContext context) {
    // Server (_apply_booking_changes_core) pocita storno % z NOVEHO STARTU
    // (v_fs), ne z konce — zrcadlime, jinak UI slibuje jiny tier nez server.
    final targetDate = _newStart ?? _booking!.startDate;
    final pct = _freeStornoPct ?? StornoCalc.effectiveRefundPercent(targetDate, _booking!);
    final Color bgColor;
    final Color textColor;
    final IconData icon;
    final String message;

    if (pct == 100) {
      bgColor = MotoGoColors.greenPale;
      textColor = MotoGoColors.greenDarker;
      icon = Icons.check_circle;
      message = t(context).tr('refund100');
    } else if (pct == 50) {
      bgColor = MotoGoColors.amberBg;
      textColor = const Color(0xFF92400E);
      icon = Icons.warning_amber_rounded;
      message = t(context).tr('refund50');
    } else {
      bgColor = MotoGoColors.redBg;
      textColor = MotoGoColors.red;
      icon = Icons.cancel;
      message = t(context).tr('refund0');
    }

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
      child: Container(
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(color: bgColor, borderRadius: BorderRadius.circular(10)),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, size: 18, color: textColor),
            const SizedBox(width: 8),
            Expanded(
              child: Text(message,
                style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: textColor)),
            ),
          ],
        ),
      ),
    );
  }

  String _getCalendarInstruction() {
    if (_tab == 'move') {
      return t(context).tr('moveInstruction');
    }
    if (_tab == 'extend') {
      if (_isActive) {
        return t(context).tr('clickDayAfterForExtend').replaceAll('{date}', '${_booking!.endDate.day}.${_booking!.endDate.month}.');
      }
      return t(context).tr('clickDayBeforeOrAfterForExtend').replaceAll('{startDate}', '${_booking!.startDate.day}.${_booking!.startDate.month}.').replaceAll('{endDate}', '${_booking!.endDate.day}.${_booking!.endDate.month}.');
    } else {
      if (_isActive) {
        return t(context).tr('clickNewReturnDay').replaceAll('{date}', '${_booking!.endDate.day}.${_booking!.endDate.month}.');
      }
      if (_shortenDir == null) {
        return t(context).tr('selectShortenDirection');
      }
      if (_shortenDir == 'start') {
        return t(context).tr('clickNewStartDay');
      }
      return t(context).tr('clickNewEndDay');
    }
  }

  /// Chybějící velikosti výbavy (přistavení i převzetí na pobočce).
  /// Returns list of missing items — empty means OK.
  List<String> _missingGearSizes() {
    // Vyzvednutá (aktivní) rezervace: sekce výbavy je skrytá a velikosti nejde
    // doplnit — placenou výbavu odebranou v předávacím protokolu (doplněk bez
    // velikosti) kontrola vyžadovat nesmí, jinak nejde prodloužit ani zkrátit.
    if (_isActive) return const [];
    final b = _booking;
    if (b == null) return const [];
    bool none(String? s) => s == null || s.trim().isEmpty;
    bool differs(String? a, String? o) => (a ?? '').trim() != (o ?? '').trim();
    // Bez „Mám vlastní výbavu“ musí být vybraný ASPOŇ JEDEN kus základní výbavy
    // (zadání majitele 2026-10-05, parita s rezervačním formulářem) — platí i při
    // vyzvednutí na pobočce, ale JEN když zákazník výbavu řidiče v této úpravě
    // měnil (přepínač nebo velikost). Rezervace s own_gear=false bez velikostí
    // (= bez kódu šatny) jinak blokovala i nesouvisející úpravu (prodloužení,
    // čas, motorka).
    final riderTouched = _ownGearChanged ||
        differs(_helmetSize, b.helmetSize) ||
        differs(_jacketSize, b.jacketSize) ||
        differs(_pantsSize, b.pantsSize) ||
        differs(_glovesSize, b.glovesSize);
    final basicMissing = riderTouched && !_ownGear &&
        none(_helmetSize) && none(_jacketSize) && none(_pantsSize) && none(_glovesSize);
    final delivery = _pickupMethod == 'delivery' || _returnMethod == 'delivery';
    final missing = <String>[if (basicMissing) t(context).tr('gearBasicPickOne')];
    // Základní výbava řidiče je volitelná PO KUSECH (parita s rezervačním
    // formulářem) — nevybraná velikost = kus nechce, uložení neblokuje.
    // Placené doplňky mají vlastní velikost (i u vlastní výbavy je nutná):
    // při přistavení vždy, při převzetí na pobočce u doplňku zaškrtnutého /
    // měněného v této úpravě (zaškrtnutá karta bez velikosti = zaplacená
    // výbava bez kódu šatny); starší data nesouvisející úpravu neblokují.
    bool need(String id, bool touched) =>
        _selectedExtras.contains(id) && (delivery || touched || !_origExtras.contains(id));
    if (need('boty_ridic', differs(_bootsSize, b.bootsSize)) && _bootsSize == null) {
      missing.add(t(context).tr('gearBootsDriver'));
    }
    if (need('boty_spolujezdec', differs(_passengerBootsSize, b.passengerBootsSize)) &&
        _passengerBootsSize == null) {
      missing.add(t(context).tr('gearBootsPassenger'));
    }
    // Výbava spolujezdce: stačí ALESPOŇ JEDEN kus (parita s rezervačním
    // formulářem — zadání majitele 2026-09-28), ne všechny tři.
    final passengerTouched = differs(_passengerHelmetSize, b.passengerHelmetSize) ||
        differs(_passengerJacketSize, b.passengerJacketSize) ||
        differs(_passengerPantsSize, b.passengerPantsSize) ||
        differs(_passengerGlovesSize, b.passengerGlovesSize);
    if (need('spolujezdec', passengerTouched) &&
        _passengerHelmetSize == null &&
        _passengerJacketSize == null &&
        _passengerPantsSize == null &&
        _passengerGlovesSize == null) {
      missing.add(t(context).tr('gearPassenger'));
    }
    // Samoobslužná pobočka (zadání majitele 2026-10-10): helma S–3XL, bunda,
    // kalhoty a rukavice max 4XL — výběr nabízí jen tyto řady. Starší uložená
    // velikost mimo rozsah (5XL/6XL, helma XS) se při načtení NEmění (jinak by
    // se rozsvítila změna); uložení zamkne, jen když zákazník danou výbavu
    // měnil nebo přešel motorkou na samoobslužnou pobočku. Dětská výbava
    // a rukavice spolujezdce (tady se nevybírají) se nekontrolují.
    if (_effBranchType == selfServiceBranchType) {
      final movedIn = b.branchType != selfServiceBranchType;
      bool off(String type, String? s) => !selfServiceSizeAllowed(type, s);
      final riderOff = b.motoLicenseRequired != 'N' && !_ownGear &&
          (riderTouched || movedIn) &&
          (off('helmet', _helmetSize) || off('jacket', _jacketSize) ||
              off('pants', _pantsSize) || off('gloves', _glovesSize));
      final passengerOff = _selectedExtras.contains('spolujezdec') &&
          (passengerTouched || movedIn) &&
          (off('helmet', _passengerHelmetSize) ||
              off('jacket', _passengerJacketSize) ||
              off('pants', _passengerPantsSize));
      if (riderOff || passengerOff) missing.add(t(context).tr('gearSizeSelfServiceLimit'));
    }
    return missing;
  }

  /// Změna přepínače „Mám vlastní výbavu" oproti rezervaci — sama o sobě
  /// zapne tlačítko uložení (cenu nemění, mění nárok na kód šatny).
  bool get _ownGearChanged => _ownGear != _ownGearInitial;

  /// Při vlastní výbavě se velikosti základní výbavy řidiče NEukládají
  /// (parita s rezervačním formulářem, kde je přepínač nuluje) — protokol i
  /// šatna pak neukazují výbavu, kterou si zákazník nebere.
  String? _riderSize(String? v) => _ownGear ? null : v;

  /// True when the move tab has shifted the start date (length is preserved
  /// by construction, so a changed start = a real reschedule).
  bool get _moveChanged {
    if (_booking == null || _newStart == null) return false;
    final o = DateTime(_booking!.startDate.year, _booking!.startDate.month, _booking!.startDate.day);
    final n = DateTime(_newStart!.year, _newStart!.month, _newStart!.day);
    return o != n;
  }

  /// Free reschedule (Posun termínu): moves the whole reservation keeping the
  /// same number of days and the same price. Backend RPC validates overlaps and
  /// fires the booking_modified trigger (mail + updated contract).
  Future<void> _saveMove() async {
    if (_booking == null || _newStart == null || _newEnd == null || !_moveChanged) return;
    final leadErr = _deliveryLeadError(start: _newStart!,
        time: _booking!.pickupTime, method: _booking!.pickupMethod);
    if (leadErr != null) {
      showMotoGoToast(context, icon: '⚠️', title: t(context).error, message: leadErr);
      return;
    }
    setState(() => _saving = true);
    try {
      final res = await MotoGoSupabase.client.rpc('reschedule_booking_free', params: {
        'p_booking_id': widget.bookingId,
        'p_new_start': _newStart!.toIso8601String().substring(0, 10),
        'p_new_end': _newEnd!.toIso8601String().substring(0, 10),
        'p_source': 'app',
      }).timeout(const Duration(seconds: 15));
      final ok = res is Map && res['success'] == true;
      if (!ok) {
        final code = (res is Map ? res['error']?.toString() : null) ?? '';
        final msg = <String, String>{
          'moto_overlap': t(context).tr('moveOccupiedRange'),
          'customer_overlap': t(context).tr('moveErrCustomerOverlap'),
          'length_mismatch': t(context).tr('moveErrLength'),
          'past_date': t(context).tr('cannotSelectPast'),
        }[code] ?? t(context).tr('pdMoveFail');
        if (mounted) showMotoGoToast(context, icon: '⚠️', title: t(context).error, message: msg);
        return;
      }
      await _onMoveSaved();
    } catch (e) {
      if (!mounted) return;
      if (isNetworkError(e)) {
        // Odpověď se ztratila — posun mohl na serveru proběhnout. Ověřit,
        // než řekneme „nic se nezměnilo" (opakování by pak selhalo).
        final moved = await _moveAppliedAfterNetError();
        if (!mounted) return;
        if (moved == true) {
          await _onMoveSaved();
          return;
        }
        if (moved == null) {
          showEditUncertain(context, onReload: () {
            ref.invalidate(reservationByIdProvider(widget.bookingId));
            _loadBooking();
          });
          return;
        }
      }
      // Nikdy syrová výjimka — příčina (síť / jiná) + „Zkusit znovu".
      showEditFailure(context, e, onRetry: _saveMove, move: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  /// Posun je uložený → obnovit data a potvrdit zákazníkovi.
  Future<void> _onMoveSaved() async {
    if (!mounted) return;
    ref.invalidate(reservationsProvider);
    ref.invalidate(reservationByIdProvider(widget.bookingId));
    ref.invalidate(doorCodesProvider(widget.bookingId));
    ref.invalidate(bookingGateInfoProvider(widget.bookingId));
    final start = _newStart, end = _newEnd;
    // Nový stav rezervace do obrazovky — další úprava (čas vyzvednutí,
    // prodloužení) se musí naceňovat proti posunutému termínu.
    await _loadBooking();
    if (!mounted) return;
    _showConfirmation(
      title: t(context).tr('moveConfirmedTitle'),
      message: t(context).tr('moveConfirmed')
          .replaceAll('{start}', _fmt(start))
          .replaceAll('{end}', _fmt(end)),
    );
  }

  /// Po ztracené odpovědi uložení úpravy (i po zápisu bez chyby — pojistka
  /// ceny u zaplacené rezervace ho může tiše vrátit): true = rezervace už
  /// nese nové údaje (termín, motorka, cena), false = prokazatelně původní,
  /// null = nejde ověřit ([editWriteApplied]).
  Future<bool?> _editAppliedAfterNetError(Map<String, dynamic> changes) async {
    try {
      final row = await MotoGoSupabase.client
          .from('bookings')
          .select('start_date, end_date, moto_id, total_price')
          .eq('id', widget.bookingId)
          .maybeSingle()
          .timeout(const Duration(seconds: 10));
      final orig = _booking;
      if (row == null || orig == null) return null;
      return editWriteApplied(row, changes, {
        'start_date': orig.startDate.toIso8601String().substring(0, 10),
        'end_date': orig.endDate.toIso8601String().substring(0, 10),
        'moto_id': orig.motoId,
        'total_price': orig.totalPrice,
      });
    } catch (_) {
      return null;
    }
  }

  /// Po ztracené odpovědi posunu: true = rezervace už má nový termín, false =
  /// prokazatelně původní (nic se nezměnilo), null = nejde ověřit.
  Future<bool?> _moveAppliedAfterNetError() async {
    final ns = _newStart, ne = _newEnd;
    if (ns == null || ne == null) return null;
    try {
      final row = await MotoGoSupabase.client
          .from('bookings')
          .select('start_date, end_date')
          .eq('id', widget.bookingId)
          .maybeSingle()
          .timeout(const Duration(seconds: 10));
      if (row == null) return null;
      String d(Object? v) => '${v ?? ''}'.length >= 10 ? '$v'.substring(0, 10) : '';
      return d(row['start_date']) == ns.toIso8601String().substring(0, 10) &&
          d(row['end_date']) == ne.toIso8601String().substring(0, 10);
    } catch (_) {
      return null;
    }
  }

  Future<void> _save() async {
    if (_booking == null || _newStart == null || _newEnd == null) return;
    final calc = _calc;
    if (_newEnd!.isBefore(_newStart!)) {
      showMotoGoToast(context, icon: '⚠️', title: t(context).error, message: t(context).tr('invalidDateRange'));
      return;
    }
    if (_isActive) {
      final origS = DateTime(_booking!.startDate.year, _booking!.startDate.month, _booking!.startDate.day);
      final newS = DateTime(_newStart!.year, _newStart!.month, _newStart!.day);
      if (origS != newS) {
        showMotoGoToast(context, icon: '⚠️', title: t(context).error, message: t(context).tr('cannotChangePickupActive'));
        return;
      }
    }
    final leadErr = _deliveryLeadError(
        start: _newStart!, time: _pickupTime, method: _pickupMethod);
    if (leadErr != null) {
      showMotoGoToast(context, icon: '⚠️', title: t(context).error, message: leadErr);
      return;
    }
    // Nově zvolené přistavení / odvoz bez zadané adresy → bez ceny trasy by
    // šlo zdarma (2026-10-01) — nejdřív adresa.
    if (calc.deliveryAddressMissing) {
      showMotoGoToast(context, icon: '⚠️', title: t(context).error, message: t(context).tr('clickEnterAddress'));
      return;
    }
    final missingSizes = _missingGearSizes();
    if (missingSizes.isNotEmpty) {
      showMotoGoToast(context,
        icon: '⚠️',
        title: t(context).tr('missingGearSizesTitle'),
        message: '${t(context).tr('addOnDelivery')}: ${missingSizes.join(', ')}');
      return;
    }

    // Předplatné: termín / motorka / čas vyzvednutí jen přes server (pravidla tarifu).
    if (_subRentalChanged) {
      await _subSave(calc);
      return;
    }

    setState(() => _saving = true);
    final motoId = _newMotoId ?? _booking!.motoId;

    // Check availability
    if (motoId != null) {
      final avail = await checkMotoAvailabilityTri(motoId, _newStart!, _newEnd!, excludeBookingId: widget.bookingId);
      if (!mounted) return;
      if (avail == MotoAvailability.busy) {
        setState(() => _saving = false);
        showMotoGoToast(context, icon: '⚠️', title: t(context).tr('occupiedTitle'), message: t(context).tr('fxMotoOccupied'));
        return;
      }
      if (avail == MotoAvailability.unknown) {
        // Výpadek spojení ≠ obsazeno — řekni pravou příčinu.
        setState(() => _saving = false);
        showMotoGoToast(context, icon: '📶', title: t(context).error, message: t(context).tr('psAvailUnknown'));
        return;
      }
    }

    try {
      // Metody zapisuj JEN při skutečné změně pobočka↔adresa — DB drží historická
      // synonyma pobočky ('store'/'pickup'/'branch'/'rental'/NULL) a bezdůvodný
      // přepis by trigger booking_modified poslal zákazníkovi jako změnu místa.
      bool isDelivery(String? m) => m == 'delivery';
      final pickupMethodChanged = isDelivery(_pickupMethod) != isDelivery(_booking!.pickupMethod);
      final returnMethodChanged = isDelivery(_returnMethod) != isDelivery(_booking!.returnMethod);
      final changes = <String, dynamic>{
        'end_date': _newEnd!.toIso8601String().substring(0, 10),
        if (pickupMethodChanged) 'pickup_method': _pickupMethod,
        if (returnMethodChanged) 'return_method': _returnMethod,
        // Vyzvednutá (aktivní) rezervace čas vyzvednutí nemění — server ho
        // zamyká (`active_pickup_time_locked`), jinak by šlo dostat zpět
        // slevu za vyzvednutí od 12:00 po převzetí.
        if (!_isActive) 'pickup_time': _pickupTime,
        'return_time': _returnTime,
      };
      if (!_isActive) changes['start_date'] = _newStart!.toIso8601String().substring(0, 10);
      // Adresa přistavení / odvozu se ukládá (dřív jen cena) — GPS appka
      // nemá, staré souřadnice by patřily jiné adrese → NULL. Strana
      // přepnutá na pobočku adresu ztrácí (jinak by ji doklady i Velín dál
      // četly jako přistavení). Vyzvednutí aktivní rezervace se nemění.
      if (!_isActive) {
        if (calc.pickupAddressChanged) {
          changes['pickup_address'] = _pickupAddrNew;
          changes['pickup_lat'] = null;
          changes['pickup_lng'] = null;
        } else if (pickupMethodChanged && !isDelivery(_pickupMethod)) {
          changes['pickup_address'] = null;
          changes['pickup_lat'] = null;
          changes['pickup_lng'] = null;
        }
      }
      if (calc.returnAddressChanged) {
        changes['return_address'] = _returnAddrNew;
        changes['return_lat'] = null;
        changes['return_lng'] = null;
      } else if (returnMethodChanged && !isDelivery(_returnMethod)) {
        changes['return_address'] = null;
        changes['return_lat'] = null;
        changes['return_lng'] = null;
      }
      // Aktivní rezervace: motorka je zamčená (měnit lze jen konec, místo a
      // čas vrácení) — UI sekci skrývá, ale guard tu musí být i pro případ
      // rozjetého stavu (parita s webem).
      if (!_isActive && _newMotoId != null && _newMotoId != _booking!.motoId) {
        changes['moto_id'] = _newMotoId;
      }
      if (_riderSize(_helmetSize) != _booking!.helmetSize) changes['helmet_size'] = _riderSize(_helmetSize);
      if (_riderSize(_jacketSize) != _booking!.jacketSize) changes['jacket_size'] = _riderSize(_jacketSize);
      if (_riderSize(_pantsSize) != _booking!.pantsSize) changes['pants_size'] = _riderSize(_pantsSize);
      if (_bootsSize != _booking!.bootsSize) changes['boots_size'] = _bootsSize;
      if (_riderSize(_glovesSize) != _booking!.glovesSize) changes['gloves_size'] = _riderSize(_glovesSize);
      // Vlastní výbava — zapisuje se JEN při změně (jinak by každá úprava
      // přepsala NULL starší rezervace na false a spustila sync kódu šatny).
      if (_ownGearChanged) changes['own_gear'] = _ownGear;
      if (_passengerHelmetSize != _booking!.passengerHelmetSize) changes['passenger_helmet_size'] = _passengerHelmetSize;
      if (_passengerJacketSize != _booking!.passengerJacketSize) changes['passenger_jacket_size'] = _passengerJacketSize;
      if (_passengerPantsSize != _booking!.passengerPantsSize) changes['passenger_pants_size'] = _passengerPantsSize;
      if (_passengerBootsSize != _booking!.passengerBootsSize) changes['passenger_boots_size'] = _passengerBootsSize;
      // Rukavice spolujezdce se nevybírají, ale s odebranou výbavou spolujezdce
      // se mažou — jinak by v rezervaci zůstaly (protokol, nárok na šatnu).
      if (_passengerGlovesSize != _booking!.passengerGlovesSize) changes['passenger_gloves_size'] = _passengerGlovesSize;

      // Varianta B: total i sleva po přepočtu slevy na nový obsah rezervace.
      changes['total_price'] = calc.newTotal;
      if ((_booking!.discountAmount ?? 0) > 0) {
        changes['discount_amount'] = calc.newDiscountAmount;
      }
      // Věrnostní sleva na doplatek (app rezervace) — kumuluje se do
      // loyalty_discount_amount, aby seděl rozpis dokladů i Velín.
      if (calc.loyaltySurchargeDiscount > 0) {
        changes['loyalty_discount_amount'] =
            (_booking!.loyaltyDiscountAmount ?? 0) + calc.loyaltySurchargeDiscount;
      }
      // Sleva 50 % na 1. den (pozdní vyzvednutí) — ulož PŘIZNANOU hodnotu
      // (získaná sleva ve storno okně se vrací jen ve výši storna, parita se
      // serverem 2026-10-01h), i 0 při ztrátě slevy (posun času před 12:00 /
      // pod 2 dny). Posílá se jen když je relevantní (= backend se sloupcem).
      if (calc.storedLatePickup > 0 || calc.oldLatePickup > 0) {
        changes['late_pickup_discount_amount'] = calc.storedLatePickup;
      }
      // Doprava: účtuje/vrací se rozdíl; nová kombinovaná fee se persistuje,
      // aby seděl rozpis KF (generate_final_invoice čte delivery_fee).
      if (calc.deliveryFeeDelta != 0) {
        changes['delivery_fee'] = calc.newDeliveryFee;
      }
      // Doplňky: účtuje/vrací se ROZDÍL vůči původně zaplaceným (přidání =
      // doplatek, odebrání = refund — řídí effectivePriceDiff). extrasRows =
      // celý nový stav modelovaných doplňků (delete+insert při uložení).
      // extras_price = původní + rozdíl (nezáporné). Při doplatku se aplikuje
      // až PO platbě (přes pendingEditChanges), jinak hned.
      List<Map<String, dynamic>>? extrasRows;
      final extrasChanged = !_setEq(_selectedExtras, _origExtras);
      if (extrasChanged && !_extrasBaselineOk) {
        // Bez načteného výchozího stavu doplňků by uložení vložilo zaplacený
        // doplněk podruhé a účtovalo ho znovu (incident 2026-09-28) → neuložit.
        if (mounted) {
          setState(() => _saving = false);
          showMotoGoToast(context, icon: '⚠️', title: t(context).error,
            message: t(context).tr('extrasBaselineFailed'));
        }
        return;
      }
      if (extrasChanged) {
        extrasRows = [
          for (final id in _selectedExtras)
            if (_extraDefs[id] != null)
              {
                '_extra': id, // interní — před INSERTem se odstraní
                'booking_id': widget.bookingId,
                'name': _extraDefs[id]!.$1,
                // MUSÍ souhlasit s EditPriceCalc (od [loyaltyFreeGearLevel]
                // je gear za 0 Kč). Jinak `bookings.extras_price` a
                // SUM(booking_extras.unit_price) nesouhlasí a faktury
                // (ZF/DP/KF) vykážou jinou cenu pronájmu.
                // Rank ze STEJNÉHO snapshotu, z jakého vyšel `extras_price`
                // (`calc` výše). `_save()` mezitím awaituje dostupnost
                // motorky a dotyk může rank obnovit — dvě různá čtení by
                // rozešla `extras_price` a SUM(booking_extras.unit_price).
                'unit_price': isGearFreeAt(calc.loyaltyLevel)
                    ? 0.0
                    : _extraDefs[id]!.$2,
                'quantity': 1,
              },
        ];
        final newExtrasPrice = (_booking!.extrasPrice ?? 0) + calc.extrasDelta;
        changes['extras_price'] = newExtrasPrice < 0 ? 0.0 : newExtrasPrice;
      }

      // Build modification_history entry — tracks ALL changes:
      // dates, times, motorcycle, pickup/return method & address, gear, extras.
      final fmtD = (DateTime d) => d.toIso8601String().substring(0, 10);
      final datesChanged = fmtD(_newStart!) != fmtD(_booking!.startDate) ||
          fmtD(_newEnd!) != fmtD(_booking!.endDate);
      final motoChanged = _newMotoId != null && _newMotoId != _booking!.motoId;
      // Čas se porovnává na HH:MM (DB může vracet HH:MM:SS); default zrcadlí init.
      String normT(String? v, String def) {
        final s = (v == null || v.isEmpty) ? def : v;
        return s.length >= 5 ? s.substring(0, 5) : s;
      }
      final pickupTimeChanged = !_isActive &&
          normT(_pickupTime, '09:00') != normT(_booking!.pickupTime, '09:00');
      final returnTimeChanged =
          normT(_returnTime, '19:00') != normT(_booking!.returnTime, '19:00');
      final gearChanges = <String, Map<String, String?>>{};
      void trackGear(String key, String? from, String? to) {
        if ((from ?? '') != (to ?? '')) gearChanges[key] = {'from': from, 'to': to};
      }
      trackGear('helmet', _booking!.helmetSize, _riderSize(_helmetSize));
      trackGear('jacket', _booking!.jacketSize, _riderSize(_jacketSize));
      trackGear('pants', _booking!.pantsSize, _riderSize(_pantsSize));
      trackGear('boots', _booking!.bootsSize, _bootsSize);
      trackGear('gloves', _booking!.glovesSize, _riderSize(_glovesSize));
      // Vlastní výbava — do historie jako 'true'/'false' (stejný tvar zapisuje
      // DB trigger track_booking_content_changes; ten ale náš vlastní záznam
      // NEdoplňuje, proto musí být own_gear i tady).
      if (_ownGearChanged) {
        gearChanges['own_gear'] = {'from': _booking!.ownGear?.toString(), 'to': _ownGear.toString()};
      }
      trackGear('passenger_helmet', _booking!.passengerHelmetSize, _passengerHelmetSize);
      trackGear('passenger_jacket', _booking!.passengerJacketSize, _passengerJacketSize);
      trackGear('passenger_pants', _booking!.passengerPantsSize, _passengerPantsSize);
      trackGear('passenger_boots', _booking!.passengerBootsSize, _passengerBootsSize);
      trackGear('passenger_gloves', _booking!.passengerGlovesSize, _passengerGlovesSize);
      // Always record history when any significant change occurs — including
      // time-only and gear-only edits (must show up in Velín/app/web history).
      if (datesChanged || motoChanged || pickupMethodChanged || returnMethodChanged ||
          pickupTimeChanged || returnTimeChanged || gearChanges.isNotEmpty ||
          extrasChanged || calc.hasChanges) {
        // Store original dates on first-ever modification
        if (_booking!.originalStartDate == null) {
          changes['original_start_date'] = fmtD(_booking!.startDate);
          changes['original_end_date'] = fmtD(_booking!.endDate);
        }
        // Append to modification_history
        final hist = _booking!.modificationHistory.map((e) => e.toJson()).toList();
        final entry = <String, dynamic>{
          'at': DateTime.now().toIso8601String(),
          'from_start': fmtD(_booking!.startDate),
          'from_end': fmtD(_booking!.endDate),
          'to_start': fmtD(_newStart!),
          'to_end': fmtD(_newEnd!),
          'source': 'customer',
        };
        // Track motorcycle change
        if (motoChanged) {
          entry['from_moto'] = _booking!.motoName;
          final motos = ref.read(motorcyclesProvider).valueOrNull ?? [];
          final newMoto = motos.where((m) => m.id == _newMotoId).firstOrNull;
          entry['to_moto'] = newMoto?.model ?? _newMotoId!;
        }
        // Track pickup method/address change
        if (pickupMethodChanged) {
          entry['from_pickup_method'] = _booking!.pickupMethod;
          entry['to_pickup_method'] = _pickupMethod;
        }
        if (returnMethodChanged) {
          entry['from_return_method'] = _booking!.returnMethod;
          entry['to_return_method'] = _returnMethod;
        }
        // Track pickup/return time change (HH:MM)
        if (pickupTimeChanged) {
          entry['from_pickup_time'] = normT(_booking!.pickupTime, '09:00');
          entry['to_pickup_time'] = normT(_pickupTime, '09:00');
        }
        if (returnTimeChanged) {
          entry['from_return_time'] = normT(_booking!.returnTime, '19:00');
          entry['to_return_time'] = normT(_returnTime, '19:00');
        }
        // Track gear size changes {field: {from, to}}
        if (gearChanges.isNotEmpty) entry['gear_changes'] = gearChanges;
        if (extrasChanged) entry['extras_changed'] = true;
        // Late-pickup sleva + finální dopad — serverové RPC tyhle klíče
        // zapisují taky (generate-invoice edit fallback čte price_diff).
        if (calc.storedLatePickup != calc.oldLatePickup) {
          entry['from_late_pickup'] = calc.oldLatePickup;
          entry['to_late_pickup'] = calc.storedLatePickup;
        }
        entry['price_diff'] = calc.effectivePriceDiff;
        // Storno % se týká JEN odebraných dnů (datesDiffRaw) — rozdíl ceníku
        // při výměně motorky se vrací/účtuje 100 % (viz EditPriceCalc.motoDiff).
        if (calc.datesDiffRaw < 0) entry['storno_pct'] = calc.stornoPercent;
        // Místo a poplatek za přistavení/odvoz (parita se serverem) — přesné
        // podíly stran čte příští úprava (appka i server) z fee_split_exact.
        if (calc.pickupAddressChanged) {
          entry['from_pickup_address'] = _booking!.pickupAddress;
          entry['to_pickup_address'] = _pickupAddrNew;
        }
        if (calc.returnAddressChanged) {
          entry['from_return_address'] = _booking!.returnAddress;
          entry['to_return_address'] = _returnAddrNew;
        }
        if (pickupMethodChanged || returnMethodChanged || calc.pickupAddressChanged ||
            calc.returnAddressChanged || calc.deliveryFeeDelta != 0) {
          final ds = calc.deliverySplit;
          entry['from_delivery_fee'] = _booking!.deliveryFee ?? 0;
          entry['to_delivery_fee'] = calc.newDeliveryFee;
          entry['pickup_fee_to'] = ds.pickup;
          entry['return_fee_to'] = ds.ret;
          entry['fee_split_exact'] = ds.exact;
        }
        // Track address changes (delivery addresses)
        if (_pickupMethod == 'delivery' && _booking!.pickupMethod == 'delivery' &&
            _booking!.pickupAddress != null) {
          // both delivery but address might change — track if different
          // (address is updated separately, here we note method change context)
        }
        hist.add(entry);
        changes['modification_history'] = hist;
      }

      // Účtuje/vrací se rozdíl PO slevě (varianta B) — effectivePriceDiff.
      final effDiff = calc.effectivePriceDiff;
      // D1 (2026-10-16): doplatek do 1 Kč se neúčtuje (server změnu zapíše bez
      // platby), 1–15 Kč se platí 15 Kč (dorovnání zapíše server). Platební
      // obrazovka to zákazníkovi ukáže PŘED platbou.
      final cc = cardCharge(effDiff);
      if (effDiff > 0) {
        // Needs extra payment — do NOT update booking yet.
        // Store pending changes; apply only after Stripe confirms payment.
        // Mirrors window._pendingEditChanges from Capacitor app.
        // Rezervace se mohla mezitím změnit jinde (web / jiné zařízení) —
        // doplatek naceněný proti zastaralému stavu by po zaplacení přepsal
        // cizí změnu (incident 0DC12164). Před platbou ověř aktuální stav.
        if (!await _baselineStillValid()) {
          if (mounted) setState(() => _saving = false);
          return;
        }
        // Předchozí doplatek se ještě ověřuje → žádný druhý.
        if (!mounted || await blockIfSurchargePending(context, widget.bookingId)) {
          if (mounted) setState(() => _saving = false);
          return;
        }
        if (mounted) {
          ref.read(paymentContextProvider.notifier).state = PaymentContext(
            flowType: PaymentFlowType.extension,
            bookingId: widget.bookingId,
            amount: effDiff,
            label: t(context).tr('extensionSurcharge'),
            pendingEditChanges: {
              ...changes,
              // Interní (do metadat nejde): dorovnání na 15 Kč (+) / odpuštěno (−).
              // `total_price` zůstává BEZ dorovnání — přičítá ho server.
              if (cc.rounding != 0) '_card_rounding': cc.rounding,
              // Výchozí stav pro server: process-payment odmítne platbu nad
              // zastaralým stavem (409 stale_booking), webhook z něj zapíše
              // historii úpravy pro rozdílový doklad.
              '_base': {
                's': fmtD(_booking!.startDate),
                'e': fmtD(_booking!.endDate),
                't': _booking!.pickupTime == null ? null : _hm(_booking!.pickupTime),
                'p': _booking!.totalPrice.round(),
                'l': (_booking!.latePickupDiscount ?? 0).round(),
              },
              // Při doplatku se doplňky aplikují až PO platbě. `_extras_replace`
              // říká, ať se modelované řádky nahradí (i odebrání), `_extras_rows`
              // je nový stav (může být i prázdný = vše odebráno).
              if (extrasChanged) '_extras_replace': true,
              if (extrasChanged) '_extras_rows': extrasRows ?? const [],
              // id původních řádků (mazání podle id) + původní doplňky
              // (pojistka: bez DELETE práva se vloží jen přidané).
              if (extrasChanged) '_extras_delete_ids': List<String>.from(_origModeledRowIds),
              if (extrasChanged) '_extras_orig': _origExtras.toList(),
            },
          );
          context.push(Routes.payment);
        }
      } else {
        // effDiff <= 0 — zkrácení / levnější motorka / místo blíže
        // POŘADÍ (2026-08-22): NEJDŘÍV uložit změnu, refund AŽ POTÉ. Refund
        // před commitem nechával při selhaném uložení „osiřelou" vratku bez
        // jakékoli změny rezervace a opakovaný pokus pak vrátil peníze
        // podruhé (duplicitní dobropisy, incident DB-2026-0008/-0009).
        // Stejné pořadí používá server (_apply_booking_changes_core) i Velín;
        // dobropis k mailu o úpravě dotáhne retry loop v send-booking-email.
        // Stav se mohl mezitím změnit (např. vyzvednutí na kiosku) — ověřit
        // i tady, ne jen před platbou.
        if (!await _baselineStillValid()) {
          if (mounted) setState(() => _saving = false);
          return;
        }
        // Předchozí ZAPLACENÁ úprava / výměna téže rezervace se ještě
        // dokončuje (webhook / fronta) → teď nic nezapisovat, jinak by ji
        // dokončení přepsalo (nebo ona tuhle změnu).
        if (!mounted || await blockIfSurchargePending(context, widget.bookingId)) {
          if (mounted) setState(() => _saving = false);
          return;
        }
        try {
          await MotoGoSupabase.client
              .from('bookings')
              .update(changes)
              .eq('id', widget.bookingId)
              .timeout(const Duration(seconds: 20));
          // Zápis bez chyby ještě neznamená uloženo: pojistka ceny zaplacené
          // rezervace (víc dní / vyšší ceníková hodnota) termín, motorku i cenu
          // tiše ponechá. Pak NEvolat vratku, NEměnit doplňky a říct pravdu.
          if (await _editAppliedAfterNetError(changes) == false) {
            if (mounted) {
              setState(() => _saving = false);
              showEditPinned(context, onReload: _loadBooking);
            }
            await _loadBooking();
            return;
          }
        } catch (e) {
          if (!isNetworkError(e)) rethrow;
          // Odpověď se ztratila — úprava se mohla uložit. Ověřit, než řekneme
          // „nic se nezměnilo" (a než se vynechá vratka za zkrácení).
          final applied = await _editAppliedAfterNetError(changes);
          if (applied == false) rethrow; // prokazatelně neuloženo → psEditNet
          if (applied == null) {
            if (mounted) {
              setState(() => _saving = false);
              showEditUncertain(context, onReload: () {
                ref.invalidate(reservationByIdProvider(widget.bookingId));
                _loadBooking();
              });
            }
            return;
          }
        }
        var refundOk = true;
        if (effDiff < 0) {
          refundOk = false;
          try {
            // Důvod dle skutečné změny — dobropis pak nese „Výměna motorky"
            // místo matoucího „Zkrácení rezervace" (parita s Velínem/RPC).
            final refundRes = await MotoGoSupabase.client.functions.invoke('process-refund', body: {
              'booking_id': widget.bookingId,
              'amount': -effDiff,
              'reason': motoChanged && !datesChanged ? 'moto_swap' : 'edit_shortening',
            }).timeout(const Duration(seconds: 30));
            final rd = refundRes.data;
            // Vráceno jen částečně (zbytek dokončí obsluha) = jako neúspěch:
            // neslibovat celou částku, ukázat pdRefundManual.
            refundOk = rd is Map && rd['success'] == true && !refundFellShort(rd, -effDiff);
            if (!refundOk) debugPrint('[Edit] refund failed / partial: $rd');
          } catch (e) {
            debugPrint('[Edit] refund error: $e');
          }
          // Realita > optimismus: změna JE uložená; když vratka selhala,
          // řekneme to na rovinu (vyřídí obsluha ručně) a NEslibujeme
          // automatické vrácení. Text serveru (anglicky / technický) se
          // zákazníkovi neukazuje — vždy přeložené `pdRefundManual`.
          if (!refundOk && mounted) {
            showMotoGoToast(context, icon: '⚠️',
              title: t(context).tr('psRefundPendingTitle'),
              message: t(context).tr('pdRefundManual'),
              duration: const Duration(seconds: 6));
          }
        }
        // Nahraď modelované doplňky novým stavem (přidané vlož, odebrané smaž).
        if (extrasChanged) {
          final extrasOk = await _replaceModeledExtras(extrasRows);
          // Odebrání se nepovedlo (chybí DELETE právo / řádek už nebyl) — vratka
          // i cena jsou zapsané, řádek zůstal → řekni to, vyřídí obsluha.
          if (!extrasOk && mounted) {
            showMotoGoToast(context, icon: '⚠️', title: t(context).error,
              message: t(context).tr('extrasRemoveFailed'));
          }
        }
        if (mounted) {
          ref.invalidate(reservationsProvider);
          ref.invalidate(reservationByIdProvider(widget.bookingId));
          ref.invalidate(doorCodesProvider(widget.bookingId));
          ref.invalidate(bookingGateInfoProvider(widget.bookingId));
          // Vrácení peněz slibuj JEN když refund reálně proběhl — při selhání
          // vratky (změna uložena, vyřídí obsluha) nechává text jen o úpravě.
          _showConfirmation(
            title: effDiff < 0 ? t(context).tr('shorteningConfirmed') : t(context).tr('changesSavedTitle'),
            message: effDiff < 0
                ? (refundOk
                    ? '${t(context).tr('reservationShortened')}\n${t(context).tr('refundAmount').replaceAll('{amount}', '${(-effDiff).toStringAsFixed(0)}').replaceAll('{percent}', '${calc.stornoPercent}')}\n${t(context).tr('refundToOriginalMethod')}'
                    : '${t(context).tr('reservationShortened')}\n${t(context).tr('pdRefundManual')}')
                : '${t(context).tr('changesSaved')}\n${t(context).tr('reservationRange').replaceAll('{start}', _fmt(_newStart)).replaceAll('{end}', _fmt(_newEnd))}',
            isRefund: effDiff < 0 && refundOk,
          );
        }
      }
    } catch (e) {
      // Pojistka z DB „vozík jen na obslužné pobočce" (trg_check_trailer_overlap)
      // chodí jako text uvnitř PostgrestException — bez tohohle by se do toastu
      // vypsala celá nepřeložená hláška včetně UUID motorky.
      // Dvě hlášky téhož triggeru (trg_check_trailer_overlap, 20260921g):
      // „…z obslužné pobočky…" (23514) → swap.trailerStaffedOnly,
      // `trailer_unavailable: <uuid>` (23505) → swap.trailerOccupied.
      // `context` až ZA kontrolou mounted (po await může být widget odpojený).
      if (mounted) {
        debugPrint('[Edit] save failed: $e');
        showEditFailure(context, e, onRetry: _save);
      }
    }
    if (mounted) setState(() => _saving = false);
  }

  void _showConfirmation({required String title, required String message, bool isRefund = false, String? pickupMotoId}) {
    // Render the confirmation page inline (see _confirmed in build) instead of
    // an imperative Navigator.pushReplacement — keeps the "back to reservations"
    // CTA working under go_router.
    setState(() {
      _confirmed = true;
      _confirmTitle = title;
      _confirmMessage = message;
      _confirmIsRefund = isRefund;
      _confirmPickup = null;
    });
    // „K vyzvednutí“: pobočka motorky po úpravě (u výměny pobočka NOVÉ motorky)
    // — načte se znovu, po změně motorky je jiná.
    final load = pickupMotoId != null
        ? loadMotoPickupInfo(pickupMotoId)
        : loadBookingPickupInfo(widget.bookingId);
    load.then((p) {
      if (mounted && p != null) setState(() => _confirmPickup = p);
    });
  }

  @override
  Widget build(BuildContext context) {
    final gear = _booking;
    if (gear != null && gear.isGearOnly) {
      return GearEditScreen(
        res: gear,
        onBack: () => context.backOr(Routes.reservations),
        onReload: _loadBooking,
      );
    }
    // Podmínky storna ze serveru (P13 B2) — drží provider načtený pro
    // náhled zkrácení ([_freeStornoPct]).
    ref.watch(bookingCancelTermsProvider(widget.bookingId));
    if (_confirmed) {
      // E3-02 (v2 only): a refund without a date change (e.g. a later pickup
      // time with the late-pickup discount) is not a shortening — neutral
      // title and lead line; the refund lines stay as they are.
      var title = _confirmTitle;
      var message = _confirmMessage;
      final b = _booking;
      if (MgV2.on(context) && b != null && title == t(context).tr('shorteningConfirmed') &&
          _sameDay(_newStart ?? b.startDate, b.startDate) && _sameDay(_newEnd ?? b.endDate, b.endDate)) {
        final shortened = t(context).tr('reservationShortened');
        title = t(context).tr('jxChangeSavedTitle');
        if (message.startsWith(shortened)) {
          message = t(context).tr('jxChangeSavedLead') + message.substring(shortened.length);
        }
      }
      return EditConfirmPage(
        title: title,
        message: message,
        isRefund: _confirmIsRefund,
        pickup: _confirmPickup,
      );
    }
    if (_booking == null) {
      // Načítání / chyba — vždy s šipkou zpět a (u chyby) „Zkusit znovu".
      return EditStateScaffold(
        onBack: () => context.backOr(Routes.reservations),
        error: _loadError,
        onRetry: _loadError == null
            ? null
            : () {
                setState(() => _loadError = null);
                _loadBooking();
              },
      );
    }
    final calc = _calc;
    final subSection = _subSection();
    // Samoobslužná pobočka bez přistavení / odvozu na adresu (rozhodnutí
    // majitele 2026-09-28, feature flag `self_service_delivery` — default
    // OFF): úpravou je nejde NOVĚ zvolit; volby zůstávají vidět zabalené
    // s vysvětlením. Rezervace, která přistavení/odvoz už má (vznikla dřív),
    // si ho ponechá — dokud zůstává u stejné motorky (DB trigger hlídá jen
    // novou volbu a výměnu motorky). Po výměně na motorku ze samoobsluhy se
    // způsob vrací na pobočku, jinak by uložení DB odmítla.
    final deliveryBlocked = selfServiceDeliveryBlocked(
        branchType: _effBranchType,
        flagEnabled:
            ref.watch(selfServiceDeliveryEnabledProvider).valueOrNull ?? false);
    final motoChanged = _newMotoId != null && _newMotoId != _booking!.motoId;
    final pickupBlocked = deliveryBlocked &&
        (motoChanged ||
            bookingMethodWithAddress(_booking!.pickupMethod, _booking!.pickupAddress) != 'delivery');
    final returnBlocked = deliveryBlocked &&
        (motoChanged ||
            bookingMethodWithAddress(_booking!.returnMethod, _booking!.returnAddress) != 'delivery');
    if ((pickupBlocked && _pickupMethod == 'delivery') ||
        (returnBlocked && _returnMethod == 'delivery')) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        setState(() {
          if (pickupBlocked) {
            _pickupMethod = 'store';
            _pickupDelivFee = 0;
          }
          if (returnBlocked) {
            _returnMethod = 'store';
            _returnDelivFee = 0;
          }
        });
      });
    }
    // Samoobslužná pobočka (zadání 2026-10-01 večer): čas VYZVEDNUTÍ se volí
    // i v úpravě (řídí slevu za vyzvednutí od 12:00; rezervaci s ní kiosk
    // vydá až od 12:00). Čas NÁVRATU na pobočku se nevolí — výběr se jen
    // SKRYJE, uložená hodnota se NEPŘEPISUJE (nové rezervace mají 23:59 už
    // z formuláře, smlouva u samoobsluhy dává konec dne vždy). Po přepnutí na
    // adresu se 23:59 vrací na výchozí čas, aby nabídka nezačínala na 23:59.
    // Nezměněná „pobočka“ u web/AI rezervace s adresou = ve skutečnosti
    // přistavení/odvoz (viz bookingMethodWithAddress) → čas nechat vidět.
    final effPickup = _pickupMethod == 'store' && _booking!.pickupMethod != 'delivery'
        ? bookingMethodWithAddress(_booking!.pickupMethod, _booking!.pickupAddress)
        : _pickupMethod;
    final effReturn = _returnMethod == 'store' && _booking!.returnMethod != 'delivery'
        ? bookingMethodWithAddress(_booking!.returnMethod, _booking!.returnAddress)
        : _returnMethod;
    final pickupAtSelfService =
        _effBranchType == selfServiceBranchType && effPickup != 'delivery';
    final hideReturnTime = selfServiceHidesReturnTime(
        branchType: _effBranchType, returnMethod: effReturn);
    // Stará značka 00:01 („kdykoliv během prvního dne“, ranní pravidlo
    // 2026-10-01) se NEpřepisuje, dokud zákazník výběr času sám nezmění —
    // otevření úprav nesmí vyrobit fantomovou změnu 00:01 → 09:00 (doplatek
    // ani historii). Výběr ukazuje 09:00 jen jako návrh. Přistavení čas
    // potřebuje (min. teď + 6 h) → tam se 09:00 doplní rovnou.
    final legacyPickup =
        !_pickupTouched && isLegacyAllDayPickupTime(_pickupTime);
    final String? pickupFix =
        legacyPickup && effPickup == 'delivery' ? '09:00' : null;
    // DB (sloupec time) vrací HH:MM:SS — porovnávat jen HH:MM. Skryté pole
    // vrací ULOŽENOU hodnotu (čas zvolený při odvozu se po přepnutí zpět
    // na pobočku neuloží — žádná falešná změna).
    final storedReturn = _booking!.returnTime ?? '19:00';
    // 23:59 → výchozí čas jen u rezervace ze samoobsluhy (i po výměně na
    // obslužnou); ručně zadaný čas u čistě obslužné rezervace se nemění.
    final ssOrigin = _booking!.branchType == selfServiceBranchType ||
        _effBranchType == selfServiceBranchType;
    // Vrácení se úpravou přesunulo NA samoobslužnou pobočku (jiný způsob
    // vrácení nebo výměna motorky) → automaticky 23:59; rezervace, která
    // tam už vracela, si nechává uloženou hodnotu (žádná falešná změna).
    final wasSelfServiceAtBranch =
        _booking!.branchType == selfServiceBranchType &&
            bookingMethodWithAddress(
                    _booking!.returnMethod, _booking!.returnAddress) !=
                'delivery';
    final hiddenReturn =
        wasSelfServiceAtBranch ? storedReturn : selfServiceReturnTime;
    final String? returnFix = hideReturnTime
        ? (_hm(_returnTime) != _hm(hiddenReturn) ? hiddenReturn : null)
        : (ssOrigin && _hm(_returnTime) == selfServiceReturnTime
            ? '19:00'
            : null);
    if (pickupFix != null || returnFix != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        setState(() {
          if (pickupFix != null) {
            _pickupTime = pickupFix;
            _pickupTouched = true;
          }
          if (returnFix != null) _returnTime = returnFix;
        });
      });
    }
    final bookedAsync = ref.watch(bookedDatesProvider(_booking!.motoId ?? ''));
    final profile = ref.watch(profileProvider);
    // Skupiny ŘP zákazníka. Dřív se četl neexistující sloupec `license_type`
    // (vždy null → filtr motorek podle ŘP byl mrtvý a RPC pak vracelo
    // license_insufficient); správně `profiles.license_group[]` jako všude jinde.
    final userLicenseGroups = ((profile.valueOrNull?['license_group'] as List?) ?? const [])
        .map((e) => e.toString().trim().toUpperCase())
        .where((e) => e.isNotEmpty)
        .toList();

    // Adresa, kterou rezervace už má, se ukáže vyplněná; list nabídne adresu
    // druhé strany a z profilu (2026-10-22, nic nevyplňovat dvakrát).
    final addrCarry = EditAddressCarry.of(_booking!, pickupMethod: _pickupMethod,
        returnMethod: _returnMethod, pickupNew: _pickupAddrNew, returnNew: _returnAddrNew);

    // ── v2 (PLAN §2.4.3): tytéž sekce, zavření i akce vytažené beze změny
    // (hoist), ať je starý i nový strom použijí stejně. ──
    final canMove = _booking!.status == 'reserved' &&
        _booking!.paymentStatus == 'paid' &&
        !_booking!.startDateInPast;
    final canSwap = (_booking!.status == 'reserved' || _booking!.status == 'active') &&
        _booking!.paymentStatus == 'paid';
    void selectExtend() => setState(() { _tab = 'extend'; _shortenDir = null; _newStart = _booking!.startDate; _newEnd = _booking!.endDate; });
    void selectShorten() => setState(() { _tab = 'shorten'; _shortenDir = null; _newStart = _booking!.startDate; _newEnd = _booking!.endDate; });
    void selectMove() => setState(() { _tab = 'move'; _shortenDir = null; _newStart = _booking!.startDate; _newEnd = _booking!.endDate; });
    void selectSwap() => setState(() { _tab = 'swap'; _shortenDir = null; _newStart = _booking!.startDate; _newEnd = _booking!.endDate; });
    final swapSection = SwapMotoSection(
              booking: _booking!,
              userLicenseGroups: userLicenseGroups,
              onSwapped: (swapDate, swapTime, newMotoName, newMotoId) {
                ref.invalidate(reservationsProvider);
                ref.invalidate(reservationByIdProvider(widget.bookingId));
                ref.invalidate(doorCodesProvider(widget.bookingId));
                ref.invalidate(bookingGateInfoProvider(widget.bookingId));
                ref.invalidate(bookedDatesProvider(_booking!.motoId ?? ''));
                _showConfirmation(
                  title: t(context).tr('swap.successTitle'),
                  message: t(context).tr('swap.success')
                      .replaceAll('{date}', _fmt(swapDate))
                      .replaceAll('{time}', swapTime)
                      .replaceAll('{moto}', newMotoName),
                  pickupMotoId: newMotoId,
                );
              },
            );
    final calendarSection = EditCalendarSection(
            tab: _tab,
            isActive: _isActive,
            origStart: _booking!.startDate,
            origEnd: _booking!.endDate,
            newStart: _newStart,
            newEnd: _newEnd,
            diffDays: calc.diffDays,
            shortenDir: _shortenDir,
            calendarInstruction: _getCalendarInstruction(),
            motoName: _booking!.motoName,
            shortId: _booking!.shortId,
            bookedDates: bookedAsync.valueOrNull ?? <BookedDateRange>[],
            onDatesChanged: (s, e) => setState(() { _newStart = s; _newEnd = e; }),
            onError: (msg) => ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(content: Text(msg), duration: const Duration(seconds: 2))),
            onShortenStart: () => setState(() { _shortenDir = 'start'; _newStart = _booking!.startDate; _newEnd = _booking!.endDate; }),
            onShortenEnd: () => setState(() { _shortenDir = 'end'; _newStart = _booking!.startDate; _newEnd = _booking!.endDate; }),
          );
    final AddressRowBuilder? addrRowV2 =
        MgV2.on(context) ? (c, d) => ResEditAddressRowV2(data: d) : null;
    final pickupPlace = AddressPickerWidget(label: t(context).pickup, isPickup: true, method: _pickupMethod,
                branchLabel: _effBranchLabel,
                deliveryBlocked: pickupBlocked,
                initialAddress: addrCarry.savedPickup,
                currentAddress: _pickupAddrNew,
                quick: addrCarry.quick(t(context).tr, pickup: true, profile: profile.valueOrNull),
                rowBuilder: addrRowV2,
                onMethodChanged: (m) => setState(() => _pickupMethod = m),
                onAddressChanged: (a) => setState(() => _pickupAddrNew = _addrText(a)),
                onDeliveryFeeChanged: (f) => setState(() => _pickupDelivFee = f));
    final pickupTimePicker = EditTimePicker(
                label: t(context).tr(effPickup == 'delivery' ? 'pickupTimeEdit' : 'pickupTimeLabel'),
                value: legacyPickup ? '09:00' : _pickupTime,
                onChanged: (v) => setState(() {
                  _pickupTime = v;
                  _pickupTouched = true;
                }));
    final returnPlace = AddressPickerWidget(label: t(context).returnLabel, isPickup: false, method: _returnMethod,
              branchLabel: _effBranchLabel,
              deliveryBlocked: returnBlocked,
              initialAddress: addrCarry.savedReturn,
              currentAddress: _returnAddrNew,
              quick: addrCarry.quick(t(context).tr, pickup: false, profile: profile.valueOrNull),
              rowBuilder: addrRowV2,
              onMethodChanged: (m) => setState(() => _returnMethod = m),
              onAddressChanged: (a) => setState(() => _returnAddrNew = _addrText(a)),
              onDeliveryFeeChanged: (f) => setState(() => _returnDelivFee = f));
    final returnTimePicker = EditTimePicker(label: t(context).tr('returnTimeEdit'), value: _returnTime,
                onChanged: (v) => setState(() => _returnTime = v));
    final motoSection = EditMotoChangeSection(
              bookingId: widget.bookingId,
              rangeStart: _newStart ?? _booking!.startDate,
              rangeEnd: _newEnd ?? _booking!.endDate,
              currentMotoName: _booking!.motoName,
              currentMotoId: _booking!.motoId,
              newMotoId: _newMotoId,
              expanded: _motoExpanded,
              userLicenseGroups: userLicenseGroups,
              // S vozíkem nelze přejet na motorku ze samoobslužné pobočky.
              hasTrailer: _booking!.trailerMotoId != null,
              onMotoSelected: (id) => setState(() => _newMotoId = id),
              onToggleExpanded: () => setState(() => _motoExpanded = !_motoExpanded),
            );
    final extrasSection = EditExtrasSection(
              selectedExtras: _selectedExtras,
              pickupMethod: _pickupMethod,
              returnMethod: _returnMethod,
              isKids: _booking!.motoLicenseRequired == 'N',
              selfService: _effBranchType == selfServiceBranchType,
              ownGear: _ownGear,
              loyaltyLevel: _appOnlyLevel(
                  ref.watch(loyaltyStatusProvider).valueOrNull?.level ?? 0),
              helmetSize: _helmetSize, jacketSize: _jacketSize, pantsSize: _pantsSize,
              bootsSize: _bootsSize, glovesSize: _glovesSize,
              passengerHelmetSize: _passengerHelmetSize,
              passengerJacketSize: _passengerJacketSize,
              passengerPantsSize: _passengerPantsSize,
              passengerBootsSize: _passengerBootsSize,
              onExtrasChanged: (extras) => setState(() { _selectedExtras.clear(); _selectedExtras.addAll(extras); }),
              onOwnGearChanged: (v) => setState(() => _ownGear = v),
              onHelmetSize: (s) => setState(() => _helmetSize = s),
              onJacketSize: (s) => setState(() => _jacketSize = s),
              onPantsSize: (s) => setState(() => _pantsSize = s),
              onBootsSize: (s) => setState(() => _bootsSize = s),
              onGlovesSize: (s) => setState(() => _glovesSize = s),
              onPassengerHelmetSize: (s) => setState(() => _passengerHelmetSize = s),
              onPassengerJacketSize: (s) => setState(() => _passengerJacketSize = s),
              onPassengerPantsSize: (s) => setState(() => _passengerPantsSize = s),
              onPassengerBootsSize: (s) => setState(() => _passengerBootsSize = s),
              onPassengerGlovesSize: (s) => setState(() => _passengerGlovesSize = s),
            );
    final resMotoId = _booking!.motoId;
    final Widget extrasBlock = resMotoId == null || resMotoId.isEmpty
        ? extrasSection
        : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            extrasSection,
            EditMotoExtras(
              bookingId: widget.bookingId,
              motoId: resMotoId,
              start: _booking!.startDate,
              end: _booking!.endDate,
              initial: _motoExtras ?? gearExtraSel(_booking!.gearExtras),
              onChanged: (v) => _motoExtras = v,
            ),
          ]);
    final VoidCallback? saveAction = _tab == 'move'
                  ? ((!_saving && _moveChanged) ? _saveMove : null)
                  : ((!_saving && (calc.hasChanges || _ownGearChanged) && _missingGearSizes().isEmpty) ? _save : null);
    final String saveLabel = _tab == 'move'
                          ? t(context).tr('moveSaveBtn')
                          : (calc.effectivePriceDiff > 0
                              ? (cardCharge(calc.effectivePriceDiff).isWaive
                                  ? t(context).tr('pdSaveFree')
                                  : '${t(context).tr('proceedToPayment')} (+${Money.czk(cardCharge(calc.effectivePriceDiff).charge)})')
                              : t(context).tr('saveChangesBtn'));
    if (MgV2.on(context)) {
      final datesOrSwap = _tab == 'move' || _tab == 'swap';
      // Doplatek kartou: popisek a částka zvlášť („ZAPLATIT DOPLATEK · 4 296 Kč")
      // + „Původně → nově" nad tlačítkem; tytéž hodnoty jako saveLabel výše.
      final payCharge = _tab != 'move' && calc.effectivePriceDiff > 0 && !cardCharge(calc.effectivePriceDiff).isWaive
          ? cardCharge(calc.effectivePriceDiff).charge
          : null;
      return ResEditV2View(
        booking: _booking!,
        tab: _tab,
        isActive: _isActive,
        canMove: canMove,
        canSwap: canSwap,
        returnTimeAvailable: !hideReturnTime,
        calc: calc,
        sections: ResEditV2Sections(
          swap: _tab == 'swap' ? swapSection : null,
          calendar: _tab != 'swap' ? calendarSection : null,
          pickupPlace: !_isActive && !datesOrSwap ? pickupPlace : null,
          pickupTime: !_isActive && !datesOrSwap ? pickupTimePicker : null,
          pickupLegacyLine: legacyPickup && effPickup != 'delivery',
          pickupSelfServiceHint: pickupAtSelfService,
          returnPlace: !datesOrSwap ? returnPlace : null,
          returnTime: !datesOrSwap && !hideReturnTime ? returnTimePicker : null,
          moto: !_isActive && !datesOrSwap ? motoSection : null,
          extras: !_isActive && !datesOrSwap ? extrasBlock : null,
          subscription: _tab != 'swap' ? subSection : null,
        ),
        stornoPct: _tab == 'shorten' && calc.diffDays < 0
            ? (_freeStornoPct ?? StornoCalc.effectiveRefundPercent(_newStart ?? _booking!.startDate, _booking!))
            : null,
        missingSizes: !datesOrSwap ? _missingGearSizes() : const [],
        saveLabel: _tab == 'swap'
            ? null
            : (payCharge != null
                ? t(context).tr('v2UxRpPayDiffCta')
                // E3-06: removing days says what the button does.
                : _tab == 'shorten' && calc.diffDays < 0
                    ? t(context).tr('jxShortenCta')
                    : saveLabel),
        savePrice: _tab == 'swap' || payCharge == null ? null : Money.czk(payCharge),
        saveContext: _tab == 'swap'
            ? null
            : payCharge != null
                ? t(context).trArgs('v2UxRpPayDiff', {'from': Money.czk(_booking!.totalPrice), 'to': Money.czk(calc.newTotal)})
                // AFT-05: zkrácení — kolik se vrátí, tytéž hodnoty jako hláška refundAmount.
                : _tab == 'shorten' && calc.effectivePriceDiff < 0
                    ? t(context).trArgs('claRpRefundCtx',
                        {'amount': Money.czk(-calc.effectivePriceDiff), 'pct': '${calc.stornoPercent}'})
                    // E3-02: any other refund (e.g. late-pickup discount) is told before saving.
                    : _tab != 'move' && _tab != 'shorten' && calc.effectivePriceDiff < 0
                        ? t(context).trArgs('jxRefundCtx', {'amount': Money.czk(-calc.effectivePriceDiff)})
                        : null,
        onSave: saveAction,
        saving: _saving,
        onBack: () => context.backOr(Routes.reservations),
        onSelectExtend: selectExtend,
        onSelectShorten: selectShorten,
        onSelectMove: selectMove,
        onSelectSwap: selectSwap,
      );
    }

    return Scaffold(
      backgroundColor: MotoGoColors.bg,
      body: ListView(
        padding: EdgeInsets.zero,
        children: [
          // === HEADER ===
          Container(
            padding: EdgeInsets.fromLTRB(16, MediaQuery.of(context).padding.top + 12, 16, 14),
            decoration: const BoxDecoration(color: MotoGoColors.dark, borderRadius: BorderRadius.vertical(bottom: Radius.circular(24))),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                MgBackTap(onTap: () => context.backOr(Routes.reservations),
                  child: Container(width: 36, height: 36,
                    decoration: BoxDecoration(color: MotoGoColors.green, borderRadius: BorderRadius.circular(10)),
                    child: const Icon(Icons.arrow_back, size: 18, color: Colors.black))),
                const SizedBox(width: 12),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(t(context).tr('editReservation'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: Colors.white)),
                  Text('${_booking!.motoName} · ${_booking!.shortId}',
                    style: TextStyle(fontSize: 11, color: Colors.white.withValues(alpha: 0.6))),
                ])),
              ]),
              const SizedBox(height: 8),
              Row(children: [
                Container(padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                  decoration: BoxDecoration(color: MotoGoColors.green, borderRadius: BorderRadius.circular(8)),
                  child: Text('${_fmt(_booking!.startDate)} – ${_fmt(_booking!.endDate)}',
                    style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: Colors.black))),
                const SizedBox(width: 8),
                Text('${_isActive ? t(context).active : t(context).upcoming} · ${calc.origDays} ${calc.origDays == 1 ? t(context).tr("day1") : calc.origDays < 5 ? t(context).tr("days24") : t(context).tr("days5")}',
                  style: TextStyle(fontSize: 11, color: Colors.white.withValues(alpha: 0.5))),
              ]),
            ]),
          ),

          // === TABY ===
          Padding(padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
            child: Row(children: [
              EditTabBtn(label: t(context).tr('extendChangePlace'), active: _tab == 'extend',
                onTap: selectExtend),
              const SizedBox(width: 6),
              EditTabBtn(label: t(context).tr('shortenChangePlace'), active: _tab == 'shorten',
                onTap: selectShorten),
              // Posun termínu zdarma — dokud motorka NENÍ převzatá (status 'reserved')
              // a nejpozději v den začátku termínu; parita se serverem
              // (reschedule_booking_free) i s webem.
              if (canMove) ...[
                const SizedBox(width: 6),
                EditTabBtn(label: t(context).tr('moveChangePlace'), active: _tab == 'move',
                  onTap: selectMove),
              ],
              // Výměna motorky uprostřed rezervace — reserved/active + zaplaceno.
              if (canSwap) ...[
                const SizedBox(width: 6),
                EditTabBtn(label: t(context).tr('swap.tab'), active: _tab == 'swap',
                  onTap: selectSwap),
              ],
            ])),

          // === VÝMĚNA MOTORKY UPROSTŘED REZERVACE ===
          if (_tab == 'swap')
            swapSection,

          // === TERMÍN ===
          if (_tab != 'swap')
          calendarSection,

          // === POSUN ZDARMA — info banner ===
          if (_tab == 'move')
            Padding(padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
              child: Container(padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: MotoGoColors.greenPale,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: MotoGoColors.green, width: 1)),
                child: Row(children: [
                  const Icon(Icons.swap_horiz, size: 18, color: MotoGoColors.greenDarker),
                  const SizedBox(width: 8),
                  Expanded(child: Text(t(context).tr('moveFreeNote'),
                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: MotoGoColors.greenDarker))),
                ]))),

          // === PŘISTAVENÍ MOTORKY (only for upcoming) ===
          if (!_isActive && _tab != 'move' && _tab != 'swap')
            EditCard(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                const Icon(Icons.motorcycle, size: 16, color: MotoGoColors.greenDark),
                const SizedBox(width: 6),
                Text(t(context).tr('pickupMotorcycle'), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: MotoGoColors.black)),
              ]),
              const SizedBox(height: 8),
              pickupPlace,
              const SizedBox(height: 8),
              // Stará rezervace „bez času“ — stav do první změny výběru.
              if (legacyPickup && effPickup != 'delivery') ...[
                Text('${t(context).pickupTime}: ${t(context).tr('ssPickupAnyTime')}',
                  style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: MotoGoColors.g400)),
                const SizedBox(height: 6),
              ],
              // Na pobočce „ČAS VYZVEDNUTÍ“, u přistavení „ČAS PŘISTAVENÍ“.
              pickupTimePicker,
              // Samoobsluha: vrácení bez času + sleva / výdej kiosku od 12:00.
              if (pickupAtSelfService) ...[
                const SizedBox(height: 6),
                Text('🌗 ${t(context).tr('ssPickupHint')}',
                  style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF4A6357))),
              ],
            ])),

          // === VRÁCENÍ MOTORKY ===
          if (_tab != 'move' && _tab != 'swap')
            EditCard(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              const Icon(Icons.assignment_return, size: 16, color: MotoGoColors.greenDark),
              const SizedBox(width: 6),
              Text(t(context).tr('returnMotorcycle'), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: MotoGoColors.black)),
            ]),
            const SizedBox(height: 8),
            returnPlace,
            if (!hideReturnTime) ...[
              const SizedBox(height: 8),
              returnTimePicker,
            ],
          ])),

          // === ZMĚNA MOTORKY (collapsible, only for upcoming) ===
          if (!_isActive && _tab != 'move' && _tab != 'swap')
            motoSection,

          // === DOPLŇKY (only for upcoming) ===
          if (!_isActive && _tab != 'move' && _tab != 'swap')
            extrasBlock,

          // === STORNO NOTE (shorten tab) ===
          if (_tab == 'shorten') ...[
            Padding(padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
              child: Container(padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(color: MotoGoColors.amberBg, borderRadius: BorderRadius.circular(10)),
                child: Text('${t(context).tr('stornoConditions')} ${t(context).tr('stornoRules')}',
                  style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF92400E))))),
            // Dynamic storno warning when date is selected
            if (calc.diffDays < 0) _buildStornoWarning(context),
          ],

          // === PŘEDPLATNÉ (pravidla tarifu / dny navíc) ===
          if (_tab != 'swap' && subSection != null) subSection,
          // === CENOVÝ PŘEHLED ===
          if (calc.hasChanges && _tab != 'move' && _tab != 'swap')
            EditCard(child: Column(children: [
              EditPriceRow(t(context).tr('originalPrice'), '${Money.czk(_booking!.totalPrice)}'),
              EditPriceRow(t(context).tr('originalDuration'), '${calc.origDays} ${calc.origDays == 1 ? t(context).tr("day1") : calc.origDays < 5 ? t(context).tr("days24") : t(context).tr("days5")}'),
              if (calc.diffDays != 0) EditPriceRow(t(context).tr('newDuration'), '${calc.newDays} ${calc.newDays == 1 ? t(context).tr("day1") : calc.newDays < 5 ? t(context).tr("days24") : t(context).tr("days5")}'),
              if (calc.diffDays > 0) EditPriceRow('${t(context).tr('extensionLabel')} (+${calc.diffDays} ${calc.diffDays == 1 ? t(context).tr("day1") : calc.diffDays < 5 ? t(context).tr("days24") : t(context).tr("days5")})',
                '+${Money.czk(calc.dateChangeAmount)}'),
              if (calc.diffDays < 0) EditPriceRow('${t(context).tr('shorteningLabel')} (${calc.diffDays.abs()} ${calc.diffDays.abs() == 1 ? t(context).tr("day1") : calc.diffDays.abs() < 5 ? t(context).tr("days24") : t(context).tr("days5")})',
                '-${Money.czk(calc.dateChangeAmount.abs())}'),
              // Sleva 50 % na 1. den (pozdní vyzvednutí) — dopad změny na cenu
              if (calc.latePickupDelta != 0)
                EditPriceRow(t(context).tr('latePickupDiscountLabel'),
                  '${calc.latePickupDelta > 0 ? "+" : "−"}${Money.czk(calc.latePickupDelta.abs())}'),
              // Doprava: účtuje/vrací se ROZDÍL oproti původní rezervaci
              if (calc.deliveryFeeDelta != 0)
                EditPriceRow(
                  '${t(context).tr('pickupDeliveryLabel')} / ${t(context).tr('returnDeliveryLabel')}',
                  '${calc.deliveryFeeDelta > 0 ? "+" : "−"}${Money.czk(calc.deliveryFeeDelta.abs())}'),
              if (calc.extrasTotal > 0) EditPriceRow(t(context).tr('addons'), '+${Money.czk(calc.extrasTotal)}'),
              // Sleva se přepočítává na nový obsah rezervace (varianta B) —
              // řádek ukazuje úpravu slevy, finální Doplatek/Vrácení je PO slevě.
              if ((_booking!.discountAmount ?? 0) > 0 && calc.newDiscountAmount != (_booking!.discountAmount ?? 0))
                EditPriceRow(t(context).tr('discountLabel'),
                  '${(_booking!.discountAmount ?? 0).toStringAsFixed(0)} → ${Money.czk(calc.newDiscountAmount)}'),
              const Divider(height: 16),
              Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                Text(calc.effectivePriceDiff > 0 ? t(context).tr('surcharge') : calc.effectivePriceDiff < 0 ? t(context).tr('refundLabel') : t(context).tr('differenceLabel'),
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w900, color: MotoGoColors.black)),
                Text('${calc.effectivePriceDiff > 0 ? "+" : ""}${Money.czk(calc.effectivePriceDiff)}',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900,
                    color: calc.effectivePriceDiff > 0 ? MotoGoColors.red : calc.effectivePriceDiff < 0 ? MotoGoColors.greenDarker : MotoGoColors.black)),
              ]),
              // Minimum karty (D1): doplatek 1–15 Kč → kartou 15 Kč; do 1 Kč bez platby.
              if (calc.effectivePriceDiff > 0)
                CardRoundingNote(
                    due: calc.effectivePriceDiff,
                    roundKey: 'pdRoundEditHint',
                    waiveKey: 'pdWaiveEditHint',
                    showLine: false),
              // i při 0 Kč: pozdější čas ve stornu → sleva přiznaná jen z části
              if (calc.datesDiffRaw < 0 && (calc.effectivePriceDiff < 0 || calc.stornoPercent < 100))
                Padding(padding: const EdgeInsets.only(top: 4),
                  child: Text('${t(context).tr('stornoRefundPercent').replaceAll('{percent}', '${calc.stornoPercent}')}',
                    style: const TextStyle(fontSize: 10, color: MotoGoColors.g400))),
            ])),

          // === MISSING SIZES WARNING (přistavení) ===
          if (_tab != 'move' && _tab != 'swap' && _missingGearSizes().isNotEmpty)
            Padding(padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
              child: Container(padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: const Color(0xFFFFF9E6),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFFFFD54F))),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Icon(Icons.warning_amber_rounded, size: 18, color: Color(0xFF92400E)),
                  const SizedBox(width: 8),
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(t(context).tr('fillGearSizesOnDelivery'),
                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Color(0xFF92400E))),
                    const SizedBox(height: 2),
                    Text('${t(context).tr('missingLabel')}: ${_missingGearSizes().join(', ')}',
                      style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF92400E))),
                  ])),
                ]))),

          // === CTA BUTTON (swap má vlastní tlačítko v sekci) ===
          if (_tab != 'swap')
          Padding(padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: SizedBox(height: 52, child: PressableScale(
              enabled: !_saving,
              child: ElevatedButton(
              onPressed: saveAction,
              style: ElevatedButton.styleFrom(
                backgroundColor: MotoGoColors.green, foregroundColor: Colors.black,
                disabledBackgroundColor: MotoGoColors.g200,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(50))),
              child: _saving
                  ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.black))
                  : Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                      Text(saveLabel,
                        style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, letterSpacing: 0.3)),
                      const SizedBox(width: 6), const Icon(Icons.arrow_forward, size: 16),
                    ]),
            )))),

          SizedBox(height: MediaQuery.of(context).padding.bottom + 16),
        ],
      ),
    );
  }
}
