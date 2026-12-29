// Návštěvy z AI: roboti (GPTBot, ClaudeBot…), partneři přes rozhraní, asistenti a chat na webu.
// Sčítá je databáze (RPC get_ai_traffic_stats, detail stránky get_page_ai_traffic); surové řádky se nestahují.
import { supabase } from '../../lib/supabase'
import { dayBounds, notDeployed } from './mktPaid'

export const SOURCES = { crawler: 'Roboti AI, kteří čtou web', rest_api: 'Partneři (napojení na naše rozhraní)', mcp: 'Asistenti AI připojení k našim datům', widget: 'Chat na webu', unknown: 'Neznámé' }
export const PLATFORMS = [
  { id: 'chatgpt', label: 'ChatGPT' }, { id: 'claude', label: 'Claude' }, { id: 'perplexity', label: 'Perplexity' }, { id: 'gemini', label: 'Gemini' },
  { id: 'copilot', label: 'Copilot' }, { id: 'grok', label: 'Grok' }, { id: 'duckassist', label: 'DuckAssist' }, { id: 'other', label: 'Ostatní' },
]
export const SCOPES = { read: 'čtení', quote: 'ceny', book: 'rezervace' }

/** Stránky webu, které se ukazují vždy (stejný seznam jako v mapě webu). */
export const PAGES = [
  ['/', 'Úvodní stránka'], ['/katalog', 'Katalog motorek'], ['/katalog/cestovni', 'Katalog — cestovní'], ['/katalog/naked', 'Katalog — naked'], ['/katalog/supermoto', 'Katalog — supermoto'],
  ['/katalog/detske', 'Katalog — dětské'], ['/pujcovna-motorek', 'O půjčovně'], ['/jak-pujcit', 'Jak si půjčit motorku'], ['/jak-pujcit/postup', 'Postup půjčení'], ['/jak-pujcit/pristaveni', 'Přistavení'],
  ['/jak-pujcit/vyzvednuti', 'Vyzvednutí'], ['/jak-pujcit/vraceni-pujcovna', 'Vrácení v půjčovně'], ['/jak-pujcit/vraceni-jinde', 'Vrácení jinde'], ['/jak-pujcit/co-v-cene', 'Co je v ceně'],
  ['/jak-pujcit/dokumenty', 'Potřebné dokumenty'], ['/jak-pujcit/faq', 'Časté dotazy'], ['/poukazy', 'Dárkové poukazy'], ['/eshop', 'E-shop'], ['/blog', 'Blog'], ['/kontakt', 'Kontakt'],
  ['/llms.txt', 'Přehled webu pro AI (llms.txt)'], ['/llms-full.txt', 'Celý obsah pro AI (llms-full.txt)'], ['/sitemap.xml', 'Mapa webu (sitemap.xml)'], ['/robots.txt', 'Pravidla pro roboty (robots.txt)'],
]
const TOP_LIMIT = 20   // tolik nejčtenějších cest databáze vrací

/** jsonb mapa { klíč: počet } nebo pole [{ name | path…, count }] → pole [klíč, počet] od největšího. */
export function pairs(v, field) {
  if (!v) return []
  const list = Array.isArray(v) ? v.filter(Boolean).map(r => [r[field] ?? r.name ?? r.key, Number(r.count ?? 0)]) : Object.entries(v).map(([k, c]) => [k, Number(c)])
  return list.filter(([k]) => k != null).sort((a, b) => b[1] - a[1])
}

/** Stránky a cesty: známé stránky vždy, k nim ostatní čtené cesty. `count: null` = mimo nejčtenějších 20 (nevíme přesně). */
export function pageRows(topPaths) {
  const top = new Map(pairs(topPaths, 'path')), full = top.size >= TOP_LIMIT
  const known = PAGES.map(([path, label]) => ({ path, label, count: top.has(path) ? top.get(path) : full ? null : 0 }))
  const rest = [...top].filter(([p]) => !PAGES.some(x => x[0] === p)).map(([path, count]) => ({ path, label: path.startsWith('/') ? 'Další stránka' : 'Rozhraní', count }))
  return [...known, ...rest].sort((a, b) => (b.count ?? -1) - (a.count ?? -1))
}

export async function loadAi(range) {
  const b = dayBounds(range)
  const [s, k, c] = await Promise.all([
    supabase.rpc('get_ai_traffic_stats', { p_from: b.from, p_to: b.to }),
    supabase.from('api_keys').select('id, partner_name, partner_email, key_prefix, is_active, request_count, last_used_at, rate_limit_rpm, scopes, created_at, revoked_at'),
    supabase.from('ai_citations').select('*').gte('observed_at', b.from).lt('observed_at', b.to).order('observed_at', { ascending: false }),
  ])
  const part = (r) => ({ data: r.data || null, missing: notDeployed(r.error), error: r.error && !notDeployed(r.error) ? r.error.message || 'chyba' : null })
  return { stats: part(s), partners: part(k), citations: part(c) }
}
export async function loadAiPage(path, range) {
  const b = dayBounds(range), { data, error } = await supabase.rpc('get_page_ai_traffic', { p_path: path, p_from: b.from, p_to: b.to })
  return error ? { error: error.message || 'chyba' } : { data: data || {} }
}

/** Denní počty doplněné o dny bez návštěv. */
export function dailySeries(rows, { from, to }) {
  const m = new Map((rows || []).map(r => [String(r.date).slice(0, 10), Number(r.count || 0)])), out = []
  for (let d = new Date(`${from}T12:00:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) { const day = d.toISOString().slice(0, 10); out.push({ day, count: m.get(day) || 0 }) }
  return out
}
