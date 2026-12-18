-- =====================================================================
-- Vypínače „rezervace přímo v chatu AI na webu“ (zadání majitele 2026-12-18) — vše VYPNUTO.
-- =====================================================================
-- Vypnuto / chybějící řádek = AI na webu nic nezakládá: doptá se a pošle odkaz na předvyplněný formulář.
-- Zapnuto = AI smí daný druh založit přímo v chatu stejnou cestou jako web (cenu a pravidla hlídá server)
-- a zákazníkovi ukáže tlačítko „Pokračovat k platbě“. Přepíná se ve Velínu → CMS → Feature flags.
-- Čte edge `ai-public-agent` (_shared/agent-knowledge/channel.ts → chatBooking). Idempotentní; ručně
-- přepnutý řádek se nepřepíše.

INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('ai_chat_booking_moto', false, 'AI na webu: založení rezervace motorky přímo v chatu (vypnuto = AI jen předvyplní rezervační formulář)'),
  ('ai_chat_booking_gear', false, 'AI na webu: založení výpůjčky samotné výbavy přímo v chatu (vypnuto = AI jen předvyplní formulář)'),
  ('ai_chat_booking_subscription', false, 'AI na webu: koupě předplatného přímo v chatu — jen pro přihlášeného zákazníka a jen když prodej předplatného na webu běží (vypnuto = AI jen pošle odkaz na stránku koupě)')
ON CONFLICT (key) DO NOTHING;
