import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../../core/i18n/i18n_provider.dart';
import '../../core/theme.dart';

/// Náhled vyfoceného dokladu před odesláním (2026-12-30): zákazník vidí přesně
/// to, co se uloží, a sám rozhodne „Použít“ / „Vyfotit znovu“. Rozmazanou
/// fotku jen označíme — „Použít“ zůstává vždy (nikdy neblokuje).
class DocPhotoPreview extends StatelessWidget {
  final Uint8List bytes;
  final String title;
  final bool blurry;
  final VoidCallback onUse;
  final VoidCallback onRetake;
  const DocPhotoPreview({
    super.key,
    required this.bytes,
    required this.title,
    required this.blurry,
    required this.onUse,
    required this.onRetake,
  });

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    return Scaffold(
      backgroundColor: Colors.black,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(title,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: Colors.white)),
            const SizedBox(height: 6),
            Text(tr.tr('docPhotoCheck'),
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 13, color: Colors.white.withValues(alpha: 0.75))),
            const SizedBox(height: 12),
            Expanded(
              child: Center(
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(14),
                  child: InteractiveViewer(
                    maxScale: 5,
                    child: Image.memory(bytes, fit: BoxFit.contain, gaplessPlayback: true),
                  ),
                ),
              ),
            ),
            if (blurry) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0x33F59E0B),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFFF59E0B)),
                ),
                child: Text(tr.tr('docPhotoBlurry'),
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 13, height: 1.35, color: Colors.white)),
              ),
            ],
            const SizedBox(height: 14),
            Row(children: [
              Expanded(
                child: OutlinedButton(
                  key: const ValueKey('docPhotoRetake'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: Colors.white,
                    side: const BorderSide(color: Colors.white54),
                    minimumSize: const Size.fromHeight(52),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  ),
                  onPressed: onRetake,
                  child: Text(tr.tr('docPhotoRetake'), textAlign: TextAlign.center),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: ElevatedButton(
                  key: const ValueKey('docPhotoUse'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: MotoGoColors.green,
                    foregroundColor: Colors.black,
                    minimumSize: const Size.fromHeight(52),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  ),
                  onPressed: onUse,
                  child: Text(tr.tr('docPhotoUse'),
                      textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w800)),
                ),
              ),
            ]),
          ]),
        ),
      ),
    );
  }
}
