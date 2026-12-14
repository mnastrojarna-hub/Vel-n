// ===== crypto-payment/util.ts =====
// Společné pro moduly crypto-payment: odpovědi s CORS, typy volajícího, kontrola UUID.
export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
export const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
export const fail = (error: string, status = 400) => json({ success: false, error }, status)

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)

// deno-lint-ignore no-explicit-any
export type Sb = any
export type Row = Record<string, unknown>
export type Caller = { kind: 'service' | 'admin' | 'user' | 'none'; userId?: string }
export const privileged = (c: Caller) => c.kind === 'service' || c.kind === 'admin'
