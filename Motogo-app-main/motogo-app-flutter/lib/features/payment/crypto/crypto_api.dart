import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform;

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:supabase_flutter/supabase_flutter.dart' show Session;

import '../../../core/supabase_client.dart';
import '../net_error.dart' show isNetworkError;
import '../stripe_service.dart' show PaymentResult, PaymentErrorCode;
import 'crypto_models.dart';

/// Kanál pro přepínače serveru: iPhone = `app_ios` (oba přepínače appky).
String cryptoSource() => !kIsWeb && Platform.isIOS ? 'app_ios' : 'app';

/// Kódy zamítnutí, které jsou o kryptu samotném (ne o rezervaci / úpravě).
const kCryptoCodes = {
  'crypto_unavailable', 'crypto_not_allowed', 'asset_disabled', 'rate_stale',
  'below_minimum', 'no_free_amount', 'no_free_address', 'forbidden',
};

/// Výsledek založení požadavku: [request], nebo proč ne ([code] / [refusal]
/// ve tvaru kartové cesty pro `payment_refusals.dart`, [network]).
class CryptoCreateResult {
  final CryptoRequest? request;
  final String? code;
  final PaymentResult? refusal;
  final bool network;
  const CryptoCreateResult({this.request, this.code, this.refusal, this.network = false});

  /// Zamítnutí patří kryptu (hláška „krypto teď nejde“ + nabídka karty).
  bool get cryptoProblem => request == null && (refusal == null || kCryptoCodes.contains(code));
}

/// Volání serveru pro krypto platby. Edge funkce i RPC jsou nečinné, dokud
/// neexistuje SQL — každá chyba = „nedostupné“, appka dál platí kartou.
class CryptoApi {
  CryptoApi._();

  static const _timeout = Duration(seconds: 30);

  /// Nabídka pro tento kanál (`get_crypto_payment_options`). Chybí RPC /
  /// síť / vypnuto → [CryptoOptions.empty].
  static Future<CryptoOptions> options() async {
    try {
      final r = await MotoGoSupabase.client
          .rpc('get_crypto_payment_options', params: {'p_source': cryptoSource()})
          .timeout(const Duration(seconds: 12));
      return CryptoOptions.fromJson(r);
    } catch (e) {
      debugPrint('[Crypto] options: $e');
      return CryptoOptions.empty;
    }
  }

  /// Celá platba rezervace (motorka i výbava, i obnovená).
  static Future<CryptoCreateResult> createBooking({required String bookingId, required String asset, required String locale}) =>
      _create('crypto-payment', {
        'action': 'create',
        'booking_id': bookingId,
        'asset': asset,
        'locale': locale,
        'source': cryptoSource(),
      });

  /// Doplatek úpravy / výměny / „přidat kus“ — stejné tělo jako karta
  /// (`process-payment`, `type: extension`) + `pay_method: crypto`.
  static Future<CryptoCreateResult> createChange({
    required String bookingId,
    required num amount,
    required String asset,
    required String locale,
    Map<String, dynamic>? change,
  }) =>
      _create('process-payment', {
        'type': 'extension',
        'booking_id': bookingId,
        'amount': amount,
        'pay_method': 'crypto',
        'asset': asset,
        'locale': locale,
        'source': cryptoSource(),
        if (change != null && change.isNotEmpty) 'change': change,
      });

  /// E-shop / poukaz (`process-payment`, `type: shop`).
  static Future<CryptoCreateResult> createShop({
    required String orderId,
    required num amount,
    required String asset,
    required String locale,
  }) =>
      _create('process-payment', {
        'type': 'shop',
        'order_id': orderId,
        'amount': amount,
        'pay_method': 'crypto',
        'asset': asset,
        'locale': locale,
        'source': cryptoSource(),
      });

  /// Údaje existujícího požadavku i s QR (edge `request`).
  static Future<CryptoRequest?> read({String? requestId, String? bookingId, String? orderId}) async {
    final r = await _create('crypto-payment', {
      'action': 'request',
      if (requestId != null) 'request_id': requestId,
      if (bookingId != null) 'booking_id': bookingId,
      if (orderId != null) 'order_id': orderId,
    });
    return r.request;
  }

  /// Stav požadavku (RPC, bez QR) — pro sledování po 10 s. null = nevíme.
  static Future<Map<String, dynamic>?> status({String? requestId, String? bookingId}) async {
    try {
      final r = await MotoGoSupabase.client.rpc('get_crypto_payment_request', params: {
        if (requestId != null) 'p_request_id': requestId,
        if (bookingId != null) 'p_booking_id': bookingId,
      }).timeout(const Duration(seconds: 10));
      return r is Map ? Map<String, dynamic>.from(r) : null;
    } catch (e) {
      debugPrint('[Crypto] status: $e');
      return null;
    }
  }

  /// Otevřený (čekající / rozjetý) požadavek rezervace, nebo null.
  static Future<CryptoRequest?> openForBooking(String bookingId) async {
    final s = await status(bookingId: bookingId);
    final r = CryptoRequest.fromJson(s);
    if (r == null || !cryptoOpen(r.state)) return null;
    final exp = r.expiresAt;
    if (r.state == CryptoState.pending && exp != null && exp.isBefore(DateTime.now())) return null;
    return r;
  }

  /// Testy: náhrada volání edge funkce (`fn` + tělo → odpověď).
  @visibleForTesting
  static Future<Map<String, dynamic>?> Function(String fn, Map<String, dynamic> body)? postHook;

  /// Zákazník zvolil jinou platbu → požadavek zrušit přes edge
  /// `crypto-payment {action:'cancel'}` (R2 8b: RPC napřímo u objednávky
  /// e-shopu / předplatného vracelo `forbidden` a požadavek dál čekal).
  /// true = zrušeno, nebo už není co rušit; false = dál čeká (síť / peníze
  /// už dorazily) — adresa se sleduje dál, pozdní platba se najde a vrátí.
  static Future<bool> cancel(String requestId) async {
    try {
      final m = await _post('crypto-payment', {'action': 'cancel', 'request_id': requestId});
      if (m == null) return false;
      if (m['success'] == true) return true;
      final st = '${m['status'] ?? ''}';
      return m['error'] == 'not_found' || st == 'cancelled' || st == 'expired';
    } catch (e) {
      debugPrint('[Crypto] cancel: $e');
      return false;
    }
  }

  /// Jedno volání edge funkce s přihlášením zákazníka (obnoví vypršelé
  /// přihlášení a zkusí jednou znovu). null = odpověď není JSON objekt.
  static Future<Map<String, dynamic>?> _post(String fn, Map<String, dynamic> body, {void Function(int)? onStatus}) async {
    final hook = postHook;
    if (hook != null) return hook(fn, body);
    Future<http.Response> send(String? token) => http
        .post(
          Uri.parse('${MotoGoSupabase.url}/functions/v1/$fn'),
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ${token ?? MotoGoSupabase.anonKey}',
            'apikey': MotoGoSupabase.anonKey,
          },
          body: jsonEncode(body),
        )
        .timeout(_timeout);
    var session = MotoGoSupabase.currentSession;
    if (session != null && session.isExpired) session = await _refresh() ?? session;
    var res = await send(session?.accessToken);
    if (res.statusCode == 401 && session != null) {
      final again = await _refresh();
      if (again != null) res = await send(again.accessToken);
    }
    onStatus?.call(res.statusCode);
    Object? data;
    try {
      data = jsonDecode(res.body);
    } catch (_) {
      return null;
    }
    return data is Map ? Map<String, dynamic>.from(data) : null;
  }

  /// Vratka v kryptoměně k rezervaci (jen vlastník), nebo null.
  static Future<CryptoRefund?> refund(String bookingId) async {
    try {
      final r = await MotoGoSupabase.client
          .rpc('get_booking_crypto_refund', params: {'p_booking_id': bookingId})
          .timeout(const Duration(seconds: 10));
      return CryptoRefund.fromJson(r);
    } catch (_) {
      return null;
    }
  }

  static Future<CryptoCreateResult> _create(String fn, Map<String, dynamic> body) async {
    try {
      var status = 200;
      final map = await _post(fn, body, onStatus: (s) => status = s);
      if (map == null) return const CryptoCreateResult(code: 'crypto_unavailable');
      final req = map['success'] == false ? null : CryptoRequest.fromJson(map);
      if (req != null) return CryptoCreateResult(request: req);
      final code = (map['code'] ?? map['error'])?.toString() ?? 'crypto_unavailable';
      if (status == 401) {
        return CryptoCreateResult(code: code, refusal: PaymentResult.error('session expired', code: PaymentErrorCode.authExpired, httpStatus: 401));
      }
      // Funkce zatím neexistuje / nezná `pay_method: crypto` → nedostupné.
      if (status == 404 || kCryptoCodes.contains(code)) return CryptoCreateResult(code: code);
      return CryptoCreateResult(code: code, refusal: PaymentResult.refusal(map, httpStatus: status));
    } on TimeoutException {
      return const CryptoCreateResult(code: 'network', network: true);
    } catch (e) {
      debugPrint('[Crypto] $fn: $e');
      return CryptoCreateResult(code: isNetworkError(e) ? 'network' : 'crypto_unavailable', network: isNetworkError(e));
    }
  }

  static Future<Session?> _refresh() async {
    try {
      final r = await MotoGoSupabase.client.auth.refreshSession().timeout(const Duration(seconds: 20));
      return r.session;
    } catch (_) {
      return null;
    }
  }
}
