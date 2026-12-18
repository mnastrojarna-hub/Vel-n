# Plán: rezervace přímo v chatu AI (za vypínači) + historie chatu pro přihlášené

Stav 2026-12-18 (rozhodnutí majitele): výchozí chování = AI na webu rezervace **nezakládá**, doptá se a pošle
odkaz na předvyplněný formulář (`redirect_to_booking`). Části A (zakládání v chatu) i B (historie chatu) jsou odložené a čekají na pokyn majitele.

## A. Zakládání v chatu za vypínači — ODLOŽENO (majitel 2026-12-18: „zatím nedělat, až po obnovení limitu“)

Kód je připravený a nečinný (ověřeno testy `_tests/ai_public_chat_create_test.ts`, bez skutečného modelu):
`ai-public-agent/chat-create-moto.ts`, `chat-create-gear.ts`, `chat-create-sub.ts`, `tools-defs-create*.ts`,
pravidla `_shared/agent-knowledge/rules-web-create-*.ts`, přepínače v `channel.ts` → `chatBooking`.
Řádky přepínačů v databázi NEEXISTUJÍ, takže to nejde zapnout ani omylem.

Co zbývá, až majitel řekne:
1. SQL (po jeho „ano“): 3 řádky `feature_flags` s `enabled = false` — `ai_chat_booking_moto`,
   `ai_chat_booking_gear`, `ai_chat_booking_subscription` (`ON CONFLICT (key) DO NOTHING`).
2. Widget webu (`js/ai-widget.js`): posílat přihlášení zákazníka v `customer_token` (potřebuje jen předplatné).
3. Reálné modelové testy v GitHub Actions (`_agent-tests`, secret `ANTHROPIC_API_KEY`) se zapnutými vypínači.
4. Předplatné: advokát schválí, že souhlasy (smlouva, obchodní podmínky, opakovaná platba) jdou dát v chatu.
5. Zapínat po jednom: výbava → motorka → předplatné.
6. Volitelně: přistavení a faktura na firmu u motorky v chatu (dnes jen formulářem).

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
