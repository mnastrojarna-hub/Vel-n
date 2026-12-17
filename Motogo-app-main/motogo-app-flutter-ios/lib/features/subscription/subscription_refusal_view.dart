import 'package:flutter/material.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/theme.dart';
import '../../core/v2/flag/v2_scope.dart';
import '../../core/v2/icons/mg_icon.dart';
import '../../core/v2/states/mg_state_banner.dart';
import '../../core/v2/states/mg_tone.dart';
import '../../core/v2/widgets/mg_buttons.dart';
import 'subscription_refusal.dart';

/// Popisek tlačítka dalšího kroku ([args]: date, n, price).
String subNextLabel(AppTranslations tr, SubNext n, Map<String, Object?> args) =>
    tr.trArgs('subBtn_${n.name}', args).trim();

/// Karta zamítnutí: PROČ + JAK dál + tlačítka dalšího kroku + „Zpět“
/// (P10 §5). Ukáže jen kroky, pro které volající dal akci ([on]).
class SubRefusalCard extends StatelessWidget {
  final SubRefusalInfo info;
  final Map<SubNext, VoidCallback> on;
  final VoidCallback? onBack;
  final Map<String, Object?> args;
  const SubRefusalCard({super.key, required this.info, required this.on, this.onBack, this.args = const {}});

  /// Hláška přímo z kódu (texty přes `t(context)`).
  factory SubRefusalCard.of(
    BuildContext context, {
    Key? key,
    required String? code,
    Map<String, dynamic> params = const {},
    DateTime? nextPossible,
    SubWhere where = SubWhere.create,
    required Map<SubNext, VoidCallback> on,
    VoidCallback? onBack,
    Map<String, Object?> args = const {},
  }) {
    final tr = t(context);
    final info = subRefusal(code,
        tr: tr.trArgs, params: params, nextPossible: nextPossible, where: where, money: Money.czk);
    final xp = params['extra_price'];
    return SubRefusalCard(key: key, info: info, on: on, onBack: onBack, args: {
      // „Doplatit {xn} dní navíc za {xprice}“ (P10 §5) — z parametrů serveru.
      'xn': params['extra_days'] ?? '',
      'xprice': xp is num ? Money.czk(xp) : '',
      'price': '',
      ...args,
    });
  }

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final steps = [for (final n in info.next) if (on[n] != null) n];
    if (MgV2.on(context)) {
      return MgStateBanner(
        key: ValueKey('sub-refusal-${info.code}'),
        tone: MgTone.warn,
        icon: MgIcons.info,
        title: info.why,
        text: info.how,
        actions: [
          for (var i = 0; i < steps.length; i++)
            i == 0
                ? MgBtnInk(label: subNextLabel(tr, steps[i], args), onTap: on[steps[i]], expand: false, height: 40)
                : MgBtnGhostLight(label: subNextLabel(tr, steps[i], args), onTap: on[steps[i]], expand: false, height: 40),
          if (onBack != null) MgBtnText(label: tr.tr('subBtn_back'), onTap: onBack),
        ],
      );
    }
    return Container(
      key: ValueKey('sub-refusal-${info.code}'),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: const Color(0xFFFFF9E6),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFFFD54F)),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Icon(Icons.info_outline, size: 18, color: Color(0xFF92400E)),
          const SizedBox(width: 8),
          Expanded(
            child: Text(info.why,
                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: Color(0xFF92400E))),
          ),
        ]),
        const SizedBox(height: 4),
        Text(info.how, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF6B4A12))),
        const SizedBox(height: 10),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (var i = 0; i < steps.length; i++)
            SizedBox(
              height: 36,
              child: i == 0
                  ? ElevatedButton(
                      onPressed: on[steps[i]],
                      style: ElevatedButton.styleFrom(
                        backgroundColor: MotoGoColors.green,
                        foregroundColor: Colors.black,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
                      ),
                      child: Text(subNextLabel(tr, steps[i], args),
                          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
                    )
                  : OutlinedButton(
                      onPressed: on[steps[i]],
                      style: OutlinedButton.styleFrom(
                        foregroundColor: MotoGoColors.black,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
                      ),
                      child: Text(subNextLabel(tr, steps[i], args),
                          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                    ),
            ),
          if (onBack != null)
            SizedBox(
              height: 36,
              child: TextButton(onPressed: onBack, child: Text(tr.tr('subBtn_back'))),
            ),
        ]),
      ]),
    );
  }
}

/// Zamítnutí v listu zespodu (platba, úprava rezervace) — bílý podklad
/// v obou vzhledech; [card] dostane kontext listu (pro `Navigator.pop`).
Future<T?> showSubRefusalSheet<T>(BuildContext context, Widget Function(BuildContext sheet) card) =>
    showModalBottomSheet<T>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheet) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
          child: Material(
            color: Colors.white,
            borderRadius: BorderRadius.circular(18),
            child: Padding(padding: const EdgeInsets.all(12), child: card(sheet)),
          ),
        ),
      ),
    );
