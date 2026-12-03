// „Přidat kus“ v úpravě výpůjčky jen výbavy — oba vzhledy: sekce je vidět
// jen když ji server nabízí, nabídka druhů a velikostí (nedostupné s
// důvodem), cena před potvrzením a okamžitý zápis (nezaplacená / 0 Kč).
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/currency.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/core/v2/motion/mg_motion.dart';
import 'package:motogo_app/features/reservations/gear/gear_add_view.dart';
import 'package:motogo_app/features/reservations/v2/res_gear_add_v2.dart';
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

    testWidgets('$look: funkce na serveru chybí → sekce není, obrazovka jako dosud', (t) async {
      final api = FakeGearAddApi();
      await pumpGearEdit(t, api, v2: v2);
      expect(api.calls, ['options']);
      expect(addKey('gear-add'), findsNothing);
      expect(find.text(_cs('gearAddTitle')), findsNothing);
      expect(find.byType(ResGearAddV2), findsNothing);
      expect(find.byType(GearAddOldView), findsNothing);
      // dosavadní obsah: přidání po telefonu, změna termínu na webu, storno
      expect(find.text(_cs('gearAddItemContact')), findsOneWidget);
      expect(addKey('gear-edit-dates-web'), findsOneWidget);
      expect(addKey('gear-edit-cancel'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: server přidání nenabízí (editable:false / žádný druh) → sekce není', (t) async {
      await pumpGearEdit(t, FakeGearAddApi(offer: {'success': true, 'editable': false, 'items': []}), v2: v2);
      expect(addKey('gear-add'), findsNothing);
      expect(find.text(_cs('gearAddItemContact')), findsOneWidget);
      await pumpGearEdit(t, FakeGearAddApi(offer: {...addOptions(), 'items': []}), v2: v2);
      expect(addKey('gear-add'), findsNothing);
    });

    testWidgets('$look: nabídka druhů s cenou; velikosti — nedostupné nejdou vybrat a mají důvod', (t) async {
      final api = FakeGearAddApi(offer: addOptions());
      await pumpGearEdit(t, api, v2: v2);
      expect(addKey('gear-add'), findsOneWidget);
      expect(find.byType(v2 ? ResGearAddV2 : GearAddOldView), findsOneWidget);
      expect(find.text(_cs('gearAddTitle')), findsOneWidget);
      expect(find.text(_cs('gearAddPickKind')), findsOneWidget);
      // jen druhy, které ve výpůjčce nejsou (helma a rukavice už ano)
      for (final k in ['jacket', 'boots', 'pants']) {
        expect(addKey('gear-add-kind-$k'), findsOneWidget);
      }
      expect(addKey('gear-add-kind-helmet'), findsNothing);
      expect(addKey('gear-add-kind-gloves'), findsNothing);
      final perDay = _cs('gearAddPerDay', {'price': Money.czk(100)});
      expect(find.descendant(of: addKey('gear-add-kind-jacket'), matching: find.textContaining(perDay)), findsOneWidget);
      expect(find.descendant(of: addKey('gear-add-kind-boots'), matching: find.textContaining(_cs('gearAddNoCharge'))),
          findsOneWidget);
      // přidání jde v appce → výzva „zavolej“ zmizí
      expect(find.text(_cs('gearAddItemContact')), findsNothing);

      await tapAdd(t, 'gear-add-kind-jacket');
      expect(find.text(_cs('gearAddPickSize')), findsOneWidget);
      for (final s in ['M', 'L', '4XL']) {
        expect(addKey('gear-add-size-$s'), findsOneWidget);
      }
      expect(find.textContaining(_cs('gearAddWhyStock', {'sizes': 'L'})), findsOneWidget);
      expect(find.textContaining(_cs('gearAddWhySs', {'sizes': '4XL'})), findsOneWidget);
      // nedostupná velikost: klepnutí nic nespočítá
      await t.tap(addKey('gear-add-size-L'), warnIfMissed: false);
      await t.tap(addKey('gear-add-size-4XL'), warnIfMissed: false);
      await t.pump(const Duration(milliseconds: 500));
      expect(api.count('dry'), 0);
      expect(addKey('gear-add-quote'), findsNothing);
      expect(addKey('gear-add-cta'), findsNothing);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: zaplacená výpůjčka — cena před potvrzením (doplatek, nová cena)', (t) async {
      final api = FakeGearAddApi(offer: addOptions());
      await pumpGearEdit(t, api, v2: v2);
      await tapAdd(t, 'gear-add-kind-jacket');
      await tapAdd(t, 'gear-add-size-M');
      expect(api.calls.last, 'dry jacket M');
      final quote = addKey('gear-add-quote');
      Finder row(String s) => find.descendant(of: quote, matching: find.textContaining(s));
      expect(row('Bunda M'), findsOneWidget);
      expect(row(_cs('gearAddRowPerDay')), findsOneWidget);
      expect(row('${Money.czk(150)} → ${Money.czk(250)}'), findsOneWidget);
      expect(row('${_cs('gearAddRowSurcharge')} (2 ${_tr.daysWord(2)} × ${Money.czk(100)})'), findsOneWidget);
      expect(row(Money.czk(200)), findsWidgets);
      expect(row(_cs('gearAddRowTotal')), findsOneWidget);
      expect(row(Money.czk(500)), findsOneWidget);
      expect(find.text(_cs('gearAddPaidNote')), findsOneWidget);
      // potvrzení říká, kolik se zaplatí
      expectAddCta(t,
          v2: v2,
          full: _cs('gearAddCtaPay', {'amount': Money.czk(200)}),
          short: _cs('gearAddCtaPayShort'),
          price: Money.czk(200));
      expect(api.count('add'), 0, reason: 'před potvrzením se nic nezapisuje');
      // jiná velikost / druh → nový náhled
      await tapAdd(t, 'gear-add-kind-jacket');
      expect(addKey('gear-add-quote'), findsNothing);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: kus doplní komplet → 0 Kč, zapíše se hned a seznamy se načtou znovu', (t) async {
      final api = FakeGearAddApi(offer: addOptions());
      final reloads = await pumpGearEdit(t, api, v2: v2);
      await tapAdd(t, 'gear-add-kind-boots');
      await tapAdd(t, 'gear-add-size-43');
      final quote = addKey('gear-add-quote');
      expect(find.descendant(of: quote, matching: find.text(Money.czk(0))), findsOneWidget);
      expect(Money.czk(0), '0 Kč');
      expect(find.text(_cs('gearAddSetNote', {'set': 'Komplet bez bundy'})), findsOneWidget);
      expect(find.text(_cs('gearAddFreeNote')), findsOneWidget);
      expectAddCta(t, v2: v2, full: _cs('gearAddCta'));

      api.offer = {...addOptions(), 'items': (addOptions()['items'] as List).where((i) => i['key'] != 'boots').toList()};
      await tapAdd(t, 'gear-add-cta');
      expect(api.calls.where((c) => c.startsWith('add')), ['add boots 43']);
      expect(reloads, hasLength(1), reason: 'rodič načte rezervaci a seznamy');
      final done = '${_cs('gearAddDone', {'item': 'Boty', 'size': '43'})} ${_cs('gearAddDoneMail')}';
      expect(find.descendant(of: addKey('gear-add-done'), matching: find.text(done)), findsOneWidget);
      // nabídka se načetla znovu: boty už nejdou přidat podruhé
      expect(addKey('gear-add-kind-boots'), findsNothing);
      expect(addKey('gear-add-kind-jacket'), findsOneWidget);
      expect(addKey('gear-add-quote'), findsNothing);
      expect(t.takeException(), isNull);
    });

    testWidgets('$look: nezaplacená výpůjčka — navýšení ceny, zápis hned, výzva k zaplacení', (t) async {
      final api = FakeGearAddApi(offer: addOptions(mode: 'unpaid'), mode: 'unpaid');
      final reloads = await pumpGearEdit(t, api, res: addRes(pay: 'unpaid', status: 'pending'), v2: v2);
      await tapAdd(t, 'gear-add-kind-jacket');
      await tapAdd(t, 'gear-add-size-M');
      expect(find.textContaining(_cs('gearAddRowIncrease')), findsOneWidget);
      expect(find.textContaining(_cs('gearAddRowSurcharge')), findsNothing);
      expect(find.text(_cs('gearAddUnpaidNote')), findsOneWidget);
      await tapAdd(t, 'gear-add-cta');
      expect(api.calls, contains('add jacket M'));
      expect(api.count('add'), 1);
      expect(reloads, hasLength(1));
      expect(
          find.text('${_cs('gearAddDone', {'item': 'Bunda', 'size': 'M'})} '
              '${_cs('gearAddDoneUnpaid', {'total': Money.czk(500)})}'),
          findsOneWidget);
      expect(t.takeException(), isNull);
    });
  }
}
