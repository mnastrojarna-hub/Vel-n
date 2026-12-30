import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:motogo_app/core/i18n/translations_ext_81_docphoto.dart';
import 'package:motogo_app/features/documents/doc_photo_quality.dart';

/// Karta s textem (pruhy) na šedém pozadí.
img.Image _card(int w, int h) {
  final im = img.Image(width: w, height: h);
  img.fill(im, color: img.ColorRgb8(200, 205, 215));
  for (var y = h ~/ 8; y < h - h ~/ 8; y += 14) {
    for (var x = w ~/ 10; x < w - w ~/ 10; x += 9) {
      img.fillRect(im, x1: x, y1: y, x2: x + 4, y2: y + 7, color: img.ColorRgb8(20, 20, 30));
    }
  }
  return im;
}

void main() {
  test('výřez sedí s rámečkem a má rezervu', () {
    // 390×844, náhled 9:16 → šířka 390, výška 693.3, nahoře 75.3.
    final c = docFrameCrop(screenW: 390, screenH: 844, previewAspect: 9 / 16, isPassport: false)!;
    expect(c.left, closeTo(0.075 - 0.85 * 0.06, 0.001));
    expect(c.right, closeTo(0.925 + 0.85 * 0.06, 0.001));
    const fh = 390 * 0.85 / 1.586, m = 390 * 0.85 * 0.06;
    const top = (844 / 2 - 30 - fh / 2 - m - 75.333) / 693.333;
    expect(c.top, closeTo(top, 0.002));
    expect(c.height, closeTo((fh + 2 * m) / 693.333, 0.002));
    final pass = docFrameCrop(screenW: 390, screenH: 844, previewAspect: 9 / 16, isPassport: true)!;
    expect(pass.height, greaterThan(c.height));
    expect(docFrameCrop(screenW: 0, screenH: 844, previewAspect: 9 / 16, isPassport: false), isNull);
  });

  test('výřez v bodech: stejný poměr, širší fotka, fotka naležato', () {
    const c = DocCrop(0.1, 0.4, 0.9, 0.6);
    final same = docCropPixels(2160, 3840, c, 9 / 16)!;
    expect([same.x, same.y, same.w, same.h], [216, 1536, 1728, 768]);
    // Fotka 3:4, náhled 9:16 → náhled je vystředěný výřez na šířku.
    final wide = docCropPixels(3024, 4032, c, 9 / 16)!;
    expect(wide.w, closeTo(0.8 * 4032 * 9 / 16, 1));
    expect(wide.x + wide.w / 2, closeTo(1512, 1));
    expect(wide.h, closeTo(0.2 * 4032, 1));
    expect(docCropPixels(3840, 2160, c, 9 / 16), isNull);
  });

  test('bod ostření je střed rámečku', () {
    final f = docFrameFocusPoint(390, 844, 9 / 16);
    expect(f.x, 0.5);
    expect(f.y, closeTo((422 - 30 - 75.333) / 693.333, 0.002));
  });

  test('ostrost: ostrá projde, rozmazaná ne, jednolitá plocha se nehodnotí', () {
    final sharp = _card(1600, 1000);
    final a = docBlurScore(sharp);
    expect(a.blurry, isFalse);
    expect(a.score, greaterThan(20));
    final b = docBlurScore(img.gaussianBlur(sharp.clone(), radius: 14));
    expect(b.blurry, isTrue);
    expect(b.score, lessThan(4));
    final flat = img.Image(width: 800, height: 500);
    img.fill(flat, color: img.ColorRgb8(30, 30, 30));
    expect(docBlurScore(flat).blurry, isFalse);
  });

  test('zpracování fotky: výřez podle rámečku, nejvýš 2400 bodů', () {
    final photo = img.Image(width: 2160, height: 3840);
    img.fill(photo, color: img.ColorRgb8(60, 60, 60));
    img.compositeImage(photo, _card(1836, 1158), dstX: 162, dstY: 1175);
    final bytes = Uint8List.fromList(img.encodeJpg(photo, quality: 90));
    final crop = docFrameCrop(screenW: 390, screenH: 844, previewAspect: 9 / 16, isPassport: false);
    final out = processDocPhoto(DocPhotoJob(bytes, crop: crop));
    expect(out.cropped, isTrue);
    expect(out.width, closeTo(2160 * 0.952, 3));
    expect(out.width / out.height, closeTo((0.85 + 0.102) / (0.85 / 1.586 + 0.102), 0.03));
    expect(out.blurry, isFalse);
    final back = img.decodeJpg(out.bytes)!;
    expect(back.width, out.width);
    // Bez výřezu a nad limit → zmenšit na 2400.
    final plain = processDocPhoto(DocPhotoJob(bytes));
    expect(plain.cropped, isFalse);
    expect(plain.height, 2400);
    // Nečitelná data → původní bajty, žádná výjimka.
    final junk = Uint8List.fromList([1, 2, 3]);
    expect(processDocPhoto(DocPhotoJob(junk)).bytes, junk);
  });

  test('galerie: malá fotka beze změny, velká se zmenší', () {
    final small = Uint8List.fromList(img.encodeJpg(_card(1200, 800)));
    expect(identical(resizeDocPhotoForUpload(small), small), isTrue);
    final big = Uint8List.fromList(img.encodeJpg(_card(4000, 3000)));
    final r = img.decodeJpg(resizeDocPhotoForUpload(big))!;
    expect([r.width, r.height], [2400, 1800]);
  });

  test('texty náhledu jsou ve všech 8 jazycích', () {
    final keys = translationsExt81DocPhoto['cs']!.keys.toSet();
    expect(translationsExt81DocPhoto.keys.toSet(), {'cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'});
    for (final e in translationsExt81DocPhoto.entries) {
      expect(e.value.keys.toSet(), keys, reason: e.key);
      expect(e.value.values.every((v) => v.trim().isNotEmpty), isTrue, reason: e.key);
    }
  });
}
