// ===== mkt-admin/mediaLib.ts =====
// Společné pomůcky čtení z Meta Graph API pro zálohu (media.ts, mediaStats.ts): dotaz se stránkováním
// a očištění chybových hlášení od všeho, co by mohlo nést token.
import { apiError, call, type Row, type Settings } from '../_shared/mkt/core.ts'
import { graph } from '../_shared/mkt/net.ts'

export const list = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : [])
export const row = (v: unknown): Row => (v && typeof v === 'object' ? (v as Row) : {})
export const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))
export const uniq = (a: unknown[]): string[] => [...new Set(a.map(str).filter((u) => /^https:\/\//.test(u)))]
/** Z hlášení chyby pryč vše, co by mohlo nést token (adresa dotazu, samotný token). */
export const clean = (t: string): string => t.replace(/access_token=[^&\s"')]+/g, 'access_token=…').replace(/\bEA[A-Za-z0-9_-]{20,}/g, '…').slice(0, 300)

export type Got = { ok: boolean; data: Row; error: string; code: number }
/** Jeden dotaz na Graph API. `after` = značka další stránky (vrací ji `next`). */
export async function get(s: Settings, path: string, token: string, after = '', timeoutMs = 25000): Promise<Got> {
  const q = `${path}${path.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}${after ? `&after=${encodeURIComponent(after)}` : ''}`
  const r = await call(graph(s, q), {}, timeoutMs)
  return { ok: r.ok, data: r.data, error: r.ok ? '' : clean(apiError(r)), code: Number(row(r.data.error).code) || 0 }
}
/** Další stránka je jen tam, kde ji Graph API ohlásí odkazem „next“. */
export const next = (d: Row): string | null => (row(d.paging).next ? str(row(row(d.paging).cursors).after) || null : null)
export const page = (r: Got, items: Row[], extra: Row = {}): Row =>
  (r.ok ? { success: true, ok: true, items, next: next(r.data), ...extra } : { success: true, ok: false, error: r.error })
/** Zkusí dotazy po řadě od `from`; vrátí první úspěšný a jeho pořadí (další stránky pak jdou stejným dotazem). */
export async function firstOk(s: Settings, paths: string[], token: string, after: string, from = 0, timeoutMs = 25000): Promise<{ r: Got; variant: number }> {
  let r: Got = { ok: false, data: {}, error: 'žádný dotaz', code: 0 }
  for (let v = Math.min(Math.max(from, 0), paths.length - 1); v < paths.length; v++) {
    r = await get(s, paths[v], token, after, timeoutMs)
    if (r.ok || after) return { r, variant: v }   // další stránku jiným dotazem číst nelze
  }
  return { r, variant: paths.length - 1 }
}
