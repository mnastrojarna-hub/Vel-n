import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'router.dart';
import 'i18n/i18n_provider.dart';
import 'pending_booking_fab_provider.dart';
import 'pending_sos_fab_provider.dart';
import '../features/payment/payment_provider.dart';
import '../features/payment/crypto/crypto_pay_vm.dart';
import '../features/reservations/reservation_provider.dart' show reservationsProvider;

/// Pokračovat v rozdělané platbě rezervace (PM-7, přesunuto beze změny z
/// `_BookingFab` v `AppShell`; sdílí ho FAB i v2 obrazovky).
///
/// K6 (5.0.5): čeká-li rezervace na platbu kryptoměnou, otevře se rovnou
/// obrazovka krypta s tímtéž požadavkem; „Zaplatit kartou“ ho zruší a
/// otevře dnešní platbu kartou. Bez krypta beze změny.
Future<void> openPendingPayment(BuildContext context, WidgetRef ref, PendingBooking booking) async {
  final crypto = booking.crypto;
  if (crypto != null) {
    final tr = t(context);
    final res = await context.push<CryptoPayResult>(
      Routes.cryptoPay,
      extra: CryptoPayArgs(
        request: crypto,
        title: tr.tr('bookingReservation'),
        holdsBooking: true,
        // Kartou jen dokud běží kartové okno serveru (30 min od vzniku).
        allowCard: booking.createdAt.add(paymentTimeoutDuration).isAfter(DateTime.now()),
      ),
    );
    forgetPendingCrypto(booking.id);
    ref.invalidate(pendingBookingFabProvider);
    if (!context.mounted) return;
    switch (res?.exit) {
      case CryptoPayExit.paid:
        // Doklady a e-mail poslal server; děkovačka načte stav podle ID.
        ref.invalidate(reservationsProvider);
        ref.read(lastConfirmedBookingProvider.notifier).state = booking.id;
        ref.read(lastConfirmedRestoreProvider.notifier).state = false;
        ref.read(lastConfirmedFromDraftProvider.notifier).state = false;
        context.go(Routes.success);
        return;
      case CryptoPayExit.card:
        break; // → platba kartou níže
      default:
        ref.invalidate(reservationsProvider);
        return;
    }
  }
  // Resume rozdělané platby: PaymentScreen NESMÍ spoléhat na booking
  // draft (po restartu/úklidu je prázdný → „Motorka × 0 dny, 0 Kč
  // zdarma" a vznikaly nesmyslné rezervace). Předáme kontext s ID a
  // částkou přímo z DB řádku rezervace.
  ref.read(paymentContextProvider.notifier).state = PaymentContext(
    flowType: PaymentFlowType.booking,
    bookingId: booking.id,
    amount: booking.totalPrice,
    label: t(context).tr('bookingReservation'),
    bookingCreatedAt: booking.createdAt,
  );
  context.push(Routes.payment);
}

/// Dokončit SOS hlášení — výběr náhradní motorky (PM-7, z `_SosFab`).
void openPendingSos(BuildContext context, WidgetRef ref, PendingSosReplacement incident) {
  context.push(Routes.sosReplacement);
}
