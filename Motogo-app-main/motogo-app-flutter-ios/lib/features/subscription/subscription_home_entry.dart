import 'dart:math' as math;

import 'package:flutter/foundation.dart' show ValueListenable;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/theme.dart';
import '../../core/v2/icons/mg_icon.dart';
import '../../core/v2/motion/mg_anim_loops.dart';
import '../../core/v2/tokens/mg_colors.dart';
import '../../core/v2/widgets/mg_surfaces.dart';
import '../home/v2/home_offer_block_v2.dart' show HomeLinkRow;
import 'subscription_models.dart';
import 'subscription_provider.dart';
import 'subscription_routes.dart';

/// Texty a cíl vstupu do předplatného (Domů, P7 §5). null = nic neukazovat.
({String title, String sub, String route})? subHomeEntry(AppTranslations tr, MySubscription s, SubOffer o) {
  if (s.has) {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final from = s.nextPossible ?? s.usableFrom;
    final sub = s.isPending
        ? tr.tr('subHomePending')
        : s.isSuspended
            ? tr.tr('subHomeSuspended')
            : from != null && from.isAfter(today)
                ? tr.trArgs('subHomeNext', {'date': '${from.day}. ${from.month}. ${from.year}'})
                : tr.tr('subHomeNow');
    return (title: tr.trArgs('subHomeMine', {'plan': s.planName}), sub: sub, route: kSubManageRoute);
  }
  // Skončené předplatné, se kterým jde ještě něco udělat → správa (i při
  // vypnutém prodeji; koupi nenabízí).
  final last = s.last;
  if (last != null && last.actionable) {
    return (
      title: tr.trArgs('subHomeMine', {'plan': last.planName ?? ''}),
      sub: tr.tr(last.openOrders.isNotEmpty ? 'subHomePending' : 'subHomeLast'),
      route: kSubManageRoute,
    );
  }
  if (!o.canBuy) return null;
  final min = o.plans.where((p) => !p.soldOut).map((p) => p.monthlyPrice).fold<num?>(null, (a, b) => a == null || b < a ? b : a);
  return (
    title: tr.tr('subHomeCta'),
    sub: min == null ? tr.tr('subOfferTitle') : tr.trArgs('subHomeSub', {'price': Money.czk(min)}),
    route: kSubOfferRoute,
  );
}

/// Jemný přeliv přes tlačítko (3 s smyčka; „omezit pohyb“ / mimo obrazovku
/// = statický stav — `MgLoopClock`).
class _Sheen extends StatelessWidget {
  final Widget child;
  final Color color;
  const _Sheen({required this.child, required this.color});

  @override
  Widget build(BuildContext context) => MgLoopClock(
        active: true,
        builder: (context, seconds) => _paint(seconds),
      );

  Widget _paint(ValueListenable<double>? seconds) {
    if (seconds == null) return child;
    return ValueListenableBuilder<double>(
      valueListenable: seconds,
      child: child,
      builder: (context, s, child) {
        final p = (s % 3.0) / 3.0; // 0..1
        final x = -1.5 + 3 * p;
        return Stack(children: [
          child!,
          Positioned.fill(
            child: IgnorePointer(
              child: ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment(x - 0.4, -0.3),
                      end: Alignment(x + 0.4, 0.3),
                      colors: [color.withValues(alpha: 0), color.withValues(alpha: 0.22 * math.sin(math.pi * p).abs()), color.withValues(alpha: 0)],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ]);
      },
    );
  }
}

/// Domů v2: řádek v duchu „Půjčit samotnou výbavu“ s korunkou a přelivem.
class SubHomeEntryV2 extends ConsumerWidget {
  /// Domů = odsazení řádků Domů; E-shop předává vlastní (karta nahoře).
  final EdgeInsetsGeometry padding;
  const SubHomeEntryV2({super.key, this.padding = const EdgeInsets.fromLTRB(16, 16, 16, 0)});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!ref.watch(subscriptionEntryProvider)) return const SizedBox.shrink();
    final e = subHomeEntry(t(context), ref.watch(mySubscriptionProvider).valueOrNull ?? MySubscription.none,
        ref.watch(subscriptionOfferProvider).valueOrNull ?? SubOffer.empty);
    if (e == null) return const SizedBox.shrink();
    return Padding(
      padding: padding,
      child: _Sheen(
        color: MgColors.neon,
        child: MgCard(
          key: const ValueKey('home-sub-row'),
          padding: EdgeInsets.zero,
          child: HomeLinkRow(icon: MgIcons.crown, title: e.title, sub: e.sub, onTap: () => context.push(e.route)),
        ),
      ),
    );
  }
}

/// Domů ve starém vzhledu: bílá karta jako „Půjčit samotnou výbavu“.
class SubHomeEntry extends ConsumerWidget {
  final EdgeInsetsGeometry padding;
  const SubHomeEntry({super.key, this.padding = const EdgeInsets.fromLTRB(16, 12, 16, 0)});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!ref.watch(subscriptionEntryProvider)) return const SizedBox.shrink();
    final e = subHomeEntry(t(context), ref.watch(mySubscriptionProvider).valueOrNull ?? MySubscription.none,
        ref.watch(subscriptionOfferProvider).valueOrNull ?? SubOffer.empty);
    if (e == null) return const SizedBox.shrink();
    return Padding(
      padding: padding,
      child: _Sheen(
        color: MotoGoColors.green,
        child: GestureDetector(
          key: const ValueKey('home-sub-row-old'),
          onTap: () => context.push(e.route),
          child: Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: MotoGoColors.green, width: 1.5),
            ),
            child: Row(children: [
              const Icon(Icons.workspace_premium, size: 28, color: MotoGoColors.greenDarker),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(e.title, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: MotoGoColors.black)),
                  Text(e.sub, style: const TextStyle(fontSize: 12, color: MotoGoColors.g400)),
                ]),
              ),
              const Icon(Icons.chevron_right, color: MotoGoColors.g400),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Řádek „Spravovat předplatné“ / „MotoGo24 Předplatné“ (Profil, E-shop).
String subEntryLabel(AppTranslations tr, WidgetRef ref) =>
    (ref.watch(subManageEntryProvider)) ? tr.tr('subManageTitle') : tr.tr('subOfferTitle');

String subEntryRoute(WidgetRef ref) => ref.watch(subManageEntryProvider) ? kSubManageRoute : kSubOfferRoute;
