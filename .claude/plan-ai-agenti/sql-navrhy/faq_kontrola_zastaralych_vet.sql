-- =============================================================================
-- KONTROLA (jen čtení, NENÍ migrace): které publikované časté dotazy a uložená nastavení AI agentů obsahují
-- věty, jež odporují dnešnímu stavu. Obsah těchto tabulek z repa vidět není — výsledek je podklad pro ruční
-- opravu ve Velínu (CMS → Texty webu → Časté dotazy; AI → nastavení agentů) nebo pro cílenou datovou migraci.
-- Celé publikované FAQ jde do promptu AI agentů, proto zastaralá věta ve FAQ = zastaralá odpověď agenta.
-- =============================================================================

-- 1) Časté dotazy (česky) se zastaralou formulací
SELECT f.id, f.category_key, left(f.question, 90) AS question, m.duvod
FROM public.faq_items f
CROSS JOIN LATERAL (VALUES
  ('platba jen kartou (na webu jde i QR / převod)', '(jen|pouze|výhradně)\s+(platební\s+)?kartou|platba\s+je\s+možná\s+(jen|pouze)'),
  ('ruční potvrzení převodu (páruje se samo dle VS)', 'ručně\s+potvrd|potvrdíme\s+ručně|po\s+ověření\s+platby\s+obsluhou'),
  ('zimní uzavírka natvrdo (zavřené dny jen z branch_closures)', 'listopad|mimo\s+sezón|zimní\s+pauz|v\s+zimě\s+(je\s+)?zavřen|od\s+března\s+do\s+října'),
  ('telefon jen v pracovní dny (SOS telefon je nonstop, dotazy denně 8–17 i o víkendu)', 'Po\s*[–-]\s*Pá|pondělí\s+až\s+pátek|v\s+pracovní\s+dny|telefon\S*\s+není\s+nonstop'),
  ('běžná podpora nonstop (dotazy jsou denně 8–17; nonstop je jen SOS)', '(infolink\S*|hotline|zákaznick\S*\s+podpor\S*)[^.]{0,40}(24/7|nonstop)'),
  ('rok natvrdo u zimního provozu', 'od\s+roku\s+2027'),
  ('dřívější provozovatel jako současný', 'Semorádov|fyzická\s+osoba|OSVČ'),
  ('výměna motorky nejde (jde — Upravit rezervaci)', 'motorku\s+(už\s+)?(nelze|nejde)\s+(vyměnit|změnit)'),
  ('výbava bez motorky jen v Mezné (řídí přepínač ve Velínu)', 'výbav\S*[^.]{0,80}jen\s+(na\s+obslužné|v\s+Mezné)')
) AS m(duvod, vzor)
WHERE f.published AND (f.answer ~* m.vzor OR f.question ~* m.vzor)
ORDER BY m.duvod, f.category_key, f.sort_order;

-- 2) Uložená nastavení AI agentů (Velín) se zastaralou formulací
SELECT s.key, m.duvod
FROM public.app_settings s
CROSS JOIN LATERAL (VALUES
  ('telefon jen v pracovní dny / „není nonstop“ (SOS telefon je nonstop, dotazy denně 8–17)', 'Po\s*[–-]\s*Pá|Mon\s*[–-]\s*Fri|Mo\s*[–-]\s*Fr|není\s+nonstop|neslibuj\s+telefon|telefon\S*\s+dostupný\s+nonstop'),
  ('slib odtahu / náhradní motorky agentem', 'zařídím\s+SOS|odtah\s*/\s*náhradní'),
  ('zimní uzavírka natvrdo', 'listopad|mimo\s+sezón|zimní\s+pauz'),
  ('ruční potvrzení převodu', 'ručně\s+potvrd|potvrdíme\s+ručně'),
  ('dřívější provozovatel', 'Semorádov')
) AS m(duvod, vzor)
WHERE s.key IN ('ai_moto_agent_config', 'ai_public_agent_config', 'ai_customer_messages_config')
  AND s.value::text ~* m.vzor
ORDER BY s.key, m.duvod;

-- 3) Existují už otázky k novým tématům? (aby návrh faq_ai_agenti_2026-12-17.sql nevytvořil duplicitu)
SELECT f.id, f.published, f.category_key, left(f.question, 100) AS question
FROM public.faq_items f
WHERE f.question ~* 'předplatn|kryptom|bitcoin|převodem|QR\s+kód|provozovatel|vyměnit\s+motorku|výměn\S*\s+motork|přidat\s+kus|v\s+zimě'
ORDER BY f.category_key, f.sort_order;
