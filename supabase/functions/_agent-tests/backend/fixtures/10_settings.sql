-- Nastavení firmy, podmínky, přepínače, krypto — výchozí stav „vše vypnuto“ (jako po nasazení).
set session_replication_role = replica;

insert into app_settings(key, value) values
('company_info', jsonb_build_object(
  'name','MotoGo24 s.r.o.','ico','29909864','dic',null,'vat_payer',false,
  'address','Mezná 9, 393 01 Mezná',
  'register','zapsaná v obchodním rejstříku vedeném Krajským soudem v Českých Budějovicích, oddíl C, vložka 36876',
  'bank_account','2303580494/2010','bank_iban','CZ8320100000002303580494','bank_name','Fio banka','bank_bic','FIOBCZPPXXX',
  'phone','+420 774 256 271','email','info@motogo24.cz','web','www.motogo24.cz','data_box','2xfihrd',
  'valid_from','2026-11-29')),
('site.policies', jsonb_build_object(
  'cancellation','Storno: 7 a více dní (168 h) před začátkem 100 %, 2–7 dní (48–168 h) 50 %, méně než 48 h 0 %. Po posunu termínu nejvýše 50 %. Lhůty se počítají od původního začátku.',
  'deposit','Kauce 0 Kč, nic neblokujeme. Spoluúčast 0 Kč (VOP čl. 7).',
  'delivery','Přistavení a odvoz jen z pobočky Mezná: základ 1 000 Kč + 40 Kč/km. Do Velkých Němčic ani z nich nepřistavujeme.',
  'foreign_travel','Výjezd do zahraničí je možný v zemích zelené karty; Ukrajina, Rusko a Bělorusko nejsou kryté.',
  'invoicing','Nájemní smlouva je vždy na fyzickou osobu (nájemce = řidič). Na doklad lze uvést firemní údaje (IČO) — na webu v rezervaci volba „Firemní údaje“. Doklady posíláme jen elektronicky.',
  'fuel','Stav paliva neřešíme; při vrácení nesmí svítit rezerva (na samoobsluze). Mytí jen na samoobslužné pobočce.',
  'late_pickup_discount','Sleva 50 % na 1. den při vyzvednutí od 12:00 a výpůjčce na 2 a více dní.',
  'vouchers','Dárkový poukaz platí 3 roky, hodnota 100–50 000 Kč.',
  'license_note','Skútr 125 ccm lze řídit se skupinou B jen s rozšířením (kód 111) — jinak A1.',
  'phone_hours','Dotazy po telefonu denně 8–17 (i o víkendu). SOS linka nonstop. AI asistent 24/7.')),
('gear_rental', '{"enabled": true, "self_service_enabled": false, "app_visible": false}'::jsonb),
('gear_stock_check', '{"gear_rental": false}'::jsonb),
('ai_kb_version', '"1"'::jsonb),
('ai_public_agent_config', '{"enabled": true, "persona_name": "Tomáš", "tone": "friendly", "max_tokens": 5000}'::jsonb),
('ai_moto_agent_config', '{"enabled": true, "max_tokens": 2048}'::jsonb)
on conflict (key) do update set value = excluded.value;

-- přepínače: vše vypnuto (profil „off“); profily on / mixed aplikuje runner
insert into feature_flags(key, enabled, description) values
 ('subscription_web', false, 'test'), ('subscription_app', false, 'test'), ('subscription_app_ios', false, 'test'),
 ('crypto_payments_web', false, 'test'), ('crypto_payments_app', false, 'test'), ('crypto_payments_app_ios', false, 'test'),
 ('eshop_visible', true, 'test'), ('eshop_visible_web', true, 'test'), ('app_v2_ui', true, 'test')
on conflict (key) do update set enabled = excluded.enabled;

-- krypto: peněženky se zjevně testovacími adresami (žádná není skutečná), kurzy čerstvé
update crypto_wallets set enabled = false;
update crypto_wallets set mode = 'static', address = 'TEST-ONLY-' || upper(asset) || '-fixture-address-000000', verified_at = now(), enabled = true
 where asset in ('btc', 'ltc', 'usdt_trc20', 'usdc_erc20');
insert into crypto_rates(asset, czk, sources, fetched_at) values
 ('btc', 2150000, '{"fixture": true}', now() + interval '10 years'), ('ltc', 2400, '{"fixture": true}', now() + interval '10 years'),
 ('dgb', 0.25, '{"fixture": true}', now() + interval '10 years'), ('usdt_trc20', 23.4, '{"fixture": true}', now() + interval '10 years'),
 ('usdt_erc20', 23.4, '{"fixture": true}', now() + interval '10 years'), ('usdc_erc20', 23.4, '{"fixture": true}', now() + interval '10 years')
on conflict (asset) do update set czk = excluded.czk, fetched_at = excluded.fetched_at;
