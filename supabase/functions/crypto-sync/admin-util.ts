// ===== crypto-sync/admin-util.ts =====
// Společné pro akce Velínu (admin-actions.ts, refund-admin.ts): kontext volání, odpověď, RPC pod JWT volajícího.
import { cryptoSqlMissing } from '../_shared/crypto/request.ts';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v)=>typeof v === 'string' && UUID.test(v);
export const note = (v)=>typeof v === 'string' ? v.slice(0, 500) : null;
export const ok = (b)=>({
    status: b.success === false ? 400 : 200,
    body: b
  });
export async function callerRpc(a, fn, args) {
  const { data, error } = await a.caller().rpc(fn, args);
  if (error) return {
    success: false,
    error: cryptoSqlMissing(error) ? 'crypto_unavailable' : 'rpc_failed'
  };
  return data || {
    success: false,
    error: 'rpc_failed'
  };
}
export const refundRow = async (sb, id)=>(await sb.from('crypto_refunds').select('*').eq('id', id).maybeSingle()).data || null;
