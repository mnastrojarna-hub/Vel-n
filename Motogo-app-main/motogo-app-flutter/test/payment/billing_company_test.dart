// Fakturace na firmu (5.0.6) a odkaz „Dokončit rezervaci“ z e-mailu.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/pay_link_gate.dart';
import 'package:motogo_app/features/payment/bank/billing_company.dart';

void main() {
  final calls = <(String, Map<String, dynamic>)>[];
  Object? Function(String fn, Map<String, dynamic> p) answer = (_, __) => {'success': true};

  setUp(() {
    calls.clear();
    BillingCompanyApi.hook = (fn, p) async {
      calls.add((fn, p));
      return answer(fn, p);
    };
  });
  tearDown(() => BillingCompanyApi.hook = null);

  Future<BuildContext> ctx(WidgetTester tester) async {
    late BuildContext c;
    await tester.pumpWidget(MaterialApp(home: Builder(builder: (x) {
      c = x;
      return const SizedBox();
    })));
    return c;
  }

  testWidgets('uložená firma se načte a beze změny se znovu neukládá', (tester) async {
    answer = (fn, _) => fn == 'get_my_billing_company'
        ? {'success': true, 'has_company': true, 'company_name': 'Firma s.r.o.', 'ico': '12345678', 'dic': 'CZ12345678', 'company_address': 'Ulice 1'}
        : {'success': true};
    final c = BillingCompanyCtrl();
    await c.ensureLoaded();
    expect(c.on, isTrue);
    expect(c.ico.text, '12345678');
    expect(await c.commit(await ctx(tester)), isTrue);
    expect(calls.where((e) => e.$1 == 'set_my_billing_company'), isEmpty);
  });

  testWidgets('smazané DIČ jde jako null (server ho smaže)', (tester) async {
    answer = (fn, _) => fn == 'get_my_billing_company'
        ? {'success': true, 'has_company': true, 'company_name': 'Firma s.r.o.', 'ico': '12345678', 'dic': 'CZ12345678', 'company_address': 'Ulice 1'}
        : {'success': true};
    final c = BillingCompanyCtrl();
    await c.ensureLoaded();
    c.dic.clear();
    expect(await c.commit(await ctx(tester)), isTrue);
    final p = calls.last.$2;
    expect(p['p_dic'], isNull);
    expect(p['p_ico'], '12345678');
    expect(p['p_clear'], isFalse);
  });

  testWidgets('bez názvu / IČO chyba, chyba serveru = text', (tester) async {
    answer = (fn, _) => fn == 'get_my_billing_company' ? {'success': true, 'has_company': false} : {'success': false, 'error': 'bad_ico'};
    final c = BillingCompanyCtrl();
    await c.ensureLoaded();
    expect(c.on, isFalse);
    expect(await c.commit(await ctx(tester)), isTrue, reason: 'nic zadané = nic se nemění');
    c.toggle(true);
    expect(await c.commit(await ctx(tester)), isFalse);
    expect(c.error, 'bcErrEmpty');
    c.name.text = 'A';
    c.ico.text = 'x';
    expect(await c.commit(await ctx(tester)), isFalse);
    expect(c.error, 'bcErrIco');
  });

  testWidgets('RPC chybí = doklady na jméno jako dnes', (tester) async {
    BillingCompanyApi.hook = (_, __) async => throw StateError('PGRST202');
    final c = BillingCompanyCtrl();
    await c.ensureLoaded();
    expect(c.loaded, isTrue);
    expect(c.on, isFalse);
  });

  group('odkaz z e-mailu', () {
    setUp(PayLinkGate.resetHandled);
    tearDown(() => PayLinkGate.fetchHook = null);

    testWidgets('neplatné id nic nenačte, platné jednou', (tester) async {
      final asked = <String>[];
      PayLinkGate.fetchHook = (id) async {
        asked.add(id);
        return null;
      };
      const id = '393fe900-28da-dc1d-a5ff-84f183a9c533';
      for (final p in ['x', '', null, id, id]) {
        await tester.pumpWidget(ProviderScope(child: MaterialApp(home: PayLinkGate(key: UniqueKey(), payId: p, child: const SizedBox()))));
        await tester.pump();
      }
      expect(asked, [id]);
    });
  });
}
