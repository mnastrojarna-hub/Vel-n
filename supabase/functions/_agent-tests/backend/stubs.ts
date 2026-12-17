// Pomocná data pro atrapy edge funkcí — čtou se z lokální DB (nikdy natvrdo).
import { PORTS, signJwt } from '../lib/config.ts'

let cached: Record<string, string> | null = null
export async function company(): Promise<Record<string, string>> {
  if (cached) return cached
  try {
    const key = await signJwt({ role: 'service_role' })
    const r = await fetch(`http://127.0.0.1:${PORTS.postgrest}/app_settings?key=eq.company_info&select=value`, {
      headers: { authorization: `Bearer ${key}` },
    })
    const rows = await r.json() as Array<{ value: Record<string, string> }>
    cached = rows?.[0]?.value || {}
  } catch { cached = {} }
  return cached!
}
