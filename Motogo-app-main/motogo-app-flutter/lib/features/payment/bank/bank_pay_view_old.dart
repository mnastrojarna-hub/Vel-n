import 'package:flutter/material.dart';

import '../../../core/i18n/i18n_provider.dart';
import '../../../core/theme.dart';
import '../crypto/crypto_qr.dart';
import 'bank_qr_share.dart';
import '../widgets/payment_header_widgets.dart' show PaymentHeader, PaymentCountdown;
import 'bank_models.dart';
import 'bank_pay_vm.dart';

/// Starý vzhled obrazovky platby převodem — styl platební obrazovky
/// (`PaymentHeader`, bílé karty, zelené tlačítko). Čistý pohled nad [vm].
class BankPayViewOld extends StatelessWidget {
  final BankPayVm vm;
  const BankPayViewOld({super.key, required this.vm});

  static const _label = TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: MotoGoColors.g400, letterSpacing: 0.5);

  BoxDecoration get _card => BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(MotoGoRadius.card),
        boxShadow: [BoxShadow(color: MotoGoColors.black.withValues(alpha: 0.08), blurRadius: 16)],
      );

  Widget _copyRow(AppTranslations tr, (String, String, String) r, {bool big = false}) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(r.$1.toUpperCase(), style: _label),
              const SizedBox(height: 2),
              SelectableText(r.$2,
                  style: TextStyle(
                      fontSize: big ? 18 : 13, fontWeight: big ? FontWeight.w900 : FontWeight.w700, color: MotoGoColors.black)),
            ]),
          ),
          const SizedBox(width: 8),
          TextButton.icon(
            key: ValueKey(r.$3),
            onPressed: () => vm.onCopy(vm.copyValue(r.$3, r.$2)),
            icon: const Icon(Icons.copy, size: 16),
            label: Text(tr.tr('cryptoCopy')),
          ),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final (title, sub) = bankStateTexts(tr, vm);
    final tone = switch (vm.state) {
      BankState.expired || BankState.cancelled => (MotoGoColors.redBg, MotoGoColors.red),
      _ => (MotoGoColors.greenPale, MotoGoColors.greenDarker),
    };
    final rows = vm.rows(tr);
    final deadline = vm.deadlineLine(tr);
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
                  key: const ValueKey('bank-state'),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(color: tone.$1, borderRadius: BorderRadius.circular(MotoGoRadius.xl)),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(title, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w900, color: tone.$2)),
                    const SizedBox(height: 4),
                    Text(sub, style: const TextStyle(fontSize: 12, height: 1.35, color: MotoGoColors.g600)),
                  ]),
                ),
                if (vm.showPayData) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: _card,
                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                      Text('${tr.tr('bankPayTitle')} · ${vm.title}',
                          style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: MotoGoColors.black)),
                      const SizedBox(height: 12),
                      if (vm.req.qr.isNotEmpty) ...[
                        Center(child: CryptoQr(matrix: vm.req.qr, size: 200, semanticLabel: tr.tr('bankQrLabel'))),
                        const SizedBox(height: 6),
                        Text(tr.tr('bankQrLabel'),
                            textAlign: TextAlign.center, style: const TextStyle(fontSize: 11, color: MotoGoColors.g500)),
                        BankShareQrButton(vm: vm),
                        const SizedBox(height: 4),
                      ],
                      for (var i = 0; i < rows.length; i++) _copyRow(tr, rows[i], big: i == 0),
                      if (deadline != null)
                        Text(deadline,
                            key: const ValueKey('bank-deadline'),
                            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: MotoGoColors.black)),
                      const SizedBox(height: 10),
                      Text('⏱️ ${tr.tr('bankSlowNote')}',
                          style: const TextStyle(fontSize: 11, height: 1.35, color: MotoGoColors.g500)),
                    ]),
                  ),
                ],
                if (vm.open)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: TextButton(
                      key: ValueKey(vm.holdsBooking ? 'bank-cancel-booking' : 'bank-cancel'),
                      onPressed: vm.busy ? null : vm.onCancel,
                      child: Text(tr.tr(vm.holdsBooking ? 'bankCancelBooking' : 'bankCancelRequest'),
                          style: const TextStyle(color: MotoGoColors.red, fontWeight: FontWeight.w700)),
                    ),
                  ),
                const SizedBox(height: 80),
              ]),
            ),
          ),
          Container(
            padding: EdgeInsets.fromLTRB(16, 12, 16, MediaQuery.of(context).padding.bottom + 12),
            decoration: BoxDecoration(color: Colors.white, boxShadow: MotoGoShadows.stickyBar),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              if (vm.showRenew) ...[
                ElevatedButton(
                  key: const ValueKey('bank-renew'),
                  onPressed: vm.busy ? null : vm.onRenew,
                  style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
                  child: Text(tr.tr(vm.holdsBooking ? 'bankNewBooking' : 'bankRenew'), textAlign: TextAlign.center),
                ),
                const SizedBox(height: 8),
              ],
              if (vm.showOther) ...[
                OutlinedButton(
                  key: const ValueKey('bank-other'),
                  onPressed: vm.busy ? null : vm.onOther,
                  style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                  child: Text(tr.tr('bankPayOther')),
                ),
                const SizedBox(height: 8),
              ],
              if (vm.showRenew)
                OutlinedButton(
                  key: const ValueKey('bank-later'),
                  onPressed: vm.busy ? null : vm.onLater,
                  style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                  child: Text(tr.tr('close')),
                )
              else
                ElevatedButton(
                  key: const ValueKey('bank-later'),
                  onPressed: vm.busy ? null : vm.onLater,
                  style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
                  child: Text(tr.tr(vm.open ? 'bankLater' : 'close'), textAlign: TextAlign.center),
                ),
            ]),
          ),
        ]),
      ),
    );
  }
}
