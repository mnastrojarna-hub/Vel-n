import 'package:flutter/material.dart';

import '../../../core/i18n/i18n_provider.dart';
import '../../../core/theme.dart';
import '../../../core/v2/states/mg_tone.dart';
import '../widgets/res_detail_button.dart';
import '../widgets/res_detail_card.dart';
import 'gear_note.dart';
import 'gear_old_tile.dart';

/// Data a akce sekce „Přidat kus“ v úpravě výpůjčky výbavy — stav drží
/// `GearAddSection`, vzhled kreslí [GearAddOldView] / `ResGearAddV2`.
/// Texty i čísla jsou hotové (server + překlad), pohled nic nepočítá.

class GearAddKindData {
  final String key;
  final String label;
  /// „+150 Kč / den“ nebo „bez doplatku“.
  final String price;
  final bool selected;
  const GearAddKindData({required this.key, required this.label, required this.price, this.selected = false});
}

class GearAddSizeData {
  final String size;
  final bool available;
  final bool selected;
  /// Proč nejde vybrat (jen u nedostupné).
  final String? why;
  const GearAddSizeData({required this.size, this.available = true, this.selected = false, this.why});
}

class GearAddData {
  final String? done;
  final String? error;
  final List<GearAddKindData> kinds;
  /// Název vybraného druhu (null = nevybráno).
  final String? pickLabel;
  /// Velikosti vybraného druhu (prázdné = druh bez velikostí).
  final List<GearAddSizeData> sizes;
  /// Důvody nedostupných velikostí vypsané slovy (dotyk nemá nápovědu).
  final List<String> why;
  final bool sizePicked;
  /// Vybraný druh teď nemá žádnou volnou velikost.
  final bool noSize;
  /// Cena se počítá na serveru.
  final bool loading;
  /// Náhled ceny před potvrzením (prázdné = zatím žádný).
  final List<(String, String)> rows;
  final List<String> notes;
  /// Potvrzení: celý popisek (starý vzhled) a krátký + částka (v2).
  final String? cta;
  final String? ctaShort;
  final String? ctaPrice;
  final bool busy;

  const GearAddData({
    this.done,
    this.error,
    this.kinds = const [],
    this.pickLabel,
    this.sizes = const [],
    this.why = const [],
    this.sizePicked = false,
    this.noSize = false,
    this.loading = false,
    this.rows = const [],
    this.notes = const [],
    this.cta,
    this.ctaShort,
    this.ctaPrice,
    this.busy = false,
  });
}

class GearAddActions {
  final ValueChanged<String> onPickKind;
  final ValueChanged<String> onPickSize;
  final VoidCallback onConfirm;
  const GearAddActions({required this.onPickKind, required this.onPickSize, required this.onConfirm});
}

/// Starý vzhled: bílá karta jako „Změnit velikosti“ / „Odebrat kus“.
class GearAddOldView extends StatelessWidget {
  final GearAddData data;
  final GearAddActions actions;
  const GearAddOldView({super.key, required this.data, required this.actions});

  static const _h = TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: MotoGoColors.black);
  static const _p = TextStyle(fontSize: 12, color: MotoGoColors.g600, height: 1.4);
  static const _b = TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: MotoGoColors.black);

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final d = data;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: ResDetailCard(key: const ValueKey('gear-add'), children: [
        Text(tr.tr('gearAddTitle'), style: _h),
        const SizedBox(height: 4),
        Text(tr.tr('gearAddIntro'), style: _p),
        const SizedBox(height: 10),
        if (d.done != null) GearNoteBox(key: const ValueKey('gear-add-done'), tone: MgTone.ok, text: d.done!),
        if (d.error != null) GearNoteBox(key: const ValueKey('gear-add-error'), tone: MgTone.err, text: d.error!),
        if (d.kinds.isNotEmpty) ...[
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final k in d.kinds)
              GearOldTile(
                key: ValueKey('gear-add-kind-${k.key}'),
                label: '${k.label} · ${k.price}',
                selected: k.selected,
                onTap: d.busy ? null : () => actions.onPickKind(k.key),
              ),
          ]),
          const SizedBox(height: 10),
          if (d.pickLabel == null) Text(tr.tr('gearAddPickKind'), style: _p),
        ],
        if (d.pickLabel != null && d.sizes.isNotEmpty) ...[
          Text(d.pickLabel!, style: _b),
          const SizedBox(height: 6),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final s in d.sizes)
              GearOldTile(
                key: ValueKey('gear-add-size-${s.size}'),
                label: s.size,
                selected: s.selected,
                enabled: s.available,
                tooltip: s.why,
                onTap: d.busy ? null : () => actions.onPickSize(s.size),
              ),
          ]),
          const SizedBox(height: 8),
          for (final w in d.why) Text('ⓘ $w', key: ValueKey('gear-add-why-$w'), style: _p),
          if (!d.sizePicked) Text(tr.tr(d.noSize ? 'gearAddNoSize' : 'gearAddPickSize'), style: _p),
        ],
        if (d.loading)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 8),
            child: Center(child: SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))),
          ),
        if (d.rows.isNotEmpty) ...[
          const SizedBox(height: 8),
          Column(key: const ValueKey('gear-add-quote'), children: [
            for (final r in d.rows)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Expanded(child: Text(r.$1, style: _p)),
                  const SizedBox(width: 12),
                  Text(r.$2, style: _b),
                ]),
              ),
          ]),
          const SizedBox(height: 6),
          for (final n in d.notes) Text(n, style: _p),
        ],
        if (d.cta != null) ...[
          const SizedBox(height: 10),
          // Dlouhý popisek s částkou (de / uk na 320 dp) se zmenší, nepřeteče.
          LayoutBuilder(
            builder: (_, c) => FittedBox(
              fit: BoxFit.scaleDown,
              child: ConstrainedBox(
                constraints: BoxConstraints(minWidth: c.maxWidth),
                child: ResDetailButton.primary(
                  key: const ValueKey('gear-add-cta'),
                  emoji: '➕',
                  label: d.cta!,
                  onTap: d.busy ? () {} : actions.onConfirm,
                ),
              ),
            ),
          ),
        ],
      ]),
    );
  }
}
