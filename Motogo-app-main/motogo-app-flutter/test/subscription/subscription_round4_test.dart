// Předplatné — 4. kolo (zadání majitele 2026-12-17): u každé ceny
// předplatitele stojí důvod — „zdarma v rámci předplatného {tarif}“,
// přistavení „sazbou tarifu“. Oba vzhledy, 8 jazyků.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/booking_form_price_section.dart';
import 'package:motogo_app/core/currency.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/core/v2/motion/mg_motion.dart';
import 'package:motogo_app/features/booking/booking_models.dart';
import 'package:motogo_app/features/booking/widgets/price_summary.dart';
import 'package:motogo_app/features/subscription/booking/sub_booking.dart';
import 'package:motogo_app/features/subscription/booking/sub_price_labels.dart';
import 'package:motogo_app/features/subscription/res_sub_info.dart';
import 'package:motogo_app/features/subscription/subscription_models.dart';
import 'package:motogo_app/features/subscription/subscription_refusal.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../v2/support/v2_harness.dart';

const _langs = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'];

MySubscription _sub({num rate = 12}) => MySubscription.fromJson({
      'has_subscription': true,
      'status': 'active',
      'plan_code': 'premium',
      'plan_name': 'PREMIUM',
      'params': {'delivery_km_rate': rate},
    });

PriceBreakdown _bd({double pick = 0, double ret = 0}) => PriceBreakdown(
    basePrice: 0, extrasTotal: 0, pickupDeliveryFee: pick, returnDeliveryFee: ret, discountTotal: 0, total: pick + ret, days: 3);

List<SelectedExtra> _extras() => [SelectedExtra(id: 'extra-spolujezdec', name: 'Spolujezdec', price: 0)];

void main() {
  setUpAll(loadMontserrat);
  setUp(() {
    MgMotion.resetSession();
    SharedPreferences.setMockInitialValues({});
  });

  group('popisky ceny', () {
    test('stav formuláře → co a proč je zdarma / za sazbu tarifu', () {
      expect(subPriceInfoOf(null), isNull);
      const ok = SubCheck(ok: true, planName: 'STANDARD');
      final covered = subPriceInfoOf(SubBookingState(sub: _sub(), check: ok, key: 'k'))!;
      expect(covered.covered, isTrue);
      expect(covered.plan, 'STANDARD'); // název z kontroly serveru má přednost
      expect(covered.kmRate, 12);
      // Běžná cena na přání zákazníka: nájem se platí, sazba dopravy zůstává.
      final opted = subPriceInfoOf(SubBookingState(sub: _sub(), check: ok, optedOut: true, key: 'k'))!;
      expect(opted.covered, isFalse);
      expect(opted.plan, 'STANDARD');
      // Tarif bez slevy na dopravu a bez krytí → nic se nepopisuje.
      expect(subPriceInfoOf(SubBookingState(sub: _sub(rate: 40))), isNull);
      final noRate = subPriceInfoOf(SubBookingState(sub: _sub(rate: 40), check: ok, key: 'k'))!;
      expect(noRate.kmRate, isNull);
    });

    test('věty v 8 jazycích: tarif, původní popisek, sazba ze serveru', () {
      final seen = <String>{};
      for (final l in _langs) {
        final tr = AppTranslations.of(l);
        const i = SubPriceInfo(plan: 'PREMIUM', covered: true, kmRate: 12);
        final f = i.free(tr, 'Moto × 3');
        expect(f, startsWith('Moto × 3'), reason: l);
        expect(f, contains('PREMIUM'), reason: l);
        expect(f, isNot(contains('{')), reason: l);
        final d = i.delivery(tr, 'Delivery')!;
        expect(d, contains('PREMIUM'), reason: l);
        expect(d, contains(Money.czk(12)), reason: l);
        expect(d, isNot(contains('{')), reason: l);
        expect(seen.add(f), isTrue, reason: l);
        // Bez krytí / bez slevy zůstává popisek jako dnes.
        expect(const SubPriceInfo(plan: 'P', covered: false).free(tr, 'X'), 'X');
        expect(const SubPriceInfo(plan: 'P', covered: true).delivery(tr, 'X'), isNull);
        // Bez názvu tarifu věta nekončí mezerou ani pomlčkou navíc.
        expect(const SubPriceInfo(plan: '', covered: true).free(tr, 'X'), isNot(endsWith(' ')), reason: l);
      }
      final cs = AppTranslations.of('cs');
      expect(const SubPriceInfo(plan: 'PREMIUM', covered: true).free(cs, 'Motorka × 3 dny'),
          'Motorka × 3 dny — zdarma v rámci předplatného PREMIUM');
    });

    test('detail rezervace: proč 0 Kč a sazba přistavení zamčená serverem', () {
      for (final l in _langs) {
        final tr = AppTranslations.of(l);
        final r = ResSubInfo.fromJson(
            {'subscription_id': 's', 'subscription_list_price': 5400, 'delivery_km_rate': 12})!;
        expect(r.coveredValue(tr.trArgs, Money.czk), contains(Money.czk(5400)), reason: l);
        expect(r.coveredValue(tr.trArgs, Money.czk), isNot(contains('{')), reason: l);
        expect(r.deliveryRateValue(Money.czk), '${Money.czk(12)}/km');
        final plain = ResSubInfo.fromJson({'subscription_id': 's'})!;
        expect(plain.coveredValue(tr.trArgs, Money.czk), isNot(startsWith('subRes')), reason: l);
        expect(plain.deliveryRateValue(Money.czk), isNull);
      }
      expect(
          ResSubInfo.fromJson({'subscription_id': 's', 'subscription_list_price': 5400})!
              .coveredValue(AppTranslations.of('cs').trArgs, Money.czk),
          contains('zdarma v rámci předplatného'));
    });

    test('jezdit hned po odstoupení: věta s datem ze serveru', () {
      final i = subRefusal('early_start_blocked',
          tr: AppTranslations.of('cs').trArgs, params: {'usable_from': '2027-03-15'});
      expect(i.why, contains('15. 3. 2027'));
      expect(i.next, contains(SubNext.manage));
    });
  });

  for (final v2 in [true, false]) {
    final look = v2 ? 'v2' : 'starý';
    List<Override> ov(SubPriceInfo? i) => [bookingSubPriceInfoProvider.overrideWithValue(i)];

    testWidgets('$look: rozpis ve formuláři — každý řádek za 0 Kč říká proč, přistavení sazbou tarifu', (t) async {
      await pumpV2(t,
          SingleChildScrollView(child: BookingFormPriceSection(
              draft: BookingDraft(), bd: _bd(pick: 1240, ret: 1240), dayCount: 3, pricedExtras: _extras())),
          v2: v2, reducedMotion: true, size: const Size(360, 1400),
          overrides: ov(const SubPriceInfo(plan: 'PREMIUM', covered: true, kmRate: 12)));
      await t.pump(const Duration(milliseconds: 100));
      // Nájem + doplněk = 2 řádky s důvodem, přistavení + odvoz = 2 se sazbou.
      expect(find.textContaining('zdarma v rámci předplatného PREMIUM'), findsNWidgets(2));
      expect(find.textContaining('sazbou tarifu PREMIUM: ${Money.czk(12)}/km'), findsNWidgets(2));
      expect(find.textContaining('× 40'), findsNothing); // běžný vzorec u sazby tarifu nesmí být
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: bez předplatného je rozpis beze změny', (t) async {
      await pumpV2(t,
          SingleChildScrollView(child: BookingFormPriceSection(
              draft: BookingDraft(), bd: _bd(pick: 1400), dayCount: 3, pricedExtras: _extras())),
          v2: v2, reducedMotion: true, size: const Size(360, 1400), overrides: ov(null));
      await t.pump(const Duration(milliseconds: 100));
      expect(find.textContaining('předplatného'), findsNothing);
      expect(find.textContaining('sazbou tarifu'), findsNothing);
      expect(t.takeException(), isNull);
    });

    // Starý vzhled přetéká na 320 dp i bez předplatného (řádek zálohy) —
    // dřívější stav, proto se měří na 360 dp; nový vzhled na 320 dp.
    testWidgets('$look: rozpis s důvody se vejde v 8 jazycích na úzký telefon', (t) async {
      for (final lang in kV2Langs) {
        await pumpV2(t,
            SingleChildScrollView(child: BookingFormPriceSection(
                draft: BookingDraft(), bd: _bd(pick: 12400, ret: 12400), dayCount: 14, pricedExtras: _extras())),
            v2: v2, lang: lang, reducedMotion: true, size: Size(v2 ? 320 : 360, 1600),
            overrides: ov(const SubPriceInfo(plan: 'PREMIUM', covered: true, kmRate: 12)));
        await t.pump(const Duration(milliseconds: 100));
        expect(find.textContaining('PREMIUM'), findsNWidgets(4), reason: lang);
        expect(t.takeException(), isNull, reason: lang);
        await t.pumpWidget(const SizedBox());
      }
    });
  }

  testWidgets('starý vzhled: rozpis na platbě říká totéž', (t) async {
    await pumpV2(t,
        SingleChildScrollView(child: PriceSummaryCard(breakdown: _bd(pick: 1240), extras: _extras())),
        v2: false, reducedMotion: true, size: const Size(360, 1400),
        overrides: [bookingSubPriceInfoProvider.overrideWithValue(const SubPriceInfo(plan: 'START', covered: true, kmRate: 20))]);
    await t.pump(const Duration(milliseconds: 100));
    expect(find.textContaining('zdarma v rámci předplatného START'), findsNWidgets(2));
    expect(find.textContaining('sazbou tarifu START: ${Money.czk(20)}/km'), findsOneWidget);
    expect(find.textContaining('× 40'), findsNothing);
    expect(t.takeException(), isNull);
  });
}
