import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { isOnline } from './deviceOnline'
import { commandTarget, UNTRACKED } from './commandResult'

// ─── Příkazy řídicí jednotce (kiosk_commands) + jejich výsledek ───
// Vložení je beze změny (device_id, branch_id, command, params, created_by); navíc si pamatujeme id řádku a po 2,5 s,
// nejvýš minutu, se ptáme na `status` a `result` (tabulka není v realtime publikaci). Bez odeslaného příkazu se neptáme.
const POLL_MS = 2500
const WAIT_MS = 60 * 1000
const KEEP_DONE_MS = 2 * 60 * 1000

export function useUnitCommands(branchId, onError) {
  const [sent, setSent] = useState([])
  const [beat, setBeat] = useState(0)
  const err = useRef(onError)
  err.current = onError

  /** Zařadí příkaz; vrací true jen když se vložení povedlo (jednotka ho vyzvedne do 10 s). */
  const sendCommand = useCallback(async (device, command, params = {}) => {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const { data, error } = await supabase.from('kiosk_commands').insert({
        device_id: device.id, branch_id: branchId, command, params, created_by: user?.id || null,
      }).select('id').single()
      if (error) throw error
      if (!UNTRACKED.has(command)) {
        const row = { id: data?.id, deviceId: device.id, command, params, target: commandTarget(command, params), ts: Date.now(), status: 'pending', result: null, offline: !isOnline(device) }
        setSent(s => [row, ...s].slice(0, 20))
      }
      return true
    } catch (e) { err.current?.(e); return false }
  }, [branchId])

  useEffect(() => {
    const ids = sent.filter(c => c.id && c.status === 'pending' && Date.now() - c.ts < WAIT_MS).map(c => c.id)
    if (!ids.length) return undefined
    let alive = true
    const t = setTimeout(async () => {
      const { data } = await supabase.from('kiosk_commands').select('id, status, result, executed_at').in('id', ids)
      if (!alive) return
      const byId = Object.fromEntries((data || []).filter(r => r.status !== 'pending').map(r => [r.id, r]))
      if (Object.keys(byId).length) setSent(s => s.map(c => (byId[c.id] ? { ...c, status: byId[c.id].status, result: byId[c.id].result } : c)))
      setBeat(b => b + 1)
    }, POLL_MS)
    return () => { alive = false; clearTimeout(t) }
  }, [sent, beat])

  /** Poslední příkaz pro dané místo (dlaždice zóny, karta jednotky…); hotový po 2 minutách zmizí. */
  const lastCommand = useCallback((deviceId, target) => {
    const c = sent.find(x => (!deviceId || x.deviceId === deviceId) && x.target === target)
    return c && !(c.status === 'done' && Date.now() - c.ts > KEEP_DONE_MS) ? c : null
  }, [sent])

  return { sendCommand, lastCommand }
}
