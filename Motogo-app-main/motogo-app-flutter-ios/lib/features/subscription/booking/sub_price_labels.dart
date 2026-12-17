import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/currency.dart';
import '../../../core/i18n/i18n_provider.dart';
import 'sub_booking.dart';

/// Proč je řádek ceny rozpracované rezervace zdarma / za jinou sazbu
/// (zadání majitele 2026-12-17: u každé ceny předplatitele stojí důvod).
/// Jen popisky — částky dál počítá server a `subDisplayBreakdown`.
class SubPriceInfo {
  /// Název tarifu z odpovědi serveru (`subscription_check_booking` /
  /// `get_my_subscription`); prázdný = věta bez názvu.
  final String plan;

  /// Výpůjčka se uhradí z předplatného → nájem i doplňky 0 Kč.
  final bool covered;

  /// Přistavení / odvoz sazbou tarifu (`delivery_km_rate` ze serveru).
  final num? kmRate;
  const SubPriceInfo({required this.plan, required this.covered, this.kmRate});

  /// Řádek za 0 Kč: „{label} — zdarma v rámci předplatného {plan}“.
  String free(AppTranslations tr, String label) =>
      covered ? tr.trArgs('subPrFree', {'label': label, 'plan': plan}).trim() : label;

  /// Placené přistavení: „{label} — sazbou tarifu {plan}: {rate}/km“;
  /// null = běžná sazba (popisek zůstává jako dnes).
  String? delivery(AppTranslations tr, String label) => kmRate == null
      ? null
      : tr.trArgs('subPrDelivery', {'label': label, 'plan': plan, 'rate': Money.czk(kmRate!)});
}

/// Popisky pro stav formuláře; null = zákazník bez předplatného / nic se
/// u ceny nemění (běžná rezervace bez slevy na dopravu).
SubPriceInfo? subPriceInfoOf(SubBookingState? s) {
  if (s == null) return null;
  final rate = s.sub.deliveryDiscount ? s.sub.deliveryKmRate : null;
  if (!s.applies && rate == null) return null;
  final plan = s.check?.planName.isNotEmpty == true ? s.check!.planName : s.sub.planName;
  return SubPriceInfo(plan: plan, covered: s.applies, kmRate: rate);
}

final bookingSubPriceInfoProvider = Provider<SubPriceInfo?>((ref) => subPriceInfoOf(ref.watch(bookingSubStateProvider)));
