// Peníze v Marketingu: stropy (0 = bez stropu, tak je čte i pojistka) a ceny vyhodnocení v korunách.
import { czk } from './mktUi'

/** Strop útraty slovy. Pojistka (marketing-worker/src/ads/guard.js) hlídá jen stropy větší než 0. */
export const capText = (v) => (Number(v) > 0 ? czk(v) : 'bez stropu')
export const CAP_HINT = '0 = bez stropu, pojistka pak útratu neomezuje'

/** Cena v dolarech → Kč podle kurzu z nastavení výroby; bez kurzu zůstane v dolarech s vysvětlením. */
export function usdText(usd, settings) {
  if (usd == null) return ''
  const rate = Number(settings.studio?.usd_czk)
  return rate > 0 ? czk(Number(usd) * rate) : `${Number(usd).toLocaleString('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $ (kurz není v Nastavení vyplněný)`
}
/** Jsou povolené zápisy do reklamních systémů? */
export const writesOn = (ads) => ads.write_enabled === true && (ads.mode || 'shadow') !== 'shadow'
