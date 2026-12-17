import 'package:flutter/material.dart';

import '../../../../core/i18n/i18n_provider.dart';
import '../../../../core/v2/chrome/mg_dock.dart';
import '../../../../core/v2/chrome/mg_page.dart';
import '../../../../core/v2/icons/mg_icons.dart';
import '../../../../core/v2/states/mg_state_banner.dart';
import '../../../../core/v2/states/mg_tone.dart';
import '../../../../core/v2/tokens/mg_colors.dart';
import '../../../../core/v2/tokens/mg_space.dart';
import '../../../../core/v2/tokens/mg_type.dart';
import '../../../../core/v2/widgets/mg_buttons.dart';
import '../../v2/countdown_chip_v2.dart';
import '../../v2/pay_header_v2.dart';
import '../../v2/pay_parts_v2.dart';
import '../crypto_models.dart';
import '../crypto_pay_vm.dart';
import '../crypto_qr.dart';

/// v2 vzhled obrazovky platby kryptoměnou (styl platby v2: tmavé hero
/// s odpočtem, bílé karty, světlý dock). Čistý pohled nad [vm].
class CryptoPayViewV2 extends StatelessWidget {
  final CryptoPayVm vm;
  const CryptoPayViewV2({super.key, required this.vm});

  MgTone get _tone => switch (vm.state) {
        CryptoState.paid => MgTone.ok,
        CryptoState.detected => MgTone.pending,
        CryptoState.review => MgTone.warn,
        CryptoState.failed || CryptoState.expired || CryptoState.cancelled => MgTone.err,
        _ => MgTone.info,
      };

  Widget _copyRow(AppTranslations tr, String key, String label, String value, VoidCallback onCopy, {bool big = false}) =>
      Padding(
        padding: const EdgeInsets.only(bottom: MgSpace.s12),
        child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              PayEyebrowV2(label),
              const SizedBox(height: 4),
              SelectableText(value,
                  style: (big ? MgType.title : MgType.body).copyWith(
                      color: MgColors.ink, fontWeight: big ? FontWeight.w900 : FontWeight.w700)),
            ]),
          ),
          const SizedBox(width: MgSpace.s8),
          MgBtnText(key: ValueKey(key), label: tr.tr('cryptoCopy'), icon: MgIcons.copy, onTap: onCopy),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final (title, sub) = cryptoStateTexts(tr, vm);
    final chip = vm.open && vm.timeLeft.isNotEmpty
        ? PayCountdownChipV2(
            time: vm.timeLeft,
            expired: false,
            processing: false,
            warn: false,
            holdNote: vm.holdsBooking,
          )
        : null;
    final header = PayHeaderV2(
      title: tr.tr('cryptoPayTitle'),
      sub: [vm.title, if (vm.czkLine.isNotEmpty) vm.czkLine].join(' · '),
      onBack: vm.onBack,
      chip: chip,
      rank: false,
    );
    final card = PayCardV2(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        PayEyebrowV2(tr.trArgs('cryptoNetworkLine', {'coin': vm.req.info.name, 'network': vm.network})),
        const SizedBox(height: MgSpace.s12),
        if (vm.showPayData) ...[
          _copyRow(tr, 'crypto-copy-amount', tr.tr('cryptoAmountLabel'), vm.amountLine, vm.onCopyAmount, big: true),
          _copyRow(tr, 'crypto-copy-address', tr.tr('cryptoAddressLabel'), vm.req.address, vm.onCopyAddress),
          if (vm.req.qr.isNotEmpty)
            Center(child: CryptoQr(matrix: vm.req.qr, size: 200, semanticLabel: tr.tr('cryptoQrLabel'))),
          const SizedBox(height: MgSpace.s12),
          MgBtnGhostLight(
            key: const ValueKey('crypto-wallet'),
            label: tr.tr('cryptoOpenWallet'),
            icon: MgIcons.external,
            onTap: vm.onOpenWallet,
          ),
        ] else ...[
          if (vm.seenLine(tr) case final String seen)
            Text(seen,
                key: const ValueKey('crypto-seen'),
                style: MgType.body.copyWith(color: MgColors.ink, fontWeight: FontWeight.w700)),
          if (vm.req.receivedText != null)
            Text(tr.trArgs('cryptoReceived', {'amount': '${vm.req.receivedText} ${vm.ticker}'}),
                style: MgType.body.copyWith(color: MgColors.ink, fontWeight: FontWeight.w700)),
        ],
      ]),
    );
    final sections = <Widget>[
      Padding(
        padding: const EdgeInsets.fromLTRB(MgSpace.gutter, 0, MgSpace.gutter, MgSpace.s12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          MgStateBanner(key: const ValueKey('crypto-state'), tone: _tone, title: title, text: sub),
          const SizedBox(height: MgSpace.s12),
          card,
          if (vm.showPayData) ...[
            const SizedBox(height: MgSpace.s12),
            MgStateBanner(
              tone: MgTone.warn,
              icon: MgIcons.warn,
              title: tr.trArgs('cryptoWarnNetwork', {'ticker': vm.ticker, 'network': vm.network}),
              text: tr.tr('cryptoWarnFee'),
            ),
          ],
        ]),
      ),
    ];
    final dock = MgDock(
      light: true,
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        if (vm.showCard) ...[
          MgBtnGhostLight(
            key: const ValueKey('crypto-card'),
            label: tr.tr('cryptoPayCard'),
            icon: MgIcons.card,
            busy: vm.busy,
            onTap: vm.busy ? null : vm.onCard,
          ),
          const SizedBox(height: MgSpace.s8),
        ],
        MgBtnInk(
          key: const ValueKey('crypto-later'),
          label: tr.tr(vm.open ? 'cryptoPayLater' : 'close'),
          onTap: vm.busy ? null : vm.onLater,
        ),
      ]),
    );
    return MgPage(
      header: header,
      overscrollColor: MgColors.night,
      sections: sections,
      dock: dock,
      pinnedBack: vm.onBack,
      pinnedTitle: tr.tr('cryptoPayTitle'),
    );
  }
}
