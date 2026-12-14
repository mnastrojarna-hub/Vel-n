import 'package:flutter/material.dart';

import '../../../core/i18n/i18n_provider.dart';
import '../../../core/theme.dart';
import '../widgets/payment_header_widgets.dart' show PaymentHeader, PaymentCountdown;
import 'crypto_models.dart';
import 'crypto_pay_vm.dart';
import 'crypto_qr.dart';

/// Starý vzhled obrazovky platby kryptoměnou — styl platební obrazovky
/// (`PaymentHeader`, bílé karty, zelené tlačítko). Čistý pohled nad [vm].
class CryptoPayViewOld extends StatelessWidget {
  final CryptoPayVm vm;
  const CryptoPayViewOld({super.key, required this.vm});

  static const _label = TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: MotoGoColors.g400, letterSpacing: 0.5);

  BoxDecoration get _card => BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(MotoGoRadius.card),
        boxShadow: [BoxShadow(color: MotoGoColors.black.withValues(alpha: 0.08), blurRadius: 16)],
      );

  Widget _copyRow(BuildContext context, String label, String value, VoidCallback onCopy, {bool big = false, Key? key}) {
    final tr = t(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label.toUpperCase(), style: _label),
            const SizedBox(height: 2),
            SelectableText(value,
                style: TextStyle(
                    fontSize: big ? 18 : 13,
                    fontWeight: big ? FontWeight.w900 : FontWeight.w700,
                    color: MotoGoColors.black)),
          ]),
        ),
        const SizedBox(width: 8),
        TextButton.icon(
          key: key,
          onPressed: onCopy,
          icon: const Icon(Icons.copy, size: 16),
          label: Text(tr.tr('cryptoCopy')),
        ),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final (title, sub) = cryptoStateTexts(tr, vm);
    final s = vm.state;
    final tone = switch (s) {
      CryptoState.paid => (MotoGoColors.greenPale, MotoGoColors.greenDarker),
      CryptoState.failed || CryptoState.expired || CryptoState.cancelled => (MotoGoColors.redBg, MotoGoColors.red),
      CryptoState.review || CryptoState.detected => (MotoGoColors.amberBg, MotoGoColors.amber),
      _ => (MotoGoColors.greenPale, MotoGoColors.greenDarker),
    };
    return Scaffold(
      backgroundColor: MotoGoColors.bg,
      body: SafeArea(
        child: Column(children: [
          PaymentHeader(onBack: vm.onBack),
          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                if (vm.open && vm.timeLeft.isNotEmpty) ...[
                  PaymentCountdown(timeRemaining: vm.timeLeft),
                  const SizedBox(height: 12),
                ],
                Container(
                  key: const ValueKey('crypto-state'),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(color: tone.$1, borderRadius: BorderRadius.circular(MotoGoRadius.xl)),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(title, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w900, color: tone.$2)),
                    const SizedBox(height: 4),
                    Text(sub, style: const TextStyle(fontSize: 12, height: 1.35, color: MotoGoColors.g600)),
                  ]),
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: _card,
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Text('${vm.title} · ${vm.czkLine}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: MotoGoColors.black)),
                    const SizedBox(height: 4),
                    Text(tr.trArgs('cryptoNetworkLine', {'coin': vm.req.info.name, 'network': vm.network}),
                        style: const TextStyle(fontSize: 12, color: MotoGoColors.g600)),
                    const SizedBox(height: 12),
                    if (vm.showPayData) ...[
                      _copyRow(context, tr.tr('cryptoAmountLabel'), vm.amountLine, vm.onCopyAmount,
                          big: true, key: const ValueKey('crypto-copy-amount')),
                      _copyRow(context, tr.tr('cryptoAddressLabel'), vm.req.address, vm.onCopyAddress,
                          key: const ValueKey('crypto-copy-address')),
                      if (vm.req.qr.isNotEmpty)
                        Center(child: CryptoQr(matrix: vm.req.qr, size: 200, semanticLabel: tr.tr('cryptoQrLabel'))),
                      const SizedBox(height: 12),
                      OutlinedButton.icon(
                        key: const ValueKey('crypto-wallet'),
                        onPressed: vm.onOpenWallet,
                        icon: const Icon(Icons.account_balance_wallet_outlined, size: 18),
                        label: Text(tr.tr('cryptoOpenWallet')),
                      ),
                      const SizedBox(height: 12),
                      Text('⚠️ ${tr.trArgs('cryptoWarnNetwork', {'ticker': vm.ticker, 'network': vm.network})}',
                          style: const TextStyle(fontSize: 12, height: 1.35, fontWeight: FontWeight.w600, color: MotoGoColors.amber)),
                      const SizedBox(height: 6),
                      Text(tr.tr('cryptoWarnFee'), style: const TextStyle(fontSize: 11, height: 1.35, color: MotoGoColors.g500)),
                    ] else ...[
                      if (vm.seenLine(tr) case final String seen)
                        Text(seen,
                            key: const ValueKey('crypto-seen'),
                            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: MotoGoColors.black)),
                      if (vm.req.receivedText != null)
                        Text(tr.trArgs('cryptoReceived', {'amount': '${vm.req.receivedText} ${vm.ticker}'}),
                            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: MotoGoColors.black)),
                    ],
                  ]),
                ),
                const SizedBox(height: 80),
              ]),
            ),
          ),
          Container(
            padding: EdgeInsets.fromLTRB(16, 12, 16, MediaQuery.of(context).padding.bottom + 12),
            decoration: BoxDecoration(color: Colors.white, boxShadow: MotoGoShadows.stickyBar),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              if (vm.showCard) ...[
                OutlinedButton(
                  key: const ValueKey('crypto-card'),
                  onPressed: vm.busy ? null : vm.onCard,
                  style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                  child: Text(tr.tr('cryptoPayCard')),
                ),
                const SizedBox(height: 8),
              ],
              ElevatedButton(
                key: const ValueKey('crypto-later'),
                onPressed: vm.busy ? null : vm.onLater,
                style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
                child: Text(tr.tr(vm.open ? 'cryptoPayLater' : 'close'), textAlign: TextAlign.center),
              ),
            ]),
          ),
        ]),
      ),
    );
  }
}
