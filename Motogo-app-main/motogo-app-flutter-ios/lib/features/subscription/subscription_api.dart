import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../../core/supabase_client.dart';
import '../payment/crypto/crypto_api.dart' show cryptoSource;
import '../payment/net_error.dart' show isNetworkError;
import 'subscription_models.dart';

/// Volání serveru pro MotoGo24 Předplatné (kontrakt `P12b_sql_api_rpc.md`).
/// Dokud SQL / edge neexistují, každá chyba = „není k dispozici“ a appka se
/// chová jako dnes (nic nového neukáže). Kanál `app` / `app_ios` řídí
/// přepínače `subscription_app` / `subscription_app_ios` na serveru.
class SubscriptionApi {
  SubscriptionApi._();

  static const _rpcTimeout = Duration(seconds: 15);
  static const _edgeTimeout = Duration(seconds: 30);

  /// Nabídka tarifů. Chybí RPC / síť → [SubOffer.empty] (nic se neukáže).
  static Future<SubOffer> offer() async {
    try {
      final r = await MotoGoSupabase.client
          .rpc('get_subscription_offer', params: {'p_source': cryptoSource()}).timeout(_rpcTimeout);
      return SubOffer.fromJson(r);
    } catch (e) {
      debugPrint('[Sub] offer: $e');
      return SubOffer.empty;
    }
  }

  /// Stav předplatného přihlášeného zákazníka. Chyba → bez předplatného.
  static Future<MySubscription> mine() async {
    if (MotoGoSupabase.currentUser == null) return MySubscription.none;
    try {
      final r = await MotoGoSupabase.client
          .rpc('get_my_subscription', params: {'p_source': cryptoSource()}).timeout(_rpcTimeout);
      return MySubscription.fromJson(r);
    } catch (e) {
      debugPrint('[Sub] mine: $e');
      return MySubscription.none;
    }
  }

  /// Kontrola pravidel tarifu pro termín (null = nevíme — síť / chybí RPC).
  static Future<SubCheck?> check(String motoId, DateTime start, DateTime end, {String? excludeBookingId}) async {
    try {
      final r = await MotoGoSupabase.client.rpc('subscription_check_booking', params: {
        'p_moto_id': motoId,
        'p_start': subDay(start),
        'p_end': subDay(end),
        if (excludeBookingId != null) 'p_exclude_booking_id': excludeBookingId,
      }).timeout(_rpcTimeout);
      return SubCheck.fromJson(r);
    } catch (e) {
      debugPrint('[Sub] check: $e');
      return null;
    }
  }

  static Future<SubResult> rpc(String fn, [Map<String, dynamic>? params]) async {
    try {
      final r = await MotoGoSupabase.client.rpc(fn, params: params).timeout(_rpcTimeout);
      return SubResult.fromJson(r);
    } on TimeoutException {
      return SubResult.offline;
    } catch (e) {
      debugPrint('[Sub] $fn: $e');
      return isNetworkError(e) ? SubResult.offline : SubResult.missing;
    }
  }

  /// Vznikla nezaplacená rezervace → čerpat z předplatného (atomicky
  /// potvrdí 0 Kč; s placenou dopravou vrátí `total` k úhradě).
  static Future<SubResult> applyToBooking(String bookingId) =>
      rpc('apply_subscription_to_booking', {'p_booking_id': bookingId});

  /// Sleva na dopravu pro běžnou rezervaci předplatitele (i přiznání
  /// podmínek u rezervace bez dopravy — P10 §1.2).
  static Future<SubResult> applyDelivery(String bookingId) =>
      rpc('apply_subscriber_delivery', {'p_booking_id': bookingId});

  /// Úprava výpůjčky z předplatného (suchý běh = náhled, jinak zápis).
  static Future<SubResult> changeBooking(String bookingId,
          {DateTime? start, DateTime? end, String? motoId, String? pickupTime, bool dryRun = true}) =>
      rpc('subscription_change_booking', {
        'p_booking_id': bookingId,
        'p_new_start': start == null ? null : subDay(start),
        'p_new_end': end == null ? null : subDay(end),
        'p_new_moto_id': motoId,
        'p_dry_run': dryRun,
        'p_new_pickup_time': pickupTime,
      });

  static Future<SubResult> setAutoRenew(bool on, {bool confirm = false}) =>
      rpc('subscription_set_auto_renew', {'p_on': on, 'p_confirm': confirm});

  static Future<SubResult> setNextPlan(String plan, {String? billing, bool confirm = false}) =>
      rpc('subscription_set_next_plan', {'p_plan': plan, 'p_billing': billing, 'p_confirm': confirm});

  static Future<SubResult> startNow() => rpc('subscription_start_now');

  static Future<SubResult> upgradeQuote(String plan) => rpc('subscription_upgrade_quote', {'p_plan': plan});

  static Future<SubResult> withdrawQuote() => rpc('subscription_withdraw_quote');

  static Future<SubResult> withdraw({String? bankAccount}) =>
      rpc('subscription_withdraw', {'p_bank_account': bankAccount});

  /// Objednávka k úhradě kryptem (roční / obnovení / upgrade / dluh).
  static Future<SubResult> createOrder(String id, String purpose, {String? plan}) => rpc(
      'subscription_create_order', {'p_id': id, 'p_purpose': purpose, 'p_plan': plan, 'p_payment_method': 'crypto'});

  static Future<SubResult> conflictToCommercial(String bookingId) =>
      rpc('subscription_conflict_to_commercial', {'p_booking_id': bookingId});

  /// Koupě: edge `subscription-checkout` (karta → URL Stripe; krypto →
  /// požadavek / objednávka). Chybí funkce → `unavailable`.
  static Future<SubResult> checkout({
    required String plan,
    required String billing,
    required String payMethod,
    String? asset,
    required String locale,
    required bool earlyStart,
  }) =>
      edge('subscription-checkout', {
        'action': 'buy',
        'plan': plan,
        'billing': billing,
        'pay_method': payMethod,
        if (asset != null) 'asset': asset,
        'locale': locale,
        'source': cryptoSource(),
        'consents': {'contract': true, 'terms': true, 'early_start': earlyStart, if (billing == 'monthly') 'recurring': true},
      });

  /// Správa přes Stripe (edge `subscription-checkout`: portal, upgrade,
  /// pay — dlužná splátka `pay_due` = purpose installments, zbývající cena
  /// `pay_accelerated` = purpose accelerated).
  static Future<SubResult> manage(String action, [Map<String, dynamic>? extra]) {
    final body = <String, dynamic>{'action': action, 'source': cryptoSource(), ...?extra};
    if (action == 'pay_due' || action == 'pay_accelerated') {
      body
        ..['action'] = 'pay'
        ..['pay_method'] = 'card'
        ..['purpose'] = action == 'pay_due' ? 'installments' : 'accelerated';
    }
    return edge('subscription-checkout', body);
  }

  static Future<SubResult> edge(String fn, Map<String, dynamic> body) async {
    try {
      final token = MotoGoSupabase.currentSession?.accessToken;
      final res = await http
          .post(
            Uri.parse('${MotoGoSupabase.url}/functions/v1/$fn'),
            headers: {
              'Content-Type': 'application/json',
              'Authorization': 'Bearer ${token ?? MotoGoSupabase.anonKey}',
              'apikey': MotoGoSupabase.anonKey,
            },
            body: jsonEncode(body),
          )
          .timeout(_edgeTimeout);
      if (res.statusCode == 404) return SubResult.missing;
      Object? data;
      try {
        data = jsonDecode(res.body);
      } catch (_) {
        return SubResult.missing;
      }
      if (data is! Map) return SubResult.missing;
      final m = Map<String, dynamic>.from(data);
      if (m['error'] == null && res.statusCode >= 400) m['error'] = m['code'] ?? 'unavailable';
      if (m['success'] == null && m['error'] == null) m['success'] = true;
      return SubResult.fromJson(m);
    } on TimeoutException {
      return SubResult.offline;
    } catch (e) {
      debugPrint('[Sub] $fn: $e');
      return isNetworkError(e) ? SubResult.offline : SubResult.missing;
    }
  }
}
