import 'package:flutter/material.dart';

import '../../../core/i18n/i18n_provider.dart';
import '../../../core/theme.dart';

/// Cena placeného doplňku ve starém vzhledu: „+690 Kč“ a pod ní malým
/// „za celou výpůjčku“, ať vedle ceny zbude místo na název.
class GearPaidPriceOld extends StatelessWidget {
  final String text;
  final Color color;
  const GearPaidPriceOld(this.text, {super.key, this.color = const Color(0xFF3DBA3A)});

  /// „+690 Kč za celou výpůjčku“.
  static String label(AppTranslations tr, String price) => '+$price ${tr.tr('extraWholeRental')}';

  @override
  Widget build(BuildContext context) {
    final whole = ' ${t(context).tr('extraWholeRental')}';
    final paid = text.endsWith(whole);
    final price = Text(
      paid ? text.substring(0, text.length - whole.length) : text,
      style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: color, decoration: TextDecoration.none),
    );
    if (!paid) return price;
    return ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 96),
      child: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
        price,
        Text(whole.trim(),
            textAlign: TextAlign.end,
            style: const TextStyle(fontSize: 10, color: MotoGoColors.g400, decoration: TextDecoration.none)),
      ]),
    );
  }
}
