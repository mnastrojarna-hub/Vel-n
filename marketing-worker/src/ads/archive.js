// Úloha „ads_sync“ s payload.archive = true: záloha CELÉ historie účtu Google Ads (jen čte, nic nemění).
// Stáhne dnešní stav (kampaně, sestavy, inzeráty, klíčová slova, podklady, konverze…) a čísla v čase za všechny roky,
// uloží je jako tabulky CSV + úplná data JSON + obrázky do neveřejného úložiště; souhrn (roky, kampaně) do výsledku úlohy.
// Do protokolu běhu (je veřejný) jdou jen počty řádků — žádné názvy, částky ani čísla účtů.
import { saveSetting, pragueDay, addDays, sleep } from '../db.js'
import { hasGoogleAds, UserError } from '../env.js'
import * as google from './google.js'
import { STATS, STATE } from './archiveReports.js'
import { csv, imageList, saveImages, pack, ensureBucket, savePrivate, tmpDir, writeFile, rmDir } from './archiveFiles.js'

const FIRST_YEAR = 2001, MAX_MS = 35 * 60_000
const SEG = { den: 'segments.date', mesic: 'segments.month' }
const BASIC = /\.(name|impressions|clicks|cost_micros|conversions|conversions_value)$/
const hide = (s) => String(s || '').replace(/\d{6,}/g, '…').slice(0, 300)

export function buildQuery(def, fields, year, today) {
  const select = [...new Set([...def.k, ...fields, ...(SEG[def.p] ? [SEG[def.p]] : [])])].join(', ')
  if (def.p) return `SELECT ${select} FROM ${def.f} WHERE segments.date BETWEEN '${year}-01-01' AND '${String(year) === today.slice(0, 4) ? today : `${year}-12-31`}'`
  if (def.recent) return `SELECT ${select} FROM ${def.f} WHERE ${def.recent[0]} >= '${addDays(today, -def.recent[1])}' AND ${def.recent[0]} <= '${addDays(today, 1)}' ORDER BY ${def.recent[0]} DESC LIMIT 10000`
  return `SELECT ${select} FROM ${def.f}`
}

/** Google odmítl dotaz kvůli poli, které nezná nebo v této kombinaci nedovolí → seznam polí bez něj (jinak null). */
export function withoutRejected(err, fields) {
  if (err?.status !== 400) return null
  const text = [err.message, ...(err.errors || []).map((x) => x.message)].join(' ')
  if (/must be present|must be selected|EXPECTED_REFERENCED_FIELD/i.test(text)) return null
  const esc = (s) => s.replace(/[.]/g, '\\.')
  const named = (f) => new RegExp(`(^|[^a-z0-9_.])${esc(f)}($|[^a-z0-9_])`).test(text) || new RegExp(`'${esc(f.split('.').slice(1).join('.'))}'`).test(text)
  const rest = fields.filter((f) => !named(f))
  return rest.length < fields.length ? rest : null
}

/** Jeden dotaz s trpělivostí: výpadek a krátké omezení přečká, dlouhé omezení (denní limit) ohlásí. */
async function patient(q, query) {
  for (let n = 0; ; n++) {
    try { return await q(query) } catch (e) {
      const wait = Number(/Retry in (\d+) second/i.exec(e.message)?.[1] || 0)
      if (e.status === 429 || /RESOURCE_EXHAUSTED|RESOURCE_TEMPORARILY_EXHAUSTED/.test(e.message)) {
        if (n >= 3 || wait > 120) { e.quota = true; throw e }
        await sleep((wait || 20 * (n + 1)) * 1000)
      } else if ((!e.status || e.status >= 500) && n < 3) await sleep(5000 * (n + 1))
      else throw e
    }
  }
}

/** Stáhne jeden přehled (po rocích); pole, která Google odmítne, vynechá. */
export async function runReport(q, def, years, today) {
  let fields = [...def.a]
  const dropped = [], rows = []
  for (const year of def.p ? years : [null]) {
    for (let n = 0; ; n++) {
      try {
        const got = await patient(q, buildQuery(def, fields, year, today))
        for (const r of got) rows.push(def.p === 'rok' ? { rok: year, ...r } : r)
        break
      } catch (e) {
        let next = n < 12 ? withoutRejected(e, fields) : null
        if (!next && e.status === 400 && !e.quota && fields.some((f) => !BASIC.test(f))) next = fields.filter((f) => BASIC.test(f))   // poslední pokus: jen základ
        if (!next) throw e
        dropped.push(...fields.filter((f) => !next.includes(f))); fields = next
      }
    }
  }
  return { rows, dropped }
}

/** Roky, ve kterých účet něco zobrazil nebo utratil. */
export async function findYears(q, today) {
  const now = Number(today.slice(0, 4))
  try {
    const rows = await patient(q, `SELECT segments.year, metrics.impressions, metrics.cost_micros FROM customer WHERE segments.date BETWEEN '${FIRST_YEAR}-01-01' AND '${today}'`)
    return [...new Set(rows.map((r) => Number(r.segments?.year)).filter(Boolean))].sort()
  } catch (e) { if (e.quota || e.status === 401 || e.status === 403) throw e }
  const years = []
  for (let y = now; y >= FIRST_YEAR; y--) {
    const rows = await patient(q, `SELECT metrics.impressions, metrics.cost_micros FROM customer WHERE segments.date BETWEEN '${y}-01-01' AND '${y === now ? today : `${y}-12-31`}'`)
    if (rows.length) years.unshift(y)
  }
  return years
}

/** Názvy míst (kraje, města) k číslům, která se v datech objevila. */
async function placeNames(q, reports) {
  const ids = new Set()
  const take = (v) => { const m = /geoTargetConstants\/(\d+)/.exec(String(v || '')); if (m) ids.add(m[1]) }
  for (const r of reports) {
    if (!/^mista_|^cileni_kampani$/.test(r.n)) continue
    for (const row of r.rows) {
      take(row.segments?.geoTargetRegion); take(row.segments?.geoTargetCity); take(row.campaignCriterion?.location?.geoTargetConstant)
      for (const v of [row.geographicView?.countryCriterionId, row.userLocationView?.countryCriterionId]) if (v) ids.add(String(v))
    }
  }
  const list = [...ids].slice(0, 6000), rows = []
  for (let i = 0; i < list.length; i += 400) {
    rows.push(...await patient(q, `SELECT geo_target_constant.id, geo_target_constant.name, geo_target_constant.canonical_name, geo_target_constant.country_code, geo_target_constant.target_type FROM geo_target_constant WHERE geo_target_constant.id IN (${list.slice(i, i + 400).join(', ')})`))
  }
  return rows
}

/** Všechny přehledy → [{n, t, rows, dropped, error}], roky s provozem; `log` dostává jen počty. */
export async function collect(q, today, log = () => {}, started = Date.now()) {
  const years = await findYears(q, today)
  const reports = []
  let stopped = null
  for (const def of [...STATE, ...STATS]) {
    if (stopped) { reports.push({ n: def.n, t: def.t, rows: [], dropped: [], error: stopped }); continue }
    if (def.p && !years.length) { reports.push({ n: def.n, t: def.t, rows: [], dropped: [] }); continue }
    try {
      const got = await runReport(q, def, years, today)
      reports.push({ n: def.n, t: def.t, ...got })
      log(`  ${def.n}: ${got.rows.length} řádků${got.dropped.length ? ` (bez polí: ${got.dropped.join(', ')})` : ''}`)
    } catch (e) {
      reports.push({ n: def.n, t: def.t, rows: [], dropped: [], error: hide(e.message) })
      log(`  ${def.n}: nedostupné — ${hide(e.message)}`)
      if (e.quota) stopped = 'nestaženo — Google dnes další dotazy nepustil (denní limit); spusťte zálohu znovu zítra'
    }
    if (!stopped && Date.now() - started > MAX_MS) stopped = 'nestaženo — záloha trvala příliš dlouho; spusťte ji znovu'
  }
  try {
    const rows = await placeNames(q, reports)
    reports.push({ n: 'nazvy_mist', t: 'Číselník míst (kraje, města) k číslům v přehledech', rows, dropped: [] })
    log(`  nazvy_mist: ${rows.length} řádků`)
  } catch (e) { reports.push({ n: 'nazvy_mist', t: 'Číselník míst', rows: [], dropped: [], error: hide(e.message) }) }
  return { reports, years, partial: !!stopped }
}

const n = (v) => Number(v || 0)
const money = (v) => Math.round(n(v) / 10000) / 100
const add = (x, m) => { x.impressions += n(m?.impressions); x.clicks += n(m?.clicks); x.cost += money(m?.costMicros); x.conversions += n(m?.conversions); x.value += n(m?.conversionsValue) }
const blank = (o) => ({ ...o, impressions: 0, clicks: 0, cost: 0, conversions: 0, value: 0 })
const round = (x) => ({ ...x, cost: Math.round(x.cost), conversions: Math.round(x.conversions * 10) / 10, value: Math.round(x.value) })

/** Souhrn do Velínu: roky a kampaně za celou historii (částky v měně účtu). */
export function summary(reports) {
  const rowsOf = (name) => reports.find((r) => r.n === name)?.rows || []
  const years = new Map(), camps = new Map()
  for (const r of rowsOf('ucet_mesic')) {
    const y = String(r.segments?.month || '').slice(0, 4)
    if (!years.has(y)) years.set(y, blank({ year: y }))
    add(years.get(y), r.metrics)
  }
  const state = new Map(rowsOf('kampane').map((r) => [String(r.campaign?.id), r.campaign]))
  for (const r of rowsOf('kampane_den')) {
    const id = String(r.campaign?.id), day = r.segments?.date || ''
    if (!camps.has(id)) camps.set(id, blank({ id, name: r.campaign?.name || '', channel: String(r.campaign?.advertisingChannelType || '').toLowerCase(), status: String(state.get(id)?.status || r.campaign?.status || '').toLowerCase(), from: day, to: day }))
    const c = camps.get(id)
    add(c, r.metrics)
    if (day && day < c.from) c.from = day
    if (day > c.to) c.to = day
  }
  const days = rowsOf('ucet_den').map((r) => r.segments?.date).filter(Boolean).sort()
  return { from: days[0] || null, to: days.at(-1) || null, years: [...years.values()].sort((a, b) => a.year.localeCompare(b.year)).map(round),
    campaigns: [...camps.values()].sort((a, b) => b.cost - a.cost).slice(0, 300).map(round) }
}

const readme = (info, reports) => [
  `Záloha účtu Google Ads „${info.name}“ — pořízeno ${info.at}`, `Období dat: ${info.from || '—'} až ${info.to || '—'}`, '',
  'tabulky/  … totéž co v json/, ale jako tabulky pro Excel (oddělovač středník)',
  'json/     … úplná data přesně tak, jak je vydal Google', 'obrázky jsou v samostatném souboru zálohy', '',
  'Částky: sloupce končící na „Micros“ jsou v miliontinách měny účtu; hned vedle je stejný sloupec bez „Micros“ už přepočtený.',
  'Rozpočty: Google vydává jen DNEŠNÍ výši rozpočtů; skutečnou denní útratu za celou historii najdete v kampane_den.',
  'Historie změn: Google přes rozhraní vydává jen posledních 30 dní (zmeny_30_dni).', '', 'Soubory:',
  ...reports.map((r) => `  ${r.n} — ${r.t} — ${r.error ? `NEDOSTUPNÉ (${r.error})` : `${r.rows.length} řádků`}${r.dropped.length ? ` — bez polí: ${r.dropped.join(', ')}` : ''}`),
].join('\r\n')

/** Zapíše přehledy na disk a zabalí je → { tables, json, images } (každé { buf, ext, type }); images jen když nějaké jsou. */
export async function packAll(reports, info, fetcher) {
  const dir = await tmpDir()
  try {
    const text = readme(info, reports)
    for (const r of reports) {
      if (r.error) continue
      await writeFile(dir, `t/tabulky/${r.n}.csv`, csv(r.rows))
      await writeFile(dir, `j/json/${r.n}.json`, JSON.stringify(r.rows))
    }
    await writeFile(dir, 't/CTI_ME.txt', text); await writeFile(dir, 'j/CTI_ME.txt', text)
    const img = await saveImages(imageList(reports), `${dir}/o`, fetcher)
    const parts = []
    for (let p = 1; p <= img.parts; p++) parts.push(await pack(`${dir}/o/${p}`))
    return { tables: await pack(`${dir}/t`), json: await pack(`${dir}/j`), images: img.count ? { count: img.count, parts } : null }
  } finally { await rmDir(dir) }
}

/** Stav přihlášení ke Google Ads pro Velín (neveřejné nastavení): kterého uživatele přidat, když účet není vidět. */
const noteLogin = (ok) => saveSetting('google_ads_status', { ok, login_email: google.loginEmail(), at: new Date().toISOString() }).catch(() => {})
const ADD_USER = 'e-mail servisního účtu je potřeba přidat mezi uživatele účtu Google Ads (Velín → Marketing → Kampaně ho ukáže ke zkopírování)'

export async function adsArchive(job, settings) {
  const ads = settings.ads || {}
  if (!hasGoogleAds()) throw new UserError('Pro zálohu Google Ads chybí přístup (GOOGLE_ADS_SA_JSON v GitHub Secrets).')
  const li = google.loginInfo()
  console.log(`Přihlášení ke Googlu: ${li.kind === 'sa' ? `klíč servisního účtu (typ „${li.type}“, adresa servisního účtu: ${li.robot ? 'ano' : 'NE'}, soukromý klíč: ${li.has_key ? 'ano' : 'NE'})` : li.kind === 'oauth' ? 'Google účtem (trojice GOOGLE_ADS_CLIENT_ID / _SECRET / _REFRESH_TOKEN)' : 'GOOGLE_ADS_SA_JSON není platný JSON'}`)
  let customer = google.digits(ads.google_ads?.customer_id), login = google.digits(ads.google_ads?.login_customer_id), found = false
  if (!customer) {
    const list = await google.accessibleCustomers()
    if (!list.length) await noteLogin(false)
    if (list.length !== 1) throw new UserError(list.length ? `Přihlášení vidí ${list.length} účtů Google Ads — vyplňte ve Velínu (Marketing → Nastavení) číslo toho, který se má zálohovat.`
      : google.loginInfo().kind === 'oauth' ? 'Google účet, kterým jste se přihlásil ve Velínu (Nastavení → Google Ads — přihlášení Google účtem), nemá přístup k žádnému účtu Google Ads — přihlaste se tam znovu tím účtem, kterým do Google Ads běžně chodíte.'
        : `Přihlášení ke Googlu funguje, ale nevidí žádný účet Google Ads — ${ADD_USER}.`)
    customer = list[0]; found = true
  }
  let acc = { customer_id: customer, login_customer_id: login }
  let me
  try { [me] = await google.gaql(acc, 'SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.manager FROM customer LIMIT 1') } catch (e) {
    if (e.status !== 403) throw e
    await noteLogin(false)
    throw new UserError(`Google Ads přístup k účtu odmítl — ${ADD_USER}; je-li účet pod správcovským účtem, vyplňte ve Velínu i jeho číslo.`)
  }
  await noteLogin(true)
  if (me?.customer?.manager) {   // správcovský účet čísla nemá — vezme se jeho jediný reklamní účet
    const kids = await google.gaql(acc, "SELECT customer_client.id, customer_client.manager, customer_client.status FROM customer_client WHERE customer_client.manager = false AND customer_client.status = 'ENABLED'")
    if (kids.length !== 1) throw new UserError(`Číslo účtu patří správcovskému účtu, pod kterým je ${kids.length} reklamních účtů — vyplňte ve Velínu číslo reklamního účtu a číslo správcovského účtu zvlášť.`)
    acc = { customer_id: String(kids[0].customerClient.id), login_customer_id: customer }; login = customer; customer = acc.customer_id; found = true
  }
  if (found) await saveSetting('ads', { ...ads, google_ads: { ...ads.google_ads, customer_id: customer, login_customer_id: login || '' } })

  const today = pragueDay(), at = new Date().toISOString()
  console.log('Záloha Google Ads — přístup funguje, stahuji (do protokolu jdou jen počty řádků):')
  const got = await collect((query) => google.gaql(acc, query), today, (line) => console.log(line))
  const sum = summary(got.reports)
  const name = got.reports.find((r) => r.n === 'ucet')?.rows[0]?.customer?.descriptiveName || me?.customer?.descriptiveName || 'Google Ads'
  const packed = await packAll(got.reports, { name, at: today, from: sum.from, to: sum.to })
  await ensureBucket()
  const base = `google-ads/${customer}/${at.slice(0, 19).replace(/[:T]/g, '-')}/google-ads-${today}`
  const files = { tables: await savePrivate(`${base}-tabulky.${packed.tables.ext}`, packed.tables.buf, packed.tables.type), json: await savePrivate(`${base}-data.${packed.json.ext}`, packed.json.buf, packed.json.type) }
  if (packed.images) {   // obrázky jsou navíc — kdyby se některý balík neuložil, tabulky a data zůstávají
    files.images = { count: packed.images.count, parts: [] }
    try {
      for (const [i, p] of packed.images.parts.entries()) files.images.parts.push(await savePrivate(`${base}-obrazky-${i + 1}.${p.ext}`, p.buf, p.type))
    } catch (e) { files.images.error = hide(e.message); console.log(`  obrázky: uloženo ${files.images.parts.length} z ${packed.images.parts.length} balíků — ${hide(e.message)}`) }
  }
  const ok = got.reports.filter((r) => !r.error), rows = ok.reduce((s, r) => s + r.rows.length, 0)
  console.log(`Záloha uložena: ${ok.length} přehledů, ${rows} řádků, obrázků ${packed.images?.count || 0}, nedostupných přehledů ${got.reports.length - ok.length}${got.partial ? ' — NEÚPLNÁ' : ''}.`)
  return { result: {
    note: `Záloha Google Ads${got.partial ? ' (neúplná)' : ''}: ${ok.length} přehledů, ${rows.toLocaleString('cs-CZ')} řádků, ${packed.images?.count || 0} obrázků${sum.from ? `, data od ${sum.from} do ${sum.to}` : ', účet zatím nemá žádná čísla'}.`,
    archive: { at, account: name, currency: me?.customer?.currencyCode || 'CZK', partial: got.partial, rows, files, ...sum,
      reports: got.reports.map((r) => ({ n: r.n, t: r.t, rows: r.rows.length, ...(r.error ? { error: r.error } : {}), ...(r.dropped.length ? { dropped: r.dropped } : {}) })) },
  } }
}
