import 'package:flutter/widgets.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

/// Bezpečné přizpůsobení kamery na body trasy.
///
/// Degenerované ohraničení (všechny body ~stejné, případně jediný bod) dá ve
/// flutter_map při `CameraFit.bounds` NaN/nekonečný zoom → v dlaždicové vrstvě
/// spadne appka na `Unsupported operation: Infinity or NaN toInt`
/// (`_TileLayerState._clampToNativeZoom`). Řešíme tím, že u zanedbatelného
/// rozpětí jen odcentrujeme s daným zoomem a spočtený zoom vždy ohlídáme na
/// konečnou hodnotu.
void fitMapSafe(
  MapController ctrl,
  List<LatLng> points, {
  EdgeInsets padding = const EdgeInsets.all(36),
  double singleZoom = 13,
  double maxZoom = 16,
}) {
  _fitAttempt(ctrl, points, padding, singleZoom, maxZoom, 0);
}

/// Kolikrát nejvýš zkusit přizpůsobení znovu, když mapa ještě není hotová.
const _fitRetries = 3;

/// Jeden pokus o přizpůsobení. `onMapReady` přijde z flutter_map o snímek
/// dřív, než má mapa připravenou vrstvu gest — `MapController.move` pak hodí
/// `LateInitializationError: Field '_interactiveViewerState'` (hlášení chyb
/// z iOS 10/2026: mapa jízdy hned po startu appky). Nic se tím nerozbije, jen
/// kamera zůstane na výchozím místě; proto to po dalším snímku zkusíme znovu.
void _fitAttempt(
  MapController ctrl,
  List<LatLng> points,
  EdgeInsets padding,
  double singleZoom,
  double maxZoom,
  int attempt,
) {
  final pts = points
      .where((p) => p.latitude.isFinite && p.longitude.isFinite)
      .toList();
  if (pts.isEmpty) return;

  double minLat = pts.first.latitude, maxLat = pts.first.latitude;
  double minLng = pts.first.longitude, maxLng = pts.first.longitude;
  for (final p in pts) {
    if (p.latitude < minLat) minLat = p.latitude;
    if (p.latitude > maxLat) maxLat = p.latitude;
    if (p.longitude < minLng) minLng = p.longitude;
    if (p.longitude > maxLng) maxLng = p.longitude;
  }
  final center = LatLng((minLat + maxLat) / 2, (minLng + maxLng) / 2);

  // Rozpětí menší než ~50 m → ber jako jeden bod (fitCamera by dal ∞/NaN zoom).
  const eps = 0.0005; // ~50 m
  final single = maxLat - minLat < eps && maxLng - minLng < eps;
  if (!single) {
    try {
      final cam = CameraFit.bounds(
        bounds: LatLngBounds(LatLng(minLat, minLng), LatLng(maxLat, maxLng)),
        padding: padding,
      ).fit(ctrl.camera);
      final z = cam.zoom.isFinite ? cam.zoom.clamp(3.0, maxZoom) : singleZoom;
      ctrl.move(cam.center, z);
      return;
    } catch (_) {
      // nepovedený výpočet NEBO mapa ještě není hotová → střed níže
    }
  }
  try {
    ctrl.move(center, singleZoom);
  } catch (_) {
    // Ani prostý posun neprošel = mapa není připravená (nebo už zanikla).
    if (attempt < _fitRetries) {
      _retryNextFrame(ctrl, pts, padding, singleZoom, maxZoom, attempt);
    }
  }
}

/// Bezpečný posun kamery na jedno místo — stejná pojistka jako [fitMapSafe]:
/// když mapa ještě není hotová (první snímek po otevření obrazovky, poloha
/// dorazila dřív než mapa), chyba neprojde ven a posun se po dalším snímku
/// zopakuje. Hotová mapa = obyčejné `ctrl.move`.
void moveMapSafe(MapController ctrl, LatLng center, double zoom, [int attempt = 0]) {
  if (!center.latitude.isFinite || !center.longitude.isFinite || !zoom.isFinite) return;
  try {
    ctrl.move(center, zoom);
  } catch (_) {
    if (attempt >= _fitRetries) return;
    final binding = WidgetsBinding.instance;
    binding.addPostFrameCallback((_) => moveMapSafe(ctrl, center, zoom, attempt + 1));
    binding.ensureVisualUpdate();
  }
}

void _retryNextFrame(
  MapController ctrl,
  List<LatLng> pts,
  EdgeInsets padding,
  double singleZoom,
  double maxZoom,
  int attempt,
) {
  final binding = WidgetsBinding.instance;
  binding.addPostFrameCallback((_) {
    _fitAttempt(ctrl, pts, padding, singleZoom, maxZoom, attempt + 1);
  });
  binding.ensureVisualUpdate();
}
