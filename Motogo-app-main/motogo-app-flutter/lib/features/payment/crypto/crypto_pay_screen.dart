import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/i18n/i18n_provider.dart';
import '../../../core/v2/flag/v2_scope.dart';
import '../../auth/widgets/toast_helper.dart';
import '../payment_ui_helpers.dart' show isTopmostRoute;
import 'crypto_api.dart';
import 'crypto_models.dart';
import 'crypto_pay_view_old.dart';
import 'crypto_pay_vm.dart';
import 'v2/crypto_pay_view_v2.dart';

/// Obrazovka platby kryptoměnou (trasa `Routes.cryptoPay`, data v `extra`).
///
/// Logika je jedna pro oba vzhledy: sledování stavu každých 10 s a při
/// návratu do appky, odpočet platnosti kurzu, kopírování, otevření
/// peněženky, „Zaplatit kartou“ (zruší požadavek) a „Zaplatím později“.
/// Návratová hodnota = [CryptoPayResult]; `paid` vrací sama, jakmile síť
/// platbu potvrdí. Appka nic neposílá — jen ukazuje údaje ze serveru.
class CryptoPayScreen extends StatefulWidget {
  final CryptoPayArgs? args;
  const CryptoPayScreen({super.key, required this.args});

  @override
  State<CryptoPayScreen> createState() => _CryptoPayScreenState();
}

class _CryptoPayScreenState extends State<CryptoPayScreen> with WidgetsBindingObserver {
  static const pollEvery = Duration(seconds: 10);

  late CryptoRequest _req;
  Timer? _poll;
  Timer? _tick;
  bool _busy = false;
  bool _done = false;
  bool _polling = false;

  @override
  void initState() {
    super.initState();
    final a = widget.args;
    if (a == null) return;
    _req = a.request;
    WidgetsBinding.instance.addObserver(this);
    _poll = Timer.periodic(pollEvery, (_) => _refresh());
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
    // Požadavek bez QR / odkazu (otevřený ze seznamu přes RPC) → údaje i s QR.
    if (_req.qr.isEmpty || _req.payUri == null) unawaited(_loadFull());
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

  Future<void> _loadFull() async {
    final full = await CryptoApi.read(requestId: _req.id);
    if (!mounted || full == null || full.id != _req.id) return;
    setState(() => _req = _req.withPayData(full));
  }

  Future<void> _refresh() async {
    if (_polling || _done || !mounted) return;
    _polling = true;
    try {
      final s = await CryptoApi.status(requestId: _req.id);
      if (!mounted || s == null) return;
      final next = _req.merge(s);
      setState(() => _req = next);
      if (next.state == CryptoState.paid) _finish(CryptoPayExit.paid);
    } finally {
      _polling = false;
    }
  }

  void _finish(CryptoPayExit exit) {
    if (_done || !mounted) return;
    _done = true;
    _poll?.cancel();
    Navigator.of(context).pop(CryptoPayResult(exit, _req));
  }

  Future<void> _copy(String text) async {
    await Clipboard.setData(ClipboardData(text: text));
    if (!mounted) return;
    showMotoGoToast(context, icon: '✓', title: t(context).tr('cryptoCopied'), message: text);
  }

  /// `bitcoin:` / `litecoin:`… bez `canLaunchUrl` (iOS by chtěl schémata
  /// v Info.plist); neúspěch = výzva ke kopírování.
  Future<void> _openWallet() async {
    final uri = Uri.tryParse(_req.payUri ?? '');
    var ok = false;
    if (uri != null && uri.scheme.isNotEmpty) {
      try {
        ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
      } catch (_) {
        ok = false;
      }
    }
    if (!ok && mounted) {
      final tr = t(context);
      showMotoGoToast(context, icon: 'ℹ️', title: tr.tr('cryptoOpenWallet'), message: tr.tr('cryptoWalletFail'));
    }
  }

  Future<void> _card() async {
    if (_busy) return;
    setState(() => _busy = true);
    // Čekající požadavek zrušit (adresa se dál sleduje — pozdní platba se
    // najde a vrátí). Rozjetý (peníze už dorazily) zrušit nejde → zůstat.
    var cancelled = true;
    if (_req.state == CryptoState.pending) {
      cancelled = await CryptoApi.cancel(_req.id) || await CryptoApi.cancel(_req.id);
    }
    if (!mounted) return;
    setState(() => _busy = false);
    await _refresh();
    if (!mounted || _done) return;
    if (_req.state == CryptoState.detected) return;
    // Požadavek se nepodařilo zrušit a dál čeká → kartou až po zrušení
    // (jinak hrozí dvojí platba, R2 8b). Zákazník to zkusí znovu, zaplatí
    // kryptoměnou, nebo obrazovku zavře — nic neuvízne.
    if (!cancelled && _req.state == CryptoState.pending) {
      final tr = t(context);
      showMotoGoToast(context, icon: '⚠️', title: tr.tr('cryptoCancelFailTitle'), message: tr.tr('cryptoCancelFail'));
      return;
    }
    _finish(CryptoPayExit.card);
  }

  void _close() => _finish(_req.state == CryptoState.failed ? CryptoPayExit.failed : CryptoPayExit.later);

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
    final cardOk = a.allowCard &&
        (s == CryptoState.pending || s == CryptoState.expired || s == CryptoState.cancelled);
    final vm = CryptoPayVm(
      req: _req,
      title: a.title,
      timeLeft: cryptoTimeLeft(_req.expiresAt),
      holdsBooking: a.holdsBooking,
      showCard: cardOk,
      busy: _busy,
      onCopyAmount: () => _copy(_req.amountText),
      onCopyAddress: () => _copy(_req.address),
      onOpenWallet: _openWallet,
      onCard: _card,
      onLater: _close,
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
        child: MgV2.on(context) ? CryptoPayViewV2(vm: vm) : CryptoPayViewOld(vm: vm),
      ),
    );
  }
}
