import 'package:flutter/material.dart';

import '../../../core/i18n/i18n_provider.dart';
import '../../../core/supabase_client.dart';
import '../../../core/theme.dart';
import '../../../core/v2/flag/v2_scope.dart';
import '../../../core/v2/widgets/mg_dialog.dart';

/// Firemní údaje pro doklady (KONTRAKT_2 §7, 5.0.6): načtení z profilu
/// (`get_my_billing_company`) a uložení před platbou
/// (`set_my_billing_company`). Smlouvy zůstávají na fyzickou osobu.
class BillingCompanyApi {
  BillingCompanyApi._();

  /// Testy: náhrada RPC (`fn`, parametry → odpověď; výjimka = chyba).
  @visibleForTesting
  static Future<Object?> Function(String fn, Map<String, dynamic> params)? hook;

  static Future<Map<String, dynamic>> call(String fn, Map<String, dynamic> params) async {
    final h = hook;
    final r = h != null
        ? await h(fn, params)
        : await MotoGoSupabase.client.rpc(fn, params: params).timeout(const Duration(seconds: 12));
    return r is Map ? Map<String, dynamic>.from(r) : const {'success': false, 'error': 'failed'};
  }
}

/// Stav volby „Fakturovat na firmu“ jedné obrazovky (platba, pokladna,
/// předplatné). Pole jsou stejná jako u objednávky výbavy + adresa firmy.
class BillingCompanyCtrl extends ChangeNotifier {
  final name = TextEditingController();
  final ico = TextEditingController();
  final dic = TextEditingController();
  final address = TextEditingController();
  bool on = false;
  bool loaded = false;
  bool busy = false;
  /// Klíč textu chyby (`bcErrIco`, `bcErrDic`, `bcErrEmpty`, `bcErrSave`).
  String? error;
  /// Profil má firemní údaje uložené (vypnutí = smazat po potvrzení).
  bool savedHas = false;
  String _savedSig = '';
  bool _loading = false;

  String get _sig => [name.text, ico.text, dic.text, address.text].map((e) => e.trim()).join('|');

  void toggle(bool v) {
    on = v;
    error = null;
    notifyListeners();
  }

  void edited() {
    if (error == null) return;
    error = null;
    notifyListeners();
  }

  /// Předvyplnění z profilu (jednou). Chyba / chybí RPC = prázdné, vypnuté.
  Future<void> ensureLoaded() async {
    if (loaded || _loading) return;
    _loading = true;
    try {
      final r = await BillingCompanyApi.call('get_my_billing_company', const {});
      if (r['success'] == true) {
        String s(String k) => '${r[k] ?? ''}'.trim();
        name.text = s('company_name');
        ico.text = s('ico');
        dic.text = s('dic');
        address.text = s('company_address');
        savedHas = r['has_company'] == true;
        on = savedHas;
        _savedSig = _sig;
      }
    } catch (_) {/* bez údajů — doklady na jméno jako dnes */}
    _loading = false;
    loaded = true;
    notifyListeners();
  }

  /// Před platbou: uložit údaje (zapnuto), nebo je po potvrzení smazat
  /// (vypnuto při uložených údajích). false = platbu nespouštět.
  Future<bool> commit(BuildContext context) async {
    if (on) {
      if (name.text.trim().isEmpty || ico.text.trim().isEmpty) {
        _fail('bcErrEmpty');
        return false;
      }
      if (savedHas && _sig == _savedSig) return true;
      return _save({
        'p_company_name': name.text.trim(),
        'p_ico': ico.text.trim(),
        'p_dic': dic.text.trim().isEmpty ? null : dic.text.trim(),
        'p_company_address': address.text.trim().isEmpty ? null : address.text.trim(),
        'p_clear': false,
      });
    }
    if (!savedHas) return true;
    final tr = t(context);
    final ok = await (MgV2.peek(context)
            ? showMgConfirm(context,
                title: tr.tr('bcClearQ'), body: tr.tr('bcClearBody'), safeLabel: tr.tr('back'), actionLabel: tr.tr('bcClearBtn'))
            : showDialog<bool>(
                context: context,
                builder: (ctx) => AlertDialog(
                  title: Text(tr.tr('bcClearQ')),
                  content: Text(tr.tr('bcClearBody')),
                  actions: [
                    TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(tr.tr('back'))),
                    TextButton(
                        onPressed: () => Navigator.pop(ctx, true),
                        child: Text(tr.tr('bcClearBtn'), style: const TextStyle(color: MotoGoColors.greenDarker))),
                  ],
                ),
              )) ??
        false;
    if (!ok) {
      toggle(true);
      return false;
    }
    return _save(const {'p_clear': true});
  }

  Future<bool> _save(Map<String, dynamic> params) async {
    busy = true;
    error = null;
    notifyListeners();
    Map<String, dynamic> r;
    try {
      r = await BillingCompanyApi.call('set_my_billing_company', params);
    } catch (_) {
      r = const {'success': false, 'error': 'network'};
    }
    busy = false;
    if (r['success'] == true) {
      savedHas = params['p_clear'] != true;
      if (!savedHas) {
        for (final c in [name, ico, dic, address]) {
          c.clear();
        }
      }
      _savedSig = _sig;
      notifyListeners();
      return true;
    }
    _fail(switch ('${r['error']}') {
      'bad_ico' => 'bcErrIco',
      'bad_dic' => 'bcErrDic',
      'empty' => 'bcErrEmpty',
      _ => 'bcErrSave',
    });
    return false;
  }

  void _fail(String key) {
    on = true;
    error = key;
    notifyListeners();
  }

  @override
  void dispose() {
    for (final c in [name, ico, dic, address]) {
      c.dispose();
    }
    super.dispose();
  }
}
