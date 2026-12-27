import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart' show PostgrestException;
import 'guarded_stream.dart';
import 'payment_pending_marker.dart';
import 'supabase_client.dart';
import '../features/payment/stripe_service.dart'
    show StripeService, NextActionOutcome;
import '../features/payment/crypto/crypto_api.dart' show CryptoApi;
import '../features/payment/crypto/crypto_models.dart' show CryptoRequest, CryptoState;

// Oznámení výsledku platby po restartu appky (dřív v tomto souboru).
export 'paid_after_restart.dart' show PaidAfterRestart, paidAfterRestartProvider;

/// True while the PaymentScreen is on screen. Driven by PaymentScreen's
/// widget lifecycle (initState/dispose), NOT by go_router's matchedLocation.
///
/// Důvod: na platbu se naviguje přes `context.push('/payment')` (imperativně).
/// U imperativního pushe go_router NEAKTUALIZUJE `GoRouterState.of(context)
/// .matchedLocation` ve `ShellRoute` builderu (zůstane na `/booking`), takže
/// kontrola podle route stringu („onPaymentScreen") nikdy nesedí a FAB se
/// neschoval. Tento příznak je navázaný přímo na existenci PaymentScreen, takže
/// funguje bez ohledu na routovací kvírky. AppShell ho čte a skryje všechny
/// plovoucí FAB panely, aby nepřekrývaly tlačítko „Zaplatit".
final paymentScreenActiveProvider = StateProvider<bool>((ref) => false);

/// True, dokud PaymentScreen čeká na výsledek platby (stržení karty, 3DS,
/// potvrzení serverem). AppShell pak záložkou spodní lišty neodvede zákazníka
/// pryč bez potvrzení — ztracený výsledek vedl k opakované (dvojí) platbě.
final paymentProcessingProvider = StateProvider<bool>((ref) => false);

/// Co udělat, když zákazník z běžící platby přesto odejde záložkou (po
/// potvrzení). E-shop: „Platba se ověřuje" místo plného košíku — jinak by
/// nová objednávka vedla k druhé platbě. null = jen přejít na záložku.
final paymentLeaveActionProvider = StateProvider<void Function()?>((ref) => null);

/// True dokud je na obrazovce některý z APP-LEVEL overlayů (jazyk, oprávnění,
/// intro). Ty sedí ve `Stack`u v `MaterialApp.builder` AŽ ZA `child!`, takže
/// se kreslí NAD dialogem level-up oslavy — kdyby se oslava spustila pod nimi,
/// 67s video by běželo neviditelně a zapsalo by se jako „už oslaveno".
/// `LoyaltyLevelUpWatcher` proto oslavu odloží (bez zápisu) dokud je true.
final onboardingOverlayActiveProvider = StateProvider<bool>((ref) => false);

/// Pending booking data for the FAB — mirrors _checkAndShowBookingFab()
/// from reservations-ui.js. Shows unpaid bookings within the 30-min window
/// (server: auto_cancel_expired_pending, app = 30 min).
class PendingBooking {
  final String id;
  final double totalPrice;
  final DateTime createdAt;
  /// Platba už byla odeslána a čeká se na potvrzení (lokální značka) — FAB
  /// pak NEnabízí další platbu, jen „Platba se ověřuje".
  final bool verifying;
  /// Otevřená platba kryptoměnou (K6): rezervaci drží server do její
  /// platnosti (3 h, ne 30 min) — FAB ji pak otevře, ne platbu kartou.
  final CryptoRequest? crypto;
  /// Okno na zaplacení vyžádané appkou (5.0.6, `bookings.pay_hold_until`,
  /// zapisuje jen server) — konec okna místo 30 min od vzniku.
  final DateTime? holdUntil;
  /// Zvolený kanál (`qr` = čeká na převod → panel otevře platbu převodem).
  final String? payChannel;

  const PendingBooking({
    required this.id,
    required this.totalPrice,
    required this.createdAt,
    this.verifying = false,
    this.crypto,
    this.holdUntil,
    this.payChannel,
  });

  /// Čeká na platbu převodem (QR).
  bool get bank => payChannel == 'qr';

  /// Konec okna pro platbu kartou: okno serveru, jinak 30 min od vzniku.
  DateTime get cardDeadline => holdUntil ?? createdAt.add(const Duration(minutes: 30));

  /// Konec okna na zaplacení: krypto požadavek, okno serveru, jinak 30 min.
  DateTime get deadline {
    final c = crypto;
    if (c != null) {
      final exp = c.expiresAt;
      // Peníze už dorazily (čeká se na síť / platbu kontroluje obsluha) →
      // server drží dál; nikdy „0:00“.
      if ((c.state == CryptoState.detected || c.state == CryptoState.review) &&
          (exp == null || exp.isBefore(DateTime.now()))) {
        return DateTime.now().add(const Duration(hours: 1));
      }
      if (exp != null) return exp;
    }
    return cardDeadline;
  }

  /// Text proužku / tlačítka, když rezervaci drží krypto platba: čeká se na
  /// ni, nebo ji kontroluje obsluha (pak žádná další platba).
  String get cryptoLabelKey => crypto?.state == CryptoState.review ? 'cryptoStateReview' : 'cryptoAwaiting';

  /// Remaining milliseconds before expiry (30 min from created_at) —
  /// zrcadlí serverové okno auto_cancel_expired_pending (mig. 20260904b);
  /// s krypto platbou do platnosti požadavku.
  int get remainingMs => deadline.difference(DateTime.now()).inMilliseconds;

  bool get isExpired => remainingMs <= 0;

  /// Format remaining time as "M:SS" (od hodiny „H:MM:SS“ — krypto).
  String get timeLabel {
    final ms = remainingMs;
    if (ms <= 0) return '0:00';
    final sec = ((ms % 60000) ~/ 1000).toString().padLeft(2, '0');
    if (ms >= 3600000) {
      final min = ((ms % 3600000) ~/ 60000).toString().padLeft(2, '0');
      return '${ms ~/ 3600000}:$min:$sec';
    }
    return '${ms ~/ 60000}:$sec';
  }
}

/// Začátek okna na zaplacení: pozdější z vytvoření a obnovení rezervace.
DateTime pendingWindowStart(String createdAt, String? restoredAt) {
  final c = DateTime.parse(createdAt);
  final r = restoredAt == null ? null : DateTime.tryParse(restoredAt);
  return r != null && r.isAfter(c) ? r : c;
}

/// Jak často se DB ptáme, jestli rezervace (ještě) čeká na platbu — sekundy.
/// Platí jak pro hledání nové rezervace, tak pro ověřování té zobrazené.
const _recheckSeconds = 5;

const _pendingCols = 'id, status, payment_status, total_price, created_at, restored_at, pay_channel';

/// Sloupec `pay_hold_until` zatím v DB není (SQL 20261219b) → číst bez něj.
bool _noHoldColumn = false;

/// Nezaplacená rezervace zákazníka z appky (status pending/reserved,
/// payment_status unpaid) — nejnovější, nebo konkrétní [bookingId].
Future<Map<String, dynamic>?> _pendingRow(String userId, String? bookingId) async {
  Future<Map<String, dynamic>?> q(bool hold) {
    var f = MotoGoSupabase.client
        .from('bookings')
        .select(hold ? '$_pendingCols, pay_hold_until' : _pendingCols)
        .eq('user_id', userId)
        .inFilter('status', ['reserved', 'pending'])
        .eq('payment_status', 'unpaid')
        // Jen app rezervace: webová čeká na bankovní převod (QR) — nabídnout
        // k ní platbu kartou by vedlo k dvojí platbě.
        .eq('booking_source', 'app');
    if (bookingId != null) f = f.eq('id', bookingId);
    return f.order('created_at', ascending: false).limit(1).maybeSingle().timeout(const Duration(seconds: 10));
  }
  if (_noHoldColumn) return q(false);
  try {
    return await q(true);
  } on PostgrestException catch (e) {
    if (!'${e.code} ${e.message}'.contains('pay_hold_until') && e.code != '42703') rethrow;
    _noHoldColumn = true;
    return q(false);
  }
}

/// Nejnovější nezaplacená rezervace zákazníka, nebo null.
Future<PendingBooking?> _fetchPendingBooking(String userId, [String? bookingId]) async {
  final res = await _pendingRow(userId, bookingId);
  if (res == null) return null;
  final id = res['id'] as String;
  final crypto = res['pay_channel'] == 'crypto' ? await _openCrypto(id) : null;
  return PendingBooking(
    crypto: crypto,
    holdUntil: DateTime.tryParse('${res['pay_hold_until'] ?? ''}')?.toLocal(),
    payChannel: res['pay_channel'] as String?,
    id: id,
    totalPrice: (res['total_price'] as num?)?.toDouble() ?? 0,
    // Obnovená rezervace (D3) má nové 30min okno od obnovy (server
    // auto_cancel_expired_pending počítá od restored_at).
    createdAt: pendingWindowStart(res['created_at'] as String, res['restored_at'] as String?),
    verifying: await PaymentPendingMarker.isPending(id) ||
        await _expiredIntentStillRunning(id),
  );
}

/// Konkrétní nezaplacená rezervace přihlášeného zákazníka (odkaz z e-mailu
/// `…/app/reservations?pay=<id>`), nebo null (zaplacená / zrušená / cizí).
Future<PendingBooking?> fetchPendingBookingById(String bookingId) async {
  final user = MotoGoSupabase.currentUser;
  if (user == null) return null;
  try {
    return await _fetchPendingBooking(user.id, bookingId);
  } catch (_) {
    return null;
  }
}

/// Otevřený krypto požadavek rezervace — nejvýš jednou za 30 s (FAB se
/// ptá DB každých 5 s); chyba / chybí SQL = žádný (dnešní chování).
final _cryptoCache = <String, (DateTime, CryptoRequest?)>{};

Future<CryptoRequest?> _openCrypto(String id) async {
  final hit = _cryptoCache[id];
  if (hit != null && DateTime.now().difference(hit.$1) < const Duration(seconds: 30)) return hit.$2;
  final r = await CryptoApi.openForBooking(id);
  _cryptoCache[id] = (DateTime.now(), r);
  return r;
}

/// Zapomenout uložený krypto stav (po zaplacení / zrušení / nové platbě).
void forgetPendingCrypto(String id) => _cryptoCache.remove(id);

/// Značka „platba odeslána" vypršela (15 min), ale PaymentIntent posledního
/// pokusu známe → zeptat se Stripe, než FAB nabídne DALŠÍ platbu. Prošla /
/// banka ji ještě zpracovává / stav nejde zjistit → „Platba se ověřuje"
/// (značku obnovíme, ať se Stripe neptáme každých 5 s); zamítnutá /
/// nedokončená → značku smazat a platbu nabídnout.
Future<bool> _expiredIntentStillRunning(String id) async {
  final cs = await PaymentPendingMarker.expiredIntent(id);
  if (cs == null) return false;
  final o = StripeService.outcomeForStatus(await StripeService.fetchIntentStatus(cs));
  if (o == NextActionOutcome.failed || o == NextActionOutcome.notCompleted) {
    await PaymentPendingMarker.clear(id);
    return false;
  }
  await PaymentPendingMarker.set(id);
  return true;
}

/// Streams the current pending booking (if any) with a 1-second tick
/// for the countdown timer. Mirrors _checkAndShowBookingFab +
/// _startBookingFabCountdown from reservations-ui.js.
///
/// Polls the DB every [_recheckSeconds] — both while no booking is shown (so
/// a newly created one appears) and WHILE one is shown.
///
/// INCIDENT 2026-09-28 (Apple Pay, FAB svítil i po zaplacení): jakmile stream
/// rezervaci našel, tikal 30 minut z PAMĚTI a DB už se neptal. Když platbu
/// potvrdil až webhook PO tom, co appka přestala čekat na potvrzení
/// (`_showProcessingPending` → /reservations uvnitř shellu, provider se
/// nezahodil), nebo když rezervaci zaplatil/zrušil Velín či druhé zařízení,
/// FAB „Dokončit rezervaci" strašil zbývajících ~29 minut. Zaplacená /
/// zrušená / vyměněná rezervace teď FAB do 5 s shodí nebo přepne. Výpadek sítě
/// zobrazenou rezervaci NEshodí (držíme poslední známý stav) — reálně
/// rozdělaná rezervace nesmí blikat.
final pendingBookingFabProvider =
    StreamProvider.autoDispose<PendingBooking?>((ref) => guardedStream(() async* {
  final user = MotoGoSupabase.currentUser;
  if (user == null) {
    yield null;
    return;
  }

  PendingBooking? booking;
  while (true) {
    try {
      booking = await _fetchPendingBooking(user.id);
    } catch (_) {
      // Network error: keep the last known booking (if still valid), otherwise
      // wait and retry.
      if (booking == null || booking.isExpired) {
        yield null;
        await Future.delayed(const Duration(seconds: _recheckSeconds));
        continue;
      }
    }

    if (booking == null || booking.isExpired) {
      yield null;
      // No pending booking — re-check in 5 s
      await Future.delayed(const Duration(seconds: _recheckSeconds));
      continue;
    }

    // Tick every second for the countdown; after [_recheckSeconds] ticks loop
    // back and ask the DB again (paid / cancelled → FAB disappears).
    var ticks = 0;
    while (!booking.isExpired && ticks < _recheckSeconds) {
      yield booking;
      await Future.delayed(const Duration(seconds: 1));
      ticks++;
    }
  }
}));

/// Cancel a pending booking — mirrors dismissBookingFab() from
/// reservations-ui.js: sets status=cancelled in DB.
/// [reason] = interní důvod pro Velín (vypršení času / nový pokus o platbu).
Future<void> cancelPendingBooking(String bookingId,
    {String reason = 'Zákazník si to rozmyslel'}) async {
  await MotoGoSupabase.client.from('bookings').update({
    'status': 'cancelled',
    'cancelled_by_source': 'customer',
    'cancellation_reason': reason,
    'cancelled_at': DateTime.now().toIso8601String(),
  }).eq('id', bookingId).eq('payment_status', 'unpaid')
      .timeout(const Duration(seconds: 15));
}
