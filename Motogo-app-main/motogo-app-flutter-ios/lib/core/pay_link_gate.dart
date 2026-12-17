import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'pending_booking_fab_provider.dart';
import 'shell_actions.dart' show openPendingPayment;

/// Odkaz „Dokončit rezervaci“ z e-mailu (`https://motogo24.cz/app/reservations?pay=<id>`,
/// KONTRAKT §5): je-li rezervace [payId] zákazníka ještě nezaplacená,
/// otevře její platbu stejně jako panel „Dokončit platbu“; jinak zůstanou
/// jen Rezervace. Každý odkaz se vyřídí jednou (návrat na seznam ho znovu
/// nespustí).
class PayLinkGate extends ConsumerStatefulWidget {
  final String? payId;
  final Widget child;
  const PayLinkGate({super.key, required this.payId, required this.child});

  /// Testy: náhrada načtení rezervace a otevření platby.
  @visibleForTesting
  static Future<PendingBooking?> Function(String id)? fetchHook;

  static final Set<String> _handled = {};

  @visibleForTesting
  static void resetHandled() => _handled.clear();

  @override
  ConsumerState<PayLinkGate> createState() => _PayLinkGateState();
}

class _PayLinkGateState extends ConsumerState<PayLinkGate> {
  @override
  void initState() {
    super.initState();
    _schedule();
  }

  @override
  void didUpdateWidget(PayLinkGate old) {
    super.didUpdateWidget(old);
    if (old.payId != widget.payId) _schedule();
  }

  void _schedule() {
    final id = widget.payId?.trim() ?? '';
    if (id.isEmpty || !RegExp(r'^[0-9a-fA-F-]{36}$').hasMatch(id) || PayLinkGate._handled.contains(id)) return;
    PayLinkGate._handled.add(id);
    WidgetsBinding.instance.addPostFrameCallback((_) => _open(id));
  }

  Future<void> _open(String id) async {
    final fetch = PayLinkGate.fetchHook ?? fetchPendingBookingById;
    final booking = await fetch(id);
    if (!mounted || booking == null || booking.verifying || booking.isExpired) return;
    await openPendingPayment(context, ref, booking);
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
