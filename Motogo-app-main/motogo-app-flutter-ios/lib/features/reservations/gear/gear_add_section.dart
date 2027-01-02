import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/currency.dart';
import '../../../core/i18n/i18n_provider.dart';
import '../../../core/v2/flag/v2_scope.dart';
import '../../gear_rental/gear_contract.dart';
import '../reservation_models.dart';
import '../v2/res_gear_add_v2.dart';
import 'gear_add_api.dart';
import 'gear_add_pay.dart';
import 'gear_add_texts.dart';
import 'gear_add_view.dart';
import '../../gear_rental/gear_extras.dart' show gearExtraLabel, gearExtraText;
import 'gear_models.dart' show kGearTypes;

/// Sekce „Přidat kus“ v úpravě výpůjčky JEN výbavy (oba vzhledy). Ukáže se
/// VÝHRADNĚ tehdy, když to pro tuhle výpůjčku potvrdí server
/// (`get_gear_add_options`: `editable` + aspoň jeden druh) — jinak nezabírá
/// žádné místo a obrazovka je jako dosud. Druh → velikost → cena ze serveru
/// (náhled) → potvrzení: nezaplacená výpůjčka / doplatek 0 Kč se zapíše hned,
/// zaplacená s doplatkem jde na platbu kartou a kus zapíše server po platbě.
class GearAddSection extends ConsumerStatefulWidget {
  final Reservation res;
  /// Kus je zapsaný → rodič znovu načte rezervaci a seznamy.
  final VoidCallback onChanged;
  /// Sekce se (ne)nabízí — rodič podle toho skryje „přidání po telefonu“.
  final ValueChanged<bool>? onAvailable;
  const GearAddSection({super.key, required this.res, required this.onChanged, this.onAvailable});

  @override
  ConsumerState<GearAddSection> createState() => _GearAddSectionState();
}

class _GearAddSectionState extends ConsumerState<GearAddSection> with AutomaticKeepAliveClientMixin {
  GearAddOptions? _opts;
  String? _key;
  String? _size;
  GearAddQuote? _quote;
  bool _quoting = false;
  bool _busy = false;
  String? _done;
  String? _err;
  bool _told = false;
  int _loadSeq = 0;
  int _quoteSeq = 0;

  String get _id => widget.res.id;

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(covariant GearAddSection old) {
    super.didUpdateWidget(old);
    if (old.res != widget.res) _load();
  }

  /// Nabídka ze serveru (po každém načtení rezervace znovu). Rozdělaný výběr
  /// zůstane, jen pokud ho nová nabídka pořád obsahuje.
  Future<void> _load() async {
    final seq = ++_loadSeq;
    final o = await ref.read(gearAddApiProvider).options(_id);
    if (!mounted || seq != _loadSeq) return;
    final keep = o?.item(_key);
    setState(() {
      _opts = o;
      if (keep == null || !keep.sizes.any((s) => s.size == _size && s.available)) {
        _quoteSeq++;
        _quoting = false;
        _quote = null;
        _size = null;
        if (keep == null) _key = null;
      }
    });
    _tell();
  }

  /// Po zápisu posledního druhu / odmítnutí zůstává vidět aspoň hláška.
  bool get _visible => _opts != null || _done != null || _err != null;

  void _tell() {
    final on = _opts != null;
    if (_told == on) return;
    _told = on;
    widget.onAvailable?.call(on);
  }

  void _pickKind(String key) {
    if (_busy) return;
    final same = _key == key;
    _quoteSeq++;
    setState(() {
      _key = same ? null : key;
      _size = null;
      _quote = null;
      _quoting = false;
      _done = null;
      _err = null;
    });
    final it = same ? null : _opts?.item(key);
    // Druh bez velikostí (UNI): není co vybírat → rovnou cena.
    if (it != null && it.singleSize) _pickSize(it.sizes.first.size);
  }

  Future<void> _pickSize(String size) async {
    final key = _key;
    if (key == null || _busy) return;
    final seq = ++_quoteSeq;
    setState(() {
      _size = size;
      _quote = null;
      _quoting = true;
      _done = null;
      _err = null;
    });
    final r = await ref.read(gearAddApiProvider).add(_id, key, size, dryRun: true);
    if (!mounted || seq != _quoteSeq) return;
    final q = r.ok ? GearAddQuote.parse(r.data!) : null;
    setState(() {
      _quoting = false;
      _quote = q;
      if (q == null) {
        _size = null;
        _err = gearAddErrorText(t(context), r.ok ? 'failed' : r.error, reason: r.reason);
      }
    });
    if (!r.ok && gearAddNeedsReload(r.error)) _load();
  }

  Future<void> _confirm() async {
    final q = _quote;
    if (q == null || _busy || _quoting) return;
    final tr = t(context);
    final label = _label(tr, q.key, _opts?.item(q.key)?.label);
    setState(() {
      _busy = true;
      _err = null;
    });
    if (q.paymentRequired) {
      // Zaplacená výpůjčka: kus zapíše server až po platbě doplatku.
      await startGearAddPayment(context, ref, bookingId: _id, quote: q, label: label);
      if (mounted) setState(() => _busy = false);
      return;
    }
    final r = await ref.read(gearAddApiProvider).add(_id, q.key, q.size, dryRun: false);
    if (!mounted) return;
    if (r.ok && r.data!['applied'] != false) {
      final total = (r.data!['new_total'] as num?)?.toDouble() ?? q.newTotal;
      final unpaid = (r.data!['mode'] ?? q.mode) == 'unpaid';
      setState(() {
        _busy = false;
        _key = null;
        _size = null;
        _quote = null;
        _done = '${gearAddDoneText(tr, label, q.size)} '
            '${unpaid ? tr.trArgs('gearAddDoneUnpaid', {'total': Money.czk(total)}) : tr.tr('gearAddDoneMail')}';
      });
      widget.onChanged();
      _load();
      return;
    }
    // Výpůjčka je mezitím zaplacená → ukázat doplatek a nechat potvrdit platbu.
    final again = r.error == 'payment_required' && r.data != null
        ? GearAddQuote.parse({...r.data!, 'key': q.key, 'size': q.size, 'mode': 'paid', 'payment_required': true})
        : null;
    setState(() {
      _busy = false;
      if (again != null) {
        _quote = again;
        _err = tr.tr('gearAddErrAmount');
      } else {
        _quote = null;
        _size = null;
        _err = gearAddErrorText(tr, r.ok ? 'failed' : r.error, reason: r.reason);
      }
    });
    if (again == null && (gearAddNeedsReload(r.error) || r.error == 'payment_required')) _load();
  }

  /// Název druhu / kompletu v jazyce appky (ceník), jinak český ze serveru.
  String _label(AppTranslations tr, String? key, String? fallback) {
    final prices = ref.read(gearPricesProvider).valueOrNull;
    final p = prices?.where((x) => x.key == key).firstOrNull?.label;
    if (p != null && p.trim().isNotEmpty) return p;
    if (kGearTypes.contains(key) && tr.tr(key!) != key) return tr.tr(key);
    final it = _opts?.item(key);
    if (it != null && it.isExtra) {
      final l = gearExtraText({'label': it.label, 'translations': it.translations}, tr.lang, 'label', baseOnlyCs: true);
      return l.isNotEmpty ? l : gearExtraLabel(it.key, tr, null, it.label);
    }
    return fallback ?? key ?? '';
  }

  /// Stupňovaný ceník: cena přidání za celou výpůjčku („+120 Kč“).
  String _extra(AppTranslations tr, double v) => v > 0 ? '+${Money.czk(v)}' : tr.tr('gearAddNoCharge');

  String _perDay(AppTranslations tr, double v) =>
      v > 0 ? tr.trArgs('gearAddPerDay', {'price': Money.czk(v)}) : tr.tr('gearAddNoCharge');

  GearAddData _data(AppTranslations tr) {
    final o = _opts;
    final it = o?.item(_key);
    final q = _quote;
    final sizes = it == null || it.singleSize ? const <GearAddSize>[] : it.sizes;
    final off = <String, List<String>>{};
    for (final s in sizes.where((s) => !s.available)) {
      (off[gearAddWhyKey(s.reason)] ??= []).add(s.size);
    }
    final pay = q != null && q.paymentRequired;
    final tiered = it?.tiered ?? widget.res.gearLines.any((l) => l.tiered);
    final days = q == null ? 0 : (q.chargedDays > 0 ? q.chargedDays : q.days);
    return GearAddData(
      done: _done,
      error: _err,
      kinds: [
        for (final i in o?.items ?? const <GearAddItem>[])
          GearAddKindData(
            key: i.key,
            label: _label(tr, i.key, i.label),
            price: i.tiered ? _extra(tr, i.surcharge) : _perDay(tr, i.addedPerDay),
            selected: i.key == _key,
          ),
      ],
      pickLabel: it == null ? null : _label(tr, it.key, it.label),
      sizes: [
        for (final s in sizes)
          GearAddSizeData(
            size: s.size,
            available: s.available,
            selected: s.size == _size,
            why: s.available ? null : tr.trArgs(gearAddWhyKey(s.reason), {'sizes': s.size}),
          ),
      ],
      why: [for (final e in off.entries) tr.trArgs(e.key, {'sizes': e.value.join(', ')})],
      sizePicked: _size != null,
      noSize: it != null && !it.anyAvailable,
      loading: _quoting,
      rows: q == null
          ? const []
          : [
              (
                [_label(tr, q.key, it?.label), if (it == null || !it.singleSize) q.size].join(' '),
                tiered ? _extra(tr, q.surcharge) : _perDay(tr, q.addedPerDay),
              ),
              if (!tiered) (tr.tr('gearAddRowPerDay'), '${Money.czk(q.oldPerDay)} → ${Money.czk(q.newPerDay)}'),
              (
                '${tr.tr(q.paid ? 'gearAddRowSurcharge' : 'gearAddRowIncrease')} '
                    '($days ${tr.daysWord(days)}${tiered ? '' : ' × ${Money.czk(q.addedPerDay)}'})',
                Money.czk(q.surcharge),
              ),
              (tr.tr('gearAddRowTotal'), Money.czk(q.newTotal)),
            ],
      notes: q == null
          ? const []
          : [
              if (q.formsSet) tr.trArgs('gearAddSetNote', {'set': _label(tr, q.setKey, q.setLabel)}),
              if (q.surcharge <= 0)
                tr.tr('gearAddFreeNote')
              else if (q.chargedDays > 0 && q.chargedDays < q.days)
                tr.tr('gearAddRunningNote'),
              if (!q.paid) tr.tr('gearAddUnpaidNote') else if (pay) tr.tr('gearAddPaidNote'),
            ],
      cta: q == null
          ? null
          : (pay ? tr.trArgs('gearAddCtaPay', {'amount': Money.czk(q.amountDue)}) : tr.tr('gearAddCta')),
      ctaShort: q == null ? null : tr.tr(pay ? 'gearAddCtaPayShort' : 'gearAddCta'),
      ctaPrice: pay ? Money.czk(q.amountDue) : null,
      busy: _busy,
    );
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    if (!_visible) return const SizedBox.shrink();
    ref.watch(gearPricesProvider); // názvy druhů v jazyce appky
    final data = _data(t(context));
    final actions = GearAddActions(onPickKind: _pickKind, onPickSize: _pickSize, onConfirm: _confirm);
    return MgV2.on(context) ? ResGearAddV2(data: data, actions: actions) : GearAddOldView(data: data, actions: actions);
  }
}
