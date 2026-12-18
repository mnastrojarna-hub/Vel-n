import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/v2/flag/v2_scope.dart';
import '../../core/v2/icons/mg_icon.dart';
import '../../core/v2/tokens/mg_colors.dart';
import '../../core/v2/tokens/mg_type.dart';
import '../../core/v2/motion/mg_anim.dart';
import '../booking/my_vouchers.dart';
import '../booking/v2/promo_sheet_v2.dart';
import 'sub_ui.dart';
import 'subscription_models.dart';

/// Karta „Slevový kód nebo poukaz“ v koupi předplatného (spec §7): stejný
/// postup jako kód u rezervace — „Mám slevový kód…“ → list s polem, vlastní
/// poukazy klepnutím, „Uplatnit“; uplatněné kódy s „Odebrat“; pod tím cena
/// ze serveru (běžná cena, sleva, po slevě, rozpis splátek, „Zaplatíš teď“).
class SubCodeCard extends StatelessWidget {
  final List<String> codes;
  final SubQuote? quote;
  final bool busy;
  final String? error;
  final int months;
  final Future<String?> Function(String code) onApply;
  final ValueChanged<String> onRemove;
  final VoidCallback onRetry;

  const SubCodeCard({
    super.key,
    required this.codes,
    required this.quote,
    required this.busy,
    required this.error,
    required this.months,
    required this.onApply,
    required this.onRemove,
    required this.onRetry,
  });

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final byCode = {for (final c in quote?.codes ?? const <SubCode>[]) c.code.toUpperCase(): c};
    return SubCard(
      key: const ValueKey('sub-dc-card'),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          const MgIcon(MgIcons.tag, size: 20, color: MgColors.routeGreen),
          const SizedBox(width: 8),
          Expanded(child: SubText.title(tr.tr('subDcTitle'))),
        ]),
        const SizedBox(height: 10),
        _AddRow(label: tr.tr('subDcAdd'), onTap: () => _open(context)),
        for (final c in codes) _CodeRow(code: c, info: byCode[c], onRemove: () => onRemove(c)),
        if (busy) ...[
          const SizedBox(height: 10),
          const LinearProgressIndicator(key: ValueKey('sub-dc-busy'), minHeight: 3),
        ],
        if (error != null) ...[
          const SizedBox(height: 10),
          Text(error!, key: const ValueKey('sub-dc-error'), style: MgType.small.copyWith(color: MgColors.err, fontWeight: FontWeight.w700)),
        ],
        if (codes.isNotEmpty && quote == null && !busy)
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(key: const ValueKey('sub-dc-retry'), onPressed: onRetry, child: Text(tr.tr('retry'))),
          ),
        if (quote case final SubQuote q) SubQuoteLines(q),
        const SizedBox(height: 10),
        SubText.meta(tr.trArgs('subDcNote', {'months': months})),
      ]),
    );
  }

  /// List (v2) / dialog (starý vzhled) s polem — stejný jako u rezervace.
  void _open(BuildContext context, {String? prefill}) {
    final ctrl = TextEditingController(text: prefill ?? '');
    String? err;
    var loading = false;
    Future<void> apply(BuildContext ctx, StateSetter ss) async {
      if (loading || ctrl.text.trim().isEmpty) return;
      ss(() {
        loading = true;
        err = null;
      });
      final e = await onApply(ctrl.text);
      if (!ctx.mounted) return;
      ss(() {
        loading = false;
        err = e;
      });
      if (e == null) Navigator.pop(ctx);
    }

    Widget chips(StateSetter ss) => Consumer(
          builder: (_, ref, __) => MyVoucherChips(
            vouchers: unusedVouchers(ref.watch(myVouchersProvider).valueOrNull, codes),
            busy: loading,
            onUse: (code) => ss(() {
              ctrl.text = code;
              err = null;
            }),
          ),
        );

    if (MgV2.peek(context)) {
      showPromoSheetV2(context,
          ctrl: ctrl, autofocus: prefill == null, error: () => err, loading: () => loading, apply: apply, voucherChips: chips);
      return;
    }
    final tr = t(context);
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, ss) => AlertDialog(
          title: Text(tr.tr('subDcTitle')),
          content: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              chips(ss),
              TextField(
                key: const ValueKey('sub-dc-field'),
                controller: ctrl,
                autofocus: true,
                textCapitalization: TextCapitalization.characters,
                onSubmitted: (_) => apply(ctx, ss),
                decoration: InputDecoration(hintText: tr.tr('subDcHint'), border: const OutlineInputBorder()),
              ),
              if (err != null)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(err!, style: const TextStyle(fontSize: 12, color: Color(0xFFEF4444))),
                ),
            ]),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: Text(tr.tr('cancel'))),
            TextButton(
              key: const ValueKey('sub-dc-apply'),
              onPressed: loading ? null : () => apply(ctx, ss),
              child: Text(tr.tr(loading ? 'subDcWait' : 'subDcApply')),
            ),
          ],
        ),
      ),
    );
  }
}

class _AddRow extends StatelessWidget {
  final String label;
  final VoidCallback onTap;
  const _AddRow({required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        label: label,
        excludeSemantics: true,
        child: MgPress(
          key: const ValueKey('sub-dc-add'),
          onTap: onTap,
          child: Container(
            constraints: const BoxConstraints(minHeight: 52),
            padding: const EdgeInsets.symmetric(horizontal: 14),
            decoration: BoxDecoration(
              color: MgColors.surface,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: MgColors.lineInput, width: 1.5),
            ),
            child: Row(children: [
              const MgIcon(MgIcons.plus, size: 20, color: MgColors.link),
              const SizedBox(width: 10),
              Expanded(child: Text(label, style: MgType.body.copyWith(fontWeight: FontWeight.w800, color: MgColors.link))),
              const MgIcon(MgIcons.chevronRight, size: 18, color: MgColors.link),
            ]),
          ),
        ),
      );
}

class _CodeRow extends StatelessWidget {
  final String code;
  final SubCode? info;
  final VoidCallback onRemove;
  const _CodeRow({required this.code, required this.info, required this.onRemove});

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final i = info;
    final what = i == null
        ? code
        : '$code (${i.percent ? '−${i.value.toStringAsFixed(0)} %' : '−${Money.czk(i.amount)}'})';
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Container(
        key: ValueKey('sub-dc-code-$code'),
        padding: const EdgeInsets.only(left: 12),
        decoration: BoxDecoration(
          color: MgColors.tintOk,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: MgColors.tintOkBorder),
        ),
        child: Row(children: [
          MgIcon(i?.voucher ?? false ? MgIcons.gift : MgIcons.checkCircle, size: 18, color: MgColors.link),
          const SizedBox(width: 8),
          Expanded(child: Text(what, style: MgType.small.copyWith(fontWeight: FontWeight.w800, color: MgColors.onTintOk))),
          Semantics(
            button: true,
            label: tr.trArgs('subDcRemove', {'code': code}),
            excludeSemantics: true,
            child: MgPress(
              key: ValueKey('sub-dc-remove-$code'),
              onTap: onRemove,
              child: const SizedBox(width: 48, height: 44, child: Center(child: MgIcon(MgIcons.close, size: 18, color: MgColors.onTintOk))),
            ),
          ),
        ]),
      ),
    );
  }
}

/// Cena se slevou ze serveru: běžná cena, sleva po kódech, po slevě,
/// rozpis splátek (stejné částky sloučené) a „Zaplatíš teď“.
class SubQuoteLines extends StatelessWidget {
  final SubQuote q;
  const SubQuoteLines(this.q, {super.key});

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final monthly = q.billing == 'monthly';
    return Column(key: const ValueKey('sub-dc-quote'), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const SizedBox(height: 12),
      const Divider(height: 1, color: MgColors.line),
      const SizedBox(height: 8),
      SubRow(tr.tr(monthly ? 'subDcListMonthly' : 'subDcListAnnual'), Money.czk(q.listPrice)),
      for (final c in q.codes) SubRow(tr.trArgs('subDcLine', {'code': c.code}), '−${Money.czk(c.amount)}'),
      SubRow(tr.tr('subDcAfter'), Money.czk(q.total)),
      if (monthly && q.schedule.isNotEmpty) ...[
        const SizedBox(height: 8),
        SubText.meta(tr.tr('subDcSchedTitle')),
        for (final (from, to, amount) in subScheduleGroups(q.schedule))
          SubRow(
              from == to
                  ? tr.trArgs('subDcSchedOne', {'from': from})
                  : tr.trArgs('subDcSchedRange', {'from': from, 'to': to}),
              Money.czk(amount)),
      ],
      const SizedBox(height: 8),
      Container(
        key: const ValueKey('sub-dc-paynow'),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(
          color: MgColors.tintOk,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: MgColors.tintOkBorder),
        ),
        child: Row(children: [
          Expanded(child: Text(tr.tr('subDcPayNow'), style: MgType.body.copyWith(fontWeight: FontWeight.w800, color: MgColors.onTintOk))),
          Text(Money.czk(q.firstAmount), style: MgType.h3.copyWith(color: MgColors.onTintOk)),
        ]),
      ),
      if (q.firstAmount <= 0) ...[
        const SizedBox(height: 8),
        SubText(tr.tr(monthly ? 'subDcFreeMonthly' : 'subDcFreeAnnual'), key: const ValueKey('sub-dc-free')),
      ],
    ]);
  }
}

/// „Moje předplatné“: uplatněný kód, zbývající sleva / zánik přechodem na
/// vyšší tarif (spec §4). Bez `discount` od serveru se nic neukáže.
class SubMyDiscountLines extends StatelessWidget {
  final SubMyDiscount d;
  const SubMyDiscountLines(this.d, {super.key});

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    return Column(key: const ValueKey('sub-my-discount'), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SubRow(tr.tr('subDcMyTitle'), tr.trArgs('subDcMyLine', {'codes': d.label, 'price': Money.czk(d.total)})),
      if (d.active && d.remaining > 0) SubText.meta(tr.trArgs('subDcMyLeft', {'price': Money.czk(d.remaining)})),
      if (d.endedByUpgrade) SubText.meta(tr.tr('subDcMyEnded')),
    ]);
  }
}
