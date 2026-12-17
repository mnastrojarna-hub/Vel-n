// Předplatné MotoGo24 — 2. vlna (P13 2026-12-14 + nálezy souladu R2): čisté
// funkce — nové klíče stavu, podmínky storna, volání serveru (akce, klíče),
// každý kód zamítnutí s důvodem a dalším krokem, krypto zrušení a odkazy.
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/core/i18n/translations.dart';
import 'package:motogo_app/features/payment/crypto/crypto_api.dart';
import 'package:motogo_app/features/payment/crypto/crypto_refund_note.dart';
import 'package:motogo_app/features/payment/payment_refusals.dart';
import 'package:motogo_app/features/payment/sub_change.dart';
import 'package:motogo_app/features/reservations/reservation_edit_price_calc.dart';
import 'package:motogo_app/features/subscription/booking/sub_booking.dart';
import 'package:motogo_app/features/subscription/sub_pay.dart';
import 'package:motogo_app/features/subscription/sub_pay_methods.dart';
import 'package:motogo_app/features/subscription/subscription_api.dart';
import 'package:motogo_app/features/subscription/subscription_manage_actions.dart';
import 'package:motogo_app/features/subscription/subscription_models.dart';
import 'package:motogo_app/features/subscription/subscription_refusal.dart';
import 'package:motogo_app/features/subscription/subscription_terms.dart';

import '../v2/support/fakes_reservations.dart';

const _langs = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'];

void main() {
  tearDown(() {
    SubscriptionApi.edgeHook = null;
    SubscriptionApi.rpcHook = null;
    CryptoApi.postHook = null;
  });

  group('get_my_subscription — nové klíče P13', () {
    test('free_cancel, can_switch_monthly, next_pay_channel, revived_at', () {
      final s = MySubscription.fromJson({
        'has_subscription': true, 'status': 'active', 'billing': 'annual', 'pay_channel': 'bank',
        'free_cancel': true, 'can_switch_monthly': true, 'next_billing': 'monthly', 'next_pay_channel': 'card',
        'revived_at': DateTime.now().subtract(const Duration(days: 3)).toIso8601String(),
        'renewal': {'will_renew': true},
      });
      expect(s.freeCancel, isTrue);
      expect(s.canSwitchMonthly, isTrue);
      expect(s.nextPayChannel, 'card');
      expect(s.switchedMonthly, isTrue);
      expect(s.revivedRecently(), isTrue);
      expect(s.willRenew, isTrue);
    });

    test('starší server bez klíčů = dnešní chování', () {
      final s = MySubscription.fromJson({'has_subscription': true, 'status': 'active', 'billing': 'annual'});
      expect(s.freeCancel, isFalse);
      expect(s.canSwitchMonthly, isFalse);
      expect(s.switchedMonthly, isFalse);
      expect(s.revivedRecently(), isFalse);
      expect(s.hasDebt, isFalse);
    });

    test('obnovení dávno / dluh / poslední skončené předplatné', () {
      final old = MySubscription.fromJson({
        'has_subscription': true, 'status': 'active',
        'revived_at': DateTime.now().subtract(const Duration(days: 90)).toIso8601String(),
      });
      expect(old.revivedRecently(), isFalse);
      expect(MySubscription.fromJson({'has_subscription': true, 'status': 'suspended', 'debt_open': 2990}).hasDebt, isTrue);
      final none = MySubscription.fromJson({
        'has_subscription': false,
        'last': {'status': 'ended', 'plan_name': 'S', 'ended_at': '2027-02-01'},
      });
      expect(none.has, isFalse);
      expect(none.lastPlanName, 'S');
      expect(none.lastEndedAt, DateTime(2027, 2, 1));
    });

    test('nabídka: storno zdarma, dokud ho server výslovně nevypne', () {
      expect(SubOffer.fromJson({'sales_open': true, 'plans': []}).freeCancel, isTrue);
      expect(SubOffer.fromJson({'sales_open': true, 'plans': [], 'free_cancel': false}).freeCancel, isFalse);
    });

    test('18 let ke dni koupě', () {
      final now = DateTime(2027, 6, 15);
      expect(subIsAdult(DateTime(2009, 6, 15), now), isTrue);
      expect(subIsAdult(DateTime(2009, 6, 16), now), isFalse);
      expect(subIsAdult(DateTime(1980, 1, 1), now), isTrue);
    });
  });

  group('get_booking_cancel_terms', () {
    test('odpověď serveru / nepoužitelná odpověď', () {
      final t = CancelTerms.fromJson(
          {'success': true, 'refund_pct': 100, 'free_cancel': true, 'reason': 'subscriber', 'refund_amount': 5400});
      expect(t!.refundPct, 100);
      expect(t.freeCancel, isTrue);
      expect(t.reason, 'subscriber');
      expect(t.refundAmount, 5400);
      expect(CancelTerms.fromJson({'success': false, 'error': 'not_found'}), isNull);
      expect(CancelTerms.fromJson({'success': true}), isNull);
      expect(CancelTerms.fromJson({'success': true, 'refund_pct': 140}), isNull);
      expect(CancelTerms.fromJson(null), isNull);
    });

    test('náhled storna a zkrácení: server, jinak dnešní výpočet', () {
      const free = CancelTerms(refundPct: 100, freeCancel: true, reason: 'subscriber');
      const bands = CancelTerms(refundPct: 50, refundAmount: 2700);
      expect(CancelTerms.cancelPct(null, 0), 0);
      expect(CancelTerms.cancelPct(free, 0), 100);
      expect(CancelTerms.cancelAmount(null, 1234, 5400), 1234);
      expect(CancelTerms.cancelAmount(free, 0, 5400), 5400);
      expect(CancelTerms.cancelAmount(bands, 0, 5400), 2700);
      // Zkrácení: 100 % jen při stornu zdarma, pásma počítá appka z nového začátku.
      expect(CancelTerms.shortenPct(free, 0), 100);
      expect(CancelTerms.shortenPct(bands, 0), 0);
      expect(CancelTerms.shortenPct(null, 50), 50);
    });

    test('EditPriceCalc: storno zdarma přebije pásma', () {
      final b = resv('s', status: 'upcoming', from: 1, to: 4, self: false);
      EditPriceCalc calc(int? pct) => EditPriceCalc(
            booking: b, newStart: b.startDate, newEnd: b.endDate, motoPrices: null, newMotoId: null,
            pickupDelivFee: 0, returnDelivFee: 0, selectedExtras: const {}, pickupMethod: 'branch',
            returnMethod: 'branch', pickupTime: '12:00', returnTime: '19:00', stornoOverride: pct,
          );
      expect(calc(100).stornoPercent, 100);
      expect(calc(null).stornoPercent, lessThanOrEqualTo(100));
    });

    test('RPC: název a parametr; chyba = null', () async {
      String? fn;
      Map<String, dynamic>? args;
      SubscriptionApi.rpcHook = (f, p) async {
        fn = f;
        args = p;
        return {'success': true, 'refund_pct': 100, 'free_cancel': true};
      };
      expect((await SubscriptionApi.cancelTerms('b1'))!.freeCancel, isTrue);
      expect(fn, 'get_booking_cancel_terms');
      expect(args, {'p_booking_id': 'b1'});
      SubscriptionApi.rpcHook = (f, p) async => throw Exception('PGRST202');
      expect(await SubscriptionApi.cancelTerms('b1'), isNull);
    });
  });

  group('edge subscription-checkout', () {
    late List<Map<String, dynamic>> sent;
    setUp(() {
      sent = [];
      SubscriptionApi.edgeHook = (fn, body) async {
        expect(fn, 'subscription-checkout');
        sent.add(body);
        return const SubResult(success: true, data: {'checkout_url': 'https://x'});
      };
    });

    test('switch_monthly: akce, jazyk, kanál', () async {
      await SubscriptionApi.switchMonthly(locale: 'de');
      expect(sent.single['action'], 'switch_monthly');
      expect(sent.single['locale'], 'de');
      expect(sent.single['source'], anyOf('app', 'app_ios'));
    });

    test('rebind_card (P13 FK1): akce, jazyk, kanál — nic dalšího', () async {
      await SubscriptionApi.rebindCard(locale: 'pl');
      expect(sent.single, {'action': 'rebind_card', 'locale': 'pl', 'source': sent.single['source']});
      expect(sent.single['source'], anyOf('app', 'app_ios'));
    });

    test('pay: účel + způsob platby vždy; krypto s mincí', () async {
      await SubscriptionApi.pay('accelerated', method: 'card', locale: 'cs');
      await SubscriptionApi.pay('renewal', method: 'crypto', asset: 'btc', locale: 'cs');
      expect(sent[0], containsPair('action', 'pay'));
      expect(sent[0], containsPair('purpose', 'accelerated'));
      expect(sent[0], containsPair('pay_method', 'card'));
      expect(sent[0].containsKey('asset'), isFalse);
      expect(sent[1], containsPair('pay_method', 'crypto'));
      expect(sent[1], containsPair('asset', 'btc'));
      expect(sent[1]['source'], isNotNull);
    });

    test('upgrade: způsob platby i u předplatného na kartě', () async {
      await SubscriptionApi.upgrade('m', method: 'crypto', asset: 'ltc', locale: 'cs');
      expect(sent.single, containsPair('action', 'upgrade'));
      expect(sent.single, containsPair('plan', 'm'));
      expect(sent.single, containsPair('pay_method', 'crypto'));
    });

    test('buy: klíče souhlasů contract / terms / early_start / monthly_card', () async {
      await SubscriptionApi.checkout(plan: 's', billing: 'monthly', payMethod: 'card', locale: 'cs', earlyStart: true);
      await SubscriptionApi.checkout(plan: 's', billing: 'annual', payMethod: 'card', locale: 'cs', earlyStart: false);
      expect(sent[0]['consents'], {'contract': true, 'terms': true, 'early_start': true, 'monthly_card': true});
      expect(sent[1]['consents'], {'contract': true, 'terms': true, 'early_start': false});
    });

    test('adresa platební stránky: checkout_url, pay_url i url', () {
      expect(subPayUrl(const SubResult(success: true, data: {'checkout_url': 'a'})), 'a');
      expect(subPayUrl(const SubResult(success: true, data: {'pay_url': 'b'})), 'b');
      expect(subPayUrl(const SubResult(success: true, data: {'url': 'c'})), 'c');
      expect(subPayUrl(const SubResult(success: true, data: {'checkout_url': '', 'pay_url': 'b'})), 'b');
      expect(subPayUrl(const SubResult(success: true)), isNull);
    });

    test('karta u dluhu na starším serveru: nothing_to_pay → důvod s dalším krokem', () {
      const r = SubResult(success: false, error: 'nothing_to_pay');
      expect(subCardFallback(r, 2990).error, 'stripe_unavailable');
      expect(subCardFallback(const SubResult(success: false, error: 'no_card_subscription'), 2990).error,
          'stripe_unavailable');
      expect(subCardFallback(r, 0).error, 'nothing_to_pay');
      expect(subCardFallback(const SubResult(success: true), 2990).success, isTrue);
      expect(subCardFallback(const SubResult(success: false, error: 'sub_payment_overdue'), 1).error,
          'sub_payment_overdue');
    });
  });

  group('karta není připojená (P13 FK1)', () {
    test('needs_card: jen výslovné true; chybí / false = dnešní chování', () {
      Map<String, dynamic> j(Object? v) => {'has_subscription': true, 'status': 'active', if (v != null) 'needs_card': v};
      expect(MySubscription.fromJson(j(true)).needsCard, isTrue);
      expect(MySubscription.fromJson(j(false)).needsCard, isFalse);
      expect(MySubscription.fromJson(j(null)).needsCard, isFalse);
      expect(MySubscription.fromJson(j('true')).needsCard, isFalse);
      expect(MySubscription.none.needsCard, isFalse);
    });

    test('odpověď rebind_card: card_active není chyba, starší server = zkus později', () {
      SubResult r(String e) => SubResult(success: false, error: e);
      expect(subRebindRefusal(const SubResult(success: true, data: {'checkout_url': 'https://s'})), isNull);
      expect(subRebindRefusal(r('card_active')), isNull);
      expect(subRebindRefusal(r('wrong_status'))!.error, 'rebind_wrong_status');
      expect(subRebindRefusal(r('not_monthly'))!.error, 'not_monthly');
      expect(subRebindRefusal(r('sub_none'))!.error, 'sub_none');
      expect(subRebindRefusal(SubResult.offline)!.error, 'network');
      // Starší edge (akci nezná), 404 i 503 bez těla → klidné „zkus později“.
      for (final old in [
        r('unknown_action'),
        SubscriptionApi.edgeResult(404, 'Not found'),
        SubscriptionApi.edgeResult(503, 'Service Unavailable'),
        SubscriptionApi.edgeResult(503, '{}'),
        SubscriptionApi.edgeResult(400, '{"error":"unknown_action"}'),
        r('internal_error'),
      ]) {
        expect(subRebindRefusal(old)!.error, 'rebind_later', reason: '${old.error}');
      }
      // Potíž na straně Stripe má vlastní text (platební stránka nejde otevřít).
      expect(subRebindRefusal(r('stripe_unavailable'))!.error, 'stripe_unavailable');
    });

    test('každé zamítnutí má vlastní důvod a krok dál v 8 jazycích', () {
      for (final l in _langs) {
        String tr(String k, Map<String, Object?> a) => AppTranslations.of(l).trArgs(k, a);
        final generic = subRefusal('whatever', tr: tr).why;
        final seen = <String>{};
        for (final c in const ['card_active', 'not_monthly', 'rebind_wrong_status', 'rebind_later']) {
          final i = subRefusal(c, tr: tr, where: SubWhere.edit);
          expect(i.why, isNot(generic), reason: '$l:$c');
          expect(i.why, isNot(startsWith('subWhy_')), reason: '$l:$c');
          expect(i.how, isNot(startsWith('subHow_')), reason: '$l:$c');
          expect(seen.add(i.why), isTrue, reason: '$l:$c');
          expect(i.next, c == 'rebind_later' ? [SubNext.retry] : [SubNext.manage]);
        }
        expect(subRefusal('sub_none', tr: tr, where: SubWhere.edit).next, contains(SubNext.buy));
        for (final k in const ['subNeedsCardTitle', 'subNeedsCardTextPlain', 'subRebindCard', 'subCardActive', 'subCardActiveNote']) {
          expect(AppTranslations.of(l).tr(k), isNot(k), reason: '$l:$k');
        }
        expect(AppTranslations.of(l).trArgs('subNeedsCardText', {'date': '31. 5. 2027'}), contains('31. 5. 2027'));
      }
    });
  });

  group('odpověď edge → výsledek', () {
    test('chybí funkce, ne-JSON, vypršelé přihlášení, kód chyby', () {
      expect(SubscriptionApi.edgeResult(404, 'Not found').error, 'unavailable');
      expect(SubscriptionApi.edgeResult(500, '<html>').error, 'unavailable');
      expect(SubscriptionApi.edgeResult(401, '{"message":"Invalid JWT"}').error, 'unauthenticated');
      expect(SubscriptionApi.edgeResult(401, 'x').error, 'unauthenticated');
      expect(SubscriptionApi.edgeResult(409, '{"success":false,"error":"already_monthly"}').error, 'already_monthly');
      expect(SubscriptionApi.edgeResult(400, '{"code":"invalid_input"}').error, 'invalid_input');
      expect(SubscriptionApi.edgeResult(500, '{}').error, 'unavailable');
      final ok = SubscriptionApi.edgeResult(200, '{"success":true,"checkout_url":"https://s"}');
      expect(ok.success, isTrue);
      expect(subPayUrl(ok), 'https://s');
      expect(SubscriptionApi.edgeResult(200, '{"url":"https://p"}').success, isTrue);
      expect(SubscriptionApi.edgeResult(200, '[1]').error, 'unavailable');
    });
  });

  group('zamítnutí — žádná slepá ulička', () {
    test('každý známý kód: důvod, rada a krok ve všech 8 jazycích', () {
      for (final l in _langs) {
        String tr(String k, Map<String, Object?> a) => AppTranslations.of(l).trArgs(k, a);
        for (final c in kSubKnownCodes) {
          for (final w in SubWhere.values) {
            final i = subRefusal(c, tr: tr, where: w, nextPossible: DateTime(2027, 5, 3));
            expect(i.why, isNot(startsWith('subWhy_')), reason: '$l:$c');
            expect(i.how, isNot(startsWith('subHow_')), reason: '$l:$c');
            expect(i.why.trim(), isNotEmpty, reason: '$l:$c');
            expect(i.next, isNotEmpty, reason: c);
            expect(i.why.contains('{') || i.how.contains('{'), isFalse, reason: '$l:$c');
          }
        }
      }
    });

    test('kódy přechodu na měsíční platbu, koupě a smazání účtu mají vlastní text', () {
      String tr(String k, Map<String, Object?> a) => AppTranslations.of('cs').trArgs(k, a);
      final generic = subRefusal('whatever', tr: tr).why;
      for (final c in const [
        'not_annual', 'already_monthly', 'wrong_status', 'sub_payment_overdue', 'sub_none', 'dob_required', 'underage',
        'already_subscribed', 'sold_out', 'blocked', 'plan_unavailable', 'monthly_card_only', 'consents_required',
        'invalid_input', 'already_started', 'not_upgrade', 'withdrawal_expired', 'bank_account_required', 'use_card',
        'no_debt', 'nothing_to_pay', 'no_card_subscription', 'stripe_subscription_missing', 'no_stripe_customer',
        'stripe_customer_failed', 'unauthenticated', 'swap_date_out_of_range', 'invalid_new_moto', 'moto_not_found',
        'not_applicable', 'crypto_unavailable', 'rate_stale', 'below_minimum', 'active_subscription', 'sub_not_revived',
      ]) {
        expect(subRefusal(c, tr: tr).why, isNot(generic), reason: c);
      }
      expect(subRefusal('not_annual', tr: tr).next, [SubNext.manage]);
      expect(subRefusal('active_subscription', tr: tr).next, [SubNext.manage]);
      expect(subRefusal('dob_required', tr: tr).next, [SubNext.profile]);
      expect(subRefusal('sub_not_revived', tr: tr, where: SubWhere.edit).next, [SubNext.buy, SubNext.newRegular]);
      expect(subRefusal('sub_not_revived', tr: tr).why, contains('vracíme'));
      expect(subRefusal('unauthenticated', tr: tr).next, [SubNext.retry, SubNext.profile]);
      // Neznámý kód: zkusit znovu, nebo web — nikdy jen „chyba“.
      expect(subRefusal('whatever', tr: tr).next, [SubNext.retry, SubNext.manage, SubNext.web]);
      expect(subRefusal('unavailable', tr: tr).next, [SubNext.retry, SubNext.web]);
    });

    test('přes limit při vytvoření: doplatit dny navíc je první krok', () {
      String tr(String k, Map<String, Object?> a) => AppTranslations.of('cs').trArgs(k, a);
      final i = subRefusal('sub_too_long', tr: tr, params: {'max_days': 3, 'extra_days': 2, 'extra_price': 3600});
      expect(i.next, [SubNext.payExtra, SubNext.shorten, SubNext.upgrade, SubNext.regular]);
      expect(subRefusal('sub_too_long', tr: tr, params: {'max_days': 3}).next.first, SubNext.shorten);
      expect(AppTranslations.of('cs').trArgs('subBtn_payExtra', {'xn': 2, 'xprice': '3 600 Kč'}),
          'Doplatit 2 dní navíc za 3 600 Kč');
    });

    test('platba: kód předplatného → důvod + návrat do úpravy, jiné kódy beze změny', () {
      final p = PaymentRefusals.subProblem('cs', 'sub_use_subscription_change', edit: true)!;
      expect(p.action, PayAction.reloadEdit);
      expect(p.message, contains('pravidla tarifu'));
      expect(PaymentRefusals.subProblem('cs', 'sub_moto_unavailable', edit: false)!.action, PayAction.editBooking);
      expect(PaymentRefusals.subProblem('cs', 'not_subscription', edit: true), isNotNull);
      expect(PaymentRefusals.subProblem('cs', 'amount_mismatch', edit: true), isNull);
      expect(PaymentRefusals.subProblem('cs', null, edit: true), isNull);
      for (final l in _langs) {
        expect(PaymentRefusals.subProblem(l, 'sub_no_payment_needed', edit: true)!.message, isNot(contains('subWhy_')));
      }
    });
  });

  group('výměna motorky a dny navíc', () {
    test('výpůjčka z předplatného posílá _sub_swap, běžná _swap', () {
      const c = {'p_new_moto_id': 'm2', 'p_swap_date': '2027-06-03', 'p_swap_time': '10:00', 'new_moto_name': 'X'};
      expect(swapChangePayload(c), {
        '_swap': {'m': 'm2', 'd': '2027-06-03', 't': '10:00'}
      });
      expect(swapChangePayload({...c, 'sub': true}), {
        '_sub_swap': {'m': 'm2', 'd': '2027-06-03', 't': '10:00'}
      });
      expect(kSubSwapKey, '_sub_swap');
    });

    test('přání doplatit dny navíc platí jen pro zkrácený termín z předplatného', () {
      final sub = MySubscription.fromJson({'has_subscription': true, 'status': 'active'});
      final w = SubExtraWish(key: 'k1', wantedEnd: DateTime(2027, 6, 7), extraDays: 2, extraPrice: 3600);
      final ok = SubBookingState(sub: sub, check: SubCheck.fromJson({'ok': true}), key: 'k1');
      expect(subExtraWishFor(ok, w), same(w));
      expect(subExtraWishFor(SubBookingState(sub: sub, check: SubCheck.fromJson({'ok': true}), key: 'k2'), w), isNull);
      expect(subExtraWishFor(SubBookingState(sub: sub, check: SubCheck.fromJson({'ok': true}), key: 'k1', optedOut: true), w),
          isNull);
      expect(subExtraWishFor(null, w), isNull);
      expect(SubExtraAfter('b1', w).editRoute, '/reservations/b1/edit?end=2027-06-07');
    });
  });

  group('krypto', () {
    test('zrušení jde přes edge crypto-payment {action: cancel}', () async {
      String? fn;
      Map<String, dynamic>? body;
      CryptoApi.postHook = (f, b) async {
        fn = f;
        body = b;
        return {'success': true, 'request_id': 'r1', 'status': 'cancelled'};
      };
      expect(await CryptoApi.cancel('r1'), isTrue);
      expect(fn, 'crypto-payment');
      expect(body, {'action': 'cancel', 'request_id': 'r1'});
    });

    test('zrušení: už není co rušit = hotovo; peníze dorazily / chyba = dál čeká', () async {
      Future<bool> run(Map<String, dynamic>? r) {
        CryptoApi.postHook = (f, b) async => r;
        return CryptoApi.cancel('r1');
      }

      expect(await run({'success': false, 'error': 'not_found'}), isTrue);
      expect(await run({'success': false, 'error': 'wrong_status', 'status': 'expired'}), isTrue);
      expect(await run({'success': false, 'error': 'wrong_status', 'status': 'detected'}), isFalse);
      expect(await run({'success': false, 'error': 'forbidden'}), isFalse);
      expect(await run(null), isFalse);
      CryptoApi.postHook = (f, b) async => throw Exception('offline');
      expect(await CryptoApi.cancel('r1'), isFalse);
    });

    test('odkaz na adresu vratky: www + jazyk jako e-mail ze serveru', () {
      expect('${cryptoRefundUri('abc', 'cs')}', 'https://www.motogo24.cz/vratka-krypto?t=abc');
      expect('${cryptoRefundUri('abc', 'en')}', 'https://www.motogo24.com/vratka-krypto?t=abc');
      expect('${cryptoRefundUri('abc', 'de')}', 'https://www.motogo24.com/vratka-krypto?t=abc&lang=de');
      expect('${cryptoRefundUri('a b', 'uk')}', contains('lang=uk'));
    });
  });

  test('překlady 2. vlny: klíče mimo předponu sub ve všech 8 jazycích, text vratky bez formuláře na webu', () {
    for (final l in _langs) {
      final m = translations[l]!;
      for (final k in const ['cryptoCancelFailTitle', 'cryptoCancelFail']) {
        expect(m[k], isNotNull, reason: '$l:$k');
      }
    }
    final w = translations['cs']!['subWithdrawCrypto']!;
    expect(w, contains('e-mailem'));
    expect(w.contains('na webu'), isFalse);
    expect(translations['en']!['subWithdrawCrypto'], contains('e-mail'));
  });
}
