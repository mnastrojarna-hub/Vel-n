import 'package:flutter/material.dart';

import '../../core/v2/flag/v2_scope.dart';
import '../payment/bank/billing_company.dart';
import '../payment/bank/billing_company_section.dart';

/// Profil → Můj účet: „Fakturovat na firmu“ (zadání majitele 2026-12-18).
/// Stejná pole i uložení jako u platby (`get_my_billing_company` /
/// `set_my_billing_company`) — co se uloží tady, je předvyplněné při
/// platbě a naopak. Smlouvy zůstávají na jméno.
class ProfileCompanyCard extends StatefulWidget {
  const ProfileCompanyCard({super.key});

  @override
  State<ProfileCompanyCard> createState() => _ProfileCompanyCardState();
}

class _ProfileCompanyCardState extends State<ProfileCompanyCard> {
  final _ctrl = BillingCompanyCtrl();

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Padding(
        key: const ValueKey('profile-company'),
        padding: EdgeInsets.symmetric(horizontal: MgV2.on(context) ? 16 : 0),
        child: BillingCompanySection(ctrl: _ctrl, onSave: () => saveBillingCompany(context, _ctrl)),
      );
}
