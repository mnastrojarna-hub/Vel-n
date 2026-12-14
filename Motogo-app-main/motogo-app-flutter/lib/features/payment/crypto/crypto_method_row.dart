import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/i18n/i18n_provider.dart';
import '../../../core/theme.dart';
import '../../../core/v2/flag/v2_scope.dart';
import '../../../core/v2/icons/mg_icon.dart';
import '../../../core/v2/tokens/mg_colors.dart';
import '../../../core/v2/tokens/mg_space.dart';
import '../../../core/v2/tokens/mg_type.dart';
import '../../../core/v2/widgets/mg_icon_tile.dart';
import '../../../core/v2/widgets/mg_word_fit.dart';
import '../v2/pay_parts_v2.dart' show PayCardV2;
import 'crypto_asset_sheet.dart';
import 'crypto_models.dart';
import 'crypto_provider.dart';

/// Řádek „Zaplatit kryptoměnou“ pod volbou karty (platba i pokladna
/// e-shopu, oba vzhledy). Neukáže se, dokud server krypto pro tento kanál
/// nenabízí, ani u částky 0 / prominuté / pod minimem ([amountCzk]).
/// Klepnutí → výběr mince → [onPick].
class CryptoMethodRow extends ConsumerWidget {
  final num amountCzk;
  final bool enabled;
  final ValueChanged<CryptoAsset> onPick;
  final EdgeInsetsGeometry padding;
  const CryptoMethodRow({
    super.key,
    required this.amountCzk,
    required this.onPick,
    this.enabled = true,
    this.padding = EdgeInsets.zero,
  });

  /// „Bitcoin, Litecoin, USDT…“ z mincí, které server nabízí.
  static String subtitle(List<CryptoAsset> assets) {
    final names = <String>[];
    for (final a in assets) {
      final i = a.info;
      final n = i.token ? i.ticker : i.name;
      if (!names.contains(n)) names.add(n);
    }
    return names.join(', ');
  }

  Future<void> _tap(BuildContext context, List<CryptoAsset> assets) async {
    if (!enabled) return;
    final a = assets.length == 1 ? assets.first : await pickCryptoAsset(context, assets);
    if (a != null) onPick(a);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final opts = ref.watch(cryptoOptionsProvider).valueOrNull;
    if (opts == null || !opts.allows(amountCzk)) return const SizedBox.shrink();
    final tr = t(context);
    final title = tr.tr('cryptoPayRow');
    final sub = subtitle(opts.assets);
    final v2 = MgV2.on(context);
    final Widget body = v2
        ? PayCardV2(
            child: Row(children: [
              const MgIconTileLight(MgIcons.pay),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  MgWordFit(minScale: 0.85, child: Text(title, style: MgType.tab(MgType.title.copyWith(color: MgColors.ink)))),
                  Text(sub, style: MgType.small.copyWith(color: MgColors.meta)),
                ]),
              ),
              const MgIcon(MgIcons.chevronRight, size: 20, color: MgColors.meta),
            ]),
          )
        : Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(MotoGoTheme.radiusSm),
              border: Border.all(color: MotoGoColors.g200, width: 2),
            ),
            child: Row(children: [
              const Text('🪙', style: TextStyle(fontSize: 18)),
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(title, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: MotoGoColors.black)),
                  Text(sub, style: const TextStyle(fontSize: 11, color: MotoGoColors.g400)),
                ]),
              ),
              const Icon(Icons.chevron_right, color: MotoGoColors.g400),
            ]),
          );
    return Padding(
      padding: padding.add(EdgeInsets.only(top: v2 ? MgSpace.s12 : 8)),
      child: Semantics(
        button: true,
        enabled: enabled,
        child: Opacity(
          opacity: enabled ? 1 : 0.5,
          child: GestureDetector(
            key: const ValueKey('crypto-method-row'),
            behavior: HitTestBehavior.opaque,
            onTap: () => _tap(context, opts.assets),
            child: body,
          ),
        ),
      ),
    );
  }
}
