// Kampaně na Facebooku a Instagramu pro správce kampaní: aktuální stav, změna denního rozpočtu, pozastavení
// a zapnutí. Token Meta zná jen server (edge mkt-admin): čtení jde akcí meta_media, zápis akcí meta_ads,
// kde server znovu ověří, že je zápis ve Velínu zapnutý. Do protokolu běhu nejdou názvy, čísla ani částky.
import { UserError } from '../env.js'
import { askServer, all, hide } from './metaAsk.js'

const num = (v) => Number(v) || 0
const DEAD = /^(archived|deleted)$/
/** Nastavený stav kampaně (ne výsledný): po zapnutí Facebook chvíli hlásí „zpracovává se“. */
const state = (c) => (String(c?.status || '').toLowerCase() === 'active' ? 'enabled' : String(c?.status || '').toLowerCase() === 'paused' ? 'paused' : 'other')

/** Řádek kampaně z Facebooku → tvar pro pojistky (rozpočet v Kč; null = rozpočet je na sestavách). */
export function liveRow(c) {
  return { platform: 'meta_ads', id: String(c.id), name: String(c.name || ''), status: state(c),
    budget_czk: num(c.daily_budget) > 0 ? num(c.daily_budget) / 100 : null, shared_budget: false, budget_id: null, type: null }
}

/** Aktuální kampaně jednoho reklamního účtu (act_…), bez archivovaných a smazaných. */
export async function campaigns(account, ask = askServer) {
  const r = await all(ask, 'campaigns', account)
  if (r.error) throw new UserError(`Facebook nevydal stav kampaní: ${hide(r.error)}`)
  return r.items.filter((c) => !DEAD.test(String(c.effective_status || c.status || '').toLowerCase())).map(liveRow)
}

/** Jeden zápis přes server; dry = jen zkouška nanečisto (Facebook nic nezmění). */
export async function write(body, ask = askServer) {
  const d = await ask(body, fetch, 'meta_ads')
  if (d.ok !== true) throw new UserError(d.off ? 'Zápis do reklam na Facebooku je ve Velínu vypnutý. Nic se nezměnilo.' : `Facebook změnu odmítl: ${hide(d.error || 'neznámá chyba')}`)
  return d
}
export const setBudget = (id, czk, dry, ask) => write({ part: 'set_budget', id: String(id), daily_czk: Math.round(num(czk)), dry: dry === true }, ask)
export const setStatus = (id, to, dry, ask) => write({ part: 'set_status', id: String(id), to, dry: dry === true }, ask)
