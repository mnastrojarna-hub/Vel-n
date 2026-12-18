import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/features/payment/bank/bank_qr_share.dart';

void main() {
  testWidgets('QR platby → PNG obrázek', (t) async {
    final png = await t.runAsync(() => bankQrPng(const ['101', '010', '111'], px: 64));
    expect(png, isNotNull);
    // PNG hlavička.
    expect(png!.sublist(0, 4), [0x89, 0x50, 0x4E, 0x47]);
  });
}
