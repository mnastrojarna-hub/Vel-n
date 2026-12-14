// Zamítnutí pravidel předplatného → PROČ, JAK dál a tlačítka dalšího kroku
// (P10 §5, R28: nikdy jen „zavolejte nám“; vždy i „Zpět“). Čisté funkce
// bez Flutteru — texty jdou přes [tr] (klíče `sub*` v translations_ext_71).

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
  final date = DateTime.tryParse('${params['date'] ?? ''}') ?? nextPossible;
  final args = <String, Object?>{
    'date': _d(date),
    'next': _d(nextPossible ?? date),
    'pause': params['pause_days'] ?? '',
    'max': params['max_days'] ?? params['max'] ?? '',
    'days': params['days'] ?? '',
    'extra': params['extra_days'] ?? '',
    'price': money != null && params['extra_price'] is num ? money(params['extra_price'] as num) : '',
    'plan': params['plan'] ?? '',
    'group': params['required'] ?? '',
    'until': _d(DateTime.tryParse('${params['ends_at'] ?? ''}')),
    'minutes': params['minutes'] ?? 10,
  };
  final regular = where == SubWhere.create ? SubNext.regular : SubNext.newRegular;
  final hasNext = nextPossible != null || date != null;
  List<SubNext> next;
  String key;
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
          : [SubNext.shorten, SubNext.upgrade, regular];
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
    case 'wrong_status':
    case 'invalid_range':
    case 'sub_not_revived':
    case 'sub_no_payment_needed':
    case 'paid_mismatch':
      key = c;
      next = [SubNext.otherDates];
    case 'forbidden':
    case 'not_found':
    case 'not_subscription':
      key = 'sub_forbidden';
      next = [SubNext.myReservations];
    case 'sub_two_steps':
      key = c;
      next = [SubNext.datesFirst];
    case 'network':
      key = 'network';
      next = [SubNext.retry];
    default:
      key = 'unavailable';
      next = [SubNext.retry, SubNext.web];
  }
  return SubRefusalInfo(c, tr('subWhy_$key', args), tr('subHow_$key', args), next);
}

/// Kód z odpovědi RPC (chyba nebo neúspěšná kontrola).
String? subCodeOf(SubResult r) => r.error ?? (r.flag('ok') ? null : r.str('code'));

/// Termín zkrácený na limit tarifu (tlačítko „Zkrátit na {n} dní“).
DateTime? subShortenedEnd(DateTime start, Map<String, dynamic> params) {
  final max = params['max_days'];
  if (max is! num || max < 1) return null;
  return DateTime(start.year, start.month, start.day + max.toInt() - 1);
}
