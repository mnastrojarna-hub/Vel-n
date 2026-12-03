// „Přidat kus“ k ZAPLACENÉ výpůjčce jen výbavy — doplatek jde STÁVAJÍCÍ
// cestou doplatku úpravy (`PaymentFlowType.extension` → `process-payment`
// `type:'extension'`, `mode:'intent'`, `card_min`, `attempt_id` →
// `complete_extension` přes trvalou frontu). Tady je jen to, čím se tahle
// změna od úpravy motorkové rezervace liší:
//  • payload `change` smí nést JEN `_gear_add`, `_base`, `new_total`
//    (cokoli navíc server bere jako jinou změnu → `gear_app_format`),
//  • kus zapisuje VÝHRADNĚ server po připsání peněz (i e-mail s dokladem) —
//    appka po platbě nic nezapisuje ani nerozesílá.
// Čisté funkce bez Flutteru (testy).

const kGearAddChangeKey = '_gear_add';

/// Je rozpracovaná změna platby „Přidat kus“?
bool isGearAddChange(Map<String, dynamic>? pending) => pending?[kGearAddChangeKey] is Map;

/// `PaymentContext.pendingEditChanges` pro přidání kusu. [oldTotal] = cena
/// výpůjčky před změnou (server podle ní pozná zastaralý stav), [newTotal] =
/// cena po přidání — důkaz zaplacení (`total_price`, serveru se neposílá jako
/// sloupec). [label] = název kusu pro výsledkovou obrazovku (interní).
Map<String, dynamic> gearAddPending({
  required String key,
  required String size,
  required String label,
  required num oldTotal,
  required num newTotal,
}) =>
    {
      kGearAddChangeKey: {'key': key, 'size': size},
      '_gear_add_label': label,
      '_base': {'p': oldTotal.round()},
      'total_price': newTotal,
    };

/// Payload `change` pro `process-payment` (null = nejde o přidání kusu).
Map<String, dynamic>? gearAddChangePayload(Map<String, dynamic>? pending) {
  final g = pending?[kGearAddChangeKey];
  if (g is! Map) return null;
  final base = pending!['_base'];
  final total = pending['total_price'];
  return {
    kGearAddChangeKey: {'key': '${g['key']}', 'size': '${g['size']}'},
    if (base is Map && base['p'] != null) '_base': {'p': base['p']},
    if (total is num) 'new_total': total,
  };
}

/// Název a velikost přidávaného kusu (výsledková obrazovka).
({String label, String size}) gearAddItemOf(Map<String, dynamic>? pending) {
  final g = pending?[kGearAddChangeKey];
  return (
    label: '${pending?['_gear_add_label'] ?? (g is Map ? g['key'] : '') ?? ''}',
    size: g is Map ? '${g['size'] ?? ''}' : '',
  );
}

/// Důvod, proč zaplacený kus už nešel přidat (`complete_extension`
/// `state:'failed'`) → klíč věty; null = důvod není z přidání kusu.
String? gearAddFailKey(String? reason) => switch (reason) {
      'out_of_stock' => 'gearAddFailStock',
      'gear_price_changed' => 'gearAddFailPrice',
      'already_has_item' => 'gearAddErrHas',
      'not_editable' => 'gearAddErrNotEditable',
      'bad_size' => 'gearAddErrSize',
      'bad_item' => 'gearAddErrItem',
      'disabled' => 'gearAddErrDisabled',
      'gear_add_rejected' => 'gearAddFailOther',
      _ => null,
    };
