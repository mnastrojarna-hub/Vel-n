import 'package:flutter/material.dart';

import '../../../core/i18n/i18n_provider.dart';
import '../../../core/theme.dart';
import '../../../core/v2/flag/v2_scope.dart';
import '../../../core/v2/tokens/mg_colors.dart';
import '../../../core/v2/tokens/mg_space.dart';
import '../../../core/v2/tokens/mg_type.dart';
import '../../../core/v2/widgets/mg_sheet.dart';
import 'crypto_models.dart';

/// Spodní list s výběrem mince. U tokenů (USDT, USDC) je síť výrazně —
/// stejná mince ve dvou sítích jsou dvě různé platby.
Future<CryptoAsset?> pickCryptoAsset(BuildContext context, List<CryptoAsset> assets) {
  final tr = t(context);
  if (MgV2.on(context)) {
    return showMgSheet<CryptoAsset>(
      context,
      title: tr.tr('cryptoPickTitle'),
      builder: (ctx) => _AssetList(assets: assets, v2: true, onPick: (a) => Navigator.of(ctx).pop(a)),
    );
  }
  return showModalBottomSheet<CryptoAsset>(
    context: context,
    isScrollControlled: true,
    useRootNavigator: true,
    backgroundColor: Colors.white,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(MotoGoRadius.card))),
    builder: (ctx) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(tr.tr('cryptoPickTitle'),
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: MotoGoColors.black)),
          const SizedBox(height: 12),
          Flexible(child: _AssetList(assets: assets, v2: false, onPick: (a) => Navigator.of(ctx).pop(a))),
        ]),
      ),
    ),
  );
}

class _AssetList extends StatelessWidget {
  final List<CryptoAsset> assets;
  final bool v2;
  final ValueChanged<CryptoAsset> onPick;
  const _AssetList({required this.assets, required this.v2, required this.onPick});

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final rows = <Widget>[
      for (final a in assets) _row(context, a),
      Padding(
        padding: const EdgeInsets.only(top: 8),
        child: Text(tr.tr('cryptoPickNote'),
            style: v2
                ? MgType.small.copyWith(color: MgColors.meta)
                : const TextStyle(fontSize: 11, color: MotoGoColors.g400)),
      ),
    ];
    return SingleChildScrollView(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: rows));
  }

  Widget _row(BuildContext context, CryptoAsset a) {
    final i = a.info;
    final title = i.token ? '${i.ticker} · ${i.network}' : '${i.name} (${i.ticker})';
    final sub = i.token ? i.name : i.network;
    final titleStyle = v2
        ? MgType.title.copyWith(color: MgColors.ink, fontSize: 16)
        : const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: MotoGoColors.black);
    final subStyle = v2
        ? MgType.small.copyWith(color: i.token ? MgColors.link : MgColors.meta, fontWeight: i.token ? FontWeight.w800 : null)
        : TextStyle(fontSize: 12, color: i.token ? MotoGoColors.greenDarker : MotoGoColors.g400, fontWeight: i.token ? FontWeight.w800 : null);
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Material(
        color: v2 ? MgColors.surface : MotoGoColors.g100,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(v2 ? MgRadius.button : MotoGoRadius.xl),
          side: BorderSide(color: v2 ? MgColors.line : MotoGoColors.g200),
        ),
        child: InkWell(
          key: ValueKey('crypto-asset-${a.code}'),
          borderRadius: BorderRadius.circular(v2 ? MgRadius.button : MotoGoRadius.xl),
          onTap: () => onPick(a),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 56),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              child: Row(children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                    Text(title, style: titleStyle),
                    if (sub.isNotEmpty) Text(sub, style: subStyle),
                  ]),
                ),
                Icon(Icons.chevron_right, color: v2 ? MgColors.meta : MotoGoColors.g400),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
