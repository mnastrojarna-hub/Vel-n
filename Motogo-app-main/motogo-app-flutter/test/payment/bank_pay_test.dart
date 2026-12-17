// Platba převodem / QR v appce (5.0.6, sjednocení plateb 2026-12-17):
// schopnosti serveru (bez RPC = dnešní appka), modely odpovědí, řádek
// v platbě a obrazovka platby v obou vzhledech, stavech a jazycích.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/features/payment/bank/bank_method_row.dart';
import 'package:motogo_app/features/payment/bank/bank_models.dart';
import 'package:motogo_app/features/payment/bank/bank_pay_view_old.dart';
import 'package:motogo_app/features/payment/bank/bank_pay_vm.dart';
import 'package:motogo_app/features/payment/bank/pay_caps.dart';
import 'package:motogo_app/features/payment/bank/v2/bank_pay_view_v2.dart';

import '../v2/support/v2_harness.dart';

Map<String, Object?> _caps({bool enabled = true}) => {
      'hold': {'unified': true, 'booking_minutes': 180, 'change_minutes': 180, 'order_minutes': 180},
      'bank_transfer': {'enabled': enabled, 'booking': true, 'gear': true, 'shop': true, 'subscription_annual': true, 'subscription_payment': false},
      'abandoned_email': true,
      'company_invoice': {'booking': true, 'shop': true, 'voucher': true, 'subscription': true, 'gear': true},
      'codes': {
        'voucher_order': {'promo': true, 'voucher': false, 'slevomat': false},
        'subscription': {'promo': true, 'voucher': true, 'slevomat': false},
      },
    };

List<String> _qr() => List.generate(25, (y) => List.generate(25, (x) => (x * y + x) % 3 == 0 ? '1' : '0').join());

BankRequest _req(BankState s) => BankRequest.fromJson({
      'request_id': 'r1',
      'status': s.name,
      'vs': '2612345678',
      'amount': 3700,
      'account': '2303580494/2010',
      'iban': 'CZ6520100000002303580494',
      'bank': 'Fio banka',
      'recipient': 'MotoGo24 s.r.o.',
      'message': 'MotoGo24 2612345678',
      'qr': _qr(),
      'expires_at': DateTime.now().add(const Duration(hours: 3)).toUtc().toIso8601String(),
      'hold_minutes': 180,
      'deadline_text': '19. 12. 2026 16:00',
    })!;

BankPayVm _vm(BankState s, {bool hold = false, List<String>? taps}) => BankPayVm(
      req: _req(s),
      title: 'Rezervace',
      timeLeft: '2:59:59',
      holdsBooking: hold,
      showOther: true,
      showRenew: s == BankState.expired && !hold,
      busy: false,
      onCopy: (v) => taps?.add('copy:$v'),
      onOther: () => taps?.add('other'),
      onLater: () => taps?.add('later'),
      onCancel: () => taps?.add('cancel'),
      onRenew: () => taps?.add('renew'),
      onBack: () => taps?.add('back'),
    );

void main() {
  setUpAll(loadMontserrat);

  group('schopnosti serveru', () {
    test('bez RPC / neznámý tvar = dnešní appka', () {
      for (final j in [null, 'x', <String, Object?>{}, {'success': false}]) {
        final c = PayCaps.fromJson(j);
        expect(c.fromServer, isFalse);
        expect(c.bookingMinutes, 30);
        expect(c.bankFor('booking'), isFalse);
        expect(c.companyFor('subscription'), isFalse);
        expect(c.companyFor('gear'), isTrue);
        expect(c.code('booking').slevomat, isTrue);
      }
    });

    test('server ohlásí převod, 3 hodiny, firmu a kódy', () {
      final c = PayCaps.fromJson(_caps());
      expect(c.fromServer, isTrue);
      expect(c.bookingMinutes, 180);
      expect(c.bankFor('booking'), isTrue);
      expect(c.bankFor('subscription_annual'), isTrue);
      expect(c.bankFor('subscription_payment'), isFalse);
      expect(c.bankFor('voucher'), isFalse);
      expect(c.companyFor('subscription'), isTrue);
      expect(c.code('voucher_order').voucher, isFalse);
      expect(c.code('subscription').slevomat, isFalse);
      expect(c.code('booking').slevomat, isTrue, reason: 'neohlášený druh = dnešní pole');
    });

    test('vypnutý převod = nikde', () {
      final c = PayCaps.fromJson(_caps(enabled: false));
      expect(['booking', 'gear', 'shop', 'subscription_annual'].any(c.bankFor), isFalse);
    });

    test('načtení: chyba RPC = dnešní appka', () async {
      PayCapsApi.hook = (_) async => throw StateError('PGRST202');
      expect((await PayCapsApi.load()).fromServer, isFalse);
      PayCapsApi.hook = (_) async => _caps();
      expect((await PayCapsApi.load()).bankFor('shop'), isTrue);
      PayCapsApi.hook = null;
    });
  });

  group('modely', () {
    test('serverInstant opraví hodiny telefonu', () {
      final now = DateTime.utc(2026, 12, 19, 12);
      final t = serverInstant('2026-12-19T15:00:00Z', '2026-12-19T12:05:00Z', now);
      expect(t, now.add(const Duration(hours: 2, minutes: 55)));
      expect(serverInstant('x', null), isNull);
    });

    test('stavy', () {
      expect(bankStateOf('pending'), BankState.pending);
      expect(bankStateOf('pending', expired: true), BankState.expired);
      expect(bankStateOf('confirmed', paymentStatus: 'unpaid'), BankState.pending);
      expect(bankStateOf('reserved', paymentStatus: 'paid'), BankState.paid);
      expect(bankStateOf('cancelled'), BankState.cancelled);
      expect(bankStateOf('???'), BankState.unknown);
    });

    test('odpověď: vnořené údaje, bez VS nic', () {
      expect(BankRequest.fromJson({'success': true}), isNull);
      expect(BankRequest.fromJson({'success': false, 'vs': '1'}), isNull);
      final r = BankRequest.fromJson({'booking_id': 'b1', 'bank_request': {'vs': '77', 'amount': '990', 'account': '1/2010', 'status': 'pending'}})!;
      expect(r.vs, '77');
      expect(r.amount, 990);
      expect(r.hasPayData, isTrue);
      expect(r.forBooking('b1').bookingId, 'b1');
      expect(r.withStatus(BankState.paid).open, isFalse);
    });

    test('okno rezervace', () {
      final w = PayWindow.fromJson({'status': 'pending', 'payment_status': 'unpaid', 'claimed': true, 'hold_minutes': 180})!;
      expect(w.open && w.claimed, isTrue);
      expect(PayWindow.fromJson({'success': false}), isNull);
      expect(PayWindow.fromJson({'status': 'pending', 'payment_status': 'unpaid', 'expired': true})!.bankState, BankState.expired);
    });

    test('odpočet', () {
      final now = DateTime(2026, 12, 19, 12);
      expect(bankTimeLeft(now.add(const Duration(hours: 2, minutes: 5, seconds: 9)), now), '2:05:09');
      expect(bankTimeLeft(now.add(const Duration(minutes: 4, seconds: 3)), now), '4:03');
      expect(bankTimeLeft(now.subtract(const Duration(seconds: 1)), now), '0:00');
      expect(bankTimeLeft(null), '');
    });
  });

  group('řádek v platbě', () {
    for (final v2 in [true, false]) {
      testWidgets('skrytý bez serveru (v2 $v2)', (tester) async {
        final row = Column(children: [BankMethodRow(kind: 'booking', onTap: () {})]);
        await pumpV2(tester, row, overrides: [payCapsProvider.overrideWith((ref) async => PayCaps.today)], v2: v2);
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey('bank-method-row-booking')), findsNothing);
      });

      testWidgets('vidět se zapnutým serverem (v2 $v2)', (tester) async {
        var taps = 0;
        final row = Column(children: [BankMethodRow(kind: 'booking', onTap: () => taps++)]);
        await pumpV2(tester, row, overrides: [payCapsProvider.overrideWith((ref) async => PayCaps.fromJson(_caps()))], v2: v2);
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey('bank-method-row-gear')), findsNothing);
        await tester.tap(find.byKey(const ValueKey('bank-method-row-booking')));
        expect(taps, 1);
      });
    }
  });

  group('obrazovka platby', () {
    Widget view(BankPayVm vm, bool v2) => v2 ? BankPayViewV2(vm: vm) : BankPayViewOld(vm: vm);

    for (final v2 in [true, false]) {
      testWidgets('čekající: údaje, kopírování, akce (v2 $v2)', (tester) async {
        final taps = <String>[];
        await pumpV2(tester, view(_vm(BankState.pending, taps: taps), v2), v2: v2, scaffold: false);
        await tester.pump();
        expect(find.textContaining('2612345678'), findsWidgets);
        for (final k in ['bank-copy-amount', 'bank-copy-vs', 'bank-other', 'bank-cancel']) {
          final f = find.byKey(ValueKey(k));
          await tester.ensureVisible(f);
          await tester.tap(f);
          await tester.pump();
        }
        expect(taps, ['copy:3700', 'copy:2612345678', 'other', 'cancel']);
      });

      testWidgets('rezervace: zrušení rezervace místo požadavku (v2 $v2)', (tester) async {
        await pumpV2(tester, view(_vm(BankState.pending, hold: true), v2), v2: v2, scaffold: false);
        await tester.pump();
        expect(find.byKey(const ValueKey('bank-cancel-booking')), findsOneWidget);
        expect(find.byKey(const ValueKey('bank-cancel')), findsNothing);
      });

      testWidgets('po zaplacení / vypršení / zrušení bez platebních údajů (v2 $v2)', (tester) async {
        for (final s in [BankState.paid, BankState.expired, BankState.cancelled]) {
          await pumpV2(tester, view(_vm(s), v2), v2: v2, scaffold: false);
          await tester.pump();
          expect(find.byKey(const ValueKey('bank-copy-vs')), findsNothing, reason: '$s');
          expect(find.byKey(const ValueKey('bank-state')), findsWidgets, reason: '$s');
        }
        await pumpV2(tester, view(_vm(BankState.expired), v2), v2: v2, scaffold: false);
        await tester.pump();
        expect(find.byKey(const ValueKey('bank-renew')), findsOneWidget);
      });

      for (final lang in kV2Langs) {
        for (final size in kV2Sizes) {
          testWidgets('bez přetečení $lang ${size.width.toInt()} (v2 $v2)', (tester) async {
            for (final s in [BankState.pending, BankState.paid, BankState.expired, BankState.cancelled]) {
              for (final hold in [true, false]) {
                await pumpV2(tester, view(_vm(s, hold: hold), v2), lang: lang, size: size, v2: v2, scaffold: false);
                await tester.pump();
                await expectCleanFrames(tester);
              }
            }
          });
        }
      }
    }
  });
}
