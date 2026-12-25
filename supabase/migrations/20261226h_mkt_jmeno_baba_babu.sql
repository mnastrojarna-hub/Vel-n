-- =============================================================================
-- MARKETING h: hlavní postava se jmenuje „Baba Babu“ (majitel 2026-12-25, dřív „Baba Nab“).
-- Mění jen zobrazené jméno a texty předloh; interní označení seriálu (slug „baba-nab“) zůstává,
-- odkazuje na něj pracovník. Zařadí i načtení výchozích předloh (texty + obrázky postav).
-- Idempotentní. STATE 6.
-- =============================================================================

UPDATE public.mkt_series SET name = 'Baba Babu', updated_at = now()
 WHERE slug = 'baba-nab' AND name = 'Baba Nab';

UPDATE public.mkt_assets
   SET name = replace(name, 'Baba Nab', 'Baba Babu'),
       prompt = replace(prompt, 'Baba Nab', 'Baba Babu'),
       notes = replace(notes, 'Baba Nab', 'Baba Babu')
 WHERE name LIKE '%Baba Nab%' OR prompt LIKE '%Baba Nab%' OR notes LIKE '%Baba Nab%';

UPDATE public.mkt_docs
   SET title = replace(title, 'Baba Nab', 'Baba Babu'), body = replace(body, 'Baba Nab', 'Baba Babu')
 WHERE title LIKE '%Baba Nab%' OR body LIKE '%Baba Nab%';

INSERT INTO public.mkt_jobs (kind, payload)
SELECT 'seed', '{"trigger":"migration"}'::jsonb
 WHERE NOT EXISTS (SELECT 1 FROM public.mkt_docs)
   AND NOT EXISTS (SELECT 1 FROM public.mkt_jobs WHERE kind = 'seed' AND status IN ('queued', 'running'));
