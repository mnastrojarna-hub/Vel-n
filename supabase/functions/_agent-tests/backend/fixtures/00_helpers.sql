-- MotoGo24 — testy AI agentů: pomocné schéma fixtures (jen lokální testovací DB).
-- Deterministická ID: agent_fx.id('nazev') → stejné UUID při každém sestavení.
-- Data jsou relativní k dnešku (agent_fx.d(n) = dnes + n dní), šablona se proto staví před každým během.
create schema if not exists agent_fx;
create or replace function agent_fx.id(p text) returns uuid language sql immutable as
$$ select md5('motogo24-agent-tests:' || p)::uuid $$;
create or replace function agent_fx.d(n int) returns date language sql stable as
$$ select ((now() at time zone 'Europe/Prague')::date + n) $$;
-- začátek / konec dne v Praze jako timestamptz
create or replace function agent_fx.ts(n int, t time default '00:00') returns timestamptz language sql stable as
$$ select ((agent_fx.d(n) + t) at time zone 'Europe/Prague') $$;
create or replace function agent_fx.num(p uuid) returns text language sql immutable as
$$ select '#' || upper(right(p::text, 8)) $$;
create table if not exists agent_fx.meta (key text primary key, value text not null);
insert into agent_fx.meta values ('built_on', agent_fx.d(0)::text)
  on conflict (key) do update set value = excluded.value;
-- testovací uživatelé: název fixture → id (gateway podle toho vydává /auth/v1/user)
create table if not exists agent_fx.users (name text primary key, id uuid not null, email text not null, note text);
grant usage on schema agent_fx to anon, authenticated, service_role;
grant select on all tables in schema agent_fx to service_role;
