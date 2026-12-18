# Plán: rezervace přímo v chatu AI (za vypínači) + historie chatu pro přihlášené

Stav 2026-12-18 (rozhodnutí majitele): AI na webu rezervace **nezakládá**. Radí, doptá se a pošle odkaz na
předvyplněný formulář (`redirect_to_booking` → `ai-public-agent/prefill-link.ts`, web `js/ai-prefill.js`).
Tento plán se realizuje **až na pokyn majitele**.

## A. Zakládání v chatu za vypínači (vše výchozí vypnuto)

Tři vypínače ve Velínu → CMS → Feature flags (chybějící řádek = vypnuto):
`ai_chat_booking_moto`, `ai_chat_booking_gear`, `ai_chat_booking_subscription`.

1. **SQL** — `INSERT INTO feature_flags (key, enabled, description) … ON CONFLICT DO NOTHING` (3 řádky, `false`).
2. **Načtení** — `_shared/agent-knowledge/channel.ts` → `ChannelFlags.chatBooking { moto, gear, subscription }`.
3. **Motorka** — vrátit nástroj `create_booking_request` z commitu `89be6085`
   (`ai-public-agent/index.ts` větev `create_booking_request`, `booking-guard.ts`, `tools-defs-create.ts`,
   test `_tests/ai_public_booking_guard_test.ts`; pravidla bod 6 a 7 v `rules-web-1.ts` / `rules-web-2.ts` téhož commitu).
   Nástroj dát do seznamu jen při zapnutém vypínači; pravidla „zakládání v chatu“ přidat jako blok do
   `webChannelBlockCs` jen při zapnutém vypínači (jinak platí dnešní bod 6 = předvyplněný formulář).
   Doplnit: přistavení v chatu (cena 1 000 Kč + 40 Kč/km přes Mapy.cz — dnes ji počítá jen web, nutný serverový
   výpočet), fakturace na firmu (`set_web_booking_company`).
4. **Výbava** — nový nástroj `create_gear_rental_request` nad RPC `create_web_gear_booking` (cenu, komplet, slevy,
   sklad počítá server; souhlasy VOP + GDPR výslovně v chatu; platba kartou = `/pujceni-obleceni?resume=<id>`,
   převod = edge `qr-payment`). Pozor: pod servisním klíčem RPC nevrací `email_exists` — výpůjčka se připojí
   k existujícímu účtu podle e-mailu bez přihlášení (stejně jako dnes motorka); zvážit odmítnutí a odkaz na formulář.
5. **Předplatné** — edge `subscription-checkout` vyžaduje přihlášení zákazníka (jeho JWT) a první platba kartou
   nejde spustit servisním klíčem. V chatu proto jen roční úhrada převodem pro NOVÝ účet, nebo ponechat odkaz na
   `/predplatne/koupit?tarif=&platba=`. Rozhodnout s majitelem před prací.
6. **Testy** — Deno testy pojistek + reálné modelové testy v GitHub Actions (`_agent-tests`).

## B. Historie chatu pro přihlášeného zákazníka (web i aplikace)

Dnes: web drží konverzaci v prohlížeči 6 hodin (i mezi stránkami), server ji ukládá do `ai_public_conversations`
podle `session_id` (bez vazby na účet). Aplikace ukládá do `ai_customer_conversations` (user_id).

1. **SQL** — `ai_public_conversations.user_id uuid NULL` + index; RPC `get_my_ai_conversations(p_limit)`
   (authenticated; vrací konverzace přihlášeného z obou tabulek, nejnovější první) a `get_my_ai_conversation(p_id)`.
2. **Edge `ai-public-agent`** — když widget pošle JWT přihlášeného zákazníka, ověřit ho a zapsat `user_id`.
3. **Web widget** — přihlášenému ukázat „Dřívější konverzace“ (seznam + otevření), pokračování ve stejné konverzaci.
4. **Aplikace (oba stromy)** — obrazovka AI asistenta: seznam dřívějších konverzací (web i aplikace). Vyžaduje vydání
   nové verze aplikace.
5. Soukromí: historii vidí jen přihlášený vlastník; anonymní konverzace se k účtu nepřipojují zpětně.
