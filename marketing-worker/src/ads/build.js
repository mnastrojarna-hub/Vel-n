// Založení kampaně Google Ads ze schváleného návrhu (mkt_ad_builds) — volá se z úlohy „ads_apply“
// s payload.build_id. Typ kampaně (vyhledávání / Performance Max / bannery) určuje spec.type — buildKinds.js.
// Postup: zápis musí být zapnutý → pojistky typu → obrázky (bez nich se nezakládá) → kontrola oblastí
// → příprava v účtu (podklady, cíl, okruhy lidí) → ostrý nedělitelný zápis (Google ho přijme celý, nebo vůbec)
// → kontrolní načtení (kampaň musí být POZASTAVENÁ). Účet má na den omezený počet operací přes rozhraní
// (asi 2 900; vyhledávací kampaň jich stojí kolem 525) — proto se před zápisem nedělá zkouška nanečisto.
// Návrh (názvy, slova, částky) je neveřejný: do protokolu běhu jdou jen počty, podrobnosti chyby jen do
// databáze (Velín → Kampaně → Nové kampaně). Zkouška „build“ (redo) je v buildTest.js.
import { sb, must, pragueDay } from '../db.js'
import { UserError } from '../env.js'
import { explainErrors } from './buildSpec.js'
import { kindOf } from './buildKinds.js'
import { googleAcc, normStatus, syncAll } from './sync.js'
import * as google from './google.js'
import { ensureAndRecord } from './brandList.js'
import { metaBuild } from './metaBuild.js'
import { rampStart } from './ramp.js'

const now = () => new Date().toISOString()
const HIDDEN = 'Založení kampaně se nepovedlo — důvod je ve Velínu (Marketing → Kampaně → Nové kampaně). V účtu se nic nezměnilo.'

/** Oblasti z návrhu musí existovat; cílit jde jen na Česko, vyloučit i sousední země. */
export async function geoReasons(acc, geo) {
  const want = [...geo.include, ...geo.exclude]
  if (!want.length) return []
  const rows = await google.geoConstants(acc, want)
  const byId = new Map(rows.map((r) => [Number(r.geoTargetConstant?.id), r.geoTargetConstant]))
  const out = []
  for (const id of want) {
    const g = byId.get(id)
    if (!g || g.status !== 'ENABLED') out.push(`oblast ${id} Google nezná nebo ji už nenabízí`)
    else if (geo.include.includes(id) && g.countryCode !== 'CZ') out.push(`oblast ${id} (${g.name}) není v Česku`)
  }
  return out
}

/** Obrázky a logo z návrhu (úložiště „marketing“, nahrává je Velín spolu s návrhem). */
async function loadMedia(paths) {
  const files = new Map()
  for (const p of new Set(paths)) {
    const r = await sb.storage.from('marketing').download(p)
    if (!r.error && r.data) files.set(p, Buffer.from(await r.data.arrayBuffer()))
  }
  return files
}
export const base64 = (files) => new Map([...files].map(([k, v]) => [k, v.toString('base64')]))

/** Google má na den omezený počet operací přes rozhraní. Vyčerpaný limit → srozumitelná věta (jinak null). */
export function quotaReason(e) {
  const t = `${e?.message || ''} ${JSON.stringify(e?.errors || '').slice(0, 2000)}`
  if (!/Too many requests|RESOURCE_EXHAUSTED/i.test(t)) return null
  const s = Number(/Retry in (\d+) seconds/i.exec(t)?.[1] || 0)
  return [`Google pro dnešek další zápisy nepřijímá — denní počet operací přes rozhraní je vyčerpaný${s ? ` (obnoví se asi za ${Math.max(1, Math.ceil(s / 3600))} h)` : ''}. V kampaních se nic nezměnilo, zkuste to potom znovu.`]
}

export async function adsBuild(job, settings, writeAllowed) {
  const ads = settings.ads || {}
  const b = must(await sb.from('mkt_ad_builds').select('*').eq('id', job.payload?.build_id).single(), 'návrh kampaně')
  if (b.status !== 'approved') return { result: { skipped: `stav ${b.status}` } }
  if (b.platform === 'meta_ads') return metaBuild(b, settings, writeAllowed)   // Facebook a Instagram
  writeAllowed(ads, 'google_ads')
  const save = async (patch) => must(await sb.from('mkt_ad_builds').update(patch).eq('id', b.id), 'zápis návrhu kampaně')
  must(await sb.from('mkt_ad_builds').update({ status: 'building' }).eq('id', b.id).eq('status', 'approved'), 'zamknutí návrhu kampaně')
  const fail = async (stage, reasons) => { await save({ status: 'failed', result: { stage, reasons: reasons.slice(0, 40), at: now() } }); const e = new UserError(HIDDEN); e.final = true; throw e }
  try {
    const acc = googleAcc(ads), kind = kindOf(b.spec)
    const g = kind.check(b.spec, { ads, names: (await google.campaigns(acc)).map((c) => c.name) })
    if (!g.ok) await fail('guard', g.reasons)
    const start = rampStart(ads, 'google_ads', g.clean, pragueDay())   // postupný náběh: kampaň vznikne s dnešním procentem plánu
    if (start) g.clean.daily_budget_czk = start.budget
    const files = await loadMedia(kind.paths(g.clean)), noMedia = kind.media(g.clean, files)
    if (noMedia.length) await fail('images', noMedia)
    const geo = await geoReasons(acc, g.clean.geo)
    if (geo.length) await fail('geo', geo)
    const media = base64(files)
    let x
    try { x = await kind.prepare(acc, g.clean, media) } catch (e) { await fail('prepare', quotaReason(e) || explainErrors(e, [])) }   // podklady, cíl, okruhy lidí
    if (x.reasons?.length) await fail('prepare', x.reasons)
    // Ostrý zápis je nedělitelný — Google ho přijme celý, nebo vůbec (při chybě se v účtu nic nezmění). Zkouška
    // nanečisto před ním by jen zdvojila počet operací a účet jich má na den omezený počet.
    let { ops, labels } = kind.ops(g.clean, acc.customer_id, media, x), brand = null, response
    try { response = await google.mutateAll(acc, ops, false) } catch (e) {
      const alt = kind.fallback?.(e, labels, x)
      if (!alt) await fail('write', quotaReason(e) || explainErrors(e, labels))
      brand = explainErrors(e, labels); x = alt;
      ({ ops, labels } = kind.ops(g.clean, acc.customer_id, media, x))
      try { response = await google.mutateAll(acc, ops, false) } catch (e2) { await fail('write', quotaReason(e2) || explainErrors(e2, labels)) }
    }
    const made = (await google.campaigns(acc)).find((c) => c.name === g.clean.name)
    const ok = !!made && normStatus(made.status) === 'paused'
    const account = must(await sb.from('mkt_ad_accounts').select('id').eq('platform', 'google_ads').eq('active', true).limit(1), 'účet')[0]
    must(await sb.from('mkt_ad_changes').insert({ account_id: account?.id ?? null, action: 'create_campaign', before: null, ok,
      after: { campaign_id: made?.id ?? null, status: made ? normStatus(made.status) : null, budget_czk: made?.budget_czk ?? null },
      response: { created: (response?.mutateOperationResponses || []).length, build_id: b.id } }), 'záznam změny')
    if (!ok) await fail('verify', ['kampaň byla odeslána, ale kontrolní načtení ji nenašlo pozastavenou — zkontrolujte účet Google Ads'])
    await save({ status: 'built', campaign_id: String(made.id), built_at: now(), result: { counts: { ...g.counts, ...(x.counts || {}) }, at: now(), ...(start ? { ramp: start.ramp } : {}), ...(brand ? { brand_refused: brand.slice(0, 5) } : {}) } })
    try { await ensureAndRecord(acc, account?.id) } catch { /* vlastní značka v celém účtu: znovu a povinně před spuštěním kampaně (apply.js) */ }
    try { await syncAll(settings, 2) } catch { /* nová kampaň se do přehledu dostane při příštím stažení */ }
    return { result: { built: true, ...g.counts } }
  } catch (e) {
    if (!e.final) {
      const cur = must(await sb.from('mkt_ad_builds').select('status').eq('id', b.id).single(), 'návrh kampaně')
      if (cur.status === 'building') await save({ status: 'failed', result: { stage: 'error', reasons: [String(e.message || e).slice(0, 300)], at: now() } })
      const hidden = new UserError(HIDDEN); hidden.final = true; throw hidden   // zápis do reklamního účtu se nikdy neopakuje sám
    }
    throw e
  }
}
