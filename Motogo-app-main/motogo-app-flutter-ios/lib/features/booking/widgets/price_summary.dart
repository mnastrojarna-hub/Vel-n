import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme.dart';
import '../../../core/i18n/i18n_provider.dart';
import '../../payment/booking_upsell_provider.dart';
import '../booking_models.dart';
import '../../loyalty/rank_names.dart';
import '../price_calculator.dart';
import '../../../core/currency.dart';
import '../../subscription/booking/sub_price_labels.dart';

/// Price summary card — mirrors the .pr rows from templates-booking-form2.js.
/// Shows every item that defines the price, with km×40+1000 delivery detail.
class PriceSummaryCard extends ConsumerWidget {
  final PriceBreakdown breakdown;
  final List<SelectedExtra> extras;
  final List<BookingUpsellItem> upsellItems;

  const PriceSummaryCard({
    super.key,
    required this.breakdown,
    this.extras = const [],
    this.upsellItems = const [],
  });

  double get _upsellTotal =>
      upsellItems.fold(0, (s, i) => s + i.price);

  double get _totalWithUpsell => breakdown.total + _upsellTotal;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tr = t(context);
    // Předplatné: proč je řádek zdarma / za sazbu tarifu (jen popisky).
    final sp = ref.watch(bookingSubPriceInfoProvider);
    String free(String l) => sp?.free(tr, l) ?? l;
    String deliv(String l, double fee) => sp?.delivery(tr, l) ?? _deliveryLabel(l, fee);
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(MotoGoTheme.radiusLg),
        boxShadow: [BoxShadow(color: MotoGoColors.black.withValues(alpha: 0.06), blurRadius: 12)],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(t(context).priceSummary, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: MotoGoColors.black)),
          const SizedBox(height: 10),

          // Base price
          _PriceRow(
            label: free('${tr.motorcycle} × ${breakdown.days} ${tr.daysWord(breakdown.days)}'),
            value: '${Money.czk(breakdown.basePrice)}',
          ),

          // Individual extras (each item separately)
          for (final extra in extras)
            _PriceRow(
              label: (extra.price == 0 ? free : (String l) => l)('${extraLabel(tr.tr, extra.id, extra.name)}'
                  '${extra.size != null ? ' (${tr.tr('sizeAbbr')} ${extraSizeLabel(tr.tr, extra.size!)})' : ''}'),
              // Od [loyaltyFreeGearLevel] je gear za 0 Kč → „Zdarma".
              value: extra.price == 0
                  ? t(context).tr('gearFree')
                  : '+${Money.czk((extra.price * extra.quantity))}',
            ),

          // Pickup delivery with km × 40 + 1000 detail
          if (breakdown.pickupDeliveryFee > 0)
            _PriceRow(
              label: deliv(t(context).tr('deliveryLabel'), breakdown.pickupDeliveryFee),
              value: '+${Money.czk(breakdown.pickupDeliveryFee)}',
            ),

          // Return delivery with km × 40 + 1000 detail
          if (breakdown.returnDeliveryFee > 0)
            _PriceRow(
              label: deliv(t(context).tr('returnDelivery'), breakdown.returnDeliveryFee),
              value: '+${Money.czk(breakdown.returnDeliveryFee)}',
            ),

          // Upsell items from "Doporučujeme k rezervaci"
          for (final item in upsellItems)
            _PriceRow(
              label: item.name,
              value: '+${Money.czk(item.price)}',
            ),

          // Discount (promo kód / voucher)
          if (breakdown.discountTotal > 0)
            _PriceRow(
              label: tr.tr('discountLabel'),
              value: '−${Money.czk(breakdown.discountTotal)}',
              valueColor: MotoGoColors.greenDarker,
              valueBold: true,
            ),

          // Sleva 50 % na 1. den při pozdním vyzvednutí (>=12:00, >=2 dny)
          if (breakdown.latePickupDiscount > 0)
            _PriceRow(
              label: t(context).tr('latePickupDiscountLabel'),
              value: '−${Money.czk(breakdown.latePickupDiscount)}',
              valueColor: MotoGoColors.greenDarker,
              valueBold: true,
            ),

          // Věrnostní sleva (ranky) — JEN pro rezervace v aplikaci
          if (breakdown.loyaltyDiscount > 0) ...[
            _PriceRow(
              label: '★ ${tr.tr('loyaltyDiscountLabel').replaceAll('{rank}', localizedRankName(tr, breakdown.loyaltyLevel, breakdown.loyaltyRankName ?? '')).replaceAll('{pct}', '${breakdown.loyaltyPercent}')}',
              value: '−${Money.czk(breakdown.loyaltyDiscount)}',
              valueColor: MotoGoColors.greenDarker,
              valueBold: true,
            ),
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Text(
                t(context).tr('loyaltyAppOnly'),
                style: const TextStyle(fontSize: 9, color: MotoGoColors.g400),
              ),
            ),
          ],

          // Deposit note
          _PriceRow(
            label: tr.tr('depositNotChargedCheck'),
            value: Money.czk(0),
            subtle: true,
          ),

          // Divider
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 8),
            child: Divider(color: MotoGoColors.g200, height: 1),
          ),

          // Total (including upsell)
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                tr.totalFinal,
                style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w900, color: MotoGoColors.black),
              ),
              Text(
                '${Money.czk(_totalWithUpsell)}',
                style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: MotoGoColors.greenDarker),
              ),
            ],
          ),

          const SizedBox(height: 4),
          Text(
            tr.tr('priceVatNote'),
            style: const TextStyle(fontSize: 9, color: MotoGoColors.g400),
          ),
        ],
      ),
    );
  }

  /// Delivery label with km breakdown: "Přistavení (X km × 40 + 1 000)".
  String _deliveryLabel(String prefix, double fee) {
    if (fee >= PriceCalculator.deliveryBase) {
      final km = (fee - PriceCalculator.deliveryBase) / PriceCalculator.deliveryPerKm;
      if (km > 0) {
        return '$prefix (${km.toStringAsFixed(0)} km × 40 + 1 000)';
      }
    }
    return prefix;
  }
}

class _PriceRow extends StatelessWidget {
  final String label;
  final String value;
  final Color? valueColor;
  final bool valueBold;
  final bool subtle;

  const _PriceRow({
    required this.label,
    required this.value,
    this.valueColor,
    this.valueBold = false,
    this.subtle = false,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Flexible(
            child: Text(
              label,
              style: TextStyle(
                fontSize: 12,
                fontWeight: subtle ? FontWeight.w500 : FontWeight.w600,
                color: subtle ? MotoGoColors.g400 : MotoGoColors.g600,
              ),
            ),
          ),
          const SizedBox(width: 8),
          Text(
            value,
            style: TextStyle(
              fontSize: 12,
              fontWeight: valueBold ? FontWeight.w800 : FontWeight.w600,
              color: valueColor ?? (subtle ? MotoGoColors.g400 : MotoGoColors.black),
            ),
          ),
        ],
      ),
    );
  }
}
