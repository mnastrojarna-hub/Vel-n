import 'dart:math' as math;

import 'gear_contract.dart';
import 'gear_extras.dart';
import 'gear_order_api.dart';
import 'gear_order_state.dart';
import 'gear_quote.dart';

/// Řádek souhrnu: kus / komplet / doplněk s cenou za celou výpůjčku.
class GearSumLine {
  final String key;
  final String label;

  /// Kusy kompletu s velikostí `{helmet: M}`; u kusu / doplňku [note].
  final List<(String, String)> pieces;
  final String note;
  final double total;

  /// Jen dřívější ceník (stejná cena za každý den) → „3 × 150 Kč“.
  final double? perDay;
  const GearSumLine(this.key, this.label, this.total, {this.pieces = const [], this.note = '', this.perDay});

  /// Velikosti řádku: u kompletu „helma M, bunda L“, u kusu „M“.
  String sizes(String Function(String) lc) =>
      pieces.isEmpty ? note : pieces.map((e) => '${lc(e.$1)} ${e.$2}'.trim()).join(', ');
}

/// Souhrn ceny (web `renderSum`): serverová cena, do její odpovědi klientské
/// nacenění; poukaz a upozornění.
class GearSummary {
  final bool empty;
  final GearQuote quote;
  final List<GearSumLine> lines;
  final int days;
  final double full;
  final double voucher;
  final double pay;
  final String voucherCode;
  final GearMsg? warn;

  /// Názvy kusů, které komplet pokrývá a zákazník je nemá vybrané (zdarma).
  final List<String> free;

  const GearSummary({
    required this.empty,
    required this.quote,
    this.lines = const [],
    required this.days,
    required this.full,
    required this.voucher,
    required this.pay,
    this.voucherCode = '',
    this.warn,
    this.free = const [],
  });

  factory GearSummary.of(GearOrderState s) {
    final n = s.nDays;
    final q = gearQuote(s.prices, s.sel, days: n);
    if ((q.lines.isEmpty && s.xsel.isEmpty) || n == 0 || s.branch == null) {
      return GearSummary(empty: true, quote: q, days: n, full: 0, voucher: 0, pay: 0);
    }
    final r = s.quoteWait ? null : s.quoteRes;
    final ok = r != null && r['error'] == null;
    final own = _local(s, q, n);
    final server = ok ? _server(s, r) : const <GearSumLine>[];
    final lines = server.isNotEmpty ? server : own;
    var full = own.fold(0.0, (v, l) => v + l.total);
    if (ok && gearNum(r['subtotal']) > 0) {
      full = gearNum(r['subtotal']);
    } else if (server.isNotEmpty) {
      full = server.fold(0.0, (v, l) => v + l.total);
    } else if (ok && gearNum(r['per_day']) > 0) {
      full = gearNum(r['per_day']) * n;
    }
    final va = ok ? gearVoucherAmount(r) : 0.0;
    final pay = va > 0 ? (r!['amount'] != null ? gearNum(r['amount']) : math.max(0.0, full - va)) : full;
    final err = r?['error'];
    final warn =
        r != null && err != null && !gearBadCode(err) ? gearErrMsg(r, s.by, s.data!.cfg.maxDays) : null;
    final v = r?['voucher'];
    return GearSummary(
      empty: false,
      quote: q,
      lines: lines,
      days: n,
      full: full,
      voucher: va,
      pay: pay,
      voucherCode: v is Map && '${v['code'] ?? ''}'.isNotEmpty ? '${v['code']}' : s.vcode,
      warn: warn,
      free: [
        for (final l in q.lines)
          for (final k in l.missing)
            if (s.data!.by[k] case final GearPrice p) p.label,
      ],
    );
  }

  static List<(String, String)> _pieces(GearOrderState s, Iterable<String> keys) => [
        for (final k in keys)
          if ((s.sel[k] ?? '').isNotEmpty) (s.data?.by[k]?.label ?? '', s.sel[k]!),
      ];

  /// Klientské nacenění (než odpoví server / než jsou vybrané velikosti).
  static List<GearSumLine> _local(GearOrderState s, GearQuote q, int n) => [
        for (final l in q.lines)
          GearSumLine(l.key, l.price.label, l.total,
              pieces: l.price.isSet ? _pieces(s, l.keys) : const [],
              note: l.price.isSet ? '' : s.sel[l.key] ?? '',
              perDay: q.tiered ? null : l.price.perDay),
        for (final e in s.extras)
          for (final z in e.slots)
            if ((s.xsel[gearExtraId(e.key, z.size)] ?? 0) case final int c when c > 0)
              GearSumLine(e.key, e.label, c * e.total(n), note: gearExtraNote(z.size, c)),
      ];

  /// Řádky z odpovědi serveru; bez součtů (`total` + `price_first`,
  /// dřívější server) prázdné → platí klientské nacenění.
  static List<GearSumLine> _server(GearOrderState s, Map<String, dynamic> r) {
    final ls = r['lines'];
    if (ls is! List || ls.isEmpty || ls.any((l) => l is! Map || l['total'] is! num || l['price_first'] == null)) {
      return const [];
    }
    final by = s.by;
    return [
      for (final l in ls.cast<Map>())
        GearSumLine('${l['key']}', by['${l['key']}']?.label ?? '${l['label'] ?? l['key']}', gearNum(l['total']),
            pieces: l['kind'] == 'set' && l['includes'] is List
                ? _pieces(s, (l['includes'] as List).map((e) => '$e'))
                : const [],
            note: l['kind'] == 'set'
                ? ''
                : l['kind'] == 'extra'
                    ? gearExtraNote('${l['size'] ?? ''}', (gearNum(l['qty']) < 1 ? 1 : gearNum(l['qty'])).toInt())
                    : s.sel['${l['key']}'] ?? ''),
    ];
  }
}
