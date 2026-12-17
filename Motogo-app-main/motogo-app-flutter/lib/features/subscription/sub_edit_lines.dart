import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import 'subscription_models.dart';

/// Věta o ceně úpravy výpůjčky z předplatného ze suchého běhu
/// `subscription_change_booking`: doplatek za dny navíc / vratka / zdarma —
/// vždy s důvodem. Fakta b7 (`plan_name`, `limit_days`, `storno_reason`)
/// se použijí, když je server pošle; jinak dosavadní věty.
/// [shortening] = zákazník jen zkracuje (stejná motorka, méně dní) — jen
/// tam je `storno_reason: no_refund` jednoznačný (u prodloužení ho server
/// posílá také).
String subEditPriceLine(AppTranslations tr, SubResult q, {bool shortening = false}) {
  final plan = q.str('plan_name') ?? '';
  final limit = q.numOf('limit_days').toInt();
  if (q.flag('payment_required')) {
    final args = {'n': q.payableExtraDays, 'price': Money.czk(q.numOf('net_diff'))};
    return plan.isNotEmpty && limit > 0
        ? tr.trArgs('subEdExtraDaysPlan', {...args, 'plan': plan, 'limit': limit})
        : tr.trArgs('subEdExtraDays', args);
  }
  final refund = q.numOf('refund_amount');
  if (refund > 0) {
    final args = {'amount': Money.czk(refund), 'pct': q.numOf('storno_pct').toInt()};
    return switch (q.str('storno_reason')) {
      'free_cancel_not_picked_up' => tr.trArgs('subEdRefundFree', args),
      'storno_tier' => tr.trArgs('subEdRefundTier', args),
      _ => tr.trArgs('subEdRefund', args),
    };
  }
  if (shortening && q.str('storno_reason') == 'no_refund') return tr.tr('subEdNoRefund');
  return plan.isNotEmpty ? tr.trArgs('subEdFreePlan', {'plan': plan}) : tr.tr('subEdFree');
}
