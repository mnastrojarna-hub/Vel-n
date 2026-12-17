import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/currency.dart';
import '../../core/i18n/i18n_provider.dart';
import 'subscription_api.dart';
import 'subscription_models.dart';

/// Slevový kód / poukaz v koupi předplatného (spec §2–§3): seznam kódů,
/// ověřená nabídka ceny ze serveru a přepočet při změně platby. Appka nic
/// nepočítá — cena, sleva i rozpis splátek jsou z `subscription_quote`.
mixin SubDiscountCtrl<T extends ConsumerStatefulWidget> on ConsumerState<T> {
  List<String> dcCodes = const [];
  SubQuote? dcQuote;
  bool dcBusy = false;
  String? dcError;
  int _dcSeq = 0;

  /// Aktuální výběr (tarif, roční / měsíční, kanál platby).
  String get dcPlan;
  String get dcBilling;
  String get dcChannel;

  /// Bez kódu není co ověřovat; s kódem jen s nabídkou pro TENTO výběr.
  bool get dcReady => dcCodes.isEmpty || (!dcBusy && (dcQuote?.fits(dcPlan, dcBilling, dcChannel) ?? false));

  /// Ověřená nabídka pro aktuální výběr (jinak null).
  SubQuote? get dcLive => dcCodes.isNotEmpty && dcReady ? dcQuote : null;

  /// Věta k důvodu odmítnutí (§6); `min` jako částka.
  String dcMessage(String? error, Map<String, dynamic> params) {
    final tr = t(context);
    if (error == 'network') return tr.tr('subWhy_network');
    final min = num.tryParse('${params['min'] ?? ''}');
    return tr.trArgs(subCodeErrorKey(error), {'min': min == null ? '' : Money.czk(min)});
  }

  Future<SubQuote> _ask(List<String> codes) =>
      SubscriptionApi.quote(plan: dcPlan, billing: dcBilling, channel: dcChannel, codes: codes);

  /// „Uplatnit“: null = kód přijat (list se zavře), jinak věta proč ne.
  Future<String?> dcApply(String raw) async {
    final code = raw.trim().toUpperCase();
    if (code.isEmpty) return null;
    if (dcCodes.contains(code)) return t(context).tr('subDcDup');
    final seq = ++_dcSeq;
    final q = await _ask([...dcCodes, code]);
    if (!mounted || seq != _dcSeq) return null;
    if (q.success) {
      setState(() {
        dcCodes = [...dcCodes, code];
        dcQuote = q;
        dcError = null;
      });
      return null;
    }
    final msg = dcMessage(q.error, q.params);
    final bad = q.rejected;
    final older = dcCodes.where(bad.contains).toList();
    // Neplatný je některý z dříve uplatněných kódů → odebrat a zkusit nový znovu.
    if (older.isNotEmpty && !bad.contains(code)) {
      setState(() {
        dcCodes = [for (final c in dcCodes) if (!bad.contains(c)) c];
        dcError = msg;
      });
      return dcApply(code);
    }
    if (older.isNotEmpty) {
      setState(() => dcCodes = [for (final c in dcCodes) if (!bad.contains(c)) c]);
      dcRequote();
    }
    return msg;
  }

  void dcRemove(String code) {
    setState(() {
      dcCodes = [for (final c in dcCodes) if (c != code) c];
      dcError = null;
    });
    dcRequote();
  }

  /// Nová nabídka po změně tarifu / platby / kódů; odmítnutý kód se odebere
  /// a zákazník vidí proč (§2: „zeptá se znovu se zbylými kódy“).
  Future<void> dcRequote() async {
    final seq = ++_dcSeq;
    if (dcCodes.isEmpty) {
      setState(() {
        dcQuote = null;
        dcBusy = false;
      });
      return;
    }
    setState(() => dcBusy = true);
    for (var i = 0; i < 4 && dcCodes.isNotEmpty; i++) {
      final q = await _ask(dcCodes);
      if (!mounted || seq != _dcSeq) return;
      if (q.success) {
        setState(() {
          dcQuote = q;
          dcBusy = false;
        });
        return;
      }
      final bad = q.rejected.where(dcCodes.contains).toSet();
      setState(() {
        dcError = dcMessage(q.error, q.params);
        dcCodes = [for (final c in dcCodes) if (!bad.contains(c)) c];
      });
      if (bad.isEmpty) break; // síť / starší server: zůstane „Zkusit znovu“
    }
    if (mounted && seq == _dcSeq) {
      setState(() {
        dcQuote = null;
        dcBusy = false;
      });
    }
  }

  /// Koupě odmítla kód (HTTP 409, §3): koupě nevznikla → kód odebrat,
  /// ukázat důvod a přepočítat. false = jiné odmítnutí (běžná hláška).
  bool dcBuyRefused(SubResult r) {
    if (r.success || !kSubCodeErrors.contains(r.error)) return false;
    final bad = {
      if (r.str('bad_code') case final String b) b.toUpperCase(),
      for (final e in r.listOf('invalid')) if (e['code'] != null) '${e['code']}'.toUpperCase(),
    };
    setState(() {
      dcError = dcMessage(r.error, {...r.params, if (r.data['min'] != null) 'min': r.data['min']});
      // Starší server bez slev / sleva už nepokryje cenu: kódy pryč jen u
      // `discount_unsupported` (s větou — nikdy tiše), jinak jen ty odmítnuté.
      dcCodes = r.error == 'discount_unsupported' ? const [] : [for (final c in dcCodes) if (!bad.contains(c)) c];
    });
    dcRequote();
    return true;
  }
}
