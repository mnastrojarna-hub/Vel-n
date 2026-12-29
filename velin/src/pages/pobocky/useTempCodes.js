import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { isMissingRelation, fmtPragueWhen } from '../booking/kioskReturnHelpers'

const COLS = 'id, door_id, booking_id, code, valid_from, valid_until, note, created_at, revoked_at, use_count, last_used_at'

/** Stav krátkodobého kódu pro zobrazení (o platnosti rozhoduje server a jednotka) — stejné znění jako v detailu rezervace. */
export function tempCodeState(c, now) {
  if (c.revoked_at) return { live: false, label: `Zrušen ${fmtPragueWhen(c.revoked_at)}`, tone: 'gray' }
  const until = Date.parse(c.valid_until), from = Date.parse(c.valid_from)
  if (Number.isFinite(until) && until < now) return { live: false, label: `Vypršel ${fmtPragueWhen(c.valid_until)}`, tone: 'gray' }
  if (Number.isFinite(from) && from > now) return { live: true, label: `Platí od ${fmtPragueWhen(c.valid_from)}`, tone: 'amber' }
  return { live: true, label: `Platí do ${fmtPragueWhen(c.valid_until)}`, tone: 'green' }
}

// ─── Krátkodobé kódy celé pobočky (branch_temp_codes, posledních 30) — vydané z rezervace i odsud ───
export function useTempCodes(branchId, enabled) {
  const [codes, setCodes] = useState([])
  const [available, setAvailable] = useState(true)
  const [error, setError] = useState(null)
  const [now, setNow] = useState(() => Date.now())

  const load = useCallback(async () => {
    const q = cols => supabase.from('branch_temp_codes').select(cols).eq('branch_id', branchId).order('created_at', { ascending: false }).limit(30)
    let { data, error: e } = await q(`${COLS}, branch_doors(door_kind, box_number, label)`)
    if (e?.code === 'PGRST200') ({ data, error: e } = await q(COLS))   // vazba na dveře ještě není známá → název doplní seznam dveří
    setNow(Date.now())
    if (e) { if (isMissingRelation(e)) setAvailable(false); else setError(e); return }
    setAvailable(true); setError(null); setCodes(data || [])
  }, [branchId])
  useEffect(() => { if (enabled) load() }, [enabled, load])

  // Dokud nějaký kód platí, obnovit každých 30 s (tabulka není v realtime publikaci)
  const live = codes.filter(c => tempCodeState(c, now).live).length
  useEffect(() => {
    if (!live) return undefined
    const t = setInterval(load, 30000)
    return () => clearInterval(t)
  }, [live > 0, load])   // eslint-disable-line react-hooks/exhaustive-deps

  return { codes, available: enabled && available, error, now, live, load }
}
