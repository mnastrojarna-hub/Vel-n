// „Přidat kus“ — zaplacená výpůjčka s doplatkem jde na stávající platbu
// doplatku (nic se nezapisuje před platbou), odmítnutí lidskou větou, druh
// bez velikostí, úzké displeje 320–360 dp a jiný jazyk než čeština.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/currency.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/core/v2/motion/mg_motion.dart';
import 'package:motogo_app/features/payment/gear_add_change.dart';
import 'package:motogo_app/features/payment/payment_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'gear_add_rig.dart';
import 'v2/support/fakes_reservations.dart';
import 'v2/support/v2_harness.dart';

final _tr = AppTranslations.of('cs');
String _cs(String k, [Map<String, Object> a = const {}]) => a.isEmpty ? _tr.tr(k) : _tr.trArgs(k, a);

void main() {
  setUpAll(() async {
    await loadMontserrat();
    registerReservationStrings();
  });
  setUp(() {
    MgMotion.resetSession();
    SharedPreferences.setMockInitialValues({});
  });

  for (final v2 in [true, false]) {
    final look = v2 ? 'v2' : 'starý vzhled';

    testWidgets('$look: zaplacená + doplatek → platba doplatku se správným zadáním, nic se nezapíše', (t) async {
      final api = FakeGearAddApi(offer: addOptions());
      final box = await pumpGearEditRouted(t, api, v2: v2);
      await tapAdd(t, 'gear-add-kind-jacket');
      await tapAdd(t, 'gear-add-size-M');
      expect(box.read(paymentContextProvider), isNull);
      await t.tap(addKey('gear-add-cta'));
      await t.pumpAndSettle(const Duration(milliseconds: 100));
      expect(find.text('PLATBA'), findsOneWidget, reason: 'otevřela se platební obrazovka');
      final ctx = box.read(paymentContextProvider)!;
      expect(ctx.flowType, PaymentFlowType.extension);
      expect(ctx.bookingId, addRes().id);
      expect(ctx.amount, 200);
      expect(ctx.label, _cs('gearAddPayLabel'));
      expect(gearAddChangePayload(ctx.pendingEditChanges), {
        '_gear_add': {'key': 'jacket', 'size': 'M'},
        '_base': {'p': 300},
        'new_total': 500,
      });
      expect(gearAddItemOf(ctx.pendingEditChanges), (label: 'Bunda', size: 'M'));
      // kus zapisuje až server po připsání peněz
      expect(api.count('add'), 0);
      expect(api.calls, ['options', 'dry jacket M']);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: druh bez velikostí → cena hned po výběru druhu', (t) async {
      final api = FakeGearAddApi(offer: addOptions());
      await pumpGearEdit(t, api, v2: v2);
      await tapAdd(t, 'gear-add-kind-pants');
      expect(api.calls.last, 'dry pants UNI');
      expect(find.text(_cs('gearAddPickSize')), findsNothing);
      expect(addKey('gear-add-size-UNI'), findsNothing);
      expect(addKey('gear-add-quote'), findsOneWidget);
      expect(find.descendant(of: addKey('gear-add-quote'), matching: find.text('Kalhoty')), findsOneWidget);
      expectAddCta(t,
          v2: v2,
          full: _cs('gearAddCtaPay', {'amount': Money.czk(200)}),
          short: _cs('gearAddCtaPayShort'),
          price: Money.czk(200));
    });

    testWidgets('$look: odmítnutí náhledu i zápisu = věta, nikdy kód; neplatná nabídka se načte znovu', (t) async {
      String? refuse = 'out_of_stock';
      final api = FakeGearAddApi(
        offer: addOptions(mode: 'unpaid'),
        mode: 'unpaid',
        onAdd: (p) {
          if (p['p_dry_run'] == true && refuse == 'out_of_stock') return {'success': false, 'error': 'out_of_stock'};
          if (p['p_dry_run'] != true && refuse != null) {
            return {'success': false, 'error': refuse, if (refuse == 'bad_size') 'reason': 'self_service'};
          }
          return null;
        },
      );
      final reloads = await pumpGearEdit(t, api, res: addRes(pay: 'unpaid', status: 'pending'), v2: v2);
      await tapAdd(t, 'gear-add-kind-jacket');
      await tapAdd(t, 'gear-add-size-M');
      Finder err(String k) => find.descendant(of: addKey('gear-add-error'), matching: find.text(_cs(k)));
      expect(err('gearAddErrStock'), findsOneWidget);
      expect(find.textContaining('out_of_stock'), findsNothing);
      expect(addKey('gear-add-quote'), findsNothing);
      expect(addKey('gear-add-cta'), findsNothing);
      expect(api.count('options'), 2, reason: 'vyprodáno → nabídka znovu');

      for (final (code, key, again) in [
        ('already_has_item', 'gearAddErrHas', true),
        ('bad_size', 'gearAddErrSizeSs', false),
        ('not_editable', 'gearAddErrNotEditable', true),
        ('failed', 'gearAddErrFailed', false),
      ]) {
        refuse = null;
        await tapAdd(t, 'gear-add-size-M');
        expect(addKey('gear-add-error'), findsNothing, reason: 'nový výběr hlášku smaže');
        final before = api.count('options');
        refuse = code;
        await tapAdd(t, 'gear-add-cta');
        expect(err(key), findsOneWidget, reason: code);
        expect(find.textContaining(code), findsNothing, reason: 'holý kód $code');
        expect(api.count('options') - before, again ? 1 : 0, reason: code);
        expect(addKey('gear-add-done'), findsNothing);
      }
      expect(reloads, isEmpty, reason: 'nic se nezapsalo');
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: výpůjčka se mezitím zaplatila → nový náhled s doplatkem, potvrdit znovu', (t) async {
      final api = FakeGearAddApi(
        offer: addOptions(mode: 'unpaid'),
        mode: 'unpaid',
        onAdd: (p) => p['p_dry_run'] == true
            ? null
            : {...addQuote('jacket', 'M'), 'success': false, 'error': 'payment_required', 'applied': false},
      );
      final reloads = await pumpGearEdit(t, api, res: addRes(pay: 'unpaid', status: 'pending'), v2: v2);
      await tapAdd(t, 'gear-add-kind-jacket');
      await tapAdd(t, 'gear-add-size-M');
      expectAddCta(t, v2: v2, full: _cs('gearAddCta'));
      await tapAdd(t, 'gear-add-cta');
      expect(find.text(_cs('gearAddErrAmount')), findsOneWidget);
      expect(find.text(_cs('gearAddPaidNote')), findsOneWidget);
      expectAddCta(t,
          v2: v2,
          full: _cs('gearAddCtaPay', {'amount': Money.czk(200)}),
          short: _cs('gearAddCtaPayShort'),
          price: Money.czk(200));
      expect(reloads, isEmpty);
      expect(addKey('gear-add-done'), findsNothing);
    });

    for (final width in [320.0, 360.0]) {
      testWidgets('$look: ${width.toInt()} dp, němčina — výběr, cena i hlášky bez přetečení', (t) async {
        final de = AppTranslations.of('de');
        final size = Size(width, 5000);
        // Srovnávací běh BEZ sekce: co obrazovka hlásí už dnes (starý vzhled má
        // v němčině na 320 dp o 14 px delší stávající tlačítko) — sekce nesmí
        // přidat žádnou další chybu vykreslení.
        final before = await renderErrorsDuring(() => pumpGearEdit(t, FakeGearAddApi(), v2: v2, lang: 'de', size: size));
        await t.pumpWidget(const SizedBox());
        final api = FakeGearAddApi(offer: addOptions());
        final after = await renderErrorsDuring(() async {
          await pumpGearEdit(t, api, v2: v2, lang: 'de', size: size);
          expect(find.text(de.tr('gearAddTitle')), findsOneWidget);
          expect(find.text(_cs('gearAddTitle')), findsNothing);
          await tapAdd(t, 'gear-add-kind-jacket');
          expect(find.textContaining(de.trArgs('gearAddWhySs', {'sizes': '4XL'})), findsOneWidget);
          await tapAdd(t, 'gear-add-size-M');
          expect(find.text(de.tr('gearAddPaidNote')), findsOneWidget);
          expectAddCta(t,
              v2: v2,
              full: de.trArgs('gearAddCtaPay', {'amount': Money.czk(200)}),
              short: de.tr('gearAddCtaPayShort'),
              price: Money.czk(200));
          // komplet zdarma: nejdelší poznámky + zápis → hláška o úspěchu
          await tapAdd(t, 'gear-add-kind-boots');
          await tapAdd(t, 'gear-add-size-42');
          expect(find.text(de.tr('gearAddFreeNote')), findsOneWidget);
          await tapAdd(t, 'gear-add-cta');
          expect(addKey('gear-add-done'), findsOneWidget);
          expect(find.textContaining('gearAdd'), findsNothing, reason: 'žádný nepřeložený klíč');
        });
        expect(after, before, reason: 'sekce „Přidat kus“ nepřidává žádné přetečení');
        if (v2 || width > 320) expect(after, isEmpty);
      });
    }
  }
}
