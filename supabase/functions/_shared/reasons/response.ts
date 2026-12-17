// ===== _shared/reasons/response.ts — každá chybová odpověď funkce nese `message` (zákazník) + `staff_message` (obsluha) =====
// Obal kolem obsluhy požadavku: úspěšné odpovědi a odpovědi bez JSON pouští beze změny, k odmítnutí (HTTP ≥ 400 nebo
// `success:false`) doplní z registru text ke kódu (`code` → `error` → `reason`). Pole jsou jen PŘIDANÁ — `error`,
// `code` a vše ostatní zůstává, starší klienti se nemění. Výjimka z obsluhy = stabilní kód + text, nikdy holá 500.
import { explain, reasonLang, withReason } from './index.ts'

/** Jazyk zákazníka z těla požadavku (`locale` / `language` / `lang`); nezjištěno = čeština. */
export async function requestLang(req: Request | null): Promise<string> {
  if (!req) return 'cs'
  try {
    const b = await req.json()
    return reasonLang(b?.locale ?? b?.language ?? b?.lang)
  } catch { return 'cs' }
}

export async function reasonResponse(res: Response, lang?: unknown): Promise<Response> {
  const type = res.headers.get('content-type') || ''
  if (!type.includes('json')) return res
  let j: Record<string, unknown>
  try { j = await res.clone().json() } catch { return res }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return res
  if (res.status < 400 && j.success !== false) return res
  const out = withReason(j, lang)
  if (out === j) return res
  const headers = new Headers(res.headers)
  headers.delete('content-length')
  return new Response(JSON.stringify(out), { status: res.status, headers })
}

/** Obal `Deno.serve`: `fallback` = kód pro neošetřenou výjimku (výchozí internal_error). */
export async function withReasons(req: Request, handler: (req: Request) => Promise<Response>,
  o: { fallback?: string; cors?: Record<string, string>; source?: string } = {}): Promise<Response> {
  let probe: Request | null = null
  try { probe = req.method === 'POST' ? req.clone() : null } catch { probe = null }
  let res: Response
  try {
    res = await handler(req)
  } catch (e) {
    console.error(`[${o.source || 'edge'}] unhandled:`, (e as Error)?.message)
    const code = o.fallback || 'internal_error'
    const r = explain(code, await requestLang(probe))
    return new Response(JSON.stringify({ success: false, error: code, code, message: r.message, staff_message: r.staff_message }),
      { status: 500, headers: { ...(o.cors || {}), 'Content-Type': 'application/json' } })
  }
  if (!(res.headers.get('content-type') || '').includes('json')) return res
  try { return await reasonResponse(res, await requestLang(probe)) } catch { return res }
}
