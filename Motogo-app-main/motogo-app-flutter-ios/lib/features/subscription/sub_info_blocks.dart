import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/v2/icons/mg_icon.dart';
import '../../core/v2/tokens/mg_colors.dart';
import '../payment/bank/pay_caps.dart' show watchPayCaps;
import '../payment/crypto/crypto_provider.dart' show cryptoOffered;
import 'sub_info_text.dart';
import 'sub_premium.dart';
import 'sub_terms_text.dart';
import 'subscription_models.dart';
import 'subscription_offer_screen.dart' show subDeliveryLabel;

/// Počet častých dotazů (`subFaqQ1..`, `subFaqA1..`; 1–8 a 9–16).
const kSubFaqCount = 16;

/// „Co předplatné umí“ + „Na co si dát pozor“ (+ volitelně časté dotazy)
/// z nabídky serveru — nabídka i „Moje předplatné“.
class SubInfoBlocks extends ConsumerWidget {
  final SubOffer offer;
  final bool faq;
  final bool expanded;
  const SubInfoBlocks({super.key, required this.offer, this.faq = true, this.expanded = true});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tr = t(context);
    final annual = offer.plans.where((p) => !p.soldOut && p.annualPrice > 0).map((p) => p.annualPrice);
    final crypto = annual.isNotEmpty && cryptoOffered(ref, annual.reduce((a, b) => a < b ? a : b));
    String plain(String k) => tr.tr(k);
    final and = tr.tr('subListAnd');
    final can = subCanLines(offer,
        lang: tr.lang,
        tr: tr.trArgs,
        plain: plain,
        daysWord: tr.daysWord,
        delivery: (p) => subDeliveryLabel(tr, p),
        and: and,
        crypto: crypto,
        // 5.0.6: převod jde přímo v appce → věta bez „na webu“
        bank: watchPayCaps(ref).bankFor('subscription_annual'));
    final cant = subCantLines(offer, tr: tr.trArgs, plain: plain, daysWord: tr.daysWord, and: and);
    final a = subTermArgs(offer: offer, and: and, daysWord: tr.daysWord);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SubAccordion(
        key: const ValueKey('sub-info-can'),
        title: tr.tr('subCanTitle'),
        icon: MgIcons.checkCircle,
        initiallyExpanded: expanded,
        child: SubCheckList(lines: can),
      ),
      const SizedBox(height: 12),
      SubAccordion(
        key: const ValueKey('sub-info-cant'),
        title: tr.tr('subCantTitle'),
        icon: MgIcons.warnAlt,
        iconColor: MgColors.warn,
        initiallyExpanded: expanded,
        child: SubCheckList(lines: cant, positive: false),
      ),
      if (faq) ...[
        const SizedBox(height: 12),
        SubAccordion(
          key: const ValueKey('sub-info-faq'),
          title: tr.tr('subFaqTitle'),
          icon: MgIcons.help,
          child: SubFaqList(items: [
            for (var i = 1; i <= kSubFaqCount; i++)
              (tr.tr('subFaqQ$i'), subFaqAnswer(i, offer, tr.trArgs, a, money: Money.czk)),
          ]),
        ),
      ],
    ]);
  }
}
