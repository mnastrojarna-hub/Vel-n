import 'package:flutter/widgets.dart' show AppLifecycleListener, WidgetsBinding;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/supabase_client.dart';
import 'subscription_api.dart';
import 'subscription_breakdown.dart';
import 'subscription_models.dart';
import 'subscription_terms.dart';

/// Po návratu do appky načíst znovu (platba na stránce Stripe, přepínač ve
/// Velíně) — stejně jako `cryptoOptionsProvider`.
void _refreshOnResume(Ref ref) {
  try {
    final l = AppLifecycleListener(onResume: ref.invalidateSelf);
    ref.onDispose(l.dispose);
  } catch (_) {/* bez WidgetsBinding (unit test) */}
}

/// Nabídka tarifů (ceny ze serveru). Chyba / chybí RPC = prázdná nabídka.
/// Obrazovka nabídky i objednávky ji při otevření načte znovu
/// ([subRefreshOffer]) — změna tarifu ve Velínu se ukáže hned.
final subscriptionOfferProvider = FutureProvider<SubOffer>((ref) async {
  _refreshOnResume(ref);
  try {
    if (MotoGoSupabase.currentUser == null) return SubOffer.empty;
  } catch (_) {
    return SubOffer.empty;
  }
  final o = await SubscriptionApi.offer();
  // Výpadek při obnově nesmaže už načtenou nabídku (vypnutý prodej přijde
  // jako `sales_open:false`, ne jako prázdná odpověď).
  if (identical(o, SubOffer.empty)) return SubOffer.lastLoaded ?? o;
  return SubOffer.lastLoaded = o;
});

/// Načíst znovu dřív načtenou nabídku po vykreslení obrazovky (při obnově
/// zůstává vidět předchozí nabídka — žádné bliknutí ani ztráta rozpracované
/// volby). Poprvé se nabídka načítá sama, není co obnovovat.
void subRefreshOffer(WidgetRef ref, bool Function() mounted) {
  if (!ref.read(subscriptionOfferProvider).hasValue) return;
  WidgetsBinding.instance.addPostFrameCallback((_) {
    if (mounted()) ref.invalidate(subscriptionOfferProvider);
  });
}

/// Předplatné přihlášeného zákazníka. Chyba = bez předplatného (nic nového).
final mySubscriptionProvider = FutureProvider<MySubscription>((ref) async {
  _refreshOnResume(ref);
  try {
    if (MotoGoSupabase.currentUser == null) return MySubscription.none;
  } catch (_) {
    return MySubscription.none;
  }
  return SubscriptionApi.mine();
});

/// Má zákazník předplatné (jakýkoli živý stav)? Během načítání false.
final hasSubscriptionProvider = Provider<bool>(
    (ref) => ref.watch(mySubscriptionProvider).valueOrNull?.has ?? false);

/// Vstup do předplatného (Domů, Profil, E-shop): předplatitel vždy (správa
/// funguje i při vypnutém prodeji — P11b §5.9), ostatní jen při otevřeném
/// prodeji pro tento kanál. Vypnuto / chyba / načítání = nic se neukáže.
final subscriptionEntryProvider = Provider<bool>((ref) {
  if (ref.watch(subManageEntryProvider)) return true;
  return ref.watch(subscriptionOfferProvider).valueOrNull?.canBuy ?? false;
});

/// Vstup vede do SPRÁVY předplatného: běžící předplatné, nebo skončené, se
/// kterým jde ještě něco udělat (obnovit, uhradit dluh, dokončit platbu,
/// vratka na cestě) — i při vypnutém prodeji, bez nabídky koupě.
final subManageEntryProvider = Provider<bool>((ref) {
  final s = ref.watch(mySubscriptionProvider).valueOrNull;
  return s != null && (s.has || (s.last?.actionable ?? false));
});

/// Kontrola termínu proti tarifu; klíč `moto|yyyy-mm-dd|yyyy-mm-dd[|vyjmout]`.
final subscriptionCheckProvider = FutureProvider.autoDispose.family<SubCheck?, String>((ref, key) async {
  final p = key.split('|');
  if (p.length < 3) return null;
  final s = DateTime.tryParse(p[1]);
  final e = DateTime.tryParse(p[2]);
  if (s == null || e == null) return null;
  return SubscriptionApi.check(p[0], s, e, excludeBookingId: p.length > 3 && p[3].isNotEmpty ? p[3] : null);
});

String subCheckKey(String motoId, DateTime start, DateTime end, [String? exclude]) =>
    '$motoId|${subDay(start)}|${subDay(end)}${exclude == null ? '' : '|$exclude'}';

/// Podmínky storna / zkrácení rezervace ze serveru (P13 B2:
/// `get_booking_cancel_terms`). null = RPC chybí / síť → dnešní výpočet.
final bookingCancelTermsProvider = FutureProvider.autoDispose
    .family<CancelTerms?, String>((ref, bookingId) => SubscriptionApi.cancelTerms(bookingId));

/// Podmínky storna pro náhled v dialogu / úpravě ([gearOnly] = výpůjčka jen
/// výbavy — storno zdarma se na ni nevztahuje, počítá se jako dnes).
CancelTerms? watchCancelTerms(WidgetRef ref, String bookingId, {bool gearOnly = false}) =>
    gearOnly ? null : ref.watch(bookingCancelTermsProvider(bookingId)).valueOrNull;

/// Rozpis výpůjčky z přehledu předplatného (`bookings[].breakdown`) — bez
/// dalšího volání; null = server ho neposílá / rezervace v přehledu není.
SubBreakdown? subBreakdownFromMine(MySubscription? s, String bookingId) {
  for (final b in s?.bookings ?? const <Map<String, dynamic>>[]) {
    if ('${b['id']}' == bookingId) return SubBreakdown.fromJson(b['breakdown']);
  }
  return null;
}

/// Název tarifu výpůjčky pro kartu rezervace (jen z přehledu, bez volání).
final subBookingPlanProvider = Provider.family<String?, String>((ref, id) {
  final p = subBreakdownFromMine(ref.watch(mySubscriptionProvider).valueOrNull, id)?.planName;
  return p == null || p.isEmpty ? null : p;
});

/// Rozpis ceny pro detail rezervace: z přehledu, jinak RPC
/// `get_subscription_booking_breakdown` (i dokončené výpůjčky). null =
/// starší server → detail ukáže řádky jako dřív.
final subBookingBreakdownProvider = FutureProvider.autoDispose.family<SubBreakdown?, String>((ref, id) async {
  final mine = subBreakdownFromMine(ref.watch(mySubscriptionProvider).valueOrNull, id);
  return mine ?? SubscriptionApi.bookingBreakdown(id);
});

/// Klíč kontroly dopravy před založením rezervace; null = žádná strana na
/// adresu. `motorka|přistavení|odvoz|souřadnice`.
String? subDeliveryCheckKey(String motoId, {required bool pickup, required bool ret,
    double? pLat, double? pLng, double? rLat, double? rLng}) {
  if (!pickup && !ret) return null;
  String c(bool on, double? v) => on && v != null ? '$v' : '';
  return [motoId, pickup ? 1 : 0, ret ? 1 : 0, c(pickup, pLat), c(pickup, pLng), c(ret, rLat), c(ret, rLng)].join('|');
}

/// Odmítnutí dopravy z předplatného předem (b8); null = projde / starší
/// server.
final subDeliveryCheckProvider = FutureProvider.autoDispose.family<SubCheck?, String>((ref, key) async {
  final p = key.split('|');
  if (p.length < 7) return null;
  double? d(int i) => double.tryParse(p[i]);
  return SubscriptionApi.deliveryCheck({
    'p_moto_id': p[0],
    'p_pickup_delivery': p[1] == '1',
    'p_return_delivery': p[2] == '1',
    if (d(3) != null && d(4) != null) ...{'p_pickup_lat': d(3), 'p_pickup_lng': d(4)},
    if (d(5) != null && d(6) != null) ...{'p_return_lat': d(5), 'p_return_lng': d(6)},
  });
});

/// Závazná cena dopravy pro formulář; klíč `přistavení|odvoz` (běžné ceny).
final subDeliveryQuoteProvider = FutureProvider.autoDispose.family<SubDeliveryQuote?, String>((ref, key) async {
  final p = key.split('|');
  final a = double.tryParse(p.first), b = double.tryParse(p.length > 1 ? p[1] : '');
  if (a == null || b == null) return null;
  return SubscriptionApi.deliveryQuote(a, b);
});
