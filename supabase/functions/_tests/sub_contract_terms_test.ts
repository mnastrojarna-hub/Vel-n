// Smlouva o předplatném — lhůty a počty z Velína jako proměnné (2026-12-17, sql-navrhy/20261217b_sub_contract_template_vars.sql).
// Hlídá: (1) vestavěný text v edge = šablona a39 po úpravě návrhem 20261217b (žádný rozjezd edge ↔ DB),
// (2) hodnoty z _sub_cfg() se do smlouvy opravdu dostanou, (3) bez nastavení platí výchozí hodnoty = dosavadní text,
// (4) zákazník má ve smlouvě stejné osobní údaje jako v nájemní smlouvě, (5) žádná sezóna / sezónní uzavírka.
import { AMENDMENT_HTML, BUILTIN_CONTRACT_HTML, contractVars, fillContract } from '../_shared/subscription/contract.ts'
import { renewalNoticeLabel, termVars, timesCs } from '../_shared/subscription/contract-terms.ts'

const eq = (a: unknown, b: unknown, m = '') => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}\n  dostal: ${JSON.stringify(a)}\n  čekal:  ${JSON.stringify(b)}`)
}
const root = new URL('../../../', import.meta.url)
const between = (s: string, tag: string) => { const i = s.indexOf(tag) + tag.length; return s.slice(i, s.indexOf(tag, i)) }

Deno.test('20261217b: vestavěný text smlouvy a dodatku = šablona a39 po úpravě návrhem', async () => {
  const a39 = await Deno.readTextFile(new URL('supabase/migrations/20261215a39_sub_p17_smlouvy.sql', root))
  const draft = await Deno.readTextFile(new URL('.claude/plan-krypto-predplatne/sql-navrhy/20261217b_sub_contract_template_vars.sql', root))
  let c = between(a39, '$mgc$'), a = between(a39, '$mga$')
  const re = /\('([CA])', (\d+), \$o\$([\s\S]*?)\$o\$,\s*\$n\$([\s\S]*?)\$n\$, '([^']*)'\)/g
  let n = 0
  for (const m of draft.matchAll(re)) {
    const [, grp, , oldT, newT, label] = m
    const src = grp === 'C' ? c : a
    eq(src.split(oldT).length - 1, 1, `pasáž „${label}“ musí být v a39 právě jednou`)
    if (grp === 'C') c = c.replace(oldT, newT); else a = a.replace(oldT, newT)
    n++
  }
  eq(n >= 20, true, 'počet pasáží')
  eq(c === BUILTIN_CONTRACT_HTML, true, 'smlouva: edge ≠ šablona po 20261217b')
  eq(a === AMENDMENT_HTML, true, 'dodatek: edge ≠ šablona po 20261217b')
  eq(/\{\{\s*company_/.test(c + a), false, 'provozovatel doslova')
})

Deno.test('termVars: výchozí hodnoty = dosavadní text smlouvy', () => {
  const v = termVars(null, { delivery_base_fee: null })
  eq([v.period_months, v.pending_days, v.withdrawal_days, v.first_use_day, v.late_cancel_hours, v.switch_grace_days, v.booking_cancel_hours,
    v.dunning_suspend_day, v.dunning_reminders_label, v.dunning_accelerate_after_days, v.dunning_accelerated_due_days, v.renewal_notice_days_label,
    v.delivery_base_fee_label, v.self_service_delivery_text, v.self_service_delivery_clause, v.renewal_charge_days_label, v.switch_grace_days_label],
  ['12', '7', '14', '15', '48', '3', '24', '30', 'třikrát', '30', '15', '30 dnů a znovu 7 dnů', 'základní poplatek podle ceníku', '', '', '3 dny', '3 dny'])
  for (const s of ['sezón', 'listopad', 'březn', 'uzavírk', 'dubna', 'října']) eq((BUILTIN_CONTRACT_HTML + AMENDMENT_HTML).includes(s), false, `sezóna: „${s}“`)
})

Deno.test('termVars: změna ve Velínu se promítne do smlouvy', () => {
  const cfg = { period_months: 12, withdrawal_days: 21, late_cancel_hours: 72, self_service_delivery: true, renewal_notice_days: [14, 45, 3],
    pending_days: 5, switch_grace_days: 4, renewal_charge_days_before: 5, dunning: { reminder_days: [0, 5, 15, 25], suspend_day: 20, accelerate_day: 50, accelerated_due_days: 10, cancel_booking_hours_before: 36 } }
  const v = termVars(cfg, { delivery_base_fee: 350 })
  eq([v.withdrawal_days, v.first_use_day, v.late_cancel_hours, v.renewal_notice_days_label, v.dunning_reminders_label, v.dunning_accelerate_after_days,
    v.booking_cancel_hours, v.delivery_base_fee_label, v.self_service_delivery_text.includes('samoobslužných')],
  ['21', '22', '72', '45 dnů a znovu 14 dnů a 3 dny', 'třikrát', '30', '36', 'základní poplatek 350 Kč', true])
  eq([renewalNoticeLabel([30]), renewalNoticeLabel([]), renewalNoticeLabel([1, 2]), timesCs(1), timesCs(0), timesCs(12)],
    ['30 dnů', '30 dnů a znovu 7 dnů', '2 dny a znovu 1 den', 'jednou', 'jednou', '12krát'])

  const sub = { id: 's1', number: 'PP-2027-0001', plan_name: 'Plus', billing: 'monthly', monthly_price: 1490, price_period: 17880, max_rental_days: 4,
    pause_days: 9, max_future_bookings: 3, delivery_km_rate: 20, delivery_base_fee: 350, staffed_branches: false }
  const prof = { full_name: 'Jan Novák', date_of_birth: '1990-05-01', email: 'jan@example.com', phone: '+420 600 000 000', street: 'Dlouhá 1', city: 'Praha', zip: '110 00',
    id_number: '123456789', id_verified_until: '2031-02-03', license_number: 'EK123456', license_group: ['A2', 'B'], license_expiry: '2033-04-05' }
  const html = fillContract(BUILTIN_CONTRACT_HTML, 'monthly', contractVars(sub, prof, cfg))
  for (const s of ['Jan Novák', '1. 5. 1990', 'Dlouhá 1, Praha, 110 00', 'jan@example.com', '+420 600 000 000', 'později než 72 hodin', 'do 21 dnů ode dne jejího uzavření',
    'nejdříve 22. dnem', 'nejméně 45 dnů a znovu 14 dnů a 3 dny před koncem', 'základní poplatek 350 Kč + 20 Kč za kilometr; i ze samoobslužných poboček',
    'nejvýše 3 nadcházející Výpůjčky', 'číslo OP/pasu 123456789, platnost do 3. 2. 2031', 'číslo ŘP EK123456, skupina A2, B, platnost do 5. 4. 2033',
    'první splátku, 5 dnů před koncem Období', 'opakují ještě 4 dny', 'Předplatné lze čerpat po celý rok', 'Nadcházejících rezervací najednou', 'ze kterých je jinak Poskytovatel nenabízí.', 'ruší vždy 36 hodin', 'ani do 30 dnů od pozastavení']) {
    eq(html.includes(s), true, `ve smlouvě chybí „${s}“`)
  }
  eq([/\{\{|\}\}/.test(html), /budoucí/.test(html)], [false, false])
  const bare = fillContract(BUILTIN_CONTRACT_HTML, 'monthly', contractVars(sub, { full_name: 'Jan Novák' }, cfg))
  eq(bare.includes('datum narození —, trvalé bydliště , e‑mail , tel. ;<br>číslo OP/pasu —, platnost do —; číslo ŘP —, skupina —, platnost do —.'), true, 'prázdné doklady')
  const am = fillContract(AMENDMENT_HTML, 'monthly', contractVars(sub, prof, cfg))
  eq(am.includes('číslo ŘP EK123456, skupina A2, B, platnost do 5. 4. 2033'), true, 'dodatek: doklady')
  const off = fillContract(BUILTIN_CONTRACT_HTML, 'annual', contractVars({ ...sub, billing: 'annual', delivery_base_fee: null }, prof, { ...cfg, self_service_delivery: false }))
  eq([off.includes('samoobslužných poboček,'), off.includes('podle čl. 4.1.'), off.includes('základní poplatek podle ceníku + 20 Kč za kilometr</td>')], [false, true, true])
})
