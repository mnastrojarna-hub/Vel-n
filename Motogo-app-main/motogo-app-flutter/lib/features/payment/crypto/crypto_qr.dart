import 'package:flutter/material.dart';

/// QR kód platby z matice, kterou vrátil server (řádky „0/1“). Kreslí se
/// lokálně — žádná cizí služba, která by mohla adresu zaměnit (K1 §8).
/// Vždy černá na bílé s okrajem 4 moduly (i v tmavém vzhledu — čtečky
/// peněženek inverzní QR často nepřečtou).
class CryptoQr extends StatelessWidget {
  final List<String> matrix;
  final double size;
  final String? semanticLabel;
  const CryptoQr({super.key, required this.matrix, this.size = 220, this.semanticLabel});

  @override
  Widget build(BuildContext context) {
    if (matrix.isEmpty) return const SizedBox.shrink();
    return Semantics(
      image: true,
      label: semanticLabel,
      child: RepaintBoundary(
        child: SizedBox.square(
          dimension: size,
          child: CustomPaint(painter: CryptoQrPainter(matrix)),
        ),
      ),
    );
  }
}

class CryptoQrPainter extends CustomPainter {
  final List<String> matrix;
  CryptoQrPainter(this.matrix);

  static const quiet = 4;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = const Color(0xFFFFFFFF));
    final n = matrix.length;
    if (n == 0) return;
    final cols = matrix.first.length;
    final modules = (n > cols ? n : cols) + quiet * 2;
    final cell = size.shortestSide / modules;
    final ink = Paint()
      ..color = const Color(0xFF000000)
      ..isAntiAlias = false;
    final path = Path();
    for (var y = 0; y < n; y++) {
      final row = matrix[y];
      for (var x = 0; x < row.length; x++) {
        if (row.codeUnitAt(x) != 0x31) continue; // '1'
        // +0.5 px přesah = žádné bílé švy mezi moduly při zlomkové velikosti.
        path.addRect(Rect.fromLTWH((x + quiet) * cell, (y + quiet) * cell, cell + 0.5, cell + 0.5));
      }
    }
    canvas.drawPath(path, ink);
  }

  @override
  bool shouldRepaint(CryptoQrPainter old) => !identical(old.matrix, matrix);
}
