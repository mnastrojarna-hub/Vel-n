// 2027-01-02 stupňovaný ceník výpůjčky výbavy a doplňky (zrcadlo serveru
// `_gear_rental_quote`, web js/gear-tier.js): cena za N dní, strop kompletu
// i s chybějícím kusem, doplňky (počty, ořezání, zápis k motorce).
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/features/booking/booking_models.dart';
import 'package:motogo_app/features/gear_rental/gear_contract.dart';
import 'package:motogo_app/features/gear_rental/gear_extras.dart';
import 'package:motogo_app/features/gear_rental/gear_order_ui.dart';
import 'package:motogo_app/features/gear_rental/gear_quote.dart';
import 'package:motogo_app/features/gear_rental/gear_tier.dart';
import 'package:motogo_app/features/reservations/gear/gear_add_api.dart';
import 'package:motogo_app/features/reservations/gear/gear_add_texts.dart';
import 'package:motogo_app/features/reservations/gear/gear_edit_api.dart';
import 'package:motogo_app/features/reservations/gear/gear_models.dart';
import 'package:motogo_app/features/reservations/reservation_models.dart';

GearPrice _p(String k, double f, double n, double l, {List<String> inc = const []}) => GearPrice.fromJson({
      'key': k,
      'kind': inc.isEmpty ? 'item' : 'set',
      'label': k,
      'includes': inc.isEmpty ? [k] : inc,
      'sizes': const [],
      'price_per_day': f,
      'price_next_day': n,
      'price_long_day': l,
    }, 'cs');

final _prices = [
  _p('set_rider', 690, 300, 150, inc: ['helmet', 'jacket', 'pants', 'gloves']),
  _p('set_rider_boots', 980, 400, 200, inc: ['helmet', 'jacket', 'pants', 'gloves', 'boots']),
  _p('helmet', 250, 100, 50),
  _p('jacket', 250, 100, 50),
  _p('pants', 200, 100, 50),
  _p('gloves', 100, 50, 25),
  _p('boots', 290, 100, 50),
];

GearQuote _q(List<String> keys, int days) => gearQuote(_prices, {for (final k in keys) k: ''}, days: days);

const _rain = GearExtra(key: 'raincoat', label: 'Nepromoky', maxQty: 2, first: 100, next: 50, long: 25);
const _vest = GearExtra(
    key: 'vest', label: 'Vesta', maxQty: 2, sizes: [GearExtraSlot('M', 1), GearExtraSlot('L', 5)]);

Map<String, dynamic> _gearJson(List<Map<String, dynamic>> lines) => {
      'id': 'b1',
      'status': 'reserved',
      'payment_status': 'paid',
      'start_date': '2030-06-10',
      'end_date': '2030-06-12',
      'lines': lines,
      'per_day': 296.67,
      'total': 890,
    };

void main() {
  test('tier: first + next × (2–7) + long × (8+); null next = first, null long = next', () {
    expect([1, 2, 7, 8, 30].map((d) => gearTierTotal(250, 100, 50, d)), [250, 350, 850, 900, 2000]);
    expect(gearTierTotal(250, null, null, 3), 750);
    expect(gearTierTotal(250, 100, null, 8), 950);
    expect(gearTierTotal(250, 100, 50, 0), 0);
  });

  group('quote with a set cap', () {
    test('full set', () {
      final q = _q(['helmet', 'jacket', 'pants', 'gloves'], 3);
      expect(q.lines.single.key, 'set_rider');
      expect(q.total, 1290);
      expect(q.save, 800 + 700 - 1290);
    });

    test('set is used when cheaper although one piece is missing (that piece is free)', () {
      final q = _q(['helmet', 'jacket', 'pants'], 1);
      expect(q.total, 690);
      expect(q.lines.single.keys, ['helmet', 'jacket', 'pants']);
      expect(q.lines.single.missing, ['gloves']);
    });

    test('at most one set; the rest per piece; never more than the biggest set', () {
      final q = _q(['helmet', 'jacket', 'pants', 'gloves', 'boots'], 2);
      expect(q.lines.map((l) => l.key), ['set_rider_boots']);
      expect(q.total, 1380);
      final w = _q(['helmet', 'jacket', 'pants', 'gloves', 'boots'], 10);
      expect(w.total, 980 + 6 * 400 + 3 * 200);
      final one = _q(['helmet'], 5);
      expect(one.lines.single.total, 650);
      expect(one.lines.single.missing, isEmpty);
    });

    test('old server (no price_next_day): linear, full sets only', () {
      final old = [
        GearPrice.fromJson({'key': 's', 'kind': 'set', 'label': 's', 'includes': ['helmet', 'gloves'], 'price_per_day': 90}, 'cs'),
        GearPrice.fromJson({'key': 'helmet', 'kind': 'item', 'label': 'h', 'price_per_day': 100}, 'cs'),
        GearPrice.fromJson({'key': 'gloves', 'kind': 'item', 'label': 'g', 'price_per_day': 50}, 'cs'),
      ];
      expect(gearQuote(old, {'helmet': ''}, days: 3).total, 300);
      expect(gearQuote(old, {'helmet': '', 'gloves': ''}, days: 3).total, 270);
      expect(gearQuote(old, {'helmet': ''}).tiered, isFalse);
    });
  });

  test('price label', () {
    final tr = AppTranslations.of('cs');
    expect(gearPriceLabel(tr, _prices[2]), '250\u00A0Kč první den, každý další +100\u00A0Kč');
    expect(gearPriceLabel(tr, const GearPrice(key: 'x', kind: 'item', label: 'x', perDay: 120)), '${gearMoney(120)} / den');
  });

  group('extras', () {
    test('parse: translated label, Czech base description only in Czech, error = empty', () {
      final res = {
        'success': true,
        'items': [
          {
            'key': 'raincoat', 'label': 'Nepromoky', 'description': 'Set', 'max_qty': 2,
            'price_first': 100, 'price_next': 50, 'price_long': 25, 'sizes': [],
            'translations': {'en': {'label': 'Rain suit'}},
          },
          {'key': 'gone', 'max_qty': 0},
        ],
      };
      final en = parseGearExtras(res, 'en');
      expect(en.single.label, 'Rain suit');
      expect(en.single.desc, '');
      expect(en.single.total(3), 200);
      expect(parseGearExtras(res, 'cs').single.desc, 'Set');
      expect(parseGearExtras({'error': 'rpc_error'}, 'cs'), isEmpty);
    });

    test('step, limits per size and per extra, prune, RPC shape', () {
      var s = <String, int>{};
      s = gearExtraStep(_rain, _rain.slots.first, s, 1);
      s = gearExtraStep(_rain, _rain.slots.first, s, 1);
      s = gearExtraStep(_rain, _rain.slots.first, s, 1);
      expect(s, {'raincoat|': 2});
      for (final z in [..._vest.slots, ..._vest.slots]) {
        s = gearExtraStep(_vest, z, s, 1);
      }
      expect(s, {'raincoat|': 2, 'vest|M': 1, 'vest|L': 1});
      expect(gearExtrasArg(s), [
        {'key': 'raincoat', 'size': null, 'qty': 2},
        {'key': 'vest', 'size': 'M', 'qty': 1},
        {'key': 'vest', 'size': 'L', 'qty': 1},
      ]);
      expect(gearExtraPrune(const [_vest], s), {'vest|M': 1, 'vest|L': 1});
      expect(gearExtraStep(_vest, _vest.slots.first, s, -1), {'raincoat|': 2, 'vest|L': 1});
    });

    test('order of extras alone is complete', () {
      final d = DateTime(2030);
      expect(gearComplete(_prices, const {}, hasBranch: true, start: d, end: d, extras: true), isTrue);
    });
  });

  group('motorcycle booking', () {
    test('draft keeps the extras through copyWith', () {
      final d = BookingDraft(gearExtras: const {'raincoat|': 1}).copyWith(notes: () => 'x');
      expect(d.gearExtras, {'raincoat|': 1});
    });

    test('saved by the server RPC; out of stock → the rest is saved and the customer told', () async {
      final calls = <Map<String, dynamic>>[];
      final short = await saveMotoGearExtras('b1', const {'raincoat|': 2, 'cargo_net|': 1}, rpc: (fn, p) async {
        expect(fn, 'set_booking_gear_extras');
        calls.add(p);
        return calls.length == 1
            ? {'success': false, 'error': 'out_of_stock', 'items': [{'key': 'raincoat', 'size': 'UNI', 'free': 1}]}
            : {'success': true};
      });
      expect(short, isTrue);
      expect(calls.last['p_extras'], [
        {'key': 'raincoat', 'size': null, 'qty': 1},
        {'key': 'cargo_net', 'size': null, 'qty': 1},
      ]);
    });

    test('missing RPC / network error never throws; nothing chosen = no call', () async {
      expect(await saveMotoGearExtras('b1', const {'raincoat|': 1}, rpc: (_, __) async => throw Exception('404')), isFalse);
      expect(await saveMotoGearExtras('b1', const {}, rpc: (_, __) async => fail('no call')), isFalse);
    });

    test('bookings.gear_extras → detail', () {
      final x = GearExtraPick.parse([{'key': 'raincoat', 'size': 'UNI', 'qty': 2}, {'key': 'vest', 'size': 'L', 'qty': 1}]);
      expect(x.map((e) => (e.key, e.note)), [('raincoat', '2×'), ('vest', 'L')]);
      expect(GearExtraPick.parse(null), isEmpty);
      expect(gearExtraLabel('raincoat', AppTranslations.of('en')), 'Rain suit');
    });
  });

  group('gear booking', () {
    final r = Reservation.fromGearRpc(_gearJson([
      {'key': 'set_rider', 'kind': 'set', 'label': 'Komplet', 'includes': ['helmet', 'jacket', 'pants'], 'missing': ['gloves'],
        'sizes': {'helmet': 'M', 'jacket': 'L', 'pants': 'L'}, 'price_first': 690, 'price_next': 300, 'price_long': 150, 'total': 1290},
      {'key': 'raincoat', 'kind': 'extra', 'label': 'Nepromoky', 'size': 'UNI', 'qty': 2, 'includes': [], 'sizes': {},
        'price_first': 100, 'price_next': 50, 'price_long': 25, 'total': 400},
    ]));

    test('line totals for other days: tiered × qty, old lines linear', () {
      expect(r.gearLines.map((l) => l.totalFor(3)), [1290, 400]);
      expect(gearLinesTotal(r.gearLines, 1), 890);
      expect(GearLine.fromJson(const {'key': 'boots', 'price_per_day': 80}).totalFor(3), 240);
    });

    test('extras are removable but never a size to change', () {
      expect(gearItemSizes(r).keys, ['helmet', 'jacket', 'pants']);
      expect(gearRemovableItems(r)['raincoat'], '2×');
      expect(gearSummary(r, AppTranslations.of('cs')), 'Komplet (M, L, L) · Nepromoky 2×');
      final only = Reservation.fromGearRpc(_gearJson([r.gearLines.last].map((_) => <String, dynamic>{
            'key': 'raincoat', 'kind': 'extra', 'label': 'Nepromoky', 'size': 'UNI', 'qty': 1, 'total': 200, 'price_first': 100,
          }).toList()));
      expect(gearItemSizes(only), isEmpty);
      expect(gearSizesEditable(only), isFalse);
      expect(gearRemoveAllowed(only), isFalse);
      expect(gearRemoveAllowed(r), isTrue);
    });

    test('removal preview hides the average price per day of tiered bookings', () {
      final p = GearRemovePreview.fromJson({'new_per_day': 300, 'old_per_day': 430, 'refund_amount': 100, 'refund_percent': 100}, r)!;
      expect(p.perDay, isNull);
      expect(p.refund, 100);
    });

    test('add options: tiered surcharge and a one-size extra', () {
      final o = GearAddOptions.parse({
        'success': true, 'editable': true,
        'items': [
          {'key': 'tankbag_small', 'label': 'Tankvak malý', 'surcharge': 200, 'price_first': 100, 'is_extra': true,
            'translations': {'en': {'label': 'Small tank bag'}}, 'sizes': [{'size': 'UNI', 'available': true}]},
        ],
      })!;
      expect(o.items.single.tiered, isTrue);
      expect(o.items.single.isExtra, isTrue);
      expect(o.items.single.singleSize, isTrue);
      for (final l in ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk']) {
        final tr = AppTranslations.of(l);
        expect(gearAddDoneText(tr, 'Tankvak', 'UNI'), isNot(contains('UNI')), reason: l);
        expect(gearAddDoneText(tr, 'Bunda', 'L', key: 'gearAddPaidDone'), contains('(L)'), reason: l);
      }
    });
  });
}
