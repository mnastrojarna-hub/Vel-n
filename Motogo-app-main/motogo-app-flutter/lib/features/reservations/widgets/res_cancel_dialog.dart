import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme.dart';
import '../../../core/currency.dart';
import '../../../core/i18n/i18n_provider.dart';
import '../../../core/pending_booking_fab_provider.dart';
import '../reservation_models.dart';
import '../reservation_provider.dart';
import 'cancel_result_dialog.dart';
import '../../subscription/subscription_provider.dart' show watchCancelTerms;
import '../../subscription/subscription_terms.dart';
import '../../../core/v2/flag/v2_scope.dart';
import '../v2/res_cancel_v2.dart';
import '../v2/res_status_v2.dart' show resPayTarget, resRangeShort;

/// Cancel reservation confirmation dialog with storno policy info.
class ResCancelDialog extends ConsumerStatefulWidget {
  final Reservation reservation;
  const ResCancelDialog({super.key, required this.reservation});

  @override
  ConsumerState<ResCancelDialog> createState() => _ResCancelDialogState();
}

class _ResCancelDialogState extends ConsumerState<ResCancelDialog> {
  bool _loading = false;
  String _reason = '';
  CancelResult? _result;

  @override
  Widget build(BuildContext context) {
    // Procento storna ze serveru (P13 B2 — předplatitel ruší neaktivní
    // rezervaci se 100% vratkou); bez RPC dnešní výpočet.
    final terms = watchCancelTerms(ref, widget.reservation.id, gearOnly: widget.reservation.isGearOnly);
    final pct = CancelTerms.cancelPct(
        terms, StornoCalc.effectiveRefundPercent(widget.reservation.startDate, widget.reservation));
    final refund = CancelTerms.cancelAmount(
        terms,
        StornoCalc.effectiveRefundAmount(widget.reservation.totalPrice, widget.reservation.startDate, widget.reservation),
        widget.reservation.totalPrice);
    final freeCancel = terms?.freeCancel ?? false;

    // Po odeslání: výsledek (vratka) nebo chyba s nápravou — ve stejném dialogu.
    if (_result != null) {
      return cancelResultDialog(context, _result!,
          wasPaid: widget.reservation.paymentStatus == 'paid',
          onClose: () => Navigator.pop(context),
          onRetry: _doCancel);
    }

    // v2 vzhled (kill-switch app_v2_ui): stejné podmínky, důvod i storno.
    if (MgV2.on(context)) {
      return PopScope(
        canPop: !_loading,
        child: Consumer(builder: (context, ref, _) {
          // Nikdy nezaplacená (totéž pravidlo jako tlačítko Zaplatit,
          // resPayTarget) → žádný slib vratky, jen „nic se nezaplatí".
          final unpaid = resPayTarget(widget.reservation, ref.watch(pendingBookingFabProvider).valueOrNull) != null;
          return ResCancelConfirmV2(
            motoName: widget.reservation.motoName,
            dateRange: resRangeShort(t(context), widget.reservation),
            // Jen barva rámečku: nezaplacená = klidná (nic se nezaplatí).
            pct: unpaid ? 100 : pct,
            // Táž vratka, čitelně („6 014 Kč", NBSP) — RP-21.
            refundLine: unpaid
                ? t(context).tr('coCancelPendingBody')
                : [
                    t(context).trArgs('v2UxRpRefundNow', {'amount': Money.czk(refund), 'pct': pct}),
                    if (freeCancel) t(context).tr('subCancelFreeNote'),
                  ].join('\n'),
            loading: _loading,
            onReason: (v) => _reason = v,
            onKeep: () => Navigator.pop(context),
            onCancel: _doCancel,
          );
        }),
      );
    }

    // Během storna dialog nejde zavřít (výsledek by se ztratil).
    return PopScope(
      canPop: !_loading,
      child: AlertDialog(
      title: Text(t(context).tr('cancelReservationQ'), style: const TextStyle(fontWeight: FontWeight.w800)),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(widget.reservation.motoName, style: const TextStyle(fontWeight: FontWeight.w700)),
          Text(widget.reservation.dateRange, style: const TextStyle(fontSize: 12, color: MotoGoColors.g400)),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: pct == 100 ? MotoGoColors.greenPale : (pct == 50 ? MotoGoColors.amberBg : MotoGoColors.redBg),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('${t(context).tr('stornoConditions')}:', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800)),
                Text(t(context).tr(freeCancel ? 'subCancelFreeNote' : 'stornoRules'),
                    style: const TextStyle(fontSize: 10, color: MotoGoColors.g600)),
                const SizedBox(height: 4),
                Text(
                  t(context).tr('currentlyRefund').replaceAll('{pct}', '$pct').replaceAll('{amount}', refund.toStringAsFixed(0)),
                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            decoration: InputDecoration(
              hintText: t(context).tr('cancelReasonHint'),
              hintStyle: const TextStyle(fontSize: 12),
            ),
            onChanged: (v) => _reason = v,
            maxLines: 2,
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: _loading ? null : () => Navigator.pop(context),
          child: Text(t(context).back),
        ),
        TextButton(
          onPressed: _loading ? null : _doCancel,
          child: _loading
              ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
              : Text(t(context).tr('cancelReservationBtn'), style: const TextStyle(color: MotoGoColors.red)),
        ),
      ],
    ),
    );
  }

  Future<void> _doCancel() async {
    setState(() {
      _loading = true;
      _result = null;
    });
    final defaultReason = t(context).tr('customerCancelled');
    final r = await cancelBooking(widget.reservation.id, _reason.isNotEmpty ? _reason : defaultReason);
    if (!mounted) return;
    setState(() {
      _loading = false;
      _result = r;
    });
  }
}
