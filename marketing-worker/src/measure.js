// Úloha „measure“ (jednou denně z plánovače): počasí (Open-Meteo, zdarma, bez klíče), denní čísla
// z rezervací / návštěv / reklamy (SQL mkt_day_summary) a očekávaná úroveň každého dne.
// Vše zůstává v naší databázi. Jediná výjimka, výchozí VYPNUTÁ: zaplacené rezervace návštěvníků, kteří přišli
// z reklamy a dali souhlas, se s částkou hlásí Google Ads (ads/conversions.js) — bez jména, e-mailu a telefonu.
import { sb, must, http, pragueDay, addDays } from './db.js'
import { expectedFor } from './baseline.js'
import { reportConversions, testConversions } from './ads/conversions.js'
import { metaSpend } from './ads/sync.js'
import { reportMetaConversions } from './ads/metaConversions.js'
import { sourcesExport } from './sourcesExport.js'
import { rampRun } from './ads/rampRun.js'

async function weather(place) {
  const lat = Number(place?.lat) || 49.3473, lon = Number(place?.lon) || 15.25
  const name = String(place?.name || 'Mezná')
  const q = new URLSearchParams({ latitude: String(lat), longitude: String(lon), timezone: 'Europe/Prague', past_days: '92', forecast_days: '16',
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,weather_code' })
  const r = await http(`https://api.open-meteo.com/v1/forecast?${q}`)
  const d = r.data?.daily
  if (!r.ok || !d?.time?.length) throw new Error(`Počasí (Open-Meteo): HTTP ${r.status} ${r.text.slice(0, 200)}`)
  const today = pragueDay()
  const rows = d.time.map((day, i) => ({ day, place: name, tmax: d.temperature_2m_max?.[i] ?? null, tmin: d.temperature_2m_min?.[i] ?? null,
    precip_mm: d.precipitation_sum?.[i] ?? null, wind_kmh: d.wind_speed_10m_max?.[i] ?? null, code: d.weather_code?.[i] ?? null,
    is_forecast: day > today, fetched_at: new Date().toISOString() }))
  must(await sb.from('mkt_weather_daily').upsert(rows, { onConflict: 'day,place' }), 'uložení počasí')
  return rows.length
}

export async function measure(job, settings) {
  if (job?.payload?.sources_export) return sourcesExport(job, settings)   // podklad k rozboru: rezervace a odkud přišly (jen čte)
  if (job?.payload?.conversions_test) return { result: { google_conversions_test: await testConversions(settings) } }
  const today = pragueDay()
  const out = {}
  try { out.weather_days = await weather(settings.measure?.weather) } catch (e) { out.weather_error = String(e.message).slice(0, 200) }

  // první běh dopočítá 14 měsíců zpětně (kvůli sezónnímu poměru), další jen posledních 35 dní
  const { count } = await sb.from('mkt_daily_facts').select('day', { count: 'exact', head: true })
  const from = addDays(today, count ? -35 : -430)
  // po 30 dnech — celé období v jednom dotazu narazí na časový limit databáze
  const rows = []
  for (let a = from; a <= today; a = addDays(a, 30)) {
    const b = addDays(a, 29)
    rows.push(...must(await sb.rpc('mkt_day_summary', { p_from: a, p_to: b < today ? b : today }), `denní čísla ${a}`))
  }
  const all = must(await sb.from('mkt_daily_facts').select('day, bookings_paid').gte('day', addDays(today, -440)).limit(1000), 'historie')
  const history = new Map(all.map((r) => [r.day, Number(r.bookings_paid || 0)]))
  for (const r of rows) history.set(r.day, Number(r.bookings_paid || 0))
  const facts = rows.map((r) => {
    const e = expectedFor(history, r.day)
    return { day: r.day, bookings: r.bookings, bookings_paid: r.bookings_paid, revenue_czk: r.revenue_czk, new_customers: r.new_customers,
      visits: r.visits, visits_by: r.visits_by, ad_cost_czk: r.ad_cost_czk, ad_clicks: r.ad_clicks,
      expected: e?.expected ?? null, expected_low: e?.low ?? null, expected_high: e?.high ?? null, computed_at: new Date().toISOString() }
  })
  for (let i = 0; i < facts.length; i += 200) must(await sb.from('mkt_daily_facts').upsert(facts.slice(i, i + 200), { onConflict: 'day' }), 'uložení denních čísel')
  out.days = facts.length
  try { const c = await reportConversions(settings); if (c) out.google_conversions = c } catch (e) { out.google_conversions_error = String(e.message).slice(0, 200) }
  try { const m = await reportMetaConversions(settings); if (m) out.meta_conversions = m } catch (e) { out.meta_conversions_error = String(e.message).replace(/\d{5,}/g, '…').slice(0, 200) }
  // denní útrata z Facebooku a Instagramu (jen čte, jen když je zapnutá ve Velínu) — ať je přehled „útrata × tržby“ každý den čerstvý
  if (settings.ads?.meta_ads?.sync === true) {
    try { out.meta_spend = await metaSpend(10) } catch (e) { out.meta_spend_error = String(e.message).replace(/\d{5,}/g, '…').slice(0, 200) }
  }
  // postupný náběh rozpočtu kampaní založených z Velínu (jen při povoleném zápisu; každý krok projde pojistkami)
  try { const r = await rampRun(settings, today); if (r) out.ramp = r } catch (e) { out.ramp_error = String(e.message).replace(/\d{5,}/g, '…').slice(0, 200) }
  return { result: out }
}
