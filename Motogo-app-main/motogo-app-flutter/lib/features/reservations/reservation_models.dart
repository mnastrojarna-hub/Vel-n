import 'dart:ui' show Color;
import '../../core/date_days.dart';
import '../../core/i18n/i18n_provider.dart' show AppTranslations, lastKnownAppLang;
import '../../core/booking_rules.dart';
import '../gear_rental/gear_extras.dart' show GearExtraPick;
import 'gear/gear_models.dart';
import '../subscription/res_sub_info.dart';

export 'gear/gear_models.dart' show GearLine;
export '../subscription/res_sub_info.dart' show ResSubInfo;

/// Zaplacená rezervace i po vratce z úpravy (`partial_refund`/`refund_pending`).
const sosPaidStates = {'paid', 'partial_refund', 'refund_pending'};

/// Hradlo kiosku pro [Reservation.selfServiceLateGate] — mimo třídu, protože
/// uvnitř by jméno sdíleného helperu zastínil stejnojmenný getter.
bool _lateGateOf(Reservation r) => selfServiceLateGate(
      branchType: r.branchType,
      pickupMethod: r.pickupMethod,
      pickupAddress: r.pickupAddress,
      lateDiscount: r.latePickupDiscount,
      pickedUpAt: r.pickedUpAt,
      status: r.status,
      sosReplacement: r.sosReplacement,
    );

/// Reservation status — mirrors _mapStatus() from reservations-ui.js.
enum ResStatus {
  aktivni,      // Active — termín běží a motorka je VYDANÁ (u pobočky podepsaný protokol)
  nadchazejici, // Upcoming — termín v budoucnu, NEBO běží, ale motorka ještě nevydaná
  dokoncene,    // Completed — end date in past or status=completed
  cancelled,    // Cancelled
}

/// Parsed booking with moto info — from Supabase bookings + motorcycles join.
class Reservation {
  final String id;
  final String? motoId;
  final String motoName;
  final String? motoImage;
  final String? category;
  final String? branchName;
  final String status; // pending, reserved, active, completed, cancelled
  final String paymentStatus; // unpaid, paid, refunded, partial_refund
  final DateTime startDate;
  final DateTime endDate;
  final String? pickupTime;
  final String? returnTime;
  final String pickupMethod;
  final String? pickupAddress;
  final String returnMethod;
  final String? returnAddress;
  final double totalPrice;
  final double? deliveryFee;
  final double? extrasPrice;
  final double? discountAmount;
  final double? latePickupDiscount;
  final double? loyaltyDiscountAmount;
  final String? bookingSource; // 'app' | 'web' | null (legacy)
  /// Zvolený kanál nezaplacené rezervace (`qr`, `crypto`, null = karta).
  final String? payChannel;
  /// Okno na zaplacení vyžádané appkou (5.0.6, `pay_hold_until`, zapisuje
  /// jen server). Je-li, o zrušení rozhoduje VÝHRADNĚ server.
  final DateTime? payHoldUntil;
  final String? discountCode;
  final bool sosReplacement;
  final bool endedBySos;
  final String? sosIncidentId;
  final int? rating;
  final DateTime? ratedAt;
  final DateTime createdAt;
  final DateTime? confirmedAt;
  final DateTime? pickedUpAt;
  final DateTime? returnedAt;
  final DateTime? cancelledAt;
  final String? cancellationReason;
  final String? stripePaymentIntentId;
  final String? contractUrl;
  final String? paymentMethod;
  final double? pickupLat;
  final double? pickupLng;
  final double? returnLat;
  final double? returnLng;
  final String? branchAddress;
  final String? branchCity;
  final double? branchLat;
  final double? branchLng;
  final String? branchType; // 'samoobslužná' | 'obslužná'
  /// Přiřazený kus vozíku (`bookings.trailer_moto_id`). Když není null,
  /// nesmí jít rezervace přehodit na motorku ze SAMOOBSLUŽNÉ pobočky — ta
  /// vozík nevydává (`trg_check_trailer_overlap` od 20260921f/g; 20260921c
  /// tuto kontrolu dočasně odebralo; RPC `split_booking_moto_swap` rev.10 a
  /// `_apply_booking_changes_core` ji vrací už v dry-runu, před platbou).
  final String? trailerMotoId;
  final double? stornoFee;
  final double? refundAmount;
  final String? motoLicenseRequired; // A, A2, A1, AM, B, N
  final String? helmetSize;
  final String? jacketSize;
  final String? pantsSize;
  final String? bootsSize;
  final String? glovesSize;
  final String? passengerHelmetSize;
  final String? passengerJacketSize;
  final String? passengerPantsSize;
  final String? passengerBootsSize;
  final String? passengerGlovesSize;
  /// „Mám vlastní výbavu“ (`bookings.own_gear`, od 2026-09-25): true/false =
  /// explicitní volba zákazníka, NULL = neuvedeno (starší rezervace — backend
  /// odvozuje z prázdných velikostí řidiče). Rozhoduje o kódu šatny.
  final bool? ownGear;
  /// Předávací protokol (samoobslužná pobočka): začátek okna (historie),
  /// čas podpisu (NULL = nepodepsáno → motorka se na kiosku neotevře),
  /// poslední výzva z displeje pobočky (od 2026-10-10 jen informace —
  /// protokol se vyplňuje výhradně na kiosku) a první zavření šatny.
  final DateTime? handoverProtocolStartedAt;
  final DateTime? handoverProtocolFilledAt;
  final DateTime? handoverProtocolPromptedAt;
  final DateTime? gearCollectedAt;
  final DateTime? originalStartDate;
  final DateTime? originalEndDate;
  final List<ModificationEntry> modificationHistory;
  final String? cancelledBySource; // 'admin', 'customer', 'system'
  final String? replacementForBookingId;
  final DateTime? actualReturnDate;
  /// `bookings.booking_kind`: 'moto' | 'gear' (výpůjčka JEN výbavy). Gear se
  /// pozná VÝHRADNĚ podle tohohle, nikdy z `moto_id == null`.
  final String bookingKind;
  /// Jen gear: naceněné řádky (`gear_lines`) a cena za den (`gear_per_day`).
  final List<GearLine> gearLines;
  final double? gearPerDay;
  /// `bookings.gear_extras` — doplňky (nepromoky, tankvak…); u motorky zdarma.
  final List<GearExtraPick> gearExtras;
  /// `bookings.branch_id` — u gear pobočka výpůjčky (sklad, uzavírky, GPS).
  final String? branchId;
  /// Předplatné (5.0.5): čerpání / sleva na dopravu — jen čtení, píše server.
  final ResSubInfo? sub;

  const Reservation({
    required this.id,
    this.motoId,
    required this.motoName,
    this.motoImage,
    this.category,
    this.branchName,
    required this.status,
    required this.paymentStatus,
    required this.startDate,
    required this.endDate,
    this.pickupTime,
    this.returnTime,
    this.pickupMethod = 'branch',
    this.pickupAddress,
    this.returnMethod = 'branch',
    this.returnAddress,
    required this.totalPrice,
    this.deliveryFee,
    this.extrasPrice,
    this.discountAmount,
    this.latePickupDiscount,
    this.loyaltyDiscountAmount,
    this.bookingSource,
    this.payChannel,
    this.payHoldUntil,
    this.discountCode,
    this.sosReplacement = false,
    this.endedBySos = false,
    this.sosIncidentId,
    this.rating,
    this.ratedAt,
    required this.createdAt,
    this.confirmedAt,
    this.pickedUpAt,
    this.returnedAt,
    this.cancelledAt,
    this.cancellationReason,
    this.stripePaymentIntentId,
    this.contractUrl,
    this.paymentMethod,
    this.pickupLat,
    this.pickupLng,
    this.returnLat,
    this.returnLng,
    this.branchAddress,
    this.branchCity,
    this.branchLat,
    this.branchLng,
    this.branchType,
    this.trailerMotoId,
    this.stornoFee,
    this.refundAmount,
    this.motoLicenseRequired,
    this.helmetSize,
    this.jacketSize,
    this.pantsSize,
    this.bootsSize,
    this.glovesSize,
    this.passengerHelmetSize,
    this.passengerJacketSize,
    this.passengerPantsSize,
    this.passengerBootsSize,
    this.passengerGlovesSize,
    this.ownGear,
    this.handoverProtocolStartedAt,
    this.handoverProtocolFilledAt,
    this.handoverProtocolPromptedAt,
    this.gearCollectedAt,
    this.originalStartDate,
    this.originalEndDate,
    this.modificationHistory = const [],
    this.cancelledBySource,
    this.replacementForBookingId,
    this.actualReturnDate,
    this.bookingKind = 'moto',
    this.gearLines = const [],
    this.gearPerDay,
    this.gearExtras = const [],
    this.branchId,
    this.sub,
  });

  factory Reservation.fromJson(Map<String, dynamic> json) {
    final moto = json['motorcycles'] as Map<String, dynamic>?;
    // Výpůjčka výbavy nemá motorku — pobočka z `booking_branch` (join přes
    // bookings.branch_id), ať fungují isSelfService, předání i navigace.
    final gear = json['booking_kind'] == 'gear';
    final branch = gear
        ? json['booking_branch'] as Map<String, dynamic>?
        : moto?['branches'] as Map<String, dynamic>?;

    return Reservation(
      id: json['id'] as String,
      motoId: json['moto_id'] as String?,
      motoName: gear
          ? AppTranslations.of(lastKnownAppLang).tr('gearBookingTitle')
          : moto?['model'] as String? ?? AppTranslations.of(lastKnownAppLang).motorcycle,
      motoImage: moto?['image_url'] as String?,
      category: moto?['category'] as String?,
      branchName: branch?['name'] as String?,
      branchAddress: branch?['address'] as String?,
      branchCity: branch?['city'] as String?,
      branchLat: (branch?['gps_lat'] as num?)?.toDouble(),
      branchLng: (branch?['gps_lng'] as num?)?.toDouble(),
      branchType: branch?['type'] as String?,
      trailerMotoId: json['trailer_moto_id'] as String?,
      status: json['status'] as String? ?? 'pending',
      paymentStatus: json['payment_status'] as String? ?? 'unpaid',
      // tryParse + fallback — žádné chybějící/nestandardní datum nesmí shodit
      // celý seznam rezervací (radši zobraz kartu než „Restartujte aplikaci").
      startDate: DateTime.tryParse(json['start_date']?.toString() ?? '') ?? DateTime.now(),
      endDate: DateTime.tryParse(json['end_date']?.toString() ?? '') ?? DateTime.now(),
      pickupTime: json['pickup_time'] as String?,
      returnTime: json['return_time'] as String?,
      pickupMethod: json['pickup_method'] as String? ?? 'branch',
      pickupAddress: json['pickup_address'] as String?,
      returnMethod: json['return_method'] as String? ?? 'branch',
      pickupLat: (json['pickup_lat'] as num?)?.toDouble(),
      pickupLng: (json['pickup_lng'] as num?)?.toDouble(),
      returnAddress: json['return_address'] as String?,
      returnLat: (json['return_lat'] as num?)?.toDouble(),
      returnLng: (json['return_lng'] as num?)?.toDouble(),
      totalPrice: (json['total_price'] as num?)?.toDouble() ?? 0,
      deliveryFee: (json['delivery_fee'] as num?)?.toDouble(),
      extrasPrice: (json['extras_price'] as num?)?.toDouble(),
      discountAmount: (json['discount_amount'] as num?)?.toDouble(),
      latePickupDiscount: (json['late_pickup_discount_amount'] as num?)?.toDouble(),
      loyaltyDiscountAmount: (json['loyalty_discount_amount'] as num?)?.toDouble(),
      bookingSource: json['booking_source'] as String?,
      payChannel: json['pay_channel'] as String?,
      payHoldUntil: DateTime.tryParse('${json['pay_hold_until'] ?? ''}')?.toLocal(),
      discountCode: json['discount_code'] as String?,
      sosReplacement: json['sos_replacement'] as bool? ?? false,
      endedBySos: json['ended_by_sos'] as bool? ?? false,
      sosIncidentId: json['sos_incident_id'] as String?,
      rating: json['rating'] as int?,
      ratedAt: json['rated_at'] != null ? DateTime.parse(json['rated_at'] as String) : null,
      createdAt: DateTime.tryParse(json['created_at']?.toString() ?? '') ?? DateTime.now(),
      confirmedAt: json['confirmed_at'] != null ? DateTime.parse(json['confirmed_at'] as String) : null,
      pickedUpAt: json['picked_up_at'] != null ? DateTime.parse(json['picked_up_at'] as String) : null,
      returnedAt: json['returned_at'] != null ? DateTime.parse(json['returned_at'] as String) : null,
      cancelledAt: json['cancelled_at'] != null ? DateTime.parse(json['cancelled_at'] as String) : null,
      cancellationReason: json['cancellation_reason'] as String?,
      stripePaymentIntentId: json['stripe_payment_intent_id'] as String?,
      contractUrl: json['contract_url'] as String?,
      paymentMethod: json['payment_method'] as String?,
      stornoFee: (json['storno_fee'] as num?)?.toDouble(),
      refundAmount: (json['refund_amount'] as num?)?.toDouble(),
      motoLicenseRequired: moto?['license_required'] as String?,
      helmetSize: json['helmet_size'] as String?,
      jacketSize: json['jacket_size'] as String?,
      pantsSize: json['pants_size'] as String?,
      bootsSize: json['boots_size'] as String?,
      glovesSize: json['gloves_size'] as String?,
      passengerHelmetSize: json['passenger_helmet_size'] as String?,
      passengerJacketSize: json['passenger_jacket_size'] as String?,
      passengerPantsSize: json['passenger_pants_size'] as String?,
      passengerBootsSize: json['passenger_boots_size'] as String?,
      passengerGlovesSize: json['passenger_gloves_size'] as String?,
      ownGear: json['own_gear'] as bool?,
      handoverProtocolStartedAt: _ts(json['handover_protocol_started_at']),
      handoverProtocolFilledAt: _ts(json['handover_protocol_filled_at']),
      handoverProtocolPromptedAt: _ts(json['handover_protocol_prompted_at']),
      gearCollectedAt: _ts(json['gear_collected_at']),
      originalStartDate: json['original_start_date'] != null
          ? DateTime.tryParse(json['original_start_date'] as String)
          : null,
      originalEndDate: json['original_end_date'] != null
          ? DateTime.tryParse(json['original_end_date'] as String)
          : null,
      modificationHistory: _parseModHistory(json['modification_history']),
      cancelledBySource: json['cancelled_by_source'] as String?,
      replacementForBookingId: json['replacement_for_booking_id'] as String?,
      actualReturnDate: json['actual_return_date'] != null
          ? DateTime.tryParse(json['actual_return_date'] as String)
          : null,
      bookingKind: json['booking_kind'] as String? ?? 'moto',
      gearLines: gear ? parseGearLines(json['gear_lines']) : const [],
      gearPerDay: (json['gear_per_day'] as num?)?.toDouble(),
      gearExtras: GearExtraPick.parse(json['gear_extras']),
      branchId: json['branch_id'] as String?,
      sub: ResSubInfo.fromJson(json),
    );
  }

  /// Výpůjčka hrazená předplatným (0 Kč za pronájem).
  bool get isSubscription => sub?.covered ?? false;

  /// Tvar RPC `get_my_gear_bookings` / `get_web_gear_booking` (výpůjčka
  /// výbavy, viditelná i při vypnutém `gear_rental.app_visible`).
  factory Reservation.fromGearRpc(Map<String, dynamic> json) => gearReservationFromRpc(json);

  /// Výpůjčka jen výbavy (bez motorky) — žádný záznam jízdy, SOS ani motorka.
  bool get isGearOnly => bookingKind == 'gear';

  /// Tolerantní timestamp — chybějící/nestandardní hodnota nesmí shodit seznam.
  static DateTime? _ts(dynamic v) =>
      v == null ? null : DateTime.tryParse(v.toString());

  /// Samoobslužná pobočka (kiosk, kódy, předávací protokol na displeji pobočky).
  bool get isSelfService => branchType == 'samoobslužná';

  /// Čas vyzvednutí jako HH:MM (DB `time` vrací HH:MM:SS); null = bez času,
  /// včetně staré značky 00:01 „kdykoliv během prvního dne“
  /// ([pickupAllDayLegacy]).
  String? get pickupHm {
    final s = (pickupTime ?? '').trim();
    if (s.isEmpty || pickupAllDayLegacy) return null;
    return s.length >= 5 ? s.substring(0, 5) : s;
  }

  /// Stará rezervace „bez času“ (00:01, ranní pravidlo 2026-10-01 / AI) s
  /// vyzvednutím na pobočce — i po výměně motorky na obslužnou pobočku.
  bool get pickupAllDayLegacy =>
      isLegacyAllDayPickupTime(pickupTime) &&
      bookingMethodWithAddress(pickupMethod, pickupAddress) != 'delivery';

  /// Kiosk vydá rezervaci až od 12:00 dne začátku (sleva za vyzvednutí od
  /// 12:00, samoobsluha, převzetí na pobočce) — zrcadlo `_kiosk_release_at`.
  bool get selfServiceLateGate => _lateGateOf(this);

  /// Okamžik výdeje kiosku (12:00 Europe/Prague dne začátku, UTC) nebo null,
  /// když rezervace hradlo nemá.
  DateTime? get kioskReleaseAt =>
      // pražské kalendářní datum začátku (jako SQL _kiosk_release_at)
      selfServiceLateGate ? kioskReleaseAtUtc(pragueWallClock(startDate)) : null;

  /// Hradlo ještě platí (výdej až v budoucnu) — poznámka + CTA v detailu.
  bool get kioskReleasePending {
    final at = kioskReleaseAt;
    return at != null && DateTime.now().toUtc().isBefore(at);
  }

  /// Předávací protokol už je podepsaný (na displeji pobočky, ve Velíně nebo dřív v appce).
  bool get protocolSigned => handoverProtocolFilledAt != null;

  /// Čas SKUTEČNÉHO vydání motorky („Vydáno“ v detailu, start nahrávání jízdy),
  /// nebo null. Na pobočce (samoobslužná i obslužná) nesmí platit jen
  /// `picked_up_at` — same-day platba ho dřív nastavovala už při potvrzení
  /// (RPC confirm_payment, incident 2026-09-28): vydání = zadaný kód motorky
  /// + podepsaný předávací protokol; čas = pozdější z obou. Svoz / přistavení
  /// (bez pobočkového protokolu) a starší dokončené rezervace z doby před
  /// protokoly berou `picked_up_at` z DB.
  DateTime? get issuedAt {
    final pickedUp = pickedUpAt;
    if (pickedUp == null) return null;
    if (!_branchHandover) return pickedUp;
    final signed = handoverProtocolFilledAt;
    if (signed == null) {
      return (returnedAt != null || status == 'completed') ? pickedUp : null;
    }
    return pickedUp.isBefore(signed) ? signed : pickedUp;
  }

  /// Převzetí na pobočce (samoobslužná i obslužná) s předávacím protokolem —
  /// ne svoz / přistavení na adresu.
  bool get _branchHandover {
    final delivery = pickupMethod == 'delivery' || (pickupAddress ?? '').trim().isNotEmpty;
    return (isSelfService || branchType == 'obslužná') && !delivery;
  }

  /// Motorka je vydaná zákazníkovi: DB `status='active'` — živý strážce
  /// `_gate_obsluzna_activation` pustí rezervaci na pobočce do `active` až po
  /// podpisu protokolu (kód + podpis na samoobsluze, protokol ve Velíně na
  /// obslužné i u přistavení; SOS náhradní motorka vzniká rovnou jako `active`)
  /// — stejné pravidlo jako Velín (reserved v termínu = „Nadcházející“).
  /// Navíc podepsaný protokol („nadcházející DO PODPISU“, zadání majitele):
  /// rezervace s vratkou (partial_refund/refund_pending) aktivační triggery
  /// do `active` nepustí, stejně tak fronta podpisů offline kiosku.
  bool get isHandedOver => status == 'active' || issuedAt != null || protocolSigned;

  /// Vlastní výbava řidiče včetně odvození pro starší rezervace bez `own_gear`
  /// (NULL = všechny velikosti základní výbavy řidiče prázdné) — stejné
  /// pravidlo jako DB `_booking_needs_locker` (boty/spolujezdec se řeší zvlášť).
  /// Nárok na šatnu ale od 2026-10-05 vyžaduje i aspoň jednu vybranou velikost
  /// (own_gear=false bez velikostí = bez šatny) — viz `ResPickupProcedure.needsLocker`.
  bool get ownGearEffective =>
      ownGear ??
      [helmetSize, jacketSize, pantsSize, glovesSize].every((s) => (s ?? '').trim().isEmpty);

  static List<ModificationEntry> _parseModHistory(dynamic raw) {
    if (raw == null || raw is! List) return [];
    return raw
        .whereType<Map<String, dynamic>>()
        .map((e) => ModificationEntry.fromJson(e))
        .toList();
  }

  /// Stav ZOBRAZENÝ zákazníkovi (štítek, filtry, karta, SOS na kartě/detailu).
  /// Rezervace je „Nadcházející“, dokud motorka není vydaná ([isHandedOver] —
  /// podpis předávacího protokolu / DB `active`), i když termín už běží —
  /// stejně jako Velín a seznam na webu. Vydaná před začátkem termínu (obsluha
  /// podepsala protokol večer předem) je už „Aktivní“. Kalendářní „termín
  /// běží“ = [inRentalTerm] — na něm visí kódy ke dveřím, dokumenty,
  /// zámek souhlasů, záznam jízdy a globální SOS
  /// (potřebné právě PŘED vydáním).
  ResStatus get displayStatus {
    final s = _calendarStatus;
    if (s == ResStatus.aktivni && !isHandedOver) return ResStatus.nadchazejici;
    if (s == ResStatus.nadchazejici && status == 'active') return ResStatus.aktivni;
    return s;
  }

  /// Termín rezervace právě běží (kalendářně, bez ohledu na vydání motorky).
  bool get inRentalTerm => _calendarStatus == ResStatus.aktivni;

  /// Nezaplacená rezervace čeká na platbu kryptoměnou (`pay_channel`).
  bool get isCryptoPending => status == 'pending' && paymentStatus == 'unpaid' && payChannel == 'crypto';

  /// Nezaplacená rezervace čeká na převod (QR) nebo má okno serveru —
  /// zrušenou ji appka neukáže, dokud ji nezruší server (5.0.6).
  bool get isServerHeld =>
      status == 'pending' && paymentStatus == 'unpaid' && (payChannel == 'qr' || payHoldUntil != null);

  /// Kalendářní stav — mirrors _mapStatus() from reservations-ui.js.
  ResStatus get _calendarStatus {
    if (status == 'cancelled') return ResStatus.cancelled;
    if (status == 'pending' && paymentStatus == 'unpaid') {
      // Musí sedět se serverovým oknem auto_cancel_expired_pending()
      // (app = 30 min, mig. 20260904b). Dřív tu bylo 10 min z původního
      // okna, takže appka mezi 10. a 30. minutou tvrdila „zrušeno“,
      // zatímco server rezervaci pořád držel a FAB nabízel doplacení.
      // Krypto platba (K6): termín drží server do platnosti požadavku
      // (3 h, při příchozí platbě déle) — zrušení hlásí až sám serverem.
      final age = DateTime.now().difference(createdAt);
      // Webová výpůjčka výbavy: server ji drží 4 h (auto_cancel web).
      final window = isGearOnly && bookingSource == 'web' ? gearWebPaymentWindow : paymentTimeoutDuration;
      if (age >= window && !isCryptoPending && !isServerHeld) return ResStatus.cancelled;
    }
    if (status == 'completed' || endedBySos) return ResStatus.dokoncene;
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final s = DateTime(startDate.year, startDate.month, startDate.day);
    final e = DateTime(endDate.year, endDate.month, endDate.day);
    if (today.isAfter(e)) return ResStatus.dokoncene;
    if (!today.isBefore(s) && !today.isAfter(e)) {
      return ResStatus.aktivni;
    }
    return ResStatus.nadchazejici;
  }

  /// SOS jen při aktivní rezervaci: vyzvednutá (`active`), nebo zaplacená
  /// a dnes probíhající. Vratka po úpravě zaplacenost neruší.
  bool get sosAllowed =>
      !isGearOnly &&
      !endedBySos &&
      (status == 'active' ||
          (inRentalTerm && sosPaidStates.contains(paymentStatus)));

  /// True když termín už začal (začátek je před dnešním dnem). Bezplatný posun
  /// termínu jde jen do konce dne začátku — po něm se nevyzvednutá rezervace
  /// řeší stornem dle podmínek (parita se serverem).
  bool get startDateInPast {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    return DateTime(startDate.year, startDate.month, startDate.day).isBefore(today);
  }

  int get dayCount => calendarDaysInclusive(startDate, endDate);

  String get shortId => '#${id.substring(id.length - 8).toUpperCase()}';

  String get dateRange {
    final s = '${startDate.day}. ${startDate.month}.';
    final e = '${endDate.day}. ${endDate.month}. ${endDate.year}';
    return '$s – $e';
  }
}

/// Storno refund calculation — mirrors conditions from booking-edit-price.js.
class StornoCalc {
  /// Calculate refund percentage based on hours until the date being removed.
  /// 7+ days (168h) = 100%, 2-7 days (48-168h) = 50%, <2 days = 0%.
  static int refundPercent(DateTime removedDate) {
    final hoursUntil = removedDate.difference(DateTime.now()).inHours;
    if (hoursUntil >= 168) return 100; // 7+ days
    if (hoursUntil >= 48) return 50;   // 2-7 days
    return 0;                           // <2 days
  }

  static double refundAmount(double amount, DateTime removedDate) {
    return amount * refundPercent(removedDate) / 100;
  }

  /// Strop vratky po POSUNU termínu — zrcadlí SQL `_storno_cap_after_move`.
  /// Jakmile byl start rezervace kdykoli posunut (modification_history se
  /// změněným from_start→to_start), storno už nikdy není 100 %: posun
  /// provedený ≥168 h před TEHDEJŠÍM startem → max 50 %, pozdější posun → 0 %.
  /// Při více posunech platí nejpřísnější strop.
  static int capAfterMove(Reservation res) {
    var cap = 100;
    var moved = false;
    for (final e in res.modificationHistory) {
      final from = e.fromStart.length >= 10 ? e.fromStart.substring(0, 10) : e.fromStart;
      final to = e.toStart.length >= 10 ? e.toStart.substring(0, 10) : e.toStart;
      if (from.isEmpty || to.isEmpty || from == to) continue;
      final fromDt = DateTime.tryParse(from);
      if (fromDt == null) continue;
      moved = true;
      final hours = fromDt.difference(e.at).inHours;
      final entryCap = hours >= 168 ? 50 : 0;
      if (entryCap < cap) cap = entryCap;
    }
    // Pojistka: start se od původního liší, ale historie posun nezachytila —
    // čas posunu neznáme, platí přísnější odhad z původního startu vůči teď.
    final orig = res.originalStartDate;
    if (!moved && orig != null && !_sameDay(orig, res.startDate)) {
      final hours = orig.difference(DateTime.now()).inHours;
      final fallbackCap = hours >= 168 ? 50 : 0;
      if (fallbackCap < cap) cap = fallbackCap;
    }
    return cap;
  }

  /// Storno % s uplatněným stropem po posunu — vždy přísnější sazba.
  static int effectiveRefundPercent(DateTime removedDate, Reservation res) {
    final base = refundPercent(removedDate);
    final cap = capAfterMove(res);
    return base < cap ? base : cap;
  }

  static double effectiveRefundAmount(double amount, DateTime removedDate, Reservation res) {
    return amount * effectiveRefundPercent(removedDate, res) / 100;
  }

  static bool _sameDay(DateTime a, DateTime b) =>
      a.year == b.year && a.month == b.month && a.day == b.day;
}

/// Single entry in modification_history JSONB array.
/// Extended beyond Capacitor original to also track location/method changes.
class ModificationEntry {
  final DateTime at;
  final String fromStart;
  final String fromEnd;
  final String toStart;
  final String toEnd;
  final String? fromMoto;
  final String? toMoto;
  final String? fromPickupMethod;
  final String? toPickupMethod;
  final String? fromPickupAddress;
  final String? toPickupAddress;
  final String? fromReturnMethod;
  final String? toReturnMethod;
  final String? fromReturnAddress;
  final String? toReturnAddress;
  final String? fromPickupTime;
  final String? toPickupTime;
  final String? fromReturnTime;
  final String? toReturnTime;
  final Map<String, Map<String, String?>> gearChanges;
  final bool extrasChanged;
  final String source; // 'customer', 'admin', 'system', 'web_customer', ...
  /// Celý původní JSON záznamu — appka při úpravě historii přepisuje celou,
  /// takže bez něj by zmizely klíče zapsané serverem (price_diff, refund_amount,
  /// podíly přistavení fee_split_exact …; 2026-10-01).
  final Map<String, dynamic> raw;

  const ModificationEntry({
    required this.at,
    required this.fromStart,
    required this.fromEnd,
    required this.toStart,
    required this.toEnd,
    this.fromMoto,
    this.toMoto,
    this.fromPickupMethod,
    this.toPickupMethod,
    this.fromPickupAddress,
    this.toPickupAddress,
    this.fromReturnMethod,
    this.toReturnMethod,
    this.fromReturnAddress,
    this.toReturnAddress,
    this.fromPickupTime,
    this.toPickupTime,
    this.fromReturnTime,
    this.toReturnTime,
    this.gearChanges = const {},
    this.extrasChanged = false,
    this.source = 'customer',
    this.raw = const {},
  });

  factory ModificationEntry.fromJson(Map<String, dynamic> json) {
    return ModificationEntry(
      at: DateTime.tryParse(json['at'] as String? ?? '') ?? DateTime.now(),
      fromStart: json['from_start'] as String? ?? '',
      fromEnd: json['from_end'] as String? ?? '',
      toStart: json['to_start'] as String? ?? '',
      toEnd: json['to_end'] as String? ?? '',
      fromMoto: json['from_moto'] as String?,
      toMoto: json['to_moto'] as String?,
      fromPickupMethod: json['from_pickup_method'] as String?,
      toPickupMethod: json['to_pickup_method'] as String?,
      fromPickupAddress: json['from_pickup_address'] as String?,
      toPickupAddress: json['to_pickup_address'] as String?,
      fromReturnMethod: json['from_return_method'] as String?,
      toReturnMethod: json['to_return_method'] as String?,
      fromReturnAddress: json['from_return_address'] as String?,
      toReturnAddress: json['to_return_address'] as String?,
      fromPickupTime: json['from_pickup_time'] as String?,
      toPickupTime: json['to_pickup_time'] as String?,
      fromReturnTime: json['from_return_time'] as String?,
      toReturnTime: json['to_return_time'] as String?,
      gearChanges: _parseGearChanges(json['gear_changes']),
      extrasChanged: json['extras_changed'] == true,
      source: json['source'] as String? ?? 'customer',
      raw: Map<String, dynamic>.from(json),
    );
  }

  static Map<String, Map<String, String?>> _parseGearChanges(dynamic raw) {
    if (raw is! Map) return const {};
    final out = <String, Map<String, String?>>{};
    raw.forEach((k, v) {
      if (v is Map) {
        out[k.toString()] = {
          'from': v['from']?.toString(),
          'to': v['to']?.toString(),
        };
      }
    });
    return out;
  }

  Map<String, dynamic> toJson() => {
    ...raw,
    'at': at.toIso8601String(),
    'from_start': fromStart,
    'from_end': fromEnd,
    'to_start': toStart,
    'to_end': toEnd,
    if (fromMoto != null) 'from_moto': fromMoto,
    if (toMoto != null) 'to_moto': toMoto,
    if (fromPickupMethod != null) 'from_pickup_method': fromPickupMethod,
    if (toPickupMethod != null) 'to_pickup_method': toPickupMethod,
    if (fromPickupAddress != null) 'from_pickup_address': fromPickupAddress,
    if (toPickupAddress != null) 'to_pickup_address': toPickupAddress,
    if (fromReturnMethod != null) 'from_return_method': fromReturnMethod,
    if (toReturnMethod != null) 'to_return_method': toReturnMethod,
    if (fromReturnAddress != null) 'from_return_address': fromReturnAddress,
    if (toReturnAddress != null) 'to_return_address': toReturnAddress,
    if (fromPickupTime != null) 'from_pickup_time': fromPickupTime,
    if (toPickupTime != null) 'to_pickup_time': toPickupTime,
    if (fromReturnTime != null) 'from_return_time': fromReturnTime,
    if (toReturnTime != null) 'to_return_time': toReturnTime,
    if (gearChanges.isNotEmpty) 'gear_changes': gearChanges,
    if (extrasChanged) 'extras_changed': true,
    'source': source,
  };

  // Čas se porovnává na HH:MM — DB trigger ukládá i sekundy (HH:MM:SS).
  static String? _hm(String? v) =>
      v == null ? null : (v.length >= 5 ? v.substring(0, 5) : v);

  bool get hasDateChange => fromStart != toStart || fromEnd != toEnd;
  // from/to porovnat — RPC jádro zapisuje from_moto/to_moto i beze změny
  bool get hasMotoChange =>
      fromMoto != null && toMoto != null && fromMoto != toMoto;
  bool get hasPickupTimeChange =>
      toPickupTime != null && _hm(fromPickupTime) != _hm(toPickupTime);
  bool get hasReturnTimeChange =>
      toReturnTime != null && _hm(fromReturnTime) != _hm(toReturnTime);
  // + záznamy výpůjčky výbavy (`type: gear_sizes / gear_remove / gear_admin_update…`).
  bool get hasGearChange => gearChanges.isNotEmpty || '${raw['type'] ?? ''}'.startsWith('gear');
  // Metody sémanticky (pobočka↔adresa) — DB drží synonyma pobočky
  // ('store'/'pickup'/'branch'/'rental'), přejmenování synonyma není změna.
  bool get hasPickupMethodChange =>
      fromPickupMethod != null && toPickupMethod != null &&
      (fromPickupMethod == 'delivery') != (toPickupMethod == 'delivery');
  bool get hasReturnMethodChange =>
      fromReturnMethod != null && toReturnMethod != null &&
      (fromReturnMethod == 'delivery') != (toReturnMethod == 'delivery');
  bool get hasPickupAddressChange =>
      fromPickupAddress != null && toPickupAddress != null &&
      fromPickupAddress != toPickupAddress;
  bool get hasReturnAddressChange =>
      fromReturnAddress != null && toReturnAddress != null &&
      fromReturnAddress != toReturnAddress;
}

/// Druh změny termínu (text v jazyce appky přes [ModDescription.typeText]).
enum ModKind { extended, shortened, shifted, unchanged }

/// Describes a modification: type, color, detail text.
/// Mirrors _descMod() from reservations-edit.js. Texty skládá UI přes i18n
/// klíče (dřív pevná čeština „prodlouženo o N d“ ve všech jazycích).
class ModDescription {
  final ModKind kind;
  /// Rozdíl délky pronájmu ve dnech (nové − původní).
  final int dayDelta;
  /// Posun začátku / konce v kalendářních dnech (záporné = dříve).
  final int startShift;
  final int endShift;
  final int origDays;
  final int newDays;
  final Color color;

  const ModDescription({
    required this.kind,
    required this.dayDelta,
    required this.startShift,
    required this.endShift,
    required this.origDays,
    required this.newDays,
    required this.color,
  });

  /// Krátký popis druhu změny („prodlouženo o 2 d“) — [tr] = `t(context).tr`.
  String typeText(String Function(String) tr) {
    String n(String key, int v) => tr(key).replaceAll('{n}', '$v');
    return switch (kind) {
      ModKind.extended => n('modExtendedBy', dayDelta.abs()),
      ModKind.shortened => n('modShortenedBy', dayDelta.abs()),
      ModKind.shifted => tr('modShifted'),
      ModKind.unchanged => tr('modUnchanged'),
    };
  }

  /// Podrobnosti posunu („začátek dříve o 1 d, konec později o 2 d“).
  String detailText(String Function(String) tr) {
    String n(String key, int v) => tr(key).replaceAll('{n}', '$v');
    final parts = <String>[
      if (startShift < 0) n('modStartEarlier', startShift.abs()),
      if (startShift > 0) n('modStartLater', startShift),
      if (endShift > 0) n('modEndLater', endShift),
      if (endShift < 0) n('modEndEarlier', endShift.abs()),
    ];
    return parts.isNotEmpty ? parts.join(', ') : typeText(tr);
  }

  static ModDescription describe(
    String fromStart, String fromEnd, String toStart, String toEnd,
  ) {
    DateTime _nd(String d) {
      final dt = DateTime.tryParse(d) ?? DateTime.now();
      return DateTime(dt.year, dt.month, dt.day);
    }

    final fs = _nd(fromStart);
    final fe = _nd(fromEnd);
    final ts = _nd(toStart);
    final te = _nd(toEnd);
    // Kalendářní rozdíl (ne `difference().inDays` — přes přechod letního
    // času vyjde o den méně, viz core/date_days.dart).
    final sd = calendarDaysInclusive(fs, ts) - 1;
    final ed = calendarDaysInclusive(fe, te) - 1;
    final origD = calendarDaysInclusive(fs, fe);
    final newD = calendarDaysInclusive(ts, te);
    final dd = newD - origD;

    final ModKind kind;
    final Color color;
    if (dd > 0) {
      kind = ModKind.extended;
      color = const Color(0xFF2563EB);
    } else if (dd < 0) {
      kind = ModKind.shortened;
      color = const Color(0xFFDC2626);
    } else if (sd != 0 || ed != 0) {
      kind = ModKind.shifted;
      color = const Color(0xFF92400E);
    } else {
      kind = ModKind.unchanged;
      color = const Color(0xFF4A6357);
    }

    return ModDescription(
      kind: kind,
      dayDelta: dd,
      startShift: sd,
      endShift: ed,
      origDays: origD < 1 ? 1 : origD,
      newDays: newD < 1 ? 1 : newD,
      color: color,
    );
  }
}
