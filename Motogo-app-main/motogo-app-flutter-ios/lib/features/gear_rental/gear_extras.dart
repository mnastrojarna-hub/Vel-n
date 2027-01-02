import 'dart:math' as math;

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/i18n/i18n_provider.dart';
import '../../core/supabase_client.dart';
import 'gear_tier.dart';

/// Doplňková výbava (nepromoky, páteřák, tankvaky, síť, zámek) — k výpůjčce
/// výbavy s cenou, k motorce zdarma. Nabízí se JEN to, co má pobočka
/// v termínu opravdu volné (RPC `get_gear_extras`); prázdná odpověď nebo
/// chybějící RPC = nic se neukáže (web `gear-rental-extras.js`).

/// Jedna velikost doplňku a kolik kusů je volných (bez velikostí = '').
class GearExtraSlot {
  final String size;
  final int free;
  const GearExtraSlot(this.size, this.free);
}

/// Nabízený doplněk s cenou za kus.
class GearExtra {
  final String key;
  final String label;
  final String desc;
  final int maxQty;
  final double first;
  final double? next;
  final double? long;
  final List<GearExtraSlot> sizes;
  const GearExtra({
    required this.key,
    required this.label,
    this.desc = '',
    this.maxQty = 1,
    this.first = 0,
    this.next,
    this.long,
    this.sizes = const [],
  });

  /// Řádky počítadla: velikosti, nebo jediný bez velikosti.
  List<GearExtraSlot> get slots => sizes.isNotEmpty
      ? [for (final s in sizes) GearExtraSlot(s.size, math.min(s.free, maxQty))]
      : [GearExtraSlot('', maxQty)];

  /// Cena jednoho kusu za [days] dní.
  double total(int days) => gearTierTotal(first, next, long, days);

  static GearExtra? fromJson(Object? raw, String lang) {
    if (raw is! Map) return null;
    final key = '${raw['key'] ?? ''}'.trim();
    if (key.isEmpty) return null;
    final sizes = <GearExtraSlot>[
      if (raw['sizes'] is List)
        for (final s in raw['sizes'] as List)
          if (s is Map && '${s['size'] ?? ''}'.isNotEmpty && '${s['size']}' != 'UNI')
            GearExtraSlot('${s['size']}', (gearNumOrNull(s['free']) ?? 0).toInt()),
    ];
    final max = (gearNumOrNull(raw['max_qty']) ?? 0).toInt();
    if (max <= 0) return null;
    return GearExtra(
      key: key,
      label: gearExtraText(raw, lang, 'label', fallback: key),
      // Popis jen v jazyce zákazníka (základ je česky — jako web).
      desc: gearExtraText(raw, lang, 'description', baseOnlyCs: true),
      maxQty: max,
      first: gearNumOrNull(raw['price_first']) ?? 0,
      next: gearNumOrNull(raw['price_next']),
      long: gearNumOrNull(raw['price_long']),
      sizes: sizes,
    );
  }
}

/// Text z `translations[lang]`, jinak základní (český) sloupec.
String gearExtraText(Map raw, String lang, String field, {String fallback = '', bool baseOnlyCs = false}) {
  final all = raw['translations'];
  final tr = all is Map && all[lang] is Map ? all[lang] as Map : const {};
  final a = '${tr[field] ?? ''}'.trim();
  if (a.isNotEmpty) return a;
  final b = baseOnlyCs && lang != 'cs' ? '' : '${raw[field] ?? ''}'.trim();
  return b.isNotEmpty ? b : fallback;
}

/// Odpověď `get_gear_extras` → nabídka (chyba / cizí tvar = prázdná).
List<GearExtra> parseGearExtras(Object? res, String lang) {
  if (res is! Map || res['success'] != true || res['items'] is! List) return const [];
  return [
    for (final i in res['items'] as List)
      if (GearExtra.fromJson(i, lang) case final e?) e,
  ];
}

// ---- výběr: {'klíč|velikost': počet} ----

String gearExtraId(String key, String size) => '$key|$size';

int gearExtraCount(GearExtra e, Map<String, int> sel) =>
    e.slots.fold(0, (n, s) => n + (sel[gearExtraId(e.key, s.size)] ?? 0));

/// Jde přidat další kus (volná velikost i nejvyšší počet doplňku).
bool gearExtraCanAdd(GearExtra e, GearExtraSlot s, Map<String, int> sel) =>
    (sel[gearExtraId(e.key, s.size)] ?? 0) < s.free && gearExtraCount(e, sel) < e.maxQty;

/// Nový výběr po klepnutí na − / + (mimo meze beze změny).
Map<String, int> gearExtraStep(GearExtra e, GearExtraSlot s, Map<String, int> sel, int by) {
  final id = gearExtraId(e.key, s.size);
  final q = sel[id] ?? 0;
  if (by > 0 ? !gearExtraCanAdd(e, s, sel) : q <= 0) return sel;
  final out = Map<String, int>.of(sel);
  if (q + by <= 0) {
    out.remove(id);
  } else {
    out[id] = q + by;
  }
  return out;
}

/// Výběr oříznutý na nabídku (co už není volné, zmizí).
Map<String, int> gearExtraPrune(List<GearExtra> offer, Map<String, int> sel) {
  final out = <String, int>{};
  for (final e in offer) {
    var left = e.maxQty;
    for (final s in e.slots) {
      final id = gearExtraId(e.key, s.size);
      final q = math.min(math.min(sel[id] ?? 0, s.free), left);
      if (q > 0) {
        out[id] = q;
        left -= q;
      }
    }
  }
  return out;
}

/// Tvar pro RPC: `[{key,size,qty}]` (bez velikosti = null).
List<Map<String, dynamic>> gearExtrasArg(Map<String, int> sel) => [
      for (final e in sel.entries)
        if (e.value > 0)
          {
            'key': e.key.split('|').first,
            'size': e.key.endsWith('|') ? null : e.key.substring(e.key.indexOf('|') + 1),
            'qty': e.value,
          },
    ];

/// Uložený doplněk rezervace (`bookings.gear_extras[]`).
class GearExtraPick {
  final String key;
  final String size; // '' = bez velikosti
  final int qty;
  const GearExtraPick(this.key, this.size, this.qty);

  /// „L“ / „2× L“ / „2×“ / '' (jeden kus bez velikosti).
  String get note => gearExtraNote(size, qty);

  static List<GearExtraPick> parse(Object? raw) => raw is! List
      ? const []
      : [
          for (final e in raw.whereType<Map>())
            if ('${e['key'] ?? ''}'.isNotEmpty && (gearNumOrNull(e['qty'] ?? 1) ?? 0) > 0)
              GearExtraPick('${e['key']}', '${e['size'] ?? ''}' == 'UNI' ? '' : '${e['size'] ?? ''}',
                  (gearNumOrNull(e['qty'] ?? 1) ?? 1).toInt()),
        ];
}

/// Uložené doplňky → výběr počítadla.
Map<String, int> gearExtraSel(List<GearExtraPick> picks) =>
    {for (final p in picks) gearExtraId(p.key, p.size): p.qty};

String gearExtraNote(String size, int qty) =>
    [if (qty > 1) '$qty×', if (size.isNotEmpty && size != 'UNI') size].join(' ');

/// Název doplňku: překlad z ceníku doplňků, jinak text appky, jinak [fallback].
String gearExtraLabel(String key, AppTranslations tr, [Map<String, String>? labels, String? fallback]) {
  final p = labels?[key];
  if (p != null && p.trim().isNotEmpty) return p;
  final v = tr.tr(key);
  return v != key ? v : (fallback ?? key);
}

/// Názvy všech doplňků v jazyce appky (`gear_extras`, veřejné čtení);
/// chybějící tabulka = prázdná mapa.
final gearExtraLabelsProvider = FutureProvider<Map<String, String>>((ref) async {
  final lang = ref.watch(localeProvider).languageCode;
  try {
    final rows = await MotoGoSupabase.client.from('gear_extras').select('key,label,translations');
    return {
      for (final r in rows)
        // Bez překladu platí text appky (`gearExtraLabel`), ne český základ.
        if (gearExtraText(r, lang, 'label', baseOnlyCs: true) case final l when l.isNotEmpty) '${r['key']}': l,
    };
  } catch (_) {
    return const {};
  }
});

/// Nabídka doplňků k motorce (zdarma): motorka, termín od–do (`YYYY-MM-DD`),
/// případně upravovaná rezervace.
typedef MotoExtrasQuery = ({String motoId, String start, String end, String? exclude});

/// Volání serveru (v testech podvržené).
typedef GearExtrasRpc = Future<Object?> Function(String fn, Map<String, dynamic> params);

final motoGearExtrasProvider = FutureProvider.autoDispose.family<List<GearExtra>, MotoExtrasQuery>((ref, q) async {
  final lang = ref.watch(localeProvider).languageCode;
  try {
    final r = await MotoGoSupabase.client.rpc('get_gear_extras',
        params: {
          'p_moto_id': q.motoId,
          'p_start': q.start,
          'p_end': q.end,
          if (q.exclude != null) 'p_exclude_booking': q.exclude,
        }).timeout(const Duration(seconds: 12));
    return parseGearExtras(r, lang);
  } catch (_) {
    return const [];
  }
});

/// Zápis doplňků nové rezervace motorky. Nikdy nehází a nic neblokuje.
/// Vrací true, když některý doplněk už není volný (zbytek se uloží).
Future<bool> saveMotoGearExtras(
  String bookingId,
  Map<String, int> sel, {
  GearExtrasRpc? rpc,
}) async {
  final list = gearExtrasArg(sel);
  if (list.isEmpty) return false;
  final call = rpc ??
      (String fn, Map<String, dynamic> p) =>
          MotoGoSupabase.client.rpc(fn, params: p).timeout(const Duration(seconds: 8));
  try {
    final r = await call('set_booking_gear_extras', {'p_booking_id': bookingId, 'p_extras': list});
    if (r is! Map || r['success'] == true || r['error'] != 'out_of_stock') return false;
    final left = gearExtrasWithin(list, r['items']);
    if (left.isNotEmpty) await call('set_booking_gear_extras', {'p_booking_id': bookingId, 'p_extras': left});
    return true;
  } catch (_) {
    return false;
  }
}

/// Změna doplňků existující rezervace motorky (prázdný výběr = zrušit vše).
/// Vrací, co je teď opravdu uložené — méně než [sel], když něco mezitím není
/// volné; null = nezapsalo se.
Future<Map<String, int>?> updateMotoGearExtras(String bookingId, Map<String, int> sel, {GearExtrasRpc? rpc}) async {
  final call = rpc ??
      (String fn, Map<String, dynamic> p) =>
          MotoGoSupabase.client.rpc(fn, params: p).timeout(const Duration(seconds: 12));
  Future<Object?> put(List<Map<String, dynamic>> l) =>
      call('set_booking_gear_extras', {'p_booking_id': bookingId, 'p_extras': l});
  try {
    final list = gearExtrasArg(sel);
    final r = await put(list);
    if (r is! Map) return null;
    if (r['success'] == true) return sel;
    if (r['error'] != 'out_of_stock') return null;
    final left = gearExtrasWithin(list, r['items']);
    final r2 = await put(left);
    if (r2 is! Map || r2['success'] != true) return null;
    return {for (final e in left) gearExtraId('${e['key']}', '${e['size'] ?? ''}'): e['qty'] as int};
  } catch (_) {
    return null;
  }
}

/// [list] zmenšený podle `out_of_stock.items:[{key,size,free}]`.
List<Map<String, dynamic>> gearExtrasWithin(List<Map<String, dynamic>> list, Object? short) {
  final free = <String, int>{};
  if (short is List) {
    for (final s in short.whereType<Map>()) {
      final z = '${s['size'] ?? ''}';
      free[gearExtraId('${s['key']}', z == 'UNI' ? '' : z)] = (gearNumOrNull(s['free']) ?? 0).toInt();
    }
  }
  if (free.isEmpty) return const [];
  return [
    for (final e in list)
      if (math.min(e['qty'] as int, free[gearExtraId('${e['key']}', '${e['size'] ?? ''}')] ?? 99) case final q when q > 0)
        {...e, 'qty': q},
  ];
}
