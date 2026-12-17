// Předplatné — 3. kolo (kontrakt P12c) v OBOU vzhledech: správa bez běžícího
// předplatného (obnovit / dluh / rozpracovaná platba / vratka pozdní platby),
// vstup při vypnutém prodeji, odhad doplatku vyššího tarifu, pozastaveno
// obsluhou.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/currency.dart';
import 'package:motogo_app/core/i18n/translations.dart';
import 'package:motogo_app/core/v2/motion/mg_motion.dart';
import 'package:motogo_app/features/payment/crypto/crypto_models.dart';
import 'package:motogo_app/features/payment/crypto/crypto_provider.dart';
import 'package:motogo_app/features/subscription/sub_ui.dart';
import 'package:motogo_app/features/subscription/subscription_api.dart';
import 'package:motogo_app/features/subscription/subscription_home_entry.dart';
import 'package:motogo_app/features/subscription/subscription_manage_screen.dart';
import 'package:motogo_app/features/subscription/subscription_models.dart';
import 'package:motogo_app/features/subscription/subscription_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../v2/support/v2_harness.dart';

final _offer = SubOffer.fromJson({
  'sales_open': true,
  'plans': [
    {'code': 's', 'name': 'S', 'monthly_price': 2990, 'annual_price': 33000, 'max_rental_days': 3, 'pause_days': 7},
    {'code': 'm', 'name': 'M', 'monthly_price': 4990, 'annual_price': 55000, 'max_rental_days': 5, 'pause_days': 5},
  ],
});

MySubscription _none(Map<String, dynamic> last) => MySubscription.fromJson({
      'has_subscription': false,
      'last': {'status': 'ended', 'plan_code': 'm', 'plan_name': 'M', 'ended_at': '2027-05-10', ...last},
    });

MySubscription _live(Map<String, dynamic> more) => MySubscription.fromJson({
      'has_subscription': true,
      'status': 'active',
      'plan_code': 's',
      'plan_name': 'S',
      'billing': 'monthly',
      'pay_channel': 'card',
      'monthly_price': 2990,
      'price_period': 2990,
      'starts_at': '2027-03-01',
      'ends_at': '2028-02-29',
      'paid_until': '2027-05-31',
      'auto_renew': true,
      ...more,
    });

List<Override> _ov({MySubscription? mine, SubOffer? offer}) => [
      subscriptionOfferProvider.overrideWith((ref) async => offer ?? SubOffer.empty),
      mySubscriptionProvider.overrideWith((ref) async => mine ?? MySubscription.none),
      cryptoOptionsProvider.overrideWith((ref) async => CryptoOptions.empty),
    ];

const _tall = Size(360, 2600);
String _cs(String key) => translations['cs']![key]!;
Finder _k(String key) => find.byKey(ValueKey(key));

Future<void> _settle(WidgetTester t, [int n = 6]) async {
  for (var i = 0; i < n; i++) {
    await t.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  setUpAll(loadMontserrat);
  setUp(() {
    MgMotion.resetSession();
    SharedPreferences.setMockInitialValues({});
  });
  tearDown(() {
    SubscriptionApi.edgeHook = null;
    SubscriptionApi.rpcHook = null;
  });

  for (final v2 in [true, false]) {
    final look = v2 ? 'v2' : 'starý';

    Future<void> manage(WidgetTester t, MySubscription mine, {SubOffer? offer}) async {
      await pumpV2(t, const SubscriptionManageScreen(), v2: v2, reducedMotion: true, size: _tall,
          overrides: _ov(mine: mine, offer: offer));
      await _settle(t, 2);
    }

    testWidgets('$look: last.revive — „Obnovit“ platí účelem renewal; prodej vypnutý = bez koupě', (t) async {
      final calls = <Map<String, dynamic>>[];
      SubscriptionApi.edgeHook = (fn, body) async {
        calls.add({'fn': fn, ...body});
        return const SubResult(success: false, error: 'sub_not_revived', data: {'error': 'sub_not_revived', 'code': 'sales_closed'});
      };
      await manage(t, _none({'revive': {'purpose': 'renewal', 'plan_code': 'm', 'amount': 55000}}));
      expect(_k('sub-manage-none'), findsOneWidget);
      expect(_k('sub-last-revive'), findsOneWidget);
      expect(find.textContaining(Money.czk(55000)), findsWidgets);
      expect(_k('sub-last-late'), findsNothing); // konkrétní krok místo obecné věty
      expect(_k('sub-last-buy'), findsNothing); // prodej vypnutý → žádná nabídka koupě
      expect(_k('sub-last-debt'), findsNothing);
      await t.tap(_k('sub-last-revive-pay'));
      await _settle(t);
      expect(calls.single['fn'], 'subscription-checkout');
      expect(calls.single['action'], 'pay');
      expect(calls.single['purpose'], 'renewal');
      expect(calls.single['pay_method'], 'card');
      // Server odmítl s důvodem → vlastní věta + krok, žádná slepá ulička.
      expect(_k('sub-refusal-sub_not_revived'), findsWidgets);
      expect(find.text(_cs('subWhy_sub_nr_sales_closed')), findsOneWidget);
      expect(find.text('Zpět'), findsWidgets);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: last.debt — úhrada dluhu účelem ze serveru, obnovení se s dluhem nenabízí', (t) async {
      final calls = <Map<String, dynamic>>[];
      SubscriptionApi.edgeHook = (fn, body) async {
        calls.add(body);
        return const SubResult(success: false, error: 'no_debt');
      };
      await manage(
          t,
          _none({
            'debt': {'purpose': 'accelerated', 'amount': 20000},
            'revive': {'purpose': 'renewal', 'plan_code': 'm', 'amount': 55000},
          }),
          offer: _offer);
      expect(_k('sub-last-debt'), findsOneWidget);
      expect(find.text(_cs('subLastDebtText')), findsOneWidget);
      expect(_k('sub-last-revive'), findsNothing);
      // Prodej běží → koupě je vedlejší tlačítko, ne hlavní.
      expect(_k('sub-last-buy'), findsOneWidget);
      expect(find.byType(SubPrimaryButton), findsOneWidget);
      await t.tap(_k('sub-last-pay-debt'));
      await _settle(t);
      expect(calls.single['action'], 'pay');
      expect(calls.single['purpose'], 'accelerated');
      expect(_k('sub-refusal-no_debt'), findsWidgets);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: last.open_orders — rozpracovanou platbu jde dokončit', (t) async {
      await manage(
          t,
          _none({
            'open_orders': [
              {'order_id': 'o9', 'order_number': 'OBJ-9', 'amount': 55000, 'payment_method': 'bank', 'purpose': 'renewal'},
            ],
          }));
      expect(_k('sub-last-orders'), findsOneWidget);
      expect(_k('sub-open-order-o9'), findsOneWidget);
      expect(find.text(_cs('subLastOrdersTitle')), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: last.not_revived — vratka na cestě s důvodem podle kódu', (t) async {
      for (final code in [...kSubNotRevivedReasons, 'sub_ended']) {
        final known = kSubNotRevivedReasons.contains(code);
        await manage(t, _none({
          'not_revived': {'refund_amount': 55000, 'code': code, 'refund_status': 'pending', 'created_at': '2027-06-01'},
        }));
        expect(_k('sub-last-not-revived'), findsOneWidget, reason: code);
        expect(_k('sub-nr-${known ? code : 'other'}'), findsOneWidget, reason: code);
        expect(find.text(_cs(known ? 'subWhy_sub_nr_$code' : 'subWhy_sub_not_revived')), findsOneWidget, reason: code);
        expect(find.text(_cs('subNrPending')), findsOneWidget, reason: code);
        expect(find.textContaining(Money.czk(55000)), findsWidgets, reason: code);
        expect(_k('sub-last-revive-pay'), findsNothing);
        expect(t.takeException(), isNull, reason: code);
        await t.pumpWidget(const SizedBox());
      }
      await manage(t, _none({
        'not_revived': {'refund_amount': 55000, 'code': 'withdrawn', 'refund_status': 'sent'},
      }));
      expect(find.text(_cs('subNrSent')), findsOneWidget);
    });

    testWidgets('$look: skončené bez kroku — jako dřív (věta o pozdní platbě, koupě jen při prodeji)', (t) async {
      await manage(t, _none(const {}), offer: _offer);
      expect(_k('sub-last-late'), findsOneWidget);
      expect(_k('sub-last-buy'), findsOneWidget);
      for (final k in ['sub-last-revive', 'sub-last-debt', 'sub-last-orders', 'sub-last-not-revived']) {
        expect(_k(k), findsNothing, reason: k);
      }
    });

    testWidgets('$look: vstup na Domů při vypnutém prodeji — skončený předplatitel s krokem ho má', (t) async {
      final rowKey = v2 ? 'home-sub-row' : 'home-sub-row-old';
      Widget entry() => v2 ? const SubHomeEntryV2() : const SubHomeEntry();
      await pumpV2(t, entry(), v2: v2, reducedMotion: true,
          overrides: _ov(mine: _none({'revive': {'purpose': 'renewal', 'plan_code': 'm', 'amount': 55000}})));
      await t.pump(const Duration(milliseconds: 50));
      expect(_k(rowKey), findsOneWidget);
      expect(find.textContaining('Předplatné M'), findsOneWidget);
      await t.pumpWidget(const SizedBox());
      // Bez kroku a bez prodeje se vstup neukáže (dnešní chování).
      await pumpV2(t, entry(), v2: v2, reducedMotion: true, overrides: _ov(mine: _none(const {})));
      await t.pump(const Duration(milliseconds: 50));
      expect(_k(rowKey), findsNothing);
    });

    testWidgets('$look: vyšší tarif u předplatného na kartě — „přibližně“, bez zbývajících dnů', (t) async {
      SubscriptionApi.rpcHook = (fn, params) async {
        expect(fn, 'subscription_upgrade_quote');
        return {'success': true, 'via': 'stripe', 'exact': false, 'amount': 1234, 'days_left': 217};
      };
      await manage(t, _live({'can_upgrade': true}), offer: _offer);
      await t.ensureVisible(_k('sub-upgrade-m'));
      await t.tap(_k('sub-upgrade-m'));
      await _settle(t);
      expect(find.textContaining('přibližně'), findsOneWidget);
      expect(find.textContaining('platební stránce'), findsOneWidget);
      expect(find.textContaining('217'), findsNothing);
      await t.tap(find.text('Zpět'));
      await _settle(t);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: pozastaveno obsluhou — kontakt místo platebních tlačítek', (t) async {
      await manage(t, _live({'status': 'suspended', 'debt_open': 2990, 'admin_suspended': true}));
      expect(_k('sub-admin-suspended'), findsOneWidget);
      expect(_k('sub-admin-call'), findsOneWidget);
      expect(_k('sub-admin-write'), findsOneWidget);
      expect(find.textContaining(_cs('subAdminSuspStatus')), findsWidgets);
      expect(_k('sub-pay-due'), findsNothing);
      expect(_k('sub-pay-rest'), findsNothing);
      await t.pumpWidget(const SizedBox());
      // Běžné pozastavení (dluh) → platební tlačítko zůstává.
      await manage(t, _live({'status': 'suspended', 'debt_open': 2990}));
      expect(_k('sub-admin-suspended'), findsNothing);
      expect(_k('sub-pay-due'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: stavy skončeného předplatného se vejdou v 8 jazycích (úzký telefon)', (t) async {
      for (final lang in kV2Langs) {
        await pumpV2(t, const SubscriptionManageScreen(), v2: v2, lang: lang, reducedMotion: true,
            size: const Size(320, 3200),
            overrides: _ov(
                offer: _offer,
                mine: _none({
                  'debt': {'purpose': 'installments', 'amount': 123456},
                  'open_orders': [{'order_id': 'o1', 'amount': 123456, 'purpose': 'renewal'}],
                  'not_revived': {'refund_amount': 123456, 'code': 'auto_renew_off', 'refund_status': 'failed'},
                })));
        await _settle(t, 2);
        expect(_k('sub-last-debt'), findsOneWidget, reason: lang);
        expect(t.takeException(), isNull, reason: lang);
        await t.pumpWidget(const SizedBox());
        await pumpV2(t, const SubscriptionManageScreen(), v2: v2, lang: lang, reducedMotion: true,
            size: const Size(320, 3200),
            overrides: _ov(mine: _live({'status': 'suspended', 'admin_suspended': true})));
        await _settle(t, 2);
        expect(_k('sub-admin-suspended'), findsOneWidget, reason: lang);
        expect(t.takeException(), isNull, reason: lang);
        await t.pumpWidget(const SizedBox());
      }
    });
  }
}
