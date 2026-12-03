import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/i18n/i18n_provider.dart';
import '../../../core/router.dart';
import '../../payment/gear_add_change.dart';
import '../../payment/payment_provider.dart';
import '../widgets/reservation_edit_states.dart' show blockIfSurchargePending;
import 'gear_add_api.dart';

/// Doplatek za přidaný kus u ZAPLACENÉ výpůjčky → stávající platební
/// obrazovka (doplatek úpravy: karta v appce, minimum karty 15 Kč, trvalá
/// fronta dokončení). Kus zapíše server až po připsání peněz.
PaymentContext gearAddPaymentContext(
  AppTranslations tr, {
  required String bookingId,
  required GearAddQuote quote,
  required String label,
}) =>
    PaymentContext(
      flowType: PaymentFlowType.extension,
      bookingId: bookingId,
      amount: quote.amountDue,
      label: tr.tr('gearAddPayLabel'),
      pendingEditChanges: gearAddPending(
        key: quote.key,
        size: quote.size,
        label: label,
        oldTotal: quote.oldTotal,
        newTotal: quote.newTotal,
      ),
    );

/// Otevře platbu doplatku. false = platba se neotevřela (předchozí doplatek
/// téhle výpůjčky se ještě ověřuje / dokončuje — zákazník dostal vysvětlení).
Future<bool> startGearAddPayment(
  BuildContext context,
  WidgetRef ref, {
  required String bookingId,
  required GearAddQuote quote,
  required String label,
}) async {
  if (await blockIfSurchargePending(context, bookingId)) return false;
  if (!context.mounted) return false;
  ref.read(paymentContextProvider.notifier).state =
      gearAddPaymentContext(t(context), bookingId: bookingId, quote: quote, label: label);
  context.push(Routes.payment);
  return true;
}
