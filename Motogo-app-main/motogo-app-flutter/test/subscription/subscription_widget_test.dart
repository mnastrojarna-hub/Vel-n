// Předplatné MotoGo24 (P-5): obrazovky a vstupy v OBOU vzhledech (v2 i
// starý — kill-switch), ve všech 8 jazycích bez přetečení; vstup se
// neukáže, když prodej / předplatné nejsou.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/v2/motion/mg_motion.dart';
import 'package:motogo_app/features/subscription/subscription_home_entry.dart';
import 'package:motogo_app/features/subscription/subscription_manage_screen.dart';
import 'package:motogo_app/features/subscription/subscription_models.dart';
import 'package:motogo_app/features/subscription/subscription_offer_screen.dart';
import 'package:motogo_app/features/subscription/subscription_provider.dart';
import 'package:motogo_app/features/subscription/subscription_refusal.dart';
import 'package:motogo_app/features/subscription/subscription_refusal_view.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../v2/support/v2_harness.dart';

final _offer = SubOffer.fromJson({
  'sales_open': true,
  'plans': [
    {'code': 's', 'name': 'S', 'monthly_price': 2990, 'annual_price': 33000, 'max_rental_days': 3, 'pause_days': 7},
    {'code': 'm', 'name': 'M', 'monthly_price': 4990, 'annual_price': 55000, 'max_rental_days': 5, 'pause_days': 5},
    {'code': 'l', 'name': 'L', 'monthly_price': 7990, 'sold_out': true},
  ],
});

final _mine = MySubscription.fromJson({
  'has_subscription': true,
  'status': 'active',
  'plan_code': 's',
  'plan_name': 'S',
  'billing': 'monthly',
  'pay_channel': 'card',
  'monthly_price': 2990,
  'starts_at': '2027-03-01',
  'ends_at': '2028-02-29',
  'paid_until': '2027-05-31',
  'auto_renew': true,
  'can_upgrade': true,
  'withdrawal': {'until': '2027-03-15', 'can_withdraw': true},
  'next_possible_date': '2099-01-02',
  'usage': {'rides_period': 2, 'list_value_period': 9000},
});

List<Override> _ov({SubOffer? offer, MySubscription? mine}) => [
      subscriptionOfferProvider.overrideWith((ref) async => offer ?? SubOffer.empty),
      mySubscriptionProvider.overrideWith((ref) async => mine ?? MySubscription.none),
    ];

void main() {
  setUpAll(loadMontserrat);
  setUp(() {
    MgMotion.resetSession();
    SharedPreferences.setMockInitialValues({});
  });

  for (final v2 in [true, false]) {
    final look = v2 ? 'v2' : 'starý';
    final rowKey = v2 ? 'home-sub-row' : 'home-sub-row-old';
    Widget entry() => v2 ? const SubHomeEntryV2() : const SubHomeEntry();

    testWidgets('$look: vstup skrytý bez prodeje i bez předplatného', (t) async {
      await pumpV2(t, entry(), v2: v2, overrides: _ov(), reducedMotion: true);
      await t.pump(const Duration(milliseconds: 50));
      expect(find.byKey(ValueKey(rowKey)), findsNothing);
      await t.pumpWidget(const SizedBox()); // nový ProviderScope
      await pumpV2(t, entry(), v2: v2, reducedMotion: true,
          overrides: _ov(offer: SubOffer.fromJson({'sales_open': false, 'plans': [{'code': 's'}]})));
      await t.pump(const Duration(milliseconds: 50));
      expect(find.byKey(ValueKey(rowKey)), findsNothing);
    });

    testWidgets('$look: vstup pro nového zákazníka a pro předplatitele', (t) async {
      await pumpV2(t, entry(), v2: v2, overrides: _ov(offer: _offer), reducedMotion: true);
      await t.pump(const Duration(milliseconds: 50));
      expect(find.byKey(ValueKey(rowKey)), findsOneWidget);
      expect(find.text('Jezdi za jednu měsíční cenu'), findsOneWidget);
      await t.pumpWidget(const SizedBox());
      await pumpV2(t, entry(), v2: v2, overrides: _ov(offer: SubOffer.empty, mine: _mine), reducedMotion: true);
      await t.pump(const Duration(milliseconds: 50));
      expect(find.textContaining('Předplatné S'), findsOneWidget);
      expect(find.textContaining('2. 1. 2099'), findsOneWidget);
    });

    testWidgets('$look: karta zamítnutí — proč, jak dál, kroky a Zpět', (t) async {
      var tapped = '';
      await pumpV2(t, Builder(builder: (c) => SubRefusalCard.of(c,
          code: 'sub_payment_overdue',
          on: {SubNext.manage: () => tapped = 'manage', SubNext.regular: () => tapped = 'regular'},
          onBack: () => tapped = 'back',
          args: const {'price': '5 400 Kč'})), v2: v2);
      await t.pump();
      expect(find.byKey(const ValueKey('sub-refusal-sub_payment_overdue')), v2 ? findsOneWidget : findsAny);
      expect(find.textContaining('neuhrazené platbě'), findsOneWidget);
      await t.tap(find.text('Spravovat předplatné'));
      expect(tapped, 'manage');
      await t.tap(find.text('Zpět'));
      expect(tapped, 'back');
      expect(t.takeException(), isNull);
    });

    for (final lang in kV2Langs) {
      testWidgets('$look $lang: nabídka a správa bez přetečení', (t) async {
        await pumpV2(t, const SubscriptionOfferScreen(), v2: v2, lang: lang, scaffold: false,
            overrides: _ov(offer: _offer), reducedMotion: true);
        await t.pump(const Duration(milliseconds: 100));
        expect(t.takeException(), isNull);
        expect(find.byKey(const ValueKey('sub-choice-annual')), findsOneWidget);
        await t.pumpWidget(const SizedBox());
        await pumpV2(t, const SubscriptionManageScreen(), v2: v2, lang: lang, scaffold: false,
            overrides: _ov(offer: _offer, mine: _mine), reducedMotion: true);
        await t.pump(const Duration(milliseconds: 100));
        expect(t.takeException(), isNull);
        expect(find.byKey(const ValueKey('sub-manage-status')), findsOneWidget);
        expect(find.byKey(const ValueKey('sub-autorenew')), findsOneWidget);
      });
    }
  }
}
