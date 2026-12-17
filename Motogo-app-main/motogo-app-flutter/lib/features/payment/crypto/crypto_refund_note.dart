import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/i18n/i18n_provider.dart';
import '../../../core/theme.dart';
import '../../../core/v2/flag/v2_scope.dart';
import '../../../core/v2/icons/mg_icon.dart';
import '../../../core/v2/states/mg_state_banner.dart';
import '../../../core/v2/states/mg_tone.dart';
import '../../../core/v2/widgets/mg_buttons.dart';
import 'crypto_models.dart';
import 'crypto_provider.dart';

/// Webová stránka pro zadání adresy vratky (K5 `/vratka-krypto?t=…`) —
/// stejná adresa jako v e-mailu ze serveru (`_shared/crypto/links.ts`):
/// čeština na `www.motogo24.cz`, ostatní jazyky na mezinárodní doméně
/// s `&lang=` (česká cesta funguje na všech doménách). Vždy `www.` —
/// holá doména nemusí mít platný certifikát (`core/web_links.dart`).
Uri cryptoRefundUri(String token, String lang) =>
    Uri.parse('https://www.${lang == 'cs' ? 'motogo24.cz' : 'motogo24.com'}/vratka-krypto')
        .replace(queryParameters: {'t': token, if (lang != 'cs' && lang != 'en') 'lang': lang});

/// Vratka platby v kryptoměně u rezervace (K6 §5): „pošleme do 30 dnů“ +
/// „Zadat adresu pro vratku“ (otevře web v prohlížeči). Žádná nová
/// obrazovka; bez vratky / bez SQL se nic neukáže. Oba vzhledy. Vypršel-li
/// odkaz pro zadání adresy (server `token_expired`), řekne to a že nový
/// přijde e-mailem (D5: žádné kontakty) — žádné tlačítko, které by vedlo
/// na neplatný odkaz.
class CryptoRefundNote extends ConsumerWidget {
  final String bookingId;
  const CryptoRefundNote({super.key, required this.bookingId});

  Future<void> _open(BuildContext context, String token) async {
    final uri = cryptoRefundUri(token, t(context).lang);
    try {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {/* bez prohlížeče — odkaz přišel i e-mailem */}
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final CryptoRefund? f = ref.watch(cryptoRefundProvider(bookingId)).valueOrNull;
    if (f == null) return const SizedBox.shrink();
    final tr = t(context);
    final amount = f.amountText.isEmpty ? '' : '${f.amountText} ${cryptoInfo(f.asset).ticker}';
    final sent = f.status == 'sent';
    final title = sent
        ? tr.tr('cryptoRefundSent')
        : (amount.isEmpty ? tr.tr('cryptoRefundNoteGeneric') : tr.trArgs('cryptoRefundNote', {'amount': amount}));
    final token = f.needsAddress ? f.token : null;
    final expired = f.linkExpired ? tr.tr('cryptoRefundLinkExpired') : null;
    if (MgV2.on(context)) {
      return Padding(
        padding: const EdgeInsets.only(top: 12),
        child: MgStateBanner(
          key: const ValueKey('crypto-refund-note'),
          tone: sent ? MgTone.ok : (expired != null ? MgTone.warn : MgTone.info),
          icon: MgIcons.refresh,
          title: title,
          text: token != null ? tr.tr('cryptoRefundAddressHint') : expired,
          actions: [
            if (token != null)
              MgBtnText(label: tr.tr('cryptoRefundAddress'), icon: MgIcons.external, onTap: () => _open(context, token)),
          ],
        ),
      );
    }
    return Container(
      key: const ValueKey('crypto-refund-note'),
      margin: const EdgeInsets.only(top: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: MotoGoColors.amberBg,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: MotoGoColors.amberBorder),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text('↩ $title', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: MotoGoColors.black)),
        if (token != null) ...[
          const SizedBox(height: 4),
          Text(tr.tr('cryptoRefundAddressHint'), style: const TextStyle(fontSize: 11, color: MotoGoColors.g600)),
          const SizedBox(height: 8),
          ElevatedButton(
            onPressed: () => _open(context, token),
            child: Text(tr.tr('cryptoRefundAddress')),
          ),
        ] else if (expired != null) ...[
          const SizedBox(height: 4),
          Text(expired, style: const TextStyle(fontSize: 11, color: MotoGoColors.g600)),
        ],
      ]),
    );
  }
}

/// Patří rezervaci pole vratky v kryptoměně? (Placeno / čeká na krypto.)
bool cryptoRefundRelevant(String? paymentMethod, String? payChannel) =>
    paymentMethod == 'crypto' || payChannel == 'crypto';
