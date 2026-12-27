import 'dart:math' show Point;

import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:latlong2/latlong.dart';
import 'package:motogo_app/features/routes/map_fit.dart';

/// Mapa, která prvních [failFirst] posunů „ještě není hotová“ — stejně jako
/// flutter_map o snímek po `onMapReady` (hlášení chyb z iOS: LateInitializationError
/// `_interactiveViewerState` v `MapController.move`).
class _FakeCtrl implements MapController {
  _FakeCtrl({this.failFirst = 0});

  int failFirst;
  final moves = <({LatLng center, double zoom})>[];
  int calls = 0;

  @override
  MapCamera get camera => MapCamera(
        crs: const Epsg3857(),
        center: const LatLng(49.5, 15.5),
        zoom: 8,
        rotation: 0,
        nonRotatedSize: const Point<double>(400, 300),
      );

  @override
  bool move(LatLng center, double zoom, {Offset offset = Offset.zero, String? id}) {
    calls++;
    if (calls <= failFirst) {
      throw StateError('mapa ještě není hotová');
    }
    moves.add((center: center, zoom: zoom));
    return true;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

const _a = LatLng(49.20, 15.00);
const _b = LatLng(49.80, 16.20);

void main() {
  testWidgets('hotová mapa: jeden posun na ohraničení, žádné opakování', (tester) async {
    final c = _FakeCtrl();
    fitMapSafe(c, const [_a, _b]);
    await tester.pump();
    await tester.pump();
    expect(c.calls, 1);
    expect(c.moves.single.zoom, isNot(13));
    expect(c.moves.single.center.latitude, closeTo(49.5, 0.05));
  });

  testWidgets('mapa ještě není hotová: chyba neprojde ven a po snímku se dorovná', (tester) async {
    // 1. pokus: posun na ohraničení i záložní posun na střed selžou.
    final c = _FakeCtrl(failFirst: 2);
    fitMapSafe(c, const [_a, _b]);
    expect(c.moves, isEmpty);
    await tester.pump();
    expect(c.moves.length, 1);
    expect(c.moves.single.zoom, isNot(13), reason: 'po opakování platí ohraničení, ne nouzový střed');
    await tester.pump();
    expect(c.calls, 3, reason: 'po úspěchu se už nic neopakuje');
  });

  testWidgets('jediný bod: střed s daným přiblížením, i když první pokus selže', (tester) async {
    final c = _FakeCtrl(failFirst: 1);
    fitMapSafe(c, const [_a], singleZoom: 12);
    await tester.pump();
    expect(c.moves.single.zoom, 12);
    expect(c.moves.single.center, _a);
  });

  testWidgets('mapa se nepřipraví nikdy: konečný počet pokusů, žádná výjimka', (tester) async {
    final c = _FakeCtrl(failFirst: 1000);
    fitMapSafe(c, const [_a, _b]);
    for (var i = 0; i < 10; i++) {
      await tester.pump();
    }
    expect(c.moves, isEmpty);
    expect(c.calls, 8, reason: '1 + 3 opakování, v každém 2 posuny');
    expect(tester.takeException(), isNull);
  });

  testWidgets('bez platných bodů se nic neděje', (tester) async {
    final c = _FakeCtrl();
    fitMapSafe(c, const [LatLng(double.nan, 15)]);
    await tester.pump();
    expect(c.calls, 0);
  });

  testWidgets('moveMapSafe: hotová mapa = jeden obyčejný posun', (tester) async {
    final c = _FakeCtrl();
    moveMapSafe(c, _a, 14);
    await tester.pump();
    expect(c.calls, 1);
    expect(c.moves.single, (center: _a, zoom: 14.0));
  });

  testWidgets('moveMapSafe: mapa ještě není hotová → chyba neprojde ven, po snímku se posune', (tester) async {
    final c = _FakeCtrl(failFirst: 2);
    moveMapSafe(c, _b, 11);
    expect(c.moves, isEmpty);
    await tester.pump();
    expect(c.moves, isEmpty);
    await tester.pump();
    expect(c.moves.single, (center: _b, zoom: 11.0));
    await tester.pump();
    expect(c.calls, 3, reason: 'po úspěchu se už nic neopakuje');
  });

  testWidgets('moveMapSafe: mapa se nepřipraví nikdy → konečný počet pokusů; neplatné místo se přeskočí', (tester) async {
    final c = _FakeCtrl(failFirst: 1000);
    moveMapSafe(c, _a, 14);
    for (var i = 0; i < 10; i++) {
      await tester.pump();
    }
    expect(c.calls, 4);
    final d = _FakeCtrl();
    moveMapSafe(d, const LatLng(double.nan, 15), 14);
    await tester.pump();
    expect(d.calls, 0);
  });
}
