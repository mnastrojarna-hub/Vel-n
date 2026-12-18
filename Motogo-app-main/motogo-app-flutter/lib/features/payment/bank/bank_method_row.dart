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
import 'pay_caps.dart';

/// Řádek „Zaplatit převodem (QR)“ vedle řádku krypta (platba, pokladna
/// e-shopu, předplatné; oba vzhledy). Neukáže se, dokud server převod pro
/// tento kanál a druh platby ([kind]) nehlásí (`get_payment_capabilities`).
class BankMethodRow extends ConsumerWidget {
  final String kind;
  final bool enabled;
  final VoidCallback onTap;
  final EdgeInsetsGeometry padding;
  const BankMethodRow({
    super.key,
    required this.kind,
    required this.onTap,
    this.enabled = true,
    this.padding = EdgeInsets.zero,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!watchPayCaps(ref).bankFor(kind)) return const SizedBox.shrink();
    final tr = t(context);
    final title = tr.tr('bankPayRow');
    final sub = tr.tr('bankPayRowSub');
    final v2 = MgV2.on(context);
    final Widget body = v2
        ? PayCardV2(
            child: Row(children: [
              const MgIconTileLight(MgIcons.bill),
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
              const Text('🏦', style: TextStyle(fontSize: 18)),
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
            key: ValueKey('bank-method-row-$kind'),
            behavior: HitTestBehavior.opaque,
            onTap: enabled ? onTap : null,
            child: body,
          ),
        ),
      ),
    );
  }
}
