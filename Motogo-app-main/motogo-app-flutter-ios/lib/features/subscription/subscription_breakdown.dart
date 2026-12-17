// Rozpis ceny výpůjčky z předplatného ze SERVERU (migrace 20261215b7:
// `get_subscription_booking_breakdown`, `get_my_subscription.bookings[]
// .breakdown`). Appka nic nepočítá — jen přeloží řádek podle `code` +
// `reason`; `text_cs` je záloha pro řádek, který appka ještě nezná.
// Čisté třídy bez Flutteru. Server bez b7 → null a detail zůstává jako dřív.

num? _n(Object? v) => v is num ? v : num.tryParse('${v ?? ''}');

class SubBreakdownLine {
  final String code;
  final String reason;
  final num amount;
  final String textCs;
  final int? days;
  final int? limitDays;
  final num? kmRate;
  final num? baseFee;
  const SubBreakdownLine({
    required this.code,
    this.reason = '',
    this.amount = 0,
    this.textCs = '',
    this.days,
    this.limitDays,
    this.kmRate,
    this.baseFee,
  });

  static SubBreakdownLine? fromJson(Object? raw) {
    if (raw is! Map) return null;
    final code = '${raw['code'] ?? ''}';
    if (code.isEmpty) return null;
    return SubBreakdownLine(
      code: code,
      reason: '${raw['reason'] ?? ''}',
      amount: _n(raw['amount']) ?? 0,
      textCs: '${raw['text_cs'] ?? ''}',
      days: _n(raw['days'])?.toInt(),
      limitDays: _n(raw['limit_days'])?.toInt(),
      kmRate: _n(raw['km_rate']),
      baseFee: _n(raw['base_fee']),
    );
  }

  /// Klíč překladu řádku; úprava ceny bez dnů navíc má vlastní větu.
  String get key =>
      code == 'extra_days' && (days ?? 0) <= 0 ? 'subBd_extra_days_adjust' : 'subBd_${code}_$reason';
}

class SubBreakdown {
  final String planName;
  final int? limitDays;
  final List<SubBreakdownLine> lines;
  final num total;
  const SubBreakdown({required this.planName, this.limitDays, required this.lines, this.total = 0});

  /// null = server rozpis neposlal (starší server / není z předplatného).
  static SubBreakdown? fromJson(Object? raw) {
    if (raw is! Map || raw['ok'] == false || raw['lines'] is! List) return null;
    final lines = [
      for (final l in raw['lines'] as List)
        if (SubBreakdownLine.fromJson(l) case final SubBreakdownLine x) x,
    ];
    if (lines.isEmpty) return null;
    return SubBreakdown(
      planName: '${raw['plan_name'] ?? ''}',
      limitDays: _n(raw['limit_days'])?.toInt(),
      lines: lines,
      total: _n(raw['total']) ?? 0,
    );
  }

  /// Věta řádku v jazyce appky. [tr] vrací KLÍČ, když překlad chybí →
  /// záloha `text_cs` ze serveru (neznámý řádek / důvod), nakonec kód.
  String text(SubBreakdownLine l, String Function(String key, Map<String, Object?> args) tr,
      String Function(num czk) money) {
    final t = tr(l.key, {
      'plan': planName,
      'limit': l.limitDays ?? limitDays ?? '',
      'days': l.days ?? '',
      'rate': l.kmRate == null ? '' : money(l.kmRate!),
      'base': l.baseFee == null ? '' : money(l.baseFee!),
    }).trim();
    if (t != l.key && t.isNotEmpty) return t;
    return l.textCs.isNotEmpty ? l.textCs : l.code;
  }
}

/// Závazná cena dopravy sazbou tarifu (`subscription_delivery_quote`).
class SubDeliveryQuote {
  final double pickup;
  final double ret;
  const SubDeliveryQuote(this.pickup, this.ret);

  /// null = RPC chybí / odmítlo → formulář počítá jako dřív.
  static SubDeliveryQuote? fromJson(Object? raw) {
    if (raw is! Map || raw['ok'] != true) return null;
    final p = _n(raw['pickup']), r = _n(raw['return']);
    if (p == null || r == null) return null;
    return SubDeliveryQuote(p.toDouble(), r.toDouble());
  }
}
