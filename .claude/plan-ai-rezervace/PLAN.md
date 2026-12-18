# Plán: rezervace přímo v chatu AI (za vypínači) + historie chatu pro přihlášené

Stav 2026-12-18 (rozhodnutí majitele): výchozí chování = AI na webu rezervace **nezakládá**, doptá se a pošle
odkaz na předvyplněný formulář (`redirect_to_booking`). Zakládání v chatu je hotové za vypínači (část A).
Část B (historie chatu) čeká na pokyn majitele.

## A. Zakládání v chatu za vypínači — HOTOVO 2026-12-18 (vše vypnuté)

Vypínače ve Velínu → CMS → Feature flags: `ai_chat_booking_moto`, `ai_chat_booking_gear`,
`ai_chat_booking_subscription` (SQL `20261219p`). Popis v `SUPABASE_BACKEND_STATE_6.md` (2026-12-18).

Před zapnutím:
1. Reálné modelové testy v GitHub Actions (`_agent-tests`, secret `ANTHROPIC_API_KEY`) se zapnutými vypínači.
2. Předplatné: advokát schválí, že souhlasy (smlouva, obchodní podmínky, opakovaná platba) jdou dát v chatu.
3. Zapínat po jednom: výbava → motorka → předplatné; po každém projít pár konverzací ve Velínu → Analýza → AI konverzace.

Zbývá (nedělá se bez pokynu): přistavení a faktura na firmu u motorky v chatu (dnes jen formulářem).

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
