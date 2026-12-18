import 'package:flutter/material.dart';

import '../../core/v2/icons/mg_icon.dart';
import '../../core/v2/tokens/mg_colors.dart';
import '../../core/v2/tokens/mg_type.dart';

// Prémiové stavební prvky stránek předplatného (majitel 2026-12-17: „musí
// to vypadat prémiově“). Kreslí se stejně v obou vzhledech — značková tmavá
// hlavička, rozbalovací bloky, seznamy ✓ / ✕ a časté dotazy.

/// Tmavá značková hlavička: korunka, název, jedna věta hodnoty, „od … měsíčně“
/// a výhody každého tarifu ([perks] = popisek + hodnota).
class SubHero extends StatelessWidget {
  final String title;
  final String lead;
  final String? priceFrom;
  final List<(String, String)> perks;
  const SubHero({super.key, required this.title, required this.lead, this.priceFrom, this.perks = const []});

  @override
  Widget build(BuildContext context) => Container(
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(22),
          border: Border.all(color: MgColors.neonA(0.28)),
          gradient: const LinearGradient(
              begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [MgColors.night, MgColors.panel, MgColors.glow]),
        ),
        child: Stack(children: [
          Positioned(
            right: -60,
            top: -70,
            child: Container(
              width: 220,
              height: 220,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: RadialGradient(colors: [MgColors.neonA(0.30), MgColors.neonA(0)]),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 22),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Container(
                width: 44,
                height: 44,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: MgColors.neonA(0.14),
                  borderRadius: BorderRadius.circular(13),
                  border: Border.all(color: MgColors.neonA(0.35)),
                ),
                child: const MgIcon(MgIcons.crown, size: 24, color: MgColors.neon),
              ),
              const SizedBox(height: 14),
              Text(title, style: MgType.h1.copyWith(color: MgColors.onDark)),
              const SizedBox(height: 6),
              Text(lead, style: MgType.body.copyWith(fontSize: 15, color: MgColors.onDarkLead)),
              if (priceFrom != null) ...[
                const SizedBox(height: 14),
                Container(
                  key: const ValueKey('sub-hero-from'),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                  decoration: BoxDecoration(
                    color: MgColors.neonA(0.12),
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(color: MgColors.neonA(0.4)),
                  ),
                  child: Text(priceFrom!, style: MgType.title.copyWith(color: MgColors.neonText)),
                ),
              ],
              if (perks.isNotEmpty) const SizedBox(height: 16),
              for (final p in perks)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    const Padding(
                      padding: EdgeInsets.only(top: 1),
                      child: MgIcon(MgIcons.checkCircle, size: 18, color: MgColors.neon),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text.rich(
                        TextSpan(children: [
                          TextSpan(text: '${p.$1}  ', style: const TextStyle(fontWeight: FontWeight.w800, color: MgColors.onDark)),
                          TextSpan(text: p.$2),
                        ]),
                        style: MgType.small.copyWith(fontSize: 13, color: MgColors.onDarkBody),
                      ),
                    ),
                  ]),
                ),
            ]),
          ),
        ]),
      );
}

/// Bílá karta s nadpisem a rozbalením (nadpis + ikona + šipka).
class SubAccordion extends StatefulWidget {
  final String title;
  final String icon;
  final Widget child;
  final bool initiallyExpanded;
  final Color? iconColor;
  const SubAccordion(
      {super.key, required this.title, required this.icon, required this.child, this.initiallyExpanded = false, this.iconColor});

  @override
  State<SubAccordion> createState() => _SubAccordionState();
}

class _SubAccordionState extends State<SubAccordion> {
  late bool _open = widget.initiallyExpanded;

  @override
  Widget build(BuildContext context) => Container(
        decoration: BoxDecoration(
          color: MgColors.surface,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: MgColors.line),
        ),
        child: Material(
          type: MaterialType.transparency,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            InkWell(
              borderRadius: BorderRadius.circular(18),
              onTap: () => setState(() => _open = !_open),
              child: Semantics(
                button: true,
                expanded: _open,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 14, 12, 14),
                  child: Row(children: [
                    Container(
                      width: 36,
                      height: 36,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(color: MgColors.well, borderRadius: BorderRadius.circular(11)),
                      child: MgIcon(widget.icon, size: 20, color: widget.iconColor ?? MgColors.link),
                    ),
                    const SizedBox(width: 12),
                    Expanded(child: Text(widget.title, style: MgType.title.copyWith(color: MgColors.ink))),
                    AnimatedRotation(
                      turns: _open ? 0.5 : 0,
                      duration: const Duration(milliseconds: 200),
                      child: const MgIcon(MgIcons.chevronDown, size: 22, color: MgColors.meta),
                    ),
                  ]),
                ),
              ),
            ),
            AnimatedSize(
              duration: const Duration(milliseconds: 220),
              curve: Curves.easeOutCubic,
              alignment: Alignment.topCenter,
              child: _open
                  ? Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 16), child: widget.child)
                  : const SizedBox(width: double.infinity),
            ),
          ]),
        ),
      );
}

/// Seznam vět s ikonou: ✓ (umí) nebo ! (na co si dát pozor).
class SubCheckList extends StatelessWidget {
  final List<String> lines;
  final bool positive;
  const SubCheckList({super.key, required this.lines, this.positive = true});

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        for (final l in lines)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Container(
                width: 22,
                height: 22,
                margin: const EdgeInsets.only(top: 1),
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: positive ? MgColors.tintOk : MgColors.warnBg,
                  border: Border.all(color: positive ? MgColors.tintOkBorder : MgColors.warnBorder),
                ),
                child: positive
                    ? const MgIcon(MgIcons.check, size: 13, stroke: 2.6, color: MgColors.onTintOk)
                    : Text('!', style: MgType.title.copyWith(fontSize: 13, height: 1, color: MgColors.warn)),
              ),
              const SizedBox(width: 12),
              Expanded(child: Text(l, style: MgType.body.copyWith(fontSize: 13.5, color: MgColors.body2))),
            ]),
          ),
      ]);
}

/// Časté dotazy: každá otázka je vlastní rozbalovací řádek.
class SubFaqList extends StatelessWidget {
  final List<(String, String)> items;
  const SubFaqList({super.key, required this.items});

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        for (var i = 0; i < items.length; i++) ...[
          if (i > 0) const Divider(height: 1, color: MgColors.line),
          _SubFaqItem(key: ValueKey('sub-faq-${i + 1}'), q: items[i].$1, a: items[i].$2),
        ],
      ]);
}

class _SubFaqItem extends StatefulWidget {
  final String q;
  final String a;
  const _SubFaqItem({super.key, required this.q, required this.a});

  @override
  State<_SubFaqItem> createState() => _SubFaqItemState();
}

class _SubFaqItemState extends State<_SubFaqItem> {
  bool _open = false;

  @override
  Widget build(BuildContext context) => InkWell(
        onTap: () => setState(() => _open = !_open),
        child: Semantics(
          button: true,
          expanded: _open,
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(child: Text(widget.q, style: MgType.body.copyWith(fontWeight: FontWeight.w800, color: MgColors.ink))),
                const SizedBox(width: 8),
                MgIcon(_open ? MgIcons.chevronUp : MgIcons.plus, size: 20, color: MgColors.link),
              ]),
              if (_open)
                Padding(
                  padding: const EdgeInsets.only(top: 6, right: 28),
                  child: Text(widget.a, style: MgType.body.copyWith(fontSize: 13.5, color: MgColors.body2)),
                ),
            ]),
          ),
        ),
      );
}

/// Řádek parametru s ikonou (karta tarifu, shrnutí koupě).
class SubParamLine extends StatelessWidget {
  final String icon;
  final String label;
  final String value;
  const SubParamLine({super.key, required this.icon, required this.label, required this.value});

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 5),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(padding: const EdgeInsets.only(top: 1), child: MgIcon(icon, size: 18, color: MgColors.routeGreen)),
          const SizedBox(width: 10),
          Expanded(flex: 5, child: Text(label, style: MgType.small.copyWith(color: MgColors.meta))),
          const SizedBox(width: 8),
          Expanded(
            flex: 5,
            child: Text(value,
                textAlign: TextAlign.end, style: MgType.small.copyWith(fontWeight: FontWeight.w800, color: MgColors.ink)),
          ),
        ]),
      );
}

/// Malý štítek (Doporučujeme, Vyprodáno, Ušetříš …).
class SubBadge extends StatelessWidget {
  final String text;
  final bool neon;
  final bool muted;
  final bool caps;
  const SubBadge(this.text, {super.key, this.neon = false, this.muted = false, this.caps = true});

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(999),
          color: muted ? MgColors.well : (neon ? MgColors.neon : MgColors.tintOk),
          border: Border.all(color: muted ? MgColors.line : (neon ? MgColors.neonLo : MgColors.tintOkBorder)),
        ),
        child: Text(caps ? text.toUpperCase() : text,
            style: MgType.micro.copyWith(
                letterSpacing: caps ? 0.6 : 0, color: muted ? MgColors.meta : (neon ? MgColors.onNeon : MgColors.onTintOk))),
      );
}
