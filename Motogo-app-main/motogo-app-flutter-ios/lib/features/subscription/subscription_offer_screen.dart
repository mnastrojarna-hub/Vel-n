import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/router.dart' show MotoGoBackNav, Routes;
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

/// Počet častých dotazů (`subFaqQ1..`, `subFaqA1..`).
const kSubFaqCount = 8;

/// Nabídka MotoGo24 Předplatné (P3 §2, P7 §4–5): tarify s přepínačem
/// Měsíčně / Ročně, parametry tarifů, jak funguje pauza, co je dobré
/// vědět, časté dotazy. Ceny VÝHRADNĚ ze serveru (`get_subscription_offer`).
class SubscriptionOfferScreen extends ConsumerStatefulWidget {
  const SubscriptionOfferScreen({super.key});

  @override
  ConsumerState<SubscriptionOfferScreen> createState() => _OfferState();
}

class _OfferState extends ConsumerState<SubscriptionOfferScreen> {
  String _billing = 'monthly';

  @override
  void initState() {
    super.initState();
    subRefreshOffer(ref, () => mounted);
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
      await ref.read(subscriptionOfferProvider.future);
    }

    final children = <Widget>[
      SubCard(
        highlight: true,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SubText.big(tr.tr('subOfferTitle')),
          const SizedBox(height: 6),
          SubText(tr.tr('subOfferLead')),
        ]),
      ),
      if (mine.has)
        SubCard(
          key: const ValueKey('sub-offer-mine'),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            SubText.title(tr.trArgs('subOfferMine', {'plan': mine.planName})),
            const SizedBox(height: 10),
            SubSecondaryButton(label: tr.tr('subManageTitle'), onTap: () => context.push(kSubManageRoute)),
          ]),
        ),
    ];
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
        children.add(_PlanCard(
          plan: p,
          billing: _billing,
          highlight: p.code == 'standard',
          // Čekající (nezaplacené) předplatné nákup neblokuje — nová
          // objednávka ho na serveru nahradí (žádná slepá ulička).
          freeCancel: offer.freeCancel,
          onPick: p.soldOut || (mine.has && !mine.isPending)
              ? null
              : () => context.push(kSubCheckoutRoute, extra: SubCheckoutArgs(p.code, _billing)),
        ));
      }
    }
    // Čísla v textech (období, lhůty, hodiny) z nabídky Velína, ne natvrdo.
    final terms = offer ?? SubOffer.lastLoaded ?? SubOffer.empty;
    final a = subTermArgs(offer: terms, and: tr.tr('subListAnd'), daysWord: tr.daysWord);
    children.addAll([
      _Fold(title: tr.tr('subHowTitle'), lines: [tr.tr('subHow1'), tr.tr('subHow2'), tr.tr('subHow3')]),
      _Fold(title: tr.tr('subPauseTitle'), lines: [tr.tr('subPauseText'), tr.trArgs('subPauseLate', a)]),
      _Fold(title: tr.tr('subGoodTitle'), lines: [
        tr.trArgs('subGood1', a),
        tr.tr('subGood2'),
        tr.tr('subGood3'),
        tr.tr('subGood4'),
        if (offer?.freeCancel ?? true) tr.tr('subFreeCancelText'),
      ]),
      _Fold(
        title: tr.tr('subFaqTitle'),
        lines: [
          for (var i = 1; i <= kSubFaqCount; i++)
            '${tr.tr('subFaqQ$i')}\n${subFaqAnswer(i, terms, tr.trArgs, a, money: Money.czk)}',
        ],
      ),
    ]);
    return SubScaffold(title: tr.tr('subOfferTitle'), onBack: back, onRefresh: refresh, children: children);
  }
}

class _PlanCard extends StatelessWidget {
  final SubPlan plan;
  final String billing;
  final bool highlight;
  final VoidCallback? onPick;
  final bool freeCancel;
  const _PlanCard(
      {required this.plan, required this.billing, required this.highlight, required this.onPick, this.freeCancel = true});

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final annual = billing == 'annual';
    final branches = tr.tr(subBranchesKey(plan.staffedBranches));
    return SubCard(
      key: ValueKey('sub-plan-${plan.code}'),
      highlight: highlight,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        SubText.title(plan.nameFor(tr.lang)),
        const SizedBox(height: 4),
        SubText.big(annual
            ? tr.trArgs('subPerYear', {'price': Money.czk(plan.annualPrice)})
            : tr.trArgs('subPerMonth', {'price': Money.czk(plan.monthlyPrice)})),
        if (annual && plan.annualSaving > 0)
          SubText.meta(tr.trArgs('subAnnualSaving', {'price': Money.czk(plan.annualSaving)})),
        const SizedBox(height: 8),
        SubRow(tr.tr('subParamMaxDays'), subDaysLabel(tr, plan.maxRentalDays)),
        SubRow(tr.tr('subParamPause'), subDaysLabel(tr, plan.pauseDays)),
        SubRow(tr.tr('subParamFuture'), '${plan.maxFutureBookings}'),
        SubRow(tr.tr('subParamBranches'), branches),
        SubRow(tr.tr('subParamDelivery'), subDeliveryLabel(tr, plan)),
        SubRow(tr.tr('subParamGear'), tr.tr('subGearIncluded')),
        if (freeCancel) SubRow(tr.tr('subParamCancel'), tr.tr('subCancelFree')),
        const SizedBox(height: 10),
        if (plan.soldOut)
          SubText.meta(tr.tr('subSoldOut'))
        else if (onPick != null)
          SubPrimaryButton(label: tr.trArgs('subPickPlan', {'plan': plan.nameFor(tr.lang)}), onTap: onPick),
      ]),
    );
  }
}

/// Rozbalovací blok textů (stejný v obou vzhledech, karta dle vzhledu).
class _Fold extends StatelessWidget {
  final String title;
  final List<String> lines;
  const _Fold({required this.title, required this.lines});

  @override
  Widget build(BuildContext context) => SubCard(
        child: Theme(
          data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
          child: ExpansionTile(
            tilePadding: EdgeInsets.zero,
            childrenPadding: const EdgeInsets.only(bottom: 8),
            title: SubText.title(title),
            children: [
              for (final l in lines)
                Padding(padding: const EdgeInsets.only(top: 8), child: Align(alignment: Alignment.centerLeft, child: SubText(l))),
            ],
          ),
        ),
      );
}
