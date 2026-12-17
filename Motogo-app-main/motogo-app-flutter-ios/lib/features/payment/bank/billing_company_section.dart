import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../core/i18n/i18n_provider.dart';
import '../../../core/theme.dart';
import '../../../core/v2/flag/v2_scope.dart';
import '../../../core/v2/tokens/mg_colors.dart';
import '../../../core/v2/tokens/mg_space.dart';
import '../../../core/v2/tokens/mg_type.dart';
import '../../../core/v2/widgets/mg_buttons.dart';
import '../../../core/v2/widgets/mg_inputs.dart';
import '../../auth/widgets/toast_helper.dart';
import '../../booking/booking_ui_helpers.dart' show bookingCheckbox;
import '../v2/pay_parts_v2.dart' show PayCardV2;
import 'billing_company.dart';

/// „Fakturovat na firmu“ (název, IČO, DIČ, adresa) — oba vzhledy. Ukazuje
/// ji volající, jen když server volbu pro daný nákup nabízí
/// (`PayCaps.companyFor` / nabídka předplatného). [note] = věta pod
/// volbou (předplatné: smlouva zůstává na jméno). [onSave] = samostatné
/// tlačítko „Uložit“ (Moje předplatné — mimo platbu).
class BillingCompanySection extends StatefulWidget {
  final BillingCompanyCtrl ctrl;
  final String? note;
  final VoidCallback? onSave;
  const BillingCompanySection({super.key, required this.ctrl, this.note, this.onSave});

  @override
  State<BillingCompanySection> createState() => _BillingCompanySectionState();
}

class _BillingCompanySectionState extends State<BillingCompanySection> {
  @override
  void initState() {
    super.initState();
    widget.ctrl.ensureLoaded();
  }

  Widget _field(BuildContext context, bool v2, String key, TextEditingController c, String label, {int max = 200}) {
    final deco = v2
        ? mgInputDecoration(context, label: label)
        : InputDecoration(
            labelText: label,
            isDense: true,
            filled: true,
            fillColor: MotoGoColors.g100,
            labelStyle: const TextStyle(fontSize: 12, color: MotoGoColors.g500),
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
          );
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: TextField(
        key: ValueKey(key),
        controller: c,
        inputFormatters: [LengthLimitingTextInputFormatter(max)],
        style: v2 ? MgType.body.copyWith(color: MgColors.ink) : const TextStyle(fontSize: 13, color: MotoGoColors.black),
        decoration: deco,
        onChanged: (_) => widget.ctrl.edited(),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final v2 = MgV2.on(context);
    final c = widget.ctrl;
    return ListenableBuilder(
      listenable: c,
      builder: (context, _) {
        final err = c.error;
        final children = <Widget>[
          if (v2)
            MgCheckRow(key: const ValueKey('bc-on'), value: c.on, onChanged: c.busy ? null : c.toggle, label: tr.tr('bcToggle'))
          else
            KeyedSubtree(key: const ValueKey('bc-on'), child: bookingCheckbox(tr.tr('bcToggle'), c.on, c.toggle)),
          if (widget.note case final String n)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(n,
                  key: const ValueKey('bc-note'),
                  style: v2 ? MgType.small.copyWith(color: MgColors.meta) : const TextStyle(fontSize: 11, color: MotoGoColors.g500)),
            ),
          if (c.on) ...[
            const SizedBox(height: 10),
            _field(context, v2, 'bc-name', c.name, tr.tr('groCompany')),
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(child: _field(context, v2, 'bc-ico', c.ico, tr.tr('groIco'), max: 20)),
              const SizedBox(width: 8),
              Expanded(child: _field(context, v2, 'bc-dic', c.dic, tr.tr('groDic'), max: 20)),
            ]),
            _field(context, v2, 'bc-address', c.address, tr.tr('bcAddress'), max: 300),
            Text(tr.tr('bcHint'),
                style: v2 ? MgType.small.copyWith(color: MgColors.meta) : const TextStyle(fontSize: 11, color: MotoGoColors.g500)),
          ],
          if (err != null)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(tr.tr(err),
                  key: const ValueKey('bc-error'),
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: v2 ? MgColors.err : MotoGoColors.red)),
            ),
          if (widget.onSave != null) ...[
            const SizedBox(height: 10),
            v2
                ? MgBtnGhostLight(key: const ValueKey('bc-save'), label: tr.tr('bcSave'), busy: c.busy, onTap: c.busy ? null : widget.onSave)
                : OutlinedButton(key: const ValueKey('bc-save'), onPressed: c.busy ? null : widget.onSave, child: Text(tr.tr('bcSave'))),
          ],
        ];
        final col = Column(key: const ValueKey('bc-section'), crossAxisAlignment: CrossAxisAlignment.stretch, children: children);
        if (v2) return Padding(padding: const EdgeInsets.only(top: MgSpace.s12), child: PayCardV2(child: col));
        return Container(
          margin: const EdgeInsets.only(top: 8),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(MotoGoTheme.radiusSm),
            border: Border.all(color: MotoGoColors.g200, width: 2),
          ),
          child: col,
        );
      },
    );
  }
}

/// Moje předplatné: uložit / smazat údaje mimo platbu (toast podle výsledku).
Future<void> saveBillingCompany(BuildContext context, BillingCompanyCtrl c) async {
  final ok = await c.commit(context);
  if (!context.mounted || !ok) return;
  showMotoGoToast(context, icon: '✓', title: t(context).tr('bcSaved'));
}
