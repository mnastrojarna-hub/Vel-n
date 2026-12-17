import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart' show AppLifecycleListener;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/supabase_client.dart';
import '../crypto/crypto_api.dart' show cryptoSource;

/// Co které pole pro kódy bere (`get_payment_capabilities().codes.<druh>`).
class CodeCaps {
  final bool promo;
  final bool voucher;
  final bool slevomat;
  const CodeCaps({this.promo = false, this.voucher = false, this.slevomat = false});

  static CodeCaps fromJson(Object? j, CodeCaps fallback) {
    if (j is! Map) return fallback;
    bool b(String k, bool d) => j[k] is bool ? j[k] as bool : d;
    return CodeCaps(promo: b('promo', fallback.promo), voucher: b('voucher', fallback.voucher), slevomat: b('slevomat', fallback.slevomat));
  }
}

/// Co platební kanál appky umí (KONTRAKT §1, RPC `get_payment_capabilities`).
///
/// [PayCaps.today] = appka 5.0.5: bez převodu, 30 min, dnešní pole pro kódy,
/// firma jen u výbavy. Chybí RPC / chyba / neznámý tvar → [PayCaps.today];
/// nic nového se neukáže, dokud to server výslovně neohlásí.
class PayCaps {
  /// Odpověď přišla ze serveru (SQL nasazené). Jen pak má smysl volat
  /// `booking_pay_window` a ostatní nové RPC.
  final bool fromServer;
  final int bookingMinutes;
  final Map<String, bool> bank;
  final bool abandonedEmail;
  final Map<String, bool> company;
  final Map<String, CodeCaps> codes;

  const PayCaps({
    this.fromServer = false,
    this.bookingMinutes = 30,
    this.bank = const {},
    this.abandonedEmail = false,
    this.company = const {'gear': true},
    this.codes = _todayCodes,
  });

  static const _todayCodes = {
    'booking': CodeCaps(promo: true, voucher: true, slevomat: true),
    'gear': CodeCaps(voucher: true),
    'shop': CodeCaps(promo: true),
    'voucher_order': CodeCaps(),
    'subscription': CodeCaps(promo: true, voucher: true),
    'change': CodeCaps(),
  };

  static const today = PayCaps();

  /// Převod pro druh platby ([kind]: `booking`, `gear`, `change`, `gear_add`,
  /// `shop`, `voucher`, `subscription_annual`, `subscription_payment`).
  bool bankFor(String kind) => bank['enabled'] == true && bank[kind] == true;

  /// Volba „Fakturovat na firmu“ ([kind]: `booking`, `shop`, `voucher`, `subscription`).
  bool companyFor(String kind) => company[kind] == true;

  CodeCaps code(String kind) => codes[kind] ?? _todayCodes[kind] ?? const CodeCaps();

  static PayCaps fromJson(Object? j) {
    if (j is! Map || j['bank_transfer'] is! Map && j['codes'] is! Map && j['hold'] is! Map) return today;
    Map<String, bool> flags(Object? m) =>
        m is Map ? {for (final e in m.entries) '${e.key}': e.value == true} : const {};
    final hold = j['hold'];
    final mins = hold is Map ? hold['booking_minutes'] : null;
    final c = j['codes'];
    return PayCaps(
      fromServer: true,
      bookingMinutes: mins is num && mins > 0 ? mins.toInt() : 30,
      bank: flags(j['bank_transfer']),
      abandonedEmail: j['abandoned_email'] == true,
      company: j['company_invoice'] is Map ? flags(j['company_invoice']) : const {'gear': true},
      codes: {
        for (final k in _todayCodes.keys) k: CodeCaps.fromJson(c is Map ? c[k] : null, _todayCodes[k]!),
      },
    );
  }
}

class PayCapsApi {
  PayCapsApi._();

  /// Testy: náhrada RPC (`p_source` → odpověď; výjimka = RPC chybí).
  @visibleForTesting
  static Future<Object?> Function(String source)? hook;

  static Future<PayCaps> load() async {
    try {
      final h = hook;
      final r = h != null
          ? await h(cryptoSource())
          : await MotoGoSupabase.client
              .rpc('get_payment_capabilities', params: {'p_source': cryptoSource()})
              .timeout(const Duration(seconds: 10));
      return PayCaps.fromJson(r);
    } catch (e) {
      debugPrint('[PayCaps] $e');
      return PayCaps.today;
    }
  }
}

/// Schopnosti kanálu: drží se nejvýš 5 minut, znovu po návratu do appky
/// a při otevření platby ([refreshPayCaps]). Během načítání platí poslední
/// známá hodnota, napoprvé [PayCaps.today].
final payCapsProvider = FutureProvider<PayCaps>((ref) async {
  try {
    final l = AppLifecycleListener(onResume: ref.invalidateSelf);
    ref.onDispose(l.dispose);
  } catch (_) {}
  final t = Timer(const Duration(minutes: 5), ref.invalidateSelf);
  ref.onDispose(t.cancel);
  return PayCapsApi.load();
});

/// Aktuální schopnosti bez čekání (načítání / chyba = poslední známé / dnešní).
PayCaps readPayCaps(WidgetRef ref) => ref.read(payCapsProvider).valueOrNull ?? PayCaps.today;

/// Totéž z widgetu (sleduje změny).
PayCaps watchPayCaps(WidgetRef ref) => ref.watch(payCapsProvider).valueOrNull ?? PayCaps.today;

/// Otevření platby: načíst znovu (Velín mohl přepínač právě přepnout).
void refreshPayCaps(WidgetRef ref) => ref.invalidate(payCapsProvider);
