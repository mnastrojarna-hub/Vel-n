// Dny navíc / výměna s doplatkem u výpůjčky z PŘEDPLATNÉHO (P10 §4, P11a §3.4)
// — doplatek jde STÁVAJÍCÍ cestou doplatku úpravy (`PaymentFlowType.extension`
// → `process-payment` `type:'extension'` → `complete_extension` přes trvalou
// frontu). Liší se jen tím, že:
//  • částku určil server suchým během `subscription_change_booking` (ceník dnů
//    navíc bez slev) — appka ji jen převezme,
//  • payload `change` nese JEN `_sub_change` (nový termín / motorka / čas),
//    `_base` a `new_total`; změnu zapíše VÝHRADNĚ server po připsání peněz
//    (`subscription_change_booking(…, p_paid, p_payment_ref)`, P12 §5.5),
//  • appka po platbě nic nezapisuje (sloupce předplatného hlídá pojistka).
// Čisté funkce bez Flutteru (testy).

const kSubChangeKey = '_sub_change';

/// Je rozpracovaná platba doplatkem změny výpůjčky z předplatného?
bool isSubChange(Map<String, dynamic>? pending) => pending?[kSubChangeKey] is Map;

String _day(DateTime d) =>
    '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// `PaymentContext.pendingEditChanges` pro doplatek. [oldTotal] = cena před
/// změnou (server pozná zastaralý stav), [newTotal] = cena po změně ze
/// suchého běhu (`new_total`).
Map<String, dynamic> subChangePending({
  required DateTime start,
  required DateTime end,
  String? motoId,
  String? pickupTime,
  required num oldTotal,
  required num newTotal,
  int extraDays = 0,
}) =>
    {
      kSubChangeKey: {
        's': _day(start),
        'e': _day(end),
        if (motoId != null) 'm': motoId,
        if (pickupTime != null) 't': pickupTime,
      },
      '_sub_extra_days': extraDays,
      '_base': {'p': oldTotal.round()},
      'total_price': newTotal,
    };

/// Payload `change` pro `process-payment` (null = nejde o změnu z předplatného).
Map<String, dynamic>? subChangePayload(Map<String, dynamic>? pending) {
  final c = pending?[kSubChangeKey];
  if (c is! Map) return null;
  final base = pending!['_base'];
  final total = pending['total_price'];
  return {
    kSubChangeKey: {for (final e in c.entries) '${e.key}': e.value},
    if (base is Map && base['p'] != null) '_base': {'p': base['p']},
    if (total is num) 'new_total': total,
  };
}
