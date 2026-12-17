// Platba kryptoměnou — zpevnění serveru 2026-12-14 (SQL 20261214d*): strop
// požadavků (429), souběh (409), převod viděný v síti (`pending_crypto`) i
// jeho návrat do čekání, vypršelý odkaz vratky, kontrola obsluhou. Starší
// server (pole chybí) = dnešní chování.
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/core/pending_booking_fab_provider.dart';
import 'package:motogo_app/features/payment/crypto/crypto_api.dart';
import 'package:motogo_app/features/payment/crypto/crypto_models.dart';
import 'package:motogo_app/features/payment/crypto/crypto_pay_vm.dart';
import 'package:motogo_app/features/subscription/subscription_refusal.dart';

const _langs = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'];

Map<String, dynamic> _req({String status = 'pending', String asset = 'btc', String kind = 'booking', num czk = 990, String? exp}) => {
      'success': true,
      'request_id': 'r-old',
      'kind': kind,
      'asset': asset,
      'address': 'bc1qexample',
      'amount_crypto': '0.00120000',
      'amount_czk': czk,
      'expires_at': exp ?? DateTime.now().add(const Duration(minutes: 20)).toUtc().toIso8601String(),
      'min_confirmations': 2,
      'status': status,
    };

CryptoPayVm _vm(CryptoRequest r) => CryptoPayVm(
      req: r,
      title: 'Rezervace',
      timeLeft: '9:59',
      holdsBooking: true,
      showCard: false,
      busy: false,
      onCopyAmount: () {},
      onCopyAddress: () {},
      onOpenWallet: () {},
      onCard: () {},
      onLater: () {},
      onBack: () {},
    );

void main() {
  setUp(() {
    CryptoApi.postHook = null;
    CryptoApi.conflictRetryDelay = Duration.zero;
  });
  tearDown(() => CryptoApi.postHook = null);

  group('převod viděný v síti (pending_crypto)', () {
    test('rozbor: číslo i text; 0 / chybí = nic', () {
      expect(CryptoRequest.fromJson({..._req(status: 'detected'), 'pending_crypto': 0.0012})!.pendingText, '0.0012');
      expect(CryptoRequest.fromJson({..._req(status: 'detected'), 'pending_crypto': '0.00120000'})!.pendingText, '0.00120000');
      expect(CryptoRequest.fromJson({..._req(), 'pending_crypto': 0})!.pendingText, isNull);
      expect(CryptoRequest.fromJson({..._req(), 'pending_crypto': 'x'})!.pendingText, isNull);
      // Starší server pole nevrací.
      expect(CryptoRequest.fromJson(_req(status: 'detected'))!.pendingText, isNull);
    });

    test('návrat z „vidíme“ do čekání / vypršení: stav i částka se vrátí', () {
      final seen = CryptoRequest.fromJson(_req())!.merge({'status': 'detected', 'pending_crypto': 0.0012, 'confirmations': 0});
      expect(seen.state, CryptoState.detected);
      expect(seen.pendingText, '0.0012');
      // Odpověď bez pole (starší server) částku nemaže.
      expect(seen.merge({'status': 'detected', 'confirmations': 1}).pendingText, '0.0012');
      final back = seen.merge({'status': 'pending', 'pending_crypto': 0, 'confirmations': 0});
      expect(back.state, CryptoState.pending);
      expect(back.pendingText, isNull);
      expect(back.address, 'bc1qexample');
      final gone = seen.merge({'status': 'expired', 'pending_crypto': 0});
      expect(gone.state, CryptoState.expired);
      expect(gone.pendingText, isNull);
      // Nová platnost ze serveru se převezme (odpočet jede podle serveru).
      final exp = seen.merge({'status': 'pending', 'expires_at': '2027-01-01T10:00:00Z'}).expiresAt;
      expect(exp, DateTime.utc(2027, 1, 1, 10));
    });

    test('texty stavu: „vidíme v síti“ jen s nepotvrzeným převodem (8 jazyků)', () {
      for (final l in _langs) {
        final tr = AppTranslations.of(l);
        final plain = _vm(CryptoRequest.fromJson(_req(status: 'detected'))!);
        final seen = _vm(CryptoRequest.fromJson({..._req(status: 'detected'), 'pending_crypto': 0.0012})!);
        final back = _vm(seen.req.merge({'status': 'pending', 'pending_crypto': 0}));
        expect(cryptoStateTexts(tr, plain).$1, tr.tr('cryptoStateDetected'), reason: l);
        expect(plain.seenLine(tr), isNull, reason: l);
        expect(cryptoStateTexts(tr, seen).$1, tr.tr('cryptoStateSeen'), reason: l);
        expect(seen.seenLine(tr), contains('0.0012 BTC'), reason: l);
        expect(seen.seenLine(tr), isNot(contains('{')), reason: l);
        expect(cryptoStateTexts(tr, back).$1, tr.tr('cryptoStatePending'), reason: l);
        expect(back.seenLine(tr), isNull, reason: l);
      }
    });

    test('kontrola obsluhou: klidný stav pro každý důvod, nikdy chyba', () {
      final tr = AppTranslations.of('cs');
      for (final reason in ['late_rate', 'late_rate_unknown', 'late_started', 'source_unavailable', 'source_mismatch', 'underpaid', 'whatever']) {
        final r = CryptoRequest.fromJson({..._req(status: 'review'), 'reason': reason})!;
        expect(r.state, CryptoState.review, reason: reason);
        final (title, sub) = cryptoStateTexts(tr, _vm(r));
        expect(title, tr.tr('cryptoStateReview'), reason: reason);
        expect(sub, contains('e-mailem'), reason: reason);
        expect('$title $sub', isNot(contains(reason)), reason: reason);
      }
    });
  });

  group('strop požadavků a souběh', () {
    test('kód → text „proč a co dál“ ve všech jazycích, nikdy holý kód', () {
      expect(cryptoRefusalKey('too_many_requests'), 'cryptoTooManyBody');
      expect(cryptoRefusalKey('rate_limited'), 'cryptoTooManyBody');
      expect(cryptoRefusalKey('request_conflict'), 'cryptoConflictBody');
      expect(cryptoRefusalKey('below_minimum'), 'cryptoBelowMinBody');
      expect(cryptoRefusalKey('rate_stale'), 'cryptoUnavailableBody');
      expect(cryptoRefusalKey(null), 'cryptoUnavailableBody');
      for (final l in _langs) {
        for (final k in ['cryptoTooManyBody', 'cryptoConflictBody']) {
          final s = AppTranslations.of(l).tr(k);
          expect(s, isNot(k), reason: '$l $k');
          expect(s.trim().endsWith('.'), isTrue, reason: '$l $k');
          if (l != 'en') expect(s, isNot(AppTranslations.of('en').tr(k)), reason: '$l $k');
        }
      }
    });

    test('429 too_many_requests / rate_limited = potíž krypta (nabídne kartu), ne chyba rezervace', () async {
      for (final m in [
        {'success': false, 'error': 'too_many_requests'},
        {'success': false, 'error': 'rate_limited'},
        {'success': false, 'code': 'too_many_requests', 'error': 'Příliš mnoho pokusů.'},
      ]) {
        CryptoApi.postHook = (f, b) async => m;
        final r = await CryptoApi.createBooking(bookingId: 'b1', asset: 'btc', locale: 'cs');
        expect(r.request, isNull);
        expect(r.cryptoProblem, isTrue);
        expect(r.conflict, isFalse);
        expect(r.refusal, isNull);
        expect(cryptoRefusalKey(r.code), 'cryptoTooManyBody');
      }
    });

    test('409 request_conflict: ukáže existující otevřený požadavek', () async {
      final calls = <String>[];
      CryptoApi.postHook = (f, b) async {
        calls.add('$f:${b['action'] ?? b['type']}');
        if (b['action'] == 'request') return _req(status: 'detected', asset: 'eth');
        return {'success': false, 'error': 'request_conflict'};
      };
      final r = await CryptoApi.createBooking(bookingId: 'b1', asset: 'btc', locale: 'cs');
      expect(r.request?.id, 'r-old');
      expect(r.request?.state, CryptoState.detected);
      expect(calls, ['crypto-payment:create', 'crypto-payment:request']);
      // `source` appka posílá dál; na jeho vrácení serverem nic nestojí.
    });

    test('409: čekající v jiné minci / jiného druhu / jiné částky se neukáže → druhý pokus', () async {
      for (final existing in [
        _req(asset: 'eth'),
        _req(kind: 'surcharge'),
        _req(exp: '2020-01-01T00:00:00Z'),
        {'success': true, 'status': 'none'},
      ]) {
        var creates = 0;
        CryptoApi.postHook = (f, b) async {
          if (b['action'] == 'request') return existing;
          creates++;
          return creates == 1 ? {'success': false, 'error': 'request_conflict'} : {..._req(), 'request_id': 'r-new'};
        };
        final r = await CryptoApi.createBooking(bookingId: 'b1', asset: 'btc', locale: 'cs');
        expect(r.request?.id, 'r-new', reason: '$existing');
        expect(creates, 2);
      }
      var creates = 0;
      CryptoApi.postHook = (f, b) async {
        if (b['action'] == 'request') return _req(kind: 'booking_change', czk: 500);
        creates++;
        return creates == 1 ? {'success': false, 'code': 'request_conflict', 'error': 'Jiný požadavek…'} : {..._req(kind: 'booking_change', czk: 800), 'request_id': 'r-new'};
      };
      final ch = await CryptoApi.createChange(bookingId: 'b1', amount: 800, asset: 'btc', locale: 'cs');
      expect(ch.request?.id, 'r-new');
    });

    test('409 i napodruhé: žádný požadavek, souběh → „zkusit znovu“', () async {
      var creates = 0, reads = 0;
      CryptoApi.postHook = (f, b) async {
        if (b['action'] == 'request') {
          reads++;
          return {'success': true, 'status': 'none'};
        }
        creates++;
        expect(b['source'], isNotNull);
        return {'success': false, 'error': 'request_conflict'};
      };
      final r = await CryptoApi.createShop(orderId: 'o1', amount: 450, asset: 'btc', locale: 'cs');
      expect(r.request, isNull);
      expect(r.conflict, isTrue);
      expect(r.cryptoProblem, isTrue);
      expect(creates, 2);
      expect(reads, 2);
      expect(cryptoRefusalKey(r.code), 'cryptoConflictBody');
    });

    test('doplatek: stejná částka a mince = existující požadavek', () async {
      CryptoApi.postHook = (f, b) async {
        if (b['action'] == 'request') {
          expect(b['booking_id'], 'b1');
          return _req(kind: 'booking_change', czk: 800);
        }
        expect(f, 'process-payment');
        return {'success': false, 'code': 'request_conflict', 'error': 'x'};
      };
      final r = await CryptoApi.createChange(bookingId: 'b1', amount: 800, asset: 'btc', locale: 'cs');
      expect(r.request?.id, 'r-old');
    });

    test('předplatné: tři nové kódy mají vlastní důvod, radu a krok (8 jazyků)', () {
      for (final l in _langs) {
        String tr(String k, Map<String, Object?> a) => AppTranslations.of(l).trArgs(k, a);
        final generic = subRefusal('whatever', tr: tr).why;
        for (final c in ['too_many_requests', 'rate_limited', 'request_conflict']) {
          expect(kSubKnownCodes, contains(c));
          final i = subRefusal(c, tr: tr);
          expect(i.why, isNot(generic), reason: '$l $c');
          expect(i.why, isNot(startsWith('subWhy_')), reason: '$l $c');
          expect(i.how, isNot(startsWith('subHow_')), reason: '$l $c');
          expect(i.next.first, SubNext.retry, reason: '$l $c');
        }
      }
    });
  });

  group('vratka: vypršelý odkaz', () {
    test('token_expired bez tokenu = napsat o nový; s tokenem / jiný stav / starší server ne', () {
      final exp = CryptoRefund.fromJson({'status': 'awaiting_address', 'asset': 'btc', 'amount_crypto': 0.001, 'token_expired': true})!;
      expect(exp.tokenExpired, isTrue);
      expect(exp.needsAddress, isFalse);
      expect(exp.linkExpired, isTrue);
      final ok = CryptoRefund.fromJson({'status': 'awaiting_address', 'asset': 'btc', 'token': 'abc', 'token_expired': false})!;
      expect(ok.needsAddress, isTrue);
      expect(ok.linkExpired, isFalse);
      expect(CryptoRefund.fromJson({'status': 'ready', 'asset': 'btc', 'token_expired': true})!.linkExpired, isFalse);
      final old = CryptoRefund.fromJson({'status': 'awaiting_address', 'asset': 'btc'})!;
      expect(old.tokenExpired, isFalse);
      expect(old.linkExpired, isFalse);
      for (final l in _langs) {
        final s = AppTranslations.of(l).tr('cryptoRefundLinkExpired');
        expect(s, isNot('cryptoRefundLinkExpired'), reason: l);
        expect(s.toLowerCase(), contains('mail'), reason: l);
        // D5: v platbách žádné kontakty.
        expect(s, isNot(contains('@')), reason: l);
        expect(s, isNot(contains('{')), reason: l);
      }
    });
  });

  group('proužek nezaplacené rezervace', () {
    PendingBooking pb(CryptoRequest? c) =>
        PendingBooking(id: 'b', totalPrice: 990, createdAt: DateTime.now().subtract(const Duration(hours: 2)), crypto: c);

    test('platbu kontroluje obsluha: říká to a nikdy „0:00“', () {
      final review = CryptoRequest.fromJson(_req(status: 'review', exp: '2020-01-01T00:00:00Z'))!;
      expect(pb(review).cryptoLabelKey, 'cryptoStateReview');
      expect(pb(review).isExpired, isFalse);
      expect(pb(CryptoRequest.fromJson(_req())).cryptoLabelKey, 'cryptoAwaiting');
      expect(pb(null).cryptoLabelKey, 'cryptoAwaiting');
    });

    test('odpočet jede podle expires_at ze serveru (zkrácená platnost)', () {
      final exp = DateTime.now().add(const Duration(minutes: 10));
      final short = CryptoRequest.fromJson(_req(exp: exp.toUtc().toIso8601String()))!;
      expect(pb(short).deadline.difference(exp).inSeconds.abs(), lessThan(2));
      expect(pb(short).timeLabel, matches(RegExp(r'^(9:5\d|10:00)$')));
    });
  });
}
