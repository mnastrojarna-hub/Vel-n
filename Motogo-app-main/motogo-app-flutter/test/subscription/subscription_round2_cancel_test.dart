// Storno zdarma pro předplatitele (P13 A1 / B2): náhled storna bere procento
// a částku ze serveru (`get_booking_cancel_terms`) v OBOU vzhledech; bez
// odpovědi serveru se počítá jako dřív (pásma).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:motogo_app/core/currency.dart';
import 'package:motogo_app/core/i18n/translations.dart';
import 'package:motogo_app/core/supabase_client.dart';
import 'package:motogo_app/features/reservations/reservation_models.dart';
import 'package:motogo_app/features/reservations/v2/res_cancel_v2.dart';
import 'package:motogo_app/features/reservations/widgets/res_cancel_dialog.dart';
import 'package:motogo_app/features/subscription/subscription_provider.dart';
import 'package:motogo_app/features/subscription/subscription_terms.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../v2/support/fakes_home.dart' show mockPathProvider;
import '../v2/support/fakes_reservations.dart';
import '../v2/support/v2_harness.dart';

String _t(String key) => translations['cs']?[key] ?? key;

Future<void> _open(WidgetTester t, Reservation r, CancelTerms? terms, {required bool v2}) async {
  await pumpV2(
    t,
    Builder(
      builder: (c) => Center(
        child: TextButton(
          onPressed: () => showDialog(context: c, builder: (_) => ResCancelDialog(reservation: r)),
          child: const Text('OPEN'),
        ),
      ),
    ),
    v2: v2,
    overrides: [
      ...resOverrides(list: [r]),
      bookingCancelTermsProvider.overrideWith((ref, id) async => terms),
    ],
  );
  await t.tap(find.text('OPEN'));
  for (var i = 0; i < 6; i++) {
    await t.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  setUpAll(() async {
    await loadMontserrat();
    registerReservationStrings();
    mockPathProvider();
    SharedPreferences.setMockInitialValues({});
    await Supabase.initialize(
      url: MotoGoSupabase.url,
      publishableKey: 'test-anon',
      httpClient: MockClient((req) async => http.Response('[]', 200, headers: {'content-type': 'application/json'})),
      authOptions: const FlutterAuthClientOptions(
          localStorage: EmptyLocalStorage(), detectSessionInUri: false, autoRefreshToken: false),
      debug: false,
    );
  });

  // Začíná zítra → pásma dávají méně než 100 %.
  final soon = resv('p2', status: 'reserved', from: 1, to: 3, self: false);
  final localPct = StornoCalc.effectiveRefundPercent(soon.startDate, soon);
  const free = CancelTerms(refundPct: 100, freeCancel: true, reason: 'subscriber');

  test('výchozí stav: zítřejší rezervace nemá podle pásem 100 %', () => expect(localPct, lessThan(100)));

  testWidgets('v2: předplatitel vidí 100 % a poznámku o stornu zdarma', (t) async {
    await _open(t, soon, free, v2: true);
    final dlg = t.widget<ResCancelConfirmV2>(find.byType(ResCancelConfirmV2));
    expect(dlg.pct, 100);
    expect(dlg.refundLine, contains(Money.czk(soon.totalPrice)));
    expect(dlg.refundLine, contains(_t('subCancelFreeNote')));
    expect(t.takeException(), isNull);
  });

  testWidgets('starý vzhled: 100 % a poznámka místo pravidel storna', (t) async {
    await _open(t, soon, free, v2: false);
    expect(find.text(_t('subCancelFreeNote')), findsOneWidget);
    expect(find.text(_t('stornoRules')), findsNothing);
    expect(find.textContaining('100'), findsWidgets);
    expect(t.takeException(), isNull);
  });

  for (final v2 in [true, false]) {
    testWidgets('${v2 ? 'v2' : 'starý'}: bez odpovědi serveru platí dnešní pásma, žádný nový text', (t) async {
      await _open(t, soon, null, v2: v2);
      if (v2) {
        final dlg = t.widget<ResCancelConfirmV2>(find.byType(ResCancelConfirmV2));
        expect(dlg.pct, localPct);
        expect(dlg.refundLine, isNot(contains(_t('subCancelFreeNote'))));
      } else {
        expect(find.text(_t('stornoRules')), findsOneWidget);
        expect(find.text(_t('subCancelFreeNote')), findsNothing);
      }
      expect(t.takeException(), isNull);
    });
  }

  testWidgets('v2: procento a částka ze serveru i bez storna zdarma (pásma počítá server)', (t) async {
    await _open(t, soon, const CancelTerms(refundPct: 50, refundAmount: 1234), v2: true);
    final dlg = t.widget<ResCancelConfirmV2>(find.byType(ResCancelConfirmV2));
    expect(dlg.pct, 50);
    expect(dlg.refundLine, contains(Money.czk(1234)));
    expect(dlg.refundLine, isNot(contains(_t('subCancelFreeNote'))));
  });
}
