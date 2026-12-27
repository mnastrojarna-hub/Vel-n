// Přehled „útrata × tržby po kampaních“ — čistý výpočet bez Reactu (MktSources.jsx).
// Řádky rezervací dává RPC mkt_sources_summary (kampaň = číslo kampaně z odkazu reklamy), útratu tabulka
// mkt_ad_snapshots (Google Ads, Sklik, Facebook a Instagram). Páruje se podle čísla kampaně.
const PLATFORM_SOURCE = { google_ads: 'google', sklik: 'seznam', meta_ads: 'meta' }
const n = (v) => Number(v) || 0

/** Útrata po kampaních za období: Map(číslo kampaně → { spend, name, platform }). */
export function spendByCampaign(snaps, accounts) {
  const platformOf = Object.fromEntries((accounts || []).map(a => [a.id, a.platform]))
  const by = new Map()
  for (const s of snaps || []) {
    const id = String(s.external_id)
    const cur = by.get(id) || { spend: 0, name: '', day: '', platform: platformOf[s.account_id] || '' }
    cur.spend += n(s.cost_czk)
    if (s.name && String(s.day) >= cur.day) { cur.day = String(s.day); cur.name = s.name }
    by.set(id, cur)
  }
  return by
}

/**
 * Řádky přehledu doplněné o útratu (spend; null = řádek není placená kampaň se známou útratou).
 * Více řádků téže kampaně se sloučí do jednoho; kampaně s útratou a bez rezervace se přidají na konec.
 */
export function withSpend(rows, by) {
  const out = [], merged = new Map()
  for (const r of rows || []) {
    const id = r.campaign == null ? '' : String(r.campaign), c = id ? by.get(id) : null
    if (!c) { out.push({ ...r, spend: null }); continue }
    const m = merged.get(id)
    if (m) { m.bookings += n(r.bookings); m.paid += n(r.paid); m.revenue += n(r.revenue); continue }
    const row = { ...r, bookings: n(r.bookings), paid: n(r.paid), revenue: n(r.revenue), campaign_name: r.campaign_name || c.name, spend: c.spend }
    merged.set(id, row); out.push(row)
  }
  const rest = [...by.entries()].filter(([id, c]) => !merged.has(id) && c.spend > 0).sort((a, b) => b[1].spend - a[1].spend)
    .map(([id, c]) => ({ source: PLATFORM_SOURCE[c.platform] || 'unknown', medium: 'cpc', campaign: id, campaign_name: c.name, bookings: 0, paid: 0, revenue: 0, spend: c.spend }))
  return [...out, ...rest]
}

/** Součet za placené kampaně: útrata, tržba z jejich rezervací a výsledek. */
export function adTotals(rows) {
  const t = (rows || []).filter(r => r.spend != null).reduce((a, r) => ({ spend: a.spend + r.spend, revenue: a.revenue + n(r.revenue) }), { spend: 0, revenue: 0 })
  return { ...t, result: t.revenue - t.spend }
}
