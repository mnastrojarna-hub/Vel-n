import 'gear_contract.dart';
import 'gear_extras.dart';
import 'gear_offer_provider.dart';
import 'gear_order_api.dart';
import 'gear_quote.dart';
import 'gear_order_summary_model.dart';

export 'gear_order_controller.dart';
export 'gear_order_summary_model.dart';

/// Podklady formuláře (načtené jednou při otevření).
class GearOrderData {
  final GearRentalSettings cfg;
  final List<GearPrice> prices;
  final List<GearBranch> branches;
  final List<GearClosure> closures;
  final DateTime today;
  GearOrderData({
    required this.cfg,
    required this.prices,
    required this.branches,
    required this.closures,
    required this.today,
  }) : by = {for (final p in prices) p.key: p};

  final Map<String, GearPrice> by;

  /// Formulář jen se zapnutou službou a neprázdným ceníkem (web `$enabled`).
  bool get available => cfg.enabled && prices.isNotEmpty;
}

/// Kontakt (web sekce 4). E-mail = e-mail účtu (jen ke čtení).
class GearContact {
  String name = '', email = '', phone = '', street = '', zip = '', city = '';
  String company = '', ico = '', dic = '';

  GearContact copy() => GearContact()
    ..name = name
    ..email = email
    ..phone = phone
    ..street = street
    ..zip = zip
    ..city = city
    ..company = company
    ..ico = ico
    ..dic = dic;
}

/// Stav objednávky (zrcadlo `MGGR.S` webu). Měnitelná kopie: kontrolér
/// vždy upraví [copy] a nastaví ji jako nový stav.
class GearOrderState {
  GearOrderData? data;
  String? branchId;
  DateTime? start, end;
  bool open = false;
  GearMsg? calNote;
  DateTime? month;
  Map<String, String> sel = {};
  List<GearMsg> drops = const [];

  /// Nabídka doplňků pobočky v termínu a výběr `{'klíč|velikost': počet}`.
  List<GearExtra> extras = const [];
  Map<String, int> xsel = {};
  Map<String, dynamic>? avail;
  String availKey = '';
  String quoteKey = '';
  bool quoteWait = false;
  Map<String, dynamic>? quoteRes;
  bool voucherOn = false;
  String vcode = '';
  String vstate = '';
  String pickupTime = '09:00';
  GearContact contact = GearContact();
  bool companyOn = false;
  String note = '';
  bool vop = false, gdpr = false;
  bool busy = false;
  GearMsg? error;
  String? draftId;

  GearOrderState copy() => GearOrderState()
    ..data = data
    ..branchId = branchId
    ..start = start
    ..end = end
    ..open = open
    ..calNote = calNote
    ..month = month
    ..sel = Map.of(sel)
    ..drops = drops
    ..extras = extras
    ..xsel = Map.of(xsel)
    ..avail = avail
    ..availKey = availKey
    ..quoteKey = quoteKey
    ..quoteWait = quoteWait
    ..quoteRes = quoteRes
    ..voucherOn = voucherOn
    ..vcode = vcode
    ..vstate = vstate
    ..pickupTime = pickupTime
    ..contact = contact.copy()
    ..companyOn = companyOn
    ..note = note
    ..vop = vop
    ..gdpr = gdpr
    ..busy = busy
    ..error = error
    ..draftId = draftId;

  List<GearPrice> get prices => data?.prices ?? const [];

  GearBranch? get branch {
    for (final b in data?.branches ?? const <GearBranch>[]) {
      if (b.id == branchId) return b;
    }
    return null;
  }

  bool get isSelf => branch?.self ?? false;
  int get nDays => start != null && end != null ? gearCountDays(start!, end!) : 0;
  List<String> get keys => gearSelectedKeys(prices, sel);

  bool get complete =>
      gearComplete(prices, sel, hasBranch: branch != null, start: start, end: end, extras: xsel.isNotEmpty);

  /// Ceník + nabízené doplňky podle klíče (názvy v hláškách a souhrnu).
  Map<String, GearPrice> get by => {
        for (final e in extras) e.key: GearPrice(key: e.key, kind: 'extra', label: e.label, perDay: e.first),
        ...?data?.by,
      };

  /// `[{key,size}]` pro RPC (prázdná velikost = null), doplňky i s `qty`.
  List<Map<String, dynamic>> get itemsArg => [
        for (final k in keys) {'key': k, 'size': (sel[k] ?? '').isEmpty ? null : sel[k]},
        ...gearExtrasArg(xsel),
      ];

  GearDay dayState(DateTime d) => data == null
      ? GearDay.busy
      : gearDayState(d,
          today: data!.today, maxAhead: data!.cfg.maxAheadDays, closures: data!.closures, branchId: branchId);

  bool rangeOk(DateTime a, DateTime b) =>
      data != null &&
      gearRangeOk(a, b,
          today: data!.today, maxAhead: data!.cfg.maxAheadDays, closures: data!.closures, branchId: branchId);

  /// Nápověda nad kalendářem (web `renderCal`).
  GearMsg get hint => calNote ??
      GearMsg(start == null ? 'groHintStart' : (open ? 'groHintEnd' : 'groHintDone'));

  GearSummary get summary => GearSummary.of(this);
}

