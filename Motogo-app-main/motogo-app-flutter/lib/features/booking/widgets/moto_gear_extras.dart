import 'package:flutter/foundation.dart' show mapEquals;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/i18n/i18n_provider.dart';
import '../../../core/v2/flag/v2_scope.dart';
import '../../../core/v2/tokens/mg_colors.dart';
import '../../../core/v2/tokens/mg_type.dart';
import '../../gear_rental/gear_extras.dart';
import '../../gear_rental/gear_quote.dart' show gearIso;
import '../../gear_rental/v2/gear_extras_v2.dart';
import '../../gear_rental/widgets/gear_extras_old.dart';
import '../booking_models.dart';
import '../v2/booking_v2_parts.dart' show BkLabel;

/// „Doplňky zdarma k motorce“ ve formuláři rezervace (oba vzhledy):
/// nepovinné, jen to, co má pobočka motorky v termínu opravdu volné. Bez
/// termínu, s prázdnou nabídkou nebo bez RPC na serveru nezabírá místo.
class MotoGearExtras extends ConsumerStatefulWidget {
  final BookingDraft draft;
  final String motoId;
  final void Function(BookingDraft Function(BookingDraft) fn) onUpd;
  const MotoGearExtras({super.key, required this.draft, required this.motoId, required this.onUpd});

  @override
  ConsumerState<MotoGearExtras> createState() => _MotoGearExtrasState();
}

class _MotoGearExtrasState extends ConsumerState<MotoGearExtras> {
  /// Poslední nabídka — při změně termínu neproblikne prázdno.
  List<GearExtra> _last = const [];

  /// Co už v novém termínu volné není, z výběru zmizí.
  void _prune(List<GearExtra> offer) {
    final sel = widget.draft.gearExtras;
    if (sel.isEmpty || mapEquals(gearExtraPrune(offer, sel), sel)) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) widget.onUpd((d) => d.copyWith(gearExtras: gearExtraPrune(offer, d.gearExtras)));
    });
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.draft.startDate, e = widget.draft.endDate;
    if (s == null || e == null) return const SizedBox.shrink();
    final async = ref.watch(motoGearExtrasProvider((motoId: widget.motoId, start: gearIso(s), end: gearIso(e), exclude: null)));
    final now = async.valueOrNull;
    if (now != null) {
      _last = now;
      _prune(now);
    }
    final offer = _last;
    if (offer.isEmpty) return const SizedBox.shrink();
    final tr = t(context);
    final sel = widget.draft.gearExtras;
    void step(GearExtra x, GearExtraSlot z, int by) =>
        widget.onUpd((d) => d.copyWith(gearExtras: gearExtraStep(x, z, d.gearExtras, by)));
    String free(GearExtra _) => tr.tr('gearFree');
    final v2 = MgV2.on(context);
    return Padding(
      key: const ValueKey('moto-gear-extras'),
      padding: const EdgeInsets.only(top: 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: v2
          ? [
              BkLabel(tr.tr('motoExtrasTitle')),
              Text(tr.tr('motoExtrasHint'), style: MgType.small.copyWith(color: MgColors.lead)),
              const SizedBox(height: 8),
              GearExtrasV2(offer: offer, sel: sel, onStep: step, priceOf: free, moto: true),
            ]
          : [
              Text(tr.tr('motoExtrasTitle'),
                  style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, decoration: TextDecoration.none)),
              const SizedBox(height: 2),
              Text(tr.tr('motoExtrasHint'),
                  style: const TextStyle(fontSize: 11, color: Color(0xFF4A6357), decoration: TextDecoration.none)),
              const SizedBox(height: 8),
              GearExtrasOld(offer: offer, sel: sel, onStep: step, priceOf: free),
            ]),
    );
  }
}
