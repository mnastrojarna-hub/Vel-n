// Platba kryptoměnou (K6, appka 5.0.5): rozbor odpovědí serveru, stavy,
// odpočet, okno FAB a texty ve všech 8 jazycích.
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/i18n/translations_ext_70_crypto_a.dart';
import 'package:motogo_app/core/i18n/translations_ext_70_crypto_b.dart';
import 'package:motogo_app/core/i18n/translations_ext_70_crypto_c.dart';
import 'package:motogo_app/core/i18n/translations_ext_70_crypto_d.dart';
import 'package:motogo_app/core/i18n/translations_ext_70_crypto_e.dart';
import 'package:motogo_app/core/i18n/translations_ext_70_crypto_f.dart';
import 'package:motogo_app/core/pending_booking_fab_provider.dart';
import 'package:motogo_app/features/payment/crypto/crypto_method_row.dart';
import 'package:motogo_app/features/payment/crypto/crypto_models.dart';
import 'package:motogo_app/features/payment/crypto/crypto_pay_vm.dart';
import 'package:motogo_app/features/payment/crypto/crypto_refund_note.dart';

const _langs = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'];
final _ph = RegExp(r'\{[a-zA-Z]+\}');

Map<String, Object?> _req({String status = 'pending', Object? qr}) => {
      'request_id': 'r1',
      'asset': 'usdt_trc20',
      'address': 'TXyz123',
      'amount_crypto': '41.230000',
      'amount_czk': 990,
      'rate_czk': 24.01,
      'expires_at': '2026-12-14T15:00:00Z',
      'min_confirmations': 19,
      'pay_uri': 'tron:TXyz123?amount=41.23',
      'status': status,
      if (qr != null) 'qr': qr,
    };

void main() {
  group('modely', () {
    test('options: vypnuto / bez mincí / pod minimem = nenabízet', () {
      expect(CryptoOptions.fromJson(null).available, isFalse);
      expect(CryptoOptions.fromJson('x').available, isFalse);
      expect(CryptoOptions.fromJson({'enabled': true, 'assets': []}).available, isFalse);
      final o = CryptoOptions.fromJson({
        'enabled': true,
        'assets': [
          {'asset': 'btc', 'min_confirmations': 2, 'decimals': 8, 'sort': 1},
          {'asset': 'usdt_trc20', 'min_confirmations': 19},
          'garbage',
        ],
        'min_czk': 100,
      });
      expect(o.assets.map((a) => a.code), ['btc', 'usdt_trc20']);
      expect(o.allows(0), isFalse);
      expect(o.allows(99), isFalse);
      expect(o.allows(100), isTrue);
      expect(CryptoOptions.fromJson({'enabled': false, 'assets': [{'asset': 'btc'}]}).allows(5000), isFalse);
      expect(CryptoMethodRow.subtitle(o.assets), 'Bitcoin, USDT');
    });

    test('request: rozbor, vnořený tvar, chybějící údaje = null', () {
      final r = CryptoRequest.fromJson({'request': _req()})!;
      expect(r.id, 'r1');
      expect(r.amountText, '41.230000');
      expect(r.state, CryptoState.pending);
      expect(r.minConfirmations, 19);
      expect(r.info.ticker, 'USDT');
      expect(r.expiresAt, DateTime.utc(2026, 12, 14, 15));
      expect(CryptoRequest.fromJson({..._req(), 'address': ''}), isNull);
      expect(CryptoRequest.fromJson({'request_id': 'x'}), isNull);
      expect(CryptoRequest.fromJson(null), isNull);
    });

    test('stavy a otevřenost', () {
      expect(cryptoStateOf('detected'), CryptoState.detected);
      expect(cryptoStateOf('nonsense'), CryptoState.none);
      expect(cryptoOpen(CryptoState.pending), isTrue);
      expect(cryptoOpen(CryptoState.detected), isTrue);
      expect(cryptoOpen(CryptoState.paid), isFalse);
      expect(cryptoOpen(CryptoState.expired), isFalse);
    });

    test('merge drží platební údaje, mění stav', () {
      final r = CryptoRequest.fromJson(_req(qr: ['101', '010', '101']))!;
      final m = r.merge({'status': 'detected', 'confirmations': 3, 'received_crypto': '41.23'});
      expect(m.state, CryptoState.detected);
      expect(m.confirmations, 3);
      expect(m.address, 'TXyz123');
      expect(m.qr, hasLength(3));
      expect(m.receivedText, '41.23');
      expect(r.merge({'nothing': 1}), same(r));
    });

    test('QR: řetězce i bool matice, nepravidelné = prázdné', () {
      expect(CryptoRequest.fromJson(_req(qr: [[true, false], [1, 0]]))!.qr, ['10', '10']);
      expect(CryptoRequest.fromJson(_req(qr: {'matrix': ['11', '00']}))!.qr, ['11', '00']);
      expect(CryptoRequest.fromJson(_req(qr: ['11', '0']))!.qr, isEmpty);
      expect(CryptoRequest.fromJson(_req(qr: 'data:image/png'))!.qr, isEmpty);
    });

    test('částka, odpočet, vratka', () {
      expect(cryptoAmountText(0.00012300, 8), '0.000123');
      expect(cryptoAmountText(2, 8), '2');
      expect(cryptoAmountText('0.10000000', 8), '0.10000000');
      final now = DateTime(2026, 12, 14, 12);
      expect(cryptoTimeLeft(null, now), '');
      expect(cryptoTimeLeft(now.add(const Duration(hours: 2, minutes: 5, seconds: 9)), now), '2:05:09');
      expect(cryptoTimeLeft(now.add(const Duration(minutes: 7, seconds: 3)), now), '7:03');
      expect(cryptoTimeLeft(now.subtract(const Duration(seconds: 1)), now), '0:00');
      final rf = CryptoRefund.fromJson({'status': 'awaiting_address', 'asset': 'btc', 'amount_crypto': 0.001, 'token': 'abc'})!;
      expect(rf.needsAddress, isTrue);
      expect(rf.amountText, '0.001');
      expect(CryptoRefund.fromJson({'status': 'x'}), isNull);
      expect(cryptoRefundUri('abc', 'cs').toString(), contains('vratka-krypto?t=abc'));
      expect(cryptoRefundRelevant('crypto', null), isTrue);
      expect(cryptoRefundRelevant('card', 'crypto'), isTrue);
      expect(cryptoRefundRelevant('card', null), isFalse);
    });
  });

  group('FAB nezaplacené rezervace', () {
    test('bez krypta 30 min, s kryptem do platnosti požadavku', () {
      final created = DateTime.now().subtract(const Duration(minutes: 5));
      final card = PendingBooking(id: 'b', totalPrice: 990, createdAt: created);
      expect(card.deadline, created.add(const Duration(minutes: 30)));
      final req = CryptoRequest.fromJson({..._req(), 'expires_at': DateTime.now().add(const Duration(hours: 2, minutes: 50)).toUtc().toIso8601String()})!;
      final c = PendingBooking(id: 'b', totalPrice: 990, createdAt: created, crypto: req);
      expect(c.isExpired, isFalse);
      expect(c.timeLabel, matches(RegExp(r'^2:(49|50):\d\d$')));
      final det = CryptoRequest.fromJson({..._req(status: 'detected'), 'expires_at': '2020-01-01T00:00:00Z'})!;
      expect(PendingBooking(id: 'b', totalPrice: 990, createdAt: created, crypto: det).isExpired, isFalse);
    });
  });

  group('texty', () {
    final all = <String, Map<String, String>>{};
    for (final part in [
      translationsExt70CryptoA, translationsExt70CryptoB, translationsExt70CryptoC, translationsExt70CryptoD,
      translationsExt70CryptoE, translationsExt70CryptoF,
    ]) {
      part.forEach((l, m) => all.putIfAbsent(l, () => {}).addAll(m));
    }

    test('8 jazyků se stejnou sadou klíčů a zástupnými symboly', () {
      final keys = all['cs']!.keys.toSet();
      expect(keys.length, greaterThanOrEqualTo(56));
      for (final k in ['cryptoTooManyBody', 'cryptoConflictBody', 'cryptoStateSeen', 'cryptoSeenLine', 'cryptoRefundLinkExpired']) {
        expect(keys, contains(k));
      }
      for (final l in _langs) {
        expect(all[l]?.keys.toSet(), keys, reason: l);
        for (final k in keys) {
          final v = all[l]![k]!;
          expect(v.trim(), isNotEmpty, reason: '$l $k');
          final want = _ph.allMatches(all['cs']![k]!).map((m) => m.group(0)).toSet();
          expect(_ph.allMatches(v).map((m) => m.group(0)).toSet(), want, reason: '$l $k');
        }
      }
    });

    test('čeština tyká', () {
      final formal = RegExp(r'\b(Vaše|Vaši|Vám|Vás|jste|Zaplaťte|Pošlete)\b');
      for (final e in all['cs']!.entries) {
        expect(formal.hasMatch(e.value), isFalse, reason: e.key);
      }
    });
  });
}
