import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/currency.dart';
import '../../../core/i18n/i18n_provider.dart';
import '../sub_ui.dart';
import '../subscription_refusal_view.dart';
import 'sub_booking.dart';

/// Děkovací stránka po potvrzení výpůjčky z předplatného: zákazník ve
/// formuláři zvolil „Doplatit dny navíc“ (termín přes limit tarifu, P13 D)
/// → hned nabídka doplatku. Potvrzení otevře úpravu rezervace s delším
/// koncem; částku i zápis řeší server (karta i kryptoměna). Odmítnutí nic
/// nemění — rezervace na délku limitu platí a dny jde doplatit kdykoli
/// později v úpravě rezervace. Nabídka se ukáže jednou.
Future<void> subOfferExtraAfter(BuildContext context, WidgetRef ref, String? bookingId) async {
  final after = ref.read(subExtraAfterProvider);
  if (after == null) return;
  ref.read(subExtraAfterProvider.notifier).state = null;
  if (bookingId == null || after.bookingId != bookingId || !context.mounted) return;
  final tr = t(context);
  final w = after.wish;
  final go = await showSubRefusalSheet<bool>(
    context,
    (sheet) => Column(
      key: const ValueKey('sub-extra-after'),
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SubText.title(tr.tr('subExtraAfterTitle')),
        const SizedBox(height: 4),
        SubText(tr.trArgs('subExtraAfterText', {
          'n': w.extraDays,
          'price': Money.czk(w.extraPrice),
          'date': '${w.wantedEnd.day}. ${w.wantedEnd.month}. ${w.wantedEnd.year}',
        })),
        const SizedBox(height: 12),
        SubPrimaryButton(
          key: const ValueKey('sub-extra-after-pay'),
          label: tr.trArgs('subBtn_payExtra', {'xn': w.extraDays, 'xprice': Money.czk(w.extraPrice)}),
          onTap: () => Navigator.of(sheet).pop(true),
        ),
        TextButton(onPressed: () => Navigator.of(sheet).pop(false), child: Text(tr.tr('subExtraAfterLater'))),
      ],
    ),
  );
  if (go == true && context.mounted) context.push(after.editRoute);
}
