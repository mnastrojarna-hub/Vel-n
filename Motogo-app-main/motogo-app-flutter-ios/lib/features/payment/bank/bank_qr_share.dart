import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/i18n/i18n_provider.dart';
import '../../auth/widgets/toast_helper.dart';
import '../crypto/crypto_qr.dart';
import 'bank_pay_vm.dart';

// Sdílení QR platby do aplikace banky (zadání majitele 2026-12-18: zákazník
// zůstává v appce, QR i údaje pošle systémovým „Sdílet“). Obrázek se kreslí
// lokálně ze stejné matice jako QR na obrazovce — žádná cizí služba.

/// PNG s QR kódem (černá na bílé, okraj 4 moduly) o hraně [px] bodů.
Future<List<int>> bankQrPng(List<String> matrix, {int px = 1024}) async {
  final rec = ui.PictureRecorder();
  final size = Size(px.toDouble(), px.toDouble());
  CryptoQrPainter(matrix).paint(Canvas(rec, Offset.zero & size), size);
  final img = await rec.endRecording().toImage(px, px);
  final data = await img.toByteData(format: ui.ImageByteFormat.png);
  img.dispose();
  if (data == null) throw StateError('qr png');
  return data.buffer.asUint8List();
}

/// Platební údaje jako text k obrázku (popisek: hodnota po řádcích).
String bankShareText(AppTranslations tr, BankPayVm vm) =>
    [for (final (label, value, _) in vm.rows(tr)) '$label: $value'].join('\n');

/// „Sdílet QR kód“ — obrázek QR + platební údaje textem.
class BankShareQrButton extends StatefulWidget {
  final BankPayVm vm;
  const BankShareQrButton({super.key, required this.vm});

  @override
  State<BankShareQrButton> createState() => _BankShareQrButtonState();
}

class _BankShareQrButtonState extends State<BankShareQrButton> {
  bool _busy = false;

  Future<void> _share() async {
    if (_busy) return;
    setState(() => _busy = true);
    final tr = t(context);
    final vm = widget.vm;
    // iPad: list sdílení se kotví k tlačítku.
    final box = context.findRenderObject() as RenderBox?;
    final origin = box == null || !box.hasSize ? null : box.localToGlobal(Offset.zero) & box.size;
    try {
      final dir = await getTemporaryDirectory();
      final file = File('${dir.path}/motogo24-qr-${vm.req.vs}.png');
      await file.writeAsBytes(await bankQrPng(vm.req.qr), flush: true);
      // ignore: deprecated_member_use
      await Share.shareXFiles([XFile(file.path, mimeType: 'image/png')],
          text: bankShareText(tr, vm), sharePositionOrigin: origin);
    } catch (_) {
      if (mounted) showMotoGoToast(context, icon: '⚠️', title: tr.tr('bankShareFail'));
    }
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) => Center(
        child: TextButton.icon(
          key: const ValueKey('bank-share-qr'),
          onPressed: _busy ? null : _share,
          icon: const Icon(Icons.ios_share, size: 18),
          label: Text(t(context).tr('bankShareQr')),
        ),
      );
}
