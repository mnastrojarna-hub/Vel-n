import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/i18n/i18n_provider.dart';
import '../../core/router.dart' show Routes;
import '../../core/web_links.dart';
import '../auth/widgets/toast_helper.dart';
import '../payment/crypto/crypto_api.dart';
import '../payment/crypto/crypto_asset_sheet.dart';
import '../payment/crypto/crypto_models.dart';
import '../payment/crypto/crypto_pay_vm.dart';
import '../payment/crypto/crypto_provider.dart';
import 'subscription_models.dart';
import 'subscription_provider.dart';
import 'subscription_refusal.dart';
import 'subscription_refusal_view.dart';
import 'subscription_routes.dart';

// Platby předplatného z appky (P3 §2): karta = zabezpečená stránka Stripe
// (adresu vrací edge `subscription-checkout` / `subscription-manage`, stejně
// jako `setupNewCard`), krypto = stávající obrazovka platby kryptem
// (objednávka předplatného jako objednávka e-shopu), převod jen na webu.

/// Otevře adresu mimo appku (Stripe / web). false = nešlo otevřít.
Future<bool> subOpenUrl(String url) async {
  final uri = Uri.tryParse(url);
  if (uri == null) return false;
  try {
    return await launchUrl(uri, mode: LaunchMode.externalApplication);
  } catch (_) {
    return false;
  }
}

/// Webová správa / nabídka v jazyce zákazníka.
String subWebUrl(BuildContext context, String path) {
  final home = WebLinks.home(t(context).lang);
  final q = home.indexOf('?');
  return q < 0 ? '$home$path' : '${home.substring(0, q)}$path${home.substring(q)}';
}

/// Zamítnutí akce předplatného: PROČ + JAK + další krok + Zpět (P10 §5).
void subShowRefusal(BuildContext context, SubResult r, {VoidCallback? onRetry}) {
  showSubRefusalSheet(
    context,
    (sheet) => SubRefusalCard.of(sheet,
        code: r.error,
        params: r.params,
        nextPossible: r.nextPossible,
        where: SubWhere.edit,
        on: {
          if (onRetry != null)
            SubNext.retry: () {
              Navigator.of(sheet).pop();
              onRetry();
            },
          SubNext.web: () {
            Navigator.of(sheet).pop();
            subOpenUrl(subWebUrl(context, kSubWebManagePath));
          },
          SubNext.manage: () {
            Navigator.of(sheet).pop();
            context.push(kSubManageRoute);
          },
          SubNext.myReservations: () {
            Navigator.of(sheet).pop();
            context.go(Routes.reservations);
          },
        },
        onBack: () => Navigator.of(sheet).pop()),
  );
}

/// Výsledek karetní akce: adresa Stripe → otevřít (po návratu se stav
/// načte znovu), jinak hotovo (server zapsal sám).
Future<void> subFinishCard(BuildContext context, WidgetRef ref, SubResult r, {VoidCallback? onRetry}) async {
  final tr = t(context);
  if (!r.success) {
    subShowRefusal(context, r, onRetry: onRetry);
    return;
  }
  final url = r.str('url') ?? r.str('checkout_url') ?? r.str('pay_url');
  if (url != null && url.isNotEmpty) {
    final ok = await subOpenUrl(url);
    if (!context.mounted) return;
    showMotoGoToast(context,
        icon: ok ? '🔒' : '⚠️',
        title: tr.tr(ok ? 'subStripeOpened' : 'subStripeFail'),
        message: ok ? tr.tr('subStripeOpenedNote') : '',
        duration: const Duration(seconds: 5));
  } else {
    showMotoGoToast(context, icon: '✅', title: tr.tr('subDone'));
  }
  ref.invalidate(mySubscriptionProvider);
}

/// Krypto: volba mince (nabídka kanálu `get_crypto_payment_options`).
Future<CryptoAsset?> subPickAsset(BuildContext context, WidgetRef ref, num amount) async {
  final o = await ref.read(cryptoOptionsProvider.future);
  if (!context.mounted) return null;
  if (!o.allows(amount)) {
    subShowRefusal(context, const SubResult(success: false, error: 'unavailable'));
    return null;
  }
  return pickCryptoAsset(context, o.assets);
}

/// Krypto: z odpovědi serveru (požadavek, nebo objednávka k úhradě) otevře
/// obrazovku platby kryptem. Server po zaplacení zapíše vše sám.
Future<void> subPayCrypto(BuildContext context, WidgetRef ref, SubResult r, CryptoAsset asset,
    {required String title}) async {
  if (!r.success) {
    subShowRefusal(context, r);
    return;
  }
  var req = CryptoRequest.fromJson(r.data['request'] ?? r.data['crypto']);
  final orderId = r.str('order_id');
  if (req == null && orderId != null) {
    final c = await CryptoApi.createShop(
        orderId: orderId, amount: r.numOf('amount'), asset: asset.code, locale: t(context).lang);
    if (!context.mounted) return;
    req = c.request;
    if (req == null) {
      subShowRefusal(context, SubResult(success: false, error: c.network ? 'network' : 'unavailable'));
      return;
    }
  }
  if (req == null) {
    subShowRefusal(context, const SubResult(success: false, error: 'unavailable'));
    return;
  }
  await context.push<CryptoPayResult>(Routes.cryptoPay,
      extra: CryptoPayArgs(request: req, title: title, allowCard: false));
  ref.invalidate(mySubscriptionProvider);
}
