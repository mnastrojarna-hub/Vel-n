// Předplatné — kolo 4 (spec APP_SPEC_KODY_A_ZRUSENI.md): slevový kód /
// dárkový poukaz při koupi (cena jen ze serveru, nečinné bez
// `discount_codes`), zrušení nezaplacené objednávky přes edge, sleva
// v „Moje předplatné“, varování `discount_lost` a texty (zima jednou).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/currency.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/core/v2/motion/mg_motion.dart';
import 'package:motogo_app/features/auth/auth_provider.dart' show profileProvider;
import 'package:motogo_app/features/subscription/sub_info_text.dart';
import 'package:motogo_app/features/subscription/sub_pending.dart';
import 'package:motogo_app/features/subscription/subscription_api.dart';
import 'package:motogo_app/features/subscription/subscription_checkout_screen.dart';
import 'package:motogo_app/features/subscription/subscription_manage_actions.dart' show subUpgradeBody;
import 'package:motogo_app/features/subscription/subscription_models.dart';
import 'package:motogo_app/features/subscription/subscription_offer_screen.dart';
import 'package:motogo_app/features/subscription/subscription_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../v2/support/v2_harness.dart';

const _langs = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'];

Map<String, dynamic> _offerJson({bool codes = true}) => {
      'sales_open': true,
      'period_months': 12,
      'annual_discount_pct': 8,
      if (codes) 'discount_codes': true,
      'plans': [
        {'code': 's', 'name': 'S', 'monthly_price': 4490, 'annual_price': 49570},
      ],
    };

final _profile = <String, dynamic>{
  'id': 'u1', 'full_name': 'Jan Novák', 'date_of_birth': '1990-01-01', 'phone': '+420 774 256 271',
  'street': 'Mezná 9', 'city': 'Pelhřimov', 'zip': '393 01', 'id_number': '123456789',
  'license_number': 'EF123456', 'license_expiry': '2035-05-01', 'license_group': ['A2'],
};

Map<String, dynamic> _quoteOk(List codes, {String billing = 'monthly', num first = 0}) => {
      'success': true, 'plan_code': 's', 'plan_name': 'S', 'billing': billing, 'pay_channel': 'card',
      'list_price': 53880, 'payments': 12, 'discount': 5000, 'total': 48880, 'first_amount': first,
      'codes': [
        for (final c in codes) {'code': c, 'kind': 'voucher', 'discount_type': 'fixed', 'value': 5000, 'amount': 5000},
      ],
      'schedule': [
        {'seq': 1, 'amount': 0}, {'seq': 2, 'amount': 3980},
        for (var i = 3; i <= 12; i++) {'seq': i, 'amount': 4490},
      ],
      'invalid': [],
    };

Finder _k(String key) => find.byKey(ValueKey(key));

void main() {
  setUpAll(loadMontserrat);
  setUp(() {
    MgMotion.resetSession();
    SharedPreferences.setMockInitialValues({});
  });
  tearDown(() {
    SubscriptionApi.rpcHook = null;
    SubscriptionApi.edgeHook = null;
  });

  group('modely a texty', () {
    test('nabídka ceny: splátky sloučené, odmítnuté kódy, výběr', () {
      final q = SubQuote.fromJson(_quoteOk(['DAR5000']));
      expect(q.fits('s', 'monthly', 'card'), isTrue);
      expect(q.fits('s', 'annual', 'card'), isFalse);
      expect(subScheduleGroups(q.schedule), [(1, 1, 0), (2, 2, 3980), (3, 12, 4490)]);
      final bad = SubQuote.fromJson({
        'success': false, 'error': 'min_order', 'bad_code': 'X', 'params': {'min': 5000},
        'invalid': [{'code': 'Y', 'error': 'code_expired'}],
      });
      expect(bad.success, isFalse);
      expect(bad.rejected, {'X', 'Y'});
      expect(subCodeErrorKey('min_order'), 'subDcE_min_order');
      expect(subCodeErrorKey('neco'), 'subDcE_generic');
    });

    test('nabídka bez `discount_codes` = pole pro kód se neukáže; `get_my_subscription` nese slevu', () {
      expect(SubOffer.fromJson(_offerJson(codes: false)).discountCodes, isFalse);
      expect(SubOffer.fromJson(_offerJson()).discountCodes, isTrue);
      final s = MySubscription.fromJson({
        'has_subscription': true, 'status': 'active', 'next_installment_amount': 3980, 'first_due': 0,
        'discount': {'codes': [{'code': 'JARO'}], 'total': 5000, 'active': true, 'remaining': 510},
      });
      expect(s.discount!.label, 'JARO');
      expect(s.discount!.remaining, 510);
      expect(s.nextInstallmentAmount, 3980);
      expect(MySubscription.fromJson({'has_subscription': true, 'status': 'active'}).discount, isNull);
    });

    test('8 jazyků: všechny nové věty a důvody odmítnutí existují', () {
      for (final l in _langs) {
        final tr = AppTranslations(l);
        for (final k in [
          'subDcTitle', 'subDcAdd', 'subDcNote', 'subDcPayNow', 'subDcFreeAnnual', 'subDcFreeMonthly', 'subDcUpLost',
          'subDcMyLine', 'subCpYes', 'subCpInProgress', 'subCpPaid', 'subCpNoPending', 'subIDiscountBuy',
          for (final e in kSubCodeErrors) subCodeErrorKey(e),
        ]) {
          expect(tr.tr(k), isNot(k), reason: '$l $k');
        }
      }
    });

    test('zima jen jednou a bez roku; věta o kódu při koupi jen s `discount_codes`', () {
      final tr = AppTranslations('cs');
      List<String> all(SubOffer o) => [
            ...subCanLines(o, lang: 'cs', tr: tr.trArgs, plain: tr.tr, daysWord: tr.daysWord, delivery: (p) => ''),
            ...subCantLines(o, tr: tr.trArgs, plain: tr.tr, daysWord: tr.daysWord),
          ];
      final lines = all(SubOffer.fromJson(_offerJson()));
      expect(lines.where((l) => l.contains('zim')).length, 1);
      expect(lines.join(), isNot(contains('2027')));
      expect(lines.join(), contains('Při koupi předplatného uplatníš slevový kód'));
      expect(all(SubOffer.fromJson(_offerJson(codes: false))).join(), isNot(contains('Při koupi předplatného')));
      expect(lines.firstWhere((l) => l.startsWith('Výpůjčka z předplatného má nájem už 0 Kč')), contains('od 12:00'));
    });

    test('vyšší tarif: zánik zbývající slevy se řekne předem', () {
      final tr = AppTranslations('cs');
      final q = SubResult.fromJson({'success': true, 'amount': 1200, 'discount_lost': 4939});
      expect(subUpgradeBody(tr, q), contains('zaniká zbývající sleva z kódu (${Money.czk(4939)})'));
      expect(subUpgradeBody(tr, SubResult.fromJson({'success': true, 'amount': 1200})), isNot(contains('zaniká')));
    });
  });

  Future<void> checkout(WidgetTester t, {bool codes = true, bool v2 = true}) async {
    await pumpV2(t, const SubscriptionCheckoutScreen(args: SubCheckoutArgs('s', 'monthly')),
        v2: v2, reducedMotion: true, size: const Size(390, 3400), overrides: [
      subscriptionOfferProvider.overrideWith((ref) async => SubOffer.fromJson(_offerJson(codes: codes))),
      mySubscriptionProvider.overrideWith((ref) async => MySubscription.none),
      profileProvider.overrideWith((ref) async => _profile),
    ]);
    for (var i = 0; i < 3; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> enter(WidgetTester t, String code) async {
    await t.tap(_k('sub-dc-add'));
    await t.pumpAndSettle();
    await t.enterText(find.byType(TextField).last, code);
    await t.testTextInput.receiveAction(TextInputAction.done);
    await t.pumpAndSettle();
  }

  testWidgets('bez `discount_codes` se karta kódu neukáže', (t) async {
    await checkout(t, codes: false);
    expect(_k('sub-dc-card'), findsNothing);
  });

  for (final v2 in [true, false]) {
    testWidgets('${v2 ? 'v2' : 'starý'}: kód → cena ze serveru, splátky, zaplatíš teď, koupě s `codes`', (t) async {
      final quotes = <List>[];
      SubscriptionApi.rpcHook = (fn, p) async {
        expect(fn, 'subscription_quote');
        quotes.add(p!['p_codes'] as List);
        final cs = p['p_codes'] as List;
        if (cs.contains('STARY')) {
          return {'success': false, 'error': 'code_expired', 'bad_code': 'STARY', 'invalid': [{'code': 'STARY'}]};
        }
        return _quoteOk(cs);
      };
      Map<String, dynamic>? bought;
      SubscriptionApi.edgeHook = (fn, body) async {
        bought = body;
        return SubResult.fromJson({'success': true, 'subscription_id': 'x'});
      };
      await checkout(t, v2: v2);
      expect(_k('sub-dc-card'), findsOneWidget);

      await enter(t, 'stary');
      expect(find.textContaining('Platnost tohoto kódu už vypršela'), findsOneWidget);
      Navigator.of(t.element(find.byType(TextField).last)).pop();
      await t.pumpAndSettle();
      expect(_k('sub-dc-code-STARY'), findsNothing);

      await enter(t, 'dar5000');
      expect(_k('sub-dc-code-DAR5000'), findsOneWidget);
      expect(_k('sub-dc-quote'), findsOneWidget);
      expect(find.text('3.–12. splátka'), findsOneWidget);
      expect(find.textContaining('První splátku pokryje sleva'), findsOneWidget);
      expect(quotes.last, ['DAR5000']);

      await t.ensureVisible(_k('sub-consent-contract'));
      await t.tap(_k('sub-consent-contract'));
      await t.ensureVisible(_k('sub-consent-recurring'));
      await t.tap(_k('sub-consent-recurring'));
      await t.pump();
      await t.tap(_k('sub-checkout-pay'));
      await t.pump(const Duration(milliseconds: 300));
      expect(bought?['codes'], ['DAR5000']);
      expect(bought?['action'], 'buy');
      await t.pump(const Duration(seconds: 4));
    });
  }

  testWidgets('koupě odmítne kód (409) → kód pryč, důvod vidět, nic se neplatí', (t) async {
    var calls = 0;
    SubscriptionApi.rpcHook = (fn, p) async => (p!['p_codes'] as List).isEmpty ? {'success': true} : _quoteOk(p['p_codes'] as List, first: 3980);
    SubscriptionApi.edgeHook = (fn, body) async {
      calls++;
      return SubscriptionApi.edgeResult(409, '{"success":false,"error":"voucher_used","bad_code":"DAR5000","invalid":[{"code":"DAR5000"}]}');
    };
    await checkout(t);
    await enter(t, 'DAR5000');
    await t.ensureVisible(_k('sub-consent-contract'));
    await t.tap(_k('sub-consent-contract'));
    await t.ensureVisible(_k('sub-consent-recurring'));
    await t.tap(_k('sub-consent-recurring'));
    await t.pump();
    await t.tap(_k('sub-checkout-pay'));
    await t.pump(const Duration(milliseconds: 300));
    expect(calls, 1);
    expect(_k('sub-dc-code-DAR5000'), findsNothing);
    expect(find.textContaining('Tento dárkový poukaz už byl uplatněn'), findsOneWidget);
  });

  testWidgets('zrušení: platba právě probíhá → věta s minutami ze serveru', (t) async {
    SubscriptionApi.edgeHook = (fn, body) async => SubscriptionApi.edgeResult(
        409, '{"success":false,"error":"payment_in_progress","params":{"minutes":12,"channel":"card"},"minutes":12}');
    final s = MySubscription.fromJson(
        {'has_subscription': true, 'id': 'a', 'status': 'pending', 'plan_name': 'S', 'can_cancel_pending': true});
    await pumpV2(t, SubCancelPendingButton(s: s), reducedMotion: true);
    expect(find.textContaining('Objednávka čeká na zaplacení'), findsOneWidget);
    await t.tap(_k('sub-pending-cancel'));
    await t.pumpAndSettle();
    expect(find.text('Ano, zrušit objednávku'), findsOneWidget);
    await t.tap(_k('sub-pending-cancel-ok'));
    await t.pump(const Duration(milliseconds: 100));
    expect(find.textContaining('zkus to prosím znovu za 12 min'), findsOneWidget);
    await t.pump(const Duration(seconds: 7));
  });
}
