# Povinné (vynucené) aktualizace appky — postup vydání

Cíl: žádný uživatel nesmí zůstat na staré verzi. Mechanismus má 3 vrstvy:

1. **Force-update gate** (`lib/core/update_check_provider.dart`, oba stromy) —
   appka čte `app_settings.min_app_version` (anon-čitelné, RLS „Public read
   non-secret"). Když `verze appky < min_app_version`, zobrazí NEZAVŘITELNÝ
   dialog s tlačítkem do storu. Kontrola běží po startu **a při každém návratu
   z pozadí** (throttle 15 min) — blokne i dlouho otevřenou appku.
2. **Google Play In-App Updates** (`lib/core/in_app_update_service.dart`,
   jen Android) — release s `inAppUpdatePriority >= 4` spustí blokující
   IMMEDIATE update přímo v appce (bez odchodu do Play); nižší priorita =
   flexible (stáhne na pozadí + nabídne restart). Rozjetý immediate update se
   po návratu z pozadí automaticky obnoví. iOS ekvivalent neexistuje —
   tam blokuje jen vrstva 1.
3. **Automatické aktualizace storu** — Play i App Store aktualizují na pozadí
   samy (pokud to uživatel nevypnul); vrstvy 1–2 dorazí zbytek.

## Checklist vydání povinné verze (např. 3.0.1)

1. **Bump verze v OBOU pubspec.yaml** (`motogo-app-flutter` = Android,
   `motogo-app-flutter-ios` = iOS). Pubspec je JEDINÝ zdroj versionName
   (x.y.z) — release workflows v `codemagic.yaml` už NESMÍ předávat
   `--build-name` (hardcoded 2.5.0 tam dřív přepisoval pubspec a buildy
   hlásily starou verzi). Build number (versionCode/CFBundleVersion)
   dodává Codemagic přes `--build-number=$BUILD_NUMBER` — číslo v pubspec
   za `+` je jen lokální fallback, storům je jedno.
2. **Build přes Codemagic** (oba stromy) → nahrát do Play Console
   a App Store Connect, projít review a **vydat na 100 % uživatelů**
   (žádný staged rollout — jinak část uživatelů uvidí blokaci bez
   možnosti aktualizovat).
3. **Android:** release nahrát s `inAppUpdatePriority: 5`. Priorita NEJDE
   nastavit v UI Play Console — jen přes Play Developer API / Codemagic
   (`google_play` publishing → `in_app_update_priority: 5`).
4. **Počkat, až je verze ŽIVÁ v obou storech** (Play propagace až ~24 h,
   App Store po schválení). Ověřit stažením na reálném zařízení.
5. **Teprve POTOM** nastavit minimální verzi v DB (SQL editor, ručně —
   NIKDY jako migrace do gitu, spustila by se hned po merge):

   ```sql
   INSERT INTO app_settings (key, value)
   VALUES ('min_app_version', '"3.0.1"'::jsonb)
   ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
   ```

   POZOR: nastavení dřív, než je build ve storech, zablokuje VŠECHNY
   uživatele bez cesty ven.
6. Ověřit na zařízení se starou verzí: otevřít appku → musí naskočit
   dialog „Vyžadována aktualizace" a tlačítko musí otevřít správný store.

## Stav vydání 3.0.1 (záznam 23. 8. 2026)

- **Release 96 (2.5.0) v Play Console ZAHOZEN** — build běžel před opravou
  verzování (`b26340f`), nesl versionName 2.5.0. Nevydávat podobné buildy:
  s min 3.0.1 by DB gate zablokoval i aktualizované uživatele.
- **Publikování do Play jde přes API z Codemagicu** (jediná cesta, jak
  nastavit `inAppUpdatePriority`): GCP projekt `directed-galaxy-488222-c3`
  (účet mnastrojarna@gmail.com; Firebase projekt `motogo24-518b4` je pod
  jiným přístupem), zapnuté androidpublisher.googleapis.com, service account
  `codemagic-play-publisher@directed-galaxy-488222-c3.iam.gserviceaccount.com`
  (bez GCP rolí; v Play Console oprávnění „Vydávání v produkční verzi,
  vyloučení zařízení a Play App Signing"). JSON klíč je v Codemagicu jako
  secure var `GCLOUD_SERVICE_ACCOUNT_CREDENTIALS` v env group **`goole_play`**
  — ⚠️ PŘEKLEP v názvu skupiny je záměrně ponechán a codemagic.yaml na něj
  odkazuje; při přejmenování změnit OBOJE současně. Dluh: Codemagic hlásí
  deprecation názvu proměnné → časem přejmenovat na
  `GOOGLE_PLAY_SERVICE_ACCOUNT_CREDENTIALS` (UI i yaml zároveň).
- **Commit `e5d30ec`:** workflow `motogo-android-release` publikuje sám:
  `track: production`, `in_app_update_priority: 5`, bez `rollout_fraction`
  (= 100 %). Každý build tohoto workflow jde rovnou do produkce.
- **Build 97 = 3.0.1 (97) nahrán do produkce** (23. 8. ~17:24 CEST, log:
  Version 3.0.1, code 97, track production, priority 5). Řízené publikování
  je VYPNUTÉ → po schválení Googlem se vydá samo na 100 %. Nic nemačkat.
- **Zbývá:** (1) počkat na „Dostupné na Google Play" (~24 h) a ověřit na
  zařízení; (2) TEPRVE POTOM spustit SQL `min_app_version = "3.0.1"` (viz
  checklist krok 5); (3) ověřit force-update dialog na staré verzi.
- **iOS vědomě neřešeno** (rozhodnutí Jiřího — iOS není v produkci, gate mu
  neublíží). ⚠️ iOS build #35 v App Store Connect nese 2.5.0 (běžel před
  `b26340f`) — NEVYDÁVAT. Před budoucím iOS vydáním: doplnit Apple ID
  (placeholdery níže), vydat iOS ≥ min_app_version dřív, než se min zvedne.

## Vydání 5.0.10+128 — „Odkud o nás víš?“ (záznam 27. 12. 2026)

- Obě platformy: na obrazovce po zaplacení rezervace motorky se NOVÉMU zákazníkovi (první zaplacená rezervace, ještě
  neodpověděl) ukáže karta „Odkud o nás víš?“ — jedno klepnutí, „Jinde“ s krátkým textem (`features/payment/heard_from_card.dart`,
  RPC `heard_from_ask` / `heard_from_answer`, SQL `20261231a`). Komu ji ukázat a jaké odpovědi nabídnout, rozhoduje server.
- Nepovinná aktualizace. Bez SQL `20261231a` se karta neukáže a appka se chová jako 5.0.9.
- Obsahuje vše z 5.0.9+127 — pokud 5.0.9 ještě nebyla sestavena, stačí sestavit rovnou 5.0.10.

## Vydání 5.0.9+127 — z jaké kampaně přišla rezervace z appky (záznam 26. 12. 2026)

- Android: appka si JEN se souhlasem uživatele s marketingem (`profiles.marketing_consent`) jednou přečte, z jaké
  kampaně byla nainstalována (Google Play Install Referrer — `core/install_source.dart`, nativně
  `InstallReferrerReader.kt`, knihovna `com.android.installreferrer:installreferrer`), a k rezervaci vytvořené
  v appce to pošle přes RPC `mkt_attach_app_source` (SQL `20261229a`). Velín → Marketing → Měření → „Odkud přišly
  rezervace“ pak ukáže rezervaci z appky u správné kampaně. Instalace bez kampaně se neposílá; reklamním systémům nic.
- iPhone takový údaj nemá — Dart kód je v obou stromech stejný, na iOS jen tiše skončí.
- Na vzhledu ani postupu se nic nemění. Nepovinná aktualizace; bez SQL `20261229a` appka nic neposílá a chová se jako 5.0.8.
- Odkaz na Google Play na webu nese označení kampaně z adresy stránky (`motogo-web-php/js/mkt-click.js`).
- Opravy podle hlášení z Velínu → Analýza → Aplikace (doplněno 27. 12. 2026, obě platformy):
  - „pád“ `PostgrestException 504` v katalogu motorek a `RealtimeSubscribeException: timedOut` — appka nespadla,
    jen chyba rozpracovaného načtení propadla do hlášení, když se seznam mezitím začal načítat znovu. Všechny živé
    seznamy (motorky, rezervace, kódy dveří, zprávy, SOS, plovoucí tlačítka) teď jdou přes `core/guarded_stream.dart`;
    tažení dolů na Domů a u předplatného chybu zachytí (obrazovka ukáže „Zkusit znovu“). Přechodná chyba serveru
    (502 / 503 / 504) a vypršení živého spojení se už nehlásí jako kritický pád, jen jako varování;
  - mapy (přidání místa, mapa míst, detail trasy) posouvají kameru přes `moveMapSafe` — stejná pojistka, jakou má
    od 10/2026 mapa jízdy (`LateInitializationError` hned po otevření mapy).

## Vydání 5.0.7+125 — vše v appce, bez odchodu na web (záznam 18. 12. 2026)

- Nahrazuje 5.0.6 (ta se do obchodů nevydává): k obsahu 5.0.6 přidává firemní údaje v Profil → Můj účet,
  plné znění smluv v appce (vzory smlouvy o předplatném a o nájmu výbavy v Dokumenty a smlouvy),
  „Sdílet QR kód“ na obrazovce platby převodem (nová knihovna `share_plus`: Android ^13, iOS ^10)
  a přehledný výpis smluvní strany; z koupě a správy předplatného se neodchází na web.
- Vše, co je níže psáno o 5.0.6 (pořadí kroků, povinnost, `min_app_version`), platí pro **5.0.7**.
- Převod v appce se ukáže až s nastavenou „Lhůtou na zaplacení“ (Velín → Finance → Banka) a přepínači
  `bank_payments_app` / `bank_payments_app_ios`.

## Vydání 5.0.6+124 — sjednocení plateb s webem (POVINNÉ, záznam 17. 12. 2026)

- Platba převodem / QR, fakturace na firmu, poukazy a slevové kódy všude jako na webu, odkaz „Dokončit
  rezervaci“ z e-mailu (DESIGN_V22.md „5.0.6“). Vše skryté, dokud to server neohlásí
  (`get_payment_capabilities`; chybějící RPC / chyba = chování 5.0.5).
- Pořadí: SQL `20261219*` + edge na `main` → vydat 5.0.6 v obou obchodech (Xcode zůstává 26.6, iOS
  vyzkoušet z TestFlightu) → **zvednout `min_app_version` na 5.0.6** (checklist krok 5) → teprve potom
  zapnout `bank_payments_app` / `checkout_parity_app` a pro iPhone `bank_payments_app_ios` /
  `checkout_parity_app_ios` + spustit texty B (`.claude/plan-sjednoceni-plateb/sql-navrhy/texty_B_app.sql`).
- Proč povinná: e-mail „nedokončená rezervace“ a 3hodinová lhůta platí i pro rezervace z appky; starší
  verze rezervaci po 30 min ruší sama a převod neumí, takže by zákazník dostal odkaz na platbu, kterou
  nemůže dokončit.

## Vydání 5.0.5+123 — platba kryptoměnou (NEPOVINNÉ, záznam 14. 12. 2026)

- Nová volitelná platba kryptoměnou (K6) — rezervace, doplatek úpravy,
  e-shop; v obou stromech a obou vzhledech. **`min_app_version` se NEZVEDÁ**:
  starší verze o kryptu nevědí a dál platí jen kartou, nic se jim nerozbije.
- Volba je v appce skrytá, dokud ji server nenabídne (RPC
  `get_crypto_payment_options` → `enabled` + aspoň jedna zapnutá mince;
  chybějící RPC / chyba = skryto). Přepínače `feature_flags.crypto_payments_app`
  a (pro iPhone navíc) `crypto_payments_app_ios` zapnout AŽ po vydání 5.0.5
  v obou obchodech a po nasazení edge `crypto-payment`.
- Build: Android + iOS přes Codemagic (Xcode zůstává 26.6, `codemagic.yaml`
  beze změny); iOS před odesláním Applu vyzkoušet z TestFlightu na iPhonu.
- **Předplatné MotoGo24 (P-5) ve stejném vydání:** nabídka, koupě (karta;
  roční i kryptem, převod přes web), „Spravovat předplatné“, rezervace
  z předplatného (0 Kč, výbava v ceně), úpravy / výměna motorky / doplatek
  dnů navíc (`subscription_change_booking`) a sleva dopravy předplatitele.
  **`min_app_version` se NEZVEDÁ:** starší verze předplatné neukazují
  a výpůjčky z předplatného jim hlídá server (pojistka sloupců, přesměrování
  starých RPC úprav). Vstupy (Domů, E-shop, Profil) se ukážou jen
  předplatiteli nebo při otevřeném prodeji (`get_subscription_offer` →
  `sales_open` + volný tarif); chybějící RPC / chyba = skryto. Prodej
  v appce otevřít AŽ po vydání 5.0.5 v obou obchodech a po nasazení SQL
  předplatného a edge `subscription-checkout` / `subscription-manage`.

## Známé podmínky funkčnosti

- **iOS store URL:** v `motogo-app-flutter-ios/lib/core/update_check_provider.dart`
  je placeholder `idAPPLE_ID` — po publikování v App Store Connect DOPLNIT
  skutečné Apple ID (App Information → Apple ID), jinak tlačítko
  AKTUALIZOVAT na iPhonu otevře mrtvý odkaz. Stejný placeholder je
  v `motogo-web-php/manifest.webmanifest` (`id0000000000`).
- Překlady dialogu (`updateRequired/updateRequiredDesc/updateNow` +
  `updateDownloaded/updateRestart`) existují ve všech 8 jazycích v obou
  stromech.
- `min_app_version` smí být string `"3.0.1"` i objekt `{"version":"3.0.1"}` —
  checker umí obojí. Srovnává se jen `x.y.z` (build number se ignoruje).
