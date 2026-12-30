-- =============================================================================
-- Návštěvnost webu: zvlášť skuteční lidé a zvlášť roboti
-- (majitel 2026-12-29: „hlavně mi přijde hrozně přepálená … toplist ukazuje úplně jiné číslo“,
--  „budeme počítat zvlášť roboty a zvlášť lidi“)
--
-- visitor_log zapisuje každé načtení stránky ze serveru — i roboty, kteří se tváří jako prohlížeč.
-- Web od 10/2026 zvlášť ukládá ověřené lidi (web_engagement: aspoň 5 sekund na stránce a skutečný
-- pohyb myší, dotyk nebo klávesa). Velín a Marketing teď počítají jen návštěvy těchto lidí.
-- Věta na webu „Právě s tebou vybírá motorku…“ (get_live_viewers) se podle majitele nemění.
-- Nic se nemaže; parametry i oprávnění dosavadních funkcí beze změny. Idempotentní. STATE 3, 6.
-- =============================================================================

-- 1) Velín: Návštěvnost webu, Přehled dne, Marketing → Výsledky, AI Copilot.
--    Lidé a roboti zvlášť: get_visitor_stats = lidé, get_robot_stats = roboti (nová), výpočet společný.
--    Nové klíče: hosts (podle domén), people_since (od kdy se lidé ověřují), by_bot (jen u robotů).
--    Dny, týdny a měsíce v grafu začínají o půlnoci českého času (dřív světového).
CREATE OR REPLACE FUNCTION public._visitor_stats(
  p_from timestamptz,
  p_to   timestamptz,
  p_host text,
  p_granularity text,
  p_robots boolean
) RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  SET statement_timeout TO '20s'
AS $$
declare
  v_result jsonb;
  v_trunc  text;
  v_tz     constant text := 'Europe/Prague';
begin
  if not is_admin() then
    raise exception 'Access denied';
  end if;

  v_trunc := case lower(coalesce(p_granularity, 'day'))
    when 'week'  then 'week'
    when 'month' then 'month'
    when 'year'  then 'year'
    else 'day'
  end;

  with people as (
    -- lidé = kdo byl na stránce aspoň 5 sekund a opravdu něco udělal (web_engagement z js/engage.js).
    -- visitor_hash se mění každý den, takže se páruje jen ve stejný den.
    select distinct visitor_hash from web_engagement
    where source = 'web' and event = 'visit'
      and day between (p_from at time zone v_tz)::date - 1 and (p_to at time zone v_tz)::date + 1
  ),
  since as (   -- od kdy se na které doméně lidé ověřují (starší dny rozdělit nejde)
    select host, min(day) as d from web_engagement
    where source = 'web' and event = 'visit' group by host
  ),
  raw as (
    select l.ts, l.host, l.visitor_hash, l.referrer_type, l.referrer_domain, l.path, l.referrer, l.device, l.country,
           null::text as bot
    from visitor_log l join since s on s.host = l.host and (l.ts at time zone v_tz)::date >= s.d
    where l.ts >= p_from and l.ts < p_to
      and (p_host is null or l.host = p_host)
      and coalesce(l.visitor_hash in (select visitor_hash from people), false) = (not p_robots)
    union all
    -- roboti umělé inteligence se představí sami a zapisují se zvlášť (doménu záznam nemá)
    select a.ts, null, coalesce(a.ip_hash, a.id::text), null, null, a.path, null, null, a.country,
           coalesce(nullif(a.bot_name, ''), 'Neznámý robot AI')
    from ai_traffic_log a
    where p_robots and p_host is null and a.source = 'crawler' and a.ts >= p_from and a.ts < p_to
  ),
  base as (
    select raw.*,
           -- lokální (Europe/Prague) hodina 0–23 a den v týdnu 1=Po … 7=Ne
           extract(hour  from ts at time zone v_tz)::int  as loc_hour,
           extract(isodow from ts at time zone v_tz)::int as loc_dow
    from raw
  )
  select jsonb_build_object(
    'total_views',     (select count(*) from base),
    'unique_visitors', (select count(distinct visitor_hash) from base),

    -- domény podle návštěvníků; since = od kdy se na doméně lidé ověřují
    'hosts', (select coalesce(jsonb_agg(jsonb_build_object('host', h, 'views', c, 'visitors', uv,
          'since', (select min(e.day) from web_engagement e where e.source = 'web' and e.event = 'visit' and e.host = h)) order by uv desc, c desc), '[]'::jsonb) from (
        select coalesce(nullif(host, ''), '(neznámá)') h, count(*) c, count(distinct visitor_hash) uv
        from base where bot is null group by 1 order by 3 desc limit 50) t),

    -- jen u robotů: kdo se představil (AI) a kolik jich předstíralo prohlížeč
    'by_bot', (select coalesce(jsonb_agg(jsonb_build_object('name', n, 'views', c, 'visitors', uv) order by c desc), '[]'::jsonb) from (
        select bot n, count(*) c, count(distinct visitor_hash) uv
        from base where p_robots group by 1 order by 2 desc limit 30) t),

    'people_since', (select min(day) from web_engagement
        where source = 'web' and event = 'visit' and (p_host is null or host = p_host)),

    'by_host', (select coalesce(jsonb_object_agg(h, c), '{}'::jsonb) from (
        select coalesce(nullif(host, ''), '(neznámá)') h, count(*) c
        from base group by 1 order by c desc limit 50) t),

    'by_referrer_type', (select coalesce(jsonb_object_agg(rt, c), '{}'::jsonb) from (
        select coalesce(nullif(referrer_type, ''), 'direct') rt, count(*) c
        from base group by 1) t),

    'by_referrer_domain', (select coalesce(jsonb_agg(jsonb_build_object('name', d, 'count', c) order by c desc), '[]'::jsonb) from (
        select coalesce(nullif(referrer_domain, ''), '(přímý vstup)') d, count(*) c
        from base
        where coalesce(referrer_type, 'direct') <> 'internal'
        group by 1 order by c desc limit 30) t),

    'top_paths', (select coalesce(jsonb_agg(jsonb_build_object('path', p, 'count', c) order by c desc), '[]'::jsonb) from (
        select coalesce(path, '/') p, count(*) c
        from base group by 1 order by c desc limit 30) t),

    'top_referrers', (select coalesce(jsonb_agg(jsonb_build_object('referrer', r, 'count', c) order by c desc), '[]'::jsonb) from (
        select referrer r, count(*) c
        from base where referrer is not null and referrer <> ''
        group by 1 order by c desc limit 30) t),

    'by_device', (select coalesce(jsonb_object_agg(dev, c), '{}'::jsonb) from (
        select coalesce(nullif(device, ''), 'unknown') dev, count(*) c
        from base group by 1) t),

    'by_country', (select coalesce(jsonb_agg(jsonb_build_object('name', co, 'count', c) order by c desc), '[]'::jsonb) from (
        select country co, count(*) c
        from base where country is not null and country <> ''
        group by 1 order by c desc limit 30) t),

    'timeline', (select coalesce(jsonb_agg(jsonb_build_object('bucket', b, 'views', v, 'visitors', uv) order by b), '[]'::jsonb) from (
        select date_trunc(v_trunc, ts at time zone v_tz) b, count(*) v, count(distinct visitor_hash) uv
        from base group by 1 order by 1) t),

    -- vytíženost po hodinách (napříč všemi dny rozsahu), lokální čas
    'by_hour', (select coalesce(jsonb_agg(jsonb_build_object('hour', h, 'views', v, 'visitors', uv) order by h), '[]'::jsonb) from (
        select loc_hour h, count(*) v, count(distinct visitor_hash) uv
        from base group by 1 order by 1) t),

    -- vytíženost po dnech v týdnu (1=Po … 7=Ne)
    'by_dow', (select coalesce(jsonb_agg(jsonb_build_object('dow', d, 'views', v, 'visitors', uv) order by d), '[]'::jsonb) from (
        select loc_dow d, count(*) v, count(distinct visitor_hash) uv
        from base group by 1 order by 1) t),

    -- heatmapa den × hodina (jen buňky s daty; nuly dopočte frontend)
    'by_dow_hour', (select coalesce(jsonb_agg(jsonb_build_object('dow', d, 'hour', h, 'views', v) order by d, h), '[]'::jsonb) from (
        select loc_dow d, loc_hour h, count(*) v
        from base group by 1, 2 order by 1, 2) t)
  ) into v_result;

  return v_result;
end;
$$;
REVOKE ALL ON FUNCTION public._visitor_stats(timestamptz, timestamptz, text, text, boolean) FROM PUBLIC, anon, authenticated;

-- Lidé (název i parametry beze změny — volá Velín a AI Copilot).
CREATE OR REPLACE FUNCTION public.get_visitor_stats(
  p_from timestamptz, p_to timestamptz, p_host text DEFAULT NULL, p_granularity text DEFAULT 'day'
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' SET statement_timeout TO '20s' AS $$
begin
  if not is_admin() then raise exception 'Access denied'; end if;
  return _visitor_stats(p_from, p_to, p_host, p_granularity, false);
end;
$$;

-- Roboti: tváří se jako prohlížeč, ale nikdo nic neudělal (i ten, kdo do 5 sekund odešel), + roboti AI.
CREATE OR REPLACE FUNCTION public.get_robot_stats(
  p_from timestamptz, p_to timestamptz, p_host text DEFAULT NULL, p_granularity text DEFAULT 'day'
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' SET statement_timeout TO '20s' AS $$
begin
  if not is_admin() then raise exception 'Access denied'; end if;
  return _visitor_stats(p_from, p_to, p_host, p_granularity, true);
end;
$$;
REVOKE ALL ON FUNCTION public.get_robot_stats(timestamptz, timestamptz, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_robot_stats(timestamptz, timestamptz, text, text) TO authenticated, service_role;

-- 2) Marketing: denní čísla (návštěvníci podle zdroje). Rezervace, tržby a reklama beze změny.
--    Tělo se bere z živé databáze a mění se jen část s návštěvami (rezervace drží 20270106c);
--    nenajde-li se přesně, nic se neprovede.
DO $do$
DECLARE
  d text; x record;
BEGIN
  d := pg_get_functiondef('public.mkt_day_summary(date, date)'::regprocedure);
  IF position('web_engagement' IN d) > 0 THEN RETURN; END IF;   -- už upraveno
  FOR x IN SELECT * FROM (VALUES
    (E'  v0 AS (\n', $q$  since AS (SELECT min(day) AS d FROM web_engagement WHERE source = 'web' AND event = 'visit'),
  people AS (
    SELECT DISTINCT visitor_hash FROM web_engagement
     WHERE source = 'web' AND event = 'visit' AND day BETWEEN p_from - 1 AND p_to + 1),
  v0 AS (
$q$),
    ($q$AND ts <  ((p_to + 1)::timestamp AT TIME ZONE 'Europe/Prague')),$q$, $q$AND ts <  ((p_to + 1)::timestamp AT TIME ZONE 'Europe/Prague')
       -- od spuštění ověřování jen skuteční lidé; starší dny beze změny
       AND ((ts AT TIME ZONE 'Europe/Prague')::date < COALESCE((SELECT since.d FROM since), 'infinity'::date)
            OR visitor_hash IN (SELECT visitor_hash FROM people))),$q$)
  ) v(a, b) LOOP
    IF (length(d) - length(replace(d, x.a, ''))) / length(x.a) <> 1 THEN
      RAISE EXCEPTION 'mkt_day_summary má jiné tělo, než se čekalo („%“) — nic se nemění', x.a;
    END IF;
    d := replace(d, x.a, x.b);
  END LOOP;
  EXECUTE d;
END $do$;

-- Už uložené dny přepočítat (jen návštěvníci, jen od spuštění ověřování).
DO $$
DECLARE d date;
BEGIN
  SELECT min(day) INTO d FROM web_engagement WHERE source = 'web' AND event = 'visit';
  WHILE d IS NOT NULL AND d <= (now() AT TIME ZONE 'Europe/Prague')::date LOOP
    UPDATE mkt_daily_facts f SET visits = s.visits, visits_by = s.visits_by
      FROM mkt_day_summary(d, d + 13) s
     WHERE f.day = s.day AND (f.visits, f.visits_by) IS DISTINCT FROM (s.visits, s.visits_by);
    d := d + 14;
  END LOOP;
END $$;
