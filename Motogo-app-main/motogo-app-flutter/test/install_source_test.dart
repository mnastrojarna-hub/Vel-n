// Zdroj instalace appky (Google Play Install Referrer): čte se jen na Androidu, jen se souhlasem
// s marketingem a jen jednou; instalace bez kampaně se dál neposílá.
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/cache_cleanup_service.dart';
import 'package:motogo_app/core/install_source.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const channel = MethodChannel('cz.motogo24/install');
  var calls = 0;
  Object? answer;

  setUp(() {
    calls = 0;
    answer = null;
    SharedPreferences.setMockInitialValues({});
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(channel, (call) async {
      calls++;
      if (answer is Exception) throw answer! as Exception;
      return answer;
    });
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
  });
  tearDown(() {
    debugDefaultTargetPlatformOverride = null;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(channel, null);
  });

  Future<bool> yes() async => true;
  Future<bool> no() async => false;

  test('parse: kampaň z odkazu, klik na reklamu, instalace bez kampaně', () {
    expect(InstallSource.parse('utm_source=google&utm_medium=cpc&utm_campaign=23739991364'),
        {'source': 'google', 'medium': 'cpc', 'campaign': '23739991364'});
    expect(InstallSource.parse('utm_source=Seznam&utm_medium=CPC'), {'source': 'seznam', 'medium': 'cpc'});
    expect(InstallSource.parse('gclid=Abc123_-x'), {'source': 'google', 'medium': 'cpc'});
    expect(InstallSource.parse('utm_source=google-play&utm_medium=organic'), isNull);
    expect(InstallSource.parse('utm_source=(not%20set)&utm_medium=(not%20set)'), isNull);
    expect(InstallSource.parse('utm_source=fb&utm_campaign=<script>'), {'source': 'fb'});
    expect(InstallSource.parse(''), isNull);
    expect(InstallSource.parse(null), isNull);
    expect(InstallSource.parse('x' * 2001), isNull);
  });

  test('bez souhlasu se Google Play vůbec neptá a nic neuloží', () async {
    answer = 'utm_source=google&utm_medium=cpc&utm_campaign=1';
    expect(await InstallSource.resolve(consent: no), isNull);
    expect(calls, 0);
    expect((await SharedPreferences.getInstance()).getString(InstallSource.storeKey), isNull);
  });

  test('se souhlasem se zeptá jednou a výsledek si pamatuje', () async {
    answer = 'utm_source=google&utm_medium=cpc&utm_campaign=1';
    expect(await InstallSource.resolve(consent: yes), {'source': 'google', 'medium': 'cpc', 'campaign': '1'});
    expect(await InstallSource.resolve(consent: no), {'source': 'google', 'medium': 'cpc', 'campaign': '1'});
    expect(calls, 1);
  });

  test('instalace bez kampaně: zapamatuje si, že není co posílat', () async {
    answer = 'utm_source=google-play&utm_medium=organic';
    expect(await InstallSource.resolve(consent: yes), isNull);
    expect(await InstallSource.resolve(consent: yes), isNull);
    expect(calls, 1);
  });

  test('Google Play neodpověděl → nic neuloží a příště to zkusí znovu', () async {
    answer = null;
    expect(await InstallSource.resolve(consent: yes), isNull);
    answer = 'utm_source=google&utm_medium=cpc';
    expect(await InstallSource.resolve(consent: yes), {'source': 'google', 'medium': 'cpc'});
    expect(calls, 2);
  });

  test('iPhone: nečte nic', () async {
    debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
    answer = 'utm_source=google&utm_medium=cpc';
    expect(await InstallSource.resolve(consent: yes), isNull);
    expect(calls, 0);
  });

  test('attach nikdy nevyhodí chybu (server bez funkce, bez přihlášení)', () async {
    await InstallSource.attach('00000000-0000-0000-0000-000000000000');
  });

  test('uložený výsledek přežije úklid cache', () {
    expect(CacheCleanupService.keeps(InstallSource.storeKey), isTrue);
  });
}
