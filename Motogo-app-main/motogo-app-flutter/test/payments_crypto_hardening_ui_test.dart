// Platba kryptoměnou — zpevnění serveru 2026-12-14: nové stavy v obou
// vzhledech a 8 jazycích bez přetečení — převod viděný v síti (a jeho
// návrat do čekání), kontrola obsluhou, vypršelý odkaz vratky.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/i18n/i18n_provider.dart';
import 'package:motogo_app/features/payment/crypto/crypto_models.dart';
import 'package:motogo_app/features/payment/crypto/crypto_pay_view_old.dart';
import 'package:motogo_app/features/payment/crypto/crypto_pay_vm.dart';
import 'package:motogo_app/features/payment/crypto/crypto_provider.dart';
import 'package:motogo_app/features/payment/crypto/crypto_refund_note.dart';
import 'package:motogo_app/features/payment/crypto/v2/crypto_pay_view_v2.dart';

import 'v2/support/v2_harness.dart';

CryptoRequest _req(String status, {Object? pending, Object? received, String? reason}) => CryptoRequest.fromJson({
      'request_id': 'r1',
      'asset': 'usdt_erc20',
      'address': '0x52908400098527886E0F7030069857D2E4169EE7',
      'amount_crypto': '41.230000',
      'amount_czk': 990,
      'expires_at': DateTime.now().add(const Duration(minutes: 10)).toUtc().toIso8601String(),
      'min_confirmations': 12,
      'confirmations': 0,
      'received_crypto': received,
      'pending_crypto': pending,
      'reason': reason,
      'pay_uri': 'ethereum:0x52908400098527886E0F7030069857D2E4169EE7',
      'status': status,
    })!;

CryptoPayVm _vm(CryptoRequest r) => CryptoPayVm(
      req: r,
      title: 'Rezervace',
      timeLeft: '9:59',
      holdsBooking: true,
      showCard: r.state == CryptoState.pending,
      busy: false,
      onCopyAmount: () {},
      onCopyAddress: () {},
      onOpenWallet: () {},
      onCard: () {},
      onLater: () {},
      onBack: () {},
    );

Widget _view(CryptoPayVm vm, bool v2) => v2 ? CryptoPayViewV2(vm: vm) : CryptoPayViewOld(vm: vm);

CryptoRefund _refund({String? token, bool expired = false, String status = 'awaiting_address'}) => CryptoRefund.fromJson({
      'status': status,
      'asset': 'btc',
      'amount_crypto': 0.00123,
      if (token != null) 'token': token,
      'token_expired': expired,
    })!;

Widget _note() => const SingleChildScrollView(child: Padding(padding: EdgeInsets.all(16), child: CryptoRefundNote(bookingId: 'b1')));

void main() {
  setUpAll(loadMontserrat);

  group('obrazovka platby — převod viděný v síti', () {
    for (final v2 in [true, false]) {
      testWidgets('vidíme v síti: nadpis + částka; starší server = dnešní text (v2 $v2)', (tester) async {
        final tr = AppTranslations.of('cs');
        await pumpV2(tester, _view(_vm(_req('detected', pending: 41.23)), v2), v2: v2, scaffold: false);
        await tester.pump();
        expect(find.text(tr.tr('cryptoStateSeen')), findsOneWidget);
        expect(find.byKey(const ValueKey('crypto-seen')), findsOneWidget);
        expect(find.textContaining('41.23 USDT'), findsWidgets);
        expect(find.byKey(const ValueKey('crypto-copy-address')), findsNothing);

        await pumpV2(tester, _view(_vm(_req('detected', received: '41.23')), v2), v2: v2, scaffold: false);
        await tester.pump();
        expect(find.text(tr.tr('cryptoStateDetected')), findsOneWidget);
        expect(find.byKey(const ValueKey('crypto-seen')), findsNothing);
      });

      testWidgets('převod zmizel: zpět čekání s platebními údaji, nic nezamrzne (v2 $v2)', (tester) async {
        final tr = AppTranslations.of('cs');
        final seen = _req('detected', pending: 41.23);
        await pumpV2(tester, _view(_vm(seen), v2), v2: v2, scaffold: false);
        await tester.pump();
        expect(find.byKey(const ValueKey('crypto-seen')), findsOneWidget);
        final back = seen.merge({'status': 'pending', 'pending_crypto': 0, 'confirmations': 0});
        await pumpV2(tester, _view(_vm(back), v2), v2: v2, scaffold: false);
        await tester.pump();
        expect(find.byKey(const ValueKey('crypto-seen')), findsNothing);
        expect(find.text(tr.tr('cryptoStateSeen')), findsNothing);
        expect(find.byKey(const ValueKey('crypto-copy-address')), findsOneWidget);
        expect(find.byKey(const ValueKey('crypto-card')), findsOneWidget);
        final gone = seen.merge({'status': 'expired', 'pending_crypto': 0});
        await pumpV2(tester, _view(_vm(gone), v2), v2: v2, scaffold: false);
        await tester.pump();
        expect(find.text(tr.tr('cryptoStateExpired')), findsOneWidget);
        expect(find.byKey(const ValueKey('crypto-seen')), findsNothing);
      });

      testWidgets('kontrola obsluhou (nové důvody): klidný stav, žádný kód (v2 $v2)', (tester) async {
        final tr = AppTranslations.of('cs');
        for (final reason in ['late_rate', 'late_started', 'source_unavailable']) {
          await pumpV2(tester, _view(_vm(_req('review', reason: reason, received: '41.23')), v2), v2: v2, scaffold: false);
          await tester.pump();
          expect(find.text(tr.tr('cryptoStateReview')), findsOneWidget, reason: reason);
          expect(find.textContaining(reason), findsNothing, reason: reason);
          expect(find.byKey(const ValueKey('crypto-card')), findsNothing, reason: reason);
        }
      });

      for (final lang in kV2Langs) {
        for (final size in kV2Sizes) {
          testWidgets('bez přetečení $lang ${size.width.toInt()} (v2 $v2)', (tester) async {
            for (final r in [_req('detected', pending: 41.23), _req('detected', pending: '0.00012345', received: '41.23'), _req('review', reason: 'late_rate')]) {
              await pumpV2(tester, _view(_vm(r), v2), lang: lang, size: size, v2: v2, scaffold: false);
              await tester.pump();
              await expectCleanFrames(tester);
            }
          });
        }
      }
    }
  });

  group('vratka u rezervace — vypršelý odkaz', () {
    for (final v2 in [true, false]) {
      testWidgets('vypršelý odkaz: řekne to a kam napsat, bez tlačítka (v2 $v2)', (tester) async {
        final tr = AppTranslations.of('cs');
        await pumpV2(tester, _note(), v2: v2, overrides: [cryptoRefundProvider('b1').overrideWith((ref) async => _refund(expired: true))]);
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey('crypto-refund-note')), findsOneWidget);
        expect(find.textContaining(tr.tr('cryptoRefundLinkExpired')), findsOneWidget);
        expect(find.text(tr.tr('cryptoRefundAddress')), findsNothing);
        expect(find.text(tr.tr('cryptoRefundAddressHint')), findsNothing);
      });

      testWidgets('platný odkaz / starší server = dnešní chování (v2 $v2)', (tester) async {
        final tr = AppTranslations.of('cs');
        await pumpV2(tester, _note(), v2: v2, overrides: [cryptoRefundProvider('b1').overrideWith((ref) async => _refund(token: 'abc'))]);
        await tester.pumpAndSettle();
        expect(find.text(tr.tr('cryptoRefundAddress')), findsOneWidget);
        expect(find.textContaining(tr.tr('cryptoRefundLinkExpired')), findsNothing);
      });

      testWidgets('adresa už zadaná: vypršelý odkaz se neřeší (v2 $v2)', (tester) async {
        final tr = AppTranslations.of('cs');
        await pumpV2(tester, _note(), v2: v2, overrides: [cryptoRefundProvider('b1').overrideWith((ref) async => _refund(status: 'ready', expired: true))]);
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey('crypto-refund-note')), findsOneWidget);
        expect(find.textContaining(tr.tr('cryptoRefundLinkExpired')), findsNothing);
        expect(find.text(tr.tr('cryptoRefundAddress')), findsNothing);
      });

      for (final lang in kV2Langs) {
        testWidgets('bez přetečení $lang (v2 $v2)', (tester) async {
          await pumpV2(tester, _note(), lang: lang, v2: v2, overrides: [cryptoRefundProvider('b1').overrideWith((ref) async => _refund(expired: true))]);
          await tester.pumpAndSettle();
          await expectCleanFrames(tester);
          expect(find.textContaining(AppTranslations.of(lang).tr('cryptoRefundLinkExpired')), findsOneWidget);
        });
      }
    }
  });
}
