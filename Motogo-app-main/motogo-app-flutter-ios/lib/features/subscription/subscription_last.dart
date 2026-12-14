// Poslední (už neběžící) předplatné z `get_my_subscription.last` (kontrakt
// P12c §4): co s ním jde ještě udělat — obnovit zaplacením (`revive`),
// uhradit dluh (`debt`), dokončit rozpracovanou objednávku (`open_orders`)
// — a vratka pozdní platby, která ho obnovit nemohla (`not_revived`).
// Čisté třídy bez Flutteru (testy); chybějící klíč = nic se nenabízí.

num? _num(Object? v) => v is num ? v : (v is String ? num.tryParse(v) : null);
String? _str(Object? v) => v == null ? null : '$v';
Map<String, dynamic> _map(Object? v) => v is Map ? Map<String, dynamic>.from(v) : const {};

/// Důvody, proč pozdní platba předplatné neobnovila (`sub_not_revived.code`).
const kSubNotRevivedReasons = <String>{
  'withdrawn', 'auto_renew_off', 'sales_closed', 'cancelled_by_staff', 'blocked', 'other_subscription', 'plan_gone',
};

/// Částka, kterou jde zaplatit: `revive` (účel `renewal` — založí nové
/// období) nebo `debt` (`installments` / `accelerated` — jen uzavře dluh).
class SubLastPay {
  final String purpose;
  final num amount;
  final String? planCode;
  const SubLastPay({required this.purpose, required this.amount, this.planCode});

  static SubLastPay? fromJson(Object? raw, {required String fallbackPurpose}) {
    final j = _map(raw);
    final amount = _num(j['amount']);
    if (amount == null || amount <= 0) return null;
    return SubLastPay(purpose: _str(j['purpose']) ?? fallbackPurpose, amount: amount, planCode: _str(j['plan_code']));
  }
}

/// Pozdní platba, kterou nešlo připsat — vratka je na cestě.
class SubNotRevived {
  final num refundAmount;
  /// Důvod (viz [kSubNotRevivedReasons]); neznámý / chybí = obecná věta.
  final String? code;
  /// `pending` | `sent` | `failed` | `cancelled`.
  final String refundStatus;
  final DateTime? createdAt;
  const SubNotRevived({required this.refundAmount, this.code, this.refundStatus = 'pending', this.createdAt});

  bool get sent => refundStatus == 'sent';
  bool get known => kSubNotRevivedReasons.contains(code);

  static SubNotRevived? fromJson(Object? raw) {
    final j = _map(raw);
    if (j.isEmpty) return null;
    return SubNotRevived(
      refundAmount: _num(j['refund_amount']) ?? 0,
      code: _str(j['code']),
      refundStatus: _str(j['refund_status']) ?? 'pending',
      createdAt: DateTime.tryParse('${j['created_at'] ?? ''}'),
    );
  }
}

class SubLast {
  final String? status;
  final String? planCode;
  final String? planName;
  final DateTime? endedAt;
  final SubLastPay? revive;
  final SubLastPay? debt;
  final List<Map<String, dynamic>> openOrders;
  final SubNotRevived? notRevived;
  const SubLast({
    this.status,
    this.planCode,
    this.planName,
    this.endedAt,
    this.revive,
    this.debt,
    this.openOrders = const [],
    this.notRevived,
  });

  /// Je tu něco, kvůli čemu má zákazník správu předplatného otevřít
  /// (i když je prodej v appce vypnutý).
  bool get actionable => revive != null || debt != null || openOrders.isNotEmpty || notRevived != null;

  static SubLast? fromJson(Object? raw) {
    final j = _map(raw);
    if (j.isEmpty) return null;
    final debt = SubLastPay.fromJson(j['debt'], fallbackPurpose: 'installments');
    return SubLast(
      status: _str(j['status']),
      planCode: _str(j['plan_code']),
      planName: _str(j['plan_name']) ?? _str(j['plan_code'])?.toUpperCase(),
      endedAt: DateTime.tryParse('${j['ended_at'] ?? ''}'),
      debt: debt,
      // Obnovit jde jen bez dluhu (server `revive` s dluhem neposílá).
      revive: debt != null ? null : SubLastPay.fromJson(j['revive'], fallbackPurpose: 'renewal'),
      openOrders: [
        for (final e in (j['open_orders'] is List ? j['open_orders'] as List : const []))
          if (e is Map) Map<String, dynamic>.from(e),
      ],
      notRevived: SubNotRevived.fromJson(j['not_revived']),
    );
  }
}
