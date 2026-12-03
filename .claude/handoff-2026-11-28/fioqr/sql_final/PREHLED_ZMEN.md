# Platby QR / převodem a dokončení Fio — přehled SQL ke schválení (2026-11-30)

Osm souborů, aplikují se v tomto pořadí (samo podle názvu). Nic nemažou, jdou pustit opakovaně.
Kód funkcí je už nasazený a **spí**: nové chování se zapne až těmito soubory, do té doby vše běží jako dnes.

| Soubor | Co dělá |
|---|---|
| `20261130a1_fio_bank_state.sql` | Pohyby z banky dostanou nové údaje (s čím se spárovaly, proč ne, celý pohyb z banky, úkol „vrátit přeplatek“). Nová tabulka stavu synchronizace (poslední úspěch, chyba, platnost tokenů). Obsluha ve Velínu pohyby jen čte — měnit je jde jen tlačítky, vše se zapisuje do auditu. |
| `20261130a2_fio_sync_rpcs.sql` | Zámek, aby neběžely dvě synchronizace naráz; pojistka proti ztracené platbě (když banka odpoví chybně, další běh si pohyby stáhne znovu za období; totéž jednou denně preventivně); upozornění e-mailem jen při změně stavu. **Tímto souborem se zapíná nové chování synchronizace.** |
| `20261130a3_fio_admin_rpcs.sql` | Tlačítka pro Velín → Finance → Banka: spárovat platbu, ignorovat (s poznámkou), vrátit ke zpracování, odškrtnout vrácený přeplatek, zadat platnost tokenu, přehled stavu. |
| `20261130b1_bank_payment_requests.sql` | Evidence „čekáme na převod“ pro objednávku e-shopu (zboží i dárkový poukaz) a pro doplatek úpravy rezervace z webu. Variabilní symboly ze stejné řady jako rezervace (nikdy se nepotkají). |
| `20261130b2_bank_request_rpcs.sql` | Stav čekající platby pro web, zrušení zákazníkem, automatické vypršení. |
| `20261130c_qr_hold_from_request.sql` | Lhůta 4 hodiny u QR rezervace se počítá od chvíle, kdy zákazník QR zvolil (dnes od založení rezervace). Po vypršení dostane storno e-mail (dnes nedostal nic). Dvě existující funkce — změněny jen řádky označené „QR“ (ověřeno porovnáním s živou verzí). |
| `20261130d_fio_tick_health_and_schedule.sql` | Synchronizace **každou minutu** (dnes po 5 minutách) + hlídání: „synchronizace neběží 20 minut“ a platnost tokenu 30 / 14 / 7 / 3 / 1 / 0 dní předem (každé upozornění jednou, jen 8–20 h). |
| `20261130e_bank_qr_email_templates.sql` | Tři e-mailové šablony (objednávka e-shopu / poukaz, doplatek úpravy, výpůjčka výbavy) — upravitelné ve Velínu. |

## Co se změní pro zákazníky
* QR rezervace (motorka i výbava): 4 hodiny od zvolení QR; potvrzení do minuty po připsání; po vypršení storno e-mail. Zaplatí-li pozdě a termín je volný, rezervace se sama obnoví a potvrdí.
* Po dokončení webu (další krok): QR i pro doplatek úpravy rezervace (čeká 60 minut, termín se mezitím neblokuje; když už úpravu nejde provést, rezervace zůstane a peníze vracíte ručně) a pro dárkový poukaz (čeká 7 dní, pozdější platba se uzná; poukaz vznikne až po zaplacení; slevový kód platí, jak byl naceněn).

## Co se změní pro obsluhu
* Platba se správným VS se potvrdí sama — rezervace, doplatek z Velínu, objednávka e-shopu i poukaz.
* Platba bez VS / se špatným VS se **nikdy** nepotvrdí sama: Velín navrhne nejpravděpodobnější rezervaci či objednávku (stejná částka + podobnost jména, zprávy, VS) a potvrdíte jedním kliknutím.
* Nedoplatky se sčítají; přeplatek, duplicitní platba a pozdní platba na obsazený termín přijdou e-mailem a čekají ve Velínu. Peníze se vrací ručně (žádné automatické vratky).
* Upozornění: 3 neúspěšné synchronizace po sobě, 20 minut bez úspěchu, token čte jiný účet než firemní, blížící se konec platnosti tokenu.

## Minutová synchronizace — proč nespamuje a jak ji vrátit
Jeden dotaz na banku za minutu je v limitu banky (1 za 30 s). Prázdný běh nic nezapisuje ani neposílá; chyba se zapíše a ohlásí jen při změně stavu. Návrat na 5 minut (SQL editor, kdykoli):
```sql
SELECT cron.unschedule('fio-bank-sync');
SELECT cron.schedule('fio-bank-sync', '*/5 * * * *', $cron$ SELECT public.fio_sync_tick(); $cron$);
```

## Co udělat po nasazení (majitel)
1. V Supabase mít secret `FIO_API_TOKEN` k účtu 2303580494/2010 (pro vratky doporučen samostatný `FIO_PAYMENT_TOKEN`), ve Fio zapnout automatické prodlužování.
2. Ve Velínu → Finance → Banka zadat datum platnosti tokenu a před prvním během nastavit zarážku na dnešek.

## Neověřeno na živém systému
Skutečný běh cronu a pg_net, tokeny a chování banky (rychlost, s jakou se okamžitá platba objeví v API). Vše ostatní ověřeno na místní kopii živé databáze (2× aplikováno beze změny při druhém běhu, 66 kontrol) a testy funkcí.
