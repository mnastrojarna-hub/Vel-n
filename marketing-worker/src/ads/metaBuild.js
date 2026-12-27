// Založení kampaně na Facebooku a Instagramu ze schváleného návrhu (mkt_ad_builds, platform „meta_ads“) —
// volá se z úlohy „ads_apply“ s payload.build_id (build.js). Postup: zápis musí být zapnutý → pojistky
// (metaBuildSpec.checkMetaBuild) → měřicí kód webu, stránka a Instagram → obrázky → podklady reklam →
// zkouška nanečisto → kampaň (POZASTAVENÁ) → sestavy → reklamy → kontrolní načtení. Když kterýkoli krok
// po založení kampaně selže, kampaň se smaže (vše, nebo nic). Token Meta zná jen server (edge mkt-admin,
// akce meta_ads). Návrh je neveřejný: do protokolu běhu jdou jen počty, důvod chyby jen do databáze.
import { sb, must, pragueDay } from '../db.js'
import { UserError } from '../env.js'
import { checkMetaBuild, campaignParams, adsetParams, creativeParams, adParams } from './metaBuildSpec.js'
import { campaigns as liveCampaigns } from './metaAds.js'
import { askServer, all, hide } from './metaAsk.js'
import { rampStart } from './ramp.js'

const now = () => new Date().toISOString()
const HIDDEN = 'Založení kampaně se nepovedlo — důvod je ve Velínu (Marketing → Kampaně → Nové kampaně).'
const MAX_IMAGE = 4 * 1024 * 1024
const ask = (body) => askServer(body, fetch, 'meta_ads')
class Stop extends Error { constructor(stage, reasons) { super(stage); this.stage = stage; this.reasons = reasons } }
/** Zápis přes server; chyba = konec zakládání s důvodem pro Velín. */
async function step(stage, body, what) {
  const d = await ask(body)
  if (d.ok !== true) throw new Stop(stage, [`${what}: ${d.off ? 'zápis do reklam na Facebooku je ve Velínu vypnutý' : String(d.error || 'neznámá chyba').slice(0, 600)}`])
  return d
}

/** Reklamní účet návrhu: uvedený v návrhu, jinak jediný účet tokenu vedený v korunách. */
export async function pickAccount(want, ask2 = askServer) {
  const accs = await all(ask2, 'accounts')
  if (accs.missing) throw new Stop('account', ['chybí token Facebooku (Supabase → Edge Functions → Secrets → MKT_META_TOKEN)'])
  if (accs.error) throw new Stop('account', [`Facebook nevydal reklamní účty: ${accs.error}`])
  const czk = accs.items.filter((a) => !a.currency || a.currency === 'CZK')
  const hit = want ? czk.find((a) => a.id === want) : czk.length === 1 ? czk[0] : null
  if (!hit) throw new Stop('account', [want ? 'reklamní účet z návrhu token nemá přiřazený (nebo není v korunách)' : `token má ${czk.length} reklamních účtů v korunách — v návrhu musí být uvedené, do kterého se má kampaň založit`])
  return hit
}

async function imageBytes(path) {
  const r = await sb.storage.from('marketing').download(path)
  if (r.error || !r.data) throw new Stop('images', [`obrázek ${path} není nahraný (nahrajte návrh ve Velínu znovu)`])
  const buf = Buffer.from(await r.data.arrayBuffer())
  if (buf.length < 2000 || buf.length > MAX_IMAGE) throw new Stop('images', [`obrázek ${path} má nepovolenou velikost`])
  return buf.toString('base64')
}

/** Vlastní založení: vrací čísla založených částí. made.campaign se plní hned, aby šla kampaň při chybě smazat. */
export async function createAll(c, account, who, made, io = { step, imageBytes }) {
  const hashes = new Map()
  for (const path of new Set(c.ads.flatMap((a) => [a.image_feed, a.image_story]).filter(Boolean))) {
    const d = await io.step('images', { part: 'image', id: account, name: path.split('/').pop(), bytes: await io.imageBytes(path) }, `obrázek ${path}`)
    hashes.set(path, d.hash)
  }
  const creatives = new Map()   // podklady reklam patří účtu, ne kampani — vznikají dřív, aby chyba v nich kampaň vůbec nezaložila
  for (const ad of c.ads) creatives.set(ad.name, (await io.step('creative', { part: 'create', id: account, kind: 'creative', params: creativeParams(c, ad, hashes, who) }, `podklad reklamy „${ad.name}“`)).id)
  await io.step('validate', { part: 'create', id: account, kind: 'campaign', params: campaignParams(c), dry: true }, 'zkouška kampaně nanečisto')
  made.campaign = (await io.step('campaign', { part: 'create', id: account, kind: 'campaign', params: campaignParams(c) }, 'kampaň')).id
  for (const set of c.adsets) {
    const adset = (await io.step('adset', { part: 'create', id: account, kind: 'adset', params: adsetParams(c, set, made.campaign, who.pixel_id) }, `sestava „${set.name}“`)).id
    made.adsets += 1
    for (const ad of c.ads) { await io.step('ad', { part: 'create', id: account, kind: 'ad', params: adParams(ad, adset, creatives.get(ad.name)) }, `reklama „${ad.name}“`); made.ads += 1 }
  }
  return made
}

export async function metaBuild(b, settings, writeAllowed) {
  const ads = settings.ads || {}
  writeAllowed(ads, 'meta_ads')
  const save = async (patch) => must(await sb.from('mkt_ad_builds').update(patch).eq('id', b.id), 'zápis návrhu kampaně')
  must(await sb.from('mkt_ad_builds').update({ status: 'building' }).eq('id', b.id).eq('status', 'approved'), 'zamknutí návrhu kampaně')
  const made = { campaign: null, adsets: 0, ads: 0 }
  let account = null
  try {
    account = (await pickAccount(b.spec?.account)).id
    const g = checkMetaBuild(b.spec, { ads, names: (await liveCampaigns(account)).map((c) => c.name) })
    if (!g.ok) throw new Stop('guard', g.reasons)
    const start = rampStart(ads, 'meta_ads', g.clean, pragueDay())   // postupný náběh: kampaň vznikne s dnešním procentem plánu
    if (start) g.clean.daily_budget_czk = start.budget
    const who = await step('context', { part: 'context', id: account }, 'měřicí kód, stránka a Instagram')
    if (!who.page_id) throw new Stop('context', ['token nemá přiřazenou stránku na Facebooku, za kterou by reklamy běžely'])
    if (g.clean.goal === 'purchase' && !who.pixel_id) throw new Stop('context', ['u reklamního účtu není měřicí kód webu — bez něj nejde cílit na zaplacené rezervace'])
    await createAll(g.clean, account, who, made)
    const live = (await liveCampaigns(account)).find((c) => String(c.id) === String(made.campaign))
    if (!live || live.status !== 'paused') throw new Stop('verify', ['kampaň byla založena, ale kontrolní načtení ji nenašlo pozastavenou'])
    must(await sb.from('mkt_ad_accounts').upsert({ platform: 'meta_ads', external_id: account }, { onConflict: 'platform,external_id' }), 'účet')
    const acc = must(await sb.from('mkt_ad_accounts').select('id').eq('platform', 'meta_ads').eq('external_id', account).single(), 'účet')
    must(await sb.from('mkt_ad_changes').insert({ account_id: acc.id, action: 'create_campaign', before: null, ok: true,
      after: { campaign_id: String(made.campaign), status: 'paused', budget_czk: live.budget_czk }, response: { adsets: made.adsets, ads: made.ads, build_id: b.id } }), 'záznam změny')
    await save({ status: 'built', campaign_id: String(made.campaign), built_at: now(), result: { counts: g.counts, account, at: now(), ...(start ? { ramp: start.ramp } : {}) } })
    return { result: { built: true, ...g.counts } }
  } catch (e) {
    const reasons = e instanceof Stop ? e.reasons.slice(0, 40) : [String(e.message || e).slice(0, 300)]
    if (made.campaign) {   // vše, nebo nic: rozdělaná kampaň se smaže
      const d = await ask({ part: 'delete', id: String(made.campaign) }).catch((x) => ({ ok: false, error: x.message }))
      reasons.push(d.ok === true ? 'Rozdělaná kampaň byla z Facebooku smazána.' : `POZOR: rozdělanou (pozastavenou) kampaň se nepodařilo smazat — smažte ji ve Správci reklam. (${hide(d.error)})`)
    }
    await save({ status: 'failed', result: { stage: e instanceof Stop ? e.stage : 'error', reasons, at: now() } })
    const hidden = new UserError(HIDDEN); hidden.final = true; throw hidden   // zápis do reklamního účtu se nikdy neopakuje sám
  }
}

// Obecný vzorek pro zkoušku nanečisto (nic tajného; na Facebooku nic nevznikne — jen ověření kampaně).
const SAMPLE = { name: 'Zkouška nanečisto — nezakládá se', daily_budget_czk: 100, goal: 'purchase', final_url: 'https://www.motogo24.cz/',
  adsets: [{ name: 'Okruh 80 km', geo: { lat: 49.0043, lng: 16.6721, km: 80 }, age: [25, 60], gender: 'men' }],
  ads: [{ name: 'zkouska-banner', text: 'Půjč si motorku bez kauce.', headline: 'Půjčovna motorek', image_feed: 'ads/zkouska.jpg' }] }

/** Zkouška nanečisto: přístup, měřicí kód, stránka, Instagram a ověření kampaně. Do protokolu jen ano / ne a počty. */
export async function metaBuildTest(settings) {
  const ads = settings.ads || {}, out = {}
  try {
    const g = checkMetaBuild(SAMPLE, { ads: { ...ads, meta_ads: { ...ads.meta_ads, enabled: true } }, names: [] })
    out.pojistky = g.ok ? 'v pořádku' : g.reasons
    const accs = await all(askServer, 'accounts')
    if (accs.missing || accs.error) throw new Error(accs.missing ? 'chybí token Facebooku' : accs.error)
    const czk = accs.items.filter((a) => !a.currency || a.currency === 'CZK')
    out.ucty = `reklamních účtů ${accs.items.length}, v korunách ${czk.length}`
    out.zapis = ads.write_enabled === true && (ads.mode || 'shadow') !== 'shadow' && ads.meta_ads?.enabled === true ? 'zapnutý' : 'vypnutý (zkouška ho nepotřebuje)'
    for (const a of czk.slice(0, 5)) {
      const who = await ask({ part: 'context', id: a.id })
      const dry = who.ok === true ? await ask({ part: 'create', id: a.id, kind: 'campaign', params: campaignParams(g.clean), dry: true }) : null
      out[`ucet_${czk.indexOf(a) + 1}`] = who.ok !== true ? `nedostupný: ${hide(who.error)}`
        : `měřicí kód ${who.pixel_id ? 'ano' : 'NE'}, stránka ${who.page_id ? 'ano' : 'NE'}, Instagram ${who.ig_id ? 'ano' : 'ne'}, kampaní ${(await liveCampaigns(a.id).catch(() => [])).length}, zkouška kampaně ${dry?.ok === true ? 'prošla' : `neprošla: ${hide(dry?.error)}`}`
    }
  } catch (e) { out.chyba = hide(e.message || e) }
  console.log(`Kampaně na Facebooku — zkouška nanečisto: ${JSON.stringify(out)}`)
  return { result: { meta_build_test: out.chyba || 'hotovo' } }
}
