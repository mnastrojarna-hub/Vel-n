import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../subscription/subscription_provider.dart' show subBookingPlanProvider;
import 'package:go_router/go_router.dart';

import '../../../core/theme.dart';
import '../../../core/widgets/moto_fx.dart';
import '../../../core/widgets/net_image.dart';
import '../../../core/router.dart';
import '../../../core/i18n/i18n_provider.dart';
import '../reservation_models.dart';
import '../gear/gear_models.dart';
import '../../../core/currency.dart';

/// Reservation card — mirrors _renderResCard() from reservations-ui.js.
class ReservationCard extends StatelessWidget {
  final Reservation reservation;
  final VoidCallback onTap;
  final VoidCallback? onEdit;
  final VoidCallback? onCancel;
  /// „Obnovit" u zrušené rezervace = obnovit a zaplatit (D3); bez něj detail,
  /// kde je stejné tlačítko.
  final VoidCallback? onRestore;

  const ReservationCard({
    super.key,
    required this.reservation,
    required this.onTap,
    this.onEdit,
    this.onCancel,
    this.onRestore,
  });

  @override
  Widget build(BuildContext context) {
    final st = reservation.displayStatus;
    final grayscale = st == ResStatus.dokoncene || st == ResStatus.cancelled;

    return GestureDetector(
      onTap: onTap,
      child: Container(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(MotoGoTheme.radiusLg),
          boxShadow: [BoxShadow(color: MotoGoColors.black.withValues(alpha: 0.08), blurRadius: 16)],
        ),
        child: Column(
          children: [
            // Image header
            ClipRRect(
              borderRadius: const BorderRadius.vertical(top: Radius.circular(MotoGoTheme.radiusLg)),
              child: Stack(
                children: [
                  SizedBox(
                    height: 120,
                    width: double.infinity,
                    child: ColorFiltered(
                      colorFilter: grayscale
                          ? const ColorFilter.mode(Colors.grey, BlendMode.saturation)
                          : const ColorFilter.mode(Colors.transparent, BlendMode.dst),
                      // Prázdná URL by spadla už v buildu („No host specified
                      // in URI") → globální ErrorWidget „Restartujte aplikaci".
                      // Guard: bez URL rovnou placeholder.
                      // Výpůjčka jen výbavy: ikona výbavy místo fotky motorky.
                      child: reservation.isGearOnly
                          ? Container(
                              color: MotoGoColors.g200,
                              child: const Center(child: Icon(Icons.checkroom, size: 40, color: MotoGoColors.g500)),
                            )
                          : (reservation.motoImage == null ||
                              reservation.motoImage!.isEmpty)
                          ? Container(
                              color: MotoGoColors.g200,
                              child: const Center(child: Text('🏍️', style: TextStyle(fontSize: 32))),
                            )
                          : ColoredBox(
                              color: MotoGoColors.g100,
                              child: MgImage(
                                reservation.motoImage!,
                                thumbWidth: 800,
                                // contain = celá fotka viditelná (jako ve velíně)
                                fit: BoxFit.contain,
                                error: Container(
                                  color: MotoGoColors.g200,
                                  child: const Center(child: Text('🏍️', style: TextStyle(fontSize: 32))),
                                ),
                              ),
                            ),
                    ),
                  ),
                  // Gradient
                  Positioned(
                    bottom: 0, left: 0, right: 0, height: 50,
                    child: Container(
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          begin: Alignment.topCenter, end: Alignment.bottomCenter,
                          colors: [Colors.transparent, MotoGoColors.black.withValues(alpha: 0.8)],
                        ),
                      ),
                    ),
                  ),
                  // Name + ID
                  Positioned(
                    bottom: 8, left: 12,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(reservation.motoName, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: Colors.white)),
                        Text(reservation.shortId, style: TextStyle(fontSize: 10, color: Colors.white.withValues(alpha: 0.6))),
                      ],
                    ),
                  ),
                  // Status badge
                  Positioned(
                    top: 8, right: 8,
                    child: _StatusBadge(status: st),
                  ),
                  // SOS badge
                  if (reservation.sosReplacement)
                    Positioned(
                      bottom: 8, right: 8,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(color: const Color(0xFFDCFCE7), borderRadius: BorderRadius.circular(50)),
                        child: const Text('🏍️ SOS', style: TextStyle(fontSize: 9, fontWeight: FontWeight.w800, color: Color(0xFF1A8A18))),
                      ),
                    ),
                  if (reservation.endedBySos)
                    Positioned(
                      bottom: 8, right: 8,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(color: MotoGoColors.redBg, borderRadius: BorderRadius.circular(50)),
                        child: const Text('🆘 SOS', style: TextStyle(fontSize: 9, fontWeight: FontWeight.w800, color: Color(0xFFB91C1C))),
                      ),
                    ),
                ],
              ),
            ),

            // Výpůjčka výbavy: kusy s velikostmi + pobočka.
            if (reservation.isGearOnly)
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 10, 12, 0),
                child: Text(
                  [
                    gearSummary(reservation, t(context)),
                    if (gearBranchName(reservation.branchName).isNotEmpty) gearBranchName(reservation.branchName),
                  ].where((s) => s.isNotEmpty).join(' · '),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: MotoGoColors.g600, height: 1.35),
                ),
              ),

            // Info row
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
              child: Row(
                children: [
                  _InfoCol(label: t(context).date, value: reservation.dateRange),
                  _InfoCol(label: t(context).tr('resDuration'), value: '${reservation.dayCount} ${_dayWord(context, reservation.dayCount)}'),
                  if (reservation.isSubscription)
                    // Tarif z přehledu předplatného (b7); bez něj „předplatné“.
                    Consumer(
                        builder: (context, ref, _) => _InfoCol(
                            label: t(context).tr('total'),
                            value: '${Money.czk(reservation.totalPrice)} · '
                                '${ref.watch(subBookingPlanProvider(reservation.id)) ?? t(context).tr('subResTag')}'))
                  else
                    _InfoCol(label: t(context).tr('total'), value: '${Money.czk(reservation.totalPrice)}'),
                ],
              ),
            ),

            // Action buttons
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 0, 12, 10),
              child: Row(
                children: _buildActions(context, st),
              ),
            ),
          ],
        ),
      ),
    );
  }

  List<Widget> _buildActions(BuildContext context, ResStatus st) {
    switch (st) {
      case ResStatus.aktivni:
        return [
          _ActionBtn(label: '📋 ${t(context).detail}', onTap: onTap, primary: true),
          if (onEdit != null) _ActionBtn(label: '✏️ ${t(context).edit}', onTap: onEdit!, primary: true),
          if (reservation.sosAllowed)
            _ActionBtn(label: '🆘 ${t(context).tr('breakdownBtn')}', onTap: () => context.push(Routes.sos), danger: true),
        ];
      case ResStatus.nadchazejici:
        return [
          _ActionBtn(label: '📋 ${t(context).detail}', onTap: onTap, primary: true),
          if (onEdit != null) _ActionBtn(label: '✏️ ${t(context).edit}', onTap: onEdit!, primary: true),
        ];
      // Výpůjčka výbavy: bez hodnocení jízdy a bez obnovy (GEAR_RENTAL_APP.md §5).
      case ResStatus.dokoncene when reservation.isGearOnly:
      case ResStatus.cancelled when reservation.isGearOnly:
        return [_ActionBtn(label: '📋 ${t(context).detail}', onTap: onTap, primary: true)];
      case ResStatus.dokoncene:
        return [
          _ActionBtn(label: '📋 ${t(context).tr('rideDetail')}', onTap: onTap, primary: true),
          _ActionBtn(label: '⭐ ${t(context).tr('rateBtn')}', onTap: onTap),
        ];
      case ResStatus.cancelled:
        return [
          _ActionBtn(label: '📋 ${t(context).detail}', onTap: onTap, primary: true),
          _ActionBtn(label: '🔄 ${t(context).tr('restoreBtn')}', onTap: onRestore ?? onTap, primary: true),
        ];
    }
  }

  String _dayWord(BuildContext context, int n) {
    if (n == 1) return t(context).tr('day1');
    if (n < 5) return t(context).tr('days24');
    return t(context).tr('days5');
  }
}

class _StatusBadge extends StatelessWidget {
  final ResStatus status;
  const _StatusBadge({required this.status});

  @override
  Widget build(BuildContext context) {
    final (label, bg, fg) = switch (status) {
      ResStatus.aktivni => (t(context).active, MotoGoColors.greenPale, MotoGoColors.greenDark),
      ResStatus.nadchazejici => (t(context).upcoming, MotoGoColors.amberBg, MotoGoColors.amber),
      ResStatus.dokoncene => (t(context).completed, MotoGoColors.g100, MotoGoColors.g400),
      ResStatus.cancelled => (t(context).cancelled, MotoGoColors.g100, MotoGoColors.g400),
    };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(50)),
      child: Text(label, style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: fg)),
    );
  }
}

class _InfoCol extends StatelessWidget {
  final String label;
  final String value;
  const _InfoCol({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 9, fontWeight: FontWeight.w700, color: MotoGoColors.g400, letterSpacing: 0.3)),
          Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: MotoGoColors.black)),
        ],
      ),
    );
  }
}

class _ActionBtn extends StatelessWidget {
  final String label;
  final VoidCallback onTap;
  final bool primary;
  final bool danger;
  const _ActionBtn({required this.label, required this.onTap, this.primary = false, this.danger = false});

  @override
  Widget build(BuildContext context) {
    final bg = danger ? MotoGoColors.redBg : (primary ? MotoGoColors.green : Colors.transparent);
    final borderColor = danger ? const Color(0xFFFCA5A5) : (primary ? MotoGoColors.green : MotoGoColors.g200);
    final textColor = danger ? MotoGoColors.red : (primary ? Colors.black : MotoGoColors.black);
    return Expanded(
      child: Padding(
        padding: const EdgeInsets.only(right: 6),
        child: PressableScale(
          onTap: onTap,
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 8),
            decoration: BoxDecoration(
              color: bg,
              borderRadius: BorderRadius.circular(50),
              border: Border.all(color: borderColor),
            ),
            child: Center(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                softWrap: false,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 10, fontWeight: FontWeight.w700,
                  color: textColor,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
