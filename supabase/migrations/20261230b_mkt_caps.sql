-- 20261230b_mkt_caps.sql
-- Marketing — stropy útraty správce kampaní na hodnoty dohodnuté s majitelem (2026-12-27, „prozatímně“):
-- denní strop 20 000 Kč (schválně vysoko — silné dny jako pátek a pondělí nesmí strop brzdit) a měsíční
-- strop 200 000 Kč (skutečná hranice útraty). Jen zvedá: vyšší hodnotu nastavenou ve Velínu nechá být.
-- Režim správce ani povolení zápisu do reklam se nemění — to zapíná jen majitel ve Velínu. Idempotentní.
UPDATE public.mkt_settings
   SET value = value
       || CASE WHEN (value ->> 'daily_cap_czk') ~ '^[0-9]+(\.[0-9]+)?$'
               THEN CASE WHEN (value ->> 'daily_cap_czk')::numeric >= 20000 THEN '{}'::jsonb ELSE '{"daily_cap_czk": 20000}'::jsonb END
               ELSE '{"daily_cap_czk": 20000}'::jsonb END
       || CASE WHEN (value ->> 'monthly_cap_czk') ~ '^[0-9]+(\.[0-9]+)?$'
               THEN CASE WHEN (value ->> 'monthly_cap_czk')::numeric >= 200000 THEN '{}'::jsonb ELSE '{"monthly_cap_czk": 200000}'::jsonb END
               ELSE '{"monthly_cap_czk": 200000}'::jsonb END,
       updated_at = now()
 WHERE key = 'ads';
