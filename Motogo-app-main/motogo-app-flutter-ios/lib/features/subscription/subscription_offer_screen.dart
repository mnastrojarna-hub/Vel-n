import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/router.dart' show MotoGoBackNav, Routes;
import '../../core/v2/icons/mg_icon.dart';
import 'sub_info_blocks.dart';
import 'sub_pending.dart' show SubCancelPendingButton;
import 'sub_plan_card.dart';
import 'sub_premium.dart';
import 'sub_terms_text.dart';
import 'sub_ui.dart';
import 'subscription_models.dart';
import 'subscription_provider.dart';
import 'subscription_routes.dart';

/// Vstup koupě (`extra` trasy [kSubCheckoutRoute]).
class SubCheckoutArgs {
  final String plan;
  final String billing; // monthly | annual
  const SubCheckoutArgs(this.plan, this.billing);
}

/// „{n} dní“ ve správném tvaru (délka výpůjčky, pauza — čísla z Velína).
String subDaysLabel(AppTranslations tr, int n) => '$n ${tr.daysWord(n)}';

/// Přistavení tarifu: základní poplatek (je-li v tarifu) + sazba za km.
String subDeliveryLabel(AppTranslations tr, SubPlan p) => p.deliveryBaseFee == null
    ? tr.trArgs('subKmRate', {'rate': p.deliveryKmRate})
    : tr.trArgs('subKmRateFee', {'fee': Money.czk(p.deliveryBaseFee!), 'rate': p.deliveryKmRate});

/// Nabídka MotoGo24 Předplatné (P3 §2, P7 §4–5; prémiový vzhled 2026-12-17):
/// tmavá hlavička s cenou „od“, přepínač Měsíčně / Ročně, karty tarifů
/// k výběru (doporučený STANDARD), srovnání tarifů, co předplatné umí /
/// na co si dát pozor, jak to funguje, pauza a časté dotazy; dole pevné
/// „Vybrat {tarif}“. Ceny a čísla VÝHRADNĚ ze serveru (`get_subscription_offer`).
class SubscriptionOfferScreen extends ConsumerStatefulWidget {
  const SubscriptionOfferScreen({super.key});

  @override
  ConsumerState<SubscriptionOfferScreen> createState() => _OfferState();
}

/// Doporučený tarif (štítek, předvýběr).
const kSubRecommendedPlan = 'standard';

class _OfferState extends ConsumerState<SubscriptionOfferScreen> {
  String _billing = 'monthly';
  String? _picked;

  @override
  void initState() {
    super.initState();
    subRefreshOffer(ref, () => mounted);
  }

  /// Vybraný tarif: klepnutý, jinak doporučený, jinak první dostupný.
  SubPlan? _selected(SubOffer o) {
    final open = [for (final p in o.plans) if (!p.soldOut) p];
    if (open.isEmpty) return null;
    for (final c in [_picked, kSubRecommendedPlan]) {
      for (final p in open) {
        if (p.code == c) return p;
      }
    }
    return open.first;
  }

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final offerA = ref.watch(subscriptionOfferProvider);
    final mine = ref.watch(mySubscriptionProvider).valueOrNull ?? MySubscription.none;
    final offer = offerA.valueOrNull;
    void back() => context.backOr(Routes.home);
    Future<void> refresh() async {
      ref.invalidate(subscriptionOfferProvider);
      ref.invalidate(mySubscriptionProvider);
      try {
        await ref.read(subscriptionOfferProvider.future);
      } catch (_) {/* chybu ukáže obrazovka sama */}
    }

    final terms = offer ?? SubOffer.lastLoaded ?? SubOffer.empty;
    final from = terms.plans.where((p) => !p.soldOut).map((p) => p.monthlyPrice).fold<num?>(null, (a, b) => a == null || b < a ? b : a);
    final children = <Widget>[
      SubHero(
        title: tr.tr('subOfferTitle'),
        lead: tr.tr('subOfferLead'),
        priceFrom: from == null || !(offer?.salesOpen ?? false) ? null : tr.trArgs('subFromPrice', {'price': Money.czk(from)}),
        perks: [
          (tr.tr('subParamGear'), tr.tr('subGearIncluded')),
          if (terms.freeCancel) (tr.tr('subParamCancel'), tr.tr('subCancelFree')),
          (tr.tr('subInEveryPlan'), tr.tr('subIKm').replaceAll(RegExp(r'\.$'), '')),
        ],
      ),
      if (mine.has)
        SubCard(
          key: const ValueKey('sub-offer-mine'),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            SubText.title(tr.trArgs('subOfferMine', {'plan': mine.planName})),
            const SizedBox(height: 10),
            SubSecondaryButton(label: tr.tr('subManageTitle'), onTap: () => context.push(kSubManageRoute)),
            // Rozpracovaná objednávka jde zrušit i odtud (spec §5).
            if (mine.isPending && mine.canCancelPending) ...[
              const SizedBox(height: 8),
              SubCancelPendingButton(s: mine),
            ],
          ]),
        ),
    ];
    // Čekající (nezaplacené) předplatné nákup neblokuje — nová objednávka ho
    // na serveru nahradí (žádná slepá ulička).
    final canPick = offer != null && offer.salesOpen && !(mine.has && !mine.isPending);
    final sel = offer == null ? null : _selected(offer);
    if (offer == null) {
      children.add(offerA.isLoading
          ? const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()))
          : SubCard(child: SubText(tr.tr('subWhy_unavailable'))));
    } else if (!offer.salesOpen) {
      children.add(SubCard(
        key: const ValueKey('sub-offer-closed'),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SubText.title(tr.tr('subWhy_sales_closed')),
          const SizedBox(height: 4),
          SubText(tr.tr('subOfferClosedHow')),
        ]),
      ));
    } else {
      children.add(SubChoice<String>(
        options: {
          'monthly': tr.tr('subMonthly'),
          'annual': tr.trArgs('subAnnual', {'pct': offer.annualDiscountPct}),
        },
        value: _billing,
        onChanged: (v) => setState(() => _billing = v),
      ));
      for (final p in offer.plans) {
        children.add(SubPlanCard(
          plan: p,
          billing: _billing,
          selected: p.code == sel?.code,
          recommended: p.code == kSubRecommendedPlan,
          onSelect: () => setState(() => _picked = p.code),
        ));
      }
      if (offer.plans.length > 1) {
        children.add(SubAccordion(
          key: const ValueKey('sub-offer-compare'),
          title: tr.tr('subCompareTitle'),
          icon: MgIcons.list,
          initiallyExpanded: true,
          child: SubCompareTable(plans: offer.plans, recommended: kSubRecommendedPlan),
        ));
      }
    }
    final a = subTermArgs(offer: terms, and: tr.tr('subListAnd'), daysWord: tr.daysWord);
    Widget lines(List<String> l) => SubCheckList(lines: l);
    children.addAll([
      SubInfoBlocks(offer: terms),
      SubAccordion(
          title: tr.tr('subHowTitle'),
          icon: MgIcons.moto,
          child: lines([tr.tr('subHow1'), tr.tr('subHow2'), tr.tr('subHow3')])),
      SubAccordion(
          title: tr.tr('subPauseTitle'),
          icon: MgIcons.pause,
          child: lines([tr.tr('subPauseText'), tr.trArgs('subPauseLate', a)])),
    ]);
    final price = sel == null
        ? null
        : _billing == 'annual'
            ? tr.trArgs('subPerYear', {'price': Money.czk(sel.annualPrice)})
            : tr.trArgs('subPerMonth', {'price': Money.czk(sel.monthlyPrice)});
    return SubScaffold(
      title: tr.tr('subOfferTitle'),
      onBack: back,
      onRefresh: refresh,
      dock: canPick && sel != null
          ? SubPrimaryButton(
              key: const ValueKey('sub-offer-pick'),
              label: tr.trArgs('subPickPlan', {'plan': sel.nameFor(tr.lang)}),
              price: price,
              onDark: true,
              onTap: () => context.push(kSubCheckoutRoute, extra: SubCheckoutArgs(sel.code, _billing)),
            )
          : null,
      children: children,
    );
  }
}
