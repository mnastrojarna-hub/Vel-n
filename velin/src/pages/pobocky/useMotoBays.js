import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { ask, tell } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'
import { MAX_MOTOS, SELF_SERVICE_MOTO_BAYS } from '../BranchHelpers'

/** Kolik kójí pobočka má: samoobslužná podle svých dveří (bez dveří podle výchozí šablony), obslužná kapacita pobočky. */
export function bayLimits(selfService, doors) {
  if (!selfService) return { bays: MAX_MOTOS, limit: MAX_MOTOS }
  const top = Math.max(0, ...(doors || []).filter(d => d.door_kind === 'motorcycle').map(d => Number(d.box_number) || 0))
  // Nižší počet dveří nesmí bránit přidělení další kóje — dveře se zakládají až podle čísel u motorek
  return { bays: top || SELF_SERVICE_MOTO_BAYS, limit: Math.max(top, SELF_SERVICE_MOTO_BAYS) }
}

// ─── Čísla kójí u motorek (motorcycles.box_number) ───
export function useMotoBays({ motos, limit, onRefresh }) {
  const [saving, setSaving] = useState(false)
  const sorted = [...motos].sort((a, b) => (a.box_number ?? Infinity) - (b.box_number ?? Infinity) || 0)
  const write = (id, n) => supabase.from('motorcycles').update({ box_number: n }).eq('id', id)

  async function run(fn) {
    setSaving(true)
    try { await fn(); onRefresh() } catch (e) { tell(staffErr(e, 'Číslo kóje se nepodařilo uložit.'), { danger: true }); onRefresh() } finally { setSaving(false) }
  }
  const must = async q => { const { error } = await q; if (error) throw error }

  /** Číslo z pole; prázdné = motorka bez kóje. */
  function commit(motoId, raw) {
    const text = String(raw ?? '').trim()
    const n = text === '' ? null : parseInt(text, 10)
    if (Number.isNaN(n)) return
    if (n != null && (n < 1 || n > limit)) { tell(`Číslo kóje musí být 1–${limit}.`); onRefresh(); return }
    run(() => must(write(motoId, n)))
  }

  function swap(a, b) {
    if (a < 0 || b < 0 || a >= sorted.length || b >= sorted.length) return
    const [mA, mB] = [sorted[a], sorted[b]]
    // Prohození přes dočasné −1, aby dvě motorky neměly na okamžik stejnou kóji
    run(async () => { await must(write(mA.id, -1)); await must(write(mB.id, mA.box_number)); await must(write(mA.id, mB.box_number)) })
  }

  async function autoAssign() {
    if (motos.length > limit) {
      tell(`Na pobočce je ${motos.length} motorek, ale jen ${limit} kójí — ty navíc není kam dát. Přesuňte je na jinou pobočku.`)
      return
    }
    if (!(await ask(`Přidělit všem motorkám na pobočce čísla kójí 1–${motos.length}?\nPřepíše i čísla, která už mají — motorky pak musí stát podle nich.`, { title: 'Přidělit čísla kójí', danger: true, confirmLabel: 'Přidělit' }))) return
    run(async () => { for (let i = 0; i < sorted.length; i++) await must(write(sorted[i].id, i + 1)) })
  }
  return { saving, sorted, commit, swap, autoAssign }
}
