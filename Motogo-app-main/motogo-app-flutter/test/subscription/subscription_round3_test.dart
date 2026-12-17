// Předplatné — 3. kolo (kontrakt P12c): skončené předplatné `last{revive,
// debt, open_orders, not_revived}`, odhad doplatku vyššího tarifu
// (`exact:false`), pozastaveno obsluhou, nové kódy serveru. Čisté testy.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/features/subscription/res_sub_info.dart';
import 'package:motogo_app/features/subscription/sub_pay_methods.dart';
import 'package:motogo_app/features/subscription/subscription_home_entry.dart';
import 'package:motogo_app/features/subscription/subscription_manage_actions.dart';
import 'package:motogo_app/features/subscription/subscription_manage_none.dart';
import 'package:motogo_app/features/subscription/subscription_models.dart';
import 'package:motogo_app/features/subscription/subscription_refusal.dart';
import 'package:motogo_app/features/subscription/subscription_routes.dart';

const _langs = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'];

MySubscription _none(Map<String, dynamic> last) => MySubscription.fromJson({
      'has_subscription': false,
      'sales_open': false,
      'last': {'status': 'ended', 'plan_code': 'm', 'plan_name': 'M', 'ended_at': '2027-05-10', ...last},
    });

void main() {
  group('get_my_subscription.last', () {
    test('revive: obnovit jde zaplacením (účel renewal)', () {
      final s = _none({
        'revive': {'purpose': 'renewal', 'plan_code': 'm', 'amount': 55000},
      });
      expect(s.has, isFalse);
      expect(s.last!.revive!.purpose, 'renewal');
      expect(s.last!.revive!.amount, 55000);
      expect(s.last!.revive!.planCode, 'm');
      expect(s.last!.actionable, isTrue);
      expect(s.lastPlanName, 'M');
      expect(s.lastEndedAt, DateTime(2027, 5, 10));
    });

    test('debt: úhrada dluh uzavře; s dluhem se obnovení nenabízí', () {
      final s = _none({
        'debt': {'purpose': 'accelerated', 'amount': '20000'},
        'revive': {'purpose': 'renewal', 'plan_code': 'm', 'amount': 55000},
      });
      expect(s.last!.debt!.purpose, 'accelerated');
      expect(s.last!.debt!.amount, 20000);
      expect(s.last!.revive, isNull);
      // Účel chybí → dlužné splátky.
      expect(_none({'debt': {'amount': 2990}}).last!.debt!.purpose, 'installments');
      // Nulová / chybějící částka = nic k úhradě.
      expect(_none({'debt': {'purpose': 'installments', 'amount': 0}}).last!.debt, isNull);
      expect(_none({'revive': {'purpose': 'renewal'}}).last!.revive, isNull);
    });

    test('open_orders: rozpracovaná objednávka jde dokončit i bez běžícího předplatného', () {
      final s = _none({
        'open_orders': [
          {'order_id': 'o9', 'order_number': 'OBJ-9', 'amount': 55000, 'payment_method': 'bank', 'purpose': 'renewal'},
        ],
      });
      expect(s.openOrders.single['order_id'], 'o9');
      expect(s.last!.openOrders, hasLength(1));
      expect(s.last!.actionable, isTrue);
    });

    test('not_revived: vratka pozdní platby s důvodem a stavem', () {
      final nr = _none({
        'not_revived': {'refund_amount': 55000, 'code': 'withdrawn', 'refund_status': 'sent', 'created_at': '2027-06-01T10:00:00Z'},
      }).last!.notRevived!;
      expect(nr.refundAmount, 55000);
      expect(nr.code, 'withdrawn');
      expect(nr.sent, isTrue);
      expect(nr.known, isTrue);
      final odd = _none({'not_revived': {'refund_amount': 100, 'code': 'sub_ended'}}).last!.notRevived!;
      expect(odd.known, isFalse);
      expect(odd.refundStatus, 'pending');
    });

    test('bez klíčů = dnešní chování (nic se nenabízí)', () {
      final s = _none(const {});
      expect(s.last!.actionable, isFalse);
      expect(s.openOrders, isEmpty);
      expect(MySubscription.none.last, isNull);
      expect(MySubscription.fromJson({'has_subscription': false}).last, isNull);
    });

    test('admin_suspended jen výslovné true', () {
      Map<String, dynamic> j(Object? v) =>
          {'has_subscription': true, 'status': 'suspended', if (v != null) 'admin_suspended': v};
      expect(MySubscription.fromJson(j(true)).adminSuspended, isTrue);
      expect(MySubscription.fromJson(j(false)).adminSuspended, isFalse);
      expect(MySubscription.fromJson(j(null)).adminSuspended, isFalse);
    });
  });

  group('vstup do správy při vypnutém prodeji', () {
    final tr = AppTranslations.of('cs');
    test('skončené předplatné s krokem → správa, bez nabídky koupě', () {
      for (final last in <Map<String, dynamic>>[
        {'revive': {'purpose': 'renewal', 'plan_code': 'm', 'amount': 55000}},
        {'debt': {'purpose': 'installments', 'amount': 2990}},
        {'open_orders': [{'order_id': 'o1', 'amount': 1}]},
        {'not_revived': {'refund_amount': 1, 'code': 'blocked'}},
      ]) {
        final e = subHomeEntry(tr, _none(last), SubOffer.empty)!;
        expect(e.route, kSubManageRoute, reason: '$last');
        expect(e.title, contains('M'));
        expect(e.sub, isNot(startsWith('subHome')));
      }
    });

    test('skončené předplatné bez kroku a bez prodeje → vstup není', () {
      expect(subHomeEntry(tr, _none(const {}), SubOffer.empty), isNull);
    });
  });

  group('vyšší tarif: odhad (exact:false)', () {
    test('přesná částka se dny; odhad bez dnů a s odkazem na platební stránku — 8 jazyků', () {
      const exact = SubResult(success: true, data: {'amount': 1234, 'days_left': 217, 'via': 'order', 'exact': true});
      const approx = SubResult(success: true, data: {'amount': 1234, 'days_left': 217, 'via': 'stripe', 'exact': false});
      const old = SubResult(success: true, data: {'amount': 1234, 'days_left': 217}); // starší server
      expect(subQuoteExact(exact), isTrue);
      expect(subQuoteExact(old), isTrue);
      expect(subQuoteExact(approx), isFalse);
      final texts = <String>{};
      for (final l in _langs) {
        final tr = AppTranslations.of(l);
        expect(subUpgradeBody(tr, exact), contains('217'), reason: l);
        expect(subUpgradeBody(tr, old), contains('217'), reason: l);
        final a = subUpgradeBody(tr, approx);
        expect(a, isNot(contains('217')), reason: l);
        expect(a, contains('1'), reason: l);
        expect(a, isNot(contains('{')), reason: l);
        expect(a, isNot(subUpgradeBody(tr, exact)), reason: l);
        texts.add(a);
      }
      expect(texts, hasLength(8));
      expect(subUpgradeBody(AppTranslations.of('cs'), approx), contains('přibližně'));
      expect(subUpgradeBody(AppTranslations.of('cs'), approx), contains('platební stránce'));
    });
  });

  test('rozpracovaná objednávka: úhrady i kartou, první koupě (annual) vlastní cestou', () {
    for (final p in ['renewal', 'accelerated', 'installments']) {
      expect(subOrderCardOk(p), isTrue, reason: p);
    }
    for (final p in ['annual', 'monthly', 'new', 'upgrade', '', null]) {
      expect(subOrderCardOk(p), isFalse, reason: '$p');
    }
  });

  group('dny navíc odpuštěné obsluhou (P12c §10)', () {
    test('suchý běh úpravy: k úhradě extra_payable_days, starší server extra_days', () {
      const now = SubResult(success: true, data: {'extra_days': 3, 'extra_waived': 2, 'extra_payable_days': 1, 'net_diff': 1800});
      const zero = SubResult(success: true, data: {'extra_days': 2, 'extra_waived': 2, 'extra_payable_days': 0});
      const old = SubResult(success: true, data: {'extra_days': 3, 'net_diff': 5400});
      expect(now.payableExtraDays, 1);
      expect(zero.payableExtraDays, 0);
      expect(old.payableExtraDays, 3);
      expect(const SubResult(success: true).payableExtraDays, 0);
    });

    test('úprava rezervace i detail berou jen dny k úhradě (pojistka zdroje)', () {
      final edit = File('lib/features/reservations/reservation_edit_sub.dart').readAsStringSync();
      expect(edit, isNot(contains("numOf('extra_days')")));
      expect(edit, contains('extraDays: q.payableExtraDays'));
      final line = File('lib/features/subscription/sub_edit_lines.dart').readAsStringSync();
      expect(line, contains('q.payableExtraDays'));
      expect(line, isNot(contains("numOf('extra_days')")));
      for (final f in ['v2/res_payment_details_v2.dart', 'widgets/res_payment_details_tab.dart']) {
        final src = File('lib/features/reservations/$f').readAsStringSync();
        expect(src, isNot(contains('sub!.extraDays')), reason: f);
        expect(src, contains('extraPaidDays'), reason: f);
      }
    });

    test('řádek rezervace: doplacené dny = všechny − odpuštěné', () {
      ResSubInfo r(Map<String, dynamic> m) => ResSubInfo.fromJson({'subscription_id': 's1', ...m})!;
      expect(r({'subscription_extra_days': 3, 'subscription_extra_waived': 2, 'subscription_extra_paid': 1800}).extraPaidDays, 1);
      expect(r({'subscription_extra_days': 2, 'subscription_extra_waived': 2}).extraPaidDays, 0);
      expect(r({'subscription_extra_days': 2}).extraPaidDays, 2); // sloupec ještě není
      expect(r({'subscription_extra_days': 1, 'subscription_extra_waived': 5}).extraPaidDays, 0);
      expect(r(const {}).extraPaidDays, 0);
    });
  });

  group('sub_not_revived — důvod serveru', () {
    test('každý důvod má vlastní větu a krok dál v 8 jazycích', () {
      for (final l in _langs) {
        final t = AppTranslations.of(l);
        String tr(String k, Map<String, Object?> a) => t.trArgs(k, a);
        final generic = subRefusal('sub_not_revived', tr: tr, where: SubWhere.edit);
        final seen = <String>{generic.why};
        for (final code in kSubNotRevivedReasons) {
          final i = subRefusal('sub_not_revived', tr: tr, params: {'reason': code}, where: SubWhere.edit);
          expect(i.why, isNot(startsWith('subWhy_')), reason: '$l:$code');
          expect(i.how, isNot(startsWith('subHow_')), reason: '$l:$code');
          expect(seen.add(i.why), isTrue, reason: '$l:$code má vlastní větu');
          expect(i.why, subNotRevivedWhy(t, code), reason: 'stejná věta jako na kartě vratky');
          expect(
              i.next,
              switch (code) {
                'other_subscription' => [SubNext.manage],
                'sales_closed' || 'blocked' || 'cancelled_by_staff' => [SubNext.newRegular],
                _ => [SubNext.buy, SubNext.newRegular],
              },
              reason: code);
        }
        // Neznámý důvod = obecná věta (nic neuvízne).
        expect(subRefusal('sub_not_revived', tr: tr, params: {'reason': 'x'}).why, generic.why);
        expect(subNotRevivedWhy(t, null), generic.why);
        expect(subNotRevivedWhy(t, 'sub_ended'), generic.why);
      }
    });
  });

  group('nové kódy serveru', () {
    String tr(String k, Map<String, Object?> a) => AppTranslations.of('cs').trArgs(k, a);
    test('vlastní věta + krok', () {
      final generic = subRefusal('whatever', tr: tr).why;
      const steps = {
        'already_annual': [SubNext.manage],
        'already_rejected': [SubNext.manage],
        'duplicate': [SubNext.manage],
        'amount_too_low': [SubNext.manage],
        'needs_card': [SubNext.manage],
        'auto_renew_off': [SubNext.manage],
        'upgrade_amount_mismatch': [SubNext.retry, SubNext.manage],
        'delivery_payment_required': [SubNext.myReservations],
      };
      final seen = <String>{};
      steps.forEach((code, next) {
        final i = subRefusal(code, tr: tr, where: SubWhere.edit);
        expect(i.why, isNot(generic), reason: code);
        expect(seen.add(i.why), isTrue, reason: code);
        expect(i.next, next, reason: code);
        expect(kSubKnownCodes, contains(code));
      });
    });

    test('záměrné aliasy', () {
      String why(String c) => subRefusal(c, tr: tr, where: SubWhere.edit).why;
      expect(why('other_subscription'), why('already_subscribed'));
      expect(why('plan_gone'), why('plan_unavailable'));
      expect(why('renewal_already_paid'), why('nothing_to_pay'));
      expect(why('no_debt'), why('nothing_to_pay'));
      expect(why('already_monthly'), why('not_annual'));
      expect(why('withdrawn'), subNotRevivedWhy(AppTranslations.of('cs'), 'withdrawn'));
      for (final c in const [
        'already_monthly', 'renewal_already_paid', 'no_debt', 'nothing_to_pay', 'payment_in_progress',
        'monthly_card_only', 'withdrawn', 'other_subscription', 'plan_gone', 'sales_closed', 'cancelled_by_staff', 'blocked',
      ]) {
        expect(kSubKnownCodes, contains(c));
      }
    });
  });
}
