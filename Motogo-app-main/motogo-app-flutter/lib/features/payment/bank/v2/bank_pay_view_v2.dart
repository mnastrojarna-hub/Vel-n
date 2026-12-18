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
import '../../crypto/crypto_qr.dart';
import '../bank_qr_share.dart';
import '../../v2/countdown_chip_v2.dart';
import '../../v2/pay_header_v2.dart';
import '../../v2/pay_parts_v2.dart';
import '../bank_models.dart';
import '../bank_pay_vm.dart';

/// v2 vzhled obrazovky platby převodem (styl platby v2: tmavé hero
/// s odpočtem, bílé karty, světlý dock). Čistý pohled nad [vm].
class BankPayViewV2 extends StatelessWidget {
  final BankPayVm vm;
  const BankPayViewV2({super.key, required this.vm});

  MgTone get _tone => switch (vm.state) {
        BankState.paid => MgTone.ok,
        BankState.expired || BankState.cancelled => MgTone.err,
        _ => MgTone.info,
      };

  Widget _copyRow(AppTranslations tr, (String, String, String) r, {bool big = false}) => Padding(
        padding: const EdgeInsets.only(bottom: MgSpace.s12),
        child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              PayEyebrowV2(r.$1),
              const SizedBox(height: 4),
              SelectableText(r.$2,
                  style: (big ? MgType.title : MgType.body)
                      .copyWith(color: MgColors.ink, fontWeight: big ? FontWeight.w900 : FontWeight.w700)),
            ]),
          ),
          const SizedBox(width: MgSpace.s8),
          MgBtnText(
              key: ValueKey(r.$3),
              label: tr.tr('cryptoCopy'),
              icon: MgIcons.copy,
              onTap: () => vm.onCopy(vm.copyValue(r.$3, r.$2))),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final (title, sub) = bankStateTexts(tr, vm);
    final chip = vm.open && vm.timeLeft.isNotEmpty
        ? PayCountdownChipV2(time: vm.timeLeft, expired: false, processing: false, warn: false, holdNote: vm.holdsBooking)
        : null;
    final header = PayHeaderV2(
      title: tr.tr('bankPayTitle'),
      sub: [vm.title, vm.amountLine].join(' · '),
      onBack: vm.onBack,
      chip: chip,
      rank: false,
    );
    final rows = vm.rows(tr);
    final deadline = vm.deadlineLine(tr);
    final card = PayCardV2(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (vm.req.qr.isNotEmpty) ...[
          Center(child: CryptoQr(matrix: vm.req.qr, size: 200, semanticLabel: tr.tr('bankQrLabel'))),
          const SizedBox(height: MgSpace.s8),
          Text(tr.tr('bankQrLabel'),
              textAlign: TextAlign.center, style: MgType.small.copyWith(color: MgColors.meta)),
          BankShareQrButton(vm: vm),
          const SizedBox(height: MgSpace.s8),
        ],
        for (var i = 0; i < rows.length; i++) _copyRow(tr, rows[i], big: i == 0),
        if (deadline != null)
          Text(deadline,
              key: const ValueKey('bank-deadline'),
              style: MgType.body.copyWith(color: MgColors.ink, fontWeight: FontWeight.w800)),
      ]),
    );
    final sections = <Widget>[
      Padding(
        padding: const EdgeInsets.fromLTRB(MgSpace.gutter, 0, MgSpace.gutter, MgSpace.s12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          MgStateBanner(key: const ValueKey('bank-state'), tone: _tone, title: title, text: sub),
          if (vm.showPayData) ...[
            const SizedBox(height: MgSpace.s12),
            card,
            const SizedBox(height: MgSpace.s12),
            MgStateBanner(tone: MgTone.warn, icon: MgIcons.clock, title: tr.tr('bankSlowTitle'), text: tr.tr('bankSlowNote')),
          ],
          if (vm.open) ...[
            const SizedBox(height: MgSpace.s8),
            Center(
              child: MgBtnText(
                key: ValueKey(vm.holdsBooking ? 'bank-cancel-booking' : 'bank-cancel'),
                label: tr.tr(vm.holdsBooking ? 'bankCancelBooking' : 'bankCancelRequest'),
                icon: MgIcons.close,
                color: MgColors.err,
                onTap: vm.busy ? null : vm.onCancel,
              ),
            ),
          ],
        ]),
      ),
    ];
    final dock = MgDock(
      light: true,
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        if (vm.showRenew) ...[
          MgBtnInk(
            key: const ValueKey('bank-renew'),
            label: tr.tr(vm.holdsBooking ? 'bankNewBooking' : 'bankRenew'),
            icon: MgIcons.refresh,
            busy: vm.busy,
            onTap: vm.busy ? null : vm.onRenew,
          ),
          const SizedBox(height: MgSpace.s8),
        ],
        if (vm.showOther) ...[
          MgBtnGhostLight(
            key: const ValueKey('bank-other'),
            label: tr.tr('bankPayOther'),
            icon: MgIcons.card,
            busy: vm.busy && !vm.showRenew,
            onTap: vm.busy ? null : vm.onOther,
          ),
          const SizedBox(height: MgSpace.s8),
        ],
        if (vm.showRenew)
          MgBtnGhostLight(key: const ValueKey('bank-later'), label: tr.tr('close'), onTap: vm.busy ? null : vm.onLater)
        else
          MgBtnInk(
            key: const ValueKey('bank-later'),
            label: tr.tr(vm.open ? 'bankLater' : 'close'),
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
      pinnedTitle: tr.tr('bankPayTitle'),
    );
  }
}
