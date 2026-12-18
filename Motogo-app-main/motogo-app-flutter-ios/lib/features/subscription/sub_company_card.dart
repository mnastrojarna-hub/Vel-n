import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/i18n/i18n_provider.dart';
import '../payment/bank/billing_company.dart';
import '../payment/bank/billing_company_section.dart';
import '../payment/bank/pay_caps.dart';
import 'subscription_models.dart';

/// Server nabízí „Fakturovat na firmu“ u předplatného: nabídka
/// (`company_invoice`), jinak schopnosti plateb; nic = dnešní stav.
bool subCompanyOffered(WidgetRef ref, SubOffer offer) =>
    offer.companyInvoice ?? watchPayCaps(ref).companyFor('subscription');

/// Moje předplatné: firemní údaje na dalších dokladech (KONTRAKT_2 §7) —
/// samostatně uložit / smazat. Smlouva zůstává na jméno.
class SubCompanyCard extends ConsumerStatefulWidget {
  final SubOffer offer;
  const SubCompanyCard({super.key, required this.offer});

  @override
  ConsumerState<SubCompanyCard> createState() => _SubCompanyCardState();
}

class _SubCompanyCardState extends ConsumerState<SubCompanyCard> {
  final _ctrl = BillingCompanyCtrl();

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!subCompanyOffered(ref, widget.offer)) return const SizedBox.shrink();
    return Padding(
      key: const ValueKey('sub-company'),
      padding: const EdgeInsets.only(bottom: 12),
      child: BillingCompanySection(
        ctrl: _ctrl,
        note: t(context).tr('subCompanyNote'),
        onSave: () => saveBillingCompany(context, _ctrl),
      ),
    );
  }
}
