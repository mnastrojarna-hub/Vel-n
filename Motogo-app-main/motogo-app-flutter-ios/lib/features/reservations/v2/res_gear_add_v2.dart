import 'package:flutter/material.dart';

import '../../../core/i18n/i18n_provider.dart';
import '../../../core/v2/icons/mg_icon.dart';
import '../../../core/v2/motion/mg_anim.dart';
import '../../../core/v2/states/mg_tone.dart';
import '../../../core/v2/tokens/mg_colors.dart';
import '../../../core/v2/tokens/mg_type.dart';
import '../../../core/v2/widgets/mg_cta.dart';
import '../../../core/v2/widgets/mg_surfaces.dart';
import '../gear/gear_add_view.dart';
import '../gear/gear_note.dart';
import 'res_gear_sizes_v2.dart';

/// v2 sekce „Přidat kus“ výpůjčky výbavy (stav a akce drží
/// `GearAddSection`): druh → velikost (nedostupná přeškrtnutá, důvod slovy)
/// → cena ze serveru → jedno CTA. Stejný obsah a akce jako starý vzhled.
class ResGearAddV2 extends StatelessWidget {
  final GearAddData data;
  final GearAddActions actions;
  const ResGearAddV2({super.key, required this.data, required this.actions});

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final d = data;
    final small = MgType.small.copyWith(color: MgColors.lead);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
      child: MgCard(
        key: const ValueKey('gear-add'),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(tr.tr('gearAddTitle'), style: MgType.title.copyWith(color: MgColors.ink)),
          const SizedBox(height: 4),
          Text(tr.tr('gearAddIntro'), style: small),
          const SizedBox(height: 12),
          if (d.done != null) GearNoteBox(key: const ValueKey('gear-add-done'), tone: MgTone.ok, text: d.done!),
          if (d.error != null) GearNoteBox(key: const ValueKey('gear-add-error'), tone: MgTone.err, text: d.error!),
          for (final k in d.kinds)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: _KindRow(
                key: ValueKey('gear-add-kind-${k.key}'),
                data: k,
                onTap: d.busy ? null : () => actions.onPickKind(k.key),
              ),
            ),
          if (d.kinds.isNotEmpty && d.pickLabel == null)
            Text(tr.tr('gearAddPickKind'), style: MgType.small.copyWith(color: MgColors.meta, fontWeight: FontWeight.w700)),
          if (d.pickLabel != null && d.sizes.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(d.pickLabel!, style: MgType.body.copyWith(fontWeight: FontWeight.w800, color: MgColors.ink)),
            const SizedBox(height: 8),
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final s in d.sizes)
                ResGearSizeChipV2(
                  key: ValueKey('gear-add-size-${s.size}'),
                  label: s.size,
                  selected: s.selected,
                  soldOut: !s.available,
                  soldOutLabel: s.why ?? '',
                  onTap: d.busy ? null : () => actions.onPickSize(s.size),
                ),
            ]),
            for (final w in d.why)
              Padding(
                key: ValueKey('gear-add-why-$w'),
                padding: const EdgeInsets.only(top: 8),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Padding(padding: EdgeInsets.only(top: 1), child: MgIcon(MgIcons.info, size: 16, color: MgColors.meta)),
                  const SizedBox(width: 6),
                  Expanded(child: Text(w, style: MgType.small.copyWith(color: MgColors.meta))),
                ]),
              ),
            if (!d.sizePicked) ...[
              const SizedBox(height: 10),
              Text(tr.tr(d.noSize ? 'gearAddNoSize' : 'gearAddPickSize'), style: MgType.small.copyWith(color: MgColors.meta, fontWeight: FontWeight.w700)),
            ],
          ],
          if (d.loading)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 12),
              child: Center(child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: MgColors.link))),
            ),
          if (d.rows.isNotEmpty) ...[
            const SizedBox(height: 8),
            Column(key: const ValueKey('gear-add-quote'), children: [
              for (final r in d.rows)
                Container(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: MgColors.line))),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Expanded(child: Text(r.$1, style: MgType.small.copyWith(color: MgColors.body2))),
                    const SizedBox(width: 12),
                    Text(r.$2, style: MgType.tab(MgType.small.copyWith(fontWeight: FontWeight.w800, color: MgColors.ink))),
                  ]),
                ),
            ]),
            const SizedBox(height: 8),
            for (final n in d.notes) Text(n, style: small),
          ],
          if (d.cta != null) ...[
            const SizedBox(height: 12),
            MgCta(
              key: const ValueKey('gear-add-cta'),
              label: d.ctaShort ?? d.cta!,
              price: d.ctaPrice,
              size: MgCtaSize.sm48,
              showMarks: false,
              leadingIcon: MgIcons.plus,
              enabled: !d.busy,
              busy: d.busy,
              semanticLabel: d.cta,
              onTap: actions.onConfirm,
            ),
          ],
        ]),
      ),
    );
  }
}

/// Řádek druhu: ikona, název, cena za den; vybraný = zelený rámeček + fajfka.
class _KindRow extends StatelessWidget {
  final GearAddKindData data;
  final VoidCallback? onTap;
  const _KindRow({super.key, required this.data, this.onTap});

  @override
  Widget build(BuildContext context) {
    final k = data;
    return Semantics(
      button: true,
      selected: k.selected,
      label: '${k.label}, ${k.price}',
      excludeSemantics: true,
      child: MgPress(
        onTap: onTap,
        child: Container(
          constraints: const BoxConstraints(minHeight: 48),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: BoxDecoration(
            color: k.selected ? MgColors.tintOk : MgColors.well,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: k.selected ? MgColors.link : MgColors.line, width: k.selected ? 1.5 : 1),
          ),
          child: Row(children: [
            MgIcon(ResGearSizesV2.gearIcon(k.key), size: 18, color: MgColors.link),
            const SizedBox(width: 10),
            Expanded(child: Text(k.label, style: MgType.body.copyWith(fontWeight: FontWeight.w700, color: MgColors.ink))),
            const SizedBox(width: 8),
            Flexible(
              child: Text(
                k.price,
                textAlign: TextAlign.end,
                style: MgType.tab(MgType.small.copyWith(fontWeight: FontWeight.w800, color: MgColors.link)),
              ),
            ),
            if (k.selected) ...[
              const SizedBox(width: 8),
              const MgIcon(MgIcons.checkCircle, size: 18, color: MgColors.link),
            ],
          ]),
        ),
      ),
    );
  }
}
