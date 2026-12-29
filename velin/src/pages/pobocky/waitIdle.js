import { supabase } from '../../lib/supabase'
import { DEFAULT_SETTINGS } from '../fleetUpdateHelpers'

/** Nejdelší čekání na klid (s) z nastavení řídicích jednotek; stejná hodnota jako v Řídicích jednotkách pod seznamem poboček. */
export async function fetchWaitIdle() {
  const { data } = await supabase.from('kiosk_fleet_settings').select('wait_idle_s').eq('id', true).maybeSingle()
  return data?.wait_idle_s ?? DEFAULT_SETTINGS.wait_idle_s
}
