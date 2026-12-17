/// Předplatné na řádku rezervace (`bookings.subscription_*`, `delivery_*`).
/// Sloupce zapisuje VÝHRADNĚ server (`trg_zzy_subscription_guard`); appka je
/// jen čte. Bez SQL předplatného sloupce chybí → [ResSubInfo.fromJson] = null.
class ResSubInfo {
  /// `subscription_id` — výpůjčka hrazená předplatným (null = jen sleva dopravy).
  final String? subscriptionId;
  /// Ceníková cena výpůjčky (kolik by zákazník platil bez předplatného).
  final double? listPrice;
  /// Konflikt po ukončení předplatného (`subscription_conflict`).
  final String? conflict;
  /// Dny nad limit plánu — VŠECHNY (zaplacené + odpuštěné obsluhou).
  final int extraDays;
  /// Kolik z nich obsluha odpustila (`subscription_extra_waived`).
  final int extraWaived;
  final double extraPaid;
  /// Sazba dopravy předplatitele (Kč/km) a základ — zamčené na rezervaci.
  final double? deliveryKmRate;
  final double? deliveryBaseFee;

  const ResSubInfo({
    this.subscriptionId,
    this.listPrice,
    this.conflict,
    this.extraDays = 0,
    this.extraWaived = 0,
    this.extraPaid = 0,
    this.deliveryKmRate,
    this.deliveryBaseFee,
  });

  static double? _d(dynamic v) => v is num ? v.toDouble() : double.tryParse('${v ?? ''}');

  static ResSubInfo? fromJson(Map<String, dynamic> j) {
    final id = j['subscription_id'] as String?;
    final rate = _d(j['delivery_km_rate']);
    if (id == null && rate == null) return null;
    return ResSubInfo(
      subscriptionId: id,
      listPrice: _d(j['subscription_list_price']),
      conflict: j['subscription_conflict'] as String?,
      extraDays: (j['subscription_extra_days'] as num?)?.toInt() ?? 0,
      extraWaived: (j['subscription_extra_waived'] as num?)?.toInt() ?? 0,
      extraPaid: _d(j['subscription_extra_paid']) ?? 0,
      deliveryKmRate: rate,
      deliveryBaseFee: _d(j['delivery_base_fee']),
    );
  }

  /// Skutečně DOPLACENÉ dny navíc (bez odpuštěných) — řádek v detailu rezervace.
  int get extraPaidDays => extraDays > extraWaived ? extraDays - extraWaived : 0;

  /// Hodnota řádku „Hrazeno předplatným“: proč je nájem za 0 Kč (+ běžná
  /// cena, když ji server uložil). [tr] = překlad s parametry.
  String coveredValue(String Function(String, Map<String, Object?>) tr, String Function(num) money) =>
      (listPrice ?? 0) > 0 ? tr('subResFreeValue', {'price': money(listPrice!)}) : tr('subResTag', const {});

  /// Sazba přistavení zamčená na rezervaci („12 Kč/km“); null = běžná sazba.
  String? deliveryRateValue(String Function(num) money) => deliveryDiscount ? '${money(deliveryKmRate!)}/km' : null;

  /// Výpůjčka čerpaná z předplatného.
  bool get covered => subscriptionId != null;

  /// Sleva předplatitele na dopravu zamčená na rezervaci (sazba < 40 Kč/km).
  bool get deliveryDiscount => deliveryKmRate != null && deliveryKmRate! < 40;
}
