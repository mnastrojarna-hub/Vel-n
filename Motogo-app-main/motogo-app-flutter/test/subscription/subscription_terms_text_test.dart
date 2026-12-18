// Předplatné (zadání majitele 2026-12-17): čísla tarifů a podmínek z Velína
// v textech appky, správný popisek poboček tarifu, „nadcházející rezervace“
// ve správném tvaru a parametry nabídky s bezpečnými výchozími hodnotami.
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/core/v2/motion/mg_motion.dart';
import 'package:motogo_app/features/subscription/sub_terms_text.dart';
import 'package:motogo_app/features/subscription/subscription_models.dart';
import 'package:motogo_app/features/subscription/subscription_offer_screen.dart';
import 'package:motogo_app/features/subscription/subscription_provider.dart';
import 'package:motogo_app/features/subscription/subscription_refusal.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../v2/support/v2_harness.dart';

const _langs = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'];

/// Klíče, které dřív nesly čísla z Velína natvrdo.
const _paramKeys = [
  'subGood1', 'subFaqA5', 'subFaqA6', 'subFaqA8', 'subPrePayMonthly', 'subConsentEarly',
  'subConsentEarlyNote', 'subStartNowText', 'subWhy_withdrawal_expired', 'subHow_active_subscription',
  'subPreRenewCardDays', 'subPreRenewOtherDays', 'subPauseLate',
];

final _velin = SubOffer.fromJson({
  'sales_open': true,
  'period_months': 9,
  'withdrawal_days': 21,
  'late_cancel_hours': 72,
  'renewal_notice_days': [7, 45],
  'renewal_charge_days_before': 2,
  'cz_only': false,
  'self_service_delivery': true,
  'plans': [
    {'code': 'start', 'name': 'START', 'staffed_branches': false, 'delivery_base_fee': 800, 'max_future_bookings': 1},
    {'code': 'standard', 'name': 'STANDARD', 'staffed_branches': true, 'delivery_base_fee': 800, 'max_future_bookings': 4},
  ],
});

String _fill(String lang, String key, Map<String, Object?> a) => AppTranslations(lang).trArgs(key, a);

void main() {
  test('popisek poboček: staffed_branches true = všechny vč. obslužných, false = jen samoobslužné', () {
    expect(subBranchesKey(true), 'subBranchesAllInclStaffed');
    expect(subBranchesKey(false), 'subBranchesSelfOnly');
    expect(AppTranslations('cs').tr(subBranchesKey(true)), 'všechny pobočky (i s obsluhou)');
    expect(AppTranslations('cs').tr(subBranchesKey(false)), 'jen samoobslužné pobočky');
    for (final l in _langs) {
      final t = AppTranslations(l);
      for (final k in ['subBranchesAllInclStaffed', 'subBranchesSelfOnly']) {
        expect(t.tr(k), isNot(k), reason: '$l $k');
      }
    }
  });

  test('nové klíče nabídky: bez nich dnešní hodnoty, s nimi hodnoty z Velína', () {
    final d = SubOffer.fromJson({'sales_open': true, 'plans': []});
    expect([d.lateCancelHours, d.renewalChargeDaysBefore, d.overdueGraceDays, d.switchGraceDays], [48, 3, 3, 3]);
    expect(d.renewalNoticeDays, [30, 7]);
    expect(d.selfServiceDelivery, isFalse);
    final o = SubOffer.fromJson({
      'sales_open': true,
      'late_cancel_hours': '24',
      'self_service_delivery': true,
      'renewal_notice_days': [14, 'x', 2],
      'renewal_charge_days_before': 5,
      'overdue_grace_days': 6,
      'switch_grace_days': 7,
    });
    expect([o.lateCancelHours, o.renewalChargeDaysBefore, o.overdueGraceDays, o.switchGraceDays], [24, 5, 6, 7]);
    expect(o.renewalNoticeDays, [14, 2]);
    expect(o.selfServiceDelivery, isTrue);
  });

  test('čísla v textech jdou z nabídky (žádné natvrdo) ve všech 8 jazycích', () {
    for (final l in _langs) {
      final t = AppTranslations(l);
      final a = subTermArgs(offer: _velin, and: t.tr('subListAnd'), daysWord: t.daysWord);
      for (final k in _paramKeys) {
        final s = t.trArgs(k, a);
        expect(s, isNot(contains('{')), reason: '$l $k: $s');
        expect(RegExp(r'\b(12|14|15|48)\b').hasMatch(s), isFalse, reason: '$l $k: $s');
      }
      expect(t.trArgs('subFaqA6', a), allOf(contains('21'), contains('9')), reason: l);
      expect(t.trArgs('subFaqA8', a), contains('22'), reason: l);
      expect(t.trArgs('subPauseLate', a), contains('72'), reason: l);
      expect(t.trArgs('subPreRenewOtherDays', a), allOf(contains('45'), contains('7')), reason: l);
    }
    final cs = AppTranslations('cs');
    final a = subTermArgs(offer: _velin, and: cs.tr('subListAnd'), daysWord: cs.daysWord);
    expect(cs.trArgs('subPreRenewOtherDays', a), contains('45 a 7 dní předem'));
    expect(cs.trArgs('subPreRenewCardDays', a), contains('2 dny před koncem'));
    expect(cs.trArgs('subConsentEarlyNote', a), contains('22. den'));
  });

  test('bez načtené nabídky platí dnešní hodnoty', () {
    SubOffer.lastLoaded = null;
    final a = subTermArgs();
    expect([a['months'], a['wd'], a['wdNext'], a['hours'], a['notice'], a['chargeDays']], [12, 14, 15, 48, '30 a 7', '3']);
    final why = subRefusal('withdrawal_expired', tr: (k, x) => _fill('cs', k, x)).why;
    expect(why, contains('14denní'));
    SubOffer.lastLoaded = _velin;
    expect(subRefusal('withdrawal_expired', tr: (k, x) => _fill('cs', k, x)).why, contains('21denní'));
    expect(subRefusal('active_subscription', tr: (k, x) => _fill('en', k, x)).how, contains('21 days'));
    SubOffer.lastLoaded = null;
  });

  test('přistavení v častých dotazech podle nabídky', () {
    String money(num v) => '$v Kč';
    String tr(String k, Map<String, Object?> a) => _fill('cs', k, a);
    final a7 = subFaqAnswer(7, _velin, tr, subTermArgs(offer: _velin), money: money);
    expect(a7, contains('800 Kč'));
    expect(a7, isNot(contains('České republice')));
    expect(a7, isNot(contains('samoobslužných')));
    final def = SubOffer.fromJson({'sales_open': true, 'plans': [{'code': 'a'}]});
    final d7 = subFaqAnswer(7, def, tr, subTermArgs(offer: def), money: money);
    expect(d7, allOf(contains('jako u běžné rezervace'), contains('České republice'), contains('samoobslužných')));
  });

  test('nadcházející rezervace ve správném tvaru (1 / 2–4 / 5+)', () {
    expect([for (final n in [1, 2, 4, 5, 11, 22]) subPluralForm('cs', n)], ['one', 'few', 'few', 'many', 'many', 'many']);
    expect([for (final n in [1, 3, 12, 22, 25]) subPluralForm('pl', n)], ['one', 'few', 'many', 'few', 'many']);
    expect([for (final n in [1, 21, 11, 3, 5]) subPluralForm('uk', n)], ['one', 'one', 'many', 'few', 'many']);
    expect(subPluralForm('en', 1), 'one');
    expect(subPluralForm('de', 3), 'many');
    String cs(String k) => AppTranslations('cs').tr(k);
    expect(subUpcomingN('cs', 1, cs), '1 nadcházející rezervaci');
    expect(subUpcomingN('cs', 3, cs), '3 nadcházející rezervace');
    expect(subUpcomingN('cs', 5, cs), '5 nadcházejících rezervací');
    for (final n in [1, 3, 5]) {
      final why = subRefusal('sub_max_future',
          tr: (k, x) => _fill('cs', k, x), params: {'plan_name': 'START', 'max_future': n}).why;
      expect(why, contains('můžeš mít najednou až ${subUpcomingN('cs', n, cs)}.'), reason: why);
    }
    expect(AppTranslations('cs').tr('subParamFuture'), 'Nadcházejících rezervací najednou');
    for (final l in _langs) {
      final why = subRefusal('sub_max_future',
          tr: (k, x) => _fill(l, k, x), params: {'plan_name': 'START', 'max_future': 2}).why;
      expect(why, isNot(contains('{')), reason: l);
      expect(why, isNot(contains('subUpcomingN')), reason: l);
    }
  });

  for (final staffed in [true, false]) {
    testWidgets('karta tarifu: pobočky správně (staffed_branches=$staffed)', (t) async {
      MgMotion.resetSession();
      SharedPreferences.setMockInitialValues({});
      final offer = SubOffer.fromJson({
        'sales_open': true,
        'plans': [
          {'code': 'x', 'name': 'X', 'staffed_branches': staffed, 'max_future_bookings': 2},
        ],
      });
      await pumpV2(t, const SubscriptionOfferScreen(), v2: false, scaffold: false, reducedMotion: true, overrides: [
        subscriptionOfferProvider.overrideWith((ref) async => offer),
        mySubscriptionProvider.overrideWith((ref) async => MySubscription.none),
      ]);
      await t.pump(const Duration(milliseconds: 100));
      expect(t.takeException(), isNull);
      expect(find.text(staffed ? 'všechny pobočky (i s obsluhou)' : 'jen samoobslužné pobočky'), findsOneWidget);
      expect(find.text(staffed ? 'jen samoobslužné pobočky' : 'všechny pobočky (i s obsluhou)'), findsNothing);
      expect(find.text('Nadcházejících rezervací najednou'), findsOneWidget);
    });
  }
}
