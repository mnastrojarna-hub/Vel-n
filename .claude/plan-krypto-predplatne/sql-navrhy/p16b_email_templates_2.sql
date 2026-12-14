-- =============================================================================
-- PŘEDPLATNÉ p16b: e-mailové šablony doplněné rozhodnutím P13 (2026-12-14, E4) — Velín → Dokumenty → E-maily.
--   subscription_revived        — pozdní platba předplatné obnovila (P13 A2, C2; událost `revived`)
--   subscription_switch_monthly — výzva k zadání karty pro měsíční platbu dalšího období (P13 A4, C3;
--                                 událost `switch_monthly_request`, obnovení kartou bez Stripe předplatného)
-- Edge subscription-cron posílá šablonu přes send-email (jiný jazyk přeloží send-email); když řádek chybí / je
-- neaktivní, pošle záložní text z _shared/subscription/texts-e.ts (8 jazyků). Texty = záložní CS texty.
-- Idempotentní: existující šablonu NEPŘEPISUJE (ON CONFLICT DO NOTHING) — lze pustit opakovaně.
-- =============================================================================
INSERT INTO public.email_templates (slug, name, subject, body_html, variables, description)
VALUES
  ('subscription_revived', 'Předplatné — obnoveno pozdní platbou', 'Předplatné {{plan_name}} zase běží', '<p>Dobrý den {{first_name}},</p>
<p>děkujeme za platbu {{amount}}. Předplatné {{plan_name}} jsme obnovili — platí od {{starts_at}} do {{ends_at}}. {{revived_note}} Rezervovat můžete hned ve správě předplatného.</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['amount', 'plan_name', 'starts_at', 'ends_at', 'revived_note', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P13) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_switch_monthly', 'Předplatné — výzva k zadání karty (měsíční platba)', 'Měsíční platba předplatného {{plan_name}} — zadejte prosím kartu', '<p>Dobrý den {{first_name}},</p>
<p>další období předplatného {{plan_name}} (od {{next_start}}) můžete platit měsíčně: {{next_price}} měsíčně, dvanáct splátek. Měsíční splátky strháváme z platební karty — zadejte ji prosím ve správě předplatného. Teď se nic nestrhne; první splátku strhneme {{next_start}}. Dokud kartu nezadáte, zůstává platba dalšího období roční.</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['plan_name', 'next_start', 'next_price', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P13) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.')
ON CONFLICT (slug) DO NOTHING;
