// Podmínky storna / zkrácení rezervace ze serveru (P13 A1 + B2):
// `get_booking_cancel_terms(p_booking_id)` → `{success, refund_pct,
// free_cancel, reason:'subscriber'|'bands', refund_amount}`. Předplatitel
// s placeným tarifem ruší / zkracuje NEAKTIVNÍ rezervaci se 100% vratkou.
// Chybí-li RPC (SQL ještě není nasazené) → null a appka počítá jako dnes.
// Čistá třída bez Flutteru (testy); provider je v `subscription_provider`.

num? _num(Object? v) => v is num ? v : (v is String ? num.tryParse(v) : null);

class CancelTerms {
  /// Procento vratky při stornu TEĎ (0–100).
  final int refundPct;
  /// Storno zdarma díky předplatnému (pásma se nepoužijí).
  final bool freeCancel;
  /// `subscriber` | `bands`.
  final String reason;
  /// Částka vratky při stornu teď (Kč); null = server ji neposlal.
  final double? refundAmount;
  const CancelTerms({required this.refundPct, this.freeCancel = false, this.reason = 'bands', this.refundAmount});

  /// null = odpověď není použitelná (chyba, chybí procento) → dnešní výpočet.
  static CancelTerms? fromJson(Object? raw) {
    if (raw is! Map || raw['success'] != true) return null;
    final pct = _num(raw['refund_pct']);
    if (pct == null || pct < 0 || pct > 100) return null;
    return CancelTerms(
      refundPct: pct.round(),
      freeCancel: raw['free_cancel'] == true,
      reason: '${raw['reason'] ?? 'bands'}',
      refundAmount: _num(raw['refund_amount'])?.toDouble(),
    );
  }

  /// Procento pro náhled STORNA: server, jinak dnešní výpočet [local].
  static int cancelPct(CancelTerms? t, int local) => t?.refundPct ?? local;

  /// Částka vratky pro náhled storna: server, jinak [localAmount]; bez
  /// částky ze serveru se dopočítá z jeho procenta a ceny [total].
  static double cancelAmount(CancelTerms? t, double localAmount, double total) =>
      t == null ? localAmount : (t.refundAmount ?? total * t.refundPct / 100);

  /// Procento pro ZKRÁCENÍ / posun (appka ho počítá z nového začátku jako
  /// server): storno zdarma = 100 %, jinak dnešní pásma [local].
  static int shortenPct(CancelTerms? t, int local) => t != null && t.freeCancel ? 100 : local;
}
