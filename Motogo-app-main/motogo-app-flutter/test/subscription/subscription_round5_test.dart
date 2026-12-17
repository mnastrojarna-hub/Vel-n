// Předplatné — 5. kolo (migrace 20261215b7): rozpis ceny ze serveru podle
// `code` + `reason`, závazná cena dopravy, důvod storna u úpravy, fakta
// tarifu v odmítnutích. Všude platí: server bez b7 = dosavadní chování.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/currency.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/core/v2/motion/mg_motion.dart';
import 'package:motogo_app/features/booking/booking_models.dart';
import 'package:motogo_app/features/reservations/reservation_models.dart';
import 'package:motogo_app/features/reservations/v2/reservation_card_v2.dart';
import 'package:motogo_app/features/reservations/widgets/res_payment_details_tab.dart';
import 'package:motogo_app/features/reservations/widgets/reservation_card.dart';
import 'package:motogo_app/features/subscription/booking/sub_booking.dart';
import 'package:motogo_app/features/subscription/booking/sub_booking_card.dart';
import 'package:motogo_app/features/subscription/sub_edit_lines.dart';
import 'package:motogo_app/features/subscription/subscription_breakdown.dart';
import 'package:motogo_app/features/subscription/subscription_models.dart';
import 'package:motogo_app/features/subscription/subscription_provider.dart';
import 'package:motogo_app/features/subscription/subscription_refusal.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../v2/support/fakes_reservations.dart';
import '../v2/support/v2_harness.dart';

const _id = 'b1aaaaaa-1111-2222-3333-444455556666';
const _langs = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'];

/// Odpověď `get_subscription_booking_breakdown` se všemi řádky.
Map<String, dynamic> _bdJson() => {
      'ok': true,
      'plan_code': 'premium',
      'plan_name': 'PREMIUM',
      'limit_days': 5,
      'total': 4270,
      'lines': [
        {'code': 'rent', 'amount': 0, 'reason': 'subscription', 'list_price': 9000, 'days': 7, 'text_cs': 'Pronájem …'},
        {'code': 'gear', 'amount': 0, 'reason': 'subscription', 'text_cs': 'Výbava …'},
        {'code': 'extra_days', 'amount': 3000, 'days': 2, 'limit_days': 5, 'reason': 'over_limit', 'text_cs': 'Dny navíc …'},
        {'code': 'extra_days_waived', 'amount': 0, 'days': 1, 'limit_days': 5, 'reason': 'waived_by_staff', 'text_cs': 'x'},
        {'code': 'delivery', 'amount': 1240, 'km_rate': 12, 'base_fee': 1000, 'reason': 'tariff_rate', 'text_cs': 'x'},
        {'code': 'rounding', 'amount': 30, 'reason': 'card_rounding', 'text_cs': 'x'},
      ],
    };

MySubscription _mine({List<Map<String, dynamic>> bookings = const [], num rate = 12}) => MySubscription.fromJson({
      'has_subscription': true,
      'status': 'active',
      'plan_code': 'premium',
      'plan_name': 'PREMIUM',
      'params': {'delivery_km_rate': rate, 'delivery_base_fee': 1000},
      'bookings': bookings,
    });

Reservation _subRes() => Reservation.fromJson({
      'id': _id,
      'status': 'reserved',
      'payment_status': 'paid',
      'start_date': '2027-05-01',
      'end_date': '2027-05-07',
      'total_price': 4270,
      'subscription_id': 's1',
      'subscription_list_price': 9000,
      'subscription_extra_days': 3,
      'subscription_extra_waived': 1,
      'subscription_extra_paid': 3000,
      'delivery_km_rate': 12,
    });

void main() {
  setUpAll(loadMontserrat);
  setUp(() {
    MgMotion.resetSession();
    SharedPreferences.setMockInitialValues({});
  });

  group('rozpis ceny ze serveru', () {
    test('řádky podle code + reason v 8 jazycích; neznámý řádek = text_cs', () {
      final bd = SubBreakdown.fromJson(_bdJson())!;
      expect(bd.planName, 'PREMIUM');
      expect(bd.lines.map((l) => l.code), ['rent', 'gear', 'extra_days', 'extra_days_waived', 'delivery', 'rounding']);
      final perLang = <String>{};
      for (final l in _langs) {
        final tr = AppTranslations.of(l).trArgs;
        final texts = [for (final x in bd.lines) bd.text(x, tr, Money.czk)];
        for (final t in texts) {
          expect(t, isNot(startsWith('subBd_')), reason: l);
          expect(t, isNot(contains('{')), reason: l);
          expect(t, isNot('x'), reason: '$l: známý řádek se překládá, ne text_cs');
        }
        expect(texts[0], contains('PREMIUM'), reason: l);
        expect(texts[2], allOf(contains('PREMIUM'), contains('5'), contains('2')), reason: l);
        expect(texts[4], allOf(contains(Money.czk(12)), contains(Money.czk(1000))), reason: l);
        expect(perLang.add(texts.join('|')), isTrue, reason: l);
      }
      final cs = AppTranslations.of('cs').trArgs;
      expect(bd.text(bd.lines[0], cs, Money.czk), 'Pronájem motorky — zdarma v rámci předplatného PREMIUM');
      expect(bd.text(bd.lines[3], cs, Money.czk), contains('prominuto obsluhou, zdarma'));
      expect(bd.text(bd.lines[4], cs, Money.czk), contains('není součástí předplatného'));
      // Řádek / důvod, který appka nezná → česká věta serveru, nikdy klíč.
      const odd = SubBreakdownLine(code: 'fuel', reason: 'new_thing', textCs: 'Palivo — nová položka');
      expect(bd.text(odd, AppTranslations.of('de').trArgs, Money.czk), 'Palivo — nová položka');
      expect(bd.text(const SubBreakdownLine(code: 'fuel'), cs, Money.czk), 'fuel');
      // Úprava ceny bez dnů navíc má vlastní větu.
      const adj = SubBreakdownLine(code: 'extra_days', reason: 'over_limit', amount: -500, days: 0);
      expect(bd.text(adj, cs, Money.czk), 'Úprava ceny výpůjčky z předplatného');
    });

    test('starší server / chyba / není z předplatného → null (detail jako dřív)', () {
      expect(SubBreakdown.fromJson(null), isNull);
      expect(SubBreakdown.fromJson({'ok': false, 'code': 'not_subscription'}), isNull);
      expect(SubBreakdown.fromJson({'ok': true}), isNull);
      expect(SubBreakdown.fromJson({'lines': []}), isNull);
    });

    test('přehled předplatného nese rozpis a tarif rezervace', () {
      final m = _mine(bookings: [
        {'id': 'b1', 'breakdown': _bdJson()},
        {'id': 'b2'},
      ]);
      expect(subBreakdownFromMine(m, 'b1')!.planName, 'PREMIUM');
      expect(subBreakdownFromMine(m, 'b2'), isNull);
      expect(subBreakdownFromMine(m, 'zz'), isNull);
      expect(subBreakdownFromMine(null, 'b1'), isNull);
    });
  });

  group('cena dopravy ve formuláři', () {
    PriceBreakdown bd() => const PriceBreakdown(
        basePrice: 6000, extrasTotal: 0, pickupDeliveryFee: 1800, returnDeliveryFee: 1400, discountTotal: 0, total: 9200, days: 3);
    final st = SubBookingState(sub: _mine(), check: const SubCheck(ok: true, planName: 'PREMIUM'), key: 'k');

    test('závazná částka serveru má přednost před výpočtem v appce', () {
      final q = SubDeliveryQuote.fromJson({'ok': true, 'pickup': 1111, 'return': 999, 'amount': 2110})!;
      final shown = subDisplayBreakdown(bd(), st, quote: q);
      expect(shown.pickupDeliveryFee, 1111);
      expect(shown.returnDeliveryFee, 999);
      expect(shown.total, 2110);
      expect(shown.basePrice, 0);
    });

    test('bez odpovědi serveru platí dosavadní výpočet', () {
      final old = subDisplayBreakdown(bd(), st);
      expect(old.pickupDeliveryFee, subscriberDeliverySide(1800, 12, base: 1000));
      expect(old.returnDeliveryFee, subscriberDeliverySide(1400, 12, base: 1000));
      expect(SubDeliveryQuote.fromJson(null), isNull);
      expect(SubDeliveryQuote.fromJson({'ok': false, 'code': 'sub_not_active'}), isNull);
      expect(SubDeliveryQuote.fromJson({'ok': true}), isNull);
      // Tarif bez slevy na dopravu: částka serveru se nepoužije.
      final plain = SubBookingState(sub: _mine(rate: 40), check: const SubCheck(ok: true), key: 'k');
      expect(subDisplayBreakdown(bd(), plain, quote: const SubDeliveryQuote(1, 1)).pickupDeliveryFee, 1800);
    });

    test('kontrola nese delivery_refusal jen když ho server pošle', () {
      expect(SubCheck.fromJson({'ok': true}).deliveryRefusal, isNull);
      expect(SubCheck.fromJson({'ok': true, 'delivery_refusal': 'outside_cz'}).deliveryRefusal, 'outside_cz');
    });
  });

  group('úprava: proč doplatek / vratka / zdarma', () {
    test('s fakty serveru konkrétní věta, bez nich dosavadní — 8 jazyků', () {
      const extra = {'payment_required': true, 'extra_days': 3, 'extra_payable_days': 2, 'net_diff': 3000};
      const refund = {'refund_amount': 1500, 'storno_pct': 100};
      for (final l in _langs) {
        final tr = AppTranslations.of(l);
        String line(Map<String, dynamic> d) => subEditPriceLine(tr, SubResult(success: true, data: d));
        final withPlan = line({...extra, 'plan_name': 'START', 'limit_days': 3});
        expect(withPlan, allOf(contains('START'), contains('3'), contains(Money.czk(3000))), reason: l);
        expect(line(extra), tr.trArgs('subEdExtraDays', {'n': 2, 'price': Money.czk(3000)}), reason: l);
        expect(withPlan, isNot(line(extra)), reason: l);
        final free = line({...refund, 'storno_reason': 'free_cancel_not_picked_up', 'storno_free': true});
        final tier = line({...refund, 'storno_pct': 50, 'storno_reason': 'storno_tier'});
        final old = line(refund);
        expect({free, tier, old}, hasLength(3), reason: l);
        expect(old, tr.trArgs('subEdRefund', {'amount': Money.czk(1500), 'pct': 100}), reason: l);
        expect(line(const {}), tr.tr('subEdFree'), reason: l);
        expect(line(const {'plan_name': 'START', 'storno_reason': 'no_refund'}), contains('START'), reason: l);
        for (final t in [withPlan, free, tier, old]) {
          expect(t, isNot(contains('{')), reason: l);
          expect(t, isNot(startsWith('subEd')), reason: l);
        }
      }
      final cs = AppTranslations.of('cs');
      expect(
          subEditPriceLine(cs, const SubResult(success: true, data: {...refund, 'storno_reason': 'free_cancel_not_picked_up'})),
          contains('storno zdarma'));
    });
  });

  group('odmítnutí s fakty tarifu', () {
    test('čísla a data ze serveru jsou ve větě; bez nich věta jako dřív', () {
      for (final l in _langs) {
        final tr = AppTranslations.of(l).trArgs;
        String why(String c, Map<String, dynamic> p) => subRefusal(c, tr: tr, params: p, money: Money.czk).why;
        final pause = why('sub_pause', {'date': '2027-05-03', 'plan_name': 'START', 'pause_days': 7});
        expect(pause, allOf(contains('START'), contains('7')), reason: l);
        expect(pause, startsWith(why('sub_pause', {'date': '2027-05-03'})), reason: l);
        final fut = why('sub_max_future', {'plan_name': 'START', 'max_future': 2});
        expect(fut, allOf(contains('START'), contains('2')), reason: l);
        final due = why('sub_payment_overdue', {'overdue_since': '2027-04-10', 'debt_open': 2990, 'plan_name': 'START'});
        expect(due, allOf(contains('10. 4. 2027'), contains(Money.czk(2990))), reason: l);
        expect(why('sub_payment_overdue', {'debt_open': 0, 'overdue_since': '2027-04-10'}),
            why('sub_payment_overdue', const {}), reason: l);
        expect(why('sub_too_long', {'max_days': 3, 'plan_name': 'START'}), contains('START'), reason: l);
        for (final t in [pause, fut, due]) {
          expect(t, isNot(contains('{')), reason: l);
          expect(t, isNot(contains('subFact_')), reason: l);
        }
      }
      final cs = AppTranslations.of('cs').trArgs;
      // limit_days / valid_until / usable_from doplní stávající věty.
      expect(subRefusal('sub_too_long', tr: cs, params: {'limit_days': 4}).why, contains('4'));
      expect(subRefusal('sub_outside_validity', tr: cs, params: {'valid_until': '2028-02-29'}).why, contains('29. 2. 2028'));
      expect(subRefusal('sub_not_started', tr: cs, params: {'usable_from': '2027-03-15'}).why, contains('15. 3. 2027'));
      expect(subRefusal('sub_not_active', tr: cs).next, contains(SubNext.manage));
    });
  });

  for (final v2 in [true, false]) {
    final look = v2 ? 'v2' : 'starý';
    // Nový vzhled kreslí blok, starý sliver (jako v detailu rezervace).
    Widget detail(Reservation r) => v2
        ? SingleChildScrollView(child: ResPaymentDetailsTab(res: r))
        : CustomScrollView(slivers: [ResPaymentDetailsTab(res: r)]);

    testWidgets('$look: detail — rozpis ze serveru místo dosavadních řádků, v 8 jazycích', (t) async {
      final res = _subRes();
      expect(res.isSubscription, isTrue);
      for (final lang in kV2Langs) {
        final tr = AppTranslations.of(lang).trArgs;
        final bd = SubBreakdown.fromJson(_bdJson())!;
        await pumpV2(t, detail(res),
            v2: v2, lang: lang, reducedMotion: true, size: const Size(360, 2200), overrides: [
          ...resOverrides(),
          mySubscriptionProvider.overrideWith((ref) async => _mine()),
          paymentDetailsProvider.overrideWith((ref, id) async => const PaymentDetails({}, [])),
          subBookingBreakdownProvider.overrideWith((ref, id) async => bd),
        ]);
        for (var i = 0; i < 4; i++) {
          await t.pump(const Duration(milliseconds: 100));
        }
        for (final l in bd.lines) {
          expect(find.text(bd.text(l, tr, Money.czk)), findsOneWidget, reason: '$lang ${l.code}');
        }
        expect(find.textContaining(AppTranslations.of(lang).tr('subResCoveredLabel')), findsNothing, reason: lang);
        expect(t.takeException(), isNull, reason: lang);
        await t.pumpWidget(const SizedBox());
      }
    });

    testWidgets('$look: detail bez rozpisu (starší server) — řádky jako dřív', (t) async {
      await pumpV2(t, detail(_subRes()),
          v2: v2, reducedMotion: true, size: const Size(360, 2200), overrides: [
        ...resOverrides(),
        mySubscriptionProvider.overrideWith((ref) async => _mine()),
        paymentDetailsProvider.overrideWith((ref, id) async => const PaymentDetails({}, [])),
        subBookingBreakdownProvider.overrideWith((ref, id) async => null),
      ]);
      for (var i = 0; i < 4; i++) {
        await t.pump(const Duration(milliseconds: 100));
      }
      final tr = AppTranslations.of('cs');
      expect(find.textContaining(tr.tr('subResCoveredLabel')), findsOneWidget);
      expect(find.textContaining('zdarma v rámci předplatného'), findsOneWidget);
      expect(find.text(tr.tr('subResDeliveryRate')), findsOneWidget);
      expect(find.text(tr.tr('subResExtraDays')), findsOneWidget);
      expect(find.textContaining('Pronájem motorky —'), findsNothing);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: karta rezervace — název tarifu z přehledu, jinak „předplatné“', (t) async {
      final res = _subRes();
      Widget card() => v2
          ? ReservationCardV2(reservation: res, onTap: () {})
          : ReservationCard(reservation: res, onTap: () {});
      await pumpV2(t, SingleChildScrollView(child: card()), v2: v2, reducedMotion: true, size: const Size(360, 900), overrides: [
        ...resOverrides(),
        mySubscriptionProvider.overrideWith((ref) async => _mine(bookings: [
              {'id': _id, 'breakdown': _bdJson()},
            ])),
      ]);
      await t.pump(const Duration(milliseconds: 100));
      await t.pump(const Duration(milliseconds: 100));
      expect(find.textContaining('· PREMIUM'), findsOneWidget);
      expect(t.takeException(), isNull);
      await t.pumpWidget(const SizedBox());
      await pumpV2(t, SingleChildScrollView(child: card()), v2: v2, reducedMotion: true, size: const Size(360, 900), overrides: [
        ...resOverrides(),
        mySubscriptionProvider.overrideWith((ref) async => _mine()),
      ]);
      await t.pump(const Duration(milliseconds: 100));
      await t.pump(const Duration(milliseconds: 100));
      expect(find.textContaining('· ${AppTranslations.of('cs').tr('subResTag')}'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: formulář — server předem říká, proč přistavení neprojde', (t) async {
      final st = SubBookingState(
          sub: _mine(), check: const SubCheck(ok: true, planName: 'PREMIUM', deliveryRefusal: 'outside_cz'), key: 'm|a|b');
      await pumpV2(t,
          SingleChildScrollView(
              child: SubBookingCard(draft: BookingDraft(), onUpd: (_) {}, onOpenCalendar: () {}, onBack: () {})),
          v2: v2, reducedMotion: true, size: const Size(360, 1200),
          overrides: [bookingSubStateProvider.overrideWithValue(st)]);
      await t.pump(const Duration(milliseconds: 100));
      expect(find.byKey(const ValueKey('sub-refusal-outside_cz')), findsOneWidget);
      expect(find.text(AppTranslations.of('cs').tr('subWhy_outside_cz')), findsOneWidget);
      expect(t.takeException(), isNull);
    });
  }
}
