import 'package:flutter/material.dart';

import '../../core/theme.dart';
import '../../core/v2/chrome/mg_app_bar.dart';
import '../../core/v2/chrome/mg_dock.dart';
import '../../core/v2/chrome/mg_page.dart';
import '../../core/v2/flag/v2_scope.dart';
import '../../core/v2/rank/rank_tokens.dart';
import '../../core/v2/tokens/mg_colors.dart';
import '../../core/v2/tokens/mg_space.dart';
import '../../core/v2/tokens/mg_type.dart';
import '../../core/v2/widgets/mg_buttons.dart';
import '../../core/v2/widgets/mg_cta.dart';
import '../../core/v2/widgets/mg_surfaces.dart';

// Stavebnice obrazovek předplatného v OBOU vzhledech (v2 = tokeny MgColors /
// MgType / MgCard / MgCta; starý = MotoGoColors / Material). Logika obrazovek
// je jedna, liší se jen vzhled — jako u ostatních obrazovek appky.

/// Stránka: hlavička se šipkou zpět, obsah v posuvné ploše, volitelný dok.
class SubScaffold extends StatelessWidget {
  final String title;
  final VoidCallback onBack;
  final List<Widget> children;
  final Widget? dock;
  final Future<void> Function()? onRefresh;
  const SubScaffold({super.key, required this.title, required this.onBack, required this.children, this.dock, this.onRefresh});

  @override
  Widget build(BuildContext context) {
    final list = [for (final c in children) Padding(padding: const EdgeInsets.only(bottom: 12), child: c)];
    if (MgV2.on(context)) {
      return MgPage(
        header: MgAppBar(title: title, onBack: onBack),
        overlapHero: false,
        overscrollColor: MgColors.night,
        onRefresh: onRefresh,
        sections: [
          Padding(
            padding: const EdgeInsets.fromLTRB(MgSpace.gutter, MgSpace.s16, MgSpace.gutter, 0),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: list),
          ),
        ],
        dock: dock == null ? null : MgDock(child: dock!),
      );
    }
    final body = ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 24), children: list);
    return Scaffold(
      backgroundColor: MotoGoColors.bg,
      appBar: AppBar(
        backgroundColor: MotoGoColors.dark,
        foregroundColor: Colors.white,
        leading: IconButton(icon: const Icon(Icons.arrow_back), onPressed: onBack),
        title: Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
      ),
      body: onRefresh == null ? body : RefreshIndicator(onRefresh: onRefresh!, child: body),
      bottomNavigationBar: dock == null
          ? null
          : SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(16, 8, 16, 8), child: dock)),
    );
  }
}

/// Bílá karta (zvýrazněná = zelený rámeček).
class SubCard extends StatelessWidget {
  final Widget child;
  final bool highlight;
  /// Upozornění (jantarový rámeček a podklad) — např. karta není připojená.
  final bool warn;
  final VoidCallback? onTap;
  const SubCard({super.key, required this.child, this.highlight = false, this.warn = false, this.onTap});

  @override
  Widget build(BuildContext context) {
    if (MgV2.on(context)) {
      // Vlastní Material: dlaždice (rozbalení, přepínač) kreslí odezvu na kartě.
      final card = MgCard(onTap: onTap, child: Material(type: MaterialType.transparency, child: child));
      if (!highlight && !warn) return card;
      return DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: warn ? MgColors.warnBorder : MgColors.neonLo, width: 2),
        ),
        child: card,
      );
    }
    return Material(
      color: warn ? MotoGoColors.amberBg : Colors.white,
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(14),
            border: Border.all(
                color: warn ? MotoGoColors.amber : (highlight ? MotoGoColors.green : MotoGoColors.g200),
                width: highlight || warn ? 2 : 1),
          ),
          child: child,
        ),
      ),
    );
  }
}

/// Ikona upozornění v kartě ([SubCard.warn]).
class SubWarnIcon extends StatelessWidget {
  const SubWarnIcon({super.key});

  @override
  Widget build(BuildContext context) => Icon(Icons.warning_amber_rounded,
      size: 20, color: MgV2.on(context) ? MgColors.warn : MotoGoColors.amber);
}

/// Texty v kartě: nadpis / tělo / doplněk.
class SubText extends StatelessWidget {
  final String text;
  final SubTextKind kind;
  final Color? color;
  const SubText(this.text, {super.key, this.kind = SubTextKind.body, this.color});
  const SubText.title(this.text, {super.key, this.color}) : kind = SubTextKind.title;
  const SubText.big(this.text, {super.key, this.color}) : kind = SubTextKind.big;
  const SubText.meta(this.text, {super.key, this.color}) : kind = SubTextKind.meta;

  @override
  Widget build(BuildContext context) {
    final v2 = MgV2.on(context);
    final TextStyle s = switch (kind) {
      SubTextKind.big => v2 ? MgType.h2.copyWith(color: MgColors.ink) : const TextStyle(fontSize: 22, fontWeight: FontWeight.w900),
      SubTextKind.title => v2 ? MgType.title.copyWith(color: MgColors.ink) : const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
      SubTextKind.body => v2 ? MgType.body.copyWith(color: MgColors.body2) : const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
      SubTextKind.meta => v2 ? MgType.small.copyWith(color: MgColors.meta) : const TextStyle(fontSize: 12, color: MotoGoColors.g400),
    };
    return Text(text, style: color == null ? s : s.copyWith(color: color));
  }
}

enum SubTextKind { big, title, body, meta }

/// Řádek „popisek … hodnota“.
class SubRow extends StatelessWidget {
  final String label;
  final String value;
  const SubRow(this.label, this.value, {super.key});

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: SubText.meta(label)),
          const SizedBox(width: 8),
          Flexible(child: Text(value, textAlign: TextAlign.end, style: const TextStyle(fontWeight: FontWeight.w800))),
        ]),
      );
}

/// Údaj pod sebou: malý popisek, pod ním hodnota zarovnaná vlevo (smluvní
/// strana — dlouhé popisky a hodnoty se vedle sebe lámaly nečitelně).
class SubField extends StatelessWidget {
  final String label;
  final String value;
  const SubField(this.label, this.value, {super.key});

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 5),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SubText.meta(label),
          const SizedBox(height: 1),
          Text(value, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800)),
        ]),
      );
}

/// Hlavní tlačítko (v2 = MgCta, starý = zelené ElevatedButton). Prodejní
/// akce svítí VŽDY značkovou MotoGo zelenou (majitel 2026-12-17: tlačítko
/// v barvě ranku — např. šedozelený rank 1 — vypadalo matně, neaktivně).
/// [price] = „· 7 790 Kč“ za popiskem; [onDark] = tlačítko leží v doku /
/// na tmavém bloku (nedostupné = průsvitné), jinak na světlé kartě
/// (nedostupné = šedé tlačítko, ne neviditelné).
class SubPrimaryButton extends StatelessWidget {
  final String label;
  final VoidCallback? onTap;
  final bool busy;
  final String? price;
  final bool arrow;
  final bool onDark;
  const SubPrimaryButton(
      {super.key, required this.label, required this.onTap, this.busy = false, this.price, this.arrow = false, this.onDark = false});

  @override
  Widget build(BuildContext context) {
    if (MgV2.on(context)) {
      if (onTap == null && !onDark) return _SubDisabledLight(label: label);
      return MgCta(
          label: label,
          price: price,
          arrow: arrow,
          onTap: onTap ?? () {},
          enabled: onTap != null,
          busy: busy,
          rank: RankTokens.brand,
          size: MgCtaSize.md56);
    }
    return SizedBox(
      height: 50,
      child: ElevatedButton(
        onPressed: busy ? null : onTap,
        style: ElevatedButton.styleFrom(
          backgroundColor: MotoGoColors.green,
          foregroundColor: Colors.black,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(25)),
        ),
        child: busy
            ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
            : Text(price == null ? label : '$label · $price',
                textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w900)),
      ),
    );
  }
}

/// Nedostupné hlavní tlačítko na světlé ploše: zřetelně „vypnuté“.
class _SubDisabledLight extends StatelessWidget {
  final String label;
  const _SubDisabledLight({required this.label});

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        enabled: false,
        label: label,
        excludeSemantics: true,
        child: Container(
          constraints: const BoxConstraints(minHeight: 56),
          alignment: Alignment.center,
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
          decoration: BoxDecoration(
            color: MgColors.well,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: MgColors.line, width: 1.5),
          ),
          child: Text(label.toUpperCase(),
              textAlign: TextAlign.center, style: MgType.cta.copyWith(color: MgColors.disabled)),
        ),
      );
}

/// Vedlejší tlačítko přes celou šířku.
class SubSecondaryButton extends StatelessWidget {
  final String label;
  final VoidCallback? onTap;
  const SubSecondaryButton({super.key, required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    if (MgV2.on(context)) return MgBtnGhostLight(label: label, onTap: onTap, expand: true, height: 46);
    return SizedBox(
      height: 44,
      child: OutlinedButton(
        onPressed: onTap,
        style: OutlinedButton.styleFrom(
          foregroundColor: MotoGoColors.black,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
        ),
        child: Text(label, textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w800)),
      ),
    );
  }
}

/// Zaškrtávací souhlas (+ vysvětlující věta pod ním).
class SubConsent extends StatelessWidget {
  final bool value;
  final ValueChanged<bool> onChanged;
  final String label;
  final String? note;
  const SubConsent({super.key, required this.value, required this.onChanged, required this.label, this.note});

  @override
  Widget build(BuildContext context) {
    final v2 = MgV2.on(context);
    return InkWell(
      onTap: () => onChanged(!value),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Checkbox(
          value: value,
          onChanged: (v) => onChanged(v ?? false),
          activeColor: v2 ? MgColors.link : MotoGoColors.greenDarker,
        ),
        Expanded(
          child: Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              SubText(label),
              if (note != null) ...[const SizedBox(height: 4), SubText.meta(note!)],
            ]),
          ),
        ),
      ]),
    );
  }
}

/// Přepínač dvou a více voleb (Měsíčně / Ročně, způsob platby).
class SubChoice<T> extends StatelessWidget {
  final Map<T, String> options;
  final T value;
  final ValueChanged<T> onChanged;
  const SubChoice({super.key, required this.options, required this.value, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final v2 = MgV2.on(context);
    if (v2) return _SubSegmented<T>(options: options, value: value, onChanged: onChanged);
    return Wrap(spacing: 8, runSpacing: 8, children: [
      for (final e in options.entries)
        ChoiceChip(
          key: ValueKey('sub-choice-${e.key}'),
          label: Text(e.value, style: const TextStyle(fontWeight: FontWeight.w800)),
          selected: e.key == value,
          onSelected: (_) => onChanged(e.key),
          selectedColor: v2 ? MgColors.neon : MotoGoColors.green,
          backgroundColor: v2 ? MgColors.well : Colors.white,
          showCheckmark: false,
        ),
    ]);
  }
}

/// v2 přepínač voleb: jeden ovládací pruh, vybraná volba = neonová výplň.
class _SubSegmented<T> extends StatelessWidget {
  final Map<T, String> options;
  final T value;
  final ValueChanged<T> onChanged;
  const _SubSegmented({super.key, required this.options, required this.value, required this.onChanged});

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(4),
        decoration: BoxDecoration(
          color: MgColors.surface,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: MgColors.line),
        ),
        child: Row(children: [
          for (final e in options.entries)
            Expanded(
              child: Semantics(
                button: true,
                selected: e.key == value,
                child: GestureDetector(
                  key: ValueKey('sub-choice-${e.key}'),
                  behavior: HitTestBehavior.opaque,
                  onTap: () => onChanged(e.key),
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 180),
                    constraints: const BoxConstraints(minHeight: 44),
                    alignment: Alignment.center,
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(12),
                      gradient: e.key == value
                          ? const LinearGradient(colors: [MgColors.neonHi, MgColors.neon, MgColors.neonLo])
                          : null,
                    ),
                    child: Text(e.value,
                        textAlign: TextAlign.center,
                        style: MgType.button.copyWith(
                            fontSize: 13.5, color: e.key == value ? MgColors.onNeon : MgColors.body2)),
                  ),
                ),
              ),
            ),
        ]),
      );
}
