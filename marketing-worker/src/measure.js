// Úloha „measure“ (jednou denně z plánovače): počasí (Open-Meteo, zdarma, bez klíče), denní čísla
// z rezervací / návštěv / reklamy (SQL mkt_day_summary) a očekávaná úroveň každého dne.
// Vše zůstává v naší databázi — nikam ven se neposílá nic o zákaznících.
import { sb, must, http, pragueDay, addDays } from './db.js'
import { expectedFor } from './baseline.js'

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

export async function measure(_job, settings) {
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
  return { result: out }
}
