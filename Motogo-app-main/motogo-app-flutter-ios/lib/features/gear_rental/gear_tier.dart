import 'dart:math' as math;

/// Stupňovaný ceník výpůjčky výbavy (zrcadlo SQL `_gear_tier_total`, web
/// `js/gear-tier.js`): první den + [next] za 2.–7. den + [long] od 8. dne.
/// Chybí-li [next], platí cena prvního dne (stejná cena za každý den);
/// chybí-li [long], platí [next]. Závaznou cenu počítá VŽDY server.
double gearTierTotal(double first, double? next, double? long, int days) {
  if (days <= 0) return 0;
  final n = next ?? first;
  final l = long ?? n;
  return first + n * math.min(days - 1, 6) + l * math.max(days - 7, 0);
}

double? gearNumOrNull(Object? v) => v is num ? v.toDouble() : double.tryParse('${v ?? ''}');
