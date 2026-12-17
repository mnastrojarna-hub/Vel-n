// Pokrytí hlášek předplatného (zadání majitele 2026-12-17: srozumitelná
// hláška ve 100 % případů). Test VYČTE kódy zamítnutí přímo ze zdrojů
// serveru — SQL migrace předplatného (RPC, které appka nebo edge volá, a
// všechny jejich pomocné funkce) a edge `subscription-checkout` — a spadne,
// když kterýkoli nemá v appce vlastní větu ve všech 8 jazycích.
// V kopii mimo repo (ověření iOS stromu) zdroje serveru nejsou → přeskočí se.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/features/subscription/subscription_models.dart';
import 'package:motogo_app/features/subscription/subscription_refusal.dart';

const _langs = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'];

/// RPC předplatného, které volá appka (zákazník) nebo edge jejím jménem.
const _roots = [
  'subscription_check_booking', 'subscription_change_booking', 'apply_subscription_to_booking',
  'apply_subscriber_delivery', 'subscription_conflict_to_commercial', 'subscription_set_auto_renew',
  'subscription_set_next_plan', 'subscription_start_now', 'subscription_upgrade_quote', 'subscription_withdraw',
  'subscription_withdraw_quote', 'get_my_subscription', 'get_subscription_offer', 'get_booking_cancel_terms',
  'subscription_create_order', 'subscription_swap_moto',
];

/// RPC z migrací b7 (rozpis ceny, cena dopravy) — na starším stavu repa nejsou.
const _rootsB7 = ['get_subscription_booking_breakdown', 'subscription_delivery_quote'];

/// Třetí zdroj: strojový seznam odmítnutí vygenerovaný z těl funkcí v DB.
const _listPath = '.claude/plan-krypto-predplatne/odmitnuti_kody.json';

/// Edge zdroje, jejichž `error: '…'` jde zákazníkovi (pošta je vnitřní).
const _edge = [
  'supabase/functions/subscription-checkout',
  'supabase/functions/process-payment/sub-order-card.ts',
  'supabase/functions/_shared/subscription/orders.ts',
  'supabase/functions/_shared/subscription/pending.ts',
  'supabase/functions/_shared/subscription/core.ts',
  'supabase/functions/_shared/subscription/stripe.ts',
  'supabase/functions/_shared/subscription/order-sessions.ts',
  'supabase/functions/_shared/subscription/renewal.ts',
];

/// Čistě technické kódy: obecná věta „nepodařilo se dokončit“ je správně.
const _technical = {'internal_error', 'failed'};

Directory? _repo() {
  var d = Directory.current.absolute;
  for (var i = 0; i < 6; i++) {
    if (Directory('${d.path}/supabase/migrations').existsSync()) return d;
    d = d.parent;
  }
  return null;
}

/// Funkce z migrací předplatného (pozdější definice přebije dřívější).
Map<String, String> _sqlFunctions(Directory repo) {
  final files = Directory('${repo.path}/supabase/migrations')
      .listSync()
      .whereType<File>()
      .where((f) => RegExp(r'/20261215[^/]*\.sql$').hasMatch(f.path))
      .toList()
    ..sort((a, b) => a.path.compareTo(b.path));
  final head = RegExp(r'CREATE OR REPLACE FUNCTION\s+(?:public\.)?([a-z0-9_]+)\s*\(', caseSensitive: false);
  final out = <String, String>{};
  for (final f in files) {
    final s = f.readAsStringSync();
    final ms = head.allMatches(s).toList();
    for (var i = 0; i < ms.length; i++) {
      out[ms[i].group(1)!] = s.substring(ms[i].start, i + 1 < ms.length ? ms[i + 1].start : s.length);
    }
  }
  return out;
}

final _sqlCode = [
  RegExp(r"'error'\s*,\s*'([a-z][a-z0-9_]+)'"),
  RegExp(r"'ok'\s*,\s*false\s*,\s*'code'\s*,\s*'([a-z][a-z0-9_]+)'"),
];

/// Kódy dosažitelné z [root] (včetně pomocných funkcí) → funkce, kde vznikají.
Map<String, String> _reachable(Map<String, String> fns, String root) {
  final seen = <String>{}, stack = [root], out = <String, String>{};
  final call = RegExp(r'\b([a-z_][a-z0-9_]+)\s*\(');
  while (stack.isNotEmpty) {
    final n = stack.removeLast();
    final body = fns[n];
    if (body == null || !seen.add(n)) continue;
    for (final re in _sqlCode) {
      for (final m in re.allMatches(body)) {
        out.putIfAbsent(m.group(1)!, () => n);
      }
    }
    stack.addAll(call.allMatches(body).map((m) => m.group(1)!).where(fns.containsKey));
  }
  return out;
}

Map<String, String> _edgeCodes(Directory repo) {
  final out = <String, String>{};
  final re = RegExp(r'''error:\s*['"]([a-z][a-z0-9_]*[a-z0-9])['"]''');
  for (final p in _edge) {
    final path = '${repo.path}/$p';
    final files = FileSystemEntity.isDirectorySync(path)
        ? Directory(path).listSync().whereType<File>().where((f) => f.path.endsWith('.ts')).toList()
        : [if (File(path).existsSync()) File(path)];
    for (final f in files) {
      for (final m in re.allMatches(f.readAsStringSync())) {
        out.putIfAbsent(m.group(1)!, () => f.uri.pathSegments.last);
      }
    }
  }
  return out;
}

/// Kódy ze seznamu odmítnutí, které může dostat zákazník z [roots] (včetně
/// funkcí, které volají). Dynamický kód = výraz → vyčtou se z něj literály;
/// hotová česká věta (starší RPC) kód není a nepočítá se.
({Map<String, String> codes, int sentences})? _listCodes(Directory repo, List<String> roots) {
  final f = File('${repo.path}/$_listPath');
  if (!f.existsSync()) return null;
  final j = jsonDecode(f.readAsStringSync()) as Map<String, dynamic>;
  final fns = (j['functions'] as Map).cast<String, dynamic>();
  final callees = <String, Set<String>>{};
  fns.forEach((fn, v) {
    for (final c in (v['called_by'] as List? ?? const [])) {
      callees.putIfAbsent('$c', () => {}).add(fn);
    }
  });
  final seen = <String>{}, stack = [...roots];
  while (stack.isNotEmpty) {
    final n = stack.removeLast();
    if (seen.add(n)) stack.addAll(callees[n] ?? const {});
  }
  final ident = RegExp(r'^[a-z][a-z0-9_]+$'), lit = RegExp(r"'([a-z][a-z0-9_]+)'");
  final out = <String, String>{};
  var sentences = 0;
  for (final r in (j['refusals'] as List).cast<Map<String, dynamic>>()) {
    if (!seen.contains(r['function']) || !(r['audience'] as List).contains('customer')) continue;
    if (r['key'] != 'error' && r['key'] != 'code') continue;
    final code = '${r['code']}';
    if (r['dynamic'] == true) {
      // `v->>'code'` je čtení klíče z odpovědi, ne kód.
      for (final m in lit.allMatches(code.replaceAll(RegExp(r"->>?\s*'[a-z_]+'"), ''))) {
        out.putIfAbsent(m.group(1)!, () => '${r['function']}');
      }
    } else if (ident.hasMatch(code)) {
      out.putIfAbsent(code, () => '${r['function']}');
    } else {
      sentences++;
    }
  }
  return (codes: out, sentences: sentences);
}

void main() {
  final repo = _repo();

  test('každý kód zamítnutí ze SQL a edge má v appce vlastní větu (8 jazyků)', () {
    if (repo == null) {
      markTestSkipped('zdroje serveru nejsou u testu (kopie mimo repo)');
      return;
    }
    final fns = _sqlFunctions(repo);
    expect(fns.length, greaterThan(100), reason: 'migrace předplatného se nenačetly');
    final codes = <String, String>{};
    final roots = [..._roots, ..._rootsB7.where(fns.containsKey)];
    for (final r in roots) {
      expect(fns, contains(r), reason: 'RPC $r v migracích není — oprav seznam _roots');
      _reachable(fns, r).forEach((c, fn) => codes.putIfAbsent(c, () => 'SQL $fn'));
    }
    final sqlCount = codes.length;
    final list = _listCodes(repo, roots);
    list?.codes.forEach((c, fn) => codes.putIfAbsent(c, () => 'seznam $fn'));
    final edge = _edgeCodes(repo);
    edge.forEach((c, f) => codes.putIfAbsent(c, () => 'edge $f'));
    expect(sqlCount, greaterThan(40));
    expect(edge.length, greaterThan(10));

    final missing = <String>[];
    var checked = 0;
    for (final l in _langs) {
      final t = AppTranslations.of(l);
      String tr(String k, Map<String, Object?> a) => t.trArgs(k, a);
      final fallback = subRefusal('zzz_unknown', tr: tr);
      for (final e in codes.entries) {
        for (final where in SubWhere.values) {
          final i = subRefusal(e.key, tr: tr, where: where, params: const {'date': '2027-05-03', 'max_days': 3});
          checked++;
          final generic = i.why == fallback.why && !_technical.contains(e.key);
          if (!kSubKnownCodes.contains(e.key) ||
              generic ||
              i.why.trim().isEmpty ||
              i.how.trim().isEmpty ||
              i.why.startsWith('subWhy_') ||
              i.how.startsWith('subHow_') ||
              i.why.contains('{') ||
              i.how.contains('{') ||
              i.next.isEmpty) {
            missing.add('$l ${e.key} (${e.value})');
          }
        }
      }
    }
    // ignore: avoid_print
    print('pokrytí hlášek: ${codes.length} kódů serveru (SQL $sqlCount z ${roots.length} RPC, '
        'edge ${edge.length}, seznam odmítnutí ${list?.codes.length ?? 'chybí'}'
        '${list == null ? '' : ' + ${list.sentences} hotových vět serveru'}) × ${_langs.length} jazyků × ${SubWhere.values.length} místa = $checked vět, '
        'bez věty: ${missing.length}');
    expect(missing, isEmpty, reason: 'kódy serveru bez vlastní věty v appce');
  });

  test('důvody neobnovené platby v SQL = důvody, které appka umí vysvětlit', () {
    if (repo == null) {
      markTestSkipped('zdroje serveru nejsou u testu (kopie mimo repo)');
      return;
    }
    final all = _sqlFunctions(repo).values.join('\n');
    for (final r in kSubNotRevivedReasons) {
      expect(all, contains("'$r'"), reason: 'důvod $r server nezná');
    }
  });

  test('neznámý / nečekaný stav: vždy věta, co se nestalo a co dál — nikdy holý kód', () {
    for (final l in _langs) {
      final t = AppTranslations.of(l);
      String tr(String k, Map<String, Object?> a) => t.trArgs(k, a);
      for (final c in <String?>[null, '', 'zzz_new_code_2028', 'internal_error', 'failed', 'network', 'unavailable']) {
        for (final where in SubWhere.values) {
          final i = subRefusal(c, tr: tr, where: where);
          expect(i.why.trim().length, greaterThan(15), reason: '$l $c');
          expect(i.how.trim().length, greaterThan(15), reason: '$l $c');
          expect('${i.why} ${i.how}', isNot(contains('zzz_new_code')), reason: l);
          expect('${i.why} ${i.how}', isNot(contains('subWhy_')), reason: l);
          expect('${i.why} ${i.how}', isNot(contains('subHow_')), reason: l);
          expect(i.next, isNotEmpty, reason: '$l $c');
          expect(i.next, contains(SubNext.retry), reason: '$l $c');
        }
      }
      // Síť / časový limit a nečitelná odpověď serveru mají svou větu.
      expect(subRefusal(SubResult.offline.error, tr: tr).why, isNot(subRefusal('zzz', tr: tr).why));
      expect(subRefusal(SubResult.missing.error, tr: tr).why, isNot(subRefusal('zzz', tr: tr).why));
    }
  });

  test('každý známý kód: věta v 8 jazycích není prázdná ani klíč', () {
    var n = 0;
    for (final l in _langs) {
      final t = AppTranslations.of(l);
      for (final c in kSubKnownCodes) {
        final i = subRefusal(c, tr: t.trArgs, where: SubWhere.edit);
        n++;
        expect(i.why.trim(), isNotEmpty, reason: '$l $c');
        expect(i.how.trim(), isNotEmpty, reason: '$l $c');
        expect(i.why, isNot(startsWith('subWhy_')), reason: '$l $c');
        expect(i.how, isNot(startsWith('subHow_')), reason: '$l $c');
      }
    }
    // ignore: avoid_print
    print('známé kódy appky: ${kSubKnownCodes.length} × ${_langs.length} jazyků = $n vět');
  });
}
