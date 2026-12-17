/// Platba převodem / QR v appce (5.0.6, KONTRAKT §3–§5): modely odpovědí
/// serveru. Platební údaje, částky, VS a lhůty jsou VŽDY ze serveru; appka
/// nic nepočítá. Neznámý tvar = „převod nedostupný“, nikdy pád.
library;

/// Okamžik [at] ze serveru převedený na hodiny telefonu podle
/// `server_time` (telefon může jít o minuty jinak). Bez `server_time` beze
/// změny.
DateTime? serverInstant(Object? at, Object? serverTime, [DateTime? now]) {
  final a = DateTime.tryParse('${at ?? ''}');
  if (a == null) return null;
  final s = DateTime.tryParse('${serverTime ?? ''}');
  if (s == null) return a.toLocal();
  return (now ?? DateTime.now()).add(a.difference(s));
}

/// Stav požadavku / rezervace placené převodem.
enum BankState { pending, paid, expired, cancelled, unknown }

BankState bankStateOf(Object? status, {Object? paymentStatus, Object? expired}) {
  final ps = '${paymentStatus ?? ''}';
  if (ps == 'paid') return BankState.paid;
  switch ('${status ?? ''}') {
    case 'paid':
    case 'confirmed':
    case 'active':
    case 'completed':
      return ps.isEmpty || ps == 'paid' ? BankState.paid : BankState.pending;
    case 'expired':
      return BankState.expired;
    case 'cancelled':
      return BankState.cancelled;
    case 'pending':
    case 'reserved':
      return expired == true ? BankState.expired : BankState.pending;
  }
  return BankState.unknown;
}

/// Platební údaje pro převod (odpověď §3) + stav.
class BankRequest {
  final String? requestId;
  final String? bookingId;
  final String? orderId;
  final BankState state;
  final String vs;
  final num amount;
  final String currency;
  final String account;
  final String iban;
  final String bank;
  final String recipient;
  final String message;
  /// Matice QR (řádky „0/1“) — kreslí `CryptoQr`. Prázdná = QR neukazovat.
  final List<String> qr;
  /// Konec lhůty v hodinách telefonu (opraveno o `server_time`).
  final DateTime? expiresAt;
  final int? holdMinutes;
  final String deadlineText;

  const BankRequest({
    this.requestId,
    this.bookingId,
    this.orderId,
    this.state = BankState.pending,
    this.vs = '',
    this.amount = 0,
    this.currency = 'CZK',
    this.account = '',
    this.iban = '',
    this.bank = '',
    this.recipient = '',
    this.message = '',
    this.qr = const [],
    this.expiresAt,
    this.holdMinutes,
    this.deadlineText = '',
  });

  bool get hasPayData => vs.isNotEmpty && (account.isNotEmpty || iban.isNotEmpty) && amount > 0;
  bool get open => state == BankState.pending;

  static String? _s(Object? v) {
    final s = v?.toString().trim() ?? '';
    return s.isEmpty || s == 'null' ? null : s;
  }

  /// Rozbor odpovědi (i vnořené `bank` / `payment`). null = žádné údaje.
  static BankRequest? fromJson(Object? j, [DateTime? now]) {
    if (j is! Map) return null;
    if (j['success'] == false) return null;
    final inner = j['bank_request'] ?? j['payment'];
    if (_s(j['vs']) == null && inner is Map) return fromJson({...j, ...inner}, now);
    final vs = _s(j['vs'] ?? j['variable_symbol']);
    if (vs == null) return null;
    final qr = j['qr'];
    final amount = j['amount'];
    final hold = j['hold_minutes'];
    return BankRequest(
      requestId: _s(j['request_id']),
      bookingId: _s(j['booking_id']),
      orderId: _s(j['order_id']),
      state: j['status'] == null ? BankState.pending : bankStateOf(j['status']),
      vs: vs,
      amount: amount is num ? amount : num.tryParse('${amount ?? ''}') ?? 0,
      currency: (_s(j['currency']) ?? 'CZK').toUpperCase(),
      account: _s(j['account']) ?? '',
      iban: _s(j['iban']) ?? '',
      bank: _s(j['bank']) ?? '',
      recipient: _s(j['recipient']) ?? '',
      message: _s(j['message']) ?? '',
      qr: qr is List ? qr.map((e) => '$e').where((r) => r.isNotEmpty).toList() : const [],
      expiresAt: serverInstant(j['expires_at'], j['server_time'], now),
      holdMinutes: hold is num ? hold.toInt() : null,
      deadlineText: _s(j['deadline_text']) ?? '',
    );
  }

  /// Tytéž údaje s doplněnou rezervací (odpověď ji nemusí nést).
  BankRequest forBooking(String id) => bookingId == id ? this : _copy(state, expiresAt, bookingId: id);

  /// Nový stav ze sledování (bez platebních údajů zůstávají staré).
  BankRequest withStatus(BankState s, {DateTime? expiresAt}) => _copy(s, expiresAt ?? this.expiresAt);

  BankRequest _copy(BankState s, DateTime? exp, {String? bookingId}) => BankRequest(
        requestId: requestId,
        bookingId: bookingId ?? this.bookingId,
        orderId: orderId,
        state: s,
        vs: vs,
        amount: amount,
        currency: currency,
        account: account,
        iban: iban,
        bank: bank,
        recipient: recipient,
        message: message,
        qr: qr,
        expiresAt: exp,
        holdMinutes: holdMinutes,
        deadlineText: deadlineText,
      );
}

/// Okno na zaplacení rezervace (`booking_pay_window`, KONTRAKT §5).
class PayWindow {
  final String status;
  final String paymentStatus;
  final String? payChannel;
  /// Server okno pro appku vyžádal (zapnutý kanál) → appka rezervaci sama
  /// neruší, rozhoduje server.
  final bool claimed;
  final bool expired;
  final DateTime? expiresAt;
  final int? holdMinutes;

  const PayWindow({
    required this.status,
    required this.paymentStatus,
    this.payChannel,
    this.claimed = false,
    this.expired = false,
    this.expiresAt,
    this.holdMinutes,
  });

  bool get paid => paymentStatus == 'paid';
  bool get cancelled => status == 'cancelled';
  bool get open => !paid && !cancelled && !expired;

  BankState get bankState => bankStateOf(status, paymentStatus: paymentStatus, expired: expired);

  static PayWindow? fromJson(Object? j, [DateTime? now]) {
    if (j is! Map || j['success'] == false || j['error'] != null) return null;
    final hold = j['hold_minutes'];
    return PayWindow(
      status: '${j['status'] ?? ''}',
      paymentStatus: '${j['payment_status'] ?? ''}',
      payChannel: j['pay_channel']?.toString(),
      claimed: j['claimed'] == true,
      expired: j['expired'] == true,
      expiresAt: serverInstant(j['expires_at'], j['server_time'], now),
      holdMinutes: hold is num ? hold.toInt() : null,
    );
  }
}

/// „H:MM:SS“ / „M:SS“ do [until] (null = prázdné, uplynulé = „0:00“).
String bankTimeLeft(DateTime? until, [DateTime? now]) {
  if (until == null) return '';
  final d = until.difference(now ?? DateTime.now());
  if (d.isNegative) return '0:00';
  String two(int n) => n.toString().padLeft(2, '0');
  if (d.inHours >= 1) return '${d.inHours}:${two(d.inMinutes % 60)}:${two(d.inSeconds % 60)}';
  return '${d.inMinutes}:${two(d.inSeconds % 60)}';
}
