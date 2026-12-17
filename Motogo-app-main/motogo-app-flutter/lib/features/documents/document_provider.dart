import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image/image.dart' as img;
import 'package:image_picker/image_picker.dart';

import '../../core/supabase_client.dart';
import '../../core/i18n/i18n_provider.dart' show AppTranslations, lastKnownAppLang;
import 'document_models.dart';

/// Resize image for OCR — max 1600px, 80% JPEG.
/// Mirrors _resizeForOCR from Capacitor doc-scanner-ocr.js.
/// Top-level so it can run in a background isolate via [compute].
Uint8List _resizeForOcr(Uint8List bytes) {
  final decoded = img.decodeImage(bytes);
  if (decoded == null) return bytes;
  const maxSize = 1600;
  if (decoded.width <= maxSize && decoded.height <= maxSize) return bytes;

  final resized = decoded.width >= decoded.height
      ? img.copyResize(decoded, width: maxSize)
      : img.copyResize(decoded, height: maxSize);
  return Uint8List.fromList(img.encodeJpg(resized, quality: 80));
}

/// User documents from Supabase — ID docs only (for verification screen).
final documentsProvider = FutureProvider<List<UserDocument>>((ref) async {
  final user = MotoGoSupabase.currentUser;
  if (user == null) return [];
  final res = await MotoGoSupabase.client
      .from('documents')
      .select()
      .eq('user_id', user.id)
      .inFilter('type', ['id_card', 'drivers_license', 'passport'])
      .order('created_at', ascending: false);
  return (res as List).map((e) => UserDocument.fromJson(e)).toList();
});

/// Contracts & protocols — sjednocení `documents` (sync řádky) s KOMPLETNÍ
/// historií z `generated_documents` (Velín i edge submit-handover-protocol).
/// Sync trigger zapisuje do `documents` jen PRVNÍ dokument daného typu k
/// rezervaci a dokumenty z doby před triggerem tam chybí úplně — proto se
/// historie (všechny smlouvy a protokoly, i zpětně z Velína) dočítá přímo
/// z `generated_documents` (RLS: customer_id = uid).
/// autoDispose: při každém otevření obrazovky znovu — protokol podepsaný na
/// kiosku / ve Velíně se ukáže bez restartu appky (a po odhlášení nezůstane
/// seznam cizího účtu).
final contractsProvider = FutureProvider.autoDispose<List<UserDocument>>((ref) async {
  final user = MotoGoSupabase.currentUser;
  if (user == null) {
    debugPrint('[CONTRACTS] No user logged in');
    return [];
  }
  debugPrint('[CONTRACTS] Fetching contracts for user ${user.id}');
  final res = await MotoGoSupabase.client
      .from('documents')
      .select()
      .eq('user_id', user.id)
      .inFilter('type', ['contract', 'protocol', 'protocol_damage', 'vop', 'invoice_advance', 'payment_receipt', 'invoice_final', 'invoice_shop'])
      .order('created_at', ascending: false);
  final docs = (res as List).map((e) {
    debugPrint('[CONTRACTS] Doc: type=${e['type']}, file_path=${e['file_path']}, file_name=${e['file_name']}');
    return UserDocument.fromJson(e);
  }).toList();
  debugPrint('[CONTRACTS] Loaded ${docs.length} documents');

  try {
    final merged = await _mergeGeneratedHistory(user.id, docs);
    merged.sort((a, b) => b.createdAt.compareTo(a.createdAt));
    debugPrint('[CONTRACTS] With generated history: ${merged.length} documents');
    return merged;
  } catch (e) {
    // Historie je bonus — když dotaz selže, zobrazí se aspoň sync řádky.
    debugPrint('[CONTRACTS] generated_documents merge failed: $e');
    return docs;
  }
});

/// `filled_data._doc_type` / `document_templates.type` → `documents.type`.
const _generatedTypeMap = {
  'handover_protocol': 'protocol',
  'damage_protocol': 'protocol_damage',
  'rental_contract': 'contract',
  'contract': 'contract',
  'vop': 'vop',
};

/// Typ dokumentu pro sekci smluv — i smlouva o předplatném (`subscription_contract`,
/// `_monthly`/`_annual`), dodatek a smlouva o nájmu výbavy (vše `contract`).
String? _generatedType(String? raw) =>
    _generatedTypeMap[raw] ?? (contractKindKey(raw) != null ? 'contract' : null);

Future<List<UserDocument>> _mergeGeneratedHistory(String userId, List<UserDocument> docs) async {
  final gen = await MotoGoSupabase.client
      .from('generated_documents')
      .select('id, booking_id, template_id, pdf_path, created_at, '
          'doc_type:filled_data->>_doc_type, doc_name:filled_data->>_doc_name')
      .eq('customer_id', userId)
      .order('created_at', ascending: false);
  final rows = (gen as List).cast<Map<String, dynamic>>();

  // Názvy/typy šablonových dokumentů (smlouva/VOP) — stejně jako Velín
  // druhým dotazem dle template_id (bez závislosti na FK embeddingu).
  final templateIds = rows.map((r) => r['template_id']).whereType<String>().toSet().toList();
  final templates = <String, Map<String, dynamic>>{};
  if (templateIds.isNotEmpty) {
    try {
      final tpls = await MotoGoSupabase.client
          .from('document_templates')
          .select('id, name, type')
          .inFilter('id', templateIds);
      for (final t in (tpls as List).cast<Map<String, dynamic>>()) {
        templates[t['id'] as String] = t;
      }
    } catch (e) {
      debugPrint('[CONTRACTS] templates fetch failed: $e');
    }
  }

  // Dedup: sync řádek v `documents` ukazuje na tentýž soubor (file_path ==
  // pdf_path, příp. fallback generated/<id>.html) → generated verzi přeskoč,
  // ale sync řádku přiřaď generatedDocId, ať otevírá PŘESNĚ svůj dokument.
  final byPath = <String, Map<String, dynamic>>{};
  for (final r in rows) {
    final id = r['id'] as String;
    final path = r['pdf_path'] as String?;
    if (path != null) byPath[path] = r;
    byPath['generated/$id.html'] = r;
  }
  // Protokol ze ŠABLONY (template_id, bez `_doc_type`) je jen předvyplněný
  // daty rezervace (Velín ho generuje při ručním přepnutí na „aktivní“) —
  // zákazník vidí jen reálný elektronický / nahraný protokol (zadání majitele
  // 2026-09-29), shodně s detailem rezervace (`resolveBookingDocs`).
  bool templateProtocol(Map<String, dynamic> r) {
    if (r['doc_type'] != null) return false;
    final t = _generatedTypeMap[templates[r['template_id']]?['type']];
    return t == 'protocol' || t == 'protocol_damage';
  }

  final out = <UserDocument>[];
  final consumedIds = <String>{};
  for (final d in docs) {
    final twin = d.filePath != null ? byPath[d.filePath] : null;
    if (twin != null && templateProtocol(twin)) continue;
    if (twin != null) {
      consumedIds.add(twin['id'] as String);
      // Typ/název podle dvojčete: sync trigger zařazuje VOP pod „contract“
      // s názvem „Dokument.pdf“; elektronický protokol má `_doc_name`.
      final tpl = templates[twin['template_id']];
      final twinRaw = (twin['doc_type'] as String?) ?? (tpl?['type'] as String?);
      final twinType = _generatedType(twinRaw);
      out.add(UserDocument(
        id: d.id, type: twinType ?? d.type,
        fileName: (twin['doc_name'] as String?) ?? (tpl?['name'] as String?) ?? d.fileName,
        filePath: d.filePath,
        fileSize: d.fileSize, bookingId: d.bookingId, createdAt: d.createdAt,
        generatedDocId: twin['id'] as String,
        kind: twinRaw,
      ));
    } else {
      out.add(d);
    }
  }
  for (final r in rows) {
    final tpl = templates[r['template_id']];
    final rawType = (r['doc_type'] as String?) ?? (tpl?['type'] as String?);
    final type = _generatedType(rawType);
    if (type == null) continue; // jiné typy (gdpr…) do sekce nepatří
    if (templateProtocol(r)) continue;
    final id = r['id'] as String;
    if (consumedIds.contains(id)) continue;
    out.add(UserDocument(
      id: id,
      type: type,
      fileName: (r['doc_name'] as String?) ?? (tpl?['name'] as String?),
      filePath: r['pdf_path'] as String?,
      bookingId: r['booking_id'] as String?,
      createdAt: DateTime.parse(r['created_at'] as String),
      generatedDocId: id,
      kind: rawType,
    ));
  }
  return out;
}

/// User invoices from Supabase.
final invoicesProvider = FutureProvider<List<UserInvoice>>((ref) async {
  final user = MotoGoSupabase.currentUser;
  if (user == null) {
    debugPrint('[INVOICES] No user logged in');
    return [];
  }
  debugPrint('[INVOICES] Fetching invoices for user ${user.id}');
  final res = await MotoGoSupabase.client
      .from('invoices')
      .select()
      .eq('customer_id', user.id)
      .order('created_at', ascending: false);
  final invoices = (res as List).map((e) {
    debugPrint('[INVOICES] Invoice: id=${e['id']}, type=${e['type']}, number=${e['number']}, pdf_path=${e['pdf_path']}');
    return UserInvoice.fromJson(e);
  }).toList();
  debugPrint('[INVOICES] Loaded ${invoices.length} invoices');
  return invoices;
});

/// Doc verification status from profile.
final docsVerifiedProvider = FutureProvider<DocsVerification>((ref) async {
  final user = MotoGoSupabase.currentUser;
  if (user == null) return const DocsVerification();
  final res = await MotoGoSupabase.client.from('profiles')
      .select('id_verified_at, id_verified_until, license_verified_at, license_verified_until, passport_verified_at, passport_verified_until')
      .eq('id', user.id).maybeSingle();
  if (res == null) return const DocsVerification();
  return DocsVerification.fromJson(res);
});

class DocsVerification {
  final DateTime? idVerifiedAt;
  final DateTime? idVerifiedUntil;
  final DateTime? licenseVerifiedAt;
  final DateTime? licenseVerifiedUntil;
  final DateTime? passportVerifiedAt;
  final DateTime? passportVerifiedUntil;

  const DocsVerification({
    this.idVerifiedAt, this.idVerifiedUntil,
    this.licenseVerifiedAt, this.licenseVerifiedUntil,
    this.passportVerifiedAt, this.passportVerifiedUntil,
  });

  factory DocsVerification.fromJson(Map<String, dynamic> json) => DocsVerification(
    idVerifiedAt: _parseDate(json['id_verified_at']),
    idVerifiedUntil: _parseDate(json['id_verified_until']),
    licenseVerifiedAt: _parseDate(json['license_verified_at']),
    licenseVerifiedUntil: _parseDate(json['license_verified_until']),
    passportVerifiedAt: _parseDate(json['passport_verified_at']),
    passportVerifiedUntil: _parseDate(json['passport_verified_until']),
  );

  static DateTime? _parseDate(dynamic v) => v != null ? DateTime.tryParse(v.toString()) : null;

  bool get hasIdOrPassport => idVerifiedAt != null || passportVerifiedAt != null;
  bool get hasLicense => licenseVerifiedAt != null;
  bool get isComplete => hasIdOrPassport && hasLicense;
}

/// Structured result from scanning — carries either data or a specific error.
class ScanResult {
  final OcrResult? data;
  final String? errorCode;
  final String? errorDetail;
  final int? httpStatus;
  final int attempts;

  const ScanResult({
    this.data, this.errorCode, this.errorDetail,
    this.httpStatus, this.attempts = 1,
  });
  bool get ok => data != null;
}

/// Classify exception into error code + readable detail.
ScanResult _classifyException(Object e, int attempt) {
  final s = e.toString();
  final lo = s.toLowerCase();
  debugPrint('[DocScan] Exception attempt $attempt: $s');

  // Supabase FunctionException — contains server response body
  // Format: "FunctionsException(status: 502, details: {...})"
  int? httpStatus;
  String? serverMsg;
  final statusMatch = RegExp(r'status:\s*(\d+)').firstMatch(s);
  if (statusMatch != null) httpStatus = int.tryParse(statusMatch.group(1)!);
  final detailsMatch = RegExp(r'"error"\s*:\s*"([^"]+)"').firstMatch(s);
  if (detailsMatch != null) serverMsg = detailsMatch.group(1);

  if (httpStatus != null && httpStatus >= 400) {
    final detail = serverMsg ?? s;
    if (httpStatus == 502) {
      return ScanResult(errorCode: 'server_upstream', httpStatus: httpStatus,
          errorDetail: detail, attempts: attempt);
    }
    if (httpStatus == 500) {
      return ScanResult(errorCode: 'server_config', httpStatus: httpStatus,
          errorDetail: detail, attempts: attempt);
    }
    if (httpStatus == 400) {
      return ScanResult(errorCode: 'bad_request', httpStatus: httpStatus,
          errorDetail: detail, attempts: attempt);
    }
    return ScanResult(errorCode: 'server_error', httpStatus: httpStatus,
        errorDetail: detail, attempts: attempt);
  }

  if (lo.contains('timeout') || lo.contains('timed out') ||
      lo.contains('deadline')) {
    return ScanResult(errorCode: 'timeout', errorDetail: s, attempts: attempt);
  }
  if (lo.contains('socket') || lo.contains('network') ||
      lo.contains('connection') || lo.contains('handshake') ||
      lo.contains('dns') || lo.contains('unreachable') ||
      lo.contains('no address') || lo.contains('failed host')) {
    return ScanResult(errorCode: 'network', errorDetail: s, attempts: attempt);
  }
  return ScanResult(errorCode: 'unknown', errorDetail: s, attempts: attempt);
}

/// OCR scan via scan-document edge function.
/// Mirrors scanOCR from doc-scanner-ocr.js (Mindee v2 enqueue+poll).
/// Retries up to 3 times with exponential backoff (matching Capacitor).
/// Image is resized to max 1600px / 80% JPEG before sending.
/// [retryOnNetwork] = false → výpadek spojení / časový limit se neopakuje
/// (další pokus by na slabém signálu jen prodloužil čekání o minutu).
Future<ScanResult> scanDocumentWithRetry(XFile photo, ScanDocType docType,
    {void Function(int attempt, int max)? onAttempt, bool retryOnNetwork = true}) async {
  const maxAttempts = 3;
  Uint8List? resizedBytes;

  try {
    final rawBytes = await photo.readAsBytes();
    debugPrint('[DocScan] Raw photo: ${rawBytes.length} bytes');
    resizedBytes = await compute(_resizeForOcr, rawBytes);
    debugPrint('[DocScan] Resized: ${resizedBytes?.length} bytes');
  } catch (e) {
    debugPrint('[DocScan] Image prep error: $e');
    return ScanResult(errorCode: 'image_error', errorDetail: '$e');
  }

  final base64Image = base64Encode(resizedBytes!);
  final user = MotoGoSupabase.currentUser;
  ScanResult? lastFailure;

  for (int attempt = 1; attempt <= maxAttempts; attempt++) {
    onAttempt?.call(attempt, maxAttempts);
    try {
      debugPrint('[DocScan] ── Attempt $attempt/$maxAttempts ──'
          ' type=${docType.apiType}, user=${user?.id ?? "anon"},'
          ' b64len=${base64Image.length}');

      final res = await MotoGoSupabase.client.functions.invoke(
        'scan-document',
        body: {
          'image_base64': base64Image,
          'document_type': docType.apiType,
          'user_id': user?.id,
        },
      );

      // Edge function returned HTTP 200 — parse JSON body
      final data = res.data;
      debugPrint('[DocScan] HTTP 200, data type=${data.runtimeType}');

      if (data == null) {
        debugPrint('[DocScan] ✗ Null body (attempt $attempt)');
        lastFailure = ScanResult(errorCode: 'ocr_empty', attempts: attempt,
            errorDetail: 'HTTP 200 ale prázdné tělo odpovědi');
        if (attempt < maxAttempts) {
          await Future.delayed(Duration(seconds: attempt));
          continue;
        }
        return lastFailure;
      }

      if (data is! Map<String, dynamic>) {
        debugPrint('[DocScan] ✗ Unexpected type: ${data.runtimeType} = $data');
        lastFailure = ScanResult(errorCode: 'ocr_empty', attempts: attempt,
            errorDetail: 'Server vrátil neočekávaný typ: ${data.runtimeType}');
        if (attempt < maxAttempts) {
          await Future.delayed(Duration(seconds: attempt));
          continue;
        }
        return lastFailure;
      }

      final success = data['success'];
      final error = data['error']?.toString();
      final fieldsCount = data['fields_count'];
      debugPrint('[DocScan] success=$success, fields_count=$fieldsCount,'
          ' error=$error, keys=${data.keys.toList()}');

      if (success != true) {
        debugPrint('[DocScan] ✗ success!=true: $error');
        lastFailure = ScanResult(
          errorCode: 'ocr_failed',
          errorDetail: error ?? 'Neznámá chyba OCR',
          httpStatus: 200,
          attempts: attempt,
        );
        if (attempt < maxAttempts) {
          await Future.delayed(Duration(seconds: attempt));
          continue;
        }
        return lastFailure;
      }

      final rawFields = data['data'];
      if (rawFields == null || rawFields is! Map<String, dynamic>) {
        debugPrint('[DocScan] ✗ success=true ale žádná data: '
            'rawFields type=${rawFields.runtimeType}');
        lastFailure = ScanResult(
          errorCode: 'no_fields',
          errorDetail: 'Server potvrdil úspěch ale nevrátil žádná pole',
          httpStatus: 200,
          attempts: attempt,
        );
        if (attempt < maxAttempts) {
          await Future.delayed(Duration(seconds: attempt));
          continue;
        }
        return lastFailure;
      }

      // Parse OCR result and log only WHICH fields were extracted (no PII values).
      // Bezpečnostní fix 2026-06-10: debugPrint není v release buildu stripnutý a
      // posílá do logcat/os_log — nikdy do něj nesmí jít čísla OP/ŘP, jméno, DOB.
      final result = OcrResult.fromJson(rawFields);
      final extracted = <String>[];
      if (result.firstName != null && result.firstName!.isNotEmpty) extracted.add('firstName');
      if (result.lastName != null && result.lastName!.isNotEmpty) extracted.add('lastName');
      if (result.idNumber != null && result.idNumber!.isNotEmpty) extracted.add('idNumber');
      if (result.licenseNumber != null && result.licenseNumber!.isNotEmpty) extracted.add('licenseNumber');
      if (result.licenseCategory != null && result.licenseCategory!.isNotEmpty) extracted.add('licenseCategory');
      if (result.expiryDate != null && result.expiryDate!.isNotEmpty) extracted.add('expiryDate');
      if (result.dob != null && result.dob!.isNotEmpty) extracted.add('dob');
      if (result.address != null && result.address!.isNotEmpty) extracted.add('address');
      debugPrint('[DocScan] ✓ Parsed ${extracted.length} fields: ${extracted.join(", ")}');
      debugPrint('[DocScan] ✓ Raw field count: ${rawFields.keys.length}');

      return ScanResult(data: result, httpStatus: 200, attempts: attempt);

    } catch (e) {
      final classified = _classifyException(e, attempt);
      debugPrint('[DocScan] ✗ ${classified.errorCode}: ${classified.errorDetail}');
      lastFailure = classified;

      // Don't retry config/auth errors — they won't fix themselves
      if (classified.errorCode == 'server_config' ||
          classified.errorCode == 'bad_request') {
        return classified;
      }
      if (!retryOnNetwork &&
          (classified.errorCode == 'network' || classified.errorCode == 'timeout')) {
        return classified;
      }

      if (attempt < maxAttempts) {
        debugPrint('[DocScan] Retrying in ${attempt}s...');
        await Future.delayed(Duration(seconds: attempt));
        continue;
      }
      return classified;
    }
  }

  return lastFailure ?? const ScanResult(
      errorCode: 'unknown', errorDetail: 'Neočekávaný stav');
}

/// Legacy wrapper — returns OcrResult? for backward compat.
Future<OcrResult?> scanDocument(XFile photo, ScanDocType docType) async {
  final r = await scanDocumentWithRetry(photo, docType);
  return r.data;
}

/// Result of a verification record insert — carries success/failure info
/// so the UI can react to DB failures instead of swallowing them.
class DocUploadResult {
  final String? markerPath;
  final String? errorDetail;

  /// Původní výjimka (síť / limit / server) — UI z ní řekne důvod.
  final Object? cause;
  const DocUploadResult({this.markerPath, this.errorDetail, this.cause});
  bool get ok => markerPath != null && errorDetail == null;
}

/// Uloží fotku dokladu přes edge fn `save-verification-document` (běží pod
/// service_role → obejde RLS, fotka se uloží do bucketu `documents` + záznam
/// do `public.documents`). Fotka se ukládá VŽDY (i když OCR selhalo —
/// `mindee_status`), aby zákazník o nahranou fotku nikdy nepřišel. Přístupové
/// kódy server vydá až s fotkami líce i rubu OP (nebo pasu) a ŘP + platnými
/// údaji (brána `get_docs_gate_checklist`, 2026-10-10).
///
/// [mindeeOk] = OCR vrátilo data (ok) vs. selhalo (failed).
/// [docSide] = 'front' | 'back' | null — strana dokladu (líc/rub). Ukládá se do
/// `documents.metadata.side`; Velín podle ní řadí fotky do slotů Líc/Rub.
/// Selhání edge fn (nebo chybějící řádek dokladu) = chyba → skener nabídne
/// opakování / kontakt. Dřívější záložní „marker“ řádek bez fotky
/// (`mindee_verified/…`) zrušen 2026-10-10 — nebyl to doklad a uvolňoval kódy.
Future<DocUploadResult> uploadDocPhoto(
  XFile photo,
  ScanDocType docType, {
  bool mindeeOk = false,
  String? docSide,
}) async {
  final user = MotoGoSupabase.currentUser;
  if (user == null) {
    debugPrint('[DocUpload] ✗ No authenticated user');
    return const DocUploadResult(errorDetail: 'not_authenticated');
  }

  // Edge fn: skutečné nahrání fotky.
  try {
    final rawBytes = await photo.readAsBytes();
    final resized = await compute(_resizeForOcr, rawBytes);
    final res = await MotoGoSupabase.client.functions.invoke(
      'save-verification-document',
      body: {
        'user_id': user.id,
        'doc_type': docType.apiType, // 'id' | 'dl' | 'passport'
        'image_base64': base64Encode(resized),
        'mindee_status': mindeeOk ? 'ok' : 'failed',
        'mime': 'image/jpeg',
        if (docSide != null) 'doc_side': docSide,
      },
    );
    final data = res.data;
    // `document_id` null = fotka v úložišti, ale řádek dokladu nevznikl →
    // doklad se nepočítá, ať to zákazník zkusí znovu.
    if (data is Map && data['success'] == true && data['document_id'] != null) {
      final path = data['file_path']?.toString() ?? data['path']?.toString() ?? 'saved';
      debugPrint('[DocUpload] ✓ Photo saved via edge fn: ${docType.storageType}');
      return DocUploadResult(markerPath: path);
    }
    debugPrint('[DocUpload] ✗ edge fn nevrátila success: $data');
    final err = data is Map ? (data['warn'] ?? data['error'])?.toString() : null;
    return DocUploadResult(errorDetail: err ?? 'upload_failed');
  } catch (e) {
    debugPrint('[DocUpload] ✗ edge fn selhala: $e');
    return DocUploadResult(errorDetail: '$e', cause: e);
  }
}

/// Convert Czech date "d. m. yyyy" to ISO "yyyy-mm-dd".
/// Mirrors czToIso from api-enrichment-2.js.
String? _czDateToIso(String? v) {
  if (v == null || v.isEmpty) return null;
  final trimmed = v.trim();
  // Already ISO
  if (RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(trimmed)) return trimmed;
  final m = RegExp(r'^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$').firstMatch(trimmed);
  if (m == null) return null;
  final day = m.group(1)!.padLeft(2, '0');
  final month = m.group(2)!.padLeft(2, '0');
  final year = m.group(3)!;
  return '$year-$month-$day';
}

/// Valid license_group enum values in the profiles table.
/// Matches schema.sql: CREATE TYPE license_group AS ENUM ('A','A1','A2','AM','B').
const _validLicenseGroups = {'A', 'A1', 'A2', 'AM', 'B'};

/// Save OCR data to profile — per-side logic tak, aby se data z jedné
/// strany dokladu NEPŘEPISOVALA z druhé strany.
///
/// Mapování polí podle [stepKey]:
/// - `id_front`       → id_number, id_verified_until (platnost OP), jméno, DOB
/// - `id_back`        → pouze street/city/zip (adresa)
/// - `passport_front` → id_number (pas), passport_verified_until, jméno, DOB
/// - `passport_back`  → pouze adresa (pokud je)
/// - `dl_front`       → license_number, license_expiry, license_verified_until,
///                       license_group, license_verified_at
/// - `dl_back`        → pouze license_group (průnik se stávajícími skupinami),
///                       porovná license_number s předem uloženým — vrátí
///                       varování pokud se liší. NEPŘEPISUJE platnost ani číslo.
///
/// Returns null on success, nebo textovou hlášku pokud je třeba uživatele
/// upozornit (např. neshoda čísla ŘP, chyba uložení).
Future<String?> saveOcrToProfile(
  OcrResult result, {
  ScanDocType? docType,
  String? stepKey,
}) async {
  final user = MotoGoSupabase.currentUser;
  if (user == null) return null;

  final isDl = docType == ScanDocType.driversLicense;
  final isPassport = docType == ScanDocType.passport;
  final isBack = stepKey != null && stepKey.endsWith('_back');

  final updates = <String, dynamic>{};
  String? warning;

  // Jméno a DOB ukládáme kdykoli (když jsou vyplněné) — pomáhá s matchingem
  // a nepřepisuje, pokud OCR nic nevrátí.
  if (result.fullName.isNotEmpty) updates['full_name'] = result.fullName;
  if (result.dob != null) {
    final isoDob = _czDateToIso(result.dob);
    if (isoDob != null) updates['date_of_birth'] = isoDob;
  }

  if (isDl) {
    // ─── ŘIDIČSKÝ PRŮKAZ ─────────────────────────────────────────
    // Skupinu ŘP pro verifikaci bereme z PROFILU (ručně zvolená / vyplněná
    // při onboardingu) — sken ji NEPŘEPISUJE, pokud už profil skupinu má.
    // Shodně s webem (fix 2026-05-26). Sken skupinu doplní jen tehdy, když
    // profil žádnou nemá (úplně nový profil).
    Map<String, dynamic>? current;
    try {
      current = await MotoGoSupabase.client
          .from('profiles')
          .select('license_number, license_group, license_expiry')
          .eq('id', user.id)
          .maybeSingle();
    } catch (e) {
      debugPrint('[DocScan] ⚠ failed to fetch current license data: $e');
    }
    final profileGroups = ((current?['license_group'] as List?) ?? [])
        .map((e) => e.toString().toUpperCase())
        .toList();
    final hasProfileGroup = profileGroups.isNotEmpty;

    if (isBack) {
      // ZADNÍ STRANA ŘP: jen kontrola čísla + (případně) doplnění skupin.
      // NEPŘEPISUJE license_expiry ani license_number — ta jsou na přední
      // straně a přední strana už je uložila.
      // Porovnání čísla ŘP zadní vs. přední strana
      final backNum = result.licenseNumber ?? result.idNumber;
      final frontNum = current?['license_number'] as String?;
      if (backNum != null && backNum.isNotEmpty &&
          frontNum != null && frontNum.isNotEmpty) {
        if (_normalizeDocNum(backNum) != _normalizeDocNum(frontNum)) {
          warning = AppTranslations.of(lastKnownAppLang).trArgs(
              'scanDlNumberMismatch', {'back': backNum, 'front': frontNum});
          debugPrint('[DocScan] DL number mismatch: front=$frontNum back=$backNum');
        }
      }

      // Skupiny: sken NEPŘEPISUJE profilovou skupinu. Doplní jen když profil
      // žádnou nemá.
      if (!hasProfileGroup && result.licenseCategory != null) {
        final backGroups = _parseLicenseGroups(result.licenseCategory!);
        if (backGroups.isNotEmpty) updates['license_group'] = backGroups;
      }

      // verified_at posuneme, protože zadní strana potvrdila ŘP
      if (updates.isNotEmpty || warning != null ||
          result.licenseCategory != null) {
        updates['license_verified_at'] = DateTime.now().toIso8601String();
      }
    } else {
      // PŘEDNÍ STRANA ŘP: číslo, platnost (skupina jen pro prázdný profil)
      if (result.licenseNumber != null) {
        updates['license_number'] = result.licenseNumber;
      } else if (result.idNumber != null) {
        updates['license_number'] = result.idNumber;
      }
      if (!hasProfileGroup && result.licenseCategory != null) {
        final valid = _parseLicenseGroups(result.licenseCategory!);
        if (valid.isNotEmpty) updates['license_group'] = valid;
      }
      if (result.expiryDate != null) {
        final isoExp = _czDateToIso(result.expiryDate);
        if (isoExp != null) {
          // PLATNOST ŘP ROZHODUJE ZÁKAZNÍK: `license_expiry` je jeho údaj
          // z registrace / profilu a sken ho NEPŘEPISUJE — OCR se plete
          // (špatně přečtený rok pak držel přístupové kódy s hláškou
          // „ŘP propadlý"). Doplní se jen do prázdného pole.
          // `license_verified_until` = co přečetlo OCR (záznam pro úřady,
          // tiskne se do smlouvy) — to se ukládá vždy.
          final curExp = (current?['license_expiry'] as String?)?.trim();
          if (curExp == null || curExp.isEmpty) {
            updates['license_expiry'] = isoExp;
          }
          updates['license_verified_until'] = isoExp;
        }
      }
      final hasLicenseData = _notEmpty(result.licenseNumber) ||
          _notEmpty(result.expiryDate) ||
          _notEmpty(result.licenseCategory);
      if (hasLicenseData) {
        updates['license_verified_at'] = DateTime.now().toIso8601String();
      }
    }
  } else {
    // ─── OBČANKA / PAS ───────────────────────────────────────────
    if (isBack) {
      // ZADNÍ STRANA OP/PAS: jen adresa (trvalé bydliště je na zadní
      // straně českého OP). NEPŘEPISUJEME číslo dokladu ani platnost.
      if (result.street != null) updates['street'] = result.street;
      if (result.city != null) updates['city'] = result.city;
      if (result.zip != null) updates['zip'] = result.zip;
      // Fallback: pokud parser nevrátil rozložené komponenty,
      // ale celý address string, rozparsujeme ho lokálně.
      if ((result.street == null || result.city == null || result.zip == null) &&
          _notEmpty(result.address)) {
        final parsed = _parseCzechAddress(result.address!);
        if (parsed['street'] != null && result.street == null) {
          updates['street'] = parsed['street'];
        }
        if (parsed['city'] != null && result.city == null) {
          updates['city'] = parsed['city'];
        }
        if (parsed['zip'] != null && result.zip == null) {
          updates['zip'] = parsed['zip'];
        }
      }
    } else {
      // PŘEDNÍ STRANA OP/PAS: číslo dokladu + platnost
      // (U českého OP je číslo dokladu vytištěno i na přední straně,
      // platnost je v horní části dokladu.)
      if (result.idNumber != null) {
        updates['id_number'] = result.idNumber;
        updates['id_verified_at'] = DateTime.now().toIso8601String();
      }
      if (result.expiryDate != null) {
        final isoExp = _czDateToIso(result.expiryDate);
        if (isoExp != null) {
          if (isPassport) {
            updates['passport_verified_until'] = isoExp;
            updates['passport_verified_at'] =
                DateTime.now().toIso8601String();
          } else {
            updates['id_verified_until'] = isoExp;
          }
        }
      }
      // Ujistíme se, že verified_at se nastaví i když chybí platnost
      if (isPassport && _notEmpty(result.idNumber)) {
        updates['passport_verified_at'] ??=
            DateTime.now().toIso8601String();
      }
    }
  }

  if (updates.isEmpty) return warning;

  try {
    await MotoGoSupabase.client.from('profiles').update(updates).eq('id', user.id);
    debugPrint('[DocScan] Profile updated ($stepKey): ${updates.keys.toList()}');
    return warning;
  } catch (e) {
    debugPrint('[DocScan] ⚠ Profile update failed: $e');
    // Return warning message but don't crash — photo is already saved.
    // Syrovou výjimku zákazník nevidí — lokalizovaná hláška.
    return AppTranslations.of(lastKnownAppLang).tr('saveWarning');
  }
}

/// Normalizace čísla dokladu pro porovnání (velká písmena, bez mezer).
String _normalizeDocNum(String s) =>
    s.toUpperCase().replaceAll(RegExp(r'\s+'), '');

/// Helper — parse license category string ("A, B, A1") do validních skupin.
List<String> _parseLicenseGroups(String raw) {
  final list = raw
      .split(RegExp(r'[,\s]+'))
      .map((s) => s.trim().toUpperCase())
      .where((s) => s.isNotEmpty)
      .toList();
  return list.where((c) => _validLicenseGroups.contains(c)).toList();
}

bool _notEmpty(String? s) => s != null && s.isNotEmpty;

/// Parse česká adresa "Ulice 123/45, 130 00 Praha 3" → {street, zip, city}.
/// Funguje i pro jednořádkové adresy bez čárky.
Map<String, String?> _parseCzechAddress(String raw) {
  final result = <String, String?>{'street': null, 'city': null, 'zip': null};
  final trimmed = raw.trim();
  if (trimmed.isEmpty) return result;

  // Nejdřív najdeme PSČ (3 čísla + mezera + 2 čísla, nebo 5 číslic)
  final zipMatch = RegExp(r'(\d{3})\s?(\d{2})').firstMatch(trimmed);
  String? zip;
  String withoutZip = trimmed;
  if (zipMatch != null) {
    zip = '${zipMatch.group(1)} ${zipMatch.group(2)}';
    withoutZip = trimmed.replaceRange(zipMatch.start, zipMatch.end, '|');
  }

  // Pokud adresa obsahuje čárku, rozdělíme podle ní
  if (withoutZip.contains(',')) {
    final parts = withoutZip.split(',').map((p) => p.trim()).toList();
    if (parts.length >= 2) {
      result['street'] = parts[0].replaceAll('|', '').trim();
      // Zbytek je město — odstraníme placeholder pro PSČ
      final cityRaw = parts.sublist(1).join(' ').replaceAll('|', '').trim();
      result['city'] = cityRaw.isEmpty ? null : cityRaw;
    } else {
      result['street'] = withoutZip.replaceAll('|', '').trim();
    }
  } else if (zip != null) {
    // Bez čárky: před PSČ = ulice, za PSČ = město
    final parts = withoutZip.split('|').map((p) => p.trim()).toList();
    if (parts.length == 2) {
      if (parts[0].isNotEmpty) result['street'] = parts[0];
      if (parts[1].isNotEmpty) result['city'] = parts[1];
    } else if (parts.length == 1 && parts[0].isNotEmpty) {
      result['street'] = parts[0];
    }
  } else {
    // Žádné PSČ ani čárka — bereme vše jako ulici
    result['street'] = trimmed;
  }

  if (zip != null) result['zip'] = zip;
  return result;
}

/// Reset verification and delete documents for a given doc type.
/// Clears verified_at in profile and removes document records from DB.
Future<bool> resetDocVerification(String docType) async {
  try {
    final user = MotoGoSupabase.currentUser;
    if (user == null) return false;

    // Clear verification timestamps in profile
    final updates = <String, dynamic>{};
    if (docType == 'id_card' || docType == 'passport') {
      updates['id_verified_at'] = null;
      updates['id_verified_until'] = null;
      updates['id_number'] = null;
      updates['passport_verified_at'] = null;
      updates['passport_verified_until'] = null;
    } else if (docType == 'drivers_license') {
      updates['license_verified_at'] = null;
      updates['license_verified_until'] = null;
      updates['license_number'] = null;
    }
    if (updates.isNotEmpty) {
      await MotoGoSupabase.client.from('profiles').update(updates).eq('id', user.id);
    }

    // Delete document records
    final types = (docType == 'id_card' || docType == 'passport')
        ? ['id_card', 'passport']
        : [docType];
    await MotoGoSupabase.client
        .from('documents')
        .delete()
        .eq('user_id', user.id)
        .inFilter('type', types);

    return true;
  } catch (_) {
    return false;
  }
}

/// Verify customer docs via RPC — mirrors verify_customer_docs.
Future<Map<String, dynamic>?> verifyCustomerDocs(OcrResult result, {DateTime? rentalEnd}) async {
  try {
    return await MotoGoSupabase.client.rpc('verify_customer_docs', params: {
      'p_ocr_name': result.fullName,
      'p_ocr_dob': result.dob,
      'p_ocr_id_number': result.idNumber,
      'p_ocr_license_number': result.licenseNumber,
      'p_ocr_license_category': result.licenseCategory,
      'p_ocr_license_expiry': result.expiryDate,
      'p_rental_end': rentalEnd?.toIso8601String(),
    }).timeout(const Duration(seconds: 20)) as Map<String, dynamic>?;
  } catch (_) {
    return null;
  }
}
