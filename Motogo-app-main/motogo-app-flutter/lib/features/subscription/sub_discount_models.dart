// Slevový kód / dárkový poukaz při koupi předplatného (spec
// `APP_SPEC_KODY_A_ZRUSENI.md`, SQL 20261218a–e): všechno počítá server
// (`subscription_quote`, `get_my_subscription.discount`); appka nic
// nesčítá ani neodhaduje. Čisté třídy bez Flutteru (testy).

num? _n(Object? v) => v is num ? v : num.tryParse('${v ?? ''}');
String? _s(Object? v) => v == null || '$v'.isEmpty ? null : '$v';
Map<String, dynamic> _m(Object? v) => v is Map ? Map<String, dynamic>.from(v) : const {};
List<Map<String, dynamic>> _l(Object? v) => [for (final e in (v is List ? v : const [])) if (e is Map) Map<String, dynamic>.from(e)];

/// Důvody odmítnutí kódu, které mají vlastní větu (`subDcE_<důvod>`, §6).
const kSubCodeErrors = {
  'code_invalid', 'code_expired', 'code_not_yet_valid', 'code_exhausted', 'voucher_used', 'slevomat_not_allowed',
  'not_applicable', 'min_order', 'multiple_percent', 'rate_limited', 'discount_unsupported', 'not_free',
};

/// Klíč překladu důvodu odmítnutí kódu (neznámý důvod = obecná věta).
String subCodeErrorKey(String? error) => kSubCodeErrors.contains(error) ? 'subDcE_$error' : 'subDcE_generic';

/// Jeden uplatněný kód (`codes[]` v nabídce i v „Moje předplatné“).
class SubCode {
  final String code;
  final bool voucher;
  final bool percent;
  final num value;
  final num amount;
  const SubCode({required this.code, this.voucher = false, this.percent = false, this.value = 0, this.amount = 0});

  factory SubCode.fromJson(Map<String, dynamic> j) => SubCode(
        code: _s(j['code']) ?? '',
        voucher: j['kind'] == 'voucher',
        percent: j['discount_type'] == 'percent',
        value: _n(j['value']) ?? 0,
        amount: _n(j['amount']) ?? 0,
      );
}

/// Splátka prvního období (`schedule[]`): `amount` = kolik se zaplatí.
class SubInstallment {
  final int seq;
  final num amount;
  const SubInstallment(this.seq, this.amount);
}

/// Stejné po sobě jdoucí částky sloučené: (od, do, částka) — „3.–12. splátka“.
List<(int, int, num)> subScheduleGroups(List<SubInstallment> s) {
  final out = <(int, int, num)>[];
  for (final i in s) {
    if (out.isNotEmpty && out.last.$3 == i.amount && out.last.$2 == i.seq - 1) {
      out[out.length - 1] = (out.last.$1, i.seq, i.amount);
    } else {
      out.add((i.seq, i.seq, i.amount));
    }
  }
  return out;
}

List<SubInstallment> _sched(Object? v) => [
      for (final e in _l(v))
        if (_n(e['seq']) != null) SubInstallment(_n(e['seq'])!.toInt(), _n(e['amount']) ?? 0),
    ];

/// Odpověď `subscription_quote` (§2). Neúspěch nese `error`, `bad_code`
/// a `invalid[]` — kódy, které appka odebere.
class SubQuote {
  final bool success;
  final String? error;
  final String? badCode;
  final Map<String, dynamic> params;
  final Set<String> invalid;
  final String planCode;
  final String billing;
  final String payChannel;
  final num listPrice;
  final int payments;
  final num discount;
  final num total;
  final num firstAmount;
  final List<SubCode> codes;
  final List<SubInstallment> schedule;
  final bool network;

  const SubQuote({
    this.success = false,
    this.error,
    this.badCode,
    this.params = const {},
    this.invalid = const {},
    this.planCode = '',
    this.billing = '',
    this.payChannel = '',
    this.listPrice = 0,
    this.payments = 1,
    this.discount = 0,
    this.total = 0,
    this.firstAmount = 0,
    this.codes = const [],
    this.schedule = const [],
    this.network = false,
  });

  static const offline = SubQuote(error: 'network', network: true);
  static const missing = SubQuote(error: 'discount_unsupported');

  factory SubQuote.fromJson(Object? raw) {
    final j = _m(raw);
    final err = _s(j['error']);
    final inv = _l(j['invalid']);
    return SubQuote(
      success: j['success'] == true && err == null,
      error: err ?? (j['success'] == true ? null : 'discount_unsupported'),
      badCode: _s(j['bad_code']),
      params: {..._m(j['params']), if (inv.isNotEmpty && inv.first['min'] != null) 'min': inv.first['min']},
      invalid: {for (final e in inv) if (_s(e['code']) != null) _s(e['code'])!},
      planCode: _s(j['plan_code']) ?? '',
      billing: _s(j['billing']) ?? '',
      payChannel: _s(j['pay_channel']) ?? '',
      listPrice: _n(j['list_price']) ?? 0,
      payments: (_n(j['payments']) ?? 1).toInt(),
      discount: _n(j['discount']) ?? 0,
      total: _n(j['total']) ?? 0,
      firstAmount: _n(j['first_amount']) ?? 0,
      codes: [for (final c in _l(j['codes'])) SubCode.fromJson(c)],
      schedule: _sched(j['schedule']),
    );
  }

  /// Kódy, které server odmítl (appka je odebere a zeptá se znovu).
  Set<String> get rejected => {...invalid, if (badCode != null) badCode!};

  /// Nabídka patří k tomuto výběru (tarif, platba, kanál).
  bool fits(String plan, String billing, String channel) =>
      success && planCode == plan && this.billing == billing && payChannel == channel;
}

/// Sleva z koupě v „Moje předplatné“ (`get_my_subscription.discount`, §4).
class SubMyDiscount {
  final List<SubCode> codes;
  final num total;
  final bool active;
  final num remaining;
  final bool endedByUpgrade;
  const SubMyDiscount({this.codes = const [], this.total = 0, this.active = false, this.remaining = 0, this.endedByUpgrade = false});

  static SubMyDiscount? fromJson(Object? raw) {
    if (raw is! Map) return null;
    final j = _m(raw);
    return SubMyDiscount(
      codes: [for (final c in _l(j['codes'])) SubCode.fromJson(c)],
      total: _n(j['total']) ?? 0,
      active: j['active'] == true,
      remaining: _n(j['remaining']) ?? 0,
      endedByUpgrade: j['ended_by_upgrade'] == true,
    );
  }

  String get label => codes.map((c) => c.code).where((c) => c.isNotEmpty).join(', ');
}
