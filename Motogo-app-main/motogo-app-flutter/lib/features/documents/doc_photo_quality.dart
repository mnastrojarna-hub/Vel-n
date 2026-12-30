import 'dart:math' as math;
import 'dart:typed_data';

import 'package:image/image.dart' as img;

/// Kvalita fotek dokladů (2026-12-30): plné rozlišení foťáku, výřez přesně podle
/// rámečku na obrazovce (doklad vždy stejně velký) a měření ostrosti.
/// Čistá logika bez Flutteru — běží v izolátu přes `compute` a má testy.
/// Stejné měření ostrosti má web (`pages-rezervace-camera.js`) i Velín.

/// Nejdelší strana ukládané fotky a kvalita JPEG.
const int kDocPhotoMaxSide = 2400;
const int kDocPhotoJpegQuality = 88;

/// Rámeček na obrazovce — MUSÍ sedět s `DocumentFramePainter`.
const double kDocFrameWidthFactor = 0.85;
const double kDocFrameShiftUp = 30;
double docFrameAspect(bool isPassport) => isPassport ? 1.42 : 1.586;

/// Výřez v souřadnicích náhledu kamery (0–1).
class DocCrop {
  final double left, top, right, bottom;
  const DocCrop(this.left, this.top, this.right, this.bottom);
  double get width => right - left;
  double get height => bottom - top;
}

/// Obdélník náhledu kamery na obrazovce: `CameraPreview` ve `Center` se vejde
/// celý (contain). [previewAspect] = šířka / výška náhledu na výšku.
({double left, double top, double width, double height}) docPreviewRect(
    double screenW, double screenH, double previewAspect) {
  var w = screenW;
  var h = w / previewAspect;
  if (h > screenH) {
    h = screenH;
    w = h * previewAspect;
  }
  return (left: (screenW - w) / 2, top: (screenH - h) / 2, width: w, height: h);
}

/// Rámeček → výřez v náhledu, s rezervou [margin] (díl šířky rámečku) na
/// každé straně. `null` = rámeček do náhledu nezasahuje rozumně → neořezávat.
DocCrop? docFrameCrop({
  required double screenW,
  required double screenH,
  required double previewAspect,
  required bool isPassport,
  double margin = 0.06,
}) {
  if (screenW <= 0 || screenH <= 0 || previewAspect <= 0) return null;
  final p = docPreviewRect(screenW, screenH, previewAspect);
  final fw = screenW * kDocFrameWidthFactor;
  final fh = fw / docFrameAspect(isPassport);
  final cx = screenW / 2, cy = screenH / 2 - kDocFrameShiftUp;
  final m = fw * margin;
  double nx(double x) => ((x - p.left) / p.width).clamp(0.0, 1.0);
  double ny(double y) => ((y - p.top) / p.height).clamp(0.0, 1.0);
  final c = DocCrop(nx(cx - fw / 2 - m), ny(cy - fh / 2 - m),
      nx(cx + fw / 2 + m), ny(cy + fh / 2 + m));
  if (c.width < 0.3 || c.height < 0.08) return null;
  return c;
}

/// Střed rámečku v souřadnicích náhledu (0–1) — bod ostření.
({double x, double y}) docFrameFocusPoint(
    double screenW, double screenH, double previewAspect) {
  if (screenW <= 0 || screenH <= 0 || previewAspect <= 0) return (x: 0.5, y: 0.5);
  final p = docPreviewRect(screenW, screenH, previewAspect);
  final y = ((screenH / 2 - kDocFrameShiftUp - p.top) / p.height).clamp(0.1, 0.9);
  return (x: 0.5, y: y);
}

/// Zadání pro izolát.
class DocPhotoJob {
  final Uint8List bytes;
  final DocCrop? crop;
  final double previewAspect;
  const DocPhotoJob(this.bytes, {this.crop, this.previewAspect = 9 / 16});
}

/// Výsledek: JPEG k odeslání, rozměr, ostrost.
class DocPhotoOut {
  final Uint8List bytes;
  final int width, height;
  final double score;
  final bool blurry;
  final bool cropped;
  const DocPhotoOut(this.bytes,
      {this.width = 0, this.height = 0, this.score = -1, this.blurry = false, this.cropped = false});
}

/// Výřez v bodech fotky. Náhled bereme jako vystředěný výřez fotky (fotka
/// může mít širší záběr, např. 4:3 proti 16:9) — chyba jde směrem k větší
/// rezervě, nikdy k uříznutí dokladu.
({int x, int y, int w, int h})? docCropPixels(
    int photoW, int photoH, DocCrop crop, double previewAspect) {
  if (photoW <= 0 || photoH <= 0 || photoW > photoH) return null; // fotka naležato → neořezávat
  final scale = math.min(photoW / previewAspect, photoH / 1.0);
  final pw = previewAspect * scale, ph = scale;
  final ox = (photoW - pw) / 2, oy = (photoH - ph) / 2;
  final l = (ox + crop.left * pw).clamp(0.0, photoW.toDouble());
  final t = (oy + crop.top * ph).clamp(0.0, photoH.toDouble());
  final r = (ox + crop.right * pw).clamp(0.0, photoW.toDouble());
  final b = (oy + crop.bottom * ph).clamp(0.0, photoH.toDouble());
  final w = (r - l).round(), h = (b - t).round();
  if (w < 200 || h < 120) return null;
  return (x: l.round(), y: t.round(), w: w, h: h);
}

/// Ostrost: obrázek na šířku 640, rozptyl Laplaceova operátoru dělený
/// rozptylem jasu (nezávislé na rozlišení i kontrastu). Rozmazané = jas má
/// dost rozptylu (není to tma / jednolitá plocha) a skóre je pod 4.
({double score, bool blurry}) docBlurScore(img.Image image) {
  final small = image.width > 640
      ? img.copyResize(image, width: 640, interpolation: img.Interpolation.average)
      : image;
  final w = small.width, h = small.height;
  if (w < 16 || h < 16) return (score: -1, blurry: false);
  final g = Float32List(w * h);
  var i = 0;
  for (final p in small) {
    g[i++] = 0.299 * p.r + 0.587 * p.g + 0.114 * p.b;
  }
  double sl = 0, sl2 = 0, sg = 0, sg2 = 0;
  var n = 0;
  for (var y = 1; y < h - 1; y++) {
    for (var x = 1; x < w - 1; x++) {
      final k = y * w + x;
      final c = g[k];
      final lap = (4 * c - g[k - 1] - g[k + 1] - g[k - w] - g[k + w]).abs();
      sl += lap;
      sl2 += lap * lap;
      sg += c;
      sg2 += c * c;
      n++;
    }
  }
  if (n == 0) return (score: -1, blurry: false);
  final v = sl2 / n - (sl / n) * (sl / n);
  final s = sg2 / n - (sg / n) * (sg / n);
  final score = 100 * v / math.max(s, 1.0);
  return (score: score, blurry: s >= 36 && score < 4);
}

/// Fotka z foťáku → otočit podle EXIF, oříznout podle rámečku, zmenšit jen
/// když je větší než [kDocPhotoMaxSide], uložit jako JPEG. Když se cokoli
/// nepovede, vrátí původní bajty (zákazník se nesmí zaseknout).
DocPhotoOut processDocPhoto(DocPhotoJob job) {
  try {
    final decoded = img.decodeImage(job.bytes);
    if (decoded == null) return DocPhotoOut(job.bytes);
    var im = img.bakeOrientation(decoded);
    var cropped = false;
    final crop = job.crop;
    if (crop != null) {
      final px = docCropPixels(im.width, im.height, crop, job.previewAspect);
      if (px != null) {
        im = img.copyCrop(im, x: px.x, y: px.y, width: px.w, height: px.h);
        cropped = true;
      }
    }
    im = _fit(im);
    final q = docBlurScore(im);
    return DocPhotoOut(Uint8List.fromList(img.encodeJpg(im, quality: kDocPhotoJpegQuality)),
        width: im.width, height: im.height, score: q.score, blurry: q.blurry, cropped: cropped);
  } catch (_) {
    return DocPhotoOut(job.bytes);
  }
}

img.Image _fit(img.Image im) {
  if (im.width <= kDocPhotoMaxSide && im.height <= kDocPhotoMaxSide) return im;
  return im.width >= im.height
      ? img.copyResize(im, width: kDocPhotoMaxSide, interpolation: img.Interpolation.average)
      : img.copyResize(im, height: kDocPhotoMaxSide, interpolation: img.Interpolation.average);
}

/// Fotka z galerie: beze změny, dokud se vejde; jinak kvalitní zmenšení
/// (dřív 1600 bodů hrubým převzorkováním → zubaté písmo).
Uint8List resizeDocPhotoForUpload(Uint8List bytes) {
  try {
    final decoded = img.decodeImage(bytes);
    if (decoded == null) return bytes;
    if (decoded.width <= kDocPhotoMaxSide && decoded.height <= kDocPhotoMaxSide) return bytes;
    return Uint8List.fromList(
        img.encodeJpg(_fit(img.bakeOrientation(decoded)), quality: kDocPhotoJpegQuality));
  } catch (_) {
    return bytes;
  }
}
