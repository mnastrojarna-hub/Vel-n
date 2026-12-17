import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../core/i18n/i18n_provider.dart';
import '../../../core/v2/flag/v2_scope.dart';
import '../../auth/widgets/toast_helper.dart';
import '../payment_ui_helpers.dart' show isTopmostRoute;
import 'bank_api.dart';
import 'bank_models.dart';
import 'bank_pay_view_old.dart';
import 'bank_pay_vm.dart';
import 'v2/bank_pay_view_v2.dart';

/// Obrazovka platby převodem / QR (trasa `Routes.bankPay`, data v `extra`).
///
/// Jedna logika pro oba vzhledy (vzor: obrazovka krypto platby): stav se
/// zjišťuje každých 10 s a při návratu do appky, odpočet do `expires_at`
/// serveru, kopírování údajů, „Zaplatit jinak“, zrušení platby převodem
/// (požadavek) / rezervace, „Vystavit nové platební údaje“. Appka nic
/// nepočítá ani neruší sama — doběhnutý odpočet jen vyvolá dotaz na server.
class BankPayScreen extends StatefulWidget {
  final BankPayArgs? args;
  const BankPayScreen({super.key, required this.args});

  @override
  State<BankPayScreen> createState() => _BankPayScreenState();
}

class _BankPayScreenState extends State<BankPayScreen> with WidgetsBindingObserver {
  static const pollEvery = Duration(seconds: 10);

  late BankRequest _req;
  Timer? _poll;
  Timer? _tick;
  bool _busy = false;
  bool _done = false;
  bool _polling = false;
  bool _expiryAsked = false;

  @override
  void initState() {
    super.initState();
    final a = widget.args;
    if (a == null) return;
    _req = a.request;
    WidgetsBinding.instance.addObserver(this);
    _poll = Timer.periodic(pollEvery, (_) => _refresh());
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      final exp = _req.expiresAt;
      // Odpočet doběhl → zeptat se serveru (platba mohla právě dorazit).
      if (_req.open && exp != null && !exp.isAfter(DateTime.now()) && !_expiryAsked) {
        _expiryAsked = true;
        _refresh();
      }
      setState(() {});
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _poll?.cancel();
    _tick?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _refresh();
  }

  BankPayArgs get _a => widget.args!;

  Future<void> _refresh() async {
    if (_polling || _done || !mounted) return;
    _polling = true;
    try {
      final bid = _req.bookingId;
      if (_a.holdsBooking && bid != null) {
        final w = await BankApi.payWindow(bid);
        if (!mounted || w == null) return;
        setState(() => _req = _req.withStatus(w.bankState == BankState.unknown ? _req.state : w.bankState,
            expiresAt: w.expiresAt));
      } else {
        final id = _req.requestId;
        if (id == null && _req.orderId == null) return;
        final r = await BankApi.request(requestId: id, orderId: id == null ? _req.orderId : null);
        if (!mounted || r == null) return;
        setState(() => _req = r.hasPayData ? (r.qr.isEmpty && _req.qr.isNotEmpty ? _merge(r) : r) : _req.withStatus(r.state, expiresAt: r.expiresAt));
      }
      if (_req.state == BankState.paid) _finish(BankPayExit.paid);
    } finally {
      _polling = false;
    }
  }

  /// Nové údaje bez QR (stavový dotaz) → ponechat dosavadní QR téhož VS.
  BankRequest _merge(BankRequest r) => r.vs == _req.vs
      ? _req.withStatus(r.state, expiresAt: r.expiresAt)
      : r;

  void _finish(BankPayExit exit) {
    if (_done || !mounted) return;
    _done = true;
    _poll?.cancel();
    Navigator.of(context).pop(BankPayResult(exit, _req));
  }

  Future<void> _copy(String text) async {
    await Clipboard.setData(ClipboardData(text: text));
    if (!mounted) return;
    showMotoGoToast(context, icon: '✓', title: t(context).tr('cryptoCopied'), message: text);
  }

  /// Zrušit čekající požadavek (2 pokusy). true = zrušeno / není co rušit.
  Future<bool> _cancelRequest() async {
    final id = _req.requestId;
    if (id == null || !_req.open) return true;
    setState(() => _busy = true);
    final ok = await BankApi.cancelRequest(id) || await BankApi.cancelRequest(id);
    if (!mounted) return ok;
    setState(() => _busy = false);
    if (!ok) {
      final tr = t(context);
      showMotoGoToast(context, icon: '⚠️', title: tr.tr('bankCancelFailTitle'), message: tr.tr('bankCancelFail'));
    }
    return ok;
  }

  Future<void> _other() async {
    if (_busy) return;
    // Rezervaci drží okno serveru, ne požadavek → nic se neruší.
    if (!_a.holdsBooking && !await _cancelRequest()) return;
    if (!mounted) return;
    await _refresh();
    if (!_done) _finish(BankPayExit.other);
  }

  Future<void> _cancel() async {
    if (_busy) return;
    if (_a.holdsBooking) {
      _finish(BankPayExit.cancelBooking);
      return;
    }
    if (!await _cancelRequest()) return;
    if (!mounted) return;
    setState(() => _req = _req.withStatus(BankState.cancelled));
    _finish(BankPayExit.cancelled);
  }

  Future<void> _renew() async {
    if (_busy) return;
    if (_a.holdsBooking) {
      _finish(BankPayExit.expired);
      return;
    }
    final r = _a.renew;
    if (r == null) return;
    setState(() => _busy = true);
    final next = await r();
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (next != null) _req = next;
    });
    if (next == null) {
      final tr = t(context);
      showMotoGoToast(context, icon: '⚠️', title: tr.tr('bankUnavailableTitle'), message: tr.tr('bankUnavailableBody'));
    }
  }

  void _close() => _finish(_req.state == BankState.paid ? BankPayExit.paid : BankPayExit.later);

  @override
  Widget build(BuildContext context) {
    final a = widget.args;
    if (a == null) {
      // Trasa bez dat (obnova procesu, odkaz) — nic k zobrazení, zpět.
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && Navigator.of(context).canPop()) Navigator.of(context).pop();
      });
      return const Scaffold(body: SizedBox.shrink());
    }
    final s = _req.state;
    final closed = s == BankState.expired || s == BankState.cancelled;
    final vm = BankPayVm(
      req: _req,
      title: a.title,
      timeLeft: bankTimeLeft(_req.expiresAt),
      holdsBooking: a.holdsBooking,
      showOther: a.allowOther && (_req.open || (closed && !a.holdsBooking)),
      showRenew: closed && (a.holdsBooking || a.renew != null),
      busy: _busy,
      onCopy: _copy,
      onOther: _other,
      onLater: _close,
      onCancel: _cancel,
      onRenew: _renew,
      onBack: _close,
    );
    return BackButtonListener(
      onBackButtonPressed: () async {
        if (!isTopmostRoute(context)) return false;
        _close();
        return true;
      },
      child: PopScope(
        canPop: false,
        onPopInvokedWithResult: (didPop, _) {
          if (!didPop) _close();
        },
        child: MgV2.on(context) ? BankPayViewV2(vm: vm) : BankPayViewOld(vm: vm),
      ),
    );
  }
}
