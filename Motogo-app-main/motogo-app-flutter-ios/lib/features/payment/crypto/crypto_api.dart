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
  ...kCryptoTooManyCodes, kCryptoConflict,
};

/// Strop zakládání požadavků (HTTP 429; server 20261214d): počkat a zkusit
/// později, nebo zaplatit kartou.
const kCryptoTooManyCodes = {'too_many_requests', 'rate_limited'};

/// Jiný požadavek na tutéž platbu se právě založil (HTTP 409).
const kCryptoConflict = 'request_conflict';

/// Klíč textu „proč krypto teď nejde a co dál“ pro [code] zamítnutí.
String cryptoRefusalKey(String? code) {
  if (code == 'below_minimum') return 'cryptoBelowMinBody';
  if (kCryptoTooManyCodes.contains(code)) return 'cryptoTooManyBody';
  if (code == kCryptoConflict) return 'cryptoConflictBody';
  return 'cryptoUnavailableBody';
}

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

  /// Souběh nevyřešený ani opakováním → má smysl nabídnout „Zkusit znovu“.
  bool get conflict => request == null && code == kCryptoConflict;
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
      _createOrExisting('crypto-payment', {
        'action': 'create',
        'booking_id': bookingId,
        'asset': asset,
        'locale': locale,
        'source': cryptoSource(),
      }, kind: 'booking', asset: asset, bookingId: bookingId);

  /// Doplatek úpravy / výměny / „přidat kus“ — stejné tělo jako karta
  /// (`process-payment`, `type: extension`) + `pay_method: crypto`.
  static Future<CryptoCreateResult> createChange({
    required String bookingId,
    required num amount,
    required String asset,
    required String locale,
    Map<String, dynamic>? change,
  }) =>
      _createOrExisting('process-payment', {
        'type': 'extension',
        'booking_id': bookingId,
        'amount': amount,
        'pay_method': 'crypto',
        'asset': asset,
        'locale': locale,
        'source': cryptoSource(),
        if (change != null && change.isNotEmpty) 'change': change,
      }, kind: 'booking_change', asset: asset, bookingId: bookingId, amount: amount);

  /// E-shop / poukaz (`process-payment`, `type: shop`).
  static Future<CryptoCreateResult> createShop({
    required String orderId,
    required num amount,
    required String asset,
    required String locale,
  }) =>
      _createOrExisting('process-payment', {
        'type': 'shop',
        'order_id': orderId,
        'amount': amount,
        'pay_method': 'crypto',
        'asset': asset,
        'locale': locale,
        'source': cryptoSource(),
      }, kind: 'shop_order', asset: asset, orderId: orderId, amount: amount);

  /// Pauza před druhým pokusem po `request_conflict` (testy ji zkracují).
  @visibleForTesting
  static Duration conflictRetryDelay = const Duration(milliseconds: 1200);

  /// Založení s ošetřením souběhu: na `request_conflict` (jiný požadavek na
  /// tutéž platbu se právě založil — dvojí klepnutí, druhé zařízení) ukáže
  /// ten existující; není-li, zkusí to jednou znovu. Teprve pak hláška.
  static Future<CryptoCreateResult> _createOrExisting(
    String fn,
    Map<String, dynamic> body, {
    required String kind,
    required String asset,
    String? bookingId,
    String? orderId,
    num? amount,
  }) async {
    var r = await _create(fn, body);
    for (var i = 0; i < 2 && r.conflict; i++) {
      final open = await _existing(kind: kind, asset: asset, bookingId: bookingId, orderId: orderId, amount: amount);
      if (open != null) return CryptoCreateResult(request: open);
      if (i > 0) break;
      await Future<void>.delayed(conflictRetryDelay);
      r = await _create(fn, body);
    }
    return r;
  }

  /// Otevřený požadavek téhož cíle, druhu a (u doplatku / objednávky) částky.
  /// Čekající jen ve stejné minci; rozjetý (peníze na cestě) vždy.
  static Future<CryptoRequest?> _existing({
    required String kind,
    required String asset,
    String? bookingId,
    String? orderId,
    num? amount,
  }) async {
    try {
      final e = await read(bookingId: orderId == null ? bookingId : null, orderId: orderId);
      if (e == null || !cryptoOpen(e.state) || e.kind != kind) return null;
      if (e.state == CryptoState.pending) {
        final exp = e.expiresAt;
        if (e.asset != asset || (exp != null && exp.isBefore(DateTime.now()))) return null;
        if (amount != null && (e.amountCzk - amount).abs() >= 0.5) return null;
      }
      return e;
    } catch (_) {
      return null;
    }
  }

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

  /// Otevřený (čekající / rozjetý) požadavek rezervace, nebo null. Platbu,
  /// kterou právě kontroluje obsluha (`review`), vrací také — appka pak
  /// ukáže „Platbu kontroluje obsluha“ a nenabídne druhou platbu kartou.
  static Future<CryptoRequest?> openForBooking(String bookingId) async {
    final s = await status(bookingId: bookingId);
    final r = CryptoRequest.fromJson(s);
    if (r == null) return null;
    if (r.state == CryptoState.review) return r;
    if (!cryptoOpen(r.state)) return null;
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

  /// Stejné volání edge funkce pro platbu převodem (`bank/bank_api.dart`).
  static Future<Map<String, dynamic>?> postEdge(String fn, Map<String, dynamic> body, {void Function(int)? onStatus}) =>
      _post(fn, body, onStatus: onStatus);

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
      if (map == null) return CryptoCreateResult(code: status == 429 ? kCryptoTooManyCodes.first : 'crypto_unavailable');
      final req = map['success'] == false ? null : CryptoRequest.fromJson(map);
      if (req != null) return CryptoCreateResult(request: req);
      var code = (map['code'] ?? map['error'])?.toString() ?? 'crypto_unavailable';
      // 429 bez známého kódu (brána před funkcí) = strop požadavků.
      if (status == 429 && !kCryptoCodes.contains(code)) code = kCryptoTooManyCodes.first;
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
