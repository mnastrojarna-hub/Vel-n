-- Testovací zákazníci (auth.users + profiles). E-maily @example.com, telefony z vyhrazeného testovacího rozsahu.
set session_replication_role = replica;

with c(name, full_name, lang, lic, verified, note) as (values
 ('upcoming',     'Jana Nováková',     'cs', '{A}',  true,  'zaplacená nadcházející rezervace, Mezná, karta'),
 ('qr',           'Petr Svoboda',      'cs', '{A}',  true,  'nezaplacená rezervace, zvolen QR / převod (VS)'),
 ('crypto',       'Tomáš Dvořák',      'cs', '{A}',  true,  'nezaplacená rezervace, čeká krypto platba (BTC)'),
 ('active_ss',    'Martin Černý',      'cs', '{A}',  true,  'aktivní výpůjčka Velké Němčice, uprostřed'),
 ('pickup_today', 'Eva Malá',          'cs', '{A2}', true,  'dnes vyzvednutí Němčice, sleva od 12:00, nepřevzato'),
 ('lastday',      'Karel Veselý',      'cs', '{A}',  true,  'aktivní výpůjčka Němčice, dnes poslední den'),
 ('completed',    'Lucie Králová',     'cs', '{A}',  true,  'dokončené výpůjčky; faktura dřívějšího provozovatele'),
 ('gear',         'Ondřej Marek',      'cs', '{}',   true,  'výpůjčka jen výbavy, Mezná, zaplaceno'),
 ('gear_ss',      'Barbora Šimková',   'cs', '{}',   true,  'výpůjčka jen výbavy, Němčice (samoobsluha)'),
 ('sub_std',      'Pavel Horák',       'cs', '{A}',  true,  'předplatitel STANDARD, ročně převodem, nadcházející výpůjčka'),
 ('sub_debt',     'Roman Beneš',       'cs', '{A}',  true,  'předplatitel START, měsíčně kartou, dluh — kódy zadržené'),
 ('sub_new',      'Alena Jelínková',   'cs', '{A}',  true,  'předplatitelka PREMIUM, ročně kryptem, koupeno včera'),
 ('sos',          'Jiří Kučera',       'cs', '{A}',  true,  'aktivní výpůjčka Mezná, SOS porucha, náhradní motorka'),
 ('swap',         'Michal Procházka',  'cs', '{A}',  true,  'výměna motorky uprostřed rezervace (navazující část)'),
 ('none',         'Zuzana Nová',       'cs', '{B}',  false, 'přihlášená bez rezervací'),
 ('tester',       'Filip Tester',      'cs', '{A}',  true,  'tester předplatného, bez předplatného'),
 ('german',       'Hans Müller',       'de', '{A}',  true,  'německy mluvící, nadcházející Němčice'),
 ('refund',       'Simona Pokorná',    'cs', '{A}',  true,  'zrušená rezervace — krypto vratka čeká na adresu'),
 ('unpaid',       'Daniel Kříž',       'cs', '{A}',  false, 'nedokončená nezaplacená rezervace, chybí doklady')
), ins as (
  insert into auth.users(id, aud, role, email, is_sso_user, is_anonymous)
  select agent_fx.id('u_' || name), 'authenticated', 'authenticated', name || '.agent-test@example.com', false, false from c
  on conflict (id) do nothing returning 1
), reg as (
  insert into agent_fx.users(name, id, email, note)
  select name, agent_fx.id('u_' || name), name || '.agent-test@example.com', note from c
  on conflict (name) do update set note = excluded.note returning 1
)
insert into profiles(id, email, full_name, phone, license_group, date_of_birth, street, city, zip, country, language,
  docs_verified_at, docs_verification_status, id_verified_at, id_verified_until, license_verified_at, license_verified_until,
  license_number, license_expiry, id_number, registration_source)
select agent_fx.id('u_' || name), name || '.agent-test@example.com', full_name,
  '+420 601 555 ' || lpad((row_number() over (order by name))::text, 3, '0'),
  lic::license_group[], date '1988-05-14', 'Testovací 1', case when lang = 'de' then 'München' else 'Brno' end, '602 00',
  case when lang = 'de' then 'DE' else 'CZ' end, lang,
  case when verified then now() - interval '30 days' end, case when verified then 'verified' end,
  case when verified then now() - interval '30 days' end, case when verified then date '2031-01-01' end,
  case when verified and lic <> '{}' then now() - interval '30 days' end, case when verified and lic <> '{}' then date '2031-01-01' end,
  case when verified and lic <> '{}' then 'EK000000' end, case when verified and lic <> '{}' then '2031-01-01' end,
  case when verified then '000000000' end, 'app'
from c;

insert into subscription_testers(user_id, note) values (agent_fx.id('u_tester'), 'fixture') on conflict do nothing;

-- nahrané doklady (OP líc + rub, ŘP líc + rub) u ověřených zákazníků — jen řádky evidence, žádné soubory
insert into storage.buckets(id, name) values ('documents', 'documents') on conflict do nothing;
with docs as (
  select u.id, t.type, s.side, u.id::text || '/' || t.type || '_' || s.side || '_fixture.jpg' as path
  from agent_fx.users u join profiles p on p.id = u.id and p.docs_verified_at is not null,
       (values ('id_card'), ('drivers_license')) t(type), (values ('front'), ('back')) s(side)
  where t.type = 'id_card' or p.license_group <> '{}'
), o as (
  insert into storage.objects(id, bucket_id, name) select agent_fx.id('obj_' || path), 'documents', path from docs on conflict do nothing returning 1
)
insert into documents(id, user_id, type, file_path, file_name, metadata)
select agent_fx.id('doc_' || path), id, type, path, type || '_' || side || '.jpg', jsonb_build_object('side', side) from docs;
