import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../core/supabase_client.dart';
import '../crypto/crypto_api.dart' show CryptoApi, cryptoSource;
import '../net_error.dart' show isNetworkError;
import '../stripe_service.dart' show PaymentResult, PaymentErrorCode;
import 'bank_models.dart';

/// Kódy zamítnutí, které jsou o převodu samotném (ne o rezervaci / úpravě):
/// převod teď nejde → nabídnout kartu.
const kBankCodes = {
  'bank_unavailable', 'bank_not_available', 'bank_not_allowed', 'monthly_card_only',
  'forbidden', 'rate_limited', 'too_many_requests', 'not_found',
};

/// Výsledek založení / načtení platebních údajů.
class BankCreateResult {
  final BankRequest? request;
  final String? code;
  final PaymentResult? refusal;
  final bool network;
  const BankCreateResult({this.request, this.code, this.refusal, this.network = false});

  /// Zamítnutí patří převodu („převod teď nejde, zaplať kartou“).
  bool get bankProblem => request == null && (refusal == null || kBankCodes.contains(code));
}

/// Volání serveru pro platbu převodem (KONTRAKT §3–§5). Všechno je nečinné,
/// dokud server převod pro appku neohlásí (`PayCaps.bankFor`); každá chyba
/// = „převod nedostupný“, appka dál platí kartou.
class BankApi {
  BankApi._();

  /// Testy: náhrada edge funkce (`fn` + tělo → odpověď).
  @visibleForTesting
  static Future<Map<String, dynamic>?> Function(String fn, Map<String, dynamic> body)? postHook;

  /// Testy: náhrada RPC `booking_pay_window` (parametry → odpověď).
  @visibleForTesting
  static Future<Object?> Function(Map<String, dynamic> params)? windowHook;

  /// Rezervace motorky i výpůjčka výbavy (`qr-payment`). Opakované volání
  /// vrací tytéž údaje bez dalšího e-mailu.
  static Future<BankCreateResult> createBooking({required String bookingId, required String locale}) =>
      _create('qr-payment', {'booking_id': bookingId, 'source': cryptoSource(), 'locale': locale});

  /// Doplatek úpravy / výměny / „přidat kus“ — tělo jako karta + `pay_method: bank`.
  static Future<BankCreateResult> createChange({
    required String bookingId,
    required num amount,
    required String locale,
    Map<String, dynamic>? change,
  }) =>
      _create('process-payment', {
        'type': 'extension',
        'booking_id': bookingId,
        'amount': amount,
        'pay_method': 'bank',
        'locale': locale,
        'source': cryptoSource(),
        if (change != null && change.isNotEmpty) 'change': change,
      });

  /// E-shop / poukaz (`process-payment`, `type: shop`).
  static Future<BankCreateResult> createShop({required String orderId, required num amount, required String locale}) =>
      _create('process-payment', {
        'type': 'shop',
        'order_id': orderId,
        'amount': amount,
        'pay_method': 'bank',
        'locale': locale,
        'source': cryptoSource(),
      });

  /// Stav a údaje požadavku (`qr-payment {action:'request'}`). null = nevíme.
  static Future<BankRequest?> request({String? requestId, String? orderId, String? bookingId}) async {
    final r = await _create('qr-payment', {
      'action': 'request',
      if (requestId != null) 'request_id': requestId,
      if (orderId != null) 'order_id': orderId,
      if (bookingId != null) 'booking_id': bookingId,
    });
    return r.request;
  }

  /// Zákazník platí jinak → požadavek zrušit. true = zrušeno / už není co
  /// rušit; false = dál čeká (síť) — nic jiného se nezakládá.
  static Future<bool> cancelRequest(String requestId) async {
    try {
      final m = await _post('qr-payment', {'action': 'request_cancel', 'request_id': requestId});
      if (m == null) return false;
      if (m['success'] == true) return true;
      final st = '${m['status'] ?? ''}';
      return m['error'] == 'not_found' || st == 'cancelled' || st == 'expired';
    } catch (e) {
      debugPrint('[Bank] cancel: $e');
      return false;
    }
  }

  /// Okno na zaplacení rezervace. [claim] = vyžádat ho pro appku (hned po
  /// založení / obnovení rezervace); bez něj jen čtení. null = RPC chybí /
  /// chyba → dnešní chování (30 min).
  static Future<PayWindow?> payWindow(String bookingId, {bool claim = false}) async {
    final params = {'p_booking_id': bookingId, if (claim) 'p_source': cryptoSource()};
    try {
      final h = windowHook;
      final r = h != null
          ? await h(params)
          : await MotoGoSupabase.client.rpc('booking_pay_window', params: params).timeout(const Duration(seconds: 8));
      return PayWindow.fromJson(r);
    } catch (e) {
      debugPrint('[Bank] pay window: $e');
      return null;
    }
  }

  static Future<Map<String, dynamic>?> _post(String fn, Map<String, dynamic> body, {void Function(int)? onStatus}) {
    final hook = postHook;
    if (hook != null) return hook(fn, body);
    return CryptoApi.postEdge(fn, body, onStatus: onStatus);
  }

  static Future<BankCreateResult> _create(String fn, Map<String, dynamic> body) async {
    try {
      var status = 200;
      final map = await _post(fn, body, onStatus: (s) => status = s);
      if (map == null) return BankCreateResult(code: status == 429 ? 'rate_limited' : 'bank_unavailable');
      final req = status >= 400 ? null : BankRequest.fromJson(map);
      if (req != null) return BankCreateResult(request: req);
      final code = (map['code'] ?? map['error'])?.toString() ?? 'bank_unavailable';
      if (status == 401) {
        return BankCreateResult(
            code: code, refusal: PaymentResult.error('session expired', code: PaymentErrorCode.authExpired, httpStatus: 401));
      }
      // Funkce / větev pro appku ještě neexistuje, převod vypnutý → nedostupné.
      if (status == 404 || status == 503 || kBankCodes.contains(code) || map['success'] != false && status < 400) {
        return BankCreateResult(code: kBankCodes.contains(code) ? code : 'bank_unavailable');
      }
      return BankCreateResult(code: code, refusal: PaymentResult.refusal(map, httpStatus: status));
    } on TimeoutException {
      return const BankCreateResult(code: 'network', network: true);
    } catch (e) {
      debugPrint('[Bank] $fn: $e');
      final net = isNetworkError(e);
      return BankCreateResult(code: net ? 'network' : 'bank_unavailable', network: net);
    }
  }
}
