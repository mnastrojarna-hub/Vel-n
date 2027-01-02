/// Booking draft — collects all data during booking flow.

import '../../core/date_days.dart';
import 'self_service_gear.dart';

class BookingDraft {
  String? motoId;
  String? motoName;
  String? motoImage;
  DateTime? startDate;
  DateTime? endDate;
  String? pickupTime;
  /// Předpokládaný čas návratu (HH:MM) — povinné pole, default UI 19:00.
  /// Zapisuje se do bookings.return_time (parita s webem).
  String? returnTime;
  String pickupMethod; // 'store' or 'delivery'
  String returnMethod; // 'store' or 'delivery'
  String? pickupAddress;
  String? pickupCity;
  String? pickupZip;
  double? pickupLat;
  double? pickupLng;
  String? returnAddress;
  String? returnCity;
  String? returnZip;
  double? returnLat;
  double? returnLng;

  /// Přiřazený kus vozíku (motorcycles.id, is_trailer=true) když si zákazník
  /// přidá vozík jako příslušenství. Zapisuje se do bookings.trailer_moto_id
  /// → blokuje kalendář vozíku. NULL = vozík nevybrán.
  String? trailerMotoId;
  List<SelectedExtra> extras;

  /// Doplňky zdarma k motorce (nepromoky, tankvak…): {'klíč|velikost': počet}.
  /// Zapisuje je až server po založení rezervace (`set_booking_gear_extras`).
  Map<String, int> gearExtras;
  List<AppliedDiscount> discounts;
  String? notes;
  String? helmetSize;
  String? glovesSize;
  String? jacketSize;
  String? pantsSize;
  String? bootsSize;
  String? passengerHelmetSize;
  String? passengerJacketSize;
  String? passengerPantsSize;
  /// Zákazník má vlastní výbavu — při přistavení (delivery) přeskočí výběr
  /// základní výbavy zdarma (helma, rukavice, bunda, kalhoty).
  bool ownGear;
  bool consentVop;
  bool consentGdpr;
  bool consentKids;

  BookingDraft({
    this.motoId,
    this.motoName,
    this.motoImage,
    this.startDate,
    this.endDate,
    this.pickupTime,
    this.returnTime,
    this.pickupMethod = 'store',
    this.returnMethod = 'store',
    this.pickupAddress,
    this.pickupCity,
    this.pickupZip,
    this.pickupLat,
    this.pickupLng,
    this.returnAddress,
    this.returnCity,
    this.returnZip,
    this.returnLat,
    this.returnLng,
    this.trailerMotoId,
    this.extras = const [],
    this.gearExtras = const {},
    this.discounts = const [],
    this.notes,
    this.helmetSize,
    this.glovesSize,
    this.jacketSize,
    this.pantsSize,
    this.bootsSize,
    this.passengerHelmetSize,
    this.passengerJacketSize,
    this.passengerPantsSize,
    this.ownGear = false,
    this.consentVop = false,
    this.consentGdpr = false,
    this.consentKids = false,
  });

  int get dayCount {
    if (startDate == null || endDate == null) return 0;
    return calendarDaysInclusive(startDate!, endDate!); // inkluzivně, odolné vůči změně času
  }

  /// Creates a new BookingDraft with updated fields.
  /// Must create NEW instance — Riverpod StateProvider compares references.
  BookingDraft copyWith({
    String? Function()? motoId,
    String? Function()? motoName,
    String? Function()? motoImage,
    DateTime? Function()? startDate,
    DateTime? Function()? endDate,
    String? Function()? pickupTime,
    String? Function()? returnTime,
    String? pickupMethod,
    String? returnMethod,
    String? Function()? pickupAddress,
    String? Function()? pickupCity,
    String? Function()? pickupZip,
    double? Function()? pickupLat,
    double? Function()? pickupLng,
    String? Function()? returnAddress,
    String? Function()? returnCity,
    String? Function()? returnZip,
    double? Function()? returnLat,
    double? Function()? returnLng,
    String? Function()? trailerMotoId,
    List<SelectedExtra>? extras,
    Map<String, int>? gearExtras,
    List<AppliedDiscount>? discounts,
    String? Function()? notes,
    String? Function()? helmetSize,
    String? Function()? glovesSize,
    String? Function()? jacketSize,
    String? Function()? pantsSize,
    String? Function()? bootsSize,
    String? Function()? passengerHelmetSize,
    String? Function()? passengerJacketSize,
    String? Function()? passengerPantsSize,
    bool? ownGear,
    bool? consentVop,
    bool? consentGdpr,
    bool? consentKids,
  }) {
    return BookingDraft(
      motoId: motoId != null ? motoId() : this.motoId,
      motoName: motoName != null ? motoName() : this.motoName,
      motoImage: motoImage != null ? motoImage() : this.motoImage,
      startDate: startDate != null ? startDate() : this.startDate,
      endDate: endDate != null ? endDate() : this.endDate,
      pickupTime: pickupTime != null ? pickupTime() : this.pickupTime,
      returnTime: returnTime != null ? returnTime() : this.returnTime,
      pickupMethod: pickupMethod ?? this.pickupMethod,
      returnMethod: returnMethod ?? this.returnMethod,
      pickupAddress: pickupAddress != null ? pickupAddress() : this.pickupAddress,
      pickupCity: pickupCity != null ? pickupCity() : this.pickupCity,
      pickupZip: pickupZip != null ? pickupZip() : this.pickupZip,
      pickupLat: pickupLat != null ? pickupLat() : this.pickupLat,
      pickupLng: pickupLng != null ? pickupLng() : this.pickupLng,
      returnAddress: returnAddress != null ? returnAddress() : this.returnAddress,
      returnCity: returnCity != null ? returnCity() : this.returnCity,
      returnZip: returnZip != null ? returnZip() : this.returnZip,
      returnLat: returnLat != null ? returnLat() : this.returnLat,
      returnLng: returnLng != null ? returnLng() : this.returnLng,
      trailerMotoId: trailerMotoId != null ? trailerMotoId() : this.trailerMotoId,
      extras: extras ?? this.extras,
      gearExtras: gearExtras ?? this.gearExtras,
      discounts: discounts ?? this.discounts,
      notes: notes != null ? notes() : this.notes,
      helmetSize: helmetSize != null ? helmetSize() : this.helmetSize,
      glovesSize: glovesSize != null ? glovesSize() : this.glovesSize,
      jacketSize: jacketSize != null ? jacketSize() : this.jacketSize,
      pantsSize: pantsSize != null ? pantsSize() : this.pantsSize,
      bootsSize: bootsSize != null ? bootsSize() : this.bootsSize,
      passengerHelmetSize: passengerHelmetSize != null ? passengerHelmetSize() : this.passengerHelmetSize,
      passengerJacketSize: passengerJacketSize != null ? passengerJacketSize() : this.passengerJacketSize,
      passengerPantsSize: passengerPantsSize != null ? passengerPantsSize() : this.passengerPantsSize,
      ownGear: ownGear ?? this.ownGear,
      consentVop: consentVop ?? this.consentVop,
      consentGdpr: consentGdpr ?? this.consentGdpr,
      consentKids: consentKids ?? this.consentKids,
    );
  }
}

/// Selected extra / accessory — mirrors extra checkboxes from templates.
class SelectedExtra {
  final String id;
  final String name;
  final double price;
  int quantity;
  String? size;

  SelectedExtra({
    required this.id,
    required this.name,
    required this.price,
    this.quantity = 1,
    this.size,
  });
}

/// Applied discount (promo code or voucher).
/// Mirrors _appliedBookingCodes[] from cart-booking-discount.js.
class AppliedDiscount {
  final String code;
  final String? promoId;
  final DiscountType type;
  final double value; // percentage (0-100) or fixed amount in Kč
  double calculatedAmount; // actual Kč discount after calculation

  /// true = dárkový poukaz (peníze), false = promo kód. Informativní —
  /// věrnostní sleva (ranky) se kombinuje s OBOJÍM, slevy se sčítají.
  final bool isVoucher;

  AppliedDiscount({
    required this.code,
    this.promoId,
    required this.type,
    required this.value,
    this.calculatedAmount = 0,
    this.isVoucher = false,
  });
}

enum DiscountType { percent, fixed }

/// Price breakdown — result of price calculation.
class PriceBreakdown {
  final double basePrice;
  final double extrasTotal;
  final double pickupDeliveryFee;
  final double returnDeliveryFee;
  final double discountTotal;
  final double total;
  final int days;

  /// Věrnostní sleva (ranky) — JEN pro rezervace v aplikaci. Počítá se
  /// z pronájmu + příslušenství (bez přistavení a pojištění) a KOMBINUJE
  /// se s promo kódy i dárkovými vouchery (slevy se sčítají).
  final double loyaltyDiscount;
  final int loyaltyPercent;
  final int loyaltyLevel;
  final String? loyaltyRankName;

  /// Sleva 50 % na 1. den při pozdním vyzvednutí (>=12:00) a rezervaci >=2 dny.
  /// Platí pro web i app. Oddělená od promo/voucher i věrnostní slevy.
  final double latePickupDiscount;

  const PriceBreakdown({
    required this.basePrice,
    required this.extrasTotal,
    required this.pickupDeliveryFee,
    required this.returnDeliveryFee,
    required this.discountTotal,
    required this.total,
    required this.days,
    this.loyaltyDiscount = 0,
    this.loyaltyPercent = 0,
    this.loyaltyLevel = 0,
    this.loyaltyRankName,
    this.latePickupDiscount = 0,
  });

  double get deliveryFee => pickupDeliveryFee + returnDeliveryFee;

  double get subtotalBeforeDiscount =>
      basePrice + extrasTotal + deliveryFee;
}

/// Extras catalog item — from extras_catalog Supabase table.
class ExtraCatalogItem {
  final String id;
  final String name;
  final double price;
  final String? description;
  final String? icon;
  final bool needsSize;
  final List<String> sizes;

  const ExtraCatalogItem({
    required this.id,
    required this.name,
    required this.price,
    this.description,
    this.icon,
    this.needsSize = false,
    this.sizes = const [],
  });

  factory ExtraCatalogItem.fromJson(Map<String, dynamic> json) {
    return ExtraCatalogItem(
      id: json['id'] as String,
      name: json['name'] as String? ?? '',
      price: (json['price'] as num?)?.toDouble() ?? 0,
      description: json['description'] as String?,
      icon: json['icon'] as String?,
      needsSize: json['needs_size'] as bool? ?? false,
      sizes: (json['sizes'] as List?)?.map((e) => e.toString()).toList() ?? [],
    );
  }
}

/// Generic gear sizes — kept as a backward-compatible default for callers that
/// don't pass a gear-type-specific list. Prefer [gearSizesFor].
const gearSizes = ['XS', 'S', 'M', 'L', 'XL', '2XL'];

/// Available boot sizes (numeric EU sizing) — generic default.
const bootSizes = ['39', '40', '41', '42', '43', '44', '45', '46', '47', '48'];

// ── Velikosti výbavy pro DOSPĚLÉ — dle motogo-web-php; bundy a kalhoty
//    rozšířené až do 6XL dle požadavku. ──
const helmetSizesAdult = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'];
const jacketSizesAdult = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', '6XL'];
const glovesSizesAdult = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL'];
const pantsSizesAdult = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', '6XL'];
const bootSizesAdult = ['39', '40', '41', '42', '43', '44', '45', '46', '47', '48'];

// ── Velikosti výbavy pro DĚTSKÉ motorky — dle motogo-web-php childSizes. ──
const helmetSizesKids = ['YM', 'XS', 'S'];
const jacketSizesKids = ['YM 4–6 let', 'Vesta 4–9 let'];
const glovesSizesKids = ['4–7 let', '8–12 let'];
const pantsSizesKids = ['4–7 let', '7–9 let'];
const bootSizesKids = ['33', '35'];

/// Returns the size list for a gear [type] — one of
/// `helmet` / `gloves` / `jacket` / `pants` / `boots` — switching to
/// children's sizing when [kids] is true (dětská motorka, license_required='N').
/// [selfService] = motorka na samoobslužné pobočce → dospělá řada zúžená
/// pravidlem [selfServiceGearSizes] (helma S–3XL, bunda/kalhoty/rukavice
/// max 4XL); dětské řady a boty beze změny.
List<String> gearSizesFor(String type, {required bool kids, bool selfService = false}) {
  final base = _gearSizesBase(type, kids: kids);
  return selfService && !kids ? selfServiceGearSizes(type, base) : base;
}

List<String> _gearSizesBase(String type, {required bool kids}) {
  switch (type) {
    case 'gloves':
      return kids ? glovesSizesKids : glovesSizesAdult;
    case 'jacket':
      return kids ? jacketSizesKids : jacketSizesAdult;
    case 'pants':
      return kids ? pantsSizesKids : pantsSizesAdult;
    case 'boots':
      return kids ? bootSizesKids : bootSizesAdult;
    case 'helmet':
    default:
      return kids ? helmetSizesKids : helmetSizesAdult;
  }
}

/// Default extras matching the hardcoded ones in templates-booking-form2.js.
/// `extra-spolujezdec` and `extra-boty-spolu` are passenger items — they are
/// hidden for children's bikes (which never carry a passenger).
const defaultExtras = [
  // Ceny dle webu (accessory_types: passenger_gear=690, boots_rider/passenger=290).
  ExtraCatalogItem(
    id: 'extra-spolujezdec',
    name: 'Výbava spolujezdce',
    price: 690,
    description: 'Helma, rukavice, vesta',
    icon: '👥',
  ),
  ExtraCatalogItem(
    id: 'extra-boty-ridic',
    name: 'Boty řidiče',
    price: 290,
    description: 'Moto boty – uveďte velikost',
    icon: '👢',
    needsSize: true,
    sizes: bootSizesAdult,
  ),
  ExtraCatalogItem(
    id: 'extra-boty-spolu',
    name: 'Boty spolujezdce',
    price: 290,
    description: 'Moto boty – uveďte velikost',
    icon: '👟',
    needsSize: true,
    sizes: bootSizesAdult,
  ),
];

/// i18n klíče názvů / popisů známých doplňků (dle `id`). Do DB
/// (`booking_extras.name`, Velín) jde dál český název z katalogu — appka ho
/// jen ZOBRAZUJE v jazyce zákazníka.
const extraNameKeys = <String, String>{
  'extra-spolujezdec': 'passengerGearLabel',
  'extra-boty-ridic': 'driverBootsLabel',
  'extra-boty-spolu': 'bootsPassengerLabel',
  'extra-vozik': 'gearTrailer',
};
const extraDescKeys = <String, String>{
  'extra-spolujezdec': 'passengerGearSub',
  'extra-boty-ridic': 'extraBootsDesc',
  'extra-boty-spolu': 'extraBootsDesc',
};

/// Přeložený název doplňku ([tr] = `t(context).tr`); neznámé id → [name] z DB.
String extraLabel(String Function(String) tr, String id, String name) {
  final k = extraNameKeys[id];
  return k == null ? name : tr(k);
}

/// Český klíč výbavy spolujezdce v uloženém textu velikostí („Helma: L,
/// Rukavice: M“ — čte ho payment_screen, NEMĚNIT) a v
/// `profiles.gear_sizes.passenger` → klíč překladu / pole `gear_sizes`.
const passengerGearKeys = <String, String>{
  'Helma': 'helmet',
  'Rukavice': 'gloves',
  'Bunda': 'jacket',
  'Kalhoty': 'pants',
};

/// Uložený text velikostí doplňku v jazyce zákazníka (jen zobrazení):
/// „Helma: L, Rukavice: M“ → „Helmet: L, Gloves: M“; boty („43“) beze změny.
String extraSizeLabel(String Function(String) tr, String size) {
  var out = size;
  passengerGearKeys.forEach((cz, k) => out = out.replaceAll('$cz:', '${tr(k)}:'));
  return out;
}

/// Přeložený popis doplňku; neznámé id → [desc] z DB.
String? extraDescription(String Function(String) tr, String id, String? desc) {
  final k = extraDescKeys[id];
  return k == null ? desc : tr(k);
}

/// Od tohoto věrnostního ranku (loyalty level) má zákazník veškerou placenou
/// výbavu — výbavu i obuv řidiče a spolujezdce — ZDARMA. Platí VÝHRADNĚ
/// v aplikaci (`bookings.booking_source = 'app'`); web žádnou věrnostní
/// výhodu nedává. Základní výbava řidiče je zdarma vždy a všem.
const loyaltyFreeGearLevel = 3;

/// ID placených gear extras, které jsou od [loyaltyFreeGearLevel] zdarma.
const freeGearExtraIds = {
  'extra-spolujezdec',
  'extra-boty-ridic',
  'extra-boty-spolu',
};

/// true = zákazník s tímto rankem má placenou výbavu zdarma.
bool isGearFreeAt(int loyaltyLevel) => loyaltyLevel >= loyaltyFreeGearLevel;

/// Efektivní cena doplňku dle ranku — gear v [freeGearExtraIds] je od
/// [loyaltyFreeGearLevel] za 0 Kč, ostatní doplňky (vozík…) beze změny.
double effectiveExtraPrice(String id, double price, int loyaltyLevel) =>
    (isGearFreeAt(loyaltyLevel) && freeGearExtraIds.contains(id)) ? 0.0 : price;

/// Přepočítá ceny UŽ vybraných doplňků dle aktuálního ranku.
/// [SelectedExtra.price] je `final`, takže vrací NOVÉ instance — `id`, `name`,
/// `quantity` i `size` MUSÍ zůstat zachované (ze `size` se při platbě parsují
/// velikosti výbavy spolujezdce do `bookings.passenger_*_size`).
List<SelectedExtra> repriceGearExtras(
    List<SelectedExtra> extras, int loyaltyLevel) {
  if (!isGearFreeAt(loyaltyLevel)) return extras;
  return extras
      .map((e) => freeGearExtraIds.contains(e.id) && e.price != 0
          ? SelectedExtra(
              id: e.id,
              name: e.name,
              price: 0,
              quantity: e.quantity,
              size: e.size,
            )
          : e)
      .toList();
}
