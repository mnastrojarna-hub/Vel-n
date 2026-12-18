import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/router.dart' show MotoGoBackNav;
import '../auth/auth_provider.dart' show profileProvider;
import '../documents/legal_sample.dart';
import '../../core/v2/icons/mg_icon.dart';
import '../../core/v2/tokens/mg_colors.dart';
import '../payment/bank/billing_company.dart';
import '../payment/bank/billing_company_section.dart';
import '../payment/bank/pay_caps.dart';
import '../payment/crypto/crypto_provider.dart' show cryptoOffered;
import 'sub_company_card.dart' show subCompanyOffered;
import 'sub_discount_ctrl.dart';
import 'sub_discount_section.dart';
import 'sub_identity.dart';
import 'sub_pay.dart';
import 'sub_pay_bank.dart';
import 'sub_pay_methods.dart';
import 'sub_premium.dart';
import 'sub_ui.dart';
import 'subscription_api.dart';
import 'subscription_models.dart';
import 'sub_terms_text.dart';
import 'subscription_offer_screen.dart' show SubCheckoutArgs, kSubRecommendedPlan, subDaysLabel, subDeliveryLabel;
import 'subscription_provider.dart';
import 'subscription_routes.dart';

/// Koupě předplatného (P3 §1.3 / §2): shrnutí = předsmluvní informace,
/// souhlasy (smlouva povinně; začít čerpat hned NEPOVINNĚ s vysvětlením;
/// u měsíčních splátek souhlas se strháváním z karty) → platba kartou na
/// zabezpečené stránce Stripe, ročně i kryptem; převod v appce, když ho
/// server hlásí (`bank_transfer.subscription_annual`). Na web se z koupě
/// neodchází (zadání majitele 2026-12-18) — ani pro znění smlouvy.
class SubscriptionCheckoutScreen extends ConsumerStatefulWidget {
  final SubCheckoutArgs? args;
  const SubscriptionCheckoutScreen({super.key, this.args});

  @override
  ConsumerState<SubscriptionCheckoutScreen> createState() => _CheckoutState();
}

class _CheckoutState extends ConsumerState<SubscriptionCheckoutScreen> with SubDiscountCtrl {
  late String _billing = widget.args?.billing ?? 'monthly';
  String _method = 'card';
  bool _contract = false;
  bool _early = false;
  bool _recurring = false;
  bool _busy = false;
  bool _sent = false;
  DateTime? _dob;
  final _company = BillingCompanyCtrl();

  bool get _monthly => _billing == 'monthly';

  @override
  String get dcPlan => widget.args?.plan ?? '';
  @override
  String get dcBilling => _billing;
  @override
  String get dcChannel => _monthly ? 'card' : _method;

  @override
  void initState() {
    super.initState();
    subRefreshOffer(ref, () => mounted);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) refreshPayCaps(ref);
    });
  }

  @override
  void dispose() {
    _company.dispose();
    super.dispose();
  }

  /// V profilu chybí datum narození (předplatné je od 18 let) → zadá se
  /// tady, jako na webu. Profil se nenačetl = neptáme se (rozhodne server).
  bool get _needDob {
    final p = ref.watch(profileProvider).valueOrNull;
    return p != null && p['date_of_birth'] == null;
  }

  /// Smluvní strana (jméno, adresa, telefon, doklad, ŘP) jako u nájemní
  /// smlouvy; profil se nenačetl = neblokujeme (údaje propíše server).
  bool get _identityOk {
    final p = ref.watch(profileProvider).valueOrNull;
    return p == null || subIdentityProblems(p).isEmpty;
  }

  bool get _ready =>
      _contract && (!_monthly || _recurring) && (!_needDob || _dob != null) && _identityOk && !_busy && dcReady;

  Future<void> _pickDob() async {
    final now = DateTime.now();
    final d = await showDatePicker(
      context: context,
      initialDate: _dob ?? DateTime(now.year - 30, now.month, now.day),
      firstDate: DateTime(now.year - 100),
      lastDate: now,
    );
    if (d != null && mounted) setState(() => _dob = d);
  }

  /// Uloží datum narození; false = dál se nejde (důvod + další krok ukázán).
  Future<bool> _saveDob(SubPlan plan) async {
    final dob = _dob;
    if (dob == null) return true;
    if (!subIsAdult(dob)) {
      subShowRefusal(context, const SubResult(success: false, error: 'underage'));
      return false;
    }
    final r = await SubscriptionApi.saveDob(dob);
    if (!mounted) return false;
    if (!r.success) {
      subShowRefusal(context, r, onRetry: () => _pay(plan));
      return false;
    }
    ref.invalidate(profileProvider);
    return true;
  }

  Future<void> _pay(SubPlan plan) async {
    if (_busy) return; // dvojí klepnutí na „Objednat a zaplatit“
    final lang = t(context).lang;
    final title = t(context).trArgs('subCheckoutPayTitle', {'plan': plan.nameFor(lang)});
    setState(() => _busy = true);
    void idle() {
      if (mounted) setState(() => _busy = false);
    }

    if (ref.read(profileProvider).valueOrNull?['date_of_birth'] == null && !await _saveDob(plan)) return idle();
    if (!mounted) return;
    if (!await _company.commit(context) || !mounted) return idle();

    // Kódy jen když je zákazník zadal (spec §3); částka po slevě ze serveru.
    final codes = dcCodes;
    final due = dcLive?.firstAmount;
    if (_method == 'bank' && !_monthly && (due == null || due > 0)) {
      Future<SubResult> buy() => SubscriptionApi.checkout(
          plan: plan.code, billing: 'annual', payMethod: 'bank', locale: lang, earlyStart: _early, codes: codes);
      final r = await buy();
      if (!mounted) return;
      idle();
      if (dcBuyRefused(r)) return;
      final shown = await subPayBank(context, ref, r, title: title, again: buy, onRetry: () => _pay(plan));
      if (mounted && shown) setState(() => _sent = true);
      return;
    }
    if (_method == 'crypto' && !_monthly && (due == null || due > 0)) {
      final asset = await subPickAsset(context, ref, due ?? plan.annualPrice);
      if (asset == null || !mounted) return idle();
      final r = await SubscriptionApi.checkout(
          plan: plan.code, billing: 'annual', payMethod: 'crypto', asset: asset.code, locale: lang, earlyStart: _early, codes: codes);
      if (!mounted) return;
      idle();
      if (dcBuyRefused(r)) return;
      await subPayCrypto(context, ref, r, asset, title: title, onRetry: () => _pay(plan));
      if (mounted && r.success) setState(() => _sent = true);
      return;
    }
    // Sleva pokryje celou roční cenu → server předplatné rovnou zapne
    // (`free:true`, bez platby); kartu nabízí i místo krypta.
    final r = await SubscriptionApi.checkout(
        plan: plan.code, billing: _billing, payMethod: 'card', locale: lang, earlyStart: _early, codes: codes);
    if (!mounted) return;
    idle();
    if (dcBuyRefused(r)) return;
    // Stránka Stripe se otevřela → čekáme na výsledek ze serveru; neotevřela
    // se / server odmítl → zůstává objednávka s možností zkusit znovu.
    final opened = await subFinishCard(context, ref, r, onRetry: () => _pay(plan));
    if (mounted && opened) setState(() => _sent = true);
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
    final bank = !_monthly && watchPayCaps(ref).bankFor('subscription_annual');
    final methods = {
      'card': tr.tr('subPayCard'),
      if (crypto) 'crypto': tr.tr('cryptoPayRow'),
      if (bank) 'bank': tr.tr('bankPayRow'),
    };
    final a = subTermArgs(offer: offer, and: tr.tr('subListAnd'), daysWord: tr.daysWord);
    if (_sent) {
      // Stav VŽDY ze serveru (po návratu ze stránky Stripe se načte znovu):
      // zaplaceno = aktivní; nedokončeno = nic se nestrhlo, jde zkusit znovu.
      final mine = ref.watch(mySubscriptionProvider).valueOrNull;
      final active = mine?.isActive ?? false;
      return SubScaffold(title: tr.tr('subCheckoutTitle'), onBack: back, children: [
        SubCard(
          key: ValueKey(active ? 'sub-checkout-active' : 'sub-checkout-sent'),
          highlight: true,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            SubText.title(tr.tr(active ? 'subCheckoutActive' : 'subCheckoutSentTitle')),
            const SizedBox(height: 4),
            SubText(tr.tr(active ? 'subCheckoutActiveText' : 'subCheckoutSentText')),
            const SizedBox(height: 12),
            SubPrimaryButton(
              label: tr.tr(active ? 'subManageTitle' : 'subCheckoutCheck'),
              onTap: () {
                ref.invalidate(mySubscriptionProvider);
                context.pushReplacement(kSubManageRoute);
              },
            ),
            if (!active) ...[
              const SizedBox(height: 8),
              SubSecondaryButton(
                key: const ValueKey('sub-checkout-retry'),
                label: tr.tr('subCheckoutRetry'),
                onTap: () => setState(() => _sent = false),
              ),
            ],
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
        price: Money.czk(dcLive?.firstAmount ?? (_monthly ? plan.monthlyPrice : plan.annualPrice)),
        onDark: true,
        busy: _busy,
        onTap: _ready ? () => _pay(plan) : null,
      ),
      children: [
        SubCard(
          highlight: true,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              const MgIcon(MgIcons.crown, size: 22, color: MgColors.routeGreen),
              const SizedBox(width: 8),
              Expanded(child: SubText.title(name)),
              if (plan.code == kSubRecommendedPlan) SubBadge(tr.tr('subRecommended'), neon: true),
            ]),
            const SizedBox(height: 4),
            SubText.big(price),
            if (!_monthly && plan.annualSaving > 0) ...[
              const SizedBox(height: 6),
              Align(
                alignment: Alignment.centerLeft,
                child: SubBadge(tr.trArgs('subAnnualSaving', {'price': Money.czk(plan.annualSaving)}), caps: false),
              ),
            ],
            const SizedBox(height: 12),
            SubChoice<String>(
              options: {
                'monthly': tr.tr('subMonthly'),
                'annual': tr.trArgs('subAnnual', {'pct': offer.annualDiscountPct}),
              },
              value: _billing,
              onChanged: (v) {
                setState(() {
                  _billing = v;
                  if (v == 'monthly') _method = 'card';
                });
                dcRequote();
              },
            ),
            const SizedBox(height: 10),
            SubParamLine(icon: MgIcons.calendarCheck, label: tr.tr('subParamMaxDays'), value: subDaysLabel(tr, plan.maxRentalDays)),
            SubParamLine(icon: MgIcons.pause, label: tr.tr('subParamPause'), value: subDaysLabel(tr, plan.pauseDays)),
            SubParamLine(icon: MgIcons.pin, label: tr.tr('subParamBranches'), value: tr.tr(subBranchesKey(plan.staffedBranches))),
            SubParamLine(icon: MgIcons.truck, label: tr.tr('subParamDelivery'), value: subDeliveryLabel(tr, plan)),
          ]),
        ),
        if (offer.discountCodes)
          SubCodeCard(
            codes: dcCodes,
            quote: dcLive,
            busy: dcBusy,
            error: dcError,
            months: offer.periodMonths,
            onApply: dcApply,
            onRemove: dcRemove,
            onRetry: dcRequote,
          ),
        SubCard(
          key: const ValueKey('sub-precontract'),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SubText.title(tr.tr('subPreTitle')),
            const SizedBox(height: 6),
            SubText(_monthly ? tr.trArgs('subPrePayMonthly', a) : tr.tr('subPrePayAnnual')),
            const SizedBox(height: 6),
            SubText(tr.trArgs('subPreCommit', {'months': offer.periodMonths})),
            const SizedBox(height: 6),
            SubText(_method == 'card'
                ? tr.trArgs(offer.renewalChargeDaysBefore > 0 ? 'subPreRenewCardDays' : 'subPreRenewCard', a)
                : tr.trArgs(offer.renewalNoticeDays.isNotEmpty ? 'subPreRenewOtherDays' : 'subPreRenewOther', a)),
            const SizedBox(height: 6),
            SubText(tr.trArgs('subPreWithdraw', {'days': offer.withdrawalDays})),
            const SizedBox(height: 8),
            SubSecondaryButton(
              key: const ValueKey('sub-contract-full'),
              label: tr.tr('subPreContract'),
              // Plné znění přímo v appce (zadání majitele 2026-12-18).
              onTap: () => showLegalSample(context, 'subscription_contract', tr.tr('docSubscriptionContract')),
            ),
          ]),
        ),
        if (!_monthly)
          SubCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              SubText.title(tr.tr('subPayMethod')),
              const SizedBox(height: 8),
              SubChoice<String>(
                options: methods,
                value: methods.containsKey(_method) ? _method : 'card',
                onChanged: (v) {
                  setState(() => _method = v);
                  dcRequote();
                },
              ),
            ]),
          ),
        if (subCompanyOffered(ref, offer))
          BillingCompanySection(ctrl: _company, note: tr.tr('subCompanyNote')),
        if (ref.watch(profileProvider).valueOrNull case final Map<String, dynamic> prof)
          SubIdentityCard(profile: prof),
        if (_needDob)
          SubCard(
            key: const ValueKey('sub-dob'),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              SubText.title(tr.tr('subDobTitle')),
              const SizedBox(height: 4),
              SubText(tr.tr('subDobNote')),
              const SizedBox(height: 8),
              SubSecondaryButton(
                key: const ValueKey('sub-dob-pick'),
                label: _dob == null
                    ? tr.tr('subDobPick')
                    : '${_dob!.day}. ${_dob!.month}. ${_dob!.year}',
                onTap: _pickDob,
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
              label: tr.trArgs('subConsentEarly', a),
              note: tr.trArgs('subConsentEarlyNote', a),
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
