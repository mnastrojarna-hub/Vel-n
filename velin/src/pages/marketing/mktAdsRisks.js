// Které změny nastavení správce kampaní dovolují větší útratu nebo zásahy do reklam (ptáme se před uložením).
// Čistý výpočet: adsRisks(dosavadní, nové) → věty pro dotaz; prázdné pole = není se na co ptát.
import { capText } from './mktMoney'
import { rampSteps } from './MktRamp'
import { dateText } from '../../lib/format'

export const DAYS = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne']
export const MODE_LABEL = { shadow: 'Jen navrhuje, nic nemění', approve: 'Mění až po schválení', auto: 'Drobnosti sám, zbytek po schválení' }
const LEVEL = { shadow: 0, approve: 1, auto: 2 }
/** Strop 0 (nebo chybějící) = bez stropu = nejvyšší možný. */
const cap = (v) => (Number(v) > 0 ? Number(v) : Infinity)
const raised = (was, now) => cap(now) > cap(was)

export function adsRisks(a, b) {
  const out = [], mode = a.mode || 'shadow', today = new Date().toLocaleDateString('sv-SE')
  if (LEVEL[b.mode] !== LEVEL[mode]) out.push(`režim: „${MODE_LABEL[mode] || mode}“ → „${MODE_LABEL[b.mode] || b.mode}“`)
  if (b.write_enabled && !a.write_enabled) out.push('povolí se zápis: schválené návrhy se od této chvíle opravdu provedou (v mezích stropů). První změnu udělejte malou a zkontrolujte ji přímo v reklamním systému')
  if (b.mode === 'auto' && b.auto_tier === 2 && !(mode === 'auto' && Number(a.auto_tier) === 2)) out.push('správce bude rozpočty měnit i bez schválení')
  if (raised(a.daily_cap_czk, b.daily_cap_czk)) out.push(`denní strop: ${capText(a.daily_cap_czk)} → ${capText(b.daily_cap_czk)}`)
  if (raised(a.monthly_cap_czk, b.monthly_cap_czk)) out.push(`měsíční strop: ${capText(a.monthly_cap_czk)} → ${capText(b.monthly_cap_czk)}`)
  if (raised(a.meta_ads?.monthly_cap_czk, b.meta_ads?.monthly_cap_czk)) out.push(`měsíční strop Facebooku a Instagramu: ${capText(a.meta_ads?.monthly_cap_czk)} → ${capText(b.meta_ads?.monthly_cap_czk)}`)
  if (Number(b.max_change_pct) > Number(a.max_change_pct || 0)) out.push(`největší změna rozpočtu najednou: ${Number(a.max_change_pct) || 0} % → ${b.max_change_pct} %`)
  const joins = (k) => b[k]?.enabled && !a[k]?.enabled
  if (joins('meta_ads')) out.push('zapojí se Facebook a Instagram: kampaně se začnou pravidelně vyhodnocovat a vzniknou návrhy změn rozpočtů')
  if (joins('google_ads')) out.push('zapojí se Google Ads')
  if (joins('sklik')) out.push('zapojí se Sklik')
  const was = a.run_from || '', now = b.run_from || ''
  if (was > today && now < was) out.push(`pravidelné vyhodnocování začne ${now > today ? `už ${dateText(now)}` : 'hned'} místo ${dateText(was)} (každé vyhodnocení stojí peníze)`)
  if (JSON.stringify([rampSteps(a), [...(a.ramp?.skip || [])].sort()]) !== JSON.stringify([rampSteps(b), [...(b.ramp?.skip || [])].sort()])) {
    const s = rampSteps(b)
    out.push(`postupný náběh rozpočtu: ${s.length ? s.map(x => `od ${dateText(x.from)} ${x.pct} %`).join(', ') : 'žádný — nové kampaně hned na plném rozpočtu'}${b.ramp?.skip?.length ? ` (neplatí pro ${b.ramp.skip.map(k => (k === 'meta_ads' ? 'Facebook a Instagram' : 'Google Ads')).join(', ')})` : ''}`)
  }
  return out
}
