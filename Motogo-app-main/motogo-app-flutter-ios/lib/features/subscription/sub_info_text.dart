// „Co předplatné umí / Na co si dát pozor“ (zadání majitele 2026-12-17:
// stránka nesmí být „osekaná“). Věty skládá appka z nabídky serveru
// (`get_subscription_offer`) — žádné číslo natvrdo; hodnota, kterou server
// neposlal ([SubOffer.has] / [SubPlan.has]), větu vynechá. Pravidla bez
// čísel odpovídají serveru (SQL 20261215a*, viz komentáře u řádků).
// Čisté funkce bez Flutteru (testy).

import 'sub_terms_text.dart';
import 'subscription_models.dart';

typedef SubTrArgs = String Function(String key, Map<String, Object?> args);

/// „START 2 dny · STANDARD 4 dny“ — jen tarify, které hodnotu [key] poslaly.
String? subPlanList(SubOffer o, String lang, String key, String Function(SubPlan p) value) {
  final items = [for (final p in o.plans) if (p.has(key)) '${p.nameFor(lang)} ${value(p)}'];
  return items.isEmpty ? null : items.join(' · ');
}

Map<String, Object?> _args(SubOffer o, String and, String Function(int n)? daysWord) => {
      ...subTermArgs(offer: o, and: and, daysWord: daysWord),
      'grace': '${o.overdueGraceDays} ${daysWord?.call(o.overdueGraceDays) ?? ''}'.trim(),
    };

/// Co předplatné umí (✓).
List<String> subCanLines(
  SubOffer o, {
  required String lang,
  required SubTrArgs tr,
  required String Function(String key) plain,
  required String Function(int n) daysWord,
  required String Function(SubPlan p) delivery,
  String and = ' a ',
  bool crypto = false,
  bool bank = false,
}) {
  final a = _args(o, and, daysWord);
  String days(int n) => '$n ${daysWord(n)}';
  String? line(String key, String? list) => list == null ? null : tr(key, {...a, 'list': list});
  final dlv = [
    if (subPlanList(o, lang, 'delivery_km_rate', delivery) case final String l) tr('subIDelivery', {...a, 'list': l}),
    // a05/a06: ze samoobslužné pobočky jen při `self_service_delivery`.
    if (o.has('self_service_delivery')) plain(o.selfServiceDelivery ? 'subIDeliverySelf' : 'subFaqA7NoSelf'),
    if (o.has('cz_only') && o.czOnly) plain('subIDeliveryCz'),
  ];
  final renew = [
    if (o.has('period_months')) tr('subIRenew', a),
    if (o.has('renewal_notice_days') && o.renewalNoticeDays.isNotEmpty) tr('subIRenewNotice', a),
    if (o.has('renewal_charge_days_before')) tr('subIRenewCharge', a),
  ];
  return <String?>[
    plain('subIRent'), // a06: nájem, výbava, vozík i slevy na 0 Kč
    plain('subIKm'),
    line('subIMaxDays', subPlanList(o, lang, 'max_rental_days', (p) => days(p.maxRentalDays))),
    line('subIPause', subPlanList(o, lang, 'pause_days', (p) => days(p.pauseDays))),
    line('subIFuture', subPlanList(o, lang, 'max_future_bookings', (p) => '${p.maxFutureBookings}')),
    line('subIBranches', subPlanList(o, lang, 'staffed_branches', (p) => plain(subBranchesKey(p.staffedBranches)))),
    if (dlv.isNotEmpty) dlv.join(' '),
    plain('subITrailer'), // _sub_booking_extras_zero + vozík jen z obslužné pobočky
    if (o.freeCancel) plain('subFreeCancelText'), // _sub_free_cancel
    if (o.has('annual_discount_pct')) tr(crypto ? (bank ? 'subIPayCryptoApp' : 'subIPayCrypto') : (bank ? 'subIPayApp' : 'subIPay'), a),
    plain('subIUpgrade'),
    // 20261218b: koupě přijímá kód / poukaz (sleva na první období).
    if (o.discountCodes) plain('subIDiscountBuy'),
    if (renew.isNotEmpty) renew.join(' '),
    if (o.has('withdrawal_days')) tr('subIWithdraw', a),
  ].whereType<String>().toList();
}

/// Na co si dát pozor / co předplatné neumí (✕).
List<String> subCantLines(
  SubOffer o, {
  required SubTrArgs tr,
  required String Function(String key) plain,
  required String Function(int n) daysWord,
  String and = ' a ',
}) {
  final a = _args(o, and, daysWord);
  return [
    plain('subXLoyalty'), // a33: bez bodů, ranku a dnů / bodů žebříčku
    plain('subXDiscounts'), // a06: kódy, poukazy, věrnostní sleva, sleva od 12:00 = 0
    plain('subXScope'), // apply_subscription_to_booking: ne výbava / SOS / test
    // _sub_rules: pauza od vrácení (`sub_pause` / `sub_pause_between`) —
    // další výpůjčka nejdřív den po vrácení předchozí, nikdy souběžně.
    plain('subXOne'),
    if (o.has('late_cancel_hours')) tr('subXNoShow', a),
    if (o.has('period_months')) tr('subXCommit', a),
    plain('subXMonthlyCard'),
    if (o.has('overdue_grace_days')) tr('subXGrace', a),
    plain('subXWinter'), // zima jen jednou, bez roku (majitel 2026-12-17)
    plain('subXRules'),
    plain('subXAdult'),
    plain('subGood4'),
  ];
}
