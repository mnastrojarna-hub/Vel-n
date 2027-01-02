// 2027-01-02 stupňovaný ceník a doplňky v obou vzhledech: objednávka výbavy
// (popisek ceny, doplňky do p_items, samotné doplňky, řádky souhrnu ze
// serveru, chybějící kus zdarma) a „Doplňky zdarma k motorce“ ve formuláři.
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/core/v2/flag/v2_scope.dart';
import 'package:motogo_app/core/v2/rank/rank_provider.dart';
import 'package:motogo_app/core/v2/rank/rank_tokens.dart';
import 'package:motogo_app/features/auth/auth_provider.dart';
import 'package:motogo_app/features/booking/booking_models.dart';
import 'package:motogo_app/features/booking/widgets/moto_gear_extras.dart';
import 'package:motogo_app/features/gear_rental/gear_contract.dart';
import 'package:motogo_app/features/gear_rental/gear_extras.dart';
import 'package:motogo_app/features/gear_rental/gear_offer_provider.dart';
import 'package:motogo_app/features/gear_rental/gear_order_api.dart';
import 'package:motogo_app/features/gear_rental/gear_order_screen.dart';
import 'package:motogo_app/features/gear_rental/gear_order_state.dart';
import 'package:motogo_app/features/reservations/widgets/reservation_edit_moto_extras.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../support/v2_harness.dart';

const _sizes = ['S', 'M', 'L', 'XL', '2XL'];

class _Api extends GearOrderApi {
  final bool extrasOn;
  _Api({this.extrasOn = true});
  final quotes = <Map<String, dynamic>>[];
  @override
  Future<Map<String, dynamic>> rpc(String fn, Map<String, dynamic> p) async {
    if (fn == 'get_gear_extras') {
      if (!extrasOn) return {'error': 'rpc_error'};
      return {
        'success': true,
        'items': [
          {'key': 'raincoat', 'label': 'Nepromoky', 'description': 'Set bunda a kalhoty do deště', 'max_qty': 2,
            'price_first': 100, 'price_next': 50, 'price_long': 25, 'sizes': []},
          {'key': 'vest', 'label': 'Vesta', 'max_qty': 3, 'price_first': 50, 'price_next': 20,
            'sizes': [{'size': 'M', 'free': 1}, {'size': 'L', 'free': 2}]},
        ],
      };
    }
    if (fn == 'quote_gear_booking') {
      quotes.add(p);
      final x = (p['p_items'] as List).where((i) => (i as Map)['qty'] != null).toList();
      final clothes = (p['p_items'] as List).length > x.length;
      return {
        'success': true,
        'lines': [
          if (clothes)
            {'key': 'set', 'kind': 'set', 'label': 'Komplet', 'includes': ['helmet', 'jacket', 'pants'], 'missing': ['gloves'],
              'price_first': 690, 'total': 990},
          for (final i in x)
            {'key': i['key'], 'kind': 'extra', 'label': 'x', 'size': i['size'] ?? 'UNI', 'qty': i['qty'], 'price_first': 100,
              'total': 150 * (i['qty'] as int)},
        ],
        'per_day': 1, 'subtotal': (clothes ? 990 : 0) + 150.0 * x.fold<int>(0, (n, i) => n + (i['qty'] as int)), 'amount': 1,
      };
    }
    return {'enabled': false};
  }
}

GearPrice _p(String k, String label, double f, double n, double l, {List<String> inc = const []}) => GearPrice(
    key: k, kind: inc.isEmpty ? 'item' : 'set', label: label, includes: inc, sizes: inc.isEmpty ? _sizes : const [],
    desc: inc.isEmpty ? '' : 'Helma, bunda, kalhoty a rukavice', perDay: f, next: n, long: l, tiered: true);

final _data = GearOrderData(
  cfg: const GearRentalSettings(enabled: true, appVisible: true),
  prices: [
    _p('set', 'Komplet pro řidiče', 690, 300, 150, inc: ['helmet', 'jacket', 'pants', 'gloves']),
    _p('helmet', 'Helma', 250, 100, 50),
    _p('jacket', 'Bunda', 250, 100, 50),
    _p('pants', 'Kalhoty', 200, 100, 50),
    _p('gloves', 'Rukavice', 100, 50, 25),
  ],
  branches: const [GearBranch(id: 'm', name: 'Mezná', address: 'Mezná 9, Mezná')],
  closures: const [],
  today: DateTime(2026, 11, 19),
);

final _shot = GlobalKey();

Future<ProviderContainer> _pump(WidgetTester tester, Widget screen,
    {required bool v2, List<Override> overrides = const [], Size size = const Size(320, 640), String lang = 'cs'}) async {
  SharedPreferences.setMockInitialValues({});
  tester.view.physicalSize = size * 2;
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  final router = GoRouter(routes: [GoRoute(path: '/', builder: (_, __) => Scaffold(body: screen))]);
  await tester.pumpWidget(RepaintBoundary(
    key: _shot,
    child: ProviderScope(
      overrides: [
        rankTokensProvider.overrideWithValue(RankTokens.forLevel(3)),
        rankArcPctProvider.overrideWithValue(50),
        profileProvider.overrideWith((ref) async => {'full_name': 'Jan Novák', 'phone': '777111222'}),
        ...overrides,
      ],
      child: MaterialApp.router(
        routerConfig: router,
        locale: Locale(lang),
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
              data: MediaQuery.of(c).copyWith(textScaler: TextScaler.noScaling, disableAnimations: true), child: child!),
        ),
      ),
    ),
  ));
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 200));
  return ProviderScope.containerOf(tester.element(find.byType(MaterialApp).first));
}

Finder _plus(String key, String size, bool v2) => v2
    ? find.descendant(of: find.byKey(ValueKey('gear-extra-step-$key|$size')), matching: find.byType(GestureDetector)).last
    : find.byKey(ValueKey('gear-extra-plus-$key|$size'));

Finder _minus(String key, bool v2) => v2
    ? find.descendant(of: find.byKey(ValueKey('gear-extra-step-$key|')), matching: find.byType(GestureDetector)).first
    : find.byKey(ValueKey('gear-extra-minus-$key|'));

Future<void> _tap(WidgetTester tester, Finder f) async {
  await Scrollable.ensureVisible(tester.element(f), alignment: 0.4);
  await tester.pump(const Duration(milliseconds: 50));
  await tester.tap(f, warnIfMissed: false);
  await tester.pump(const Duration(milliseconds: 600));
  await tester.pump(const Duration(milliseconds: 50));
}

List<Override> _order(_Api api) => [
      gearOrderDataProvider.overrideWith((ref) async => _data),
      gearOrderApiProvider.overrideWithValue(api),
      gearOrderUserProvider.overrideWithValue(('u1', 'jan@example.cz')),
    ];

void main() {
  setUpAll(loadMontserrat);

  for (final v2 in [true, false]) {
    final look = v2 ? 'v2' : 'old';
    testWidgets('order $look: tier label, set with a missing piece, extras in p_items and summary', (tester) async {
      final api = _Api();
      final c = await _pump(tester, const GearOrderScreen(), v2: v2, overrides: _order(api));
      final ctrl = c.read(gearOrderProvider.notifier);
      expect(find.byKey(const ValueKey('gear-extras-title')), findsNothing);
      ctrl
        ..tapDay(DateTime(2026, 11, 20))
        ..tapDay(DateTime(2026, 11, 21));
      for (final k in ['helmet', 'jacket', 'pants']) {
        ctrl
          ..toggleItem(k, true)
          ..pickSize(k, 'M');
      }
      await tester.pump(const Duration(milliseconds: 600));
      await tester.pump(const Duration(milliseconds: 600));
      expect(find.textContaining('každý další'), findsWidgets);
      expect(find.byKey(const ValueKey('gear-extras-title')), findsOneWidget);
      await _tap(tester, _plus('raincoat', '', v2));
      await _tap(tester, _plus('raincoat', '', v2));
      await _tap(tester, _plus('raincoat', '', v2)); // nad max_qty nejde
      await _tap(tester, _plus('vest', 'M', v2));
      expect(c.read(gearOrderProvider).xsel, {'raincoat|': 2, 'vest|M': 1});
      expect((api.quotes.last['p_items'] as List).sublist(3), [
        {'key': 'raincoat', 'size': null, 'qty': 2},
        {'key': 'vest', 'size': 'M', 'qty': 1},
      ]);
      final sum = c.read(gearOrderProvider).summary;
      expect(sum.lines.map((l) => (l.key, l.total)), [('set', 990.0), ('raincoat', 300.0), ('vest', 150.0)]);
      expect(sum.full, 1440);
      expect(sum.free, ['Rukavice']);
      expect(find.byKey(const ValueKey('gear-sum-free')), findsOneWidget);
      for (final k in ['gear-set-set', 'gear-extras-title', 'gear-summary']) {
        await Scrollable.ensureVisible(tester.element(find.byKey(ValueKey(k))), alignment: 0.05);
        await tester.pump(const Duration(milliseconds: 300));
        await maybeShot(tester, _shot, 'gear_tier_${look}_$k');
      }
      expect(tester.takeException(), isNull);
    });

    testWidgets('order $look: accessories alone are a valid order', (tester) async {
      final c = await _pump(tester, const GearOrderScreen(), v2: v2, overrides: _order(_Api()));
      final ctrl = c.read(gearOrderProvider.notifier)..tapDay(DateTime(2026, 11, 20));
      await tester.pump(const Duration(milliseconds: 600));
      await _tap(tester, _plus('raincoat', '', v2));
      final s = c.read(gearOrderProvider);
      expect(s.complete, isTrue);
      expect(s.summary.full, 150);
      ctrl
        ..setContact((x) => x.phone = '777111222')
        ..setVop(true)
        ..setGdpr(true);
      expect(ctrl.validate(), isNull);
      expect(ctrl.createParams('cs')['p_items'], [
        {'key': 'raincoat', 'size': null, 'qty': 1},
      ]);
      // bez termínu doplňky zmizí
      ctrl.clearDates();
      await tester.pump();
      expect(c.read(gearOrderProvider).xsel, isEmpty);
      expect(find.byKey(const ValueKey('gear-extras-title')), findsNothing);
    });

    testWidgets('order $look: RPC missing → no section', (tester) async {
      final c = await _pump(tester, const GearOrderScreen(), v2: v2, overrides: _order(_Api(extrasOn: false)));
      c.read(gearOrderProvider.notifier).tapDay(DateTime(2026, 11, 20));
      await tester.pump(const Duration(milliseconds: 600));
      expect(find.byKey(const ValueKey('gear-extras-title')), findsNothing);
    });

    for (final lang in ['cs', 'de', 'uk']) {
      testWidgets('motorcycle edit $look $lang: saves itself, clears, falls back to what is free', (tester) async {
        final sent = <List<dynamic>>[];
        Object? answer = {'success': true};
        Map<String, int>? held;
        await _pump(
          tester,
          SingleChildScrollView(
            child: EditMotoExtras(
              bookingId: 'b', motoId: 'x', start: DateTime(2030, 6, 1), end: DateTime(2030, 6, 2),
              initial: const {'raincoat|': 1},
              onChanged: (v) => held = v,
              rpc: (fn, p) async {
                expect(fn, 'set_booking_gear_extras');
                expect(p['p_booking_id'], 'b');
                sent.add(p['p_extras'] as List);
                final a = answer;
                answer = {'success': true};
                return a;
              },
            ),
          ),
          v2: v2,
          lang: lang,
          overrides: [
            motoGearExtrasProvider.overrideWith((ref, q) async {
              expect(q.exclude, 'b');
              return const [
                GearExtra(key: 'raincoat', label: 'Combinaison de pluie Regenkombi', maxQty: 2),
                GearExtra(key: 'tankbag_small', label: 'Tankvak malý'),
              ];
            }),
          ],
        );
        await tester.pump();
        Future<void> settle() async {
          await tester.pump(const Duration(milliseconds: 700));
          await tester.pump();
          await tester.pump();
        }

        // zapisuje se vždy celý seznam
        await _tap(tester, _plus('raincoat', '', v2));
        await _tap(tester, _plus('tankbag_small', '', v2));
        await settle();
        expect(sent.last, [{'key': 'raincoat', 'size': null, 'qty': 2}, {'key': 'tankbag_small', 'size': null, 'qty': 1}]);
        await maybeShot(tester, _shot, 'moto_edit_extras_${look}_$lang');
        // tankvak mezitím pryč → uloží se, co je volné
        sent.clear();
        answer = {'success': false, 'error': 'out_of_stock', 'items': [{'key': 'tankbag_small', 'size': 'UNI', 'free': 0}]};
        await _tap(tester, _minus('raincoat', v2));
        await settle();
        expect(sent.last, [{'key': 'raincoat', 'size': null, 'qty': 1}]);
        expect(held, {'raincoat|': 1});
        // chyba serveru → výběr zpět na uložený stav
        answer = null;
        await _tap(tester, _minus('raincoat', v2));
        await settle();
        expect(held, {'raincoat|': 1});
        // zrušení všeho posílá prázdný seznam, i při okamžitém odchodu
        sent.clear();
        await _tap(tester, _minus('raincoat', v2));
        await tester.pumpWidget(const SizedBox());
        await tester.pump(const Duration(seconds: 1));
        expect(sent, [<dynamic>[]]);
        expect(tester.takeException(), isNull);
      });
    }

    for (final lang in ['cs', 'de', 'uk']) {
      testWidgets('motorcycle form $look $lang: free extras, pruned to the offer, hidden without dates', (tester) async {
        var offer = const [
          GearExtra(key: 'raincoat', label: 'Combinaison de pluie Regenkombi', desc: 'Set aus Jacke und Hose', maxQty: 2),
          GearExtra(key: 'tankbag_small', label: 'Tankvak malý'),
        ];
        final draft = StateProvider<BookingDraft>((_) => BookingDraft(motoId: 'x'));
        final c = await _pump(
          tester,
          SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Consumer(
              builder: (_, ref, __) => MotoGearExtras(
                draft: ref.watch(draft),
                motoId: 'x',
                onUpd: (fn) => ref.read(draft.notifier).state = fn(ref.read(draft)),
              ),
            ),
          ),
          v2: v2,
          lang: lang,
          overrides: [motoGearExtrasProvider.overrideWith((ref, q) async => offer)],
        );
        expect(find.byKey(const ValueKey('moto-gear-extras')), findsNothing);
        c.read(draft.notifier).state =
            c.read(draft).copyWith(startDate: () => DateTime(2030, 6, 1), endDate: () => DateTime(2030, 6, 2));
        await tester.pump();
        await tester.pump();
        expect(find.byKey(const ValueKey('moto-gear-extras')), findsOneWidget);
        await _tap(tester, _plus('raincoat', '', v2));
        await _tap(tester, _plus('tankbag_small', '', v2));
        expect(c.read(draft).gearExtras, {'raincoat|': 1, 'tankbag_small|': 1});
        await maybeShot(tester, _shot, 'moto_extras_${look}_$lang');
        // jiný termín: tankvak už volný není
        offer = [offer.first];
        c.read(draft.notifier).state = c.read(draft).copyWith(endDate: () => DateTime(2030, 6, 3));
        for (var i = 0; i < 4; i++) {
          await tester.pump();
        }
        expect(c.read(draft).gearExtras, {'raincoat|': 1});
        expect(tester.takeException(), isNull);
      });
    }
  }
}
