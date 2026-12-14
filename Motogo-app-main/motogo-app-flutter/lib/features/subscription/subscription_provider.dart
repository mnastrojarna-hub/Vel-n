import 'package:flutter/widgets.dart' show AppLifecycleListener;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/supabase_client.dart';
import 'subscription_api.dart';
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
final subscriptionOfferProvider = FutureProvider<SubOffer>((ref) async {
  _refreshOnResume(ref);
  try {
    if (MotoGoSupabase.currentUser == null) return SubOffer.empty;
  } catch (_) {
    return SubOffer.empty;
  }
  return SubscriptionApi.offer();
});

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
