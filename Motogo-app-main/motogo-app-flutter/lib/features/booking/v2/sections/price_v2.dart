import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/i18n/i18n_provider.dart';
import '../../../../core/v2/icons/mg_icon.dart';
import '../../../../core/v2/tokens/mg_colors.dart';
import '../../../../core/v2/tokens/mg_type.dart';
import '../../../../core/v2/widgets/mg_buttons.dart';
import '../../../../core/v2/widgets/mg_price.dart';
import '../../../../core/v2/widgets/mg_word_fit.dart';
import '../../../loyalty/loyalty_provider.dart';
import '../../../loyalty/rank_names.dart';
import '../../../payment/booking_upsell_provider.dart';
import '../../../subscription/booking/sub_price_labels.dart';
import '../../booking_models.dart';
import '../../price_calculator.dart';
import '../booking_v2_parts.dart';

/// v2 look of `BookingFormPriceSection` (V branch): the white receipt with
/// EXACTLY the old rows and conditions (bike × days, extras at rank price,
/// delivery / return fee, discount, loyalty, late pickup, no deposit) and
/// the dark total box (`totalFinal`, the same `bd.total`, VAT note, rank
/// savings chip). A failed loyalty load is said out loud with a retry.
class BookingPriceV2 extends ConsumerWidget {
  final BookingDraft draft;
  final PriceBreakdown bd;
  final int dayCount;
  final List<SelectedExtra>? pricedExtras;

  /// Card margin (null = the form's 16 / 12 inset; the payment page draws
  /// it inside its own gutter → zero).
  final EdgeInsetsGeometry? margin;

  /// Bundled e-shop add-ons (payment page): listed as rows and counted in
  /// the total box, so the big total = the real charge (G-267, as the old
  /// `PriceSummaryCard`).
  final List<BookingUpsellItem> upsell;

  const BookingPriceV2({
    super.key,
    required this.draft,
    required this.bd,
    required this.dayCount,
    this.pricedExtras,
    this.margin,
    this.upsell = const [],
  });

  /// The old `PriceSummaryCard` delivery label: "(km × 40 + 1 000)".
  static String deliveryLabel(String prefix, double fee) {
    if (fee >= PriceCalculator.deliveryBase) {
      final km = (fee - PriceCalculator.deliveryBase) / PriceCalculator.deliveryPerKm;
      if (km > 0) return '$prefix (${km.toStringAsFixed(0)} km × 40 + 1 000)';
    }
    return prefix;
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tr = t(context);
    final loyalty = ref.watch(loyaltyStatusProvider);
    Widget row(String label, String value, {bool ok = false, bool subtle = false, String? icon}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 5),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (icon != null) ...[
              Padding(padding: const EdgeInsets.only(top: 1), child: MgIcon(icon, size: 16, color: MgColors.link)),
              const SizedBox(width: 6),
            ],
            Expanded(
              child: MgWordFit(
                child: Text(label,
                    style: MgType.small.copyWith(
                        fontWeight: subtle ? FontWeight.w600 : FontWeight.w700, color: subtle ? MgColors.meta : MgColors.body2)),
              ),
            ),
            const SizedBox(width: 10),
            Text(value,
                style: MgType.tab(MgType.small.copyWith(
                    fontWeight: FontWeight.w800, color: ok ? MgColors.link : (subtle ? MgColors.meta : MgColors.ink)))),
          ]),
        );
    final dc = dayCount;
    // Předplatné: proč je řádek zdarma / za sazbu tarifu (jen popisky).
    final sp = ref.watch(bookingSubPriceInfoProvider);
    String free(String l) => sp?.free(tr, l) ?? l;
    String deliv(String l, double fee) => sp?.delivery(tr, l) ?? deliveryLabel(l, fee);
    return BkCard(
      margin: margin ?? const EdgeInsets.fromLTRB(16, 12, 16, 0),
      icon: MgIcons.receipt,
      title: tr.priceSummary,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        row(free('${tr.motorcycle} × ${bkDays(tr, dc)}'), bkMoney(bd.basePrice)),
        for (final e in (pricedExtras ?? draft.extras))
          row(
              (e.price == 0 ? free : (String l) => l)('${extraLabel(tr.tr, e.id, e.name)}'
                  '${e.size != null ? ' (${tr.tr('sizeAbbr')} ${extraSizeLabel(tr.tr, e.size!)})' : ''}'),
              e.price == 0 ? tr.tr('gearFree') : '+${bkMoney(e.price * e.quantity)}',
              ok: e.price == 0),
        if (bd.pickupDeliveryFee > 0)
          row(deliv(tr.tr('deliveryFee'), bd.pickupDeliveryFee), '+${bkMoney(bd.pickupDeliveryFee)}'),
        if (bd.returnDeliveryFee > 0)
          row(deliv(tr.tr('returnFee'), bd.returnDeliveryFee), '+${bkMoney(bd.returnDeliveryFee)}'),
        for (final u in upsell) row(u.name, '+${bkMoney(u.price)}'),
        if (bd.discountTotal > 0) row(tr.tr('discountLabel'), '−${bkMoney(bd.discountTotal)}', ok: true),
        if (bd.loyaltyDiscount > 0)
          row(
            tr
                .tr('loyaltyDiscountLabel')
                .replaceAll('{rank}', localizedRankName(tr, bd.loyaltyLevel, bd.loyaltyRankName ?? ''))
                .replaceAll('{pct}', '${bd.loyaltyPercent}'),
            '−${bkMoney(bd.loyaltyDiscount)}',
            ok: true,
          ),
        // G-268: the old note "rank discount only for app bookings".
        if (bd.loyaltyDiscount > 0)
          Padding(
            padding: const EdgeInsets.only(bottom: 4),
            child: Text(tr.tr('loyaltyAppOnly'), style: MgType.small.copyWith(color: MgColors.meta, fontSize: 12)),
          ),
        if (bd.latePickupDiscount > 0) row(tr.tr('latePickupDiscountLabel'), '−${bkMoney(bd.latePickupDiscount)}', ok: true),
        row(tr.tr('depositNotCharged'), bkMoney(0), subtle: true, icon: MgIcons.checkCircle),
        if (loyalty.hasError && !loyalty.isLoading) ...[
          const SizedBox(height: 6),
          // Retry under the message: beside it the text column got too
          // narrow for its words in long languages.
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Padding(padding: const EdgeInsets.only(top: 1), child: MgIcon(MgIcons.info, size: 16, color: MgColors.warn)),
            const SizedBox(width: 6),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                MgWordFit(child: Text(tr.tr('v2BkLoyaltyFail'), style: MgType.small.copyWith(color: MgColors.warn))),
                MgBtnText(label: tr.tr('eoRetry'), onTap: () => ref.invalidate(loyaltyStatusProvider)),
              ]),
            ),
          ]),
        ],
        const SizedBox(height: 12),
        MgTotalBox(
          eyebrow: tr.totalFinal,
          value: bkMoney(bd.total + upsell.fold<double>(0, (s, u) => s + u.price)),
          sub: tr.tr('priceVatNote'),
          // „jen vzhled“: sleva za rank je v rozpisu výš (jako v původní
          // appce) — žádný čip navíc v celkové částce.
        ),
      ]),
    );
  }
}
