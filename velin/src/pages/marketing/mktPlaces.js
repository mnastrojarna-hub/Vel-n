// Kde co v Marketingu je: 5 záložek, jejich pohledy a převod dřívějších adres (záložky psané česky, ?id= u dílu).
export const TABS = [
  { key: 'prehled', label: 'Přehled' }, { key: 'videa', label: 'Videa' }, { key: 'kampane', label: 'Kampaně' },
  { key: 'vysledky', label: 'Výsledky' }, { key: 'nastaveni', label: 'Nastavení' },
]
export const VIEWS = {
  videa: [{ key: 'dily', label: 'Díly' }, { key: 'prispevky', label: 'Zveřejněné příspěvky' }, { key: 'predlohy', label: 'Předlohy seriálu' }],
  vysledky: [{ key: 'reklama', label: 'Reklama a rezervace' }, { key: 'navstevnost', label: 'Návštěvnost webu' }, { key: 'web', label: 'Cesta k rezervaci na webu' },
    { key: 'appka', label: 'Cesta k rezervaci v appce' }, { key: 'ai', label: 'Návštěvy z AI' }],
  nastaveni: [{ key: 'zakladni', label: 'Základní' }, { key: 'pokrocile', label: 'Pokročilé' }, { key: 'pripojeni', label: 'Připojení služeb' }],
}
const OLD = {
  'Přehled': ['prehled'], 'Videa': ['videa'], 'Příspěvky': ['videa', 'prispevky'], 'Předlohy': ['videa', 'predlohy'],
  'Sítě': ['nastaveni', 'zakladni'], 'Kampaně': ['kampane'], 'Měření': ['vysledky'], 'Nastavení': ['nastaveni'],
}

/** Adresa → { tab, pohled, dil }. Návrat z přihlášení u Googlu (?state=gads-…) míří do Připojení služeb. */
export function readPlace(params) {
  if ((params.get('state') || '').startsWith('gads-')) return { tab: 'nastaveni', pohled: 'pripojeni', dil: null }
  const raw = params.get('tab') || '', old = OLD[raw]
  const tab = old ? old[0] : TABS.some(t => t.key === raw) ? raw : 'prehled'
  const want = params.get('pohled') || old?.[1], views = VIEWS[tab]
  const pohled = views ? (views.some(v => v.key === want) ? want : views[0].key) : null
  return { tab, pohled, dil: tab === 'videa' ? params.get('dil') || params.get('id') || null : null }
}

/** Místo → parametry adresy (výchozí hodnoty se nepíšou; ostatní parametry zůstanou). */
export function placeParams(prev, { tab, pohled = null, dil = null }) {
  const p = new URLSearchParams(prev)
  for (const k of ['tab', 'pohled', 'dil', 'id']) p.delete(k)
  // návrat z přihlášení u Googlu: jednorázový kód se nesmí vrátit do adresy
  if ((p.get('state') || '').startsWith('gads-')) for (const k of ['state', 'code', 'error', 'scope', 'authuser', 'prompt', 'iss', 'hd']) p.delete(k)
  if (tab !== 'prehled') p.set('tab', tab)
  if (pohled && VIEWS[tab]?.[0].key !== pohled) p.set('pohled', pohled)
  if (dil) p.set('dil', dil)
  return p
}

/** Dřívější adresa → nová (nebo null, když už nová je). Přihlášení Googlem si adresu uklidí samo. */
export function modernize(params) {
  if ((params.get('state') || '').startsWith('gads-')) return null
  return OLD[params.get('tab')] || params.get('id') ? placeParams(params, readPlace(params)) : null
}
