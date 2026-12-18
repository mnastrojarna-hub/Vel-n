// Předplatné (zadání majitele 2026-12-17): smluvní strana při koupi jako
// u nájemní smlouvy (údaje z profilu, chybějící blokují koupi), smlouva
// o předplatném / dodatek v Dokumentech pod vlastním názvem a kanál pro
// AI agenta (platforma, verze, výbava).
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/core/v2/motion/mg_motion.dart';
import 'package:motogo_app/features/auth/auth_provider.dart' show profileProvider;
import 'package:motogo_app/features/documents/document_models.dart';
import 'package:motogo_app/features/messages/ai_agent_screen.dart';
import 'package:motogo_app/features/subscription/sub_identity.dart';
import 'package:motogo_app/features/subscription/subscription_api.dart';
import 'package:motogo_app/features/subscription/subscription_checkout_screen.dart';
import 'package:motogo_app/features/subscription/subscription_models.dart';
import 'package:motogo_app/features/subscription/subscription_offer_screen.dart';
import 'package:motogo_app/features/subscription/subscription_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../v2/support/v2_harness.dart';

const _langs = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'];

final _full = <String, dynamic>{
  'id': 'u1',
  'full_name': 'Jan Novák',
  'date_of_birth': '1990-01-01',
  'phone': '+420 774 256 271',
  'email': 'jan@example.com',
  'street': 'Mezná 9',
  'city': 'Pelhřimov',
  'zip': '393 01',
  'id_number': '123456789',
  'license_number': 'EF123456',
  'license_expiry': '2035-05-01',
  'license_group': ['B', 'A2'],
};

final _offer = SubOffer.fromJson({
  'sales_open': true,
  'plans': [
    {'code': 's', 'name': 'S', 'monthly_price': 2990, 'annual_price': 33000},
  ],
});

Finder _k(String key) => find.byKey(ValueKey(key));

void main() {
  group('údaje smluvní strany', () {
    final now = DateTime(2026, 12, 17);
    test('úplný profil projde, skupina A2 se vybere i vedle B', () {
      expect(subIdentityProblems(_full, now: now), isEmpty);
      expect(subLicenceGroup(_full), 'A2');
      expect(subLicenceGroup({'license_group': '{B,AM}'}), 'AM');
    });
    test('chybějící a neplatné údaje jako u webu', () {
      expect(subIdentityProblems({}, now: now), [
        'fullNameLabel', 'phone', 'streetShort', 'city', 'zip', 'idNumberFull', 'licenseNumberFull',
        'licenseExpiry', 'licenseCategory',
      ]);
      final bad = {
        ..._full,
        'full_name': '12',
        'phone': '12345',
        'id_number': 'AB1',
        'license_number': '12••••',
        'license_expiry': '2026-12-16',
        'license_group': ['C'],
      };
      expect(subIdentityProblems(bad, now: now),
          ['fullNameLabel', 'phone', 'idNumberFull', 'licenseNumberFull', 'licenseExpiry', 'licenseCategory']);
      expect(subIdentityProblems({..._full, 'license_expiry': '2026-12-17'}, now: now), isEmpty);
    });
    test('texty karty ve všech 8 jazycích', () {
      for (final l in _langs) {
        final t = AppTranslations(l);
        for (final k in ['subIdTitle', 'subIdHelp', 'subIdMissing', 'subIdFix', 'subIdEdit',
          'docSubscriptionContract', 'docSubscriptionAmendment', 'docGearRentalContract']) {
          expect(t.tr(k), isNot(k), reason: '$l $k');
        }
      }
    });
  });

  test('smlouva o předplatném / dodatek / nájem výbavy mají vlastní nadpis', () {
    UserDocument d(String? kind) => UserDocument(id: 'x', type: 'contract', createdAt: DateTime(2026), kind: kind);
    expect(d(null).typeKey, 'rentalContract');
    expect(d('rental_contract').typeKey, 'rentalContract');
    expect(d('subscription_contract').typeKey, 'docSubscriptionContract');
    expect(d('subscription_contract_annual').typeKey, 'docSubscriptionContract');
    expect(d('subscription_amendment').typeKey, 'docSubscriptionAmendment');
    expect(d('gear_rental_contract').typeKey, 'docGearRentalContract');
  });

  test('AI agent: platforma z běžícího zařízení, verze bez pluginu „unknown“', () async {
    debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
    expect(aiAgentPlatform(), 'ios');
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    expect(aiAgentPlatform(), 'android');
    debugDefaultTargetPlatformOverride = null;
    expect(await aiAgentAppVersion(), isNotEmpty);
  });

  group('objednávka', () {
    setUpAll(loadMontserrat);
    setUp(() {
      MgMotion.resetSession();
      SharedPreferences.setMockInitialValues({});
    });
    tearDown(() => SubscriptionApi.edgeHook = null);

    for (final v2 in [true, false]) {
      testWidgets('${v2 ? 'v2' : 'starý'}: chybějící údaje smluvní strany blokují koupi, úplné ne', (t) async {
        Future<void> checkout(Map<String, dynamic>? profile) async {
          await pumpV2(t, const SubscriptionCheckoutScreen(args: SubCheckoutArgs('s', 'annual')),
              v2: v2, scaffold: false, reducedMotion: true, size: const Size(360, 3200), overrides: [
            subscriptionOfferProvider.overrideWith((ref) async => _offer),
            mySubscriptionProvider.overrideWith((ref) async => MySubscription.none),
            profileProvider.overrideWith((ref) async => profile),
          ]);
          for (var i = 0; i < 3; i++) {
            await t.pump(const Duration(milliseconds: 100));
          }
        }

        var called = 0;
        SubscriptionApi.edgeHook = (fn, body) async {
          called++;
          return SubResult.missing;
        };
        await checkout({..._full, 'id_number': '', 'license_expiry': null});
        expect(_k('sub-identity'), findsOneWidget);
        expect(_k('sub-identity-missing'), findsOneWidget);
        await t.ensureVisible(_k('sub-consent-contract'));
        await t.tap(_k('sub-consent-contract'));
        await t.pump();
        await t.tap(_k('sub-checkout-pay'), warnIfMissed: false);
        await t.pump(const Duration(milliseconds: 300));
        expect(called, 0);

        await t.pumpWidget(const SizedBox());
        await checkout(_full);
        expect(_k('sub-identity'), findsOneWidget);
        expect(_k('sub-identity-missing'), findsNothing);
        expect(find.text('Jan Novák'), findsOneWidget);
        await t.ensureVisible(_k('sub-consent-contract'));
        await t.tap(_k('sub-consent-contract'));
        await t.pump();
        await t.tap(_k('sub-checkout-pay'), warnIfMissed: false);
        for (var i = 0; i < 5; i++) {
          await t.pump(const Duration(milliseconds: 100));
        }
        expect(called, 1);
        expect(t.takeException(), isNull);
      });
    }
  });
}
