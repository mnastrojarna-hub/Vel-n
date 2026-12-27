// Úloha „measure“ s payload.sources_export: podklad k rozboru reklamy — ke každé rezervaci zpětně dohledá,
// odkud ten den člověk na web přišel (záznam návštěv visitor_log, bez cookies), a spočítá příchody na web
// podle zdroje po měsících. Jen čte. Tabulky jdou do neveřejného úložiště; v protokolu běhu jsou jen počty.
// V tabulkách není číslo rezervace ani žádný údaj o zákazníkovi.
import { sb, must, pragueDay } from './db.js'
import { csv, pack, ensureBucket, savePrivate, tmpDir, writeFile, rmDir } from './ads/archiveFiles.js'
import { CONF, FORM, pathFilter, pickVisitor, pickFormVisitor, sessionSource, bookingRow, summarize } from './sourcesMatch.js'

const BOOKING_COLS = 'id, created_at, total_price, payment_status, status, booking_source, booking_kind, start_date, end_date'
const VISIT_COLS = 'ts, path, referrer_type, referrer_domain, utm_source, utm_medium, utm_campaign, user_agent, device'
const iso = (ms) => new Date(ms).toISOString()

async function loadBookings(from) {
  const out = []
  for (let page = 0; page < 200; page++) {
    const rows = must(await sb.from('bookings').select(BOOKING_COLS).gte('created_at', `${from}T00:00:00Z`).or('is_test.is.null,is_test.eq.false')
      .order('created_at').range(page * 1000, page * 1000 + 999), 'rezervace')
    out.push(...rows)
    if (rows.length < 1000) break
  }
  return out
}

/** Najde návštěvníka, který rezervaci založil, a vrátí jeho návštěvy toho dne. */
async function trace(b) {
  const t = Date.parse(b.created_at)
  const near = async (ends, a, z) => must(await sb.from('visitor_log').select('ts, host, visitor_hash').gte('ts', iso(t + a)).lte('ts', iso(t + z)).or(pathFilter(ends)).limit(200), 'návštěvy')
  let who = pickVisitor(b.created_at, await near(CONF, -60_000, 30 * 60_000)), kind = who ? (who.sure ? 'jista' : 'vice_lidi_v_okne') : ''
  if (!who) {
    who = pickFormVisitor(b.created_at, await near(FORM, -40 * 60_000, 60_000))
    kind = who ? (who.sure ? 'odhad_z_formulare' : 'odhad_vice_lidi') : ''
  }
  if (!who?.visitor_hash) return { match: null, src: null }
  const visits = must(await sb.from('visitor_log').select(VISIT_COLS).eq('host', who.host).eq('visitor_hash', who.visitor_hash)
    .gte('ts', iso(t - 24 * 3600_000)).lte('ts', iso(t + 15 * 60_000)).order('ts').limit(400), 'návštěvy člověka')
  return { match: { kind, host: who.host }, src: sessionSource(visits, b.created_at) }
}

async function pool(items, size, fn) {
  const out = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i) }
  }))
  return out
}

// Příchody na web podle zdroje (řádek = načtení stránky s příchodem odjinud, ne přechod uvnitř webu).
const CLASSES = [
  ['vse', null],
  ['facebook', 'referrer_domain.ilike.*facebook*,referrer_domain.ilike.*fb.com*,utm_source.ilike.*facebook*,utm_source.eq.fb,user_agent.like.*FBAN*,user_agent.like.*FBAV*,user_agent.like.*FB_IAB*'],
  ['instagram', 'referrer_domain.ilike.*instagram*,utm_source.ilike.*instagram*,utm_source.eq.ig,user_agent.like.*Instagram*'],
  ['google', 'referrer_domain.ilike.*google*,utm_source.ilike.*google*'],
  ['seznam', 'referrer_domain.ilike.*seznam*,utm_source.ilike.*seznam*,utm_source.ilike.*sklik*'],
  ['primo', 'referrer_type.eq.direct'],
]
const nextMonth = (m) => { const d = new Date(`${m}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 7) }

async function visitCounts(fromMonth, toMonth, deadline) {
  const rows = [], notes = []
  for (let m = fromMonth; m <= toMonth; m = nextMonth(m)) {
    const row = { mesic: m }
    for (const [name, filter] of CLASSES) {
      if (Date.now() > deadline) { row[name] = ''; continue }
      let q = sb.from('visitor_log').select('ts', { count: 'exact', head: true }).gte('ts', `${m}-01T00:00:00Z`).lt('ts', `${nextMonth(m)}-01T00:00:00Z`).neq('referrer_type', 'internal')
      if (filter) q = q.or(filter)
      const { count, error } = await q
      if (error) { row[name] = ''; if (notes.length < 3) notes.push(`Příchody ${m} se nepodařilo spočítat (${String(error.message || error.code).slice(0, 80)}).`) } else row[name] = count ?? 0
    }
    rows.push(row)
  }
  return { rows, notes }
}

export async function sourcesExport(job) {
  const today = pragueDay(), at = new Date().toISOString()
  const from = /^\d{4}-\d{2}-\d{2}$/.test(job?.payload?.from || '') ? job.payload.from : '2026-01-01'
  const bookings = await loadBookings(from)
  let failed = 0
  const rows = await pool(bookings, 6, async (b) => {
    if ((b.booking_source || 'app') !== 'web') return bookingRow(b, null, null)
    try { const { match, src } = await trace(b); return bookingRow(b, match, src) } catch { failed++; return bookingRow(b, null, null) }
  })
  const visits = await visitCounts(from.slice(0, 7), today.slice(0, 7), Date.now() + 8 * 60_000)
  const notes = [...visits.notes, ...(failed ? [`U ${failed} rezervací se návštěvy nepodařilo načíst.`] : [])]
  const web = rows.filter((r) => r.kanal === 'web'), matched = web.filter((r) => r.shoda && r.shoda !== 'zadna'), sure = web.filter((r) => r.shoda === 'jista')

  const dir = await tmpDir()
  let file
  try {
    await ensureBucket()
    await writeFile(dir, 'rezervace_zdroj.csv', csv(rows))
    await writeFile(dir, 'souhrn_mesic_zdroj.csv', csv(summarize(rows)))
    await writeFile(dir, 'prichody_na_web_mesic.csv', csv(visits.rows))
    const p = await pack(dir)
    file = await savePrivate(`rezervace-zdroje/${at.slice(0, 19).replace(/[:T]/g, '-')}/rezervace-zdroje-${today}.${p.ext}`, p.buf, p.type)
  } finally { await rmDir(dir) }

  const counts = { bookings: rows.length, web: web.length, matched: matched.length, sure: sure.length, months: visits.rows.length }
  console.log(`Rezervace a zdroje — rezervací ${counts.bookings}, z webu ${counts.web}, dohledaný zdroj ${counts.matched} (jistě ${counts.sure}), měsíců ${counts.months}${notes.length ? `; poznámek ${notes.length}` : ''}`)   // jen počty
  return { result: { note: `Podklad „rezervace a jejich zdroj“: ${counts.bookings} rezervací od ${from}, u ${counts.matched} z ${counts.web} webových dohledaný zdroj.`,
    sources_export: { at, from, ...counts, files: [file], notes } } }
}
