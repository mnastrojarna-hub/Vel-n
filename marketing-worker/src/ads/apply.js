// Úlohy „ads_apply“ (provést schválený návrh nebo založit novou kampaň — build.js) a „ads_rollback“ (vrátit změnu).
// Postup zápisu: (1) zápis musí být zapnutý a režim jiný než „shadow“, (2) aktuální stav se načte znovu
// ze systému a návrh znovu projde pojistkami, (3) zkouška nanečisto (Google validateOnly / Sklik dryRun),
// (4) ostrý zápis, (5) kontrolní načtení. Stav před a po se ukládá do mkt_ad_changes — z něj se vrací.
import { sb, must, pragueDay, addDays } from '../db.js'
import { env, hasGoogleAds, UserError } from '../env.js'
import { guardProposal } from './guard.js'
import { syncAll, googleAcc, normStatus } from './sync.js'
import { campaignFacts, spendThisMonth } from './run.js'
import * as google from './google.js'
import * as sklik from './sklik.js'
import * as meta from './metaAds.js'
import { adsBuild } from './build.js'
import { ensureAndRecord } from './brandList.js'
import { loadRampLimits } from './rampDb.js'

const now = () => new Date().toISOString()

async function liveCampaigns(platform, ads, account) {
  if (platform === 'meta_ads') return meta.campaigns(account)
  const list = platform === 'google_ads' ? await google.campaigns(googleAcc(ads)) : await sklik.campaigns()
  return list.map((c) => ({ platform, id: c.id, name: c.name, status: normStatus(c.status), budget_czk: c.budget_czk,
    shared_budget: c.meta?.shared_budget === true, budget_id: c.meta?.budget_id ?? null, type: c.meta?.type ?? null, channel: c.channel ?? null }))
}

/** Provede jednu akci; dry = jen zkouška. Vrací odpověď systému. */
async function execute(platform, ads, action, c, change, dry) {
  if (platform === 'google_ads') {
    const acc = googleAcc(ads)
    if (action === 'set_budget') return google.setBudget(acc, c.budget_id, change.to, dry)
    if (action === 'pause_campaign' || action === 'enable_campaign') return google.setStatus(acc, c.id, change.to, dry)
    if (action === 'add_negative') return google.addNegative(acc, c.id, change.keyword, change.match_type, dry)
  } else if (platform === 'sklik') {
    if (action === 'set_budget') return sklik.setBudget(c.id, c.type, change.to, dry)
    if (action === 'pause_campaign' || action === 'enable_campaign') return sklik.setStatus(c.id, c.type, change.to, dry)
    if (action === 'add_negative') return dry ? { skipped: 'Sklik zkoušku nanečisto u vylučujících slov nemá' } : sklik.addNegative(c.id, change.keyword, change.match_type)
  } else if (platform === 'meta_ads') {   // token zná jen server; ten znovu ověří, že je zápis zapnutý
    if (action === 'set_budget') return meta.setBudget(c.id, change.to, dry)
    if (action === 'pause_campaign' || action === 'enable_campaign') return meta.setStatus(c.id, change.to, dry)
  }
  throw new UserError(`Akci ${action} na platformě ${platform} neumím provést.`)
}

function writeAllowed(ads, platform) {
  if (ads.write_enabled !== true || (ads.mode || 'shadow') === 'shadow') {
    throw new UserError('Zápis do reklamních systémů je vypnutý (Marketing → Nastavení). Návrh zůstal schválený, nic se nezměnilo.')
  }
  if (ads[platform]?.enabled !== true) throw new UserError(`Platforma ${platform} není zapnutá. Nic se nezměnilo.`)
  if (platform === 'meta_ads') return   // přístup k Facebooku drží server, ne pracovník
  if (platform === 'google_ads' ? !hasGoogleAds() : !env('SKLIK_API_KEY')) {
    throw new UserError(`Chybí přístup k platformě ${platform} (GitHub Secrets). Návrh zůstal schválený, nic se nezměnilo.`)
  }
}

export async function adsApply(job, settings) {
  if (job.payload?.build_id) return adsBuild(job, settings, writeAllowed)   // založení nové kampaně (vždy pozastavené)
  const ads = settings.ads || {}
  const p = must(await sb.from('mkt_ad_proposals').select('*').eq('id', job.payload?.proposal_id).single(), 'návrh')
  if (p.status !== 'approved') return { result: { skipped: `stav ${p.status}` } }
  writeAllowed(ads, p.platform)
  const done = async (status, result) => must(await sb.from('mkt_ad_proposals').update({ status, result, ...(status === 'applied' ? { applied_at: now() } : {}) }).eq('id', p.id), 'zápis návrhu')
  must(await sb.from('mkt_ad_proposals').update({ status: 'applying' }).eq('id', p.id).eq('status', 'approved'), 'zamknutí návrhu')
  let account   // reklamní účet návrhu (Facebook: act_…)
  try {
    // čerstvý stav + pojistky znovu (od návrhu se mohlo něco změnit)
    await syncAll(settings, 35)
    const today = pragueDay()
    const accounts = must(await sb.from('mkt_ad_accounts').select('id, platform, external_id').eq('active', true), 'účty')
    const platformOf = Object.fromEntries(accounts.map((a) => [a.id, a.platform]))
    const snaps = must(await sb.from('mkt_ad_snapshots').select('*').eq('level', 'campaign').gte('day', addDays(today, -35)).limit(20000), 'čísla kampaní')
    const known = campaignFacts(snaps.map((s) => ({ ...s, platform: platformOf[s.account_id] })).filter((s) => s.platform && ads[s.platform]?.enabled === true), today)
    account = accounts.find((a) => a.id === p.account_id)?.external_id
    if (p.platform === 'meta_ads' && !account) throw new UserError('U návrhu chybí reklamní účet Facebooku — nic se nezměnilo.')
    const live = await liveCampaigns(p.platform, ads, account)
    // Facebook může mít víc reklamních účtů: čerstvý stav nahradí jen kampaně tohoto účtu
    const campaigns = [...known.filter((k) => k.platform !== p.platform || (p.platform === 'meta_ads' && !live.some((l) => String(l.id) === String(k.id)))), ...live]
    const { monthSpend, monthSpendBy } = spendThisMonth(snaps, platformOf, today)
    const daysInMonth = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).getUTCDate()
    const g = guardProposal({ platform: p.platform, action: p.action, campaign_id: p.target?.campaign_id, to: p.change?.to,
      keyword: p.change?.keyword, match_type: p.change?.match_type }, { ads, campaigns, monthSpend, monthSpendBy, daysLeft: daysInMonth - Number(today.slice(8, 10)) + 1, ramp: await loadRampLimits(ads, today) })
    if (!g.ok) { await done('failed', { stage: 'guard', reasons: g.reasons }); throw new UserError(`Pojistka změnu zastavila: ${g.reasons.join('; ')}`) }
    const c = live.find((x) => String(x.id) === String(p.target?.campaign_id))
    const before = { status: c.status, budget_czk: c.budget_czk }

    if (p.platform === 'google_ads' && p.action === 'enable_campaign' && c.channel === 'search') {
      // žádná reklama na Googlu bez obrázku (majitel 2026-12-27): vyhledávací kampaň bez obrázků zůstane pozastavená
      let cov = null, why = 'kampaň nemá u reklam žádný obrázek'   // obrázek musí mít každá zapnutá sestava (vlastní, nebo společný pro kampaň)
      try { cov = await google.imageCover(googleAcc(ads), c.id) } catch (e) { why = `obrázky kampaně se nepodařilo ověřit (${String(e.message || e).replace(/\d{5,}/g, '…').slice(0, 160)})` }
      if (cov && !cov.ok && cov.groups) why = `bez obrázku je ${cov.missing} z ${cov.groups} sestav`
      if (!cov?.ok) { await done('failed', { stage: 'images', reasons: [why] }); throw new UserError('Kampaň zůstala pozastavená: nemá u reklam obrázek, nebo se to nepodařilo ověřit. Reklama bez obrázku se nespouští — důvod je u návrhu ve Velínu.') }
    }
    if (p.platform === 'google_ads' && p.action === 'enable_campaign' && c.channel === 'performance_max' && ads.conversions?.enabled !== true) {
      // Performance Max se učí jen ze zaplacených rezervací — bez jejich hlášení Googlu by utrácel naslepo
      await done('failed', { stage: 'conversions', reasons: ['Performance Max se učí ze zaplacených rezervací. Nejdřív zapněte Marketing → Měření → „Zaplacené rezervace do Google Ads“.'] })
      throw new UserError('Kampaň zůstala pozastavená: Performance Max se učí ze zaplacených rezervací a jejich hlášení Googlu je vypnuté (Marketing → Měření).')
    }
    if (p.platform === 'google_ads' && p.action === 'enable_campaign') {
      // žádná kampaň se nespustí, dokud není v celém účtu vyloučená vlastní značka (platí i pro Performance Max)
      try { await ensureAndRecord(googleAcc(ads), p.account_id, p.id) } catch (e) {
        await done('failed', { stage: 'brand', error: String(e.message || e).slice(0, 300) })
        throw new UserError('Vlastní značku se nepodařilo vyloučit v celém účtu, kampaň proto zůstala pozastavená. Důvod je u návrhu ve Velínu.')
      }
    }
    await execute(p.platform, ads, p.action, c, g.change, true)                 // nanečisto
    const response = await execute(p.platform, ads, p.action, c, g.change, false)   // naostro
    const after = (await liveCampaigns(p.platform, ads, account)).find((x) => String(x.id) === String(c.id))
    const ok = p.action === 'set_budget' ? Math.abs(Number(after?.budget_czk) - Number(g.change.to)) < 1
      : p.action === 'add_negative' ? true : after?.status === g.change.to
    must(await sb.from('mkt_ad_changes').insert({ proposal_id: p.id, account_id: p.account_id, action: p.action, before,
      after: { status: after?.status, budget_czk: after?.budget_czk }, response, ok }), 'záznam změny')
    await done(ok ? 'applied' : 'failed', { change: g.change, verified: ok })
    if (!ok) throw new UserError('Změna byla odeslána, ale kontrolní načtení ukazuje jiný stav — zkontrolujte kampaň ručně.')
    return { result: { applied: p.action, change: g.change } }
  } catch (e) {
    const cur = must(await sb.from('mkt_ad_proposals').select('status').eq('id', p.id).single(), 'návrh')
    if (cur.status === 'applying') await done('failed', { error: String(e.message || e).slice(0, 500) })
    e.final = true   // zápis do reklamního systému se nikdy neopakuje sám
    throw e
  }
}

export async function adsRollback(job, settings) {
  const ads = settings.ads || {}
  const p = must(await sb.from('mkt_ad_proposals').select('*').eq('id', job.payload?.proposal_id).single(), 'návrh')
  if (p.status !== 'applied') return { result: { skipped: `stav ${p.status}` } }
  writeAllowed(ads, p.platform)
  const ch = must(await sb.from('mkt_ad_changes').select('*').eq('proposal_id', p.id).eq('ok', true).is('rolled_back_at', null)
    .order('applied_at', { ascending: false }).limit(1).maybeSingle(), 'záznam změny')
  if (!ch) throw new UserError('K návrhu není záznam o provedené změně — nelze vrátit automaticky.')
  try {
    const account = p.platform === 'meta_ads' ? must(await sb.from('mkt_ad_accounts').select('external_id').eq('id', p.account_id).maybeSingle(), 'účet')?.external_id : null
    const c = (await liveCampaigns(p.platform, ads, account)).find((x) => String(x.id) === String(p.target?.campaign_id))
    if (!c) throw new UserError('Kampaň už v reklamním systému není.')
    let response
    if (p.action === 'set_budget') response = await execute(p.platform, ads, 'set_budget', c, { to: Number(ch.before.budget_czk) }, false)
    else if (p.action === 'pause_campaign' || p.action === 'enable_campaign') response = await execute(p.platform, ads, p.action, c, { to: ch.before.status }, false)
    else if (p.action === 'add_negative' && p.platform === 'google_ads') {
      const name = ch.response?.results?.[0]?.resourceName
      if (!name) throw new UserError('Neznám označení přidaného vylučujícího slova — odeberte ho ručně.')
      response = await google.removeCriterion(googleAcc(ads), name, false)
    } else throw new UserError('Tuto změnu neumím vrátit automaticky — vraťte ji ručně v reklamním systému.')
    must(await sb.from('mkt_ad_changes').update({ rolled_back_at: now() }).eq('id', ch.id), 'záznam vrácení')
    must(await sb.from('mkt_ad_changes').insert({ proposal_id: p.id, account_id: p.account_id, action: `rollback:${p.action}`, before: ch.after, after: ch.before, response, ok: true }), 'záznam vrácení')
    must(await sb.from('mkt_ad_proposals').update({ status: 'rolled_back' }).eq('id', p.id), 'zápis návrhu')
    return { result: { rolled_back: p.action } }
  } catch (e) { e.final = true; throw e }
}
