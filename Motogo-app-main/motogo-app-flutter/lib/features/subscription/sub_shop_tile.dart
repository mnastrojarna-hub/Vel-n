import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/v2/icons/mg_icon.dart';
import '../../core/v2/motion/mg_anim.dart';
import '../../core/v2/rank/rank_tokens.dart';
import '../../core/v2/tokens/mg_colors.dart';
import '../../core/v2/tokens/mg_space.dart';
import '../../core/v2/tokens/mg_type.dart';
import '../../core/v2/widgets/mg_cta.dart';
import '../../core/v2/widgets/mg_icon_tile.dart';
import '../../core/v2/widgets/mg_surfaces.dart';
import '../../core/v2/widgets/mg_word_fit.dart';
import 'subscription_home_entry.dart' show subHomeEntry;
import 'subscription_models.dart';
import 'subscription_provider.dart';
import 'subscription_routes.dart';

/// E-shop v2: MotoGo24 Předplatné jako druhá hlavní položka vedle dárkového
/// poukazu — stejná tmavá karta jako poukaz (korunka místo dárku), cena „od“
/// a zelené „VYBRAT TARIF“ (předplatitel: „Spravovat předplatné“). Ukáže se
/// jen když vstup povoluje dnešní logika ([subscriptionEntryProvider]).
class SubShopTileV2 extends ConsumerWidget {
  final EdgeInsetsGeometry padding;
  const SubShopTileV2({super.key, this.padding = EdgeInsets.zero});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!ref.watch(subscriptionEntryProvider)) return const SizedBox.shrink();
    final tr = t(context);
    final mine = ref.watch(mySubscriptionProvider).valueOrNull ?? MySubscription.none;
    final offer = ref.watch(subscriptionOfferProvider).valueOrNull ?? SubOffer.empty;
    final e = subHomeEntry(tr, mine, offer);
    if (e == null) return const SizedBox.shrink();
    final buy = e.route == kSubOfferRoute;
    final from = offer.plans.where((p) => !p.soldOut).map((p) => p.monthlyPrice).fold<num?>(null, (a, b) => a == null || b < a ? b : a);
    void open() => context.push(e.route);
    return Padding(
      padding: padding,
      child: MgPress(
        key: const ValueKey('shop-v2-sub'),
        onTap: open,
        child: MgDarkHero(
          rankAura: true,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              const MgIconTileDark(MgIcons.crown),
              const Spacer(),
              if (buy && from != null)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  decoration: BoxDecoration(
                    color: MgColors.neonA(0.12),
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(color: MgColors.neonA(0.4)),
                  ),
                  child: Text(tr.trArgs('subFromPrice', {'price': Money.czk(from)}),
                      style: MgType.small.copyWith(fontWeight: FontWeight.w800, color: MgColors.neonText)),
                ),
            ]),
            const SizedBox(height: MgSpace.s12),
            MgWordFit(
                minScale: 0.75,
                child: Text(buy ? tr.tr('subOfferTitle') : e.title, style: MgType.h2.copyWith(color: MgColors.onDark))),
            const SizedBox(height: 4),
            Text(buy ? tr.tr('subOfferLead') : e.sub, style: MgType.body.copyWith(color: MgColors.onDarkLead)),
            const SizedBox(height: MgSpace.s16),
            MgCta(
              key: const ValueKey('shop-v2-sub-cta'),
              label: tr.tr(buy ? 'subPickTariff' : 'subManageTitle'),
              onTap: open,
              rank: RankTokens.brand,
              size: MgCtaSize.md56,
            ),
          ]),
        ),
      ),
    );
  }
}
