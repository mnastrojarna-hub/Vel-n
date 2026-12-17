import 'package:flutter/foundation.dart';

import '../../../core/currency.dart';
import '../../../core/i18n/i18n_provider.dart';
import 'bank_models.dart';

/// Jak obrazovka platby převodem skončila (návratová hodnota trasy).
/// `other` = zákazník chce platit jinak (požadavek je zrušený), `cancelled`
/// = zrušil platbu převodem, `cancelBooking` = chce zrušit rezervaci,
/// `expired` = lhůta rezervace vypršela (nová rezervace).
enum BankPayExit { paid, other, later, cancelled, cancelBooking, expired }

class BankPayResult {
  final BankPayExit exit;
  final BankRequest request;
  const BankPayResult(this.exit, this.request);
}

/// Vstup trasy `Routes.bankPay` (`extra`).
class BankPayArgs {
  final BankRequest request;
  /// Co se platí („Rezervace“, „Doplatek…“, „Objednávka“).
  final String title;
  /// Platí se rezervace (stav z `booking_pay_window`, texty „rezervaci
  /// potvrdíme“, odkaz na zrušení rezervace). Jinak požadavek
  /// (`bank_payment_requests`: doplatek, objednávka, předplatné).
  final bool holdsBooking;
  /// Nabízet „Zaplatit jinak“ (karta / krypto na předchozí obrazovce).
  final bool allowOther;
  /// „Vystavit nové platební údaje“ po vypršení požadavku (nový VS).
  final Future<BankRequest?> Function()? renew;
  const BankPayArgs({
    required this.request,
    required this.title,
    this.holdsBooking = false,
    this.allowOther = true,
    this.renew,
  });
}

/// Hodnoty a akce pro oba vzhledy (logika je v `bank_pay_screen`).
class BankPayVm {
  final BankRequest req;
  final String title;
  final String timeLeft;
  final bool holdsBooking;
  final bool showOther;
  final bool showRenew;
  final bool busy;
  final void Function(String text) onCopy;
  final VoidCallback onOther;
  final VoidCallback onLater;
  final VoidCallback onCancel;
  final VoidCallback onRenew;
  final VoidCallback onBack;

  const BankPayVm({
    required this.req,
    required this.title,
    required this.timeLeft,
    required this.holdsBooking,
    required this.showOther,
    required this.showRenew,
    required this.busy,
    required this.onCopy,
    required this.onOther,
    required this.onLater,
    required this.onCancel,
    required this.onRenew,
    required this.onBack,
  });

  BankState get state => req.state;
  bool get open => req.open;
  bool get showPayData => req.open && req.hasPayData;
  String get amountLine => req.currency == 'CZK' ? Money.czk(req.amount) : '${req.amount} ${req.currency}';

  /// Řádky ke kopírování (popisek, hodnota, klíč testu) — jen vyplněné.
  List<(String, String, String)> rows(AppTranslations tr) => [
        (tr.tr('bankAmount'), amountLine, 'bank-copy-amount'),
        if (req.account.isNotEmpty) (tr.tr('bankAccount'), req.account, 'bank-copy-account'),
        if (req.iban.isNotEmpty) (tr.tr('bankIban'), req.iban, 'bank-copy-iban'),
        (tr.tr('bankVs'), req.vs, 'bank-copy-vs'),
        if (req.message.isNotEmpty) (tr.tr('bankMessage'), req.message, 'bank-copy-message'),
        if (req.recipient.isNotEmpty) (tr.tr('bankRecipient'), req.recipient, 'bank-copy-recipient'),
      ];

  /// Hodnota ke kopírování: částka bez mezer a měny („3700“).
  String copyValue(String key, String shown) {
    if (key != 'bank-copy-amount') return shown;
    final a = req.amount;
    return a == a.roundToDouble() ? '${a.round()}' : a.toStringAsFixed(2);
  }

  /// „Zaplať do 19. 12. 2026 16:00“ — text lhůty od serveru.
  String? deadlineLine(AppTranslations tr) =>
      req.open && req.deadlineText.isNotEmpty ? tr.trArgs('bankPayBy', {'deadline': req.deadlineText}) : null;
}

/// Nadpis a vysvětlení stavu — stejné v obou vzhledech.
(String, String) bankStateTexts(AppTranslations tr, BankPayVm vm) {
  final h = vm.holdsBooking;
  switch (vm.state) {
    case BankState.pending:
    case BankState.unknown:
      return (tr.tr('bankStatePending'), tr.tr(h ? 'bankStatePendingHold' : 'bankStatePendingSub'));
    case BankState.paid:
      return (tr.tr('bankStatePaid'), tr.tr(h ? 'bankStatePaidHold' : 'bankStatePaidSub'));
    case BankState.expired:
      return (tr.tr('bankStateExpired'), tr.tr(h ? 'bankStateExpiredHold' : 'bankStateExpiredSub'));
    case BankState.cancelled:
      return (tr.tr(h ? 'bankStateCancelledHold' : 'bankStateCancelled'),
          tr.tr(h ? 'bankStateCancelledHoldSub' : 'bankStateCancelledSub'));
  }
}
