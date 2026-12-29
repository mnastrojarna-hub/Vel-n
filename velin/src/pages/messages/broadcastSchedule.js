// Automatické odesílání naplánovaných kampaní: hlavní vypínač v app_settings.broadcast_schedule (zapisuje jen RPC
// admin_set_broadcast_schedule), rozesílá server (SQL broadcast_tick → edge send-broadcast). Výchozí stav = VYPNUTO.
import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'

const LATE_MS = 12 * 3600 * 1000   // propadlý termín — stejně jako broadcast_tick

/** { ready, on, since, owner, reload } — chyba čtení i chybějící nastavení (databáze ho ještě nemá) = vypnuto a bez tlačítka. */
export function useBroadcastSchedule() {
  const [state, setState] = useState({ ready: false, on: false, since: null })
  const [owner, setOwner] = useState(false)
  const reload = useCallback(async () => {
    const { data } = await supabase.from('app_settings').select('value').eq('key', 'broadcast_schedule').maybeSingle()
    const v = data?.value || {}
    setState({ ready: !!data, on: v.enabled === true && !!v.since, since: v.since || null })
  }, [])
  useEffect(() => { reload(); supabase.rpc('is_superadmin').then(({ data }) => setOwner(data === true), () => {}) }, [reload])
  return { ...state, owner, reload }
}

export async function setBroadcastSchedule(enabled) {
  const { data, error } = await debugAction('campaigns.schedule', 'CampaignsTab', () => supabase.rpc('admin_set_broadcast_schedule', { p_enabled: enabled }), { enabled })
  if (error) throw error
  if (!data?.success) throw data
}

/** Odešle server naplánovanou kampaň sám? Založená před zapnutím nebo s termínem starším než 12 hodin nikdy. */
export function willSend(c, schedule) {
  return c.status === 'scheduled' && schedule.on && !!c.scheduled_at && new Date(c.created_at) >= new Date(schedule.since)
    && Date.now() - new Date(c.scheduled_at) < LATE_MS
}
