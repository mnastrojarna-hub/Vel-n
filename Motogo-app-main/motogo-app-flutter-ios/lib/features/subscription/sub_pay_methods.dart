import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/router.dart' show Routes;
import '../auth/widgets/toast_helper.dart';
import '../payment/crypto/crypto_api.dart';
import '../payment/crypto/crypto_asset_sheet.dart';
import '../payment/crypto/crypto_models.dart';
import '../payment/crypto/crypto_pay_vm.dart';
import '../payment/crypto/crypto_provider.dart';
import 'sub_pay.dart';
import 'sub_pay_bank.dart';
import 'sub_ui.dart';
import 'subscription_api.dart';
import 'subscription_models.dart';
import 'subscription_provider.dart';
import 'subscription_refusal.dart' show SubWhere;
import 'subscription_refusal_view.dart';
import 'subscription_routes.dart';

// Jednorázové platby předplatného (P13 A5 / B5): dlužné splátky, zbývající
// cena, další rok, vyšší tarif — v appce kartou i kryptoměnou (i když
// předplatné běží na kartě), převodem přes web, nebo v appce, když ho server
// hlásí (`bank_transfer.subscription_payment`, sub_pay_bank.dart).
// Pravidelná měsíční splátka zůstává kartou.

/// Volba zákazníka: karta, krypto s vybranou mincí, nebo převod v appce.
class SubPayChoice {
  final CryptoAsset? asset;
  final bool bank;
  const SubPayChoice([this.asset]) : bank = false;
  const SubPayChoice.bank()
      : asset = null,
        bank = true;
  String get method => bank ? 'bank' : (asset == null ? 'card' : 'crypto');
}

/// List „Jak chceš zaplatit?“ — karta / kryptoměna / převod (v appce, když
/// ho server hlásí [bank], jinak na webu) / Zpět. Vrací `card` | `crypto` |
/// `bank` | null (zavřeno nebo odchod na web). [card] = false u rozpracované
/// objednávky (ta se platí kryptem nebo převodem).
Future<String?> showSubMethodSheet(BuildContext context, num amount,
    {bool card = true, bool crypto = true, bool bank = false}) {
  final tr = t(context);
  return showSubRefusalSheet<String>(
    context,
    (sheet) => Column(
      key: const ValueKey('sub-method-sheet'),
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SubText.title(tr.tr('subPayHow')),
        if (amount > 0) ...[
          const SizedBox(height: 2),
          SubText.meta(tr.trArgs('subPayAmount', {'price': Money.czk(amount)})),
        ],
        const SizedBox(height: 12),
        if (card) ...[
          SubPrimaryButton(
              key: const ValueKey('sub-method-card'),
              label: tr.tr('subPayCard'),
              onTap: () => Navigator.of(sheet).pop('card')),
          const SizedBox(height: 8),
        ],
        if (crypto) ...[
          SubSecondaryButton(
              key: const ValueKey('sub-method-crypto'),
              label: tr.tr('cryptoPayRow'),
              onTap: () => Navigator.of(sheet).pop('crypto')),
          const SizedBox(height: 8),
        ],
        SubSecondaryButton(
            key: const ValueKey('sub-method-bank'),
            label: tr.tr(bank ? 'bankPayRow' : 'subPayBankWeb'),
            onTap: () {
              if (bank) return Navigator.of(sheet).pop('bank');
              Navigator.of(sheet).pop();
              subOpenUrl(subWebUrl(context, kSubWebManagePath));
            }),
        TextButton(onPressed: () => Navigator.of(sheet).pop(), child: Text(tr.tr('subBtn_back'))),
      ],
    ),
  );
}

/// Nabídka krypta pro tento kanál (vypnuto / chyba / dlouhé načítání = prázdná).
Future<CryptoOptions> _options(WidgetRef ref) async {
  try {
    return await ref.read(cryptoOptionsProvider.future).timeout(const Duration(seconds: 8));
  } catch (_) {
    return CryptoOptions.empty;
  }
}

/// Způsob jednorázové platby. Když server krypto pro částku nenabízí,
/// jde se rovnou kartou (převod zůstává tlačítkem webu ve správě). [card] =
/// false: platba, která kartou jednorázově nejde (další rok u předplatného
/// na kartě se strhne sám) → krypto, nebo převod na webu.
Future<SubPayChoice?> subPickMethod(BuildContext context, WidgetRef ref, num amount,
    {bool card = true, bool approx = false}) async {
  final o = await _options(ref);
  if (!context.mounted) return null;
  final bank = subBankOn(ref);
  final crypto = o.allows(amount);
  if (!crypto && !bank) {
    if (card) return const SubPayChoice();
    await subOpenUrl(subWebUrl(context, kSubWebManagePath));
    return null;
  }
  // [approx]: částka je jen odhad (přesnou ukáže platební stránka) → v listu se neuvádí.
  final m = await showSubMethodSheet(context, approx ? 0 : amount, card: card, crypto: crypto, bank: bank);
  if (m == null || !context.mounted) return null;
  if (m == 'card') return const SubPayChoice();
  if (m == 'bank') return const SubPayChoice.bank();
  final a = o.assets.length == 1 ? o.assets.first : await pickCryptoAsset(context, o.assets);
  return a == null ? null : SubPayChoice(a);
}

/// Krypto u koupě (roční): volba mince; nenabízí-li se → zamítnutí s krokem.
Future<CryptoAsset?> subPickAsset(BuildContext context, WidgetRef ref, num amount) async {
  final o = await _options(ref);
  if (!context.mounted) return null;
  if (!o.allows(amount)) {
    subShowRefusal(context, const SubResult(success: false, error: 'crypto_unavailable'));
    return null;
  }
  return o.assets.length == 1 ? o.assets.first : pickCryptoAsset(context, o.assets);
}

/// Krypto: z odpovědi serveru (požadavek přímo v odpovědi, nebo objednávka
/// k úhradě) otevře obrazovku platby kryptem. Server po potvrzení platby
/// v síti zapíše vše sám; odchod před zaplacením nic neruší (požadavek
/// čeká, pokračovat jde ze správy — „Dokončit platbu“).
Future<void> subPayCrypto(BuildContext context, WidgetRef ref, SubResult r, CryptoAsset asset,
    {required String title, VoidCallback? onRetry, SubWhere where = SubWhere.edit}) async {
  if (!r.success) {
    subShowRefusal(context, r, onRetry: onRetry, where: where);
    return;
  }
  var req = CryptoRequest.fromJson(r.data) ?? CryptoRequest.fromJson(r.data['crypto']);
  final orderId = r.str('order_id');
  if (req == null && orderId != null) {
    final c = await CryptoApi.createShop(
        orderId: orderId, amount: r.numOf('amount'), asset: asset.code, locale: t(context).lang);
    if (!context.mounted) return;
    req = c.request;
    if (req == null) {
      subShowRefusal(context, SubResult(success: false, error: c.network ? 'network' : (c.code ?? 'crypto_unavailable')),
          onRetry: onRetry);
      return;
    }
  }
  if (req == null) {
    subShowRefusal(context, const SubResult(success: false, error: 'crypto_unavailable'), onRetry: onRetry);
    return;
  }
  await subOpenCrypto(context, ref, req, title: title);
}

/// Obrazovka platby kryptem + vyhodnocení, jak skončila.
Future<void> subOpenCrypto(BuildContext context, WidgetRef ref, CryptoRequest req, {required String title}) async {
  final res = await context.push<CryptoPayResult>(Routes.cryptoPay,
      extra: CryptoPayArgs(request: req, title: title, allowCard: false));
  if (!context.mounted) return;
  ref.invalidate(mySubscriptionProvider);
  final tr = t(context);
  switch (res?.exit ?? CryptoPayExit.later) {
    case CryptoPayExit.paid:
      showMotoGoToast(context, icon: '✅', title: tr.tr('paid'));
    case CryptoPayExit.failed:
      // Peníze přišly, ale k předplatnému už je nešlo připsat → vrací se.
      subShowRefusal(context, const SubResult(success: false, error: 'sub_not_revived'));
    case CryptoPayExit.card:
    case CryptoPayExit.later:
      showMotoGoToast(context, icon: '⌛', title: tr.tr('cryptoAwaiting'), message: tr.tr('subCryptoLater'));
  }
}

/// Zákazník platí kartou → čekající krypto požadavek rozpracované objednávky
/// předplatného se nejdřív zruší (R2 8b: jinak hrozí dvojí platba). Rozjetý
/// požadavek (peníze už dorazily) zrušit nejde — ten doběhne sám.
Future<void> subCancelOpenCrypto(WidgetRef ref, {String? purpose}) async {
  final orders = ref.read(mySubscriptionProvider).valueOrNull?.openOrders ?? const <Map<String, dynamic>>[];
  for (final o in orders) {
    final id = '${o['order_id'] ?? ''}';
    final p = '${o['purpose'] ?? ''}';
    if (id.isEmpty || (purpose != null && p.isNotEmpty && p != purpose)) continue;
    final req = await CryptoApi.read(orderId: id);
    if (req != null && req.state == CryptoState.pending) await CryptoApi.cancel(req.id);
  }
}

/// Karta u jednorázové úhrady: server vrací adresu platební stránky
/// (`checkout_url` objednávky / `pay_url` dokladu). Starší server bez
/// karetní platby objednávky (`nothing_to_pay` / `no_card_subscription`,
/// přestože zákazník dluží) → důvod + „zkusit znovu“ (jiná metoda) / web.
SubResult subCardFallback(SubResult r, num amount) =>
    !r.success && amount > 0 && (r.error == 'nothing_to_pay' || r.error == 'no_card_subscription')
        ? const SubResult(success: false, error: 'stripe_unavailable')
        : r;

/// Jednorázová úhrada ([purpose] `installments` / `accelerated` / `renewal`)
/// — vždy cestou objednávky / dokladu na serveru, pro všechny metody (R2 2).
Future<void> subPayOneOff(BuildContext context, WidgetRef ref,
    {required String purpose, required num amount, bool card = true}) async {
  final c = await subPickMethod(context, ref, amount, card: card);
  if (c == null || !context.mounted) return;
  if (c.bank) return subPayOneOffBank(context, ref, purpose: purpose);
  final tr = t(context);
  final r = await subOnce(ref, () async {
    if (c.asset == null) await subCancelOpenCrypto(ref, purpose: purpose);
    return SubscriptionApi.pay(purpose, method: c.method, asset: c.asset?.code, locale: tr.lang);
  });
  if (r == null || !context.mounted) return;
  void retry() => subPayOneOff(context, ref, purpose: purpose, amount: amount, card: card);
  if (c.asset != null) {
    await subPayCrypto(context, ref, r, c.asset!, title: tr.tr('subManageTitle'), onRetry: retry);
  } else {
    await subFinishCard(context, ref, subCardFallback(r, amount), onRetry: retry);
  }
}

const _kPayPurposes = {'renewal', 'accelerated', 'installments'};

/// Jde rozpracovanou objednávku s účelem [purpose] zaplatit i kartou akcí
/// `pay`? Úhrady ano; první koupě (`annual` / `monthly`) a vyšší tarif mají
/// vlastní cestu (objednávka / tlačítko tarifu).
bool subOrderCardOk(String? purpose) => _kPayPurposes.contains(purpose);

/// Rozpracovaná objednávka předplatného (`open_orders[]`: převod / krypto,
/// i po zabití appky uprostřed platby): pokračovat v krypto platbě, založit
/// ji, nebo dokončit převod na webu.
Future<void> subResumeOrder(BuildContext context, WidgetRef ref, Map<String, dynamic> order) async {
  final id = '${order['order_id'] ?? ''}';
  if (id.isEmpty) return;
  final amount = num.tryParse('${order['amount'] ?? ''}') ?? 0;
  final tr = t(context);
  final title = tr.tr('subManageTitle');
  final open = await subOnce<_Open>(ref, () async => _Open(await CryptoApi.read(orderId: id)));
  if (open == null || !context.mounted) return;
  final req = open.req;
  final exp = req?.expiresAt;
  if (req != null && cryptoOpen(req.state) && !(req.state == CryptoState.pending && exp != null && exp.isBefore(DateTime.now()))) {
    await subOpenCrypto(context, ref, req, title: title);
    return;
  }
  // Úhrady (další rok, dluh, zbývající cena) jdou i kartou — stejná akce
  // serveru jako tlačítka správy. Koupě / vyšší tarif mají vlastní tlačítko.
  final purpose = '${order['purpose'] ?? ''}';
  final method = '${order['payment_method'] ?? ''}';
  final cardOk = subOrderCardOk(purpose);
  final o = await _options(ref);
  if (!context.mounted) return;
  // Objednávka převodem → platební údaje v appce, když převod server hlásí;
  // jinak na webu (bez krypta pro tento kanál / částku a bez karty také).
  if (method == 'bank' && await subResumeBank(context, ref, id, purpose)) return;
  if (!context.mounted) return;
  final bank = cardOk && subBankOn(ref);
  if (method == 'bank' || (!o.allows(amount) && !cardOk && !bank)) {
    await subOpenUrl(subWebUrl(context, kSubWebManagePath));
    return;
  }
  if (method != 'crypto' || !o.allows(amount)) {
    final m = o.allows(amount) || bank
        ? await showSubMethodSheet(context, amount, card: cardOk, crypto: o.allows(amount), bank: bank)
        : 'card';
    if (m == null || !context.mounted) return;
    if (m == 'bank') {
      if (req != null && req.state == CryptoState.pending) await CryptoApi.cancel(req.id);
      if (context.mounted) await subPayOneOffBank(context, ref, purpose: purpose);
      return;
    }
    if (m == 'card') {
      final r = await subOnce(ref, () async {
        if (req != null && req.state == CryptoState.pending) await CryptoApi.cancel(req.id);
        return SubscriptionApi.pay(purpose, method: 'card', locale: tr.lang);
      });
      if (r == null || !context.mounted) return;
      await subFinishCard(context, ref, subCardFallback(r, amount), onRetry: () => subResumeOrder(context, ref, order));
      return;
    }
  }
  final a = o.assets.length == 1 ? o.assets.first : await pickCryptoAsset(context, o.assets);
  if (a == null || !context.mounted) return;
  final c = await subOnce<CryptoCreateResult>(
      ref, () => CryptoApi.createShop(orderId: id, amount: amount, asset: a.code, locale: tr.lang));
  if (c == null || !context.mounted) return;
  final created = c.request;
  if (created == null) {
    subShowRefusal(context, SubResult(success: false, error: c.network ? 'network' : (c.code ?? 'crypto_unavailable')),
        onRetry: () => subResumeOrder(context, ref, order));
    return;
  }
  await subOpenCrypto(context, ref, created, title: title);
}

class _Open {
  final CryptoRequest? req;
  const _Open(this.req);
}
