import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../../core/supabase_client.dart';
import '../payment/crypto/crypto_api.dart' show cryptoSource;
import '../payment/net_error.dart' show isNetworkError;
import 'subscription_breakdown.dart';
import 'subscription_models.dart';
import 'subscription_terms.dart';

/// Volání serveru pro MotoGo24 Předplatné (kontrakt `P12b_sql_api_rpc.md`
/// + `P13_rozhodnuti_2026-12-14.md`). Dokud SQL / edge neexistují, každá
/// chyba = „není k dispozici“ a appka se chová jako dnes (nic nového
/// neukáže). Kanál `app` / `app_ios` řídí přepínače na serveru.

class SubscriptionApi {
  SubscriptionApi._();

  static const _rpcTimeout = Duration(seconds: 15);
  static const _edgeTimeout = Duration(seconds: 30);
  static const _fn = 'subscription-checkout';

  /// Testy: náhrada sítě (edge `fn` + tělo / RPC `fn` + parametry).
  @visibleForTesting
  static Future<SubResult> Function(String fn, Map<String, dynamic> body)? edgeHook;
  @visibleForTesting
  static Future<Object?> Function(String fn, Map<String, dynamic>? params)? rpcHook;

  static Future<Object?> _call(String fn, [Map<String, dynamic>? params]) {
    final hook = rpcHook;
    if (hook != null) return hook(fn, params);
    return MotoGoSupabase.client.rpc(fn, params: params).timeout(_rpcTimeout);
  }

  /// Nabídka tarifů. Chybí RPC / síť → [SubOffer.empty] (nic se neukáže).
  static Future<SubOffer> offer() async {
    try {
      return SubOffer.fromJson(await _call('get_subscription_offer', {'p_source': cryptoSource()}));
    } catch (e) {
      debugPrint('[Sub] offer: $e');
      return SubOffer.empty;
    }
  }

  /// Stav předplatného přihlášeného zákazníka. Chyba → bez předplatného.
  static Future<MySubscription> mine() async {
    if (rpcHook == null && MotoGoSupabase.currentUser == null) return MySubscription.none;
    try {
      return MySubscription.fromJson(await _call('get_my_subscription', {'p_source': cryptoSource()}));
    } catch (e) {
      debugPrint('[Sub] mine: $e');
      return MySubscription.none;
    }
  }

  /// Kontrola pravidel tarifu pro termín (null = nevíme — síť / chybí RPC).
  static Future<SubCheck?> check(String motoId, DateTime start, DateTime end, {String? excludeBookingId}) async {
    try {
      final r = await _call('subscription_check_booking', {
        'p_moto_id': motoId,
        'p_start': subDay(start),
        'p_end': subDay(end),
        if (excludeBookingId != null) 'p_exclude_booking_id': excludeBookingId,
      });
      return SubCheck.fromJson(r);
    } catch (e) {
      debugPrint('[Sub] check: $e');
      return null;
    }
  }

  /// Rozpis ceny výpůjčky z předplatného (b7). null = RPC chybí / síť /
  /// není z předplatného → detail ukáže řádky jako dřív.
  static Future<SubBreakdown?> bookingBreakdown(String bookingId) async {
    try {
      return SubBreakdown.fromJson(await _call('get_subscription_booking_breakdown', {'p_booking_id': bookingId}));
    } catch (e) {
      debugPrint('[Sub] breakdown: $e');
      return null;
    }
  }

  /// Závazná cena dopravy sazbou tarifu ze standardní ceny stran (b7).
  /// null = RPC chybí / síť → formulář počítá jako dřív.
  static Future<SubDeliveryQuote?> deliveryQuote(double pickupFee, double returnFee) async {
    try {
      return SubDeliveryQuote.fromJson(
          await _call('subscription_delivery_quote', {'p_pickup_fee': pickupFee, 'p_return_fee': returnFee}));
    } catch (e) {
      debugPrint('[Sub] deliveryQuote: $e');
      return null;
    }
  }

  /// Důvod, proč by doprava v rámci předplatného neprošla, ještě před
  /// založením rezervace (b8 `subscription_delivery_check`). null = projde,
  /// RPC chybí nebo síť → formulář se chová jako dřív (odmítne až zápis).
  static Future<SubCheck?> deliveryCheck(Map<String, dynamic> params) async {
    try {
      final j = await _call('subscription_delivery_check', params);
      if (j is! Map) return null;
      final c = SubCheck.fromJson(Map<String, dynamic>.from(j));
      return c.deliveryRefusal == null ? null : c;
    } catch (e) {
      debugPrint('[Sub] deliveryCheck: $e');
      return null;
    }
  }

  /// Podmínky storna / zkrácení rezervace (P13 B2). null = RPC chybí / síť
  /// → appka počítá procento jako dnes (`StornoCalc`).
  static Future<CancelTerms?> cancelTerms(String bookingId) async {
    try {
      return CancelTerms.fromJson(await _call('get_booking_cancel_terms', {'p_booking_id': bookingId}));
    } catch (e) {
      debugPrint('[Sub] cancelTerms: $e');
      return null;
    }
  }

  static Future<SubResult> rpc(String fn, [Map<String, dynamic>? params]) async {
    try {
      return SubResult.fromJson(await _call(fn, params));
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

  /// Cena koupě se slevovými kódy / poukazy (`subscription_quote`, nic
  /// nezapisuje). Chybí RPC → [SubQuote.missing], síť → [SubQuote.offline].
  static Future<SubQuote> quote(
      {required String plan, required String billing, required String channel, required List<String> codes}) async {
    try {
      return SubQuote.fromJson(await _call('subscription_quote', {
        'p_plan': plan,
        'p_billing': billing,
        'p_pay_channel': billing == 'monthly' ? 'card' : channel,
        'p_codes': codes,
        'p_source': cryptoSource(),
      }));
    } on TimeoutException {
      return SubQuote.offline;
    } catch (e) {
      debugPrint('[Sub] quote: $e');
      return isNetworkError(e) ? SubQuote.offline : SubQuote.missing;
    }
  }

  static Future<SubResult> upgradeQuote(String plan) => rpc('subscription_upgrade_quote', {'p_plan': plan});

  static Future<SubResult> withdrawQuote() => rpc('subscription_withdraw_quote');

  static Future<SubResult> withdraw({String? bankAccount}) =>
      rpc('subscription_withdraw', {'p_bank_account': bankAccount});

  static Future<SubResult> conflictToCommercial(String bookingId) =>
      rpc('subscription_conflict_to_commercial', {'p_booking_id': bookingId});

  /// Datum narození do profilu před koupí (předplatné je od 18 let; stejně
  /// jako web zapisuje `profiles.date_of_birth` přihlášeného zákazníka).
  static Future<SubResult> saveDob(DateTime dob) async {
    final hook = rpcHook;
    try {
      if (hook != null) {
        await hook('profiles.date_of_birth', {'date_of_birth': subDay(dob)});
        return const SubResult(success: true);
      }
      final uid = MotoGoSupabase.currentUser?.id;
      if (uid == null) return const SubResult(success: false, error: 'unauthenticated');
      await MotoGoSupabase.client
          .from('profiles')
          .update({'date_of_birth': subDay(dob)})
          .eq('id', uid)
          .timeout(_rpcTimeout);
      return const SubResult(success: true);
    } on TimeoutException {
      return SubResult.offline;
    } catch (e) {
      debugPrint('[Sub] dob: $e');
      return isNetworkError(e) ? SubResult.offline : SubResult.missing;
    }
  }

  static Map<String, dynamic> _base(String action, String locale) =>
      {'action': action, 'locale': locale, 'source': cryptoSource()};

  /// Koupě: edge `subscription-checkout` akce `buy` (karta → `checkout_url`
  /// Stripe; krypto → objednávka + požadavek). Chybí funkce → `unavailable`.
  static Future<SubResult> checkout({
    required String plan,
    required String billing,
    required String payMethod,
    String? asset,
    required String locale,
    required bool earlyStart,
    List<String> codes = const [],
  }) =>
      edge(_fn, {
        ..._base('buy', locale),
        'plan': plan,
        'billing': billing,
        'pay_method': payMethod,
        if (asset != null) 'asset': asset,
        // Slevové kódy / poukazy jen když je zákazník zadal (spec §3).
        if (codes.isNotEmpty) 'codes': codes,
        // Klíče souhlasů sjednocené s webem (R2 12b).
        'consents': {'contract': true, 'terms': true, 'early_start': earlyStart, if (billing == 'monthly') 'monthly_card': true},
      });

  /// Jednorázová úhrada (P13 B5): [purpose] `installments` (dlužné splátky)
  /// / `accelerated` (zbývající cena) / `renewal` (další rok); [method]
  /// `card` → `pay_url` / `checkout_url`, `crypto` → objednávka + požadavek.
  static Future<SubResult> pay(String purpose, {required String method, String? asset, required String locale}) =>
      edge(_fn, {
        ..._base('pay', locale),
        'purpose': purpose,
        'pay_method': method,
        if (asset != null) 'asset': asset,
      });

  /// Vyšší tarif (platí hned): karta → `pay_url` (nebo strženo rovnou),
  /// krypto → objednávka + požadavek.
  static Future<SubResult> upgrade(String plan, {required String method, String? asset, required String locale}) =>
      edge(_fn, {
        ..._base('upgrade', locale),
        'plan': plan,
        'pay_method': method,
        if (asset != null) 'asset': asset,
      });

  /// Zrušení nezaplacené objednávky (spec §5): edge uklidí i rozdělanou
  /// platbu ve Stripe (samotné RPC by ji nechalo viset). Tlačítko jen při
  /// `can_cancel_pending`; starší server → `cancel_unsupported` / `unavailable`.
  static Future<SubResult> cancelPending(String? id, {required String locale}) =>
      edge(_fn, {..._base('cancel_pending', locale), 'subscription_id': id});

  /// Stripe zákaznický portál (výměna karty) → `url`.
  static Future<SubResult> portal({required String locale}) => edge(_fn, _base('portal', locale));

  /// Přechod roční → měsíční platba kartou od dalšího období (P13 B3) →
  /// `checkout_url` (zadání karty; první splátka první den dalšího období).
  static Future<SubResult> switchMonthly({required String locale}) => edge(_fn, _base('switch_monthly', locale));

  /// Ztracená vazba karty měsíčního předplatného (P13 FK1): zadat kartu
  /// znovu → `checkout_url` | `url`; `card_active` = karta už je připojená.
  static Future<SubResult> rebindCard({required String locale}) => edge(_fn, _base('rebind_card', locale));

  /// Odpověď edge funkce → [SubResult] (čistá funkce, testy). 404 / ne-JSON
  /// = funkce chybí; 401 = vypršelé přihlášení (`unauthenticated`).
  static SubResult edgeResult(int status, String body) {
    if (status == 404) return SubResult.missing;
    Object? data;
    try {
      data = jsonDecode(body);
    } catch (_) {
      return status == 401 ? const SubResult(success: false, error: 'unauthenticated') : SubResult.missing;
    }
    if (data is! Map) return SubResult.missing;
    final m = Map<String, dynamic>.from(data);
    if (status == 401) m['error'] = 'unauthenticated';
    if (m['error'] == null && status >= 400) m['error'] = m['code'] ?? 'unavailable';
    if (m['success'] == null && m['error'] == null) m['success'] = true;
    return SubResult.fromJson(m);
  }

  static Future<SubResult> edge(String fn, Map<String, dynamic> body) async {
    final hook = edgeHook;
    if (hook != null) return hook(fn, body);
    try {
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
          .timeout(_edgeTimeout);
      // Vypršelé přihlášení: obnovit a zkusit jednou znovu (jako platby).
      var token = MotoGoSupabase.currentSession?.accessToken;
      if (MotoGoSupabase.currentSession?.isExpired ?? false) token = await _refresh() ?? token;
      var res = await send(token);
      if (res.statusCode == 401 && token != null) {
        final again = await _refresh();
        if (again != null) res = await send(again);
      }
      return edgeResult(res.statusCode, res.body);
    } on TimeoutException {
      return SubResult.offline;
    } catch (e) {
      debugPrint('[Sub] $fn: $e');
      return isNetworkError(e) ? SubResult.offline : SubResult.missing;
    }
  }

  static Future<String?> _refresh() async {
    try {
      final r = await MotoGoSupabase.client.auth.refreshSession().timeout(const Duration(seconds: 20));
      return r.session?.accessToken;
    } catch (_) {
      return null;
    }
  }
}
