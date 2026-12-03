// Společné pomůcky testů „Přidat kus“ (výpůjčka jen výbavy): výpůjčka se
// dvěma druhy, náhradní server a obrazovka úprav v obou vzhledech.
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/core/router.dart';
import 'package:motogo_app/core/v2/flag/v2_scope.dart';
import 'package:motogo_app/core/v2/rank/rank_provider.dart';
import 'package:motogo_app/core/v2/rank/rank_tokens.dart';
import 'package:motogo_app/core/v2/widgets/mg_cta.dart';
import 'package:motogo_app/features/reservations/gear/gear_add_api.dart';
import 'package:motogo_app/features/reservations/gear/gear_edit_screen.dart';
import 'package:motogo_app/features/reservations/reservation_models.dart';
import 'package:supabase_flutter/supabase_flutter.dart' show PostgrestException;

import 'v2/screens/gear_display_test.dart' show gearOverrides;
import 'v2/support/v2_harness.dart';

String _d(int offset) {
  final n = DateTime.now().add(Duration(days: offset));
  return '${n.year}-${n.month.toString().padLeft(2, '0')}-${n.day.toString().padLeft(2, '0')}';
}

/// Výpůjčka s helmou a rukavicemi (2 dny) — bunda, kalhoty a boty jdou přidat.
Reservation addRes({String pay = 'paid', String status = 'reserved'}) => Reservation.fromGearRpc({
      'id': 'gear0000-1111-2222-3333-444455556677',
      'status': status,
      'payment_status': pay,
      'booking_source': 'web',
      'start_date': _d(5),
      'end_date': _d(6),
      'pickup_time': '10:00',
      'branch': {
        'id': 'br', 'name': 'MotoGo24 Velké Němčice', 'address': 'Boudky', 'city': 'Velké Němčice',
        'type': 'samoobslužná', 'gps_lat': 49.0, 'gps_lng': 16.6,
      },
      'lines': [
        {'key': 'helmet', 'kind': 'item', 'label': 'Helma', 'includes': ['helmet'], 'sizes': {'helmet': 'M'}, 'price_per_day': 100},
        {'key': 'gloves', 'kind': 'item', 'label': 'Rukavice', 'includes': ['gloves'], 'sizes': {'gloves': 'M'}, 'price_per_day': 50},
      ],
      'per_day': 150,
      'total': 300,
      'created_at': DateTime.now().toUtc().toIso8601String(),
    });

/// Odpověď `get_gear_add_options`: bunda (L vyprodaná, 4XL samoobsluha
/// nevydává), boty (doplní komplet → bez doplatku), kalhoty bez velikostí.
Map<String, dynamic> addOptions({String mode = 'paid'}) => {
      'success': true,
      'editable': true,
      'mode': mode,
      'items': [
        {
          'key': 'jacket', 'label': 'Bunda', 'added_per_day': 100, 'surcharge': 200,
          'sizes': [
            {'size': 'M', 'available': true},
            {'size': 'L', 'available': false, 'reason': 'out_of_stock'},
            {'size': '4XL', 'available': false, 'reason': 'self_service'},
          ],
        },
        {
          'key': 'boots', 'label': 'Boty', 'added_per_day': 0, 'surcharge': 0, 'forms_set': true,
          'sizes': [
            {'size': '42', 'available': true},
            {'size': '43', 'available': true},
          ],
        },
        {'key': 'pants', 'label': 'Kalhoty', 'added_per_day': 100, 'surcharge': 200},
      ],
    };

/// Náhled / výsledek `customer_add_gear_item` podle druhu.
Map<String, dynamic> addQuote(String key, String size, {String mode = 'paid', bool dry = true}) {
  final free = key == 'boots';
  final sur = free ? 0 : 200;
  final pay = mode == 'paid' && sur > 0;
  return {
    'success': true, 'dry_run': dry, 'applied': !dry, 'key': key, 'size': size, 'mode': mode,
    'payment_required': pay, 'amount_due': pay ? sur : 0, 'surcharge': sur, 'days': 2, 'charged_days': 2,
    'added_per_day': free ? 0 : 100, 'old_per_day': 150, 'new_per_day': free ? 150 : 250,
    'forms_set': free, if (free) 'set_key': 'set_no_jacket', if (free) 'set_label': 'Komplet bez bundy',
    'old_total': 300, 'new_total': 300 + sur,
  };
}

/// Náhradní server. [offer] null = funkce neexistuje (PGRST202).
class FakeGearAddApi extends GearAddApi {
  Map<String, dynamic>? offer;
  String mode;
  /// Vlastní odpověď `customer_add_gear_item` (null = [addQuote]).
  Map<String, dynamic>? Function(Map<String, dynamic> p)? onAdd;
  final calls = <String>[];
  FakeGearAddApi({this.offer, this.mode = 'paid', this.onAdd});

  int count(String prefix) => calls.where((c) => c.startsWith(prefix)).length;

  @override
  Future<Object?> rpc(String fn, Map<String, dynamic> params) async {
    if (fn == 'get_gear_add_options') {
      calls.add('options');
      if (offer == null) {
        throw const PostgrestException(message: 'Could not find the function', code: 'PGRST202');
      }
      return offer;
    }
    final dry = params['p_dry_run'] == true;
    calls.add('${dry ? 'dry' : 'add'} ${params['p_key']} ${params['p_size']}');
    return onAdd?.call(params) ??
        addQuote('${params['p_key']}', '${params['p_size']}', mode: mode, dry: dry);
  }
}

/// Obrazovka úprav výpůjčky výbavy v daném vzhledu; vrací počet načtení.
Future<List<int>> pumpGearEdit(
  WidgetTester t,
  FakeGearAddApi api, {
  Reservation? res,
  bool v2 = true,
  String lang = 'cs',
  Size size = const Size(412, 4000),
}) async {
  final r = res ?? addRes();
  final reloads = <int>[];
  await pumpV2(
    t,
    GearEditScreen(res: r, onBack: () {}, onReload: () async => reloads.add(1)),
    size: size,
    v2: v2,
    lang: lang,
    scaffold: false,
    overrides: [...gearOverrides([r]), gearAddApiProvider.overrideWithValue(api)],
  );
  await t.pump(const Duration(milliseconds: 600));
  return reloads;
}

/// Totéž s routerem (platba doplatku otevírá `/payment`). Vrací kontejner
/// kvůli čtení `paymentContextProvider`.
Future<ProviderContainer> pumpGearEditRouted(WidgetTester t, FakeGearAddApi api, {bool v2 = true}) async {
  final r = addRes();
  t.view.physicalSize = const Size(412, 4000) * 2;
  t.view.devicePixelRatio = 2;
  addTearDown(t.view.reset);
  final router = GoRouter(routes: [
    GoRoute(path: '/', builder: (_, __) => GearEditScreen(res: r, onBack: () {}, onReload: () async {})),
    GoRoute(path: Routes.payment, builder: (_, __) => const Scaffold(body: Text('PLATBA'))),
    GoRoute(path: '/reservations/:id', builder: (_, __) => const Scaffold(body: Text('DETAIL'))),
  ]);
  addTearDown(router.dispose);
  late ProviderContainer box;
  await t.pumpWidget(ProviderScope(
    overrides: [
      rankTokensProvider.overrideWithValue(RankTokens.forLevel(3)),
      rankArcPctProvider.overrideWithValue(50),
      ...gearOverrides([r]),
      gearAddApiProvider.overrideWithValue(api),
    ],
    child: Consumer(builder: (context, ref, _) {
      box = ProviderScope.containerOf(context);
      return MaterialApp.router(
        routerConfig: router,
        locale: const Locale('cs'),
        supportedLocales: supportedLocales,
        localizationsDelegates: const [
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        theme: v2 ? v2TestTheme() : legacyTestTheme(),
        builder: (context, c) => MgV2Scope(
          enabled: v2,
          child: MediaQuery(data: MediaQuery.of(context).copyWith(textScaler: TextScaler.noScaling), child: c!),
        ),
      );
    }),
  ));
  await t.pump(const Duration(milliseconds: 600));
  return box;
}

Finder addKey(String k) => find.byKey(ValueKey(k));

/// Klepnutí + doběhnutí odpovědi serveru a animací.
Future<void> tapAdd(WidgetTester t, String key) async {
  await t.ensureVisible(addKey(key));
  await t.tap(addKey(key));
  await t.pump(const Duration(milliseconds: 100));
  await t.pump(const Duration(milliseconds: 500));
}

/// Co říká potvrzovací tlačítko: v2 = krátký popisek + částka (celá věta pro
/// čtečku), starý vzhled = celá věta.
void expectAddCta(WidgetTester t, {required bool v2, required String full, String? short, String? price}) {
  if (v2) {
    final cta = t.widget<MgCta>(addKey('gear-add-cta'));
    expect(cta.label, short ?? full);
    expect(cta.price, price);
    expect(cta.semanticLabel, full);
    expect(cta.enabled, isTrue);
  } else {
    expect(find.descendant(of: addKey('gear-add-cta'), matching: find.textContaining(full)), findsOneWidget);
  }
}

/// Chyby vykreslení (přetečení…) zachycené během [body] — test kvůli nim
/// nespadne, vyhodnotí je volající (srovnání s obrazovkou bez sekce).
Future<List<String>> renderErrorsDuring(Future<void> Function() body) async {
  final seen = <String>[];
  final old = FlutterError.onError;
  FlutterError.onError = (d) => seen.add(d.exceptionAsString());
  try {
    await body();
  } finally {
    FlutterError.onError = old;
  }
  return seen;
}
