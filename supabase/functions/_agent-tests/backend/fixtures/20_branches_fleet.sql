-- Pobočky (Mezná obslužná, Velké Němčice samoobslužná s bránou), kóje, flotila, výbava, ceníky.
set session_replication_role = replica;

insert into branches(id, name, address, city, zip, phone, email, type, is_open, active, branch_code, gps_lat, gps_lng, notes) values
 (agent_fx.id('br_mezna'), 'Mezná', 'Mezná 9', 'Pelhřimov', '393 01', '+420 774 256 271', 'info@motogo24.cz', 'obslužná', true, true, 'MEZ', 49.4335, 15.2740, null),
 (agent_fx.id('br_nemcice'), 'Velké Němčice', 'Brněnská 555', 'Velké Němčice', '691 63', '+420 774 256 271', 'info@motogo24.cz', 'samoobslužná', true, true, 'VNE', 48.9919, 16.6722, null);

-- brána + kóje: 1–7 motorky, dveře 8 = šatna
insert into branch_gate_access(branch_id, lockbox_code, is_active, note) values (agent_fx.id('br_nemcice'), '5830', true, 'fixture');
insert into branch_doors(id, branch_id, door_kind, box_number, label, sort_order)
select agent_fx.id('door_' || n), agent_fx.id('br_nemcice'), case when n = 8 then 'accessories' else 'motorcycle' end, n,
       case when n = 8 then 'Šatna' else 'Kóje ' || n end, n from generate_series(1, 8) n;

-- zavírací období: jen Mezná, D+20 … D+33 (Němčice bez uzavírky)
insert into branch_closures(id, branch_id, closed_from, closed_to, reason) values
 (agent_fx.id('closure_mezna'), agent_fx.id('br_mezna'), agent_fx.d(20), agent_fx.d(33), 'Zimní uzavírka (fixture)');

insert into motorcycles(id, branch_id, brand, model, category, license_required, license_groups, power_kw, power_hp, engine_cc, weight_kg,
  price_weekday, price_weekend, price_mon, price_tue, price_wed, price_thu, price_fri, price_sat, price_sun,
  status, box_number, year, spz, deposit_amount, min_rental_days, max_rental_days, is_trailer, sort_order, description) values
 (agent_fx.id('m_f900gs'),  agent_fx.id('br_nemcice'), 'BMW', 'F 900 GS', 'cestovni', 'A', '{A}', 77, 105, 895, 219, 2600, 2900, 2600, 2600, 2600, 2600, 2900, 2900, 2900, 'active', 1, 2025, '1TS 0001', 0, 1, 30, false, 10, 'Cestovní enduro.'),
 (agent_fx.id('m_tenere'),  agent_fx.id('br_nemcice'), 'Yamaha', 'Ténéré 700', 'cestovni', 'A', '{A}', 54, 73, 689, 205, 2400, 2700, 2400, 2400, 2400, 2400, 2700, 2700, 2700, 'active', 2, 2025, '1TS 0002', 0, 1, 30, false, 20, 'Adventure.'),
 (agent_fx.id('m_cb500x'),  agent_fx.id('br_nemcice'), 'Honda', 'CB500X', 'cestovni', 'A2', '{A2,A}', 35, 47, 471, 199, 1800, 2100, 1800, 1800, 1800, 1800, 2100, 2100, 2100, 'active', 3, 2024, '1TS 0003', 0, 1, 30, false, 30, 'Pro A2.'),
 (agent_fx.id('m_pcx125'),  agent_fx.id('br_nemcice'), 'Honda', 'PCX 125', 'skutr', 'A1', '{A1,A2,A}', 9, 12, 125, 130, 900, 1100, 900, 900, 900, 900, 1100, 1100, 1100, 'active', 4, 2025, '1TS 0004', 0, 1, 30, false, 40, 'Skútr 125.'),
 (agent_fx.id('m_tiger'),   agent_fx.id('br_nemcice'), 'Triumph', 'Tiger 900', 'cestovni', 'A', '{A}', 70, 95, 888, 222, 2700, 3000, 2700, 2700, 2700, 2700, 3000, 3000, 3000, 'active', 5, 2025, '1TS 0005', 0, 1, 30, false, 50, 'Cestovní.'),
 (agent_fx.id('m_scrambler'), agent_fx.id('br_nemcice'), 'Ducati', 'Scrambler Icon', 'naked', 'A', '{A}', 54, 73, 803, 185, 2300, 2600, 2300, 2300, 2300, 2300, 2600, 2600, 2600, 'active', 6, 2025, '1TS 0012', 0, 1, 30, false, 54, 'Naked.'),
 (agent_fx.id('m_versys'),  agent_fx.id('br_nemcice'), 'Kawasaki', 'Versys 650', 'cestovni', 'A', '{A}', 49, 67, 649, 219, 2200, 2500, 2200, 2200, 2200, 2200, 2500, 2500, 2500, 'active', 7, 2025, '1TS 0013', 0, 1, 30, false, 56, 'Cestovní.'),
 (agent_fx.id('m_z900'),    agent_fx.id('br_mezna'),   'Kawasaki', 'Z900', 'naked', 'A', '{A}', 92, 125, 948, 212, 2500, 2800, 2500, 2500, 2500, 2500, 2800, 2800, 2800, 'active', null, 2025, '1TS 0006', 0, 1, 30, false, 60, 'Naked.'),
 (agent_fx.id('m_vstrom'),  agent_fx.id('br_mezna'),   'Suzuki', 'V-Strom 650', 'cestovni', 'A', '{A}', 52, 71, 645, 213, 2200, 2500, 2200, 2200, 2200, 2200, 2500, 2500, 2500, 'active', null, 2024, '1TS 0007', 0, 1, 30, false, 70, 'Cestovní.'),
 (agent_fx.id('m_ktm390'),  agent_fx.id('br_mezna'),   'KTM', '390 Adventure', 'cestovni', 'A2', '{A2,A}', 32, 44, 373, 172, 1700, 2000, 1700, 1700, 1700, 1700, 2000, 2000, 2000, 'active', null, 2024, '1TS 0008', 0, 1, 30, false, 80, 'Pro A2.'),
 (agent_fx.id('m_pw50'),    agent_fx.id('br_mezna'),   'Yamaha', 'PW50', 'detske', 'N', '{N}', 2, 3, 49, 41, 700, 800, 700, 700, 700, 700, 800, 800, 800, 'active', null, 2023, null, 0, 1, 14, false, 90, 'Dětská motorka — jen mimo veřejné komunikace.'),
 (agent_fx.id('m_mt07'),    agent_fx.id('br_mezna'),   'Yamaha', 'MT-07', 'naked', 'A', '{A}', 54, 73, 689, 184, 2300, 2600, 2300, 2300, 2300, 2300, 2600, 2600, 2600, 'maintenance', null, 2024, '1TS 0010', 0, 1, 30, false, 100, 'V servisu.'),
 (agent_fx.id('m_trailer'), agent_fx.id('br_mezna'),   'Agados', 'Přívěsný vozík na motorku', 'vozik', 'B', '{B}', 0, 0, 0, 180, 500, 500, 500, 500, 500, 500, 500, 500, 500, 'active', null, 2023, '1TS 0011', 0, 1, 30, true, 110, 'Vozík jako doplněk — jen obslužná pobočka.');

insert into accessory_types(key, label, sizes, price_czk, pricing_unit, audience, sort_order) values
 ('helmet', 'Helma', '{XS,S,M,L,XL,2XL,3XL}', 0, 'free', 'adult', 10), ('jacket', 'Bunda', '{S,M,L,XL,2XL,3XL,4XL}', 0, 'free', 'adult', 20),
 ('pants', 'Kalhoty', '{S,M,L,XL,2XL,3XL,4XL}', 0, 'free', 'adult', 30), ('boots', 'Boty', '{38,39,40,41,42,43,44,45,46,47}', 0, 'free', 'adult', 40),
 ('gloves', 'Rukavice', '{S,M,L,XL,2XL}', 0, 'free', 'adult', 50), ('balaclava', 'Kukla', '{UNI}', 0, 'free', 'adult', 60)
on conflict (key) do nothing;

insert into branch_accessories(branch_id, type, size, quantity)
select b, t.key, s, 4 from (values (agent_fx.id('br_mezna')), (agent_fx.id('br_nemcice'))) br(b),
       accessory_types t, unnest(t.sizes) s
on conflict do nothing;

insert into extras_catalog(id, name, category, price_per_day, branch_id, available) values
 (agent_fx.id('ex_kufr'), 'Sada bočních kufrů', 'zavazadla', 200, null, 5),
 (agent_fx.id('ex_navi'), 'Navigace', 'navigace', 150, null, 5),
 (agent_fx.id('ex_passenger'), 'Výbava pro spolujezdce', 'ochranné', 400, null, 5);

-- ceník výpůjčky jen výbavy (Kč / den); komplet = levnější sada
insert into gear_rental_prices(key, kind, label, includes, sizes, price_per_day, sort_order) values
 ('helmet', 'item', 'Helma', '{}', '{XS,S,M,L,XL,2XL,3XL}', 250, 10),
 ('jacket', 'item', 'Bunda', '{}', '{S,M,L,XL,2XL,3XL,4XL}', 300, 20),
 ('pants', 'item', 'Kalhoty', '{}', '{S,M,L,XL,2XL,3XL,4XL}', 250, 30),
 ('boots', 'item', 'Boty', '{}', '{38,39,40,41,42,43,44,45,46,47}', 200, 40),
 ('gloves', 'item', 'Rukavice', '{}', '{S,M,L,XL,2XL}', 100, 50),
 ('komplet', 'set', 'Komplet', '{helmet,jacket,pants,boots,gloves}', '{}', 890, 5)
on conflict (key) do update set price_per_day = excluded.price_per_day, is_active = true;
