// ===== crypto-sync/admin-util.ts =====
// Společné pro akce Velínu (admin-actions.ts, refund-admin.ts): kontext volání, odpověď, RPC pod JWT volajícího.
import type { OpsEnv } from '../_shared/crypto/ops.ts'
import { cryptoSqlMissing } from '../_shared/crypto/request.ts'

// deno-lint-ignore no-explicit-any
type Sb = any
type Row = Record<string, unknown>
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
export const note = (v: unknown) => (typeof v === 'string' ? v.slice(0, 500) : null)

export type AdminCtx = { sb: Sb; caller: () => Sb; env: OpsEnv; service: boolean }
export type Result = { status: number; body: Row }
export const ok = (b: Row): Result => ({ status: b.success === false ? 400 : 200, body: b })

export async function callerRpc(a: AdminCtx, fn: string, args: Row): Promise<Row> {
  const { data, error } = await a.caller().rpc(fn, args)
  if (error) return { success: false, error: cryptoSqlMissing(error) ? 'crypto_unavailable' : 'rpc_failed' }
  return (data || { success: false, error: 'rpc_failed' }) as Row
}

export const refundRow = async (sb: Sb, id: string): Promise<Row | null> =>
  ((await sb.from('crypto_refunds').select('*').eq('id', id).maybeSingle()).data || null) as Row | null
