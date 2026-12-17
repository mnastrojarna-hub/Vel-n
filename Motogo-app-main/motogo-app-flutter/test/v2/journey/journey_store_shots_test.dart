// App Store screenshots of the NEW look (README "App Store screenshots").
// Skipped unless MG_STORE_SHOTS=1. One run = one phone size:
//   MG_STORE_SHOTS=1 MG_SHOT_IMG_DIR=/path/img MG_W=414 MG_H=896 MG_TOP=44 \
//   MG_BOTTOM=34 MG_DPR=3 MG_STORE_DIR=/path/out/6.5 \
//   flutter test --no-pub test/v2/journey/journey_store_shots_test.dart
// Writes <dir>/01_home.png … as RGB PNG (no alpha) at MG_W×MG_H × MG_DPR
// px. Screens with a map are left out (no map tiles in tests).
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;

import '../support/fakes_reservations.dart' show code, resv;
import '../support/shot_images.dart' show shotImagesOn, shotUrl, warmShotImages;
import 'journey_rig.dart';
import 'journey_routes.dart';
import 'journey_states.dart';
import 'journey_steps.dart';

String? _env(String k) {
  final v = Platform.environment[k];
  return v == null || v.isEmpty ? null : v;
}

/// The 12-bike fleet (`nodates`) + routes; [booked] adds two bookings with
/// photos: Husqvarna paid, in 9 days at the self-service branch; BMW
/// finished and rated. (With a booking Home shows it instead of the offer.)
JourneyData _data({required bool booked}) {
  final b = journeyData(JourneyState.noDates);
  final next = resv('s1', status: 'reserved', from: 9, to: 11, image: shotUrl('moto', 2));
  final done = resv('s2', status: 'completed', from: -40, to: -38, rating: 5, self: false, bike: 'BMW R 1200 GS Adventure',
      image: shotUrl('moto', 1));
  return JourneyData(
    state: b.state, loggedIn: true, profile: b.profile, gate: b.gate, verification: b.verification,
    loyalty: b.loyalty, motos: b.motos, others: b.others, routes: kJourneyRoutes,
    reservations: booked ? [next, done] : const [],
    codes: booked ? {next.id: [code('motorcycle', '7395')]} : const {},
  );
}

/// Steps (journey_steps.dart) + `{"shot":"name"}` = write that PNG.
const _browse = <Map<String, dynamic>>[
  {'tapText': 'Nejbližší víkend'},
  {'wait': 3000},
  {'shot': '01_domu'},
  {'tapText': 'Motorky'},
  {'wait': 500},
  {'swipe': [200, 500, 300]},
  {'swipe': [200, 500, 300]},
  {'wait': 500},
  {'shot': '02_motorky'},
  {'swipe': [200, 500, 300]},
  {'swipe': [200, 500, 300]},
  {'wait': 500},
  {'tap': [200, 450]},
  {'wait': 800},
  {'shot': '03_detail_motorky'},
  {'tapText': 'REZERVOVAT'},
  {'wait': 800},
  {'scroll': [200, 600, 500]},
  {'scroll': [200, 600, 500]},
  {'tapText': 'Mám vlastní výbavu'},
  {'scroll': [200, 600, 500]},
  {'scroll': [200, 600, 500]},
  {'scroll': [200, 600, 500]},
  {'tapText': 'Souhlasím s obchodními podmínkami'},
  {'tapText': 'Souhlasím se zpracováním'},
  {'shot': '05_cena'},
  {'scroll': [200, 300, -2400]},
  {'shot': '04_rezervace'},
];

const _mine = <Map<String, dynamic>>[
  {'tapText': 'Rezervace'},
  {'wait': 1000},
  {'shot': '06_moje_rezervace'},
  {'tapText': 'DETAIL'},
  {'wait': 800},
  {'shot': '07_detail_rezervace'},
  {'back': true},
  {'tapText': 'Profil'},
  {'wait': 800},
  {'shot': '09_profil'},
  {'go': '/routes-list'},
  {'wait': 800},
  {'swipe': [200, 500, 300]},
  {'swipe': [200, 500, 300]},
  {'swipe': [200, 500, 300]},
  {'wait': 800},
  {'shot': '08_trasy'},
];

List<int> _rgbPng(ByteData rgba, int w, int h) => img.encodePng(
    img.Image.fromBytes(width: w, height: h, bytes: rgba.buffer, numChannels: 4).convert(numChannels: 3));

Future<void> _run(WidgetTester tester, String tag, List<Map<String, dynamic>> steps, {required bool booked}) async {
  final dir = _env('MG_STORE_DIR') ?? '${Directory.systemTemp.path}/mg_store_shots';
  shotImagesOn = false; // a fresh photo cache per boot (the old one died with its test)
  final rig = await JourneyRig.boot(tester, JourneyState.noDates, data0: _data(booked: booked));
  final log = StringBuffer();
  for (final s in steps) {
    final name = s['shot'];
    if (name is String) {
      await rig.guard(() => warmShotImages(tester, rounds: 12));
      await rig.shot('$dir/$name.png', pixelRatio: kJourneyDpr, encode: _rgbPng);
      log.writeln('shot $name | route=${rig.location}');
    } else {
      log.writeln('$s | ${await journeyStep(rig, Map.of(s))}');
    }
  }
  await rig.dispose();
  File('$dir/log_$tag.txt').writeAsStringSync('$log');
}

void main() {
  final on = _env('MG_STORE_SHOTS') == '1';
  const long = Timeout(Duration(minutes: 20));
  testWidgets('App Store screenshots: offer, bikes, booking',
      (tester) => _run(tester, 'browse', _browse, booked: false), skip: !on, timeout: long);
  testWidgets('App Store screenshots: bookings, routes, profile',
      (tester) => _run(tester, 'mine', _mine, booked: true), skip: !on, timeout: long);
}
