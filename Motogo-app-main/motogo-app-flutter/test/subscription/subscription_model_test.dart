// Předplatné MotoGo24 (P-5): čisté funkce — modely, hlášky zamítnutí,
// payload doplatku změny, sleva dopravy, výpočet úpravy a překlady.
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/core/i18n/translations.dart';
import 'package:motogo_app/features/payment/sub_change.dart';
import 'package:motogo_app/features/reservations/reservation_edit_price_calc.dart';
import 'package:motogo_app/features/subscription/res_sub_info.dart';
import 'package:motogo_app/features/subscription/subscription_models.dart';
import 'package:motogo_app/features/subscription/subscription_refusal.dart';

import '../v2/support/fakes_reservations.dart';

const _langs = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'];

/// Všechny kódy, které `subRefusal` zná (+ neznámý → unavailable).
const _codes = [
  'sub_pause', 'sub_pause_between', 'sub_max_future', 'sub_too_long', 'sub_branch',
  'sub_moto_unavailable', 'sub_conflict', 'sub_payment_overdue', 'sub_card_failed',
  'sub_not_started', 'sub_outside_validity', 'sub_none', 'sub_ended', 'sub_pending',
  'sub_license', 'self_service_no_delivery', 'outside_cz', 'payment_in_progress',
  'sales_closed', 'active_start_locked', 'active_moto_locked', 'active_pickup_time_locked',
  'sub_chain_locked', 'no_change', 'trailer_staffed_only', 'wrong_status', 'invalid_range',
  'sub_not_revived', 'sub_no_payment_needed', 'paid_mismatch', 'forbidden', 'not_found',
  'not_subscription', 'sub_two_steps', 'network', 'whatever_new',
];

void main() {
  group('MySubscription', () {
    test('bez předplatného / chyba = none', () {
      expect(MySubscription.fromJson(null).has, isFalse);
      expect(MySubscription.fromJson({'success': false}).has, isFalse);
      final n = MySubscription.fromJson({'has_subscription': false, 'sales_open': true});
      expect(n.has, isFalse);
      expect(n.salesOpen, isTrue);
    });

    test('benefits přebijí params, seznamy a termíny', () {
      final s = MySubscription.fromJson({
        'has_subscription': true,
        'status': 'active',
        'plan_code': 'm',
        'billing': 'annual',
        'params': {'max_rental_days': 4, 'delivery_km_rate': 40},
        'benefits': {'delivery_km_rate': 25, 'delivery_base_fee': 800},
        'next_possible_date': '2027-05-03',
        'can_change_next_plan': true,
        'withdrawal': {'until': '2027-01-01', 'can_withdraw': true},
        'bookings': [{'id': 'b1'}, 'x'],
        'open_orders': [{'purpose': 'renewal', 'amount': 1000}],
      });
      expect(s.isActive, isTrue);
      expect(s.isAnnual, isTrue);
      expect(s.planName, 'M');
      expect(s.maxRentalDays, 4);
      expect(s.deliveryKmRate, 25);
      expect(s.deliveryBaseFee, 800);
      expect(s.deliveryDiscount, isTrue);
      expect(s.nextPossible, DateTime(2027, 5, 3));
      expect(s.canChangeNextPlan, isTrue);
      expect(s.canWithdraw, isTrue);
      expect(s.bookings, hasLength(1));
      expect(s.openOrders.single['purpose'], 'renewal');
    });

    test('sleva dopravy jen u aktivního předplatného', () {
      final s = MySubscription.fromJson({
        'has_subscription': true, 'status': 'suspended', 'benefits': {'delivery_km_rate': 20},
      });
      expect(s.isSuspended, isTrue);
      expect(s.deliveryDiscount, isFalse);
    });
  });

  test('SubOffer: canBuy jen při otevřeném prodeji a volném tarifu', () {
    final o = SubOffer.fromJson({
      'sales_open': true,
      'plans': [
        {'code': 's', 'monthly_price': 2990, 'sold_out': true},
        {'code': 'm', 'monthly_price': 4990},
        {'name': 'bez kódu'},
      ],
    });
    expect(o.plans.map((p) => p.code), ['s', 'm']);
    expect(o.canBuy, isTrue);
    expect(SubOffer.fromJson({'sales_open': false, 'plans': o.plans}).canBuy, isFalse);
    expect(SubOffer.fromJson({'sales_open': true, 'plans': [{'code': 's', 'sold_out': true}]}).canBuy, isFalse);
  });

  test('subscriberDeliverySide: základ + (běžná − 1000) × sazba / 40', () {
    expect(subscriberDeliverySide(0, 20), 0);
    expect(subscriberDeliverySide(1000, 20), 1000);
    expect(subscriberDeliverySide(1800, 20), 1400);
    expect(subscriberDeliverySide(1800, 40), 1800);
    expect(subscriberDeliverySide(1800, 0, base: 800), 800);
  });

  test('ResSubInfo: bez sloupců null, výpůjčka z předplatného i jen sleva dopravy', () {
    expect(ResSubInfo.fromJson({'id': 'x'}), isNull);
    final c = ResSubInfo.fromJson({
      'subscription_id': 's1', 'subscription_list_price': 5400,
      'subscription_extra_days': 2, 'subscription_extra_paid': '1800',
    })!;
    expect(c.covered, isTrue);
    expect(c.listPrice, 5400);
    expect(c.extraDays, 2);
    expect(c.extraPaid, 1800);
    expect(c.deliveryDiscount, isFalse);
    final d = ResSubInfo.fromJson({'delivery_km_rate': 25, 'delivery_base_fee': 1000})!;
    expect(d.covered, isFalse);
    expect(d.deliveryDiscount, isTrue);
  });

  group('subRefusal', () {
    String tr(String k, Map<String, Object?> a) => AppTranslations.of('cs').trArgs(k, a);

    test('každý kód má PROČ, JAK a aspoň jeden další krok', () {
      for (final c in _codes) {
        for (final w in SubWhere.values) {
          final i = subRefusal(c, tr: tr, where: w, nextPossible: DateTime(2027, 5, 3));
          expect(i.why, isNot(startsWith('subWhy_')), reason: c);
          expect(i.how, isNot(startsWith('subHow_')), reason: c);
          expect(i.next, isNotEmpty, reason: c);
        }
      }
    });

    test('úprava vs. vytvoření a dvoukrokové uložení', () {
      expect(subRefusal('sub_too_long', tr: tr).next.first, SubNext.shorten);
      final e = subRefusal('sub_too_long', tr: tr, where: SubWhere.edit,
          params: {'extra_days': 2, 'extra_price': 1800}, money: (n) => '$n Kč');
      expect(e.next.first, SubNext.payExtra);
      expect(subRefusal('sub_pause', tr: tr, nextPossible: DateTime(2027, 5, 3)).next,
          [SubNext.bookFrom, SubNext.regular]);
      expect(subRefusal('sub_pause', tr: tr, where: SubWhere.edit, nextPossible: DateTime(2027, 5, 3)).next,
          [SubNext.otherDates, SubNext.newRegular]);
      expect(subRefusal('sub_two_steps', tr: tr, where: SubWhere.edit).next, [SubNext.datesFirst]);
      expect(subRefusal(null, tr: tr).code, 'unavailable');
      expect(subRefusal('sub_pause', tr: tr, nextPossible: DateTime(2027, 5, 3)).why, contains('3. 5. 2027'));
    });
  });

  group('doplatek změny z předplatného', () {
    test('pending + payload nesou jen nový stav, _base a new_total', () {
      final p = subChangePending(
        start: DateTime(2027, 6, 1), end: DateTime(2027, 6, 5), motoId: 'm2',
        oldTotal: 0, newTotal: 1800, extraDays: 2,
      );
      expect(isSubChange(p), isTrue);
      expect(isSubChange({'total_price': 1}), isFalse);
      expect(isSubChange(null), isFalse);
      final pay = subChangePayload(p)!;
      expect(pay['_sub_change'], {'s': '2027-06-01', 'e': '2027-06-05', 'm': 'm2'});
      expect(pay['_base'], {'p': 0});
      expect(pay['new_total'], 1800);
      expect(pay.containsKey('_sub_extra_days'), isFalse);
      expect(subChangePayload({'start_date': 'x'}), isNull);
    });
  });

  test('EditPriceCalc v režimu předplatného: částku dá server, výbava zdarma', () {
    final b = resv('s', status: 'upcoming', from: 10, to: 13, self: false);
    EditPriceCalc calc({bool sub = true, double net = 0}) => EditPriceCalc(
          booking: b,
          newStart: b.startDate,
          newEnd: b.endDate.add(const Duration(days: 2)),
          motoPrices: null,
          newMotoId: null,
          pickupDelivFee: 0,
          returnDelivFee: 0,
          selectedExtras: const {'spolujezdec'},
          pickupMethod: 'branch',
          returnMethod: 'branch',
          pickupTime: '12:00',
          returnTime: '19:00',
          subscription: sub,
          subQuoteNet: net,
        );
    final c = calc(net: 1800);
    expect(c.extrasTotal, 0);
    expect(c.rentalDiff, 1800);
    expect(c.newTotal, b.totalPrice + 1800);
    expect(calc(net: -900).newTotal, b.totalPrice - 900);
    expect(calc(net: -1e9).newTotal, 0);
    expect(calc(sub: false).extrasTotal, greaterThan(0));
  });

  test('překlady předplatného: stejné klíče a parametry v 8 jazycích, bez „klubu“ a kontaktů', () {
    final cs = translations['cs']!.keys.where((k) => k.startsWith('sub')).toSet();
    expect(cs.length, greaterThan(200));
    final ph = RegExp(r'\{(\w+)\}');
    Set<String> params(String s) => {for (final m in ph.allMatches(s)) m.group(1)!};
    for (final l in _langs) {
      final m = translations[l]!;
      for (final k in cs) {
        expect(m[k], isNotNull, reason: '$l:$k');
        expect(params(m[k]!), params(translations['cs']![k]!), reason: '$l:$k');
      }
    }
    for (final k in cs) {
      final v = translations['cs']![k]!.toLowerCase();
      expect(v.contains('klub') || v.contains('zavolej') || v.contains('napište'), isFalse, reason: k);
    }
    for (final n in SubNext.values) {
      expect(cs, contains('subBtn_${n.name}'));
    }
  });
}
