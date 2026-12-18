import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/i18n/i18n_provider.dart';
import '../../core/router.dart' show Routes;
import 'sub_ui.dart';

// Smluvní strana při koupi předplatného (zadání majitele 2026-12-17: smlouva
// je vždy na jméno, se všemi osobními údaji jako smlouva o výpůjčce). Údaje
// jsou v profilu — doplňují se STÁVAJÍCÍM formulářem Profilu (stejné uložení
// jako u rezervace), server je propíše do smlouvy. Pravidla jako web
// (`motogo-web-php/js/subscription-identity.js`); datum narození řeší
// objednávka sama (`_needDob`), platnost OP/pasu jen z ověření dokladu.

/// Skupiny ŘP pro motorku (jako rezervace / web).
const kSubLicenceGroups = ['A', 'A2', 'A1', 'AM', 'B'];

String _v(Map<String, dynamic> p, String k) => '${p[k] ?? ''}'.trim();

List<String> _groups(Object? raw) => [
      for (final g in raw is List ? raw : (raw == null ? const [] : '$raw'.split(RegExp(r'[,\s{}"]+'))))
        if ('$g'.trim().isNotEmpty) '$g'.trim().toUpperCase(),
    ];

/// Nejvyšší uložená skupina ŘP pro motorku; '' = žádná.
String subLicenceGroup(Map<String, dynamic> p) {
  final g = _groups(p['license_group']);
  for (final x in kSubLicenceGroups) {
    if (g.contains(x)) return x;
  }
  return '';
}

/// Chybějící / neplatné údaje smluvní strany jako klíče popisků (prázdné =
/// v pořádku). [now] = dnešek (platnost ŘP).
List<String> subIdentityProblems(Map<String, dynamic> p, {DateTime? now}) {
  final n = now ?? DateTime.now();
  final today = DateTime(n.year, n.month, n.day);
  bool doc(String k) => _v(p, k).length >= 4 && !_v(p, k).contains('\u2022');
  final name = _v(p, 'full_name');
  final exp = DateTime.tryParse(_v(p, 'license_expiry'));
  return [
    if (name.length < 3 || !RegExp(r'[^\s\d]').hasMatch(name)) 'fullNameLabel',
    if (RegExp(r'\d').allMatches(_v(p, 'phone')).length < 9) 'phone',
    if (_v(p, 'street').length < 3) 'streetShort',
    if (_v(p, 'city').length < 2) 'city',
    if (_v(p, 'zip').isEmpty) 'zip',
    if (!doc('id_number')) 'idNumberFull',
    if (!doc('license_number')) 'licenseNumberFull',
    if (exp == null || DateTime(exp.year, exp.month, exp.day).isBefore(today)) 'licenseExpiry',
    if (subLicenceGroup(p).isEmpty) 'licenseCategory',
  ];
}

String _date(String iso) {
  final d = DateTime.tryParse(iso);
  return d == null ? '' : '${d.day}. ${d.month}. ${d.year}';
}

/// Karta „Smluvní strana“: údaje z profilu, co chybí, a „Doplnit v Profilu“
/// (stávající formulář Profilu — po uložení se karta obnoví sama).
class SubIdentityCard extends StatelessWidget {
  final Map<String, dynamic> profile;
  const SubIdentityCard({super.key, required this.profile});

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final p = profile;
    final bad = subIdentityProblems(p);
    String show(String v) => v.isEmpty ? '—' : v;
    final addr = [_v(p, 'street'), [_v(p, 'zip'), _v(p, 'city')].where((e) => e.isNotEmpty).join(' ')]
        .where((e) => e.isNotEmpty)
        .join(', ');
    return SubCard(
      key: const ValueKey('sub-identity'),
      warn: bad.isNotEmpty,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        SubText.title(tr.tr('subIdTitle')),
        const SizedBox(height: 4),
        SubText.meta(tr.tr('subIdHelp')),
        const SizedBox(height: 8),
        SubField(tr.tr('fullNameLabel'), show(_v(p, 'full_name'))),
        SubField(tr.tr('dob'), show(_date(_v(p, 'date_of_birth')))),
        SubField(tr.tr('v2PfAddress'), show(addr)),
        SubField(tr.tr('phone'), show(_v(p, 'phone'))),
        SubField(tr.tr('email'), show(_v(p, 'email'))),
        SubField(tr.tr('idNumberFull'), show(_v(p, 'id_number'))),
        SubField(tr.tr('licenseNumberFull'), show(_v(p, 'license_number'))),
        SubField(tr.tr('licenseCategory'), show(subLicenceGroup(p))),
        SubField(tr.tr('licenseExpiry'), show(_date(_v(p, 'license_expiry')))),
        if (bad.isNotEmpty) ...[
          const SizedBox(height: 8),
          SubText(tr.trArgs('subIdMissing', {'fields': bad.map(tr.tr).join(', ')}), key: const ValueKey('sub-identity-missing')),
        ],
        const SizedBox(height: 8),
        SubSecondaryButton(
          key: const ValueKey('sub-identity-edit'),
          label: tr.tr(bad.isEmpty ? 'subIdEdit' : 'subIdFix'),
          onTap: () => context.push(Routes.profile),
        ),
      ]),
    );
  }
}
