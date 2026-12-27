// „Odkud o nás víš?“ — karta po zaplacení první rezervace (oba vzhledy):
// ukáže se jen na pokyn serveru, jedno klepnutí uloží odpověď, „Jinde“
// nabídne text, chyba ani chybějící databázová část nic nezobrazí. Když
// server platbu ještě nevidí, karta se zeptá znovu (převod, krypto).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/i18n/translations.dart';
import 'package:motogo_app/features/payment/heard_from_card.dart';

import 'v2/support/v2_harness.dart';

class _Api extends HeardFromApi {
  final List<String>? opts;
  final bool fail, saveOk;
  final sent = <List<String?>>[];

  /// Kolikrát server napřed řekne „neptat se“ (platba se u něj ještě nepotvrdila).
  final int notYet;
  int asks = 0;
  _Api(this.opts, {this.fail = false, this.saveOk = true, this.notYet = 0});

  @override
  Future<List<String>?> ask(String bookingId) async {
    asks++;
    if (fail) throw Exception('PGRST202');
    return asks <= notYet ? null : opts;
  }

  @override
  Future<bool> answer(String bookingId, String code, String? note) async {
    sent.add([bookingId, code, note]);
    return saveOk;
  }
}

Future<void> _pump(WidgetTester t, _Api api, {bool v2 = true, String lang = 'cs', String? id = 'b1'}) async {
  await pumpV2(t, SingleChildScrollView(child: HeardFromCard(bookingId: id, api: api)), v2: v2, lang: lang);
  await t.pumpAndSettle();
}

void main() {
  setUpAll(loadMontserrat);
  final all = kHeardCodes.toList();

  for (final v2 in [true, false]) {
    final look = v2 ? 'nový vzhled' : 'starý vzhled';
    testWidgets('$look: klepnutí uloží odpověď a poděkuje, jde změnit', (t) async {
      final api = _Api(all);
      await _pump(t, api, v2: v2);
      expect(find.text('Odkud o nás víš?'), findsOneWidget);
      expect(find.byKey(const ValueKey('heard-facebook')), findsOneWidget);
      expect(takeErr(t), isNull);
      await t.tap(find.byKey(const ValueKey('heard-facebook')));
      await t.pumpAndSettle();
      expect(api.sent, [['b1', 'facebook', null]]);
      expect(find.text('Děkujeme!'), findsOneWidget);
      expect(find.byKey(const ValueKey('heard-facebook')), findsNothing);
      await t.tap(find.byKey(const ValueKey('heard-change')));
      await t.pumpAndSettle();
      expect(find.byKey(const ValueKey('heard-google')), findsOneWidget);
    });

    testWidgets('$look: „Jinde“ nabídne text a odešle ho', (t) async {
      final api = _Api(all);
      await _pump(t, api, v2: v2);
      await t.ensureVisible(find.byKey(const ValueKey('heard-jinde')));
      await t.tap(find.byKey(const ValueKey('heard-jinde')));
      await t.pumpAndSettle();
      expect(api.sent, isEmpty);
      await t.enterText(find.byKey(const ValueKey('heard-note')), '  Motohub  ');
      await t.ensureVisible(find.byKey(const ValueKey('heard-send')));
      await t.tap(find.byKey(const ValueKey('heard-send')));
      await t.pumpAndSettle();
      expect(api.sent, [['b1', 'jinde', 'Motohub']]);
      expect(find.text('Děkujeme!'), findsOneWidget);
    });
  }

  testWidgets('server řekne neptat se / chyba / bez rezervace → nic se neukáže', (t) async {
    for (final api in [_Api(null), _Api(const []), _Api(all, fail: true)]) {
      await _pump(t, api);
      expect(find.text('Odkud o nás víš?'), findsNothing);
      expect(t.getSize(find.byType(HeardFromCard)).height, 0);
    }
    await _pump(t, _Api(all), id: null);
    expect(find.text('Odkud o nás víš?'), findsNothing);
  });

  testWidgets('server platbu ještě nevidí → karta se zeptá znovu a ukáže se', (t) async {
    final api = _Api(all, notYet: 2);
    const wait = Duration(milliseconds: 40);
    await pumpV2(t, SingleChildScrollView(child: HeardFromCard(bookingId: 'b1', api: api, retry: const [wait, wait])));
    await t.pump();
    expect(find.text('Odkud o nás víš?'), findsNothing);
    await t.pump(wait);
    await t.pump(wait);
    await t.pumpAndSettle();
    expect(api.asks, 3);
    expect(find.text('Odkud o nás víš?'), findsOneWidget);
  });

  testWidgets('server trvale říká neptat se → po vyčerpání pokusů přestane', (t) async {
    final api = _Api(all, notYet: 99);
    const wait = Duration(milliseconds: 40);
    await pumpV2(t, SingleChildScrollView(child: HeardFromCard(bookingId: 'b1', api: api, retry: const [wait, wait])));
    for (var i = 0; i < 6; i++) {
      await t.pump(wait);
    }
    expect(api.asks, 3);
    expect(find.text('Odkud o nás víš?'), findsNothing);
  });

  testWidgets('tmavá podoba (starý vzhled potvrzení motorky) — bílé písmo, stejné chování', (t) async {
    final api = _Api(all);
    await pumpV2(
        t, ColoredBox(color: Colors.black, child: SingleChildScrollView(child: HeardFromCard(bookingId: 'b1', api: api, onDark: true))),
        v2: false);
    await t.pumpAndSettle();
    expect(t.widget<Text>(find.text('Odkud o nás víš?')).style?.color, Colors.white);
    await t.tap(find.byKey(const ValueKey('heard-instagram')));
    await t.pumpAndSettle();
    expect(api.sent.single, ['b1', 'instagram', null]);
    expect(t.takeException(), isNull);
  });

  testWidgets('uložení selže → karta zmizí', (t) async {
    final api = _Api(all, saveOk: false);
    await _pump(t, api);
    await t.tap(find.byKey(const ValueKey('heard-google')));
    await t.pumpAndSettle();
    expect(find.text('Odkud o nás víš?'), findsNothing);
    expect(find.text('Děkujeme!'), findsNothing);
  });

  testWidgets('všech 8 jazyků se vejde na úzký telefon', (t) async {
    for (final lang in kV2Langs) {
      await _pump(t, _Api(all), lang: lang);
      expect(takeErr(t), isNull, reason: lang);
      expect(find.byKey(const ValueKey('heard-tisk')), findsOneWidget, reason: lang);
    }
  });

  test('každý kód má text ve všech jazycích', () {
    for (final lang in kV2Langs) {
      for (final k in ['heardTitle', 'heardHint', 'heardOther', 'heardSend', 'heardThanks', 'heardChange', ...kHeardCodes.map((c) => 'heardO_$c')]) {
        expect(translations[lang]?[k]?.isNotEmpty, isTrue, reason: '$lang $k');
      }
    }
  });
}

/// Chyba vykreslení (přetečení) z posledního snímku, nebo null.
Object? takeErr(WidgetTester t) => t.takeException();
