import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/i18n/i18n_provider.dart';
import '../../core/router.dart' show Routes;
import '../../core/web_links.dart';
import '../auth/widgets/toast_helper.dart';
import 'subscription_models.dart';
import 'subscription_provider.dart';
import 'subscription_refusal.dart';
import 'subscription_refusal_view.dart';
import 'subscription_routes.dart';

// Platby předplatného z appky (P3 §2, P13 A5): karta = zabezpečená stránka
// Stripe (adresu vrací edge `subscription-checkout`), krypto = stávající
// obrazovka platby kryptem (`sub_pay_methods.dart`), převod jen na webu.
// Nic nesmí uvíznout: každá akce má zámek proti dvojímu klepnutí, každé
// zamítnutí důvod + další krok + Zpět (P10 §5).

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

/// Právě běží akce předplatného (volání serveru) — tlačítka správy počkají.
final subBusyProvider = StateProvider<bool>((_) => false);

bool _subBusy = false;

void _setBusy(WidgetRef ref, bool v) {
  try {
    ref.read(subBusyProvider.notifier).state = v;
  } catch (_) {/* obrazovka už neexistuje */}
}

/// Jedno volání serveru naráz (dvojí klepnutí na „Zaplatit“, souběh dvou
/// akcí). null = jiná akce ještě běží → druhé klepnutí se zahodí.
Future<T?> subOnce<T extends Object>(WidgetRef ref, Future<T> Function() run) async {
  if (_subBusy) return null;
  _subBusy = true;
  _setBusy(ref, true);
  try {
    return await run();
  } finally {
    _subBusy = false;
    _setBusy(ref, false);
  }
}

String _location(BuildContext context) {
  try {
    return GoRouterState.of(context).matchedLocation;
  } catch (_) {
    return '';
  }
}

/// Zamítnutí akce předplatného: PROČ + JAK + další krok + Zpět (P10 §5).
/// Každý krok, který hláška nabízí, tu má akci — žádná slepá ulička.
void subShowRefusal(BuildContext context, SubResult r,
    {VoidCallback? onRetry, SubWhere where = SubWhere.edit}) {
  final here = _location(context);
  void to(String route) {
    if (here != route) context.push(route);
  }

  showSubRefusalSheet(context, (sheet) {
    VoidCallback step(VoidCallback f) => () {
          Navigator.of(sheet).pop();
          f();
        };
    return SubRefusalCard.of(sheet,
        code: subCodeOf(r) ?? r.error,
        // `sub_not_revived` nese důvod v `code` (proč platba neobnovila).
        params: {...r.params, if (r.str('code') != null) 'reason': r.str('code')},
        nextPossible: r.nextPossible,
        where: where,
        on: {
          if (onRetry != null) SubNext.retry: step(onRetry),
          SubNext.web: step(() => subOpenUrl(subWebUrl(context, kSubWebManagePath))),
          SubNext.manage: step(() => to(kSubManageRoute)),
          SubNext.upgrade: step(() => to(kSubManageRoute)),
          SubNext.startNow: step(() => to(kSubManageRoute)),
          SubNext.buy: step(() => to(kSubOfferRoute)),
          SubNext.profile: step(() => context.push(Routes.profile)),
          SubNext.myReservations: step(() => context.go(Routes.reservations)),
          SubNext.regular: step(() => context.go(Routes.search)),
          SubNext.newRegular: step(() => context.go(Routes.search)),
          SubNext.otherMoto: step(() => context.go(Routes.search)),
        },
        onBack: () => Navigator.of(sheet).pop());
  });
}

/// Adresa platební stránky z odpovědi edge (`checkout_url` u koupě a
/// přechodu na měsíční platbu, `pay_url` u úhrad a vyššího tarifu, `url`
/// u portálu karty).
String? subPayUrl(SubResult r) {
  for (final k in const ['checkout_url', 'pay_url', 'url']) {
    final u = r.str(k);
    if (u != null && u.isNotEmpty) return u;
  }
  return null;
}

/// Výsledek karetní akce: adresa Stripe → otevřít (po návratu do appky se
/// stav načte znovu; nedokončená platba nic nemění a jde zopakovat), jinak
/// hotovo (server zapsal sám). true = akce proběhla / stránka se otevřela.
Future<bool> subFinishCard(BuildContext context, WidgetRef ref, SubResult r,
    {VoidCallback? onRetry, SubWhere where = SubWhere.edit}) async {
  final tr = t(context);
  if (!r.success) {
    subShowRefusal(context, r, onRetry: onRetry, where: where);
    return false;
  }
  final url = subPayUrl(r);
  var ok = true;
  if (url != null) {
    ok = await subOpenUrl(url);
    if (!context.mounted) return ok;
    showMotoGoToast(context,
        icon: ok ? '🔒' : '⚠️',
        title: tr.tr(ok ? 'subStripeOpened' : 'subStripeFail'),
        message: ok ? tr.tr('subStripeOpenedNote') : tr.tr('subHow_sub_card_unavailable'),
        duration: const Duration(seconds: 5));
  } else {
    showMotoGoToast(context, icon: '✅', title: tr.tr('subDone'));
  }
  ref.invalidate(mySubscriptionProvider);
  return ok;
}
