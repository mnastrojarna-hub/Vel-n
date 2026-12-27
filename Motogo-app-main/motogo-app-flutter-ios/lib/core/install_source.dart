// Z jaké kampaně byla aplikace nainstalována (jen Android — Google Play Install Referrer). Slouží
// přehledu „Odkud přišly rezervace“ ve Velínu, aby šla i rezervace z appky přiřadit ke kampani.
//  - čte se JEN se souhlasem uživatele s marketingem (profiles.marketing_consent) a jen jednou,
//  - k rezervaci vytvořené v appce se připojí přes RPC mkt_attach_app_source (server souhlas ověří znovu),
//  - reklamním systémům se z toho nic neposílá; instalace bez kampaně se neposílá vůbec,
//  - iPhone takový údaj nemá: kanál tam chybí a vše tiše skončí.
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'supabase_client.dart';

class InstallSource {
  InstallSource._();

  /// Výsledek čtení: JSON {source, medium, campaign}, nebo '-' (instalace bez kampaně). Přežívá úklid cache.
  static const storeKey = 'mg_install_source_v1';
  static const _channel = MethodChannel('cz.motogo24/install');
  static final _ok = RegExp(r'^[A-Za-z0-9._ -]{1,80}$');

  /// Řetězec z Google Play → označení kampaně; null = instalace bez kampaně nebo nečitelný údaj.
  @visibleForTesting
  static Map<String, String>? parse(String? referrer) {
    final raw = referrer?.trim() ?? '';
    if (raw.isEmpty || raw.length > 2000) return null;
    Map<String, String> q;
    try {
      q = Uri.splitQueryString(raw);
    } catch (_) {
      return null;
    }
    var source = (q['utm_source'] ?? '').trim().toLowerCase();
    var medium = (q['utm_medium'] ?? '').trim().toLowerCase();
    final campaign = (q['utm_campaign'] ?? '').trim();
    final adClick = (q['gclid'] ?? q['gbraid'] ?? q['wbraid'] ?? '').isNotEmpty;
    if (source.isEmpty && adClick) {
      source = 'google';
      medium = 'cpc';
    }
    if (!_ok.hasMatch(source)) return null;
    if (source == 'google-play' && (medium.isEmpty || medium == 'organic')) return null;
    return {
      'source': source,
      if (_ok.hasMatch(medium)) 'medium': medium,
      if (_ok.hasMatch(campaign)) 'campaign': campaign,
    };
  }

  /// Připojí zdroj instalace k právě vytvořené rezervaci. Nikdy nevyhodí chybu — je to jen přehled
  /// pro provozovatele a nesmí ovlivnit rezervaci ani platbu (volá se bez čekání).
  static Future<void> attach(String bookingId) async {
    try {
      final src = await resolve();
      if (src == null) return;
      await MotoGoSupabase.client.rpc('mkt_attach_app_source', params: {
        'p_booking_id': bookingId,
        'p_source': src['source'],
        'p_medium': src['medium'],
        'p_campaign': src['campaign'],
      }).timeout(const Duration(seconds: 10));
    } catch (_) {
      // server funkci ještě nemá / není síť → nic se neděje
    }
  }

  /// Uložený výsledek, jinak (Android + souhlas) jedno čtení z Google Play. [consent] jen pro testy.
  @visibleForTesting
  static Future<Map<String, String>?> resolve({Future<bool> Function()? consent}) async {
    final prefs = await SharedPreferences.getInstance();
    final saved = prefs.getString(storeKey);
    if (saved != null) return _decode(saved);
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return null;
    if (!await (consent ?? _consented)()) return null; // bez souhlasu se nečte; zkusí se u další rezervace
    String? raw;
    try {
      raw = await _channel.invokeMethod<String>('referrer').timeout(const Duration(seconds: 8));
    } on MissingPluginException {
      raw = null;
    }
    if (raw == null) return null; // Google Play neodpověděl → příště znovu
    final parsed = parse(raw);
    await prefs.setString(storeKey, parsed == null ? '-' : jsonEncode(parsed));
    return parsed;
  }

  static Map<String, String>? _decode(String saved) {
    if (saved == '-') return null;
    try {
      final m = jsonDecode(saved);
      if (m is! Map || m['source'] is! String) return null;
      return {
        for (final k in const ['source', 'medium', 'campaign'])
          if (m[k] is String) k: m[k] as String,
      };
    } catch (_) {
      return null;
    }
  }

  static Future<bool> _consented() async {
    final uid = MotoGoSupabase.currentUser?.id;
    if (uid == null) return false;
    final row = await MotoGoSupabase.client
        .from('profiles')
        .select('marketing_consent')
        .eq('id', uid)
        .maybeSingle()
        .timeout(const Duration(seconds: 8));
    return row?['marketing_consent'] == true;
  }
}
