// Zamítnutí pravidel předplatného → PROČ, JAK dál a tlačítka dalšího kroku
// (P10 §5, R28: nikdy jen „zavolejte nám“; vždy i „Zpět“). Čisté funkce
// bez Flutteru — texty jdou přes [tr] (klíče `sub*` v translations_ext_71).

import 'sub_terms_text.dart';
import 'subscription_models.dart';

/// Další samoobslužný krok po zamítnutí.
enum SubNext {
  bookFrom, // rezervovat od nejbližšího možného dne
  shorten, // zkrátit na limit tarifu
  payExtra, // doplatit dny navíc za běžnou cenu (úprava)
  regular, // pokračovat za běžnou cenu (vytvoření)
  newRegular, // nová rezervace za běžnou cenu (úprava)
  myReservations,
  upgrade,
  otherDates,
  otherMoto,
  manage, // správa předplatného (zaplatit, změnit kartu, obnovení…)
  startNow,
  buy,
  branchPickup,
  profile,
  retry,
  web,
  datesFirst, // úprava: vrátit změnu místa a uložit nejdřív termín
}

/// Kde k zamítnutí došlo: vytvoření rezervace / její úprava.
enum SubWhere { create, edit }

class SubRefusalInfo {
  final String code;
  final String why;
  final String how;
  final List<SubNext> next;
  const SubRefusalInfo(this.code, this.why, this.how, this.next);
}

String _d(DateTime? d) => d == null ? '' : '${d.day}. ${d.month}. ${d.year}';

/// Kódy, které znamenají „pravidla tarifu“ (zbytek je technický stav).
bool isSubRuleCode(String? c) => c != null && (c.startsWith('sub_') || c == 'invalid_range');

/// Sestaví hlášku pro [code]. [tr] = překlad klíče s parametry.
SubRefusalInfo subRefusal(
  String? code, {
  required String Function(String key, Map<String, Object?> args) tr,
  Map<String, dynamic> params = const {},
  DateTime? nextPossible,
  SubWhere where = SubWhere.create,
  String Function(num czk)? money,
}) {
  final c = (code == null || code.isEmpty) ? 'unavailable' : code;
  final date = DateTime.tryParse('${params['date'] ?? params['usable_from'] ?? ''}') ?? nextPossible;
  final args = <String, Object?>{
    // Lhůty a období z nabídky Velína (`{wd}`, `{months}` …), ne natvrdo.
    ...subTermArgs(),
    'date': _d(date),
    'next': _d(nextPossible ?? date),
    'pause': params['pause_days'] ?? '',
    'max': params['max_days'] ?? params['max'] ?? params['limit_days'] ?? '',
    'days': params['days'] ?? '',
    'extra': params['extra_days'] ?? '',
    'price': money != null && params['extra_price'] is num ? money(params['extra_price'] as num) : '',
    'plan': params['plan'] ?? '',
    'group': params['required'] ?? '',
    'until': _d(DateTime.tryParse('${params['ends_at'] ?? params['until'] ?? params['valid_until'] ?? ''}')),
    'minutes': params['minutes'] ?? 10,
  };
  final regular = where == SubWhere.create ? SubNext.regular : SubNext.newRegular;
  final hasNext = nextPossible != null || date != null;
  List<SubNext> next;
  String key;
  // Rada (JAK dál) z jiného klíče než důvod — jen kde je sdílená.
  String? howKey;
  switch (c) {
    case 'sub_pause':
    case 'sub_pause_between':
      key = c;
      next = [if (hasNext) where == SubWhere.create ? SubNext.bookFrom : SubNext.otherDates, regular];
    case 'sub_max_future':
      key = c;
      next = [SubNext.myReservations, regular];
    case 'sub_too_long':
      key = c;
      final extra = params['extra_days'] is num && (params['extra_days'] as num) > 0 && params['extra_price'] is num;
      next = where == SubWhere.edit
          ? [if (extra) SubNext.payExtra, SubNext.upgrade, SubNext.otherDates]
          : [if (extra) SubNext.payExtra, SubNext.shorten, SubNext.upgrade, regular];
    case 'sub_branch':
      key = c;
      next = [SubNext.upgrade, SubNext.otherMoto, regular];
    case 'sub_moto_unavailable':
    case 'sub_conflict':
      key = c;
      next = [SubNext.otherDates, SubNext.otherMoto];
    case 'sub_payment_overdue':
    case 'sub_card_failed':
      key = c;
      next = [SubNext.manage, regular];
    case 'sub_not_started':
      key = c;
      next = [SubNext.startNow, if (hasNext && where == SubWhere.create) SubNext.bookFrom, regular];
    case 'sub_outside_validity':
      key = c;
      next = [SubNext.manage, SubNext.otherDates, regular];
    case 'sub_none':
    case 'sub_ended':
      key = 'sub_ended';
      next = [SubNext.buy, regular];
    case 'sub_pending':
    case 'sub_not_active':
      key = c;
      next = [SubNext.manage, regular];
    case 'sub_license':
      key = c;
      next = [SubNext.otherMoto, SubNext.profile];
    case 'self_service_no_delivery':
    case 'outside_cz':
      key = c;
      next = [SubNext.branchPickup];
    case 'payment_in_progress':
      key = c;
      next = [SubNext.retry];
    case 'sales_closed':
      key = c;
      next = [regular];
    case 'active_start_locked':
    case 'active_moto_locked':
    case 'active_pickup_time_locked':
      key = 'sub_active_locked';
      next = [SubNext.otherDates];
    case 'sub_chain_locked':
    case 'no_change':
    case 'trailer_staffed_only':
    case 'invalid_range':
    case 'paid_mismatch':
      key = c;
      next = [SubNext.otherDates, SubNext.myReservations];
    case 'wrong_status':
      key = c;
      next = [SubNext.otherDates, SubNext.myReservations, SubNext.manage];
    case 'swap_date_out_of_range':
      key = 'invalid_range';
      next = [SubNext.otherDates, SubNext.myReservations];
    case 'invalid_new_moto':
    case 'moto_not_found':
      key = 'sub_moto_unavailable';
      next = [SubNext.otherMoto, SubNext.otherDates];
    case 'sub_no_payment_needed':
      key = c;
      next = [SubNext.retry, SubNext.otherDates, SubNext.myReservations];
    case 'sub_not_revived':
    case 'withdrawn':
      // Pozdní platba k předplatnému, které už obnovit nejde (P13 C2) —
      // peníze se vrací. Důvod serveru (`code`) → vlastní věta a krok dál.
      final reason = c == 'withdrawn' ? c : '${params['reason'] ?? params['code'] ?? ''}';
      key = kSubNotRevivedReasons.contains(reason) ? 'sub_nr_$reason' : 'sub_not_revived';
      (howKey, next) = switch (reason) {
        'other_subscription' => ('already_subscribed', [SubNext.manage]),
        'sales_closed' || 'blocked' || 'cancelled_by_staff' => ('blocked', [SubNext.newRegular]),
        _ => ('sub_not_revived', [SubNext.buy, regular]),
      };
    case 'forbidden':
    case 'not_found':
    case 'not_subscription':
      key = 'sub_forbidden';
      next = [SubNext.myReservations];
    case 'sub_two_steps':
      key = c;
      next = [SubNext.datesFirst];
    case 'unauthenticated':
    case 'auth_required':
      key = 'sub_session';
      next = [SubNext.retry, SubNext.profile];
    case 'already_subscribed':
    case 'other_subscription':
      key = 'already_subscribed';
      next = [SubNext.manage];
    case 'plan_unavailable':
    case 'sold_out':
    case 'plan_gone':
      key = 'plan_unavailable';
      next = [SubNext.buy, SubNext.manage];
    case 'monthly_card_only':
      key = c;
      next = [SubNext.retry, SubNext.manage];
    case 'dob_required':
      key = c;
      next = [SubNext.profile];
    case 'underage':
    case 'blocked':
    case 'not_applicable':
      key = c;
      next = [SubNext.newRegular];
    case 'active_subscription':
      // Smazání účtu s běžícím předplatným (R2 12c).
      key = c;
      next = [SubNext.manage];
    case 'invalid_input':
    case 'invalid_json':
    case 'unknown_action':
    case 'missing_identifier':
      // Appka poslala něco, co server nezná (starší verze appky).
      key = 'sub_invalid';
      next = [SubNext.retry, SubNext.web];
    case 'consents_required':
    case 'bank_account_required':
    case 'use_card':
      key = c;
      next = [SubNext.retry, SubNext.manage];
    case 'bank_not_allowed': // 5.0.6: převod v appce vypnutý → kartou (věta „use_card“)
      key = 'use_card';
      next = [SubNext.retry, SubNext.manage];
    case 'nothing_to_pay':
    case 'no_debt':
    case 'renewal_already_paid':
      key = 'nothing_to_pay';
      next = [SubNext.manage];
    case 'no_card_subscription':
      key = c;
      next = [SubNext.retry, SubNext.web];
    case 'not_upgrade':
    case 'already_started':
    case 'withdrawal_expired':
      key = c;
      next = [SubNext.manage, SubNext.myReservations];
    case 'not_annual':
    case 'already_monthly':
      key = 'sub_switch_done';
      next = [SubNext.manage];
    case 'already_annual':
    case 'already_rejected':
    case 'duplicate':
    case 'amount_too_low':
    case 'needs_card':
    case 'auto_renew_off':
      // Platba / nastavení, které server nepřijal — stav je ve správě.
      key = c;
      next = [SubNext.manage];
    case 'upgrade_amount_mismatch':
      key = c;
      next = [SubNext.retry, SubNext.manage];
    case 'delivery_payment_required':
      key = c;
      next = [SubNext.myReservations];
    case 'card_active':
    case 'not_monthly':
    case 'rebind_wrong_status':
      // „Zadat kartu znovu“ (P13 FK1): není co zadávat / stav to nedovolí.
      key = c;
      next = [SubNext.manage];
    case 'rebind_later':
      // Starší server akci nezná / teď neodpovídá → v klidu později.
      key = c;
      next = [SubNext.retry];
    case 'stripe_customer_failed':
    case 'no_stripe_customer':
    case 'stripe_subscription_missing':
    case 'stripe_unavailable':
      key = 'sub_card_unavailable';
      next = [SubNext.retry, SubNext.web];
    case 'crypto_unavailable':
    case 'crypto_not_allowed':
    case 'crypto_flow_unsupported':
    case 'asset_disabled':
    case 'rate_stale':
    case 'below_minimum':
    case 'no_free_amount':
    case 'no_free_address':
      key = 'sub_crypto_unavailable';
      next = [SubNext.retry, SubNext.web];
    case 'too_many_requests':
    case 'rate_limited':
      // Strop zakládání krypto požadavků (server 20261214d) — počkat / kartou.
      key = 'crypto_too_many';
      next = [SubNext.retry, SubNext.web];
    case 'request_conflict':
      key = 'crypto_conflict';
      next = [SubNext.retry];
    case 'sub_use_subscription_change':
    case 'sub_change_not_allowed':
      key = 'sub_use_subscription_change';
      next = [SubNext.otherDates, SubNext.myReservations];
    case 'stale_booking':
      key = c;
      next = [SubNext.retry, SubNext.myReservations];
    case 'cancelled_by_staff':
      key = c;
      next = [regular, SubNext.myReservations];
    case 'cancel_failed':
      // „Pokračovat za běžnou cenu“ u kolize: storno se nepovedlo.
      key = c;
      next = [SubNext.retry, SubNext.myReservations];
    case 'not_in_conflict':
      key = c;
      next = [SubNext.myReservations];
    case 'confirm_required':
      // Běžně ji řeší potvrzovací dialog; věta je pojistka pro jiná místa.
      key = c;
      next = [SubNext.retry, SubNext.manage];
    case 'early_start_blocked':
      key = c;
      next = [SubNext.manage, regular];
    case 'already_paid':
      key = c;
      next = [SubNext.manage];
    case 'order_changed':
      key = c;
      next = [SubNext.retry, SubNext.manage];
    case 'order_not_found':
      key = c;
      next = [SubNext.manage];
    case 'method_not_allowed':
      key = 'sub_invalid';
      next = [SubNext.retry, SubNext.web];
    case 'network':
      key = 'network';
      next = [SubNext.retry];
    case 'unavailable':
    case 'subscription_unavailable':
    case 'validation_unavailable':
      // Chybí SQL / edge, nebo server neodpověděl čitelně (nic se nenačetlo).
      key = 'unavailable';
      next = [SubNext.retry, SubNext.web];
    default:
      // Neznámý / nový kód serveru, `internal_error`, `failed`: věta, co se
      // nestalo a kde ověřit stav — nikdy holý kód ani prázdný text.
      key = 'sub_failed';
      next = [SubNext.retry, SubNext.manage, SubNext.web];
  }
  final facts = _facts(c, params, tr, money);
  return SubRefusalInfo(
      c, [tr('subWhy_$key', args), ...facts].join(' '), tr('subHow_${howKey ?? key}', args), next);
}

/// Konkrétní čísla a data ze serveru (b7: `plan_name`, `pause_days`,
/// `max_future`, `overdue_since`, `debt_open`) jako věta navíc za důvodem.
/// Server je neposlal → nic (věta zůstává jako dřív).
List<String> _facts(String c, Map<String, dynamic> p, String Function(String, Map<String, Object?>) tr,
    String Function(num czk)? money) {
  final plan = '${p['plan_name'] ?? ''}';
  final out = <String>[];
  if (plan.isNotEmpty) {
    if (c == 'sub_pause' && p['pause_days'] is num) {
      out.add(tr('subFact_pause', {'plan': plan, 'n': p['pause_days']}));
    } else if (c == 'sub_max_future' && p['max_future'] is num) {
      final n = (p['max_future'] as num).round();
      out.add(tr('subFact_max_future', {'plan': plan, 'n': n, 'what': tr('subUpcomingN_${_plural(tr, n)}', const {})}));
    } else if (const {'sub_too_long', 'sub_branch', 'sub_pause_between', 'sub_outside_validity'}.contains(c)) {
      out.add(tr('subFact_plan', {'plan': plan}));
    }
  }
  final since = DateTime.tryParse('${p['overdue_since'] ?? ''}');
  final debt = p['debt_open'];
  if (c == 'sub_payment_overdue' && since != null && debt is num && debt > 0 && money != null) {
    out.add(tr('subFact_overdue', {'amount': money(debt), 'date': _d(since)}));
  }
  return out;
}

/// Tvar množného čísla v jazyce překladu (klíč `subPluralLang` = kód jazyka).
String _plural(String Function(String, Map<String, Object?>) tr, int n) =>
    subPluralForm(tr('subPluralLang', const {}), n);

/// Kódy serveru, které hláška zná (testy: každý má PROČ, JAK a krok).
const kSubKnownCodes = <String>{
  'sub_pause', 'sub_pause_between', 'sub_max_future', 'sub_too_long', 'sub_branch', 'sub_moto_unavailable',
  'sub_conflict', 'sub_payment_overdue', 'sub_card_failed', 'sub_not_started', 'sub_outside_validity', 'sub_none',
  'sub_ended', 'sub_pending', 'sub_license', 'self_service_no_delivery', 'outside_cz', 'payment_in_progress',
  'sales_closed', 'active_start_locked', 'active_moto_locked', 'active_pickup_time_locked', 'sub_chain_locked',
  'no_change', 'trailer_staffed_only', 'wrong_status', 'invalid_range', 'sub_not_revived', 'sub_no_payment_needed',
  'paid_mismatch', 'forbidden', 'not_found', 'not_subscription', 'sub_two_steps', 'network', 'unavailable',
  'swap_date_out_of_range', 'invalid_new_moto', 'moto_not_found', 'unauthenticated', 'auth_required',
  'already_subscribed', 'plan_unavailable', 'sold_out', 'monthly_card_only', 'dob_required', 'underage', 'blocked',
  'not_applicable', 'consents_required', 'bank_account_required', 'use_card', 'nothing_to_pay', 'no_debt',
  'renewal_already_paid', 'no_card_subscription', 'not_upgrade', 'already_started', 'withdrawal_expired',
  'not_annual', 'already_monthly', 'stripe_customer_failed', 'no_stripe_customer', 'stripe_subscription_missing',
  'stripe_unavailable', 'bank_not_allowed', 'crypto_unavailable', 'crypto_not_allowed', 'crypto_flow_unsupported', 'asset_disabled',
  'rate_stale', 'below_minimum', 'no_free_amount', 'no_free_address', 'sub_use_subscription_change',
  'sub_change_not_allowed', 'stale_booking', 'cancelled_by_staff', 'internal_error', 'subscription_unavailable',
  'unknown_action', 'validation_unavailable', 'invalid_input', 'invalid_json', 'order_not_found', 'failed',
  'active_subscription', 'missing_identifier', 'card_active', 'not_monthly', 'rebind_wrong_status', 'rebind_later',
  'already_annual', 'already_rejected', 'duplicate', 'amount_too_low', 'upgrade_amount_mismatch',
  'delivery_payment_required', 'needs_card', 'auto_renew_off', 'withdrawn', 'other_subscription', 'plan_gone',
  'too_many_requests', 'rate_limited', 'request_conflict', 'cancel_failed', 'not_in_conflict', 'confirm_required',
  'early_start_blocked', 'already_paid', 'order_changed', 'method_not_allowed', 'sub_not_active',
};

/// Kód z odpovědi RPC (chyba nebo neúspěšná kontrola).
String? subCodeOf(SubResult r) => r.error ?? (r.flag('ok') ? null : r.str('code'));

/// Termín zkrácený na limit tarifu (tlačítko „Zkrátit na {n} dní“).
DateTime? subShortenedEnd(DateTime start, Map<String, dynamic> params) {
  final max = params['max_days'];
  if (max is! num || max < 1) return null;
  return DateTime(start.year, start.month, start.day + max.toInt() - 1);
}
