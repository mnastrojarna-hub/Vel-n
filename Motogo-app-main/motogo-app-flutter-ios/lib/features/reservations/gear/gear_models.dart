import '../../../core/i18n/i18n_provider.dart' show AppTranslations, lastKnownAppLang;
import '../../gear_rental/gear_contract.dart' show GearPrice;
import '../../gear_rental/gear_extras.dart';
import '../../gear_rental/gear_tier.dart';
import '../reservation_models.dart';

/// Výpůjčka JEN výbavy (`bookings.booking_kind='gear'`): naceněné řádky
/// `gear_lines` a mapování tvaru RPC `get_my_gear_bookings` /
/// `get_web_gear_booking` (`_gear_booking_json`) na [Reservation].

/// Pořadí druhů výbavy (helma → boty), jako web `_gearItems`.
const kGearTypes = ['helmet', 'jacket', 'pants', 'gloves', 'boots'];

/// Jeden naceněný řádek výpůjčky (komplet, kus nebo doplněk) — `bookings.gear_lines[]`.
class GearLine {
  final String key;
  final String kind; // 'set' | 'item' | 'extra'
  final String label; // český název z ceníku (překlad dělá UI)
  final List<String> includes;
  final Map<String, String> sizes;
  /// Dřívější ceník: cena za každý den. U stupňovaného ([tiered]) jen průměr —
  /// nikdy ho neukazovat ani nenásobit.
  final double perDay;
  final double? total;
  /// Stupňovaný ceník (jen nové řádky): první den / 2.–7. den / od 8. dne.
  final double? priceFirst;
  final double? priceNext;
  final double? priceLong;
  /// Doplněk: počet kusů a velikost ('' = bez velikosti).
  final int qty;
  final String size;
  /// Komplet: kusy, které v rezervaci nejsou (v ceně kompletu by byly zdarma).
  final List<String> missing;
  /// Kusy nepřevzaté při předání (`not_taken`, zapisuje kiosk/Velín).
  final List<String> notTaken;

  const GearLine({
    required this.key,
    required this.kind,
    required this.label,
    this.includes = const [],
    this.sizes = const {},
    this.perDay = 0,
    this.total,
    this.priceFirst,
    this.priceNext,
    this.priceLong,
    this.qty = 1,
    this.size = '',
    this.missing = const [],
    this.notTaken = const [],
  });

  bool get isSet => kind == 'set';
  bool get isExtra => kind == 'extra';
  bool get tiered => priceFirst != null;

  /// Cena řádku za [days] dní: nový řádek stupňovaně, dřívější stejná cena
  /// za každý den (web `MGGearTier.line`).
  double totalFor(int days) =>
      (isExtra ? qty : 1) * (tiered ? gearTierTotal(priceFirst!, priceNext, priceLong, days) : perDay * days);

  /// Cena řádku za termín rezervace (spočítal server), jinak dopočet.
  double totalOr(int days) => total ?? totalFor(days);

  /// Kusy řádku (komplet = jeho kusy, kus = on sám).
  List<String> get keys => includes.isNotEmpty ? includes : [key];

  factory GearLine.fromJson(Map<String, dynamic> j) {
    final key = '${j['key'] ?? ''}';
    final size = '${j['size'] ?? ''}'.trim();
    List<String> keys(Object? v) => v is List ? v.map((e) => '$e').toList() : const [];
    final inc = j['includes'] is List ? (j['includes'] as List).map((e) => '$e').toList() : <String>[];
    final sz = <String, String>{};
    if (j['sizes'] is Map) {
      (j['sizes'] as Map).forEach((k, v) {
        final s = '${v ?? ''}'.trim();
        if (s.isNotEmpty) sz['$k'] = s;
      });
    }
    return GearLine(
      key: key,
      kind: '${j['kind'] ?? (inc.length > 1 ? 'set' : 'item')}',
      label: '${j['label'] ?? key}',
      includes: inc,
      sizes: sz,
      perDay: (j['price_per_day'] as num?)?.toDouble() ?? 0,
      total: (j['total'] as num?)?.toDouble(),
      priceFirst: gearNumOrNull(j['price_first']),
      priceNext: gearNumOrNull(j['price_next']),
      priceLong: gearNumOrNull(j['price_long']),
      qty: (gearNumOrNull(j['qty']) ?? 1).toInt(),
      size: size == 'UNI' ? '' : size,
      missing: keys(j['missing']),
      notTaken: keys(j['not_taken']),
    );
  }
}

/// Tolerantní parse `gear_lines` / RPC `lines` (chybný řádek se přeskočí).
List<GearLine> parseGearLines(dynamic raw) {
  if (raw is! List) return const [];
  return raw.whereType<Map>().map((e) => GearLine.fromJson(Map<String, dynamic>.from(e))).toList();
}

/// Cena všech řádků za [days] dní (odhad při změně termínu; závazně server).
double gearLinesTotal(List<GearLine> lines, int days) => lines.fold(0, (v, l) => v + l.totalFor(days));

/// Kusy výpůjčky BEZ doplňků `{key: size}` v pořadí helma → boty (velikost '' = neznámá).
Map<String, String> gearItemSizes(Reservation r) {
  final out = <String, String>{};
  for (final l in r.gearLines.where((l) => !l.isExtra)) {
    for (final k in l.keys) {
      out.putIfAbsent(k, () => l.sizes[k] ?? _sizeColumn(r, k) ?? '');
    }
  }
  if (out.isEmpty && r.gearLines.isEmpty) {
    for (final k in kGearTypes) {
      final s = _sizeColumn(r, k);
      if ((s ?? '').isNotEmpty) out[k] = s!;
    }
  }
  final keys = out.keys.toList()
    ..sort((a, b) => _order(a).compareTo(_order(b)));
  return {for (final k in keys) k: out[k]!};
}

/// Vše, co jde odebrat: kusy i doplňky `{key: velikost / počet}`.
Map<String, String> gearRemovableItems(Reservation r) {
  final out = gearItemSizes(r);
  for (final l in r.gearLines.where((l) => l.isExtra)) {
    final n = gearExtraNote(l.size, l.qty);
    out.update(l.key, (v) => [v, n].where((s) => s.isNotEmpty).join(', '), ifAbsent: () => n);
  }
  return out;
}

/// Názvy z ceníku výbavy + doplňků (klíč → popisek); null = nic nenačteno.
Map<String, String>? gearLabels(List<GearPrice>? prices, Map<String, String>? extras) =>
    prices == null && (extras ?? const {}).isEmpty
        ? null
        : {...?extras, for (final p in prices ?? const <GearPrice>[]) p.key: p.label};

/// Název kusu / doplňku v jazyce appky.
String gearItemLabel(String key, AppTranslations tr, [Map<String, String>? labels, String? fallback]) =>
    gearExtraLabel(key, tr, labels, fallback);

int _order(String k) {
  final i = kGearTypes.indexOf(k);
  return i < 0 ? 99 : i;
}

String? _sizeColumn(Reservation r, String key) => switch (key) {
      'helmet' => r.helmetSize,
      'jacket' => r.jacketSize,
      'pants' => r.pantsSize,
      'gloves' => r.glovesSize,
      'boots' => r.bootsSize,
      _ => null,
    };

/// Název řádku v jazyce appky: překlad z ceníku ([priceLabels], klíč →
/// popisek), u kusu i18n klíč druhu (`helmet`…), jinak český název z DB.
String gearLineLabel(GearLine l, AppTranslations tr, [Map<String, String>? priceLabels]) {
  final p = priceLabels?[l.key];
  if (p != null && p.trim().isNotEmpty) return p;
  if (l.isExtra) return gearExtraLabel(l.key, tr, null, l.label);
  if (!l.isSet && kGearTypes.contains(l.key)) {
    final v = tr.tr(l.key);
    if (v != l.key) return v;
  }
  return l.label;
}

/// Velikosti řádku v pořadí kusů („M, L, L, M“; bez velikosti nic).
String gearLineSizes(GearLine l) =>
    l.isExtra ? gearExtraNote(l.size, l.qty) : [for (final k in l.keys) if ((l.sizes[k] ?? '').isNotEmpty) l.sizes[k]!].join(', ');

/// Velikosti řádku pojmenovaně jako potvrzení výpůjčky (web done):
/// komplet „helma M, bunda L, …“ (němčina s velkým písmenem), kus jen „43“.
String gearLineNamedSizes(GearLine l, AppTranslations tr, [Map<String, String>? priceLabels]) {
  String name(String k) {
    final p = priceLabels?[k];
    final s = (p != null && p.trim().isNotEmpty) ? p : tr.tr(k);
    return tr.lang == 'de' ? s : s.toLowerCase();
  }

  if (l.isExtra) return gearLineSizes(l);
  return [
    for (final k in l.keys)
      if ((l.sizes[k] ?? '').isNotEmpty) l.isSet ? '${name(k)} ${l.sizes[k]}' : l.sizes[k]!,
  ].join(', ');
}

/// Souhrn kusů na kartu: „Komplet bez bot (M, L, L, M) · Boty 43“.
String gearSummary(Reservation r, AppTranslations tr, [Map<String, String>? priceLabels]) {
  if (r.gearLines.isEmpty) {
    return [
      for (final e in gearItemSizes(r).entries) [tr.tr(e.key), e.value].where((s) => s.isNotEmpty).join(' '),
    ].join(' · ');
  }
  return [
    for (final l in r.gearLines)
      () {
        final name = gearLineLabel(l, tr, priceLabels);
        final sz = gearLineSizes(l);
        if (sz.isEmpty) return name;
        return l.isSet ? '$name ($sz)' : '$name $sz';
      }(),
  ].join(' · ');
}

/// Název pobočky bez „MotoGo24 “ (jako web).
String gearBranchName(String? name) =>
    (name ?? '').replaceFirst(RegExp(r'^MotoGo24\s*'), '').trim();

/// Tvar `_gear_booking_json` (RPC) → [Reservation] s `bookingKind='gear'`.
Reservation gearReservationFromRpc(Map<String, dynamic> j) {
  final br = j['branch'] is Map ? Map<String, dynamic>.from(j['branch'] as Map) : const <String, dynamic>{};
  final lines = parseGearLines(j['lines'] ?? j['gear_lines']);
  final sizes = <String, String>{};
  for (final l in lines) {
    sizes.addAll(l.sizes);
  }
  if (j['sizes'] is Map) {
    (j['sizes'] as Map).forEach((k, v) => sizes.putIfAbsent('$k', () => '${v ?? ''}'));
  }
  String? sz(String k) => (sizes[k] ?? '').isEmpty ? null : sizes[k];
  DateTime? ts(Object? v) => v == null ? null : DateTime.tryParse('$v');
  final voucher = (j['voucher_amount'] as num?)?.toDouble();
  final disc = (j['discount_amount'] as num?)?.toDouble();
  return Reservation(
    id: '${j['id']}',
    motoName: AppTranslations.of(lastKnownAppLang).tr('gearBookingTitle'),
    branchId: br['id'] as String? ?? j['branch_id'] as String?,
    branchName: br['name'] as String?,
    branchAddress: br['address'] as String?,
    branchCity: br['city'] as String?,
    branchLat: (br['gps_lat'] as num?)?.toDouble(),
    branchLng: (br['gps_lng'] as num?)?.toDouble(),
    branchType: br['type'] as String?,
    status: j['status'] as String? ?? 'pending',
    paymentStatus: j['payment_status'] as String? ?? 'unpaid',
    startDate: DateTime.tryParse('${j['start_date'] ?? ''}') ?? DateTime.now(),
    endDate: DateTime.tryParse('${j['end_date'] ?? ''}') ?? DateTime.now(),
    pickupTime: j['pickup_time'] as String?,
    returnTime: j['return_time'] as String?,
    totalPrice: (j['total'] as num?)?.toDouble() ?? (j['total_price'] as num?)?.toDouble() ?? 0,
    discountAmount: (disc != null && disc > 0) ? disc : voucher,
    bookingSource: j['booking_source'] as String?,
    createdAt: ts(j['created_at']) ?? DateTime.now(),
    pickedUpAt: ts(j['picked_up_at']),
    originalStartDate: ts(j['original_start_date']),
    originalEndDate: ts(j['original_end_date']),
    modificationHistory: (j['modification_history'] is List)
        ? (j['modification_history'] as List)
            .whereType<Map>()
            .map((e) => ModificationEntry.fromJson(Map<String, dynamic>.from(e)))
            .toList()
        : const [],
    helmetSize: sz('helmet'),
    jacketSize: sz('jacket'),
    pantsSize: sz('pants'),
    glovesSize: sz('gloves'),
    bootsSize: sz('boots'),
    gearLines: lines,
    gearPerDay: (j['per_day'] as num?)?.toDouble() ?? (j['gear_per_day'] as num?)?.toDouble(),
    bookingKind: 'gear',
  );
}
