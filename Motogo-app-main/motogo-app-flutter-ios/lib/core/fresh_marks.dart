import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../features/documents/document_provider.dart';
import '../features/messages/messages_provider.dart';
import '../features/reservations/reservation_provider.dart';
import 'supabase_client.dart';

/// „Nové od poslední návštěvy“ — červené tečky u Faktur a vyúčtování, u
/// Dokumentů a smluv a na záložce Rezervace (zadání majitele 2026-12-03:
/// appka je hlavní kanál, e-mail jen pojistka). Co zákazník už viděl, drží
/// telefon (seznam id na účet); první spuštění = vše dosavadní je viděné.
enum FreshKind { invoices, contracts, bookings }

@immutable
class FreshCounts {
  final int invoices, contracts, bookings;
  const FreshCounts({this.invoices = 0, this.contracts = 0, this.bookings = 0});

  int of(FreshKind k) => switch (k) {
        FreshKind.invoices => invoices,
        FreshKind.contracts => contracts,
        FreshKind.bookings => bookings,
      };

  @override
  bool operator ==(Object other) =>
      other is FreshCounts && other.invoices == invoices && other.contracts == contracts && other.bookings == bookings;

  @override
  int get hashCode => Object.hash(invoices, contracts, bookings);
}

/// Aktuální id položek daného druhu; `null` = zatím neznámé (nenačteno).
typedef FreshIds = Future<List<String>?> Function(FreshKind kind);

/// Úložiště viděných id (v appce SharedPreferences).
abstract class FreshStore {
  Future<List<String>?> read(String key);
  Future<void> write(String key, List<String> ids);
}

class _PrefsStore implements FreshStore {
  const _PrefsStore();
  @override
  Future<List<String>?> read(String key) async => (await SharedPreferences.getInstance()).getStringList(key);
  @override
  Future<void> write(String key, List<String> ids) async =>
      (await SharedPreferences.getInstance()).setStringList(key, ids);
}

/// Kolik id z [current] zákazník ještě neviděl.
int freshCount(List<String> current, Set<String> seen) => current.where((id) => !seen.contains(id)).length;

class FreshMarks extends StateNotifier<FreshCounts> {
  FreshMarks({required FreshIds ids, required String? Function() userId, FreshStore store = const _PrefsStore()})
      : _ids = ids,
        _userId = userId,
        _store = store,
        super(const FreshCounts());

  /// Nejkratší rozestup dotazů při [poke] (navigace v appce).
  static const minGap = Duration(seconds: 20);
  static const _cap = 300;

  final FreshIds _ids;
  final String? Function() _userId;
  final FreshStore _store;

  final _current = <FreshKind, List<String>>{};
  final _seen = <FreshKind, Set<String>>{};
  String? _uid;
  DateTime? _last;
  Future<void>? _busy;
  bool _again = false;

  static String _key(FreshKind k, String uid) => 'fresh_seen_${k.name}_$uid';

  /// Levné „podívej se, jestli není něco nového“ — nejvýš jednou za [minGap].
  void poke() {
    final uid = _userId();
    if (uid == _uid) {
      final l = _last;
      if (uid == null || (l != null && DateTime.now().difference(l) < minGap)) return;
    }
    refresh();
  }

  /// Načte aktuální id a přepočítá tečky. Souběžná volání se slijí do jednoho
  /// doběhu (poslední stav vždy vyhraje).
  Future<void> refresh() {
    final b = _busy;
    if (b != null) {
      _again = true;
      return b;
    }
    return _busy = _run();
  }

  Future<void> _run() async {
    try {
      do {
        _again = false;
        await _load();
      } while (_again && mounted);
    } finally {
      _busy = null;
    }
  }

  Future<void> _load() async {
    _last = DateTime.now();
    final uid = _userId();
    if (uid != _uid) {
      _uid = uid;
      _current.clear();
      _seen.clear();
    }
    if (uid == null) {
      _publish();
      return;
    }
    for (final k in FreshKind.values) {
      try {
        final ids = await _ids(k);
        if (ids == null || _userId() != uid) continue;
        var seen = _seen[k];
        if (seen == null) {
          final stored = await _store.read(_key(k, uid));
          seen = (stored ?? ids).toSet();
          if (stored == null) await _store.write(_key(k, uid), ids.take(_cap).toList());
          _seen[k] = seen;
        }
        _current[k] = ids;
      } catch (_) {/* tečky jsou jen upozornění — chyba sítě je nezmění */}
    }
    _publish();
  }

  /// Zákazník seznam otevřel → vše, co v něm teď je, platí za viděné.
  Future<void> markSeen(FreshKind k) async {
    await refresh();
    final uid = _uid;
    final ids = _current[k];
    if (uid == null || ids == null || uid != _userId()) return;
    final seen = _seen[k] ??= <String>{};
    if (ids.every(seen.contains)) return;
    seen.addAll(ids);
    _publish();
    try {
      // Aktuální položky první, starší viděné za nimi (strop proti růstu).
      await _store.write(_key(k, uid), [...ids, ...seen.where((s) => !ids.contains(s))].take(_cap).toList());
    } catch (_) {/* příště se označí znovu */}
  }

  void _publish() {
    if (!mounted) return;
    int n(FreshKind k) => freshCount(_current[k] ?? const [], _seen[k] ?? const {});
    state = FreshCounts(
      invoices: n(FreshKind.invoices),
      contracts: n(FreshKind.contracts),
      bookings: n(FreshKind.bookings),
    );
  }
}

String? _currentUserId() {
  try {
    return MotoGoSupabase.currentUser?.id;
  } catch (_) {
    return null; // bez Supabase (testy)
  }
}

Future<List<String>?> _freshIds(Ref ref, FreshKind kind) async {
  switch (kind) {
    case FreshKind.bookings:
      // Přesně to, co ukazuje záložka Rezervace (vč. výpůjček jen výbavy).
      return ref.read(reservationsProvider).valueOrNull?.where((r) => r.status != 'cancelled').map((r) => r.id).toList();
    case FreshKind.contracts:
      // Přesně seznam obrazovky „Dokumenty a smlouvy“.
      return (await ref.read(contractsProvider.future)).map((d) => d.generatedDocId ?? d.id).toList();
    case FreshKind.invoices:
      final uid = _currentUserId();
      if (uid == null) return null;
      final res = await MotoGoSupabase.client
          .from('invoices')
          .select()
          .eq('customer_id', uid)
          .order('created_at', ascending: false)
          .limit(100);
      return [for (final e in res as List) '${e['id']}'];
  }
}

final freshMarksProvider = StateNotifierProvider<FreshMarks, FreshCounts>((ref) {
  final n = FreshMarks(ids: (k) => _freshIds(ref, k), userId: _currentUserId);
  // Nová / změněná rezervace (realtime) → nové doklady bývají vzápětí.
  ref.listen(reservationsProvider, (_, next) {
    if (next.hasValue) n.refresh();
  });
  try {
    final life = AppLifecycleListener(onResume: n.refresh);
    ref.onDispose(life.dispose);
  } catch (_) {/* bez WidgetsBinding (unit test) */}
  n.poke();
  return n;
});

/// Odznak Profilu (v2 záložka Profil, starý vzhled Domů + tlačítko menu):
/// nepřečtené zprávy + nové faktury + nové dokumenty.
final profileBadgeProvider = Provider<int>((ref) {
  final f = ref.watch(freshMarksProvider);
  return ref.watch(adminUnreadCountProvider) + f.invoices + f.contracts;
});

/// Obalí obrazovku se seznamem: dokud je nahoře, její položky platí za viděné.
class FreshSeen extends ConsumerStatefulWidget {
  final FreshKind kind;
  final Widget child;
  const FreshSeen({super.key, required this.kind, required this.child});

  @override
  ConsumerState<FreshSeen> createState() => _FreshSeenState();
}

class _FreshSeenState extends ConsumerState<FreshSeen> {
  bool _opened = false;

  @override
  Widget build(BuildContext context) {
    final n = ref.watch(freshMarksProvider.select((c) => c.of(widget.kind)));
    final current = ModalRoute.of(context)?.isCurrent ?? true;
    if (current && (n > 0 || !_opened)) {
      _opened = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) ref.read(freshMarksProvider.notifier).markSeen(widget.kind);
      });
    }
    return widget.child;
  }
}
