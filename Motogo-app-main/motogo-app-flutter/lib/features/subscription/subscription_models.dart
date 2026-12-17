// MotoGo24 Předplatné (appka 5.0.5) — tvary odpovědí RPC z kontraktu
// `P12b_sql_api_rpc.md`. Čisté třídy bez Flutteru (testy). Rozbor je
// tolerantní: chybějící pole = výchozí hodnota, nikdy výjimka.

import 'sub_discount_models.dart';
import 'subscription_last.dart';

export 'sub_discount_models.dart';
export 'subscription_last.dart';

num? _num(Object? v) => v is num ? v : (v is String ? num.tryParse(v) : null);
int _int(Object? v, [int d = 0]) => _num(v)?.round() ?? d;
bool _bool(Object? v) => v == true;
String? _str(Object? v) => v == null ? null : '$v';
DateTime? _date(Object? v) => v == null ? null : DateTime.tryParse('$v');
Map<String, dynamic> _map(Object? v) => v is Map ? Map<String, dynamic>.from(v) : const {};

/// Datum pro RPC (`date`): yyyy-mm-dd bez času.
String subDay(DateTime d) =>
    '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// Pobočka v tarifu (pro „Který tarif je pro mě“).
class SubBranch {
  final String id, name, city, type;
  const SubBranch(this.id, this.name, this.city, this.type);
  bool get staffed => type == 'obslužná';
}

/// Tarif z `get_subscription_offer` (ceny a parametry VÝHRADNĚ ze serveru).
class SubPlan {
  final String code;
  final String name;
  final num monthlyPrice;
  final num monthlyTotal;
  final num annualPrice;
  final num annualSaving;
  final int maxRentalDays;
  final int pauseDays;
  final bool staffedBranches;
  final int maxFutureBookings;
  final num deliveryKmRate;
  final num? deliveryBaseFee;
  final bool soldOut;
  final List<SubBranch> branches;
  final Map<String, dynamic> translations;

  /// Klíče, které server u tarifu skutečně poslal (věta s chybějící
  /// hodnotou se v textech vynechá — žádné výchozí číslo).
  final Set<String> keys;

  const SubPlan({
    required this.code,
    required this.name,
    required this.monthlyPrice,
    required this.monthlyTotal,
    required this.annualPrice,
    required this.annualSaving,
    required this.maxRentalDays,
    required this.pauseDays,
    required this.staffedBranches,
    required this.maxFutureBookings,
    required this.deliveryKmRate,
    this.deliveryBaseFee,
    this.soldOut = false,
    this.branches = const [],
    this.translations = const {},
    this.keys = const {},
  });

  bool has(String key) => keys.contains(key);

  static SubPlan? fromJson(Object? raw) {
    final j = _map(raw);
    final code = _str(j['code']);
    if (code == null || code.isEmpty) return null;
    final monthly = _num(j['monthly_price']) ?? 0;
    return SubPlan(
      code: code,
      name: _str(j['name']) ?? code.toUpperCase(),
      monthlyPrice: monthly,
      monthlyTotal: _num(j['monthly_total']) ?? monthly * 12,
      annualPrice: _num(j['annual_price']) ?? 0,
      annualSaving: _num(j['annual_saving']) ?? 0,
      maxRentalDays: _int(j['max_rental_days']),
      pauseDays: _int(j['pause_days']),
      staffedBranches: _bool(j['staffed_branches']),
      maxFutureBookings: _int(j['max_future_bookings'], 3),
      deliveryKmRate: _num(j['delivery_km_rate']) ?? 40,
      deliveryBaseFee: _num(j['delivery_base_fee']),
      soldOut: _bool(j['sold_out']),
      translations: _map(j['translations']),
      keys: j.keys.toSet(),
      branches: [
        for (final b in (j['branches'] is List ? j['branches'] as List : const []))
          if (b is Map) SubBranch('${b['id']}', '${b['name'] ?? ''}', '${b['city'] ?? ''}', '${b['type'] ?? ''}'),
      ],
    );
  }

  /// Název tarifu v jazyce appky (`translations.{lang}.name`), jinak výchozí.
  String nameFor(String lang) {
    final t = translations[lang];
    final n = t is Map ? t['name'] : null;
    return n is String && n.trim().isNotEmpty ? n : name;
  }
}

/// Nabídka (`get_subscription_offer`). Vypnutý prodej NENÍ chyba.
class SubOffer {
  final bool salesOpen;
  final num annualDiscountPct;
  final int periodMonths;
  final int withdrawalDays;
  final bool czOnly;
  /// Výhoda „storno zdarma“ (P13 A1) — skrytá jen když server pošle false.
  final bool freeCancel;
  final List<SubPlan> plans;
  // Podmínky z Velína do textů (migrace 20261217a; bez nich dnešní hodnoty).
  final int lateCancelHours;
  final bool selfServiceDelivery;
  final List<int> renewalNoticeDays;
  final int renewalChargeDaysBefore;
  final int overdueGraceDays;
  final int switchGraceDays;

  /// Koupě přijímá slevový kód / dárkový poukaz (`discount_codes`, 20261218e);
  /// bez něj se pole pro kód neukáže (starší server).
  final bool discountCodes;

  /// „Fakturovat na firmu“ u předplatného (`company_invoice`, KONTRAKT_2 §7);
  /// null = server nic neposlal (rozhodnou schopnosti plateb).
  final bool? companyInvoice;

  /// Klíče, které server v nabídce skutečně poslal ([has]).
  final Set<String> keys;
  const SubOffer({
    this.salesOpen = false,
    this.annualDiscountPct = 8,
    this.periodMonths = 12,
    this.withdrawalDays = 14,
    this.czOnly = true,
    this.freeCancel = true,
    this.plans = const [],
    this.lateCancelHours = 48,
    this.selfServiceDelivery = false,
    this.renewalNoticeDays = const [30, 7],
    this.renewalChargeDaysBefore = 3,
    this.overdueGraceDays = 3,
    this.switchGraceDays = 3,
    this.discountCodes = false,
    this.companyInvoice,
    this.keys = const {},
  });

  static const empty = SubOffer();

  /// Hodnota [key] přišla ze serveru (ne výchozí z appky).
  bool has(String key) => keys.contains(key);

  /// Poslední načtená nabídka (texty mimo obrazovku nabídky, např. hlášky
  /// odmítnutí); null = zatím nic → výchozí hodnoty.
  static SubOffer? lastLoaded;

  factory SubOffer.fromJson(Object? raw) {
    final j = _map(raw);
    if (j.isEmpty) return empty;
    return SubOffer(
      salesOpen: _bool(j['sales_open']),
      annualDiscountPct: _num(j['annual_discount_pct']) ?? 8,
      periodMonths: _int(j['period_months'], 12),
      withdrawalDays: _int(j['withdrawal_days'], 14),
      czOnly: j['cz_only'] != false,
      freeCancel: j['free_cancel'] != false,
      lateCancelHours: _int(j['late_cancel_hours'], 48),
      selfServiceDelivery: _bool(j['self_service_delivery']),
      renewalNoticeDays: j['renewal_notice_days'] is List
          ? [for (final d in j['renewal_notice_days'] as List) if (_num(d) case final num n) n.round()]
          : const [30, 7],
      renewalChargeDaysBefore: _int(j['renewal_charge_days_before'], 3),
      overdueGraceDays: _int(j['overdue_grace_days'], 3),
      switchGraceDays: _int(j['switch_grace_days'], 3),
      discountCodes: j['discount_codes'] == true,
      companyInvoice: j['company_invoice'] is bool ? j['company_invoice'] as bool : null,
      keys: j.keys.toSet(),
      plans: [
        for (final p in (j['plans'] is List ? j['plans'] as List : const []))
          if (SubPlan.fromJson(p) case final SubPlan plan) plan,
      ],
    );
  }

  /// Prodej je otevřený a je co prodat.
  bool get canBuy => salesOpen && plans.any((p) => !p.soldOut);

  SubPlan? plan(String? code) {
    for (final p in plans) {
      if (p.code == code) return p;
    }
    return null;
  }
}

/// Stav předplatného přihlášeného zákazníka (`get_my_subscription`).
class MySubscription {
  final bool has;
  final bool salesOpen;
  final String? id;
  final String? number;
  final String status;
  final String? planCode;
  final String planName;
  final String billing;
  final String payChannel;
  final num monthlyPrice;
  final num pricePeriod;
  final DateTime? startsAt;
  final DateTime? endsAt;
  final DateTime? paidUntil;
  final int installmentsPaid;
  final DateTime? nextInstallmentDate;
  final DateTime? overdueSince;
  final num debtOpen;
  final bool autoRenew;
  final String? nextPlanCode;
  final String? nextBilling;
  final num? nextPriceMonthly;
  final DateTime? renewalChargeDate;
  final DateTime? renewalPaidAt;
  final DateTime? renewalFailedAt;
  final bool renewalSalesActive;
  final bool willRenew;
  final DateTime? usableFrom;
  final DateTime? earlyStartAt;
  final DateTime? withdrawalUntil;
  final bool canWithdraw;
  final bool canStartNow;
  final bool canUpgrade;
  final int ridesPeriod;
  final num listValuePeriod;
  /// `params` + `benefits` (sazba dopravy, `self_service_delivery`, `active`).
  final Map<String, dynamic> params;
  final String? lastStatus;
  final bool canChangeNextPlan;
  /// Nejbližší možný začátek další výpůjčky z předplatného.
  final DateTime? nextPossible;
  /// Budoucí / běžící výpůjčky z předplatného (`bookings[]`).
  final List<Map<String, dynamic>> bookings;
  /// Rozpracované objednávky k úhradě (převod / krypto, `open_orders[]`).
  final List<Map<String, dynamic>> openOrders;
  /// Storno / zkrácení neaktivní rezervace se 100% vratkou (P13 A1).
  final bool freeCancel;
  /// Roční platbu jde pro další období převést na měsíční kartou (P13 A4).
  final bool canSwitchMonthly;
  /// Kanál platby dalšího období (`card` po přechodu na měsíční platbu).
  final String? nextPayChannel;
  /// Poslední (už neběžící) předplatné — `last{plan_name, ended_at, …}`.
  final String? lastPlanName;
  final DateTime? lastEndedAt;
  /// Kdy pozdní platba předplatné obnovila (`revived_at`, P13 C2); null = ne.
  final DateTime? revivedAt;
  /// Měsíční předplatné na kartu bez navázané karty (`needs_card`, P13 FK1).
  final bool needsCard;
  /// Pozastaveno obsluhou (`admin_suspended`) — platbou se nerozběhne.
  final bool adminSuspended;

  /// Nezaplacenou objednávku jde zrušit (server ji nabízí
  /// `can_cancel_pending`; bez něj se tlačítko neukáže).
  final bool canCancelPending;
  /// Sleva z kódu / poukazu z koupě (`discount`); null = bez slevy / starší server.
  final SubMyDiscount? discount;
  /// Skutečná částka příští splátky (`next_installment_amount`, po slevě).
  final num? nextInstallmentAmount;
  /// Kolik se platí při dokončení nezaplacené objednávky (`first_due`).
  final num? firstDue;
  /// Poslední neběžící předplatné a co s ním jde udělat (`last{…}`).
  final SubLast? last;

  const MySubscription({
    this.has = false,
    this.salesOpen = false,
    this.id,
    this.number,
    this.status = '',
    this.planCode,
    this.planName = '',
    this.billing = 'monthly',
    this.payChannel = 'card',
    this.monthlyPrice = 0,
    this.pricePeriod = 0,
    this.startsAt,
    this.endsAt,
    this.paidUntil,
    this.installmentsPaid = 0,
    this.nextInstallmentDate,
    this.overdueSince,
    this.debtOpen = 0,
    this.autoRenew = false,
    this.nextPlanCode,
    this.nextBilling,
    this.nextPriceMonthly,
    this.renewalChargeDate,
    this.renewalPaidAt,
    this.renewalFailedAt,
    this.renewalSalesActive = false,
    this.willRenew = false,
    this.usableFrom,
    this.earlyStartAt,
    this.withdrawalUntil,
    this.canWithdraw = false,
    this.canStartNow = false,
    this.canUpgrade = false,
    this.ridesPeriod = 0,
    this.listValuePeriod = 0,
    this.params = const {},
    this.lastStatus,
    this.canChangeNextPlan = false,
    this.nextPossible,
    this.bookings = const [],
    this.openOrders = const [],
    this.freeCancel = false,
    this.canSwitchMonthly = false,
    this.nextPayChannel,
    this.lastPlanName,
    this.lastEndedAt,
    this.revivedAt,
    this.needsCard = false,
    this.adminSuspended = false,
    this.canCancelPending = false,
    this.discount,
    this.nextInstallmentAmount,
    this.firstDue,
    this.last,
  });

  static const none = MySubscription();

  factory MySubscription.fromJson(Object? raw) {
    final j = _map(raw);
    if (j.isEmpty || j['success'] == false) return none;
    if (!_bool(j['has_subscription'])) {
      final last = SubLast.fromJson(j['last']);
      return MySubscription(
        salesOpen: _bool(j['sales_open']),
        lastStatus: last?.status,
        lastPlanName: last?.planName,
        lastEndedAt: last?.endedAt,
        last: last,
        // Rozpracované objednávky skončeného předplatného (dokončit platbu).
        openOrders: last?.openOrders ?? const [],
      );
    }
    final ren = _map(j['renewal']);
    final wd = _map(j['withdrawal']);
    final use = _map(j['usage']);
    return MySubscription(
      has: true,
      salesOpen: _bool(j['sales_open']),
      id: _str(j['id']),
      number: _str(j['number']),
      status: _str(j['status']) ?? '',
      planCode: _str(j['plan_code']),
      planName: _str(j['plan_name']) ?? (_str(j['plan_code']) ?? '').toUpperCase(),
      billing: _str(j['billing']) ?? 'monthly',
      payChannel: _str(j['pay_channel']) ?? 'card',
      monthlyPrice: _num(j['monthly_price']) ?? 0,
      pricePeriod: _num(j['price_period']) ?? 0,
      startsAt: _date(j['starts_at']),
      endsAt: _date(j['ends_at']),
      paidUntil: _date(j['paid_until']),
      installmentsPaid: _int(j['installments_paid']),
      nextInstallmentDate: _date(j['next_installment_date']),
      overdueSince: _date(j['overdue_since']),
      debtOpen: _num(j['debt_open']) ?? 0,
      autoRenew: _bool(j['auto_renew']),
      nextPlanCode: _str(j['next_plan_code']),
      nextBilling: _str(j['next_billing']),
      nextPriceMonthly: _num(j['next_price_monthly']),
      renewalChargeDate: _date(ren['charge_date']),
      renewalPaidAt: _date(ren['paid_at']),
      renewalFailedAt: _date(ren['failed_at']),
      renewalSalesActive: _bool(ren['sales_active']),
      willRenew: _bool(ren['will_renew']),
      usableFrom: _date(j['usable_from']),
      earlyStartAt: _date(j['early_start_at']),
      withdrawalUntil: _date(wd['until']),
      canWithdraw: _bool(wd['can_withdraw']),
      canStartNow: _bool(j['can_start_now']),
      canUpgrade: _bool(j['can_upgrade']),
      ridesPeriod: _int(use['rides_period']),
      listValuePeriod: _num(use['list_value_period']) ?? 0,
      params: {..._map(j['params']), ..._map(j['benefits'])},
      canChangeNextPlan: _bool(j['can_change_next_plan']),
      nextPossible: _date(j['next_possible_date']),
      bookings: _maps(j['bookings']),
      openOrders: _maps(j['open_orders']),
      freeCancel: _bool(j['free_cancel']),
      canSwitchMonthly: _bool(j['can_switch_monthly']),
      nextPayChannel: _str(j['next_pay_channel']),
      revivedAt: _date(j['revived_at']),
      needsCard: j['needs_card'] == true,
      adminSuspended: j['admin_suspended'] == true,
      canCancelPending: j['can_cancel_pending'] == true,
      discount: SubMyDiscount.fromJson(j['discount']),
      nextInstallmentAmount: _num(j['next_installment_amount']),
      firstDue: _num(j['first_due']),
    );
  }

  static List<Map<String, dynamic>> _maps(Object? v) =>
      [for (final e in (v is List ? v : const [])) if (e is Map) Map<String, dynamic>.from(e)];

  bool get isActive => has && status == 'active';
  bool get isPending => has && status == 'pending';
  bool get isSuspended => has && (status == 'suspended' || status == 'defaulted');
  bool get isAnnual => billing == 'annual';
  bool get isCard => payChannel == 'card';

  /// Další období už poběží na měsíční splátky kartou (po `switch_monthly`).
  bool get switchedMonthly => nextBilling == 'monthly' && nextPayChannel == 'card' && isAnnual;

  /// Předplatné nedávno obnovila pozdní platba (hláška 30 dnů od obnovení).
  bool revivedRecently([DateTime? now]) =>
      has && revivedAt != null && (now ?? DateTime.now()).difference(revivedAt!).inDays.abs() <= 30;

  /// Je co platit hned (dluh po splatnosti / zesplatnění).
  bool get hasDebt => debtOpen > 0 || overdueSince != null;

  /// Sleva na dopravu platí jen u AKTIVNÍHO předplatného (P11b §3.7).
  bool get deliveryDiscount => isActive && deliveryKmRate < 40;
  num get deliveryKmRate => _num(params['delivery_km_rate']) ?? 40;
  num get deliveryBaseFee => _num(params['delivery_base_fee']) ?? 1000;
  int get maxRentalDays => _int(params['max_rental_days']);
  int get pauseDays => _int(params['pause_days']);
}

/// Výsledek `subscription_check_booking` pro vybraný termín.
class SubCheck {
  final bool ok;
  final String? code;
  final Map<String, dynamic> params;
  final DateTime? nextPossible;
  final num listPrice;
  final bool conditional;
  final DateTime? conditionalUntil;
  final String planName;
  final String? planCode;
  /// b7: proč by přistavení neprošlo (`self_service_no_delivery` /
  /// `outside_cz`); null = projde / server to neposílá.
  final String? deliveryRefusal;
  const SubCheck({
    required this.ok,
    this.code,
    this.params = const {},
    this.nextPossible,
    this.listPrice = 0,
    this.conditional = false,
    this.conditionalUntil,
    this.planName = '',
    this.planCode,
    this.deliveryRefusal,
  });

  factory SubCheck.fromJson(Object? raw) {
    final j = _map(raw);
    final code = _str(j['code'] ?? j['error']);
    return SubCheck(
      ok: _bool(j['ok']) || (j['success'] == true && code == null),
      code: code,
      params: _map(j['params']),
      nextPossible: _date(j['next_possible_date']),
      listPrice: _num(j['list_price']) ?? 0,
      conditional: _bool(j['conditional']),
      conditionalUntil: _date(j['conditional_until']),
      planName: _str(j['plan_name']) ?? '',
      planCode: _str(j['plan_code']),
      deliveryRefusal: _str(j['delivery_refusal']),
    );
  }
}

/// Odpověď zapisujících RPC (`{success, …}` / `{success:false, error, params}`).
class SubResult {
  final bool success;
  final String? error;
  final Map<String, dynamic> data;
  final bool network;
  const SubResult({required this.success, this.error, this.data = const {}, this.network = false});

  factory SubResult.fromJson(Object? raw) {
    final j = _map(raw);
    final err = _str(j['error']);
    return SubResult(success: j['success'] == true && err == null, error: err, data: j);
  }

  static const missing = SubResult(success: false, error: 'unavailable');
  static const offline = SubResult(success: false, error: 'network', network: true);

  Map<String, dynamic> get params => _map(data['params']);
  num numOf(String k) => _num(data[k]) ?? 0;
  bool flag(String k) => _bool(data[k]);
  String? str(String k) => _str(data[k]);
  DateTime? dateOf(String k) => _date(data[k]);
  DateTime? get nextPossible => _date(data['next_possible_date']);

  /// Dny navíc K ÚHRADĚ: `extra_payable_days`; `extra_days` je od P12c §10
  /// součet včetně dnů odpuštěných obsluhou (starší server posílá jen ten).
  int get payableExtraDays => (_num(data['extra_payable_days']) ?? numOf('extra_days')).toInt();
  List<Map<String, dynamic>> listOf(String k) =>
      [for (final e in (data[k] is List ? data[k] as List : const [])) if (e is Map) Map<String, dynamic>.from(e)];
}

/// Je zákazníkovi k [now] aspoň 18 let? (koupě předplatného, jako web)
bool subIsAdult(DateTime dob, [DateTime? now]) {
  final n = now ?? DateTime.now();
  final limit = DateTime(n.year - 18, n.month, n.day);
  return !DateTime(dob.year, dob.month, dob.day).isAfter(limit);
}

/// Cena strany dopravy se slevou předplatitele (P9 §2; zrcadlí server
/// `apply_subscriber_delivery`): `základ + (běžná − 1000) × sazba / 40`.
double subscriberDeliverySide(num regular, num rate, {num base = 1000}) {
  if (regular <= 0) return 0;
  final v = base + (regular - 1000) * rate / 40;
  return v < 0 ? 0 : v.roundToDouble();
}
