// „Odkud o nás víš?“ na SKUTEČNÉ děkovací obrazovce rezervace motorky — oba
// vzhledy, úzký i běžný telefon: karta je vidět, nic nepřetéká a klepnutí
// uloží odpověď k rezervaci, která se právě zaplatila.
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/core/v2/flag/v2_scope.dart';
import 'package:motogo_app/core/v2/rank/rank_provider.dart';
import 'package:motogo_app/core/v2/rank/rank_tokens.dart';
import 'package:motogo_app/features/payment/heard_from_card.dart';
import 'package:motogo_app/features/payment/payment_confirmation_screen.dart';
import 'package:motogo_app/features/payment/payment_provider.dart';

import 'package:shared_preferences/shared_preferences.dart';

import 'v2/support/v2_harness.dart';

/// Obrazovka potřebuje navigaci (systémové Zpět) — staví se proto v routeru.
Future<void> _pump(WidgetTester t, {required bool v2, required Size size, required GlobalKey key, required _Api api}) async {
  SharedPreferences.setMockInitialValues({});
  t.view.physicalSize = size * 2;
  t.view.devicePixelRatio = 2;
  addTearDown(t.view.reset);
  final router = GoRouter(initialLocation: '/success', routes: [
    GoRoute(path: '/success', builder: (_, __) => const PaymentConfirmationScreen()),
    GoRoute(path: '/', builder: (_, __) => const Scaffold(body: Text('HOME'))),
  ]);
  await t.pumpWidget(RepaintBoundary(
    key: key,
    child: ProviderScope(
      overrides: [
        rankTokensProvider.overrideWithValue(RankTokens.forLevel(3)),
        rankArcPctProvider.overrideWithValue(50),
        lastConfirmedBookingProvider.overrideWith((ref) => 'b-1'),
        heardFromApiProvider.overrideWithValue(api),
      ],
      child: MaterialApp.router(
        routerConfig: router,
        debugShowCheckedModeBanner: false,
        locale: const Locale('cs'),
        supportedLocales: supportedLocales,
        localizationsDelegates: const [
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        theme: v2 ? v2TestTheme() : legacyTestTheme(),
        builder: (c, child) => MgV2Scope(
          enabled: v2,
          child: MediaQuery(
            data: MediaQuery.of(c).copyWith(textScaler: TextScaler.noScaling, disableAnimations: true),
            child: child!,
          ),
        ),
      ),
    ),
  ));
}

class _Api extends HeardFromApi {
  final sent = <List<String?>>[];

  @override
  Future<List<String>?> ask(String bookingId) async => kHeardCodes.toList();

  @override
  Future<bool> answer(String bookingId, String code, String? note) async {
    sent.add([bookingId, code, note]);
    return true;
  }
}

void main() {
  setUpAll(loadMontserrat);

  for (final v2 in [true, false]) {
    for (final size in const [Size(320, 640), Size(390, 844)]) {
      final name = '${v2 ? 'novy' : 'stary'}-${size.width.toInt()}';
      testWidgets('děkovací obrazovka ($name): karta je vidět, nic nepřetéká, odpověď se uloží', (t) async {
        final api = _Api();
        final key = GlobalKey();
        await _pump(t, v2: v2, size: size, key: key, api: api);
        for (var i = 0; i < 12; i++) {
          await t.pump(const Duration(milliseconds: 250));
        }
        expect(t.takeException(), isNull);
        final title = find.text('Odkud o nás víš?');
        expect(title, findsOneWidget);
        await t.ensureVisible(title);
        await t.pump(const Duration(milliseconds: 300));
        await maybeShot(t, key, 'heard-potvrzeni-$name');
        final fb = find.byKey(const ValueKey('heard-facebook'));
        await t.ensureVisible(fb);
        await t.pump(const Duration(milliseconds: 300));
        await t.tap(fb);
        for (var i = 0; i < 4; i++) {
          await t.pump(const Duration(milliseconds: 250));
        }
        expect(api.sent.single, ['b-1', 'facebook', null]);
        expect(title, findsNothing);
        expect(t.takeException(), isNull);
      });
    }
  }
}
