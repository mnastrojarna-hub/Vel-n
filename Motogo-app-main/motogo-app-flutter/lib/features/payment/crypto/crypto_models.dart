/// Platby kryptoměnou (K6, appka 5.0.5): modely a rozbor odpovědí serveru.
///
/// Appka kryptoměny nedrží ani neposílá — jen ukazuje platební údaje, které
/// vrátí server (edge `crypto-payment` / `process-payment`, RPC
/// `get_crypto_payment_options`, `get_crypto_payment_request`,
/// `get_booking_crypto_refund`). Vše je tolerantní k chybějícím polím:
/// neznámý tvar = „krypto nedostupné“, nikdy pád.
library;

/// Stav požadavku na platbu (`crypto_payment_requests.status`); `none` =
/// server žádný požadavek nemá / neznámá hodnota.
enum CryptoState { pending, detected, paid, expired, cancelled, review, failed, none }

CryptoState cryptoStateOf(Object? s) {
  switch (s) {
    case 'pending':
      return CryptoState.pending;
    case 'detected':
      return CryptoState.detected;
    case 'paid':
      return CryptoState.paid;
    case 'expired':
      return CryptoState.expired;
    case 'cancelled':
      return CryptoState.cancelled;
    case 'review':
      return CryptoState.review;
    case 'failed':
      return CryptoState.failed;
  }
  return CryptoState.none;
}

/// Požadavek je otevřený (čeká se na platbu / potvrzení sítě).
bool cryptoOpen(CryptoState s) => s == CryptoState.pending || s == CryptoState.detected;

/// Popis mince pro zobrazení (jediný zdroj v appce; server je zdroj pravdy
/// pro to, které mince jsou zapnuté). Neznámou minci appka ukáže kódem.
class CryptoAssetInfo {
  final String ticker;
  final String name;
  final String network;
  final int decimals;
  final bool token;
  const CryptoAssetInfo(this.ticker, this.name, this.network, this.decimals, {this.token = false});
}

const kCryptoAssets = <String, CryptoAssetInfo>{
  'btc': CryptoAssetInfo('BTC', 'Bitcoin', 'Bitcoin', 6),
  'ltc': CryptoAssetInfo('LTC', 'Litecoin', 'Litecoin', 5),
  'dgb': CryptoAssetInfo('DGB', 'DigiByte', 'DigiByte', 2),
  'usdt_trc20': CryptoAssetInfo('USDT', 'Tether USDT', 'Tron (TRC-20)', 2, token: true),
  'usdt_erc20': CryptoAssetInfo('USDT', 'Tether USDT', 'Ethereum (ERC-20)', 2, token: true),
  'usdc_erc20': CryptoAssetInfo('USDC', 'USD Coin', 'Ethereum (ERC-20)', 2, token: true),
};

CryptoAssetInfo cryptoInfo(String asset) {
  final a = asset.toLowerCase();
  return kCryptoAssets[a] ?? CryptoAssetInfo(a.toUpperCase(), a.toUpperCase(), '', 8);
}

/// Mince nabízená serverem (`get_crypto_payment_options.assets[]`).
class CryptoAsset {
  final String code;
  final int minConfirmations;
  final int decimals;
  const CryptoAsset({required this.code, this.minConfirmations = 1, required this.decimals});

  CryptoAssetInfo get info => cryptoInfo(code);

  static CryptoAsset? fromJson(Object? j) {
    if (j is! Map) return null;
    final code = j['asset'];
    if (code is! String || code.isEmpty) return null;
    return CryptoAsset(
      code: code,
      minConfirmations: _int(j['min_confirmations']) ?? 1,
      decimals: _int(j['decimals']) ?? cryptoInfo(code).decimals,
    );
  }
}

/// Nabídka krypta pro tento kanál (Android / iPhone). [empty] = vypnuto,
/// chybí SQL, chyba sítě — volba se v appce vůbec neukáže.
class CryptoOptions {
  final bool enabled;
  final List<CryptoAsset> assets;
  final int quoteMinutesBooking;
  final int quoteMinutesOther;
  final double minCzk;
  const CryptoOptions({
    this.enabled = false,
    this.assets = const [],
    this.quoteMinutesBooking = 180,
    this.quoteMinutesOther = 1440,
    this.minCzk = 50,
  });

  static const empty = CryptoOptions();

  bool get available => enabled && assets.isNotEmpty;

  /// Smí se částka [czk] zaplatit kryptem? (0 / prominuté / pod minimem ne.)
  bool allows(num czk) => available && czk > 0 && czk >= minCzk;

  factory CryptoOptions.fromJson(Object? j) {
    if (j is! Map) return empty;
    final raw = j['assets'];
    final assets = <CryptoAsset>[
      if (raw is List)
        for (final a in raw)
          if (CryptoAsset.fromJson(a) case final CryptoAsset x) x,
    ];
    return CryptoOptions(
      enabled: j['enabled'] == true,
      assets: assets,
      quoteMinutesBooking: _int(j['quote_minutes_booking']) ?? 180,
      quoteMinutesOther: _int(j['quote_minutes_other']) ?? 1440,
      minCzk: _num(j['min_czk'])?.toDouble() ?? 50,
    );
  }
}

/// Požadavek na platbu kryptoměnou (odpověď `create` / `request` / RPC).
class CryptoRequest {
  final String id;
  final String kind;
  final String? bookingId;
  final String? orderId;
  final String asset;
  final String address;
  final String amountText;
  final double amountCzk;
  final double? rateCzk;
  final DateTime? expiresAt;
  final CryptoState state;
  final String? reason;
  final String? receivedText;
  /// Viděno v síti, zatím nepotvrzeno (`pending_crypto`, server 20261214d);
  /// null = nic / starší server pole nevrací.
  final String? pendingText;
  final int confirmations;
  final int minConfirmations;
  final String? payUri;
  /// Matice QR ze serveru (řádky „0/1“); prázdná = QR se nekreslí.
  final List<String> qr;

  const CryptoRequest({
    required this.id,
    this.kind = 'booking',
    this.bookingId,
    this.orderId,
    required this.asset,
    required this.address,
    required this.amountText,
    required this.amountCzk,
    this.rateCzk,
    this.expiresAt,
    this.state = CryptoState.pending,
    this.reason,
    this.receivedText,
    this.pendingText,
    this.confirmations = 0,
    this.minConfirmations = 1,
    this.payUri,
    this.qr = const [],
  });

  CryptoAssetInfo get info => cryptoInfo(asset);

  /// Rozbor odpovědi; požadavek může být i vnořený (`request: {...}`).
  /// Bez id, adresy nebo částky = null (nic se nezobrazí jako platební údaj).
  static CryptoRequest? fromJson(Object? json) {
    if (json is! Map) return null;
    final j = json['request'] is Map ? json['request'] as Map : json;
    final id = (j['request_id'] ?? j['id'])?.toString();
    final asset = j['asset']?.toString();
    final address = j['address']?.toString();
    final amount = j['amount_crypto'];
    if (id == null || id.isEmpty || asset == null || address == null || address.isEmpty || amount == null) {
      return null;
    }
    final dec = cryptoInfo(asset).decimals;
    final received = j['received_crypto'];
    return CryptoRequest(
      id: id,
      kind: j['kind']?.toString() ?? 'booking',
      bookingId: j['booking_id']?.toString(),
      orderId: j['order_id']?.toString(),
      asset: asset,
      address: address,
      amountText: cryptoAmountText(amount, dec),
      amountCzk: _num(j['amount_czk'])?.toDouble() ?? 0,
      rateCzk: _num(j['rate_czk'])?.toDouble(),
      expiresAt: _date(j['expires_at']),
      state: j['status'] == null ? CryptoState.pending : cryptoStateOf(j['status']),
      reason: j['reason']?.toString(),
      receivedText: received == null || (_num(received) ?? 0) == 0 ? null : cryptoAmountText(received, 8),
      pendingText: _coin(j['pending_crypto']),
      confirmations: _int(j['confirmations']) ?? 0,
      minConfirmations: _int(j['min_confirmations']) ?? 1,
      payUri: (j['pay_uri'] ?? j['payment_uri'])?.toString(),
      qr: _qr(j['qr']),
    );
  }

  /// Doplní platební údaje (QR, odkaz) z plné odpovědi; stav zůstává.
  CryptoRequest withPayData(CryptoRequest full) => CryptoRequest(
        id: id,
        kind: kind,
        bookingId: bookingId,
        orderId: orderId,
        asset: asset,
        address: address,
        amountText: amountText,
        amountCzk: amountCzk > 0 ? amountCzk : full.amountCzk,
        rateCzk: rateCzk ?? full.rateCzk,
        expiresAt: expiresAt ?? full.expiresAt,
        state: state,
        reason: reason,
        receivedText: receivedText,
        pendingText: pendingText,
        confirmations: confirmations,
        minConfirmations: minConfirmations,
        payUri: full.payUri ?? payUri,
        qr: full.qr.isNotEmpty ? full.qr : qr,
      );

  /// Nový stav ze sledování (RPC bez QR / odkazu) — údaje platby zůstávají.
  CryptoRequest merge(Object? json) {
    if (json is! Map || json['status'] == null) return this;
    final received = json['received_crypto'];
    return CryptoRequest(
      id: id,
      kind: kind,
      bookingId: bookingId,
      orderId: orderId,
      asset: asset,
      address: address,
      amountText: amountText,
      amountCzk: amountCzk,
      rateCzk: rateCzk,
      expiresAt: _date(json['expires_at']) ?? expiresAt,
      state: cryptoStateOf(json['status']),
      reason: json['reason']?.toString(),
      receivedText: received == null
          ? receivedText
          : ((_num(received) ?? 0) == 0 ? null : cryptoAmountText(received, 8)),
      // Převod může ze sítě zase zmizet (0 = nic nevidíme); pole chybí = beze změny.
      pendingText: json.containsKey('pending_crypto') ? _coin(json['pending_crypto']) : pendingText,
      confirmations: _int(json['confirmations']) ?? confirmations,
      minConfirmations: _int(json['min_confirmations']) ?? minConfirmations,
      payUri: payUri,
      qr: qr,
    );
  }
}

/// Vratka v kryptoměně (`get_booking_crypto_refund`) — null = žádná.
class CryptoRefund {
  final String status;
  final String asset;
  final String amountText;
  final bool addressSet;
  final String? token;
  /// Odkaz pro zadání adresy vypršel (server pak `token` neposílá) — nový
  /// pošle obsluha. Starší server pole nevrací = false.
  final bool tokenExpired;
  const CryptoRefund({
    required this.status,
    required this.asset,
    required this.amountText,
    this.addressSet = false,
    this.token,
    this.tokenExpired = false,
  });

  bool get needsAddress => status == 'awaiting_address' && (token ?? '').isNotEmpty;

  /// Adresa chybí a odkaz už neplatí → zákazník má napsat o nový.
  bool get linkExpired => status == 'awaiting_address' && tokenExpired && !needsAddress;

  static CryptoRefund? fromJson(Object? j) {
    if (j is! Map || j['status'] == null || j['asset'] == null) return null;
    final asset = j['asset'].toString();
    return CryptoRefund(
      status: j['status'].toString(),
      asset: asset,
      amountText: j['amount_crypto'] == null ? '' : cryptoAmountText(j['amount_crypto'], cryptoInfo(asset).decimals),
      addressSet: j['address_set'] == true,
      token: j['token']?.toString(),
      tokenExpired: j['token_expired'] == true,
    );
  }
}

/// Částka v minci jako text (tečka, bez zbytečných nul). Řetězec ze serveru
/// se nemění (přesnost numeric), číslo se zaokrouhlí na [decimals] míst.
String cryptoAmountText(Object? v, int decimals) {
  if (v is String && v.trim().isNotEmpty) return v.trim();
  final n = _num(v);
  if (n == null) return '';
  var s = n.toStringAsFixed(decimals.clamp(0, 12));
  if (s.contains('.')) s = s.replaceFirst(RegExp(r'0+$'), '').replaceFirst(RegExp(r'\.$'), '');
  return s;
}

/// Množství mince jako text; null / 0 / nečitelné = null.
String? _coin(Object? v) => v == null || (_num(v) ?? 0) <= 0 ? null : cryptoAmountText(v, 8);

List<String> _qr(Object? v) {
  final rows = v is Map ? (v['matrix'] ?? v['modules'] ?? v['rows']) : v;
  if (rows is! List || rows.isEmpty) return const [];
  final out = <String>[];
  for (final r in rows) {
    if (r is String) {
      out.add(r);
    } else if (r is List) {
      out.add(r.map((c) => c == true || c == 1 || c == '1' ? '1' : '0').join());
    } else {
      return const [];
    }
  }
  final w = out.first.length;
  if (w == 0 || out.any((r) => r.length != w)) return const [];
  return out;
}

int? _int(Object? v) => v is int ? v : (v is num ? v.round() : (v is String ? int.tryParse(v) : null));
num? _num(Object? v) => v is num ? v : (v is String ? num.tryParse(v) : null);
DateTime? _date(Object? v) => v is String ? DateTime.tryParse(v) : null;
