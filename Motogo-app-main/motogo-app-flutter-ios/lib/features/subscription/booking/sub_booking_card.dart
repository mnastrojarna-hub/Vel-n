import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/i18n/i18n_provider.dart';
import '../../../core/theme.dart';
import '../../../core/v2/flag/v2_scope.dart';
import '../../../core/v2/icons/mg_icon.dart';
import '../../../core/v2/states/mg_state_banner.dart';
import '../../../core/v2/states/mg_tone.dart';
import '../../../core/v2/widgets/mg_buttons.dart';
import '../../../core/currency.dart';
import '../../booking/booking_models.dart';
import '../subscription_api.dart';
import '../subscription_provider.dart';
import '../subscription_refusal.dart';
import '../subscription_refusal_view.dart';
import '../subscription_routes.dart';
import 'sub_booking.dart';

String _d(DateTime d) => '${d.day}. ${d.month}. ${d.year}';

/// Předplatné v rezervačním formuláři (oba vzhledy): „Hrazeno předplatným
/// {TARIF} — 0 Kč“, nebo zamítnutí s důvodem a dalšími kroky (P3 §2,
/// P10 §5). Nepředplatitel nevidí nic.
class SubBookingCard extends ConsumerWidget {
  final BookingDraft draft;
  final void Function(BookingDraft Function(BookingDraft)) onUpd;
  final VoidCallback onOpenCalendar;
  final VoidCallback onBack;
  const SubBookingCard({
    super.key,
    required this.draft,
    required this.onUpd,
    required this.onOpenCalendar,
    required this.onBack,
  });

  void _setDates(DateTime s, DateTime e) =>
      onUpd((d) => d.copyWith(startDate: () => s, endDate: () => e));

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(bookingSubStateProvider);
    if (s == null || s.key == null) return const SizedBox.shrink();
    final tr = t(context);
    final v2 = MgV2.on(context);
    final plan = s.check?.planName.isNotEmpty == true ? s.check!.planName : s.sub.planName;
    Widget pad(Widget c) => Padding(
        key: const ValueKey('sub-booking-card'), padding: const EdgeInsets.fromLTRB(16, 12, 16, 0), child: c);

    if (s.loading) {
      return pad(Row(children: [
        const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)),
        const SizedBox(width: 10),
        Expanded(child: Text(tr.tr('subBkChecking'), style: const TextStyle(fontSize: 12, color: MotoGoColors.g600))),
      ]));
    }
    final chk = s.check;
    if (chk == null) return const SizedBox.shrink();
    void optOut() => ref.read(bookingSubOptOutProvider.notifier).state = s.key;
    void optIn() => ref.read(bookingSubOptOutProvider.notifier).state = null;

    if (chk.ok && s.optedOut) {
      final text = tr.trArgs('subBkRegularChosen', {'plan': plan});
      return pad(v2
          ? MgStateBanner(tone: MgTone.info, title: text, actions: [
              MgBtnText(label: tr.tr('subBkUseSub'), onTap: optIn),
            ])
          : Row(children: [
              Expanded(child: Text(text, style: const TextStyle(fontSize: 12, color: MotoGoColors.g600))),
              TextButton(onPressed: optIn, child: Text(tr.tr('subBkUseSub'))),
            ]));
    }
    final dRef = chk.deliveryRefusal ?? s.delivery?.deliveryRefusal;
    if (chk.ok && dRef != null) {
      // b7 / b8: server předem říká, proč by přistavení neprošlo (jen když
      // to pošle) — důvod + vyzvednutí na pobočce / běžná cena.
      return pad(SubRefusalCard.of(context,
          code: dRef,
          params: {...?s.delivery?.params, 'plan_name': plan},
          on: {
            SubNext.branchPickup: () => onUpd((d) => d.copyWith(pickupMethod: 'store', returnMethod: 'store')),
            SubNext.regular: optOut,
          },
          onBack: onBack));
    }
    if (chk.ok) {
      final title = tr.trArgs('subBkCovered', {'plan': plan});
      final until = chk.conditionalUntil;
      final wish = subExtraWishFor(s, ref.watch(bookingSubExtraProvider));
      final note = [
        tr.tr('subBkCoveredNote'),
        if (wish != null)
          tr.trArgs('subBkExtraNote',
              {'n': wish.extraDays, 'price': Money.czk(wish.extraPrice), 'date': _d(wish.wantedEnd)}),
        if (chk.conditional) tr.trArgs('subBkConditional', {'date': until == null ? '' : _d(until)}),
        if (chk.listPrice > 0) tr.trArgs('subBkListPrice', {'price': Money.czk(chk.listPrice)}),
      ].join(' ');
      if (v2) {
        return pad(MgStateBanner(
          tone: MgTone.ok,
          icon: MgIcons.crown,
          title: title,
          text: note,
          actions: [MgBtnText(label: tr.tr('subBkPayRegular'), onTap: optOut)],
        ));
      }
      return pad(Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: MotoGoColors.greenPale,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: MotoGoColors.green, width: 1.5),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w900, color: MotoGoColors.greenDarker)),
          const SizedBox(height: 4),
          Text(note, style: const TextStyle(fontSize: 12, color: MotoGoColors.g600)),
          Align(
            alignment: Alignment.centerRight,
            child: TextButton(onPressed: optOut, child: Text(tr.tr('subBkPayRegular'))),
          ),
        ]),
      ));
    }
    if (s.optedOut) {
      return pad(Text(tr.trArgs('subBkRegularChosen', {'plan': plan}),
          style: const TextStyle(fontSize: 12, color: MotoGoColors.g600)));
    }
    final start = draft.startDate!, end = draft.endDate!;
    final days = end.difference(start).inDays + 1;
    final next = chk.nextPossible;
    final short = subShortenedEnd(start, chk.params);
    final xd = chk.params['extra_days'], xp = chk.params['extra_price'];
    return pad(SubRefusalCard.of(
      context,
      code: chk.code,
      params: chk.params,
      nextPossible: next,
      args: {
        'date': next == null ? '' : _d(next),
        'n': chk.params['max_days'] ?? '',
        'price': chk.listPrice > 0 ? Money.czk(chk.listPrice) : '',
      },
      on: {
        if (next != null) SubNext.bookFrom: () => _setDates(next, next.add(Duration(days: days - 1))),
        if (short != null) SubNext.shorten: () => _setDates(start, short),
        // Dny navíc za běžnou cenu: rezervace na délku limitu + doplatek
        // zbytku hned po potvrzení (viz [SubExtraWish]).
        if (short != null && xd is num && xp is num && xd > 0)
          SubNext.payExtra: () {
            ref.read(bookingSubExtraProvider.notifier).state = SubExtraWish(
                key: subCheckKey(s.key!.split('|').first, start, short),
                wantedEnd: end,
                extraDays: xd.toInt(),
                extraPrice: xp);
            _setDates(start, short);
          },
        SubNext.regular: optOut,
        SubNext.myReservations: () => GoRouter.of(context).go('/reservations'),
        SubNext.upgrade: () => context.push(kSubManageRoute),
        SubNext.manage: () => context.push(kSubManageRoute),
        SubNext.buy: () => context.push(kSubOfferRoute),
        SubNext.otherDates: onOpenCalendar,
        SubNext.otherMoto: () => GoRouter.of(context).go('/search'),
        SubNext.profile: () => context.push('/profile'),
        SubNext.branchPickup: () => onUpd((d) => d.copyWith(pickupMethod: 'store', returnMethod: 'store')),
        SubNext.retry: () => ref.invalidate(subscriptionCheckProvider(s.key!)),
        SubNext.startNow: () async {
          final r = await SubscriptionApi.startNow();
          ref.invalidate(mySubscriptionProvider);
          ref.invalidate(subscriptionCheckProvider(s.key!));
          if (!r.success && context.mounted) {
            ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(
                content: Text(subRefusal(r.error, tr: tr.trArgs).why)));
          }
        },
      },
      onBack: onBack,
    ));
  }
}
