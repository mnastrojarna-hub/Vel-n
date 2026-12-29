-- Dětské motorky Yamaha PW 50 a KTM SX 50 (i SX 50 Replica): servis každých 100 motohodin (majitel 2026-12-29).
-- Dosud měly intervaly silničních motorek v km (20 000, 15 000, 10 000). Lze pustit opakovaně.

-- 1) karta motorky: počítají se motohodiny, olej / pneumatiky / velký servis po 100
--    (KTM SX 50 z roku 2020 měla omylem jednotku km; stav počítadla se nemění)
UPDATE public.motorcycles
   SET tracking_unit = 'mh', oil_interval_km = 100, tire_interval_km = 100, full_service_interval_km = 100
 WHERE model ~* '(PW|SX)[ -]?50( |$)'
   AND (tracking_unit, oil_interval_km, tire_interval_km, full_service_interval_km) IS DISTINCT FROM ('mh', 100, 100, 100);

-- 2) hodnoty pro nové stroje stejného typu: vše, co mělo vlastní počet motohodin (KTM: olej 40, vidlice 40, svíčka 20)
UPDATE public.service_interval_presets
   SET interval_km = 100, note = left('servis po 100 Mh (majitel 2026-12-29); výrobce: ' || interval_km || ' Mh. ' || COALESCE(note, ''), 400)
 WHERE model_pattern IN ('KTM SX 50%', 'Yamaha PW 50%') AND unit = 'mh' AND interval_km IS NOT NULL AND interval_km <> 100;

-- 3) plány těchto strojů: nejdřív srovnat s jednotkou a hodnotami výše (co se dvoutaktu netýká, vypadne) …
SELECT public.service_plan_apply_presets(m.id, false)
  FROM public.motorcycles m WHERE m.model ~* '(PW|SX)[ -]?50( |$)' AND m.tracking_unit = 'mh';

-- … a zbylé intervaly v km (brzdy, řetěz, filtr, spojka, chlazení) převést na body kontroly při velkém servisu
UPDATE public.maintenance_schedules s
   SET active = false, at_full_service = true, interval_km = NULL
  FROM public.motorcycles m
 WHERE m.id = s.moto_id AND m.model ~* '(PW|SX)[ -]?50( |$)' AND m.tracking_unit = 'mh'
   AND s.active AND s.source <> 'manual' AND s.interval_km > 100;
