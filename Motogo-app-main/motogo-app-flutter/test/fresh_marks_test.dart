// Červené tečky „nové od poslední návštěvy“ (core/fresh_marks.dart):
// faktury, dokumenty a smlouvy, rezervace.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/fresh_marks.dart';

class _Mem implements FreshStore {
  final data = <String, List<String>>{};
  int writes = 0;
  @override
  Future<List<String>?> read(String key) async => data[key];
  @override
  Future<void> write(String key, List<String> ids) async {
    writes++;
    data[key] = List.of(ids);
  }
}

class _Src {
  String? uid = 'u1';
  final ids = <FreshKind, List<String>?>{
    FreshKind.invoices: ['i1', 'i2'],
    FreshKind.contracts: ['c1'],
    FreshKind.bookings: ['b1'],
  };
  final fail = <FreshKind>{};
  int calls = 0;

  Future<List<String>?> get(FreshKind k) async {
    calls++;
    if (fail.contains(k)) throw StateError('síť');
    final l = ids[k];
    return l == null ? null : List.of(l);
  }

  FreshMarks marks(_Mem store) => FreshMarks(ids: get, userId: () => uid, store: store);
}

void main() {
  test('první spuštění: vše dosavadní je viděné, nic nesvítí', () async {
    final src = _Src(), store = _Mem();
    final m = src.marks(store);
    await m.refresh();
    expect(m.state, const FreshCounts());
    expect(store.data['fresh_seen_invoices_u1'], ['i1', 'i2']);
    expect(store.data['fresh_seen_bookings_u1'], ['b1']);
  });

  test('nová faktura, dokument i rezervace rozsvítí tečku; otevření ji zhasne', () async {
    final src = _Src(), store = _Mem();
    final m = src.marks(store);
    await m.refresh();
    src.ids[FreshKind.invoices] = ['i3', 'i1', 'i2'];
    src.ids[FreshKind.contracts] = ['c3', 'c2', 'c1'];
    src.ids[FreshKind.bookings] = ['b2', 'b1'];
    await m.refresh();
    expect(m.state, const FreshCounts(invoices: 1, contracts: 2, bookings: 1));

    await m.markSeen(FreshKind.contracts);
    expect(m.state, const FreshCounts(invoices: 1, bookings: 1));
    await m.markSeen(FreshKind.bookings);
    await m.markSeen(FreshKind.invoices);
    expect(m.state, const FreshCounts());

    // Po restartu appky (nová instance, stejné úložiště) zůstává zhasnuto…
    final again = src.marks(store);
    await again.refresh();
    expect(again.state, const FreshCounts());
    // …a další nová položka svítí znovu.
    src.ids[FreshKind.bookings] = ['b3', 'b2', 'b1'];
    await again.refresh();
    expect(again.state.bookings, 1);
  });

  test('chyba sítě ani nenačtený seznam nezaloží „vše viděno“ naprázdno', () async {
    final src = _Src(), store = _Mem();
    src.fail.add(FreshKind.invoices);
    src.ids[FreshKind.bookings] = null;
    final m = src.marks(store);
    await m.refresh();
    expect(store.data.containsKey('fresh_seen_invoices_u1'), isFalse);
    expect(store.data.containsKey('fresh_seen_bookings_u1'), isFalse);
    expect(m.state, const FreshCounts());

    src.fail.clear();
    src.ids[FreshKind.bookings] = ['b1'];
    await m.refresh();
    expect(m.state, const FreshCounts()); // první úspěšné načtení = výchozí stav
    src.ids[FreshKind.invoices] = ['i9', 'i1', 'i2'];
    src.fail.add(FreshKind.contracts); // výpadek jednoho druhu nezhasne ostatní
    await m.refresh();
    expect(m.state, const FreshCounts(invoices: 1));
  });

  test('značky jsou na účet; odhlášení tečky zhasne', () async {
    final src = _Src(), store = _Mem();
    final m = src.marks(store);
    await m.refresh();
    src.ids[FreshKind.invoices] = ['i3', 'i1', 'i2'];
    await m.refresh();
    expect(m.state.invoices, 1);

    src.uid = null;
    m.poke();
    await m.refresh();
    expect(m.state, const FreshCounts());

    src.uid = 'u2'; // jiný účet na stejném telefonu = vlastní výchozí stav
    await m.refresh();
    expect(m.state, const FreshCounts());
    expect(store.data['fresh_seen_invoices_u2'], ['i3', 'i1', 'i2']);

    src.uid = 'u1'; // původní účet má svou tečku dál
    await m.refresh();
    expect(m.state.invoices, 1);
  });

  test('poke se neptá častěji než jednou za minGap', () async {
    final src = _Src(), store = _Mem();
    final m = src.marks(store);
    m.poke();
    await m.refresh();
    final after = src.calls;
    m.poke();
    m.poke();
    await Future<void>.delayed(Duration.zero);
    expect(src.calls, after);
  });

  test('zrušená položka (zmizí ze seznamu) tečku nenechá viset', () async {
    final src = _Src(), store = _Mem();
    final m = src.marks(store);
    await m.refresh();
    src.ids[FreshKind.bookings] = ['b2', 'b1'];
    await m.refresh();
    expect(m.state.bookings, 1);
    src.ids[FreshKind.bookings] = ['b1'];
    await m.refresh();
    expect(m.state.bookings, 0);
  });

  testWidgets('FreshSeen: otevřená obrazovka označí své položky za viděné', (t) async {
    final src = _Src(), store = _Mem();
    late FreshMarks m;
    final container = ProviderContainer(overrides: [
      freshMarksProvider.overrideWith((ref) => m = src.marks(store)),
    ]);
    addTearDown(container.dispose);
    container.read(freshMarksProvider);
    await t.runAsync(() => m.refresh());
    src.ids[FreshKind.invoices] = ['i3', 'i1', 'i2'];
    src.ids[FreshKind.contracts] = ['c2', 'c1'];
    await t.runAsync(() => m.refresh());
    expect(container.read(freshMarksProvider), const FreshCounts(invoices: 1, contracts: 1));

    await t.pumpWidget(UncontrolledProviderScope(
      container: container,
      child: const MaterialApp(home: FreshSeen(kind: FreshKind.invoices, child: Text('Faktury'))),
    ));
    await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
    await t.pump();
    expect(find.text('Faktury'), findsOneWidget);
    // Jen svůj druh — dokumenty svítí dál.
    expect(container.read(freshMarksProvider), const FreshCounts(contracts: 1));

    // Přibude další faktura, zatímco je seznam otevřený → hned viděná.
    src.ids[FreshKind.invoices] = ['i4', 'i3', 'i1', 'i2'];
    await t.runAsync(() => m.refresh());
    await t.pump();
    await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
    expect(container.read(freshMarksProvider).invoices, 0);
  });
}
