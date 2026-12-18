import 'dart:convert';

import 'package:flutter/material.dart';

import '../../core/i18n/i18n_provider.dart';
import 'doc_webview_screen.dart';
import 'legal_doc_loader.dart';

/// Nevyplněné `{{značky}}` vzoru (bez dat rezervace / objednávky) nahradí
/// pomlčkou — ať se neukazují syrové „{{customer_name}}“. Jen dvojité
/// složené závorky, takže se nedotkne CSS ve `<style>` šablony.
String stripDocPlaceholders(String html) => html.replaceAll(
      RegExp(r'\{\{\s*[\w.]+\s*\}\}'),
      '<span style="color:#9aa6a0">—</span>',
    );

/// Plné znění vzoru smluvního dokumentu PŘÍMO v appce (zadání majitele
/// 2026-12-18: smlouvy se čtou v aplikaci, ne na webu). [slug] =
/// `document_templates.type` (`subscription_contract`, `gear_rental_contract`,
/// `damage_protocol`…). Text přes [loadLegalDoc]: čerstvý překlad, jinak
/// závazná čeština s poznámkou; nenačteno = hláška ve stejném prohlížeči.
Future<void> showLegalSample(BuildContext ctx, String slug, String title) async {
  final lang = Localizations.localeOf(ctx).languageCode;
  final tr = t(ctx);
  final doc = await loadLegalDoc(slug, lang);
  final bodyHtml = doc == null
      ? legalMessageHtml(tr.tr('legalLoadFailed'))
      : legalNoticeHtml(tr, doc.kind) + stripDocPlaceholders(doc.html);
  if (!ctx.mounted) return;
  final html = wrapDocHtml(title, bodyHtml);
  final dataUri = 'data:text/html;charset=utf-8;base64,${base64Encode(utf8.encode(html))}';
  await Navigator.of(ctx).push(MaterialPageRoute(
    builder: (_) => DocWebViewScreen(url: dataUri, title: title),
  ));
}
