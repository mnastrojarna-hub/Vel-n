// Zpětné párování rezervací s návštěvou webu, která je přivedla — čisté funkce (bez databáze).
// Web si ke každé návštěvě zapisuje denní otisk návštěvníka (bez cookies), odkud přišel a případné označení
// kampaně v odkazu. Rezervace z webu končí na stránce potvrzení → podle času se pozná, který návštěvník to byl.

/** Konce adres stránky potvrzení a rezervačního formuláře ve všech jazycích webu. */
export const CONF = ['potvrzeni', 'confirmation', 'bestaetigung', 'confirmacion', 'bevestiging', 'potwierdzenie']
export const FORM = ['rezervace', 'booking', 'reservierung', 'reserva', 'reservation', 'reservering', 'rezerwacja']
export const pathFilter = (ends) => ends.map((p) => `path.like.*${p}`).join(',')

const IN_APP = [[/Instagram/i, 'instagram'], [/FBAN|FBAV|FB_IAB|FB4A|FBIOS/, 'facebook']]
/** Prohlížeč uvnitř aplikace Facebooku / Instagramu (odkaz otevřený přímo v síti). */
export const inApp = (ua) => IN_APP.find(([re]) => re.test(String(ua || '')))?.[1] || ''

const NAMED = [[/instagram|^ig$/, 'instagram'], [/facebook|^fb$|^meta$|fb\.com|messenger/, 'facebook'], [/google|doubleclick/, 'google'],
  [/seznam|sklik/, 'seznam'], [/youtube|youtu\.be/, 'youtube'], [/tiktok/, 'tiktok'], [/slevomat/, 'slevomat'], [/bing|duckduckgo|yahoo|ecosia|startpage|qwant|brave/, 'jiny_vyhledavac']]
const named = (s) => NAMED.find(([re]) => re.test(s))?.[1] || ''
const OTHER = { search: 'jiny_vyhledavac', social: 'jina_sit', referral: 'jiny_web' }
/** Platební brána a ověření karty u banky: návrat z platby není příchod odjinud (jinak by přebil skutečný zdroj). */
const GATEWAY = /(^|\.)stripe\.com$|(^|\.)stripe\.network$|3dsecure|3ds\.|acs\./

/** Zdroj jedné návštěvy: označení v odkazu → odkud člověk přišel → prohlížeč uvnitř aplikace sítě → napřímo. */
export function sourceOf(v) {
  const utm = String(v?.utm_source || '').toLowerCase().trim(), dom = String(v?.referrer_domain || '').toLowerCase()
  if (utm) return { zdroj: named(utm) || utm.slice(0, 40), podle: 'oznaceni_v_odkazu' }
  if (GATEWAY.test(dom)) return { zdroj: '', podle: '' }
  if (OTHER[v?.referrer_type] && dom) return { zdroj: named(dom) || OTHER[v.referrer_type], podle: 'odkud_prisel' }
  if (v?.referrer_type === 'internal') return { zdroj: '', podle: '' }   // přechod uvnitř webu — není to příchod
  const app = inApp(v?.user_agent)
  return app ? { zdroj: app, podle: 'prohlizec_v_aplikaci' } : { zdroj: 'primo', podle: '' }
}

/**
 * Který návštěvník stránky potvrzení patří k rezervaci: první, kdo na ni přišel po založení rezervace (do 30 minut).
 * Víc různých lidí v tom okně = shoda je nejistá.
 */
export function pickVisitor(createdAt, visits, { before = 60_000, after = 30 * 60_000 } = {}) {
  const t = Date.parse(createdAt)
  const hits = (visits || []).map((v) => ({ ...v, dt: Date.parse(v.ts) - t })).filter((v) => v.dt >= -before && v.dt <= after).sort((a, b) => a.dt - b.dt)
  if (!hits.length) return null
  const people = new Set(hits.map((v) => `${v.host}|${v.visitor_hash}`))
  return { host: hits[0].host, visitor_hash: hits[0].visitor_hash, sure: people.size === 1 }
}

/**
 * Náhradní shoda bez stránky potvrzení (platba dokončená později): kdo byl před založením na formuláři.
 * Vyplnění formuláře chvíli trvá — kdo ho načetl méně než 45 s před založením rezervace, ji skoro jistě neudělal
 * (ze sezóny 2026: třetina takových „shod“ byl jen člověk z reklamy, který načetl jednu stránku). Bere se proto
 * nejbližší návštěvník, který byl na formuláři aspoň 45 s předem; teprve když žádný není, ten nejbližší.
 */
export function pickFormVisitor(createdAt, visits, { fill = 45_000 } = {}) {
  const t = Date.parse(createdAt)
  const hits = (visits || []).map((v) => ({ ...v, dt: t - Date.parse(v.ts) })).filter((v) => v.dt >= -60_000 && v.dt <= 40 * 60_000).sort((a, b) => a.dt - b.dt)
  if (!hits.length) return null
  const people = new Set(hits.map((v) => `${v.host}|${v.visitor_hash}`))
  const pick = hits.find((v) => v.dt >= fill) || hits[0]
  return { host: pick.host, visitor_hash: pick.visitor_hash, sure: people.size === 1 }
}

/**
 * Z návštěv jednoho člověka v den rezervace (seřazených podle času) vybere zdroj:
 * poslední příchod odjinud než „napřímo“ před založením rezervace; když žádný není, první příchod dne.
 */
export function sessionSource(visits, createdAt) {
  const t = Date.parse(createdAt)
  const before = (visits || []).filter((v) => Date.parse(v.ts) <= t + 60_000)
  const list = before.length ? before : (visits || [])
  if (!list.length) return null
  const entries = list.map((v) => ({ v, ...sourceOf(v) })).filter((x) => x.zdroj)
  const first = entries[0] || { v: list[0], zdroj: 'primo', podle: '' }
  const last = [...entries].reverse().find((x) => x.zdroj !== 'primo') || first
  const v = last.v
  return {
    zdroj: last.zdroj, podle: last.podle, prvni_zdroj: first.zdroj,
    vsechny_zdroje: [...new Set(entries.map((x) => x.zdroj))].join(', '),
    oznaceni_zdroj: v.utm_source || '', oznaceni_druh: v.utm_medium || '', oznaceni_kampan: v.utm_campaign || '',
    odkud_domena: v.referrer_domain || '', v_aplikaci: inApp(v.user_agent), zarizeni: v.device || '', prvni_stranka: String(list[0].path || '').slice(0, 120),
    stranek: list.length, minut_od_prichodu: Math.max(0, Math.round((t - Date.parse(list[0].ts)) / 60_000)),
  }
}

const PAID = new Set(['paid', 'partial_refund'])
const pragueDay = (iso) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date(iso))
const days = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1 : '')

/** Řádek tabulky pro jednu rezervaci — bez čísla rezervace a bez údajů o zákazníkovi. */
export function bookingRow(b, match, src) {
  const den = pragueDay(b.created_at), web = (b.booking_source || 'app') === 'web'
  return {
    den, mesic: den.slice(0, 7), kanal: web ? 'web' : 'aplikace', druh: b.booking_kind === 'gear' ? 'jen_vybava' : 'motorka',
    stav: b.status || '', platba: b.payment_status || '', zaplaceno: PAID.has(String(b.payment_status)) ? 1 : 0, castka: Number(b.total_price || 0),
    zacatek: b.start_date ? String(b.start_date).slice(0, 10) : '', dni: days(b.start_date, b.end_date),
    shoda: !web ? '' : !match ? 'zadna' : match.kind,
    zdroj: !web ? 'aplikace' : src?.zdroj || 'nezjisteno', zdroj_podle: src?.podle || '', prvni_zdroj: src?.prvni_zdroj || '', vsechny_zdroje: src?.vsechny_zdroje || '',
    oznaceni_zdroj: src?.oznaceni_zdroj || '', oznaceni_druh: src?.oznaceni_druh || '', oznaceni_kampan: src?.oznaceni_kampan || '',
    odkud_domena: src?.odkud_domena || '', v_aplikaci: src?.v_aplikaci || '', zarizeni: src?.zarizeni || '', prvni_stranka: src?.prvni_stranka || '',
    stranek: src?.stranek ?? '', minut_od_prichodu: src?.minut_od_prichodu ?? '', domena: match?.host || '',
  }
}

/** Souhrn: měsíc × zdroj → rezervace, zaplacené, tržby ze zaplacených. */
export function summarize(rows) {
  const m = new Map()
  for (const r of rows) {
    const k = `${r.mesic}|${r.zdroj}`
    const x = m.get(k) || { mesic: r.mesic, zdroj: r.zdroj, rezervaci: 0, zaplacenych: 0, trzby: 0 }
    x.rezervaci++
    if (r.zaplaceno) { x.zaplacenych++; x.trzby += r.castka }
    m.set(k, x)
  }
  return [...m.values()].sort((a, b) => a.mesic.localeCompare(b.mesic) || b.trzby - a.trzby)
}
