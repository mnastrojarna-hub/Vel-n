import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../features/booking/booking_models.dart';
import '../features/booking/booking_ui_helpers.dart';
import 'i18n/i18n_provider.dart';
import '../features/loyalty/rank_names.dart';
import 'currency.dart';
import 'v2/flag/v2_scope.dart';
import '../features/booking/v2/sections/price_v2.dart';
import '../features/subscription/booking/sub_price_labels.dart';

/// Price breakdown summary card inside the booking form.
class BookingFormPriceSection extends ConsumerWidget {
  const BookingFormPriceSection({
    super.key,
    required this.draft,
    required this.bd,
    required this.dayCount,
    this.pricedExtras,
  });

  final BookingDraft draft;
  final PriceBreakdown bd;
  final int dayCount;

  /// Doplňky s cenami dle věrnostního ranku (`effectiveExtrasProvider`) —
  /// od [loyaltyFreeGearLevel] je placená výbava za 0 Kč. Když není předané,
  /// použijí se ceny z draftu (fallback = původní chování).
  final List<SelectedExtra>? pricedExtras;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // v2 vzhled (kill-switch app_v2_ui): stejné řádky a součet.
    if (MgV2.on(context)) {
      return BookingPriceV2(draft: draft, bd: bd, dayCount: dayCount, pricedExtras: pricedExtras);
    }
    final dc = dayCount;
    // Předplatné: proč je řádek zdarma / za sazbu tarifu (jen popisky).
    final sp = ref.watch(bookingSubPriceInfoProvider);
    String free(String l) => sp?.free(t(context), l) ?? l;
    String deliv(String l) => sp?.delivery(t(context), l) ?? l;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(18),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.06),
              blurRadius: 12,
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              t(context).priceSummary,
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w800,
                decoration: TextDecoration.none,
              ),
            ),
            const SizedBox(height: 10),
            bookingPriceRow(
              free('${t(context).motorcycle} × $dc ${dc == 1 ? t(context).tr("day1") : dc < 5 ? t(context).tr("days24") : t(context).tr("days5")}'),
              '${Money.czk(bd.basePrice)}',
            ),
            for (final e in (pricedExtras ?? draft.extras))
              bookingPriceRow(
                e.price == 0 ? free(e.name) : e.name,
                e.price == 0
                    ? t(context).tr('gearFree')
                    : '+${Money.czk((e.price * e.quantity))}',
              ),
            if (bd.pickupDeliveryFee > 0)
              bookingPriceRow(
                deliv(t(context).tr('deliveryFee')),
                '+${Money.czk(bd.pickupDeliveryFee)}',
              ),
            if (bd.returnDeliveryFee > 0)
              bookingPriceRow(
                deliv(t(context).tr('returnFee')),
                '+${Money.czk(bd.returnDeliveryFee)}',
              ),
            if (bd.discountTotal > 0)
              bookingPriceRow(
                t(context).tr('discountLabel'),
                '−${Money.czk(bd.discountTotal)}',
                color: const Color(0xFF1A8A18),
              ),
            // Věrnostní sleva — total ji odečítal, ale řádek chyběl, takže
            // se položky nesčítaly na výslednou částku (a zákazník o svém
            // hlavním benefitu za používání appky vůbec nevěděl).
            if (bd.loyaltyDiscount > 0)
              bookingPriceRow(
                t(context)
                    .tr('loyaltyDiscountLabel')
                    .replaceAll('{rank}',
                        localizedRankName(t(context), bd.loyaltyLevel, bd.loyaltyRankName ?? ''))
                    .replaceAll('{pct}', '${bd.loyaltyPercent}'),
                '−${Money.czk(bd.loyaltyDiscount)}',
                color: const Color(0xFF1A8A18),
              ),
            // Sleva 50 % na 1. den (pozdní vyzvednutí >=12:00, >=2 dny) —
            // total ji vždy obsahoval, řádek chyběl a rozpis neseděl na součet.
            if (bd.latePickupDiscount > 0)
              bookingPriceRow(
                t(context).tr('latePickupDiscountLabel'),
                '−${Money.czk(bd.latePickupDiscount)}',
                color: const Color(0xFF1A8A18),
              ),
            bookingPriceRow('✓ ${t(context).tr('depositNotCharged')}', Money.czk(0), subtle: true),
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 8),
              child: Divider(color: Color(0xFFD4E8E0), height: 1),
            ),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  t(context).totalFinal,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w900,
                    decoration: TextDecoration.none,
                  ),
                ),
                Text(
                  '${Money.czk(bd.total)}',
                  style: const TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w900,
                    color: Color(0xFF1A8A18),
                    decoration: TextDecoration.none,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              t(context).tr('priceVatNote'),
              style: TextStyle(
                fontSize: 9,
                color: Color(0xFF8AAB99),
                decoration: TextDecoration.none,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
