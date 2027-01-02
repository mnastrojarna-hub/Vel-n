part of 'gear_order_controller.dart';

/// Doplňky v objednávce výbavy (web `gear-rental-extras.js`): nabídka pro
/// pobočku a termín, počty kusů; co už volné není, z výběru zmizí.
mixin _GearOrderExtras on StateNotifier<GearOrderState> {
  GearOrderApi get api;
  String Function() get lang;
  void _set(void Function(GearOrderState s) f);
  void _live();

  Future<void> _loadExtras(String key, List<String> parts) async {
    var list = const <GearExtra>[];
    try {
      list = parseGearExtras(await api.extras(parts[0], parts[1], parts[2]), lang());
    } catch (_) {}
    if (!mounted || state.availKey != key) return;
    if (list.isEmpty && state.extras.isEmpty) return;
    _set((s) {
      s.extras = list;
      s.xsel = gearExtraPrune(list, s.xsel);
    });
    _live();
  }

  /// Klepnutí na − / + u doplňku.
  void stepExtra(GearExtra e, GearExtraSlot slot, int by) {
    _set((s) => s.xsel = gearExtraStep(e, slot, s.xsel, by));
    _live();
  }
}
