// „Přidat kus“ k výpůjčce jen výbavy — čtení odpovědí serveru, payload platby
// doplatku, věty k odmítnutí (nikdy holý kód) a texty v 8 jazycích.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/core/i18n/translations.dart';
import 'package:motogo_app/core/paid_change_entry.dart';
import 'package:motogo_app/features/payment/gear_add_change.dart';
import 'package:motogo_app/features/payment/paid_change_outcomes.dart';
import 'package:motogo_app/features/payment/payment_provider.dart';
import 'package:motogo_app/features/payment/payment_refusals.dart';
import 'package:motogo_app/features/payment/stripe_service.dart';
import 'package:motogo_app/features/reservations/gear/gear_add_api.dart';
import 'package:motogo_app/features/reservations/gear/gear_add_pay.dart';
import 'package:motogo_app/features/reservations/gear/gear_add_texts.dart';
import 'package:supabase_flutter/supabase_flutter.dart' show PostgrestException;

const _langs = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'];
final _ph = RegExp(r'\{[a-z]+\}');

class _Api extends GearAddApi {
  final Future<Object?> Function(String fn, Map<String, dynamic> p) on;
  const _Api(this.on);
  @override
  Future<Object?> rpc(String fn, Map<String, dynamic> params) => on(fn, params);
}

Map<String, dynamic> _options() => {
      'success': true,
      'editable': true,
      'mode': 'paid',
      'items': [
        {
          'key': 'boots', 'label': 'Boty', 'added_per_day': 80, 'surcharge': 160, 'payment_required': true,
          'amount_due': 160,
          'sizes': [
            {'size': '42', 'available': true},
            {'size': '43', 'available': false, 'reason': 'out_of_stock'},
            {'size': '47', 'available': false, 'reason': 'self_service'},
          ],
        },
        {'key': 'balaclava', 'label': 'Kukla', 'added_per_day': 0, 'surcharge': 0},
        {'label': 'bez klíče'},
        'nesmysl',
      ],
    };

Map<String, dynamic> _quote({bool pay = true}) => {
      'success': true, 'dry_run': true, 'key': 'boots', 'size': '42', 'mode': pay ? 'paid' : 'unpaid',
      'payment_required': pay, 'amount_due': pay ? 160 : 0, 'surcharge': 160, 'days': 2, 'charged_days': 2,
      'added_per_day': 80, 'old_per_day': 350, 'new_per_day': 430, 'forms_set': false,
      'old_total': 700, 'new_total': 860,
    };

void main() {
  test('nabídka: jen success + editable + neprázdné items; velikosti a důvody', () {
    final o = GearAddOptions.parse(_options())!;
    expect(o.mode, 'paid');
    expect(o.items.map((i) => i.key), ['boots', 'balaclava']);
    final boots = o.item('boots')!;
    expect(boots.addedPerDay, 80);
    expect(boots.sizes.map((s) => '${s.size}:${s.available}:${s.reason}'),
        ['42:true:null', '43:false:out_of_stock', '47:false:self_service']);
    expect(boots.singleSize, isFalse);
    // Druh bez velikostní řady = jediná položka UNI.
    expect(o.item('balaclava')!.singleSize, isTrue);
    expect(o.item('balaclava')!.sizes.single.size, 'UNI');
    expect(o.item('helmet'), isNull);

    expect(GearAddOptions.parse({..._options(), 'editable': false}), isNull);
    expect(GearAddOptions.parse({..._options(), 'success': false}), isNull);
    expect(GearAddOptions.parse({..._options(), 'items': []}), isNull);
    expect(GearAddOptions.parse({'success': true, 'editable': true}), isNull);
    expect(GearAddOptions.parse(null), isNull);
    expect(GearAddOptions.parse('x'), isNull);
    expect(GearAddOptions.parse({..._options(), 'mode': 'unpaid'})!.mode, 'unpaid');
  });

  test('chybějící funkce (PGRST202 / 404) i jiná chyba = nenabízet, nikdy nespadne', () async {
    final missing = _Api((fn, p) async => throw const PostgrestException(
        message: 'Could not find the function public.get_gear_add_options', code: 'PGRST202'));
    expect(await missing.options('b1'), isNull);
    final r = await missing.add('b1', 'boots', '42', dryRun: true);
    expect(r.ok, isFalse);
    expect(r.error, 'failed');
    expect(await _Api((fn, p) async => throw Exception('síť')).options('b1'), isNull);
    expect(await _Api((fn, p) async => 'text').options('b1'), isNull);
  });

  test('volání serveru: parametry, úspěch, odmítnutí s důvodem', () async {
    final calls = <String>[];
    final api = _Api((fn, p) async {
      calls.add('$fn ${p['p_booking_id']} ${p['p_key']} ${p['p_size']} ${p['p_dry_run']}');
      if (fn == 'get_gear_add_options') return _options();
      if (p['p_size'] == '47') return {'success': false, 'error': 'bad_size', 'reason': 'self_service'};
      return _quote();
    });
    expect((await api.options('b1'))!.items, hasLength(2));
    final ok = await api.add('b1', 'boots', '42', dryRun: true);
    expect(ok.ok, isTrue);
    expect(GearAddQuote.parse(ok.data!)!.amountDue, 160);
    final no = await api.add('b1', 'boots', '47', dryRun: false);
    expect(no.error, 'bad_size');
    expect(no.reason, 'self_service');
    expect(calls, [
      'get_gear_add_options b1 null null null',
      'customer_add_gear_item b1 boots 42 true',
      'customer_add_gear_item b1 boots 47 false',
    ]);
  });

  test('náhled ceny: čísla jen ze serveru; bez ceny se nic nepotvrzuje', () {
    final q = GearAddQuote.parse(_quote())!;
    expect([q.key, q.size, q.mode], ['boots', '42', 'paid']);
    expect([q.paymentRequired, q.paid], [true, true]);
    expect([q.amountDue, q.surcharge, q.oldTotal, q.newTotal], [160, 160, 700, 860]);
    expect([q.days, q.chargedDays, q.oldPerDay, q.newPerDay, q.addedPerDay], [2, 2, 350, 430, 80]);

    final free = GearAddQuote.parse({..._quote(pay: false), 'surcharge': 0, 'new_total': 700, 'forms_set': true,
      'set_key': 'set_full', 'set_label': 'Kompletní výbava'})!;
    expect([free.paymentRequired, free.amountDue, free.surcharge, free.formsSet, free.setKey],
        [false, 0, 0, true, 'set_full']);
    expect(free.paid, isFalse);
    // starší odpověď bez old_total → dopočet z nové ceny
    expect(GearAddQuote.parse({..._quote()}..remove('old_total'))!.oldTotal, 700);

    expect(GearAddQuote.parse({..._quote()}..remove('surcharge')), isNull);
    expect(GearAddQuote.parse({..._quote()}..remove('new_total')), isNull);
    expect(GearAddQuote.parse({..._quote()}..remove('size')), isNull);
    expect(GearAddQuote.parse({..._quote(), 'amount_due': 0}), isNull, reason: 'platba bez částky');
  });

  test('platba doplatku: stávající cesta úpravy, payload jen _gear_add + _base + new_total', () {
    final q = GearAddQuote.parse(_quote())!;
    final ctx = gearAddPaymentContext(AppTranslations.of('cs'), bookingId: 'b1', quote: q, label: 'Boty');
    expect(ctx.flowType, PaymentFlowType.extension);
    expect(ctx.bookingId, 'b1');
    expect(ctx.amount, 160);
    expect(ctx.label, 'Doplatek za výbavu');
    final pending = ctx.pendingEditChanges!;
    expect(isGearAddChange(pending), isTrue);
    // důkaz zaplacení = cena po přidání (platební obrazovka přičte dorovnání karty)
    expect(pending['total_price'], 860);
    expect(gearAddChangePayload(pending), {
      '_gear_add': {'key': 'boots', 'size': '42'},
      '_base': {'p': 700},
      'new_total': 860,
    });
    expect(gearAddItemOf(pending), (label: 'Boty', size: '42'));

    // úprava motorkové rezervace se nemění
    const moto = {'end_date': '2026-12-10', 'total_price': 5000, '_base': {'p': 4000}};
    expect(isGearAddChange(moto), isFalse);
    expect(gearAddChangePayload(moto), isNull);
    expect(isGearAddChange(null), isFalse);
  });

  test('platební obrazovka: přidání kusu jde vlastním payloadem, appka nic nezapisuje ani neposílá', () {
    final screen = File('lib/features/payment/payment_screen.dart').readAsStringSync();
    expect(screen, contains('final gearAdd = gearAddChangePayload(src);'));
    // 5.0.5: stejná výjimka platí i pro změnu výpůjčky z předplatného.
    expect(screen, contains('bool get _serverOnlyChange => _isGearAdd || isSubChange('));
    final changes = File('lib/features/payment/payment_screen_changes.dart').readAsStringSync();
    expect(changes, contains('if (swap is! Map && !_serverOnlyChange)'), reason: 'žádné sloupce z appky');
    expect(changes, contains('!_waivedApplied && !_serverOnlyChange'), reason: 'e-mail s dokladem posílá server');
    expect(File('lib/features/payment/payment_screen_problems.dart').readAsStringSync(),
        contains('_isGearAdd ? gearAddRefusal(t(context), result) : null'));
  });

  test('odmítnutí: lidská věta pro každý kód v 8 jazycích', () {
    const codes = ['unauthenticated', 'not_found', 'not_editable', 'disabled', 'bad_item', 'already_has_item',
      'bad_size', 'out_of_stock', 'failed', 'neznamy_kod', null];
    for (final l in _langs) {
      final tr = AppTranslations.of(l);
      final seen = <String>{};
      for (final c in codes) {
        final s = gearAddErrorText(tr, c);
        expect(s.trim(), isNotEmpty, reason: '$l $c');
        expect(s, isNot(contains('gearAdd')), reason: '$l $c nepřeloženo');
        if (c != null) expect(s, isNot(contains(c)), reason: '$l $c holý kód');
        seen.add(s);
      }
      expect(seen.length, 9, reason: '$l: každý kód vlastní věta (failed = neznámý = null)');
      expect(gearAddErrorText(tr, 'bad_size', reason: 'self_service'), tr.tr('gearAddErrSizeSs'));
      expect(gearAddErrorText(tr, 'bad_size', reason: 'self_service'), isNot(gearAddErrorText(tr, 'bad_size')));
    }
    expect(gearAddNeedsReload('out_of_stock'), isTrue);
    expect(gearAddNeedsReload('already_has_item'), isTrue);
    expect(gearAddNeedsReload('bad_size'), isFalse);
    expect(gearAddNeedsReload('failed'), isFalse);
    expect([gearAddWhyKey('out_of_stock'), gearAddWhyKey('self_service'), gearAddWhyKey(null)],
        ['gearAddWhyStock', 'gearAddWhySs', 'gearAddWhyOther']);
  });

  test('odmítnutí platby (409 change_not_applicable): věta + „nic jsme nestrhli“ + zpět do úpravy', () {
    PaymentResult refused(String? reason) => PaymentResult.refusal(
        {'error': 'server text', 'code': 'change_not_applicable', if (reason != null) 'reason': reason},
        httpStatus: 409);
    const reasons = ['already_has_item', 'out_of_stock', 'bad_size', 'bad_item', 'not_editable', 'disabled',
      'not_found', 'unauthenticated', 'gear_add_free', 'gear_app_format', null];
    for (final l in _langs) {
      final tr = AppTranslations.of(l);
      for (final r in reasons) {
        final p = gearAddRefusal(tr, refused(r))!;
        expect(p.action, PayAction.reloadEdit, reason: '$l $r');
        expect(p.title, tr.tr('pdChangeNaTitle'));
        expect(p.message, isNot(contains('gearAdd')), reason: '$l $r nepřeloženo');
        expect(p.message, isNot(contains('server text')), reason: '$l $r');
        if (r != null) expect(p.message, isNot(contains(r)), reason: '$l $r holý kód');
      }
      expect(gearAddRefusal(tr, refused('out_of_stock'))!.message,
          '${tr.tr('gearAddErrStock')} ${tr.tr('gearAddNotCharged')}');
      expect(gearAddRefusal(tr, refused('gear_app_format'))!.message, tr.tr('gearAddErrUnavailable'));
    }
    // jiná odmítnutí (cena, zastaralý stav, předchozí doplatek…) řeší obecná pravidla platby
    final tr = AppTranslations.of('cs');
    for (final code in ['amount_mismatch', 'stale_booking', 'payment_in_progress', 'below_minimum']) {
      expect(gearAddRefusal(tr, PaymentResult.error('x', serverCode: code, httpStatus: 409)), isNull, reason: code);
    }
  });

  test('zaplaceno, ale kus nešel přidat: příčina + vrácení peněz, vlastní titulek', () {
    for (final l in _langs) {
      final tr = AppTranslations.of(l);
      expect(paidChangeReasonText(tr, 'out_of_stock'), tr.tr('gearAddFailStock'));
      expect(paidChangeReasonText(tr, 'gear_price_changed'), tr.tr('gearAddFailPrice'));
      expect(paidChangeReasonText(tr, 'gear_add_rejected'), tr.tr('gearAddFailOther'));
      expect(paidChangeReasonText(tr, 'already_has_item'), tr.tr('gearAddErrHas'));
      final o = changeFailedOutcome(tr,
          swap: false,
          bookingId: 'b1',
          r: const PaidChangeResult(PaidChangeStatus.failed, reason: 'out_of_stock', amount: 160),
          charge: 160,
          title: tr.tr('gearAddPaidFailTitle'));
      expect(o.title, tr.tr('gearAddPaidFailTitle'));
      expect(o.subtitle, startsWith(tr.tr('gearAddFailStock')));
      expect(o.subtitle, contains(tr.tr('pdRefundAuto').replaceAll('{amount}', '').trim().split(' ').first),
          reason: '$l: věta o vrácení peněz');
      expect(o.ctaRoute, '/reservations/b1');
    }
    // důvody motorkové úpravy beze změny
    final cs = AppTranslations.of('cs');
    expect(paidChangeReasonText(cs, 'moto_unavailable'), cs.tr('pdFailTaken'));
    expect(paidChangeReasonText(cs, 'neco'), cs.tr('pdFailOther'));
    expect(gearAddFailKey('moto_unavailable'), isNull);
    expect(
        changeFailedOutcome(cs,
            swap: false, bookingId: 'b1', r: const PaidChangeResult(PaidChangeStatus.failed), charge: 10).title,
        cs.tr('pdEditFailedTitle'));
  });

  test('texty: každý klíč v 8 jazycích, neprázdný, stejné zástupné znaky, čeština tyká', () {
    final keys = translations['cs']!.keys.where((k) => k.startsWith('gearAdd') && k != 'gearAddItemContact').toList();
    expect(keys.length, 46);
    final formal = RegExp(r'\b(Vaše|Váš|Vám|Vás|jste|Vyberte|Zvolte|Zkuste)\b');
    for (final k in keys) {
      final cs = translations['cs']![k]!;
      expect(formal.hasMatch(cs), isFalse, reason: k);
      final ph = _ph.allMatches(cs).map((m) => m.group(0)).toSet();
      for (final l in _langs) {
        final v = translations[l]![k];
        expect(v, isNotNull, reason: '$l $k');
        expect(v!.trim(), isNotEmpty, reason: '$l $k');
        expect(_ph.allMatches(v).map((m) => m.group(0)).toSet(), ph, reason: '$l $k');
        expect(v, isNot(contains('<')), reason: '$l $k HTML');
      }
    }
  });
}
