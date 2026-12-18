// Předplatné — 2. kolo (P13 + R2): správa v OBOU vzhledech — přechod na
// měsíční platbu, čekající platba, obnovené / skončené předplatné, dluh,
// další rok jen když se obnoví, storno zdarma, datum narození před koupí,
// doplatek dní navíc, zámek proti dvojímu klepnutí, žádná slepá ulička.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/v2/motion/mg_motion.dart';
import 'package:motogo_app/features/auth/auth_provider.dart' show profileProvider;
import 'package:motogo_app/features/payment/crypto/crypto_models.dart';
import 'package:motogo_app/features/payment/crypto/crypto_provider.dart';
import 'package:motogo_app/features/subscription/booking/sub_booking.dart';
import 'package:motogo_app/features/subscription/booking/sub_extra_after.dart';
import 'package:motogo_app/features/subscription/sub_pay.dart';
import 'package:motogo_app/features/subscription/sub_pay_methods.dart';
import 'package:motogo_app/features/subscription/sub_ui.dart';
import 'package:motogo_app/features/subscription/subscription_api.dart';
import 'package:motogo_app/features/subscription/subscription_checkout_screen.dart';
import 'package:motogo_app/features/subscription/subscription_manage_screen.dart';
import 'package:motogo_app/features/subscription/subscription_models.dart';
import 'package:motogo_app/features/subscription/subscription_offer_screen.dart';
import 'package:motogo_app/features/subscription/subscription_provider.dart';
import 'package:motogo_app/features/subscription/subscription_refusal_view.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../v2/support/v2_harness.dart';

final _offer = SubOffer.fromJson({
  'sales_open': true,
  'plans': [
    {'code': 's', 'name': 'S', 'monthly_price': 2990, 'annual_price': 33000, 'max_rental_days': 3, 'pause_days': 7},
    {'code': 'm', 'name': 'M', 'monthly_price': 4990, 'annual_price': 55000, 'max_rental_days': 5, 'pause_days': 5},
  ],
});

MySubscription _sub([Map<String, dynamic> more = const {}]) => MySubscription.fromJson({
      'has_subscription': true,
      'status': 'active',
      'plan_code': 's',
      'plan_name': 'S',
      'billing': 'annual',
      'pay_channel': 'bank',
      'monthly_price': 2990,
      'price_period': 33000,
      'starts_at': '2027-03-01',
      'ends_at': '2028-02-29',
      'paid_until': '2028-02-29',
      'auto_renew': true,
      'renewal': {'will_renew': true, 'sales_active': true, 'charge_date': '2028-02-15'},
      'usage': {'rides_period': 2, 'list_value_period': 9000},
      ...more,
    });

final _crypto = CryptoOptions.fromJson({
  'enabled': true,
  'min_czk': 50,
  'assets': [
    {'asset': 'btc', 'decimals': 8},
  ],
});

List<Override> _ov({MySubscription? mine, SubOffer? offer, CryptoOptions? crypto, Object? fail}) => [
      subscriptionOfferProvider.overrideWith((ref) async => offer ?? _offer),
      mySubscriptionProvider.overrideWith((ref) async {
        if (fail != null) throw fail;
        return mine ?? MySubscription.none;
      }),
      cryptoOptionsProvider.overrideWith((ref) async => crypto ?? CryptoOptions.empty),
    ];

const _tall = Size(360, 2600);

Finder _k(String key) => find.byKey(ValueKey(key));

Future<void> _settle(WidgetTester t, [int n = 6]) async {
  for (var i = 0; i < n; i++) {
    await t.pump(const Duration(milliseconds: 100));
  }
}

/// Posune na tlačítko a klepne (obrazovka správy je delší než displej).
Future<void> _tap(WidgetTester t, Finder f) async {
  await t.ensureVisible(f);
  await t.pump();
  await t.tap(f);
  await _settle(t);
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

    Future<void> manage(WidgetTester t, {MySubscription? mine, SubOffer? offer, CryptoOptions? crypto, Object? fail}) async {
      // Vysoký displej: celý seznam je sestavený (`findsNothing` = opravdu není).
      await pumpV2(t, const SubscriptionManageScreen(), v2: v2, scaffold: false, reducedMotion: true, size: _tall,
          overrides: _ov(mine: mine, offer: offer, crypto: crypto, fail: fail));
      await _settle(t, 2);
    }

    testWidgets('$look: „Přejít na měsíční platbu“ jen s can_switch_monthly; potvrzení volá switch_monthly', (t) async {
      await manage(t, mine: _sub());
      expect(_k('sub-switch-monthly'), findsNothing);
      await t.pumpWidget(const SizedBox());

      final calls = <Map<String, dynamic>>[];
      SubscriptionApi.edgeHook = (fn, body) async {
        calls.add({'fn': fn, ...body});
        return const SubResult(success: false, error: 'already_monthly');
      };
      await manage(t, mine: _sub({'can_switch_monthly': true, 'free_cancel': true}));
      expect(_k('sub-free-cancel'), findsOneWidget);
      await _tap(t, _k('sub-switch-monthly'));
      expect(find.textContaining('29. 2. 2028'), findsWidgets); // od kdy se strhává
      expect(calls, isEmpty); // bez potvrzení se nic nevolá
      await t.tap(_k('sub-confirm-ok'));
      await _settle(t);
      expect(calls, hasLength(1));
      expect(calls.single['fn'], 'subscription-checkout');
      expect(calls.single['action'], 'switch_monthly');
      expect(calls.single['source'], isNotEmpty);
      // Zamítnutí = důvod + krok dál, ne slepá ulička.
      expect(_k('sub-refusal-already_monthly'), findsWidgets);
      expect(find.text('Zpět'), findsWidgets);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: po přechodu poznámka, tlačítko přechodu ani dalšího roku už není', (t) async {
      await manage(t, mine: _sub({'next_billing': 'monthly', 'next_pay_channel': 'card'}));
      expect(_k('sub-switched-note'), findsOneWidget);
      expect(_k('sub-switch-monthly'), findsNothing);
      expect(_k('sub-pay-next-year'), findsNothing);
    });

    testWidgets('$look: čekající platba — dokončit objednávku nebo koupit znovu', (t) async {
      await manage(t, mine: _sub({
        'status': 'pending',
        'open_orders': [
          {'order_id': 'o1', 'amount': 33000, 'payment_method': 'crypto', 'purpose': 'new'},
        ],
      }));
      expect(_k('sub-manage-pending'), findsOneWidget);
      expect(_k('sub-open-order-o1'), findsOneWidget);
      expect(_k('sub-pending-finish'), findsOneWidget);
      expect(_k('sub-autorenew'), findsNothing);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: bez předplatného — poslední skončené, pozdní platba, koupě jen při prodeji', (t) async {
      final none = MySubscription.fromJson({
        'has_subscription': false,
        'last': {'status': 'ended', 'plan_name': 'S', 'ended_at': '2027-05-10'},
      });
      await manage(t, mine: none);
      expect(_k('sub-manage-none'), findsOneWidget);
      expect(_k('sub-last-late'), findsOneWidget);
      expect(find.textContaining('10. 5. 2027'), findsOneWidget);
      expect(find.byType(SubPrimaryButton), findsOneWidget); // „Pořídit předplatné“
      await t.pumpWidget(const SizedBox());
      await manage(t, mine: none, offer: SubOffer.empty);
      expect(_k('sub-manage-none'), findsOneWidget);
      expect(find.byType(SubPrimaryButton), findsNothing); // prodej vypnutý → vstup do koupě není
    });

    testWidgets('$look: obnovené předplatné má hlášku (30 dnů)', (t) async {
      final now = DateTime.now();
      await manage(t, mine: _sub({'revived_at': subDay(now.subtract(const Duration(days: 3)))}));
      expect(_k('sub-manage-revived'), findsOneWidget);
      await t.pumpWidget(const SizedBox());
      await manage(t, mine: _sub({'revived_at': subDay(now.subtract(const Duration(days: 90)))}));
      expect(_k('sub-manage-revived'), findsNothing);
    });

    testWidgets('$look: zesplatnění = jedna úhrada zbytku; dluh = dlužná splátka', (t) async {
      await manage(t, mine: _sub({'status': 'defaulted', 'debt_open': 20000, 'overdue_since': '2027-06-01'}));
      expect(_k('sub-pay-rest'), findsOneWidget);
      expect(_k('sub-pay-due'), findsNothing);
      expect(_k('sub-pay-next-year'), findsNothing);
      await t.pumpWidget(const SizedBox());
      await manage(t, mine: _sub({'status': 'suspended', 'billing': 'monthly', 'pay_channel': 'card', 'debt_open': 2990}));
      expect(_k('sub-pay-due'), findsOneWidget);
      expect(_k('sub-pay-rest'), findsNothing);
    });

    testWidgets('$look: zbytek kartou jde cestou objednávky (pay accelerated card); starý server → zkusit jinak', (t) async {
      final calls = <Map<String, dynamic>>[];
      SubscriptionApi.edgeHook = (fn, body) async {
        calls.add(body);
        return const SubResult(success: false, error: 'no_card_subscription');
      };
      await manage(t, mine: _sub({'status': 'defaulted', 'debt_open': 20000}));
      await _tap(t, _k('sub-pay-rest'));
      expect(calls.single['action'], 'pay');
      expect(calls.single['purpose'], 'accelerated');
      expect(calls.single['pay_method'], 'card');
      expect(_k('sub-refusal-stripe_unavailable'), findsWidgets);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: další rok jen když se obnoví (renewal.will_renew)', (t) async {
      await manage(t, mine: _sub());
      expect(_k('sub-pay-next-year'), findsOneWidget);
      await t.pumpWidget(const SizedBox());
      await manage(t, mine: _sub({'auto_renew': false, 'renewal': {'will_renew': false}}));
      expect(_k('sub-pay-next-year'), findsNothing);
      await t.pumpWidget(const SizedBox());
      // Na kartě se strhne sám — jednorázově jen kryptem, když ho server nabízí.
      await manage(t, mine: _sub({'pay_channel': 'card'}));
      expect(_k('sub-pay-next-year'), findsNothing);
      await t.pumpWidget(const SizedBox());
      await manage(t, mine: _sub({'pay_channel': 'card'}), crypto: _crypto);
      expect(_k('sub-pay-next-year'), findsOneWidget);
    });

    testWidgets('$look: karta není připojená — upozornění a „Zadat kartu znovu“ (rebind_card)', (t) async {
      final monthly = {'billing': 'monthly', 'pay_channel': 'card', 'paid_until': '2027-05-31'};
      // Klíč chybí / false → nic nového, „Aktualizovat kartu“ zůstává.
      await manage(t, mine: _sub(monthly));
      expect(_k('sub-needs-card'), findsNothing);
      expect(_k('sub-update-card'), findsOneWidget);
      await t.pumpWidget(const SizedBox());
      await manage(t, mine: _sub({...monthly, 'needs_card': false}));
      expect(_k('sub-needs-card'), findsNothing);
      await t.pumpWidget(const SizedBox());

      final calls = <Map<String, dynamic>>[];
      var answer = const SubResult(success: false, error: 'card_active');
      SubscriptionApi.edgeHook = (fn, body) async {
        calls.add({'fn': fn, ...body});
        return answer;
      };
      var loads = 0;
      // S vnějším Scaffoldem jako v appce (obrazovka žije ve skořápce) — kvůli hlášce.
      await pumpV2(t, const SubscriptionManageScreen(), v2: v2, reducedMotion: true, size: _tall,
          overrides: [
            ..._ov(),
            mySubscriptionProvider.overrideWith((ref) async {
              loads++;
              return _sub({...monthly, 'needs_card': true});
            }),
          ]);
      await _settle(t, 2);
      expect(_k('sub-needs-card'), findsOneWidget);
      expect(find.textContaining('31. 5. 2027'), findsWidgets); // běží dál do zaplaceného data
      expect(_k('sub-update-card'), findsNothing);
      expect(loads, 1);

      // `card_active` = karta už zase je → jen načíst znovu, žádná chyba.
      await _tap(t, _k('sub-rebind-card'));
      expect(calls, hasLength(1));
      expect(calls.single['fn'], 'subscription-checkout');
      expect(calls.single['action'], 'rebind_card');
      expect(calls.single['locale'], 'cs');
      expect(calls.single['source'], isNotEmpty);
      expect(loads, 2);
      expect(find.byType(SubRefusalCard), findsNothing);
      await t.pump(const Duration(seconds: 4)); // hláška „karta je připojená“ zmizí

      // Starší server akci nezná → klidné „zkus později“ + Zkusit znovu.
      answer = const SubResult(success: false, error: 'unknown_action');
      await _tap(t, _k('sub-rebind-card'));
      expect(calls, hasLength(2));
      expect(_k('sub-refusal-rebind_later'), findsWidgets);
      answer = const SubResult(success: false, error: 'not_monthly');
      await t.tap(find.text('Zkusit znovu')); // krok v listu zamítnutí
      await _settle(t);
      expect(calls, hasLength(3));
      expect(_k('sub-refusal-not_monthly'), findsWidgets);
      expect(find.text('Zpět'), findsWidgets);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: upozornění na kartu se vejde ve všech 8 jazycích (úzký telefon)', (t) async {
      for (final lang in kV2Langs) {
        await pumpV2(t, const SubscriptionManageScreen(), v2: v2, lang: lang, scaffold: false, reducedMotion: true,
            size: const Size(320, 2600),
            overrides: _ov(mine: _sub({'billing': 'monthly', 'pay_channel': 'card', 'needs_card': true})));
        await _settle(t, 2);
        expect(_k('sub-needs-card'), findsOneWidget, reason: lang);
        expect(_k('sub-rebind-card'), findsOneWidget, reason: lang);
        expect(t.takeException(), isNull, reason: lang);
        await t.pumpWidget(const SizedBox());
      }
    });

    testWidgets('$look: chyba načtení má důvod a „Zkusit znovu“', (t) async {
      await manage(t, fail: StateError('síť'));
      expect(_k('sub-manage-error'), findsOneWidget);
      expect(find.byType(SubPrimaryButton), findsOneWidget); // „Zkusit znovu“
      expect(_k('sub-manage-status'), findsNothing);
    });

    testWidgets('$look: volba způsobu platby — karta, krypto, převod jen v appce, Zpět', (t) async {
      String? picked = '-';
      Future<void> open(bool card) async {
        await pumpV2(t, Builder(builder: (c) => TextButton(
            onPressed: () async => picked = await showSubMethodSheet(c, 2990, card: card),
            child: const Text('OPEN'))), v2: v2);
        await t.tap(find.text('OPEN'));
        await _settle(t);
      }

      await open(true);
      expect(_k('sub-method-sheet'), findsOneWidget);
      expect(_k('sub-method-card'), findsOneWidget);
      // Převod server pro appku nehlásí → řádek není (na web se neodchází).
      expect(_k('sub-method-bank'), findsNothing);
      await t.tap(_k('sub-method-crypto'));
      await _settle(t);
      expect(picked, 'crypto');
      await t.pumpWidget(const SizedBox());
      await t.pumpWidget(const SizedBox());
      await pumpV2(t, Builder(builder: (c) => TextButton(
          onPressed: () async => picked = await showSubMethodSheet(c, 2990, bank: true),
          child: const Text('OPEN'))), v2: v2);
      await t.tap(find.text('OPEN'));
      await _settle(t);
      await t.tap(_k('sub-method-bank'));
      await _settle(t);
      expect(picked, 'bank');
      await t.pumpWidget(const SizedBox());
      await open(false);
      expect(_k('sub-method-card'), findsNothing);
      await t.tap(find.text('Zpět'));
      await _settle(t);
      expect(picked, isNull);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: smazání účtu s předplatným → vysvětlení a správa předplatného', (t) async {
      await pumpV2(t, Builder(builder: (c) => TextButton(
          onPressed: () => subShowRefusal(c, const SubResult(success: false, error: 'active_subscription')),
          child: const Text('OPEN'))), v2: v2);
      await t.tap(find.text('OPEN'));
      await _settle(t);
      expect(_k('sub-refusal-active_subscription'), findsWidgets);
      expect(find.text('Spravovat předplatné'), findsOneWidget);
      expect(find.text('Zpět'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: koupě se ptá na datum narození, jen když v profilu chybí', (t) async {
      Future<void> checkout(Map<String, dynamic>? profile) async {
        await pumpV2(t, const SubscriptionCheckoutScreen(args: SubCheckoutArgs('s', 'annual')),
            v2: v2, scaffold: false, reducedMotion: true, size: _tall,
            overrides: [..._ov(), profileProvider.overrideWith((ref) async => profile)]);
        await _settle(t, 2);
      }

      await checkout({'id': 'u1', 'date_of_birth': null});
      expect(_k('sub-dob'), findsOneWidget);
      expect(_k('sub-dob-pick'), findsOneWidget);
      // Bez data narození tlačítko platby nečeká na klepnutí (souhlas nestačí).
      await _tap(t, _k('sub-consent-contract'));
      var called = false;
      SubscriptionApi.edgeHook = (fn, body) async {
        called = true;
        return SubResult.missing;
      };
      await t.tap(_k('sub-checkout-pay'), warnIfMissed: false);
      await _settle(t, 2);
      expect(called, isFalse);
      await t.pumpWidget(const SizedBox());
      await checkout({'id': 'u1', 'date_of_birth': '1990-01-01'});
      expect(_k('sub-dob'), findsNothing);
      await t.pumpWidget(const SizedBox());
      await checkout(null); // profil se nenačetl → rozhodne server
      expect(_k('sub-dob'), findsNothing);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: po potvrzení z předplatného nabídka doplatku dní navíc — jednou', (t) async {
      final wish = SubExtraWish(key: 'k', wantedEnd: DateTime(2027, 6, 9), extraDays: 2, extraPrice: 3000);
      late WidgetRef wref;
      await pumpV2(t, Consumer(builder: (c, ref, _) {
        wref = ref;
        return TextButton(onPressed: () => subOfferExtraAfter(c, ref, 'b1'), child: const Text('OPEN'));
      }), v2: v2);
      wref.read(subExtraAfterProvider.notifier).state = SubExtraAfter('b1', wish);
      await t.tap(find.text('OPEN'));
      await _settle(t);
      expect(_k('sub-extra-after'), findsOneWidget);
      expect(_k('sub-extra-after-pay'), findsOneWidget);
      expect(find.textContaining('9. 6. 2027'), findsWidgets);
      await t.tap(find.text('Teď ne'));
      await _settle(t);
      expect(wref.read(subExtraAfterProvider), isNull);
      await t.tap(find.text('OPEN'), warnIfMissed: false);
      await _settle(t);
      expect(_k('sub-extra-after'), findsNothing); // podruhé se neptá
      expect(t.takeException(), isNull);
    });
  }

  testWidgets('dvojí klepnutí: druhé volání serveru se zahodí, po doběhnutí jde akce znovu', (t) async {
    late WidgetRef wref;
    await pumpV2(t, Consumer(builder: (c, ref, _) {
      wref = ref;
      return Text(ref.watch(subBusyProvider) ? 'BUSY' : 'IDLE');
    }));
    final gate = Completer<String>();
    var runs = 0;
    final first = subOnce<String>(wref, () {
      runs++;
      return gate.future;
    });
    final second = await subOnce<String>(wref, () async {
      runs++;
      return 'x';
    });
    expect(second, isNull);
    expect(runs, 1);
    await t.pump();
    expect(find.text('BUSY'), findsOneWidget);
    gate.complete('ok');
    expect(await first, 'ok');
    await t.pump();
    expect(find.text('IDLE'), findsOneWidget);
    expect(await subOnce<String>(wref, () async => 'again'), 'again');
    // Chyba uprostřed akce zámek uvolní (nic neuvízne).
    await expectLater(subOnce<String>(wref, () async => throw StateError('x')), throwsStateError);
    expect(await subOnce<String>(wref, () async => 'po chybě'), 'po chybě');
  });
}
