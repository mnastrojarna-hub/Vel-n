// Předplatné — 6. kolo (migrace 20261215b8): výměna s doplatkem bez platby
// (`payment_required`), zkrácení bez vratky (`storno_reason: no_refund`) a
// důvod odmítnutí dopravy ještě před založením rezervace
// (`subscription_delivery_check`). Server bez b8 = dosavadní chování.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/features/booking/booking_models.dart';
import 'package:motogo_app/features/payment/payment_refusals.dart';
import 'package:motogo_app/features/subscription/booking/sub_booking.dart';
import 'package:motogo_app/features/subscription/booking/sub_booking_card.dart';
import 'package:motogo_app/features/subscription/sub_edit_lines.dart';
import 'package:motogo_app/features/subscription/subscription_api.dart';
import 'package:motogo_app/features/subscription/subscription_models.dart';
import 'package:motogo_app/features/subscription/subscription_provider.dart';

import '../v2/support/v2_harness.dart';

const _langs = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'];

MySubscription _mine() => MySubscription.fromJson({
      'has_subscription': true,
      'status': 'active',
      'plan_code': 'premium',
      'plan_name': 'PREMIUM',
      'params': {'delivery_km_rate': 12, 'delivery_base_fee': 1000},
    });

void main() {
  tearDown(() => SubscriptionApi.rpcHook = null);

  test('výměna: payment_required má větu s krokem k platbě v 8 jazycích', () {
    final key = PaymentRefusals.swapCodes['payment_required'];
    expect(key, 'pdSwapPayFirst');
    final seen = <String>{};
    for (final l in _langs) {
      final s = AppTranslations.of(l).tr(key!);
      expect(s, isNot(key), reason: l);
      expect(s, isNot(contains('{')), reason: l);
      seen.add(s);
    }
    expect(seen, hasLength(8));
    expect(AppTranslations.of('cs').tr(key!), allOf(contains('Nic jsme nestrhli'), contains('k platbě')));
  });

  test('úprava: no_refund jen u zkrácení, jinak dosavadní věta', () {
    const d = {'plan_name': 'START', 'storno_reason': 'no_refund'};
    for (final l in _langs) {
      final tr = AppTranslations.of(l);
      const q = SubResult(success: true, data: d);
      expect(subEditPriceLine(tr, q, shortening: true), tr.tr('subEdNoRefund'), reason: l);
      expect(tr.tr('subEdNoRefund'), isNot('subEdNoRefund'), reason: l);
      expect(subEditPriceLine(tr, q), tr.trArgs('subEdFreePlan', {'plan': 'START'}), reason: l);
      // Starší server (bez důvodu) i při zkrácení dosavadní věta.
      expect(subEditPriceLine(tr, const SubResult(success: true, data: {}), shortening: true), tr.tr('subEdFree'),
          reason: l);
      // Vratka má přednost před „nic se nevrací“.
      expect(
          subEditPriceLine(
              tr, const SubResult(success: true, data: {'refund_amount': 500, 'storno_pct': 50}), shortening: true),
          isNot(tr.tr('subEdNoRefund')),
          reason: l);
    }
  });

  group('doprava před založením rezervace', () {
    test('klíč: bez dopravy se server neptá; souřadnice jen strany na adresu', () {
      expect(subDeliveryCheckKey('m', pickup: false, ret: false, pLat: 49, pLng: 15), isNull);
      expect(subDeliveryCheckKey('m', pickup: true, ret: false, pLat: 49.5, pLng: 15.5, rLat: 1, rLng: 2),
          'm|1|0|49.5|15.5||');
    });

    test('RPC: odmítnutí, průchod, starší server', () async {
      Map<String, dynamic>? sent;
      SubscriptionApi.rpcHook = (fn, p) async {
        expect(fn, 'subscription_delivery_check');
        sent = p;
        return {
          'ok': false,
          'code': 'outside_cz',
          'delivery_refusal': 'outside_cz',
          'params': {'plan_name': 'PREMIUM', 'cz_only': true},
        };
      };
      final c = ProviderContainer();
      addTearDown(c.dispose);
      final r = await c.read(subDeliveryCheckProvider('m|1|0|49.5|15.5||').future);
      expect(r?.deliveryRefusal, 'outside_cz');
      expect(r?.params['plan_name'], 'PREMIUM');
      expect(sent, {'p_moto_id': 'm', 'p_pickup_delivery': true, 'p_return_delivery': false,
          'p_pickup_lat': 49.5, 'p_pickup_lng': 15.5});

      SubscriptionApi.rpcHook = (_, __) async => {'ok': true, 'delivery_refusal': null};
      expect(await SubscriptionApi.deliveryCheck(const {}), isNull);
      SubscriptionApi.rpcHook = (_, __) async => throw Exception('PGRST202 function not found');
      expect(await SubscriptionApi.deliveryCheck(const {}), isNull);
    });

    for (final v2 in [true, false]) {
      testWidgets('${v2 ? 'v2' : 'starý'}: formulář ukáže důvod a krok „na pobočce“', (t) async {
        BookingDraft draft = BookingDraft(pickupMethod: 'delivery');
        final st = SubBookingState(
            sub: _mine(),
            check: const SubCheck(ok: true, planName: 'PREMIUM'),
            key: 'm|a|b',
            delivery: const SubCheck(ok: false, deliveryRefusal: 'self_service_no_delivery'));
        await pumpV2(t,
            SingleChildScrollView(
                child: SubBookingCard(
                    draft: draft, onUpd: (f) => draft = f(draft), onOpenCalendar: () {}, onBack: () {})),
            v2: v2, reducedMotion: true, size: const Size(360, 1200),
            overrides: [bookingSubStateProvider.overrideWithValue(st)]);
        await t.pump(const Duration(milliseconds: 100));
        expect(find.byKey(const ValueKey('sub-refusal-self_service_no_delivery')), findsOneWidget);
        expect(find.text(AppTranslations.of('cs').tr('subWhy_self_service_no_delivery')), findsOneWidget);
        expect(t.takeException(), isNull);
      });

      testWidgets('${v2 ? 'v2' : 'starý'}: bez odpovědi serveru karta jako dřív', (t) async {
        final st = SubBookingState(sub: _mine(), check: const SubCheck(ok: true, planName: 'PREMIUM'), key: 'm|a|b');
        await pumpV2(t,
            SingleChildScrollView(
                child: SubBookingCard(
                    draft: BookingDraft(pickupMethod: 'delivery'),
                    onUpd: (_) {}, onOpenCalendar: () {}, onBack: () {})),
            v2: v2, reducedMotion: true, size: const Size(360, 1200),
            overrides: [bookingSubStateProvider.overrideWithValue(st)]);
        await t.pump(const Duration(milliseconds: 100));
        expect(find.text(AppTranslations.of('cs').trArgs('subBkCovered', {'plan': 'PREMIUM'})), findsOneWidget);
        expect(t.takeException(), isNull);
      });
    }
  });
}
