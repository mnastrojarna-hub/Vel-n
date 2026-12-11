-- =============================================================================
-- 20261211a_web_motopujcovna_nove_generace.sql
-- datová migrace (bez změn schématu): web už se nepíše jako krajská půjčovna.
--
-- A) ČESKÉ texty webu (cms_variables.value): „půjčovna motorek na Vysočině“ → „motopůjčovna nové generace“
--    (pokyn majitele 2026-12-11). Kraj zůstává jen jako fakt o místě (pobočka Mezná, trasy, přistavení).
--    Titulek, H1 a úvodní text ÚVODNÍ stránky se nemění (20261128g: 8–12 týdnů neměnit).
-- B) ZASTARALÉ cizojazyčné překlady v cms_variables.translations, které pořád říkají „Vysočina“, i když
--    česká předloha už ne (listopadové migrace 20261128a–g měnily jen češtinu): daný jazyk se z řádku
--    odstraní → web vezme celostátní text ze souborů (lang/pages_<jazyk>.php, lang/<jazyk>.php).
--    Web klíč bez překladu do stránky nedává česky – přeskočí ho (supabase.php fetchWebTexts).
-- C) Totéž v app_settings.pages_overlay.<stránka>.<jazyk> (strojový překlad celých stránek ze staré
--    předlohy): odstraní se jen vyjmenované listy, a jen když kraj opravdu zmiňují.
--
-- Bezpečnost: A) každý text se změní jen při přesné shodě se zněním ověřeným proti živé DB 2026-12-11
-- ('full' = celý text, 'phrase' = část textu); co mezitím někdo upravil ve Velínu, se přeskočí s NOTICE.
-- B) + C) mažou jen překlady, které kraj zmiňují – nový překlad z Velínu („Přeložit vše“) zůstane.
-- Idempotentní (2. běh nic nezmění). Bez BEGIN/COMMIT – deploy-sql.yml pouští soubor v jedné transakci.
-- Ploché klíče z triggeru trg_sync_cms_flat_to_nested (web.pujcovna.h1/intro/ben.bottom, web.kontakt.seo)
-- se mění spolu s vnořenými na stejné znění.
-- NÁVRH (2026-12-11): do supabase/migrations/ patří až po „ano“ majitele k tomuto znění; odsud se nenasazuje.
-- =============================================================================

DO $$
DECLARE
  r record;
  n integer;
  v_cur text;
  n_upd integer := 0;
  n_done integer := 0;
  n_skip integer := 0;
  v_keys text[] := '{}';
  -- kraj v překladech (cs/en/de/es/fr/nl „Vysočina“, pl „Wysoczyna/Wysoczyzna“, uk/ru azbukou)
  c_reg constant text := '[Vv]yso[cč]in|[Ww]ysoczy|[Вв]исочин|[Вв]ысочин';
BEGIN
  -- ---------------------------------------------------------------- A) české texty
  FOR r IN
    SELECT * FROM (VALUES
    (1,  'web.jak_pujcit.intro', 'phrase', $o$půjčovně motorek na Vysočině$o$, $n$motopůjčovně nové generace$n$),
    (2,  'web.jak.intro', 'phrase', $o$půjčovně motorek na Vysočině$o$, $n$motopůjčovně nové generace$n$),
    (3,  'web.postup.intro', 'phrase', $o$půjčovně motorek na Vysočině$o$, $n$motopůjčovně nové generace$n$),
    (4,  'web.kontakt.outro.body1', 'phrase', $o$půjčovnu motorek na Vysočině$o$, $n$motopůjčovnu nové generace$n$),
    (5,  'web.kontakt.outro.body2', 'phrase', $o$Jsme největší půjčovna motorek na Vysočině</strong> a jedna z největších v ČR.$o$,
      $n$Jsme motopůjčovna nové generace</strong> a jedna z největších půjčoven motorek v ČR.$n$),
    (6,  'web.kontakt.seo', 'phrase', $o$moderní půjčovna motorek na Vysočině$o$, $n$motopůjčovna nové generace$n$),
    (7,  'web.kontakt.seo.description', 'phrase', $o$moderní půjčovna motorek na Vysočině$o$, $n$motopůjčovna nové generace$n$),
    (8,  'web.layout.rezervace.description', 'phrase', $o$Online rezervace motorky na Vysočině.$o$,
      $n$Online rezervace motorky v motopůjčovně nové generace MotoGo24.$n$),
    (9,  'web.layout.rezervace.keywords', 'phrase', $o$pronájem motorky Vysočina$o$, $n$pronájem motorky, motopůjčovna$n$),
    (10, 'web.layout.voucher.pageTitle', 'full', $o$Půjčovna motorek Vysočina - Koupit dárkový poukaz$o$,
      $n$Koupit dárkový poukaz | Motopůjčovna MotoGo24$n$),
    (11, 'web.pujcovna.h1', 'full', $o$Půjčovna motorek na Vysočině$o$, $n$Motopůjčovna nové generace MotoGo24$n$),
    (12, 'web.pujcovna.intro.h1', 'full', $o$Půjčovna motorek na Vysočině$o$, $n$Motopůjčovna nové generace MotoGo24$n$),
    (13, 'web.pujcovna.ben.bottom', 'phrase', $o$půjčovnu motorek na Vysočině$o$, $n$motopůjčovnu nové generace$n$),
    (14, 'web.pujcovna.benefits.closing', 'phrase', $o$půjčovnu motorek na Vysočině$o$, $n$motopůjčovnu nové generace$n$),
    (15, 'web.pujcovna.cta.text', 'phrase', $o$půjčovna motorek na Vysočině$o$, $n$motopůjčovna nové generace$n$),
    (16, 'web.pujcovna.intro', 'phrase', $o$<b>MotoGo24 - půjčovna motorek v Pelhřimově&nbsp;</b> na Vysočině - nabízí$o$,
      $n$<b>MotoGo24 – motopůjčovna nové generace</b> s pobočkami u Pelhřimova a u Brna – nabízí$n$),
    (17, 'web.pujcovna.intro.body', 'phrase', $o$<b>MotoGo24 - půjčovna motorek v Pelhřimově&nbsp;</b> na Vysočině - nabízí$o$,
      $n$<b>MotoGo24 – motopůjčovna nové generace</b> s pobočkami u Pelhřimova a u Brna – nabízí$n$),
    (18, 'web.pujcovna.process.title', 'full', $o$Jak probíhá půjčení motorky na Vysočině$o$, $n$Jak probíhá půjčení motorky$n$),
    (19, 'web.pujcovna.seo.description', 'phrase', $o$Motopůjčovna a půjčovna motorek Motogo24 na Vysočině.$o$,
      $n$MotoGo24 – motopůjčovna nové generace a půjčovna motorek.$n$),
    (20, 'web.pujcovna.seo.keywords', 'phrase', $o$motopůjčovna Vysočina$o$, $n$motopůjčovna nové generace$n$),
    (21, 'web.pujcovna.seo.keywords', 'phrase', $o$půjčovna motorek Vysočina$o$, $n$půjčovna motorek Česko$n$),
    (22, 'web.pujcovna.seo.title', 'full', $o$Motopůjčovna na Vysočině – o naší půjčovně motorek | MotoGo24$o$,
      $n$Motopůjčovna nové generace – o naší půjčovně motorek | MotoGo24$n$),
    (23, 'web.katalog.outro.body1', 'phrase', $o$Jsme jediná oficiální půjčovna motorek na Vysočině s dětskými motorkami.$o$,
      $n$Jsme motopůjčovna nové generace, která půjčuje i dětské motorky.$n$)
    ) AS x(ord, key, how, old, new)
    ORDER BY ord
  LOOP
    UPDATE public.cms_variables
       SET value = to_jsonb(CASE WHEN r.how = 'phrase' THEN replace(value #>> '{}', r.old, r.new) ELSE r.new END),
           updated_at = now()
     WHERE key = r.key AND jsonb_typeof(value) = 'string'
       AND CASE WHEN r.how = 'phrase' THEN strpos(value #>> '{}', r.old) > 0 AND strpos(value #>> '{}', r.new) = 0
                ELSE value #>> '{}' = r.old END;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN
      n_upd := n_upd + n;
      v_keys := array_append(v_keys, r.key);
    ELSE
      SELECT value #>> '{}' INTO v_cur FROM public.cms_variables WHERE key = r.key;
      IF NOT FOUND THEN
        n_skip := n_skip + 1;
        RAISE NOTICE 'nove_generace: % PŘESKOČENO – klíč v cms_variables neexistuje', r.key;
      ELSIF (CASE WHEN r.how = 'phrase' THEN strpos(coalesce(v_cur, ''), r.new) > 0 ELSE v_cur = r.new END) THEN
        n_done := n_done + 1;
        v_keys := array_append(v_keys, r.key);
      ELSE
        n_skip := n_skip + 1;
        RAISE NOTICE 'nove_generace: % [%] PŘESKOČENO – text ve Velínu mezitím změněn: %', r.key, r.how, left(coalesce(v_cur, '∅'), 160);
      END IF;
    END IF;
  END LOOP;
  RAISE NOTICE 'nove_generace: A) české texty změněno %, už hotovo %, přeskočeno %', n_upd, n_done, n_skip;

  -- ---------------------------------------------------------------- B) zastaralé překlady v cms_variables
  -- Jazyk se z řádku odstraní, když jeho překlad zmiňuje kraj a zároveň (česká předloha kraj nezmiňuje
  -- NEBO jde o text přepsaný v části A). Překlady vět, kde je kraj fakt i v češtině, zůstávají.
  UPDATE public.cms_variables c
     SET translations = (
           SELECT coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
             FROM jsonb_each(c.translations) AS e
            WHERE e.value::text !~ c_reg),
         updated_at = now()
   WHERE c.key LIKE 'web.%'
     AND jsonb_typeof(c.translations) = 'object'
     AND c.translations::text ~ c_reg
     AND (c.key = ANY (v_keys) OR coalesce(c.value #>> '{}', c.value::text) !~ c_reg);
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'nove_generace: B) cms_variables – regionální překlady odstraněny u % řádků', n;

  -- Úvodní odstavec úvodní stránky: česky už „na Vysočině, u Brna nebo s přistavením kamkoli v Česku“,
  -- starý překlad zná v první větě jen kraj („Rent a motorcycle in Vysočina…“) → pozná se podle toho,
  -- že na začátku textu chybí Brno (dál v textu je Brno i ve starém znění).
  UPDATE public.cms_variables c
     SET translations = (
           SELECT coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
             FROM jsonb_each(c.translations) AS e
            WHERE e.value::text !~ c_reg OR left(e.value::text, 300) ~ 'Brn|Брн'),
         updated_at = now()
   WHERE c.key = 'web.home.intro'
     AND jsonb_typeof(c.translations) = 'object'
     AND EXISTS (SELECT 1 FROM jsonb_each(c.translations) AS e
                  WHERE e.value::text ~ c_reg AND left(e.value::text, 300) !~ 'Brn|Брн');
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'nove_generace: B) web.home.intro – starý překlad odstraněn u % řádku', n;

  -- ---------------------------------------------------------------- C) pages_overlay (celé stránky)
  n_upd := 0;
  FOR r IN
    SELECT * FROM (VALUES
      ('home', '{h1}'), ('home', '{cta,text}'), ('home', '{seo,title}'), ('home', '{seo,keywords}'),
      ('home', '{seo,description}'), ('home', '{hero,alt}'), ('home', '{hero,body}'), ('home', '{hero,eyebrow}'),
      ('home', '{intro}'), ('home', '{process,title}'), ('home', '{motos_section,intro}'), ('home', '{motos_section,title}'),
      ('jak_pujcit', '{seo,keywords}'), ('jak_pujcit', '{intro}'),
      ('kontakt', '{seo,title}'), ('kontakt', '{seo,keywords}'), ('kontakt', '{seo_text,body}'), ('kontakt', '{seo_text,title}'),
      ('poukazy', '{cta,text}'), ('poukazy', '{cta,title}'), ('poukazy', '{seo,title}'), ('poukazy', '{intro_left}'),
      ('pujcovna', '{cta,text}'), ('pujcovna', '{seo,title}'), ('pujcovna', '{seo,keywords}'), ('pujcovna', '{seo,description}'),
      ('pujcovna', '{intro,h1}'), ('pujcovna', '{intro,body}'), ('pujcovna', '{process,title}'), ('pujcovna', '{benefits,closing}')
    ) AS x(page, path)
  LOOP
    UPDATE public.app_settings s
       SET value = s.value #- r.path::text[]
     WHERE s.key IN (SELECT 'pages_overlay.' || r.page || '.' || l
                       FROM unnest(ARRAY['en', 'de', 'es', 'fr', 'nl', 'pl', 'uk']) AS l)
       AND jsonb_typeof(s.value) = 'object'
       AND jsonb_typeof(s.value #> r.path::text[]) = 'string'
       AND (s.value #>> r.path::text[]) ~ c_reg;
    GET DIAGNOSTICS n = ROW_COUNT;
    n_upd := n_upd + n;
  END LOOP;
  RAISE NOTICE 'nove_generace: C) pages_overlay – odstraněno % regionálních textů', n_upd;
END $$;
