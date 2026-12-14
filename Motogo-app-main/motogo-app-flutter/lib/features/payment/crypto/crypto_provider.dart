import 'package:flutter/widgets.dart' show AppLifecycleListener;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/supabase_client.dart';
import 'crypto_api.dart';
import 'crypto_models.dart';

/// Nabídka krypta pro tento kanál. Přepínač bere server (`options`) — appka
/// `feature_flags` sama nečte. Chyba / vypnuto = prázdno → volba se
/// neukáže. Po návratu do appky se načte znovu (Velín přepínač přepne
/// bez restartu appky), stejně jako `gearRentalSettingsProvider`.
final cryptoOptionsProvider = FutureProvider<CryptoOptions>((ref) async {
  try {
    final l = AppLifecycleListener(onResume: ref.invalidateSelf);
    ref.onDispose(l.dispose);
  } catch (_) {}
  if (MotoGoSupabase.currentUser == null) return CryptoOptions.empty;
  return CryptoApi.options();
});

/// Krypto se smí nabídnout pro částku [czk] (data načtená, zapnuto,
/// aspoň jedna mince, částka nad minimem). Během načítání / při chybě false.
bool cryptoOffered(WidgetRef ref, num czk) =>
    ref.watch(cryptoOptionsProvider).maybeWhen(data: (o) => o.allows(czk), orElse: () => false);

/// Otevřený krypto požadavek rezervace (čeká na platbu / potvrzení sítě).
final openCryptoRequestProvider = FutureProvider.autoDispose.family<CryptoRequest?, String>(
    (ref, bookingId) => CryptoApi.openForBooking(bookingId));

/// Vratka v kryptoměně k rezervaci (jen vlastník), nebo null.
final cryptoRefundProvider = FutureProvider.autoDispose.family<CryptoRefund?, String>(
    (ref, bookingId) => CryptoApi.refund(bookingId));
