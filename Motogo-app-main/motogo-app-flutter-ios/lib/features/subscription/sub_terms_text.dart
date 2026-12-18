// Čísla podmínek předplatného do textů appky (zadání majitele 2026-12-17:
// co se změní ve Velínu, musí se ukázat v appce — žádné číslo řízené
// Velínem natvrdo v překladech). Zdroj: `get_subscription_offer`; chybí-li
// nový klíč (migrace 20261217a), platí dnešní hodnota z [SubOffer].
// Čisté funkce bez Flutteru (testy).

import 'subscription_models.dart';

/// Klíč popisku poboček tarifu. Server (`get_subscription_offer`, a05):
/// `staffed_branches = true` → všechny pobočky včetně obslužných,
/// `false` → jen samoobslužné (`p.staffed_branches OR type = 'samoobslužná'`).
String subBranchesKey(bool staffedBranches) =>
    staffedBranches ? 'subBranchesAllInclStaffed' : 'subBranchesSelfOnly';

/// Tvar množného čísla pro [n]: `one` / `few` / `many` (cs, pl a uk mají
/// tři tvary, ostatní jazyky dva — `few` se tam nepoužije).
String subPluralForm(String lang, int n) {
  final a = n.abs(), m10 = a % 10, m100 = a % 100;
  switch (lang) {
    case 'cs':
      return a == 1 ? 'one' : (a >= 2 && a <= 4 ? 'few' : 'many');
    case 'pl':
      if (a == 1) return 'one';
      return m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'few' : 'many';
    case 'uk':
      if (m10 == 1 && m100 != 11) return 'one';
      return m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'few' : 'many';
    default:
      return a == 1 ? 'one' : 'many';
  }
}

/// „{n} nadcházející rezervace“ ve správném tvaru ([tr] = překlad klíče).
String subUpcomingN(String lang, int n, String Function(String key) tr) =>
    '$n ${tr('subUpcomingN_${subPluralForm(lang, n)}')}';

/// Jednotný základní poplatek přistavení všech tarifů; null = tarify ho
/// nemají, nebo se liší (text pak mluví o „poplatku jako u běžné rezervace“).
num? subUniformBaseFee(SubOffer o) {
  final fees = {for (final p in o.plans) if (p.deliveryBaseFee != null) p.deliveryBaseFee!};
  return fees.length == 1 && o.plans.every((p) => p.deliveryBaseFee != null) ? fees.first : null;
}

/// Hodnoty `{…}` do textů předplatného z nabídky [o] (bez ní poslední
/// načtená, jinak dnešní výchozí): `months`, `wd` (lhůta pro odstoupení),
/// `wdNext` (první den po ní), `hours` (pozdní storno), `notice` (připomenutí
/// obnovení, např. „30 a 7“), `noticeDays` (slovo „dní“ k poslednímu číslu),
/// `chargeDays` („3 dny“ — stržení obnovení před koncem období), `pct`
/// (sleva za roční platbu).
/// [and] = spojka seznamu, [daysWord] = tvar slova „den“ pro číslo.
Map<String, Object?> subTermArgs({SubOffer? offer, String and = ' a ', String Function(int n)? daysWord}) {
  final o = offer ?? SubOffer.lastLoaded ?? SubOffer.empty;
  String days(int n) => daysWord == null ? '' : daysWord(n);
  final notice = [...o.renewalNoticeDays]..sort((a, b) => b.compareTo(a));
  final joined = notice.length <= 1
      ? notice.join()
      : '${notice.sublist(0, notice.length - 1).join(', ')}$and${notice.last}';
  return {
    'months': o.periodMonths,
    'wd': o.withdrawalDays,
    'wdNext': o.withdrawalDays + 1,
    'hours': o.lateCancelHours,
    'notice': joined,
    'noticeDays': notice.isEmpty ? '' : days(notice.last),
    'chargeDays': '${o.renewalChargeDaysBefore} ${days(o.renewalChargeDaysBefore)}'.trim(),
    'pct': o.annualDiscountPct,
  };
}

/// Odpověď na častý dotaz [i] (1-based). Dotaz 7 (přistavení) se skládá
/// podle nabídky: základní poplatek, jen po ČR, přistavení ze samoobsluhy.
String subFaqAnswer(int i, SubOffer o, String Function(String key, Map<String, Object?> args) tr,
    Map<String, Object?> args, {String Function(num)? money}) {
  if (i != 7) return tr('subFaqA$i', args);
  final fee = subUniformBaseFee(o);
  return [
    fee != null && money != null ? tr('subFaqA7Fee', {'fee': money(fee)}) : tr('subFaqA7', args),
    tr(o.czOnly ? 'subFaqA7Cz' : 'subFaqA7Any', args),
    if (!o.selfServiceDelivery) tr('subFaqA7NoSelf', args),
  ].join(' ');
}
