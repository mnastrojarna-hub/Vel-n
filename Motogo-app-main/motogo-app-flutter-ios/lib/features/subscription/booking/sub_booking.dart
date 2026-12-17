import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../booking/booking_models.dart';
import '../../booking/booking_provider.dart';
import '../subscription_breakdown.dart';
import '../subscription_models.dart';
import '../subscription_provider.dart';

/// Předplatné u rozpracované rezervace (formulář `/booking` + platba).
/// Tvorba rezervace se NEMĚNÍ (vkládá se běžná cena); slevu a vazbu na
/// předplatné přizná až server (`apply_subscription_to_booking` /
/// `apply_subscriber_delivery`). Tady je jen náhled a volba zákazníka.
class SubBookingState {
  final MySubscription sub;
  final SubCheck? check;
  final bool loading;
  final bool optedOut;
  final String? key;

  /// Odmítnutí dopravy z předplatného známé předem (b8), jinak null.
  final SubCheck? delivery;
  const SubBookingState(
      {required this.sub, this.check, this.loading = false, this.optedOut = false, this.key, this.delivery});

  /// Výpůjčka se uhradí z předplatného (termín prošel pravidly a zákazník
  /// nezvolil běžnou cenu).
  bool get applies => !optedOut && check?.ok == true;

  /// Tarif termín odmítl a zákazník zatím nezvolil další krok → formulář
  /// nepustí dál (žádná rezervace za běžnou cenu bez výslovné volby).
  bool get blocks => !optedOut && !loading && check != null && !check!.ok;

  /// Ověřuje se → CTA počká (jinak by se mohla založit běžná rezervace).
  bool get waits => loading && !optedOut;
}

/// Přání „Doplatit dny navíc“ u NOVÉ rezervace přes limit tarifu (P10 §4,
/// P13 D): rezervace vznikne na délku limitu (0 Kč z předplatného) a hned
/// po potvrzení se otevře její úprava s koncem [wantedEnd] — dny navíc se
/// doplatí stávající cestou (`subscription_change_booking` + platba kartou
/// / kryptoměnou). Nedokončí-li zákazník doplatek, zůstává mu potvrzená
/// rezervace na délku limitu (nic neuvízne).
class SubExtraWish {
  /// Klíč ZKRÁCENÉHO termínu (`subCheckKey`), ke kterému přání patří.
  final String key;
  final DateTime wantedEnd;
  final int extraDays;
  final num extraPrice;
  const SubExtraWish({required this.key, required this.wantedEnd, required this.extraDays, required this.extraPrice});
}

final bookingSubExtraProvider = StateProvider<SubExtraWish?>((_) => null);

/// Potvrzená výpůjčka, ke které zákazník chtěl doplatit dny navíc —
/// děkovací stránka nabídne doplatek (úprava rezervace s koncem z přání).
class SubExtraAfter {
  final String bookingId;
  final SubExtraWish wish;
  const SubExtraAfter(this.bookingId, this.wish);

  /// Úprava rezervace s předvoleným koncem (dny navíc spočítá a naúčtuje
  /// server: `subscription_change_booking` + doplatek kartou / kryptoměnou).
  String get editRoute => '/reservations/$bookingId/edit?end=${subDay(wish.wantedEnd)}';
}

final subExtraAfterProvider = StateProvider<SubExtraAfter?>((_) => null);

/// Přání platné pro aktuální stav formuláře (jiný termín / běžná cena = nic).
SubExtraWish? subExtraWishFor(SubBookingState? s, SubExtraWish? w) =>
    s != null && w != null && s.applies && s.key == w.key ? w : null;

/// Klíč termínu, u kterého zákazník výslovně zvolil běžnou cenu.
final bookingSubOptOutProvider = StateProvider<String?>((_) => null);

/// Stav pro rozpracovanou rezervaci; null = zákazník předplatné nemá.
final bookingSubStateProvider = Provider<SubBookingState?>((ref) {
  final sub = ref.watch(mySubscriptionProvider).valueOrNull;
  if (sub == null || !sub.has) return null;
  final draft = ref.watch(bookingDraftProvider);
  final moto = ref.watch(bookingMotoProvider);
  final s = draft.startDate, e = draft.endDate;
  if (moto == null || s == null || e == null) return SubBookingState(sub: sub);
  final key = subCheckKey(moto.id, s, e);
  final chk = ref.watch(subscriptionCheckProvider(key));
  final optedOut = ref.watch(bookingSubOptOutProvider) == key;
  // Doprava se ptá jen u výpůjčky, která se z předplatného opravdu uhradí.
  final dKey = chk.valueOrNull?.ok == true && !optedOut
      ? subDeliveryCheckKey(moto.id,
          pickup: draft.pickupMethod == 'delivery',
          ret: draft.returnMethod == 'delivery',
          pLat: draft.pickupLat,
          pLng: draft.pickupLng,
          rLat: draft.returnLat,
          rLng: draft.returnLng)
      : null;
  return SubBookingState(
    sub: sub,
    check: chk.valueOrNull,
    loading: chk.isLoading,
    optedOut: optedOut,
    key: key,
    delivery: dKey == null ? null : ref.watch(subDeliveryCheckProvider(dKey)).valueOrNull,
  );
});

/// Cena k zobrazení (formulář i platba): z předplatného = jen doprava se
/// slevou tarifu; běžná rezervace aktivního předplatitele = doprava se
/// slevou (P9 část A); jinak beze změny. Vkládá se dál BĚŽNÁ cena —
/// konečnou částku určí server po vytvoření.
PriceBreakdown subDisplayBreakdown(PriceBreakdown bd, SubBookingState? s, {SubDeliveryQuote? quote}) {
  if (s == null) return bd;
  final disc = s.sub.deliveryDiscount;
  final rate = s.sub.deliveryKmRate, base = s.sub.deliveryBaseFee;
  // Závazná cena ze serveru (b7 `subscription_delivery_quote`); dokud ji
  // server nevrátí (starší server, načítání), platí dosavadní výpočet.
  final pick = !disc
      ? bd.pickupDeliveryFee
      : quote?.pickup ?? subscriberDeliverySide(bd.pickupDeliveryFee, rate, base: base);
  final ret = !disc
      ? bd.returnDeliveryFee
      : quote?.ret ?? subscriberDeliverySide(bd.returnDeliveryFee, rate, base: base);
  if (s.applies) {
    return PriceBreakdown(
      basePrice: 0,
      extrasTotal: 0,
      pickupDeliveryFee: pick,
      returnDeliveryFee: ret,
      discountTotal: 0,
      total: pick + ret,
      days: bd.days,
    );
  }
  if (!disc) return bd;
  final saved = bd.deliveryFee - (pick + ret);
  final total = bd.total - saved;
  return PriceBreakdown(
    basePrice: bd.basePrice,
    extrasTotal: bd.extrasTotal,
    pickupDeliveryFee: pick,
    returnDeliveryFee: ret,
    discountTotal: bd.discountTotal,
    total: total < 0 ? 0 : total,
    days: bd.days,
    loyaltyDiscount: bd.loyaltyDiscount,
    loyaltyPercent: bd.loyaltyPercent,
    loyaltyLevel: bd.loyaltyLevel,
    loyaltyRankName: bd.loyaltyRankName,
    latePickupDiscount: bd.latePickupDiscount,
  );
}

/// Doplňky k zobrazení: u výpůjčky z předplatného všechny za 0 Kč (R6,
/// i vozík — P11b §8.1).
List<SelectedExtra> subDisplayExtras(List<SelectedExtra> extras, SubBookingState? s) {
  if (s == null || !s.applies) return extras;
  return [
    for (final e in extras)
      e.price == 0 ? e : SelectedExtra(id: e.id, name: e.name, price: 0, quantity: e.quantity, size: e.size),
  ];
}

/// Náhled pro formulář: cena a doplňky (jedno místo pro oba vzhledy).
final bookingDisplayBreakdownProvider = Provider<PriceBreakdown>((ref) {
  final bd = ref.watch(priceBreakdownProvider);
  final s = ref.watch(bookingSubStateProvider);
  final ask = s != null && s.sub.deliveryDiscount && bd.deliveryFee > 0;
  final quote = ask
      ? ref.watch(subDeliveryQuoteProvider('${bd.pickupDeliveryFee}|${bd.returnDeliveryFee}')).valueOrNull
      : null;
  return subDisplayBreakdown(bd, s, quote: quote);
});

final bookingDisplayExtrasProvider = Provider<List<SelectedExtra>>(
    (ref) => subDisplayExtras(ref.watch(effectiveExtrasProvider), ref.watch(bookingSubStateProvider)));
