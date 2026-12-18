// Předplatné — prémiové UI (majitel 2026-12-17): prodejní tlačítka vždy
// značkovou zelenou, „Co předplatné umí / Na co si dát pozor“ jen z hodnot
// serveru (chybějící hodnota = věta vynechána), výběr tarifu + pevné
// „Vybrat {tarif}“, čekající objednávka s „Dokončit platbu“ a zrušením jen
// když ho server nabízí, e-shop s předplatným vedle poukazu.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/currency.dart';
import 'package:motogo_app/core/i18n/translations.dart';
import 'package:motogo_app/core/v2/motion/mg_motion.dart';
import 'package:motogo_app/core/v2/rank/rank_tokens.dart';
import 'package:motogo_app/core/v2/widgets/mg_cta.dart';
import 'package:motogo_app/features/subscription/sub_info_text.dart';
import 'package:motogo_app/features/subscription/sub_pending.dart';
import 'package:motogo_app/features/subscription/sub_shop_tile.dart';
import 'package:motogo_app/features/subscription/sub_ui.dart';
import 'package:motogo_app/features/subscription/subscription_api.dart';
import 'package:motogo_app/features/subscription/subscription_models.dart';
import 'package:motogo_app/features/subscription/subscription_offer_screen.dart';
import 'package:motogo_app/features/subscription/subscription_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../v2/support/v2_harness.dart';

const _full = {
  'sales_open': true,
  'annual_discount_pct': 8,
  'period_months': 12,
  'withdrawal_days': 14,
  'cz_only': true,
  'late_cancel_hours': 36,
  'self_service_delivery': true,
  'renewal_notice_days': [21],
  'renewal_charge_days_before': 5,
  'overdue_grace_days': 4,
  'plans': [
    {'code': 'start', 'name': 'START', 'monthly_price': 4490, 'max_rental_days': 2, 'pause_days': 9, 'max_future_bookings': 2, 'staffed_branches': false, 'delivery_km_rate': 30},
    {'code': 'standard', 'name': 'STANDARD', 'monthly_price': 7790, 'annual_price': 86000, 'annual_saving': 7480, 'max_rental_days': 4, 'pause_days': 9, 'max_future_bookings': 3, 'staffed_branches': false, 'delivery_km_rate': 20},
  ],
};

String _cs(String k, [Map<String, Object?> a = const {}]) {
  var s = translations['cs']![k] ?? k;
  a.forEach((key, v) => s = s.replaceAll('{$key}', '$v'));
  return s;
}

String _days(int n) => n == 1 ? 'den' : (n >= 2 && n <= 4 ? 'dny' : 'dní');

List<String> _can(SubOffer o) => subCanLines(o,
    lang: 'cs', tr: _cs, plain: _cs, daysWord: _days, delivery: (p) => '${p.deliveryKmRate} Kč/km');
List<String> _cant(SubOffer o) => subCantLines(o, tr: _cs, plain: _cs, daysWord: _days);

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

  group('věty „umí / pozor“ z nabídky', () {
    test('čísla jdou ze serveru (Velín), ne z textu', () {
      final o = SubOffer.fromJson(_full);
      final can = _can(o).join('\n'), cant = _cant(o).join('\n');
      expect(can, contains('START 2 dny · STANDARD 4 dny'));
      expect(can, contains('START 9 dní · STANDARD 9 dní'));
      expect(can, contains('START 30 Kč/km · STANDARD 20 Kč/km'));
      expect(can, contains('Přistavit jde i motorku ze samoobslužné pobočky.'));
      expect(can, contains('o 8 % levněji'));
      expect(can, contains('pošleme 21 dní předem'));
      expect(can, contains('5 dní před koncem'));
      expect(can, contains('Do 14 dnů'));
      expect(cant, contains('méně než 36 h'));
      expect(cant, contains('máš 4 dny na nápravu'));
      expect(cant, contains('nesbírají věrnostní body'));
      expect(cant, contains('slevové kódy, dárkové poukazy'));
      expect(cant, contains('samotné výbavy ani pro náhradní motorku'));
    });

    test('hodnota, kterou server neposlal, větu vynechá (žádné výchozí číslo)', () {
      final o = SubOffer.fromJson({
        'sales_open': true,
        'plans': [
          {'code': 's', 'name': 'S', 'monthly_price': 1},
        ],
      });
      final all = [..._can(o), ..._cant(o)].join('\n');
      for (final gone in ['Jedna výpůjčka až na', 'pauza (', 'najednou nejvýš', 'Kč/km', 'levněji', 'Upozornění na obnovení',
        'strhneme další období', 'odstoupit', 'méně než', 'na nápravu', 'Závazek je', 'samoobslužné pobočky']) {
        expect(all, isNot(contains(gone)), reason: gone);
      }
      // Pravidla bez čísel zůstávají.
      expect(all, contains('nesbírají věrnostní body'));
      expect(all, contains('Měsíční platba jde jen kartou.'));
    });

    test('bez přistavení ze samoobsluhy a s kryptem', () {
      final o = SubOffer.fromJson({..._full, 'self_service_delivery': false});
      expect(_can(o).join(), contains(_cs('subFaqA7NoSelf')));
      final c = subCanLines(o, lang: 'cs', tr: _cs, plain: _cs, daysWord: _days, delivery: (p) => '', crypto: true);
      expect(c.join(), contains('kryptoměnou'));
    });
  });

  testWidgets('prodejní tlačítko = značková zelená i při ranku 1; nedostupné na světlé ploše vidět', (t) async {
    await pumpV2(t, Column(children: [
      SubPrimaryButton(key: const ValueKey('a'), label: 'Vybrat', onTap: () {}),
      const SubPrimaryButton(key: ValueKey('b'), label: 'Zaplatit', onTap: null),
    ]), rank: RankTokens.forLevel(1), reducedMotion: true);
    final cta = t.widget<MgCta>(find.descendant(of: _k('a'), matching: find.byType(MgCta)));
    expect(cta.rank, same(RankTokens.brand));
    expect(find.descendant(of: _k('b'), matching: find.byType(MgCta)), findsNothing);
    expect(find.text('ZAPLATIT'), findsOneWidget);
  });

  testWidgets('nabídka: předvybraný STANDARD, klepnutí vybere START, dok nese vybraný tarif', (t) async {
    final offer = SubOffer.fromJson(_full);
    await pumpV2(t, const SubscriptionOfferScreen(), scaffold: false, reducedMotion: true, size: const Size(390, 900), overrides: [
      subscriptionOfferProvider.overrideWith((ref) async => offer),
      mySubscriptionProvider.overrideWith((ref) async => MySubscription.none),
    ]);
    await t.pump(const Duration(milliseconds: 200));
    expect(t.takeException(), isNull);
    expect(find.textContaining('VYBRAT STANDARD'), findsOneWidget);
    await t.ensureVisible(_k('sub-plan-start'));
    await t.tap(_k('sub-plan-start'));
    await t.pump(const Duration(milliseconds: 300));
    expect(find.textContaining('VYBRAT START'), findsOneWidget);
    expect(_k('sub-info-can'), findsOneWidget);
    expect(_k('sub-info-cant'), findsOneWidget);
    expect(_k('sub-compare'), findsOneWidget);
  });

  testWidgets('čekající objednávka: zrušit jen při can_cancel_pending → edge cancel_pending a stav znovu', (t) async {
    final offer = SubOffer.fromJson(_full);
    MySubscription pending(bool can) => MySubscription.fromJson({
          'has_subscription': true,
          'id': 'sub-1',
          'status': 'pending',
          'plan_code': 'standard',
          'plan_name': 'STANDARD',
          'monthly_price': 7790,
          'can_cancel_pending': can,
        });
    await pumpV2(t, SubManagePending(s: pending(false), offer: offer), reducedMotion: true);
    expect(_k('sub-pending-cancel'), findsNothing);
    expect(find.text('DOKONČIT PLATBU'), findsOneWidget);
    await t.pumpWidget(const SizedBox());

    final calls = <String>[];
    SubscriptionApi.edgeHook = (fn, body) async {
      calls.add('$fn ${body['action']} ${body['subscription_id']}');
      return const SubResult(success: true, data: {'success': true, 'cancelled': true});
    };
    await pumpV2(t, SubManagePending(s: pending(true), offer: offer), reducedMotion: true);
    await t.tap(_k('sub-pending-cancel'));
    await t.pumpAndSettle();
    await t.tap(_k('sub-pending-cancel-ok'));
    await t.pump(const Duration(milliseconds: 100));
    expect(calls, ['subscription-checkout cancel_pending sub-1']);
    expect(find.textContaining('Objednávka je zrušená'), findsOneWidget);
    await t.pump(const Duration(seconds: 4));
  });

  testWidgets('e-shop: dlaždice předplatného jen když je vstup povolený', (t) async {
    await pumpV2(t, const SubShopTileV2(), reducedMotion: true, overrides: [
      subscriptionOfferProvider.overrideWith((ref) async => SubOffer.fromJson({..._full, 'sales_open': false})),
      mySubscriptionProvider.overrideWith((ref) async => MySubscription.none),
    ]);
    await t.pump(const Duration(milliseconds: 50));
    expect(_k('shop-v2-sub'), findsNothing);
    await t.pumpWidget(const SizedBox());
    await pumpV2(t, const SubShopTileV2(), reducedMotion: true, overrides: [
      subscriptionOfferProvider.overrideWith((ref) async => SubOffer.fromJson(_full)),
      mySubscriptionProvider.overrideWith((ref) async => MySubscription.none),
    ]);
    await t.pump(const Duration(milliseconds: 50));
    expect(_k('shop-v2-sub'), findsOneWidget);
    expect(find.text('VYBRAT TARIF'), findsOneWidget);
    expect(find.text('od ${Money.czk(4490)} měsíčně'), findsOneWidget);
    expect(t.widget<MgCta>(_k('shop-v2-sub-cta')).rank, same(RankTokens.brand));
  });
}
