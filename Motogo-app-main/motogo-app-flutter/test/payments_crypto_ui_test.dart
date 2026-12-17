// Platba kryptoměnou (K6, appka 5.0.5): volba v platbě jen se zapnutým
// serverem, obrazovka platby v obou vzhledech, všech stavech a jazycích
// bez přetečení.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/features/payment/crypto/crypto_method_row.dart';
import 'package:motogo_app/features/payment/crypto/crypto_models.dart';
import 'package:motogo_app/features/payment/crypto/crypto_pay_view_old.dart';
import 'package:motogo_app/features/payment/crypto/crypto_pay_vm.dart';
import 'package:motogo_app/features/payment/crypto/crypto_provider.dart';
import 'package:motogo_app/features/payment/crypto/v2/crypto_pay_view_v2.dart';

import 'v2/support/v2_harness.dart';

const _on = CryptoOptions(enabled: true, assets: [
  CryptoAsset(code: 'btc', minConfirmations: 2, decimals: 8),
  CryptoAsset(code: 'usdt_trc20', minConfirmations: 19, decimals: 6),
]);

List<String> _qr() => List.generate(25, (y) => List.generate(25, (x) => (x * y + x) % 3 == 0 ? '1' : '0').join());

CryptoRequest _req(CryptoState s) => CryptoRequest.fromJson({
      'request_id': 'r1',
      'asset': 'usdt_erc20',
      'address': '0x52908400098527886E0F7030069857D2E4169EE7',
      'amount_crypto': '41.230000',
      'amount_czk': 990,
      'expires_at': DateTime.now().add(const Duration(hours: 2)).toUtc().toIso8601String(),
      'min_confirmations': 12,
      'confirmations': 4,
      'received_crypto': s == CryptoState.detected ? '41.23' : null,
      'pay_uri': 'ethereum:0x52908400098527886E0F7030069857D2E4169EE7',
      'status': s.name,
      'qr': _qr(),
    })!;

CryptoPayVm _vm(CryptoState s, {List<String>? taps}) => CryptoPayVm(
      req: _req(s),
      title: 'Rezervace',
      timeLeft: '2:59:59',
      holdsBooking: true,
      showCard: true,
      busy: false,
      onCopyAmount: () => taps?.add('amount'),
      onCopyAddress: () => taps?.add('address'),
      onOpenWallet: () => taps?.add('wallet'),
      onCard: () => taps?.add('card'),
      onLater: () => taps?.add('later'),
      onBack: () => taps?.add('back'),
    );

Widget _row(List<CryptoAsset> picked) => Column(children: [
      CryptoMethodRow(amountCzk: 990, onPick: picked.add),
    ]);

void main() {
  setUpAll(loadMontserrat);

  group('volba v platbě', () {
    for (final v2 in [true, false]) {
      testWidgets('vypnuto / chyba / pod minimem = skryto (v2 $v2)', (tester) async {
        for (final ov in [
          cryptoOptionsProvider.overrideWith((ref) async => CryptoOptions.empty),
          cryptoOptionsProvider.overrideWith((ref) async => throw StateError('rpc missing')),
          cryptoOptionsProvider.overrideWith((ref) async => const CryptoOptions(enabled: true, assets: [CryptoAsset(code: 'btc', minConfirmations: 2, decimals: 8)], minCzk: 5000)),
        ]) {
          await pumpV2(tester, _row([]), overrides: [ov], v2: v2);
          await tester.pumpAndSettle();
          expect(find.byKey(const ValueKey('crypto-method-row')), findsNothing);
        }
      });

      testWidgets('zapnuto = řádek, výběr mince (v2 $v2)', (tester) async {
        final picked = <CryptoAsset>[];
        await pumpV2(tester, _row(picked), overrides: [cryptoOptionsProvider.overrideWith((ref) async => _on)], v2: v2);
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey('crypto-method-row')), findsOneWidget);
        await tester.tap(find.byKey(const ValueKey('crypto-method-row')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const ValueKey('crypto-asset-usdt_trc20')));
        await tester.pumpAndSettle();
        expect(picked.single.code, 'usdt_trc20');
      });
    }
  });

  group('obrazovka platby', () {
    Widget view(CryptoPayVm vm, bool v2) => v2 ? CryptoPayViewV2(vm: vm) : CryptoPayViewOld(vm: vm);

    for (final v2 in [true, false]) {
      testWidgets('čekající: údaje, kopírování, peněženka, karta (v2 $v2)', (tester) async {
        final taps = <String>[];
        await pumpV2(tester, view(_vm(CryptoState.pending, taps: taps), v2), v2: v2, scaffold: false);
        await tester.pump();
        expect(find.textContaining('0x52908400098527886E0F7030069857D2E4169EE7'), findsWidgets);
        for (final k in ['crypto-copy-amount', 'crypto-copy-address', 'crypto-wallet', 'crypto-card']) {
          final f = find.byKey(ValueKey(k));
          await tester.ensureVisible(f);
          await tester.tap(f);
          await tester.pump();
        }
        expect(taps, ['amount', 'address', 'wallet', 'card']);
      });

      testWidgets('po zaplacení / vypršení bez platebních údajů (v2 $v2)', (tester) async {
        for (final s in [CryptoState.detected, CryptoState.paid, CryptoState.expired, CryptoState.failed]) {
          await pumpV2(tester, view(_vm(s), v2), v2: v2, scaffold: false);
          await tester.pump();
          expect(find.byKey(const ValueKey('crypto-copy-address')), findsNothing, reason: '$s');
          expect(find.byKey(const ValueKey('crypto-state')), findsWidgets, reason: '$s');
        }
      });

      for (final lang in kV2Langs) {
        for (final size in kV2Sizes) {
          testWidgets('bez přetečení $lang ${size.width.toInt()} (v2 $v2)', (tester) async {
            for (final s in [CryptoState.pending, CryptoState.detected, CryptoState.expired, CryptoState.review]) {
              await pumpV2(tester, view(_vm(s), v2), lang: lang, size: size, v2: v2, scaffold: false);
              await tester.pump();
              await expectCleanFrames(tester);
            }
          });
        }
      }
    }
  });
}
