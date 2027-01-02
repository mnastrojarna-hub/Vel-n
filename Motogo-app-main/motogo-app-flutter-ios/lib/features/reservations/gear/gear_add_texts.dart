import '../../../core/i18n/i18n_provider.dart';
import '../../payment/payment_refusals.dart';
import '../../payment/stripe_service.dart' show PaymentResult;

/// Věty k odmítnutí přidání kusu — zákazník nikdy nevidí holý kód serveru.

/// Kód odmítnutí (`customer_add_gear_item`, náhled i zápis) → věta.
/// [reason] `self_service` u `bad_size` = velikost samoobsluha nevydává.
String gearAddErrorText(AppTranslations tr, String? code, {String? reason}) {
  if (code == 'bad_size' && reason == 'self_service') return tr.tr('gearAddErrSizeSs');
  return tr.tr(switch (code) {
    'unauthenticated' || 'auth_required' => 'gearAddErrAuth',
    'not_found' || 'forbidden' => 'gearAddErrNotFound',
    'not_editable' || 'wrong_status' => 'gearAddErrNotEditable',
    'disabled' => 'gearAddErrDisabled',
    'bad_item' => 'gearAddErrItem',
    'already_has_item' => 'gearAddErrHas',
    'bad_size' => 'gearAddErrSize',
    'out_of_stock' => 'gearAddErrStock',
    _ => 'gearAddErrFailed',
  });
}

/// „Hotovo! Tankvak máš ve výpůjčce.“ — u kusu bez velikosti (UNI) bez závorky.
/// [key] `gearAddPaidDone` = věta po zaplacení doplatku.
String gearAddDoneText(AppTranslations tr, String item, String size, {String key = 'gearAddDone'}) {
  final s = tr.trArgs(key, {'item': item, 'size': size});
  return size == 'UNI' ? s.replaceFirst(RegExp(r'\s*[(（]UNI[)）]'), '') : s;
}

/// Po těchhle odmítnutích nabídka už neplatí → načíst ji znovu.
bool gearAddNeedsReload(String? code) =>
    const {'already_has_item', 'out_of_stock', 'not_editable', 'disabled'}.contains(code);

/// Proč velikost nejde vybrat (`out_of_stock` / `self_service` / jiné).
String gearAddWhyKey(String? reason) => switch (reason) {
      'out_of_stock' => 'gearAddWhyStock',
      'self_service' => 'gearAddWhySs',
      _ => 'gearAddWhyOther',
    };

/// Odmítnutí platby doplatku (`process-payment` 409 `change_not_applicable`
/// + `reason` z náhledu serveru): co se stalo, že se nic nestrhlo, a návrat
/// do úpravy výpůjčky. null = odmítnutí řeší obecná pravidla platby
/// (zastaralý stav, jiná cena, předchozí doplatek, přihlášení…).
PayProblem? gearAddRefusal(AppTranslations tr, PaymentResult r) {
  if (PaymentRefusals.codeOf(r) != 'change_not_applicable') return null;
  final reason = r.detail;
  final body = switch (reason) {
    'gear_add_free' => tr.tr('gearAddErrFree'),
    'gear_app_format' || null || '' => tr.tr('gearAddErrUnavailable'),
    _ => '${gearAddErrorText(tr, reason)} ${tr.tr('gearAddNotCharged')}',
  };
  return PayProblem(tr.tr('pdChangeNaTitle'), body, PayAction.reloadEdit);
}
