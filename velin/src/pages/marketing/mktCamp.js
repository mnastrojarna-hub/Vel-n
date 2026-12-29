// Kampaně: české názvy druhů a stavů a určení, co je s kampaní založenou z Velínu doopravdy.
export const NETWORKS = { instagram: 'Instagram', facebook: 'Facebook', youtube: 'YouTube' }
export const PLATFORMS = { google_ads: 'Google Ads', sklik: 'Sklik', meta_ads: 'Facebook a Instagram' }

const CHANNEL = {
  search: 'Vyhledávání', display: 'Bannery', pmax: 'Performance Max', performance_max: 'Performance Max', video: 'Video', shopping: 'Nákupy',
  demand_gen: 'Google Demand Gen', discovery: 'Google Objevovat', multi_channel: 'Reklama na aplikaci', local: 'Místní reklama', smart: 'Chytrá kampaň', hotel: 'Hotely', travel: 'Cestování',
  outcome_sales: 'Prodej', outcome_traffic: 'Návštěvy webu', outcome_leads: 'Získání kontaktů', outcome_awareness: 'Povědomí', outcome_engagement: 'Ohlas u příspěvků', outcome_app_promotion: 'Reklama na aplikaci',
  conversions: 'Prodej', link_clicks: 'Návštěvy webu', post_engagement: 'Ohlas u příspěvků', reach: 'Dosah', brand_awareness: 'Povědomí', video_views: 'Zhlédnutí videa', lead_generation: 'Získání kontaktů', page_likes: 'Sledující stránky', messages: 'Zprávy',
  context: 'Obsahová síť', fulltext: 'Vyhledávání', combined: 'Kombinovaná', product: 'Nákupy', simple: 'Jednoduchá', other: 'Jiný druh',
}
export const channelText = (c) => (c ? CHANNEL[String(c).toLowerCase()] || 'Jiný druh' : '')

const G = { bg: '#dcfce7', color: '#166534' }, A = { bg: '#fef3c7', color: '#92400e' }, N = { bg: '#f3f4f6', color: '#4b5563' }, R = { bg: '#fee2e2', color: '#b91c1c' }, B = { bg: '#dbeafe', color: '#1e40af' }
const STATE = {
  running: { label: 'Běží', ...G }, paused: { label: 'Pozastavená', ...A }, removed: { label: 'Odstraněná', ...N }, inactive: { label: 'Neaktivní', ...N },
  review: { label: 'Čeká na schválení v reklamním systému', ...B }, issues: { label: 'Reklamní systém hlásí problém', ...R }, other: { label: 'Neznámý stav', ...N },
}
const GONE = ['removed', 'deleted', 'archived']
/**
 * Stav kampaně z posledního staženého řádku. `accountDay` = poslední den, za který má její účet stažená čísla:
 * odstraněné kampaně reklamní systém přestane vracet, takže jejich řádky končí dřív. U Facebooku tak končí
 * i kampaně archivované nebo s problémem, proto se tam píše jen „neaktivní“.
 */
export function campState(row, accountDay, platform) {
  const s = String(row?.status || '').toLowerCase()
  if (GONE.includes(s)) return 'removed'
  if (accountDay && row?.day && row.day < accountDay) return platform === 'meta_ads' ? 'inactive' : 'removed'
  if (s === 'enabled' || s === 'active') return 'running'
  if (s.includes('paused') || s === 'suspend') return 'paused'
  if (s === 'in_process' || s === 'pending_review' || s === 'preapproved') return 'review'
  if (s === 'with_issues' || s === 'disapproved') return 'issues'
  return 'other'
}
export const campPill = (state) => STATE[state] || STATE.other

/** Poslední den se staženými čísly pro každý účet: { account_id: 'RRRR-MM-DD' }. */
export function lastDays(rows) {
  const m = {}
  for (const r of rows || []) if (!m[r.account_id] || r.day > m[r.account_id]) m[r.account_id] = r.day
  return m
}

/**
 * Založená kampaň (mkt_ad_builds „built“) → co s ní je. Řádek sám o spuštění neví, pozná se to z návrhu
 * „zapnout kampaň“ (mkt_ad_proposals) a z posledních stažených čísel (mkt_ad_snapshots).
 * → { state: 'ready' | 'launching' | 'running' | 'paused' | 'removed', reason? }
 */
export function launchState(build, enables, snaps) {
  const id = String(build?.campaign_id || '')
  const p = id && (enables || []).filter(x => x.action === 'enable_campaign' && String(x.target?.campaign_id || '') === id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0]
  const s = id && (snaps || []).filter(x => String(x.external_id) === id).sort((a, b) => (a.day < b.day ? 1 : -1))[0]
  const seen = s ? campState(s) : null
  if (p && ['approved', 'applying'].includes(p.status)) return { state: 'launching' }
  if (seen === 'removed') return { state: 'removed' }
  if (seen === 'running') return { state: 'running' }
  if (p?.status === 'applied') {
    // čísla stažená až po spuštění a kampaň v nich neběží = někdo ji mezitím pozastavil
    const day = String(p.applied_at || p.created_at || '').slice(0, 10)
    return { state: seen === 'paused' && s.day > day ? 'paused' : 'running' }
  }
  if (p?.status === 'rolled_back') return { state: 'paused' }
  if (p && ['failed', 'blocked', 'expired'].includes(p.status)) return { state: 'ready', reason: p.result?.error || (p.guard?.reasons || []).join(' · ') || 'Spuštění se neprovedlo.' }
  return { state: 'ready' }
}
