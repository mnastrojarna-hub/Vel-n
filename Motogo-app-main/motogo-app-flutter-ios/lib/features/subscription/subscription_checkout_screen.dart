import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/router.dart' show MotoGoBackNav;
import '../payment/crypto/crypto_provider.dart' show cryptoOffered;
import 'sub_pay.dart';
import 'sub_ui.dart';
import 'subscription_api.dart';
import 'subscription_models.dart';
import 'subscription_offer_screen.dart' show SubCheckoutArgs;
import 'subscription_provider.dart';
import 'subscription_routes.dart';

/// Koupě předplatného (P3 §1.3 / §2): shrnutí = předsmluvní informace,
/// souhlasy (smlouva povinně; začít čerpat hned NEPOVINNĚ s vysvětlením;
/// u měsíčních splátek souhlas se strháváním z karty) → platba kartou na
/// zabezpečené stránce Stripe, ročně i kryptem; převod jen na webu.
class SubscriptionCheckoutScreen extends ConsumerStatefulWidget {
  final SubCheckoutArgs? args;
  const SubscriptionCheckoutScreen({super.key, this.args});

  @override
  ConsumerState<SubscriptionCheckoutScreen> createState() => _CheckoutState();
}

class _CheckoutState extends ConsumerState<SubscriptionCheckoutScreen> {
  late String _billing = widget.args?.billing ?? 'monthly';
  String _method = 'card';
  bool _contract = false;
  bool _early = false;
  bool _recurring = false;
  bool _busy = false;
  bool _sent = false;

  bool get _monthly => _billing == 'monthly';
  bool get _ready => _contract && (!_monthly || _recurring) && !_busy;

  Future<void> _pay(SubPlan plan) async {
    final lang = t(context).lang;
    final title = t(context).trArgs('subCheckoutPayTitle', {'plan': plan.nameFor(lang)});
    setState(() => _busy = true);
    if (_method == 'crypto' && !_monthly) {
      final asset = await subPickAsset(context, ref, plan.annualPrice);
      if (asset == null || !mounted) {
        setState(() => _busy = false);
        return;
      }
      final r = await SubscriptionApi.checkout(
          plan: plan.code, billing: 'annual', payMethod: 'crypto', asset: asset.code, locale: lang, earlyStart: _early);
      if (!mounted) return;
      setState(() => _busy = false);
      await subPayCrypto(context, ref, r, asset, title: title);
      if (mounted && r.success) setState(() => _sent = true);
      return;
    }
    final r = await SubscriptionApi.checkout(
        plan: plan.code, billing: _billing, payMethod: 'card', locale: lang, earlyStart: _early);
    if (!mounted) return;
    setState(() => _busy = false);
    await subFinishCard(context, ref, r, onRetry: () => _pay(plan));
    if (mounted && r.success) setState(() => _sent = true);
  }

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final offer = ref.watch(subscriptionOfferProvider).valueOrNull;
    final plan = offer?.plan(widget.args?.plan ?? '');
    void back() => context.backOr(kSubOfferRoute);
    if (plan == null || offer == null) {
      return SubScaffold(title: tr.tr('subCheckoutTitle'), onBack: back, children: [
        if (offer == null)
          const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()))
        else
          SubCard(child: SubText(tr.tr('subWhy_unavailable'))),
      ]);
    }
    final name = plan.nameFor(tr.lang);
    final price = _monthly
        ? tr.trArgs('subPerMonth', {'price': Money.czk(plan.monthlyPrice)})
        : tr.trArgs('subPerYear', {'price': Money.czk(plan.annualPrice)});
    final crypto = !_monthly && cryptoOffered(ref, plan.annualPrice);
    if (_sent) {
      return SubScaffold(title: tr.tr('subCheckoutTitle'), onBack: back, children: [
        SubCard(
          key: const ValueKey('sub-checkout-sent'),
          highlight: true,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            SubText.title(tr.tr('subCheckoutSentTitle')),
            const SizedBox(height: 4),
            SubText(tr.tr('subCheckoutSentText')),
            const SizedBox(height: 12),
            SubPrimaryButton(
              label: tr.tr('subCheckoutCheck'),
              onTap: () {
                ref.invalidate(mySubscriptionProvider);
                context.pushReplacement(kSubManageRoute);
              },
            ),
          ]),
        ),
      ]);
    }
    return SubScaffold(
      title: tr.tr('subCheckoutTitle'),
      onBack: back,
      dock: SubPrimaryButton(
        key: const ValueKey('sub-checkout-pay'),
        label: tr.tr('subCheckoutPay'),
        busy: _busy,
        onTap: _ready ? () => _pay(plan) : null,
      ),
      children: [
        SubCard(
          highlight: true,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            SubText.title(name),
            SubText.big(price),
            const SizedBox(height: 8),
            SubChoice<String>(
              options: {
                'monthly': tr.tr('subMonthly'),
                'annual': tr.trArgs('subAnnual', {'pct': offer.annualDiscountPct}),
              },
              value: _billing,
              onChanged: (v) => setState(() {
                _billing = v;
                if (v == 'monthly') _method = 'card';
              }),
            ),
            const SizedBox(height: 8),
            SubRow(tr.tr('subParamMaxDays'), tr.trArgs('subDaysN', {'n': plan.maxRentalDays})),
            SubRow(tr.tr('subParamPause'), tr.trArgs('subDaysN', {'n': plan.pauseDays})),
            SubRow(tr.tr('subParamBranches'),
                plan.staffedBranches ? tr.tr('subBranchesStaffed') : tr.tr('subBranchesAll')),
            SubRow(tr.tr('subParamDelivery'), tr.trArgs('subKmRate', {'rate': plan.deliveryKmRate})),
          ]),
        ),
        SubCard(
          key: const ValueKey('sub-precontract'),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SubText.title(tr.tr('subPreTitle')),
            const SizedBox(height: 6),
            SubText(_monthly ? tr.tr('subPrePayMonthly') : tr.tr('subPrePayAnnual')),
            const SizedBox(height: 6),
            SubText(tr.trArgs('subPreCommit', {'months': offer.periodMonths})),
            const SizedBox(height: 6),
            SubText(_method == 'card' ? tr.tr('subPreRenewCard') : tr.tr('subPreRenewOther')),
            const SizedBox(height: 6),
            SubText(tr.trArgs('subPreWithdraw', {'days': offer.withdrawalDays})),
            const SizedBox(height: 8),
            SubSecondaryButton(
              label: tr.tr('subPreContract'),
              onTap: () => subOpenUrl(subWebUrl(context, kSubWebOfferPath)),
            ),
          ]),
        ),
        if (!_monthly)
          SubCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              SubText.title(tr.tr('subPayMethod')),
              const SizedBox(height: 8),
              SubChoice<String>(
                options: {'card': tr.tr('subPayCard'), if (crypto) 'crypto': tr.tr('cryptoPayRow')},
                value: crypto ? _method : 'card',
                onChanged: (v) => setState(() => _method = v),
              ),
              const SizedBox(height: 8),
              SubSecondaryButton(
                label: tr.tr('subPayBankWeb'),
                onTap: () => subOpenUrl(subWebUrl(context, kSubWebOfferPath)),
              ),
            ]),
          ),
        SubCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            SubConsent(
              key: const ValueKey('sub-consent-contract'),
              value: _contract,
              onChanged: (v) => setState(() => _contract = v),
              label: tr.tr('subConsentContract'),
            ),
            SubConsent(
              key: const ValueKey('sub-consent-early'),
              value: _early,
              onChanged: (v) => setState(() => _early = v),
              label: tr.tr('subConsentEarly'),
              note: tr.tr('subConsentEarlyNote'),
            ),
            if (_monthly)
              SubConsent(
                key: const ValueKey('sub-consent-recurring'),
                value: _recurring,
                onChanged: (v) => setState(() => _recurring = v),
                label: tr.tr('subConsentRecurring'),
              ),
          ]),
        ),
      ],
    );
  }
}
