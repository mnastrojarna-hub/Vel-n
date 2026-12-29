// Marketing — veškerá komunikace Velínu s backendem.
// ČTENÍ: tabulky mkt_* (RLS: jen obsluha Marketingu). ZÁPIS: stavy výhradně přes RPC mkt_*; přímo se upravuje
// jen obsah (předlohy, karty postav, co v seriálu platí, pravidla kampaní, texty dílu a záběru). Serverové akce (stav
// připojení, zkoušky, spuštění zpracování na pozadí, zveřejnění hned) jdou přes edge funkce mkt-admin / mkt-publish.
// Dokud databázová část neexistuje, volání vrací { ok:false, missing:true } a sekce je skrytá (mktProbe.js).
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import { isMissing } from '../accounting/bank/bankApi'

function fromPostgrest({ data, error, status, count }) {
  if (error) {
    if (isMissing(error, status)) return { ok: false, missing: true, code: error.code || 'missing' }
    if (!status) return { ok: false, lost: true, code: 'network' }
    return { ok: false, code: status === 401 || status === 403 ? 'forbidden' : (error.message || error.code || 'error') }
  }
  if (data && typeof data === 'object' && !Array.isArray(data) && data.success === false) {
    return { ok: false, code: data.error || 'error', data }
  }
  return { ok: true, data, count }
}
/** Dotaz → { ok, data } nebo { ok:false, code } s kódem, který umí přeložit errText (mktUi). */
export async function safe(fn) {
  try { return fromPostgrest(await fn()) } catch (e) { return { ok: false, lost: true, code: e?.message || 'network' } }
}
const rpc = (label, name, args) => safe(() => debugAction('marketing.' + label, 'Marketing', () => supabase.rpc(name, args), args))
const edge = async (fn, body) => {
  try {
    const { data, error } = await supabase.functions.invoke(fn, { body })
    if (error) {
      let detail = null
      try { detail = await error.context?.json?.() } catch { /* tělo není JSON */ }
      return { ok: false, code: detail?.error || error.message || 'error', data: detail }
    }
    if (data && data.success === false) return { ok: false, code: data.error || 'error', data }
    return { ok: true, data }
  } catch (e) { return { ok: false, lost: true, code: e?.message || 'network' } }
}

export const fileUrl = (path) => (path ? supabase.storage.from('marketing').getPublicUrl(path).data.publicUrl : null)

// ── Nastavení ────────────────────────────────────────────────────────────────
export async function loadSettings() {
  const r = await safe(() => supabase.from('mkt_settings').select('key, value, updated_at'))
  if (!r.ok) return r
  return { ok: true, data: Object.fromEntries((r.data || []).map(x => [x.key, x.value || {}])) }
}
export const saveSetting = (key, value) => rpc('setting', 'mkt_save_setting', { p_key: key, p_value: value })
export const adminStatus = () => edge('mkt-admin', { action: 'status' })
export const adminTest = (service) => edge('mkt-admin', { action: 'test', service })
export const kickWorker = (check = false) => edge('mkt-admin', { action: 'kick', check })
export const enqueue = (kind, payload = {}) => rpc('enqueue', 'mkt_enqueue', { p_kind: kind, p_payload: payload })
export const listJobs = (limit = 40) => safe(() => supabase.from('mkt_jobs')
  .select('id, kind, episode_id, status, attempts, result, error, cost_czk, created_at, started_at, finished_at')
  .order('created_at', { ascending: false }).limit(limit))
/** Zálohy historie Google Ads = úlohy ads_sync s payload.archive (výsledek nese souhrn a odkazy ke stažení). */
export const listAdArchives = () => safe(() => supabase.from('mkt_jobs')
  .select('id, status, result, error, created_at, finished_at').eq('kind', 'ads_sync').contains('payload', { archive: true })
  .order('created_at', { ascending: false }).limit(5))
/** Zálohy podkladů z Facebooku = úlohy ads_sync s payload.meta_media (výsledek nese počty a odkazy ke stažení). */
export const listMetaMedia = () => safe(() => supabase.from('mkt_jobs')
  .select('id, status, result, error, created_at, finished_at').eq('kind', 'ads_sync').contains('payload', { meta_media: true })
  .order('created_at', { ascending: false }).limit(5))
/** Podklady „rezervace a odkud přišly“ = úlohy measure s payload.sources_export (výsledek nese počty a odkaz ke stažení). */
export const listSourceExports = () => safe(() => supabase.from('mkt_jobs')
  .select('id, status, result, error, created_at, finished_at').eq('kind', 'measure').contains('payload', { sources_export: true })
  .order('created_at', { ascending: false }).limit(5))
/** Všechny řádky dotazu po stránkách (server vrací nejvýš 1000 řádků na dotaz). */
async function pages(make, max = 60) {
  const rows = []
  for (let i = 0; i < max; i++) {
    const r = await safe(() => make().range(i * 1000, i * 1000 + 999))
    if (!r.ok) return r
    rows.push(...(r.data || []))
    if ((r.data || []).length < 1000) break
  }
  return { ok: true, data: rows }
}
/**
 * Co tento měsíc stály VŠECHNY úlohy — přesně to, co počítá pojistka rozpočtu před výrobou
 * (marketing-worker/src/studio/common.js, checkBudget): od 1. dne měsíce v Praze, videa i vyhodnocení kampaní.
 */
export const monthCost = async () => {
  const from = `${new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' }).slice(0, 7)}-01T00:00:00+01:00`
  const r = await pages(() => supabase.from('mkt_jobs').select('kind, cost_czk').gte('created_at', from).gt('cost_czk', 0).order('id'))
  if (!r.ok) return r
  const sum = (f) => Math.round(r.data.filter(f).reduce((a, x) => a + Number(x.cost_czk || 0), 0))
  return { ok: true, data: { total: sum(() => true), video: sum(x => !x.kind.startsWith('ads_')), ads_ai: sum(x => x.kind.startsWith('ads_')) } }
}
/** Kolik stály poslední hotové úlohy daného druhu — { min, max, n }, nebo null, když žádná cena v datech není. */
export async function pastCost(kind) {
  const r = await safe(() => supabase.from('mkt_jobs').select('cost_czk').eq('kind', kind).eq('status', 'done').gt('cost_czk', 0).order('created_at', { ascending: false }).limit(5))
  const v = (r.data || []).map(x => Number(x.cost_czk)).filter(x => x > 0)
  return v.length ? { min: Math.min(...v), max: Math.max(...v), n: v.length } : null
}

// ── Videa ────────────────────────────────────────────────────────────────────
const EP_LIST = 'id, series_id, number, format, title, logline, seed, status, brand_allowed, duration_s, video_path, thumb_path, cost_czk, publish_at, error, version, check_report, created_at, updated_at'
export const listSeries = () => safe(() => supabase.from('mkt_series').select('*').order('created_at'))
export const listEpisodes = () => safe(() => supabase.from('mkt_episodes').select(EP_LIST).order('created_at', { ascending: false }).limit(400))
export async function getEpisode(id) {
  const [e, shots, reviews, posts, jobs] = await Promise.all([
    safe(() => supabase.from('mkt_episodes').select('*').eq('id', id).maybeSingle()),
    safe(() => supabase.from('mkt_episode_shots').select('*').eq('episode_id', id).order('idx')),
    safe(() => supabase.from('mkt_episode_reviews').select('*').eq('episode_id', id).order('created_at', { ascending: false }).limit(50)),
    safe(() => supabase.from('mkt_posts').select('*').eq('episode_id', id).order('network')),
    safe(() => supabase.from('mkt_jobs').select('id, kind, status, error, created_at, started_at').eq('episode_id', id).order('created_at', { ascending: false }).limit(5)),
  ])
  if (!e.ok) return e
  return { ok: true, data: { episode: e.data, shots: shots.data || [], reviews: reviews.data || [], posts: posts.data || [], jobs: jobs.data || [] } }
}
// délku dílu umí RPC až od SQL 20261226j — dokud chybí, zavolá se bez ní
const withLength = async (label, name, args, seconds) => {
  const r = seconds ? await rpc(label, name, { ...args, p_target_s: seconds }) : { missing: true }
  return r.missing ? rpc(label, name, args) : r
}
export const createEpisode = (seriesId, seed, seconds = null, format = 'episode') =>
  withLength('episode_create', 'mkt_episode_create', { p_series: seriesId, p_format: format, p_seed: seed || '' }, seconds)
export const writeEpisode = (id, seed = null, seconds = null) => withLength('episode_write', 'mkt_episode_write', { p_episode: id, p_seed: seed }, seconds)
export const retryEpisode = (id) => rpc('episode_retry', 'mkt_episode_retry', { p_episode: id })
export const reviewEpisode = (id, stage, verdict, comment = '', shots = null) => rpc('episode_review', 'mkt_episode_review',
  { p_episode: id, p_stage: stage, p_verdict: verdict, p_comment: comment, p_shots: shots && shots.length ? shots : null })
export const scheduleEpisode = (id, at, networks) => rpc('episode_schedule', 'mkt_episode_schedule', { p_episode: id, p_publish_at: at, p_networks: networks })
export const unscheduleEpisode = (id) => rpc('episode_unschedule', 'mkt_episode_unschedule', { p_episode: id })
export const saveEpisodeText = (id, patch) => safe(() => supabase.from('mkt_episodes').update(patch).eq('id', id))
export const saveShotText = (id, patch) => safe(() => supabase.from('mkt_episode_shots').update(patch).eq('id', id))

// ── Příspěvky ────────────────────────────────────────────────────────────────
export const listPosts = () => safe(() => supabase.from('mkt_posts')
  .select('*, mkt_episodes(number, title), mkt_post_metrics(day, views, reach, likes, comments, shares, saves)')
  .order('publish_at', { ascending: false }).limit(300))
/** Jen stavy příspěvků — podle nich se pozná díl, kterému zveřejnění selhalo. */
export const listPostStates = () => safe(() => supabase.from('mkt_posts').select('id, episode_id, network, status').order('publish_at', { ascending: false }).limit(1000))
export const publishNow = (postId) => edge('mkt-publish', { action: 'publish', post_id: postId })

// ── Předlohy ─────────────────────────────────────────────────────────────────
export const listDocs = () => safe(() => supabase.from('mkt_docs').select('*').order('sort').order('title'))
export const saveDoc = (id, patch) => safe(() => supabase.from('mkt_docs').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id))
export const addDoc = (row) => safe(() => supabase.from('mkt_docs').insert(row).select().single())
export const listAssets = () => safe(() => supabase.from('mkt_assets').select('*').order('sort').order('name'))
export const saveAsset = (id, patch) => safe(() => supabase.from('mkt_assets').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id))
export const saveSeries = (id, patch) => safe(() => supabase.from('mkt_series').update(patch).eq('id', id))
export const listCanon = () => safe(() => supabase.from('mkt_canon').select('*').order('created_at', { ascending: false }).limit(300))
export const addCanon = (row) => safe(() => supabase.from('mkt_canon').insert(row))
export const setCanonActive = (id, active) => safe(() => supabase.from('mkt_canon').update({ active }).eq('id', id))
export async function uploadAssetImage(key, file) {
  const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '')
  const path = `reference/${key}-${Date.now()}.${ext}`
  try {
    const { error } = await supabase.storage.from('marketing').upload(path, file, { contentType: file.type || 'image/png', upsert: false })
    if (error) return { ok: false, code: error.message }
    return { ok: true, data: path }
  } catch (e) { return { ok: false, lost: true, code: e?.message || 'network' } }
}

// ── Kampaně ──────────────────────────────────────────────────────────────────
export const listAdAccounts = () => safe(() => supabase.from('mkt_ad_accounts').select('*').order('platform'))
export const listAdRuns = () => safe(() => supabase.from('mkt_ad_runs')
  .select('id, trigger, mode, status, model, report_md, cost_usd, error, started_at, finished_at, facts').order('started_at', { ascending: false }).limit(20))
export const listProposals = () => safe(() => supabase.from('mkt_ad_proposals').select('*').order('created_at', { ascending: false }).limit(200))
export const decideProposal = (id, verdict) => rpc('proposal_decide', 'mkt_proposal_decide', { p_id: id, p_verdict: verdict })
export const rollbackProposal = (id) => rpc('proposal_rollback', 'mkt_proposal_rollback', { p_id: id })
export const listRules = () => safe(() => supabase.from('mkt_ad_rules').select('*').order('created_at'))
export const addRule = (body) => safe(() => supabase.from('mkt_ad_rules').insert({ body }))
export const setRuleActive = (id, active) => safe(() => supabase.from('mkt_ad_rules').update({ active }).eq('id', id))
export const deleteRule = (id) => safe(() => supabase.from('mkt_ad_rules').delete().eq('id', id))
/** Denní řádky kampaní od nejnovějšího dne, celé období (stránkovaně — dřív se dotaz tiše zastavil na 1000 řádcích). */
export const listCampaignDays = (from, to) => pages(() => {
  const q = supabase.from('mkt_ad_snapshots')
    .select('id, account_id, day, external_id, name, status, channel, budget_czk, impressions, clicks, cost_czk, conversions, conv_value_czk, meta')
    .eq('level', 'campaign').gte('day', from)
  return (to ? q.lte('day', to) : q).order('day', { ascending: false }).order('id')
})
/** Podklady pro „je založená kampaň spuštěná?“ (launchState v mktCamp.js): návrhy zapnutí a poslední čísla kampaní. */
export async function loadLaunches(builds) {
  const ids = [...new Set((builds || []).filter(b => b.status === 'built' && b.campaign_id).map(b => String(b.campaign_id)))]
  if (!ids.length) return { ok: true, data: { enables: [], snaps: [] } }
  const [e, s] = await Promise.all([
    safe(() => supabase.from('mkt_ad_proposals').select('id, action, status, target, result, guard, applied_at, created_at').eq('action', 'enable_campaign').order('created_at', { ascending: false }).limit(500)),
    safe(() => supabase.from('mkt_ad_snapshots').select('external_id, day, status').eq('level', 'campaign').in('external_id', ids).order('day', { ascending: false }).limit(1000)),
  ])
  const bad = [e, s].find(x => !x.ok)
  return bad || { ok: true, data: { enables: e.data || [], snaps: s.data || [] } }
}
// Útrata kampaní v období (jen dny s útratou). Server vrací nejvýš 1000 řádků na dotaz, proto po stránkách.
export const campaignSpend = (from, to) => pages(() => supabase.from('mkt_ad_snapshots').select('account_id, external_id, name, cost_czk, day')
  .eq('level', 'campaign').gt('cost_czk', 0).gte('day', from).lte('day', to).order('id'))

// ── Měření ───────────────────────────────────────────────────────────────────
// Kliky z reklam připojené k rezervacím (hlášení zaplacených rezervací Googlu); bez SQL vrací missing → karta se neukáže
export const listAdClicks = () => safe(() => supabase.from('mkt_ad_clicks').select('status').in('click_kind', ['gclid', 'gbraid', 'wbraid']).limit(5000))
// Hlášení zaplacených rezervací Facebooku: kliky z Facebooku / Instagramu, zkouška měřicího kódu (jen čte) a kontrola,
// že zásady ochrany osobních údajů předání Metě popisují (bez toho vypínač nejde zapnout)
export const listMetaClicks = () => safe(() => supabase.from('mkt_ad_clicks').select('status').eq('click_kind', 'fbclid').limit(5000))
export const metaPixelCheck = () => edge('mkt-admin', { action: 'meta_conv', part: 'pixel' })
export const gdprMentionsMeta = () => safe(() => supabase.from('document_templates').select('id', { count: 'exact', head: true }).eq('type', 'gdpr').ilike('content_html', '%z reklamy na Facebooku nebo Instagramu%'))
// Nové kampaně (návrh ze souboru → založení pozastavené → spuštění) a přehled původu rezervací bez cookies
export const listBuilds = () => safe(() => supabase.from('mkt_ad_builds').select('*').neq('status', 'rejected').order('created_at'))
export const importBuilds = (items) => rpc('ad_build_import', 'mkt_ad_build_import', { p_items: items })
export const decideBuild = (id, verdict) => rpc('ad_build_decide', 'mkt_ad_build_decide', { p_id: id, p_verdict: verdict })
export const launchBuild = (id) => rpc('ad_build_launch', 'mkt_ad_build_launch', { p_id: id })
export const sourcesSummary = (from, to) => safe(() => supabase.rpc('mkt_sources_summary', { p_from: from, p_to: to }))
// Rezervace a útrata po bannerech (reklamách); bez SQL 20270101a vrací missing → karta se neukáže a návrhy pro Facebook nejdou nahrát
export const sourcesAds = (from, to) => safe(() => supabase.rpc('mkt_sources_ads', { p_from: from, p_to: to }))
/** Obrázek reklamy z návrhu kampaně do úložiště „marketing“ (ads/<otisk obsahu>) — stejný obsah = stejná adresa. */
export async function uploadAdImage(path, blob) {
  try {
    const { error } = await supabase.storage.from('marketing').upload(path, blob, { contentType: blob.type, upsert: false })
    if (error && !/exist|duplicate|409/i.test(`${error.message} ${error.statusCode || ''} ${error.error || ''}`)) return { ok: false, code: error.message }
    return { ok: true, data: path }   // „už existuje“ = tentýž obrázek už nahraný
  } catch (e) { return { ok: false, lost: true, code: e?.message || 'network' } }
}
export const heardFromSummary = (from, to) => safe(() => supabase.rpc('heard_from_summary', { p_from: from, p_to: to }))
export const listFacts = (from, to) => pages(() => { const q = supabase.from('mkt_daily_facts').select('*').gte('day', from); return (to ? q.lte('day', to) : q).order('day') })
export const listWeather = (from, to) => pages(() => { const q = supabase.from('mkt_weather_daily').select('*').gte('day', from); return (to ? q.lte('day', to) : q).order('day') })
/** Poslední den, za který jsou denní čísla spočítaná. */
export const lastFactDay = () => safe(() => supabase.from('mkt_daily_facts').select('day').order('day', { ascending: false }).limit(1))
