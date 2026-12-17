import 'package:flutter/foundation.dart';

import '../../../core/currency.dart';
import '../../../core/i18n/i18n_provider.dart';
import 'crypto_models.dart';

/// Jak obrazovka krypto platby skončila (návratová hodnota trasy).
enum CryptoPayExit { paid, failed, card, later }

class CryptoPayResult {
  final CryptoPayExit exit;
  final CryptoRequest request;
  const CryptoPayResult(this.exit, this.request);
}

/// Vstup trasy `Routes.cryptoPay` (`extra`).
class CryptoPayArgs {
  final CryptoRequest request;
  /// Co se platí („Rezervace“, „Doplatek…“, „Objednávka“).
  final String title;
  /// Platba drží nezaplacenou rezervaci (texty „termín ti držíme“).
  final bool holdsBooking;
  /// Nabízet „Zaplatit kartou“ (zruší požadavek a vrátí na platbu kartou).
  final bool allowCard;
  const CryptoPayArgs({required this.request, required this.title, this.holdsBooking = false, this.allowCard = true});
}

/// Hodnoty a akce pro oba vzhledy obrazovky (logika je v `crypto_pay_screen`).
class CryptoPayVm {
  final CryptoRequest req;
  final String title;
  final String timeLeft;
  final bool holdsBooking;
  final bool showCard;
  final bool busy;
  final VoidCallback onCopyAmount;
  final VoidCallback onCopyAddress;
  final VoidCallback onOpenWallet;
  final VoidCallback onCard;
  final VoidCallback onLater;
  final VoidCallback onBack;

  const CryptoPayVm({
    required this.req,
    required this.title,
    required this.timeLeft,
    required this.holdsBooking,
    required this.showCard,
    required this.busy,
    required this.onCopyAmount,
    required this.onCopyAddress,
    required this.onOpenWallet,
    required this.onCard,
    required this.onLater,
    required this.onBack,
  });

  CryptoState get state => req.state;
  bool get open => cryptoOpen(req.state);
  /// Platební údaje (částka, adresa, QR) se ukazují jen u čekající platby.
  bool get showPayData => req.state == CryptoState.pending;
  String get ticker => req.info.ticker;
  String get network => req.info.network;
  String get amountLine => '${req.amountText} $ticker';
  String get czkLine => req.amountCzk > 0 ? Money.czk(req.amountCzk) : '';

  /// „Vidíme v síti (zatím nepotvrzeno): 0.0012 BTC“ — jen u rozjeté platby
  /// s nepotvrzeným převodem; jinak null.
  String? seenLine(AppTranslations tr) {
    final p = req.pendingText;
    if (p == null || req.state != CryptoState.detected) return null;
    return tr.trArgs('cryptoSeenLine', {'amount': '$p $ticker'});
  }
}

/// Nadpis a vysvětlení stavu (co se děje · co dál) — stejné v obou vzhledech.
(String, String) cryptoStateTexts(AppTranslations tr, CryptoPayVm vm) {
  final r = vm.req;
  switch (r.state) {
    case CryptoState.pending:
    case CryptoState.none:
      return (tr.tr('cryptoStatePending'), tr.tr(vm.holdsBooking ? 'cryptoStatePendingHold' : 'cryptoStatePendingSub'));
    case CryptoState.detected:
      final conf = tr.trArgs('cryptoConfirmations', {'n': r.confirmations, 'm': r.minConfirmations});
      // Převod je v síti vidět, ale ještě ho nic nepotvrdilo (může i zmizet).
      final title = r.pendingText != null ? 'cryptoStateSeen' : 'cryptoStateDetected';
      return (tr.tr(title), '$conf ${tr.tr('cryptoStateDetectedSub')}');
    case CryptoState.paid:
      return (tr.tr('cryptoStatePaid'), tr.tr('cryptoStatePaidSub'));
    case CryptoState.expired:
      return (tr.tr('cryptoStateExpired'), tr.tr('cryptoStateExpiredSub'));
    case CryptoState.cancelled:
      return (tr.tr('cryptoStateCancelled'), tr.tr('cryptoStateCancelledSub'));
    case CryptoState.review:
      return (tr.tr('cryptoStateReview'), tr.tr('cryptoStateReviewSub'));
    case CryptoState.failed:
      return (tr.tr('cryptoStateFailed'), tr.tr('cryptoStateFailedSub'));
  }
}

/// „H:MM:SS“ / „M:SS“ do [until] (null = prázdné, uplynulé = „0:00“).
String cryptoTimeLeft(DateTime? until, [DateTime? now]) {
  if (until == null) return '';
  final d = until.difference(now ?? DateTime.now());
  if (d.isNegative) return '0:00';
  String two(int n) => n.toString().padLeft(2, '0');
  if (d.inHours >= 1) return '${d.inHours}:${two(d.inMinutes % 60)}:${two(d.inSeconds % 60)}';
  return '${d.inMinutes}:${two(d.inSeconds % 60)}';
}
