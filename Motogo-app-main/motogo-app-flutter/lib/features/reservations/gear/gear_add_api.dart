import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/supabase_client.dart';

/// „Přidat kus“ k výpůjčce JEN výbavy: další DRUH výbavy nebo doplněk, který
/// ve výpůjčce ještě není (jeden kus od druhu). Nabídku i cenu určuje VÝHRADNĚ server:
/// `get_gear_add_options` (co jde přidat, velikosti, ceny) a
/// `customer_add_gear_item` (náhled `p_dry_run` / zápis). Chybí-li funkce
/// (SQL ještě není nasazené — PGRST202 / 404), nabídka se neukáže a obrazovka
/// úprav zůstává jako dosud. Zaplacená výpůjčka s doplatkem se nezapisuje
/// tady, ale až po platbě kartou (`gear_add_pay.dart`).

double _num(Object? v) => v is num ? v.toDouble() : (double.tryParse('${v ?? ''}') ?? 0);
int _int(Object? v) => _num(v).round();
String? _str(Object? v) => (v == null || '$v'.trim().isEmpty) ? null : '$v'.trim();

/// Jedna velikost druhu; [reason] u nedostupné: `out_of_stock` / `self_service`.
class GearAddSize {
  final String size;
  final bool available;
  final String? reason;
  const GearAddSize(this.size, {this.available = true, this.reason});
}

/// Druh, který jde přidat (ceny jsou za DRUH, na velikosti nezávisí).
class GearAddItem {
  final String key;
  /// Český název z ceníku (překlad dělá UI z ceníku appky).
  final String label;
  final double addedPerDay;
  final double surcharge;
  final List<GearAddSize> sizes;
  /// Stupňovaný ceník: [addedPerDay] je jen průměr — ukazuje se [surcharge].
  final bool tiered;
  /// Doplněk (nepromoky, tankvak…) s překlady `{en: {label: …}}`.
  final bool isExtra;
  final Map<String, dynamic>? translations;
  const GearAddItem({
    required this.key,
    required this.label,
    this.addedPerDay = 0,
    this.surcharge = 0,
    this.sizes = const [GearAddSize('UNI')],
    this.tiered = false,
    this.isExtra = false,
    this.translations,
  });

  bool get anyAvailable => sizes.any((s) => s.available);

  /// Druh bez velikostní řady — jediná položka `UNI`, není co vybírat.
  bool get singleSize => sizes.length == 1 && sizes.first.available;

  static GearAddItem? fromJson(Object? raw) {
    if (raw is! Map) return null;
    final key = _str(raw['key']);
    if (key == null) return null;
    final sizes = <GearAddSize>[
      if (raw['sizes'] is List)
        for (final s in raw['sizes'] as List)
          if (s is Map && _str(s['size']) != null)
            GearAddSize(_str(s['size'])!, available: s['available'] != false, reason: _str(s['reason'])),
    ];
    return GearAddItem(
      key: key,
      label: _str(raw['label']) ?? key,
      addedPerDay: _num(raw['added_per_day']),
      surcharge: _num(raw['surcharge']),
      sizes: sizes.isEmpty ? const [GearAddSize('UNI')] : sizes,
      tiered: raw['price_first'] != null,
      isExtra: raw['is_extra'] == true,
      translations: raw['translations'] is Map ? Map<String, dynamic>.from(raw['translations'] as Map) : null,
    );
  }
}

/// Odpověď `get_gear_add_options`, jen když přidání opravdu jde.
class GearAddOptions {
  /// `paid` = kus se zapíše až po zaplacení doplatku, `unpaid` = hned.
  final String mode;
  final List<GearAddItem> items;
  const GearAddOptions({required this.mode, required this.items});

  /// null = „Přidat kus“ se nenabízí (nejde upravit, vypnuto, cizí rezervace,
  /// všech pět druhů už ve výpůjčce je, nečitelná odpověď).
  static GearAddOptions? parse(Object? raw) {
    if (raw is! Map || raw['success'] != true || raw['editable'] != true || raw['items'] is! List) return null;
    final items = [
      for (final i in raw['items'] as List)
        if (GearAddItem.fromJson(i) case final it?) it,
    ];
    if (items.isEmpty) return null;
    return GearAddOptions(mode: raw['mode'] == 'unpaid' ? 'unpaid' : 'paid', items: items);
  }

  GearAddItem? item(String? key) {
    for (final i in items) {
      if (i.key == key) return i;
    }
    return null;
  }
}

/// Cena před potvrzením (náhled `p_dry_run: true`) — čísla jen ze serveru.
class GearAddQuote {
  final String key;
  final String size;
  final String mode;
  final bool paymentRequired;
  final double amountDue;
  final double surcharge;
  final int days;
  final int chargedDays;
  final double addedPerDay;
  final double oldPerDay;
  final double newPerDay;
  final bool formsSet;
  final String? setKey;
  final String? setLabel;
  final double oldTotal;
  final double newTotal;

  const GearAddQuote({
    required this.key,
    required this.size,
    this.mode = 'paid',
    this.paymentRequired = false,
    this.amountDue = 0,
    this.surcharge = 0,
    this.days = 0,
    this.chargedDays = 0,
    this.addedPerDay = 0,
    this.oldPerDay = 0,
    this.newPerDay = 0,
    this.formsSet = false,
    this.setKey,
    this.setLabel,
    this.oldTotal = 0,
    this.newTotal = 0,
  });

  bool get paid => mode != 'unpaid';

  /// null = odpověď nenese cenu (bez ní se nic nepotvrzuje).
  static GearAddQuote? parse(Map<String, dynamic> d) {
    final key = _str(d['key']);
    final size = _str(d['size']);
    if (key == null || size == null || d['surcharge'] is! num || d['new_total'] is! num) return null;
    final sur = _num(d['surcharge']);
    final pay = d['payment_required'] == true;
    final due = _num(d['amount_due']);
    if (pay && due <= 0) return null;
    return GearAddQuote(
      key: key,
      size: size,
      mode: d['mode'] == 'unpaid' ? 'unpaid' : 'paid',
      paymentRequired: pay,
      amountDue: pay ? due : 0,
      surcharge: sur,
      days: _int(d['days']),
      chargedDays: _int(d['charged_days'] ?? d['days']),
      addedPerDay: _num(d['added_per_day']),
      oldPerDay: _num(d['old_per_day']),
      newPerDay: _num(d['new_per_day']),
      formsSet: d['forms_set'] == true,
      setKey: _str(d['set_key']),
      setLabel: _str(d['set_label']),
      oldTotal: d['old_total'] is num ? _num(d['old_total']) : _num(d['new_total']) - sur,
      newTotal: _num(d['new_total']),
    );
  }
}

/// Odpověď `customer_add_gear_item`: [data] při `success:true`, jinak kód
/// odmítnutí ([error], u `bad_size` i [reason]). `payment_required` nese
/// v [data] stejná pole jako náhled (výpůjčka je mezitím zaplacená).
class GearAddReply {
  final Map<String, dynamic>? data;
  final String? error;
  final String? reason;
  const GearAddReply.ok(Map<String, dynamic> this.data)
      : error = null,
        reason = null;
  const GearAddReply.fail(String this.error, {this.reason, this.data});
  bool get ok => error == null;
}

/// Volání serveru — v testech nahraditelné přes [gearAddApiProvider].
class GearAddApi {
  const GearAddApi();

  Future<Object?> rpc(String fn, Map<String, dynamic> params) =>
      MotoGoSupabase.client.rpc(fn, params: params).timeout(const Duration(seconds: 20));

  /// Co jde přidat; null = nenabízet. Chybějící funkce (PGRST202 / 404),
  /// výpadek sítě i jiná chyba = nenabízet — obrazovka zůstává jako dosud.
  Future<GearAddOptions?> options(String bookingId) async {
    try {
      return GearAddOptions.parse(await rpc('get_gear_add_options', {'p_booking_id': bookingId}));
    } catch (_) {
      return null;
    }
  }

  /// Náhled ([dryRun]) nebo zápis kusu. Nikdy nehází.
  Future<GearAddReply> add(String bookingId, String key, String size, {required bool dryRun}) async {
    try {
      final r = await rpc('customer_add_gear_item',
          {'p_booking_id': bookingId, 'p_key': key, 'p_size': size, 'p_dry_run': dryRun});
      if (r is! Map) return const GearAddReply.fail('failed');
      final m = Map<String, dynamic>.from(r);
      if (m['success'] == true) return GearAddReply.ok(m);
      return GearAddReply.fail(_str(m['error']) ?? 'failed', reason: _str(m['reason']), data: m);
    } catch (_) {
      return const GearAddReply.fail('failed');
    }
  }
}

final gearAddApiProvider = Provider<GearAddApi>((_) => const GearAddApi());
