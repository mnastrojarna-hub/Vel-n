// ===== crypto-payment/refund-actions.ts =====
// Stránka /vratka-krypto (odkaz z e-mailu, token = crypto_refunds.address_token; bez přihlášení):
//   {action:'refund_get', token}                     co se vrací (mince, množství, zamaskované číslo) + zda je adresa
//   {action:'refund_set', token, address, address2}  adresa zadaná dvakrát → kontrola formátu a sítě → uložení
// Adresu lze měnit, dokud vratka není odeslaná a odkaz platí (60 dní; pak `token_expired` → 410, nový odkaz pošle obsluha).
// O každé změně adresy jde zákazníkovi e-mail (SQL → crypto-sync refund_addr_notice). Adresa 0x… bez kontrolního
// zápisu velikosti písmen se přijme s `warning:'no_checksum'`. Plnou adresu ani token do logů nepíšeme.
import { validateAddress } from '../_shared/crypto/address-validate.ts';
import { cryptoSqlMissing } from '../_shared/crypto/request.ts';
import { refundPublic, tokenExpired } from '../_shared/crypto/refund.ts';
import { fail, isUuid, json } from './util.ts';
import { allow } from './limit.ts';
// '*' (ne výčet): sloupec token_expires_at přibyl až v SQL 20261214d1 — výčet by bez něj spadl
const REFUND_COLS = '*';
async function loadRefund(sb, token) {
  const { data, error } = await sb.from('crypto_refunds').select(REFUND_COLS).eq('address_token', token).maybeSingle();
  if (error) return {
    row: null,
    missing: cryptoSqlMissing(error)
  };
  return {
    row: data || null,
    missing: false
  };
}
export async function handleRefundGet(sb, body) {
  if (!isUuid(body.token)) return fail('not_found', 404);
  const { row, missing } = await loadRefund(sb, body.token);
  if (missing) return fail('crypto_unavailable', 503);
  if (!row) return fail('not_found', 404);
  return json({
    success: true,
    ...refundPublic(row)
  });
}
export async function handleRefundSet(sb, body) {
  if (!isUuid(body.token)) return fail('not_found', 404);
  if (!allow('rst:' + body.token, 8, 3600_000)) return fail('rate_limited', 429);
  const a1 = typeof body.address === 'string' ? body.address.trim() : '';
  const a2 = typeof body.address2 === 'string' ? body.address2.trim() : '';
  if (!a1) return fail('empty');
  if (a1 !== a2) return fail('address_mismatch');
  const { row, missing } = await loadRefund(sb, body.token);
  if (missing) return fail('crypto_unavailable', 503);
  if (!row) return fail('not_found', 404);
  if (row.status !== 'awaiting_address' && row.status !== 'ready') return json({
    success: false,
    error: 'wrong_status',
    status: row.status
  }, 409);
  if (tokenExpired(row)) return fail('token_expired', 410);
  const chk = validateAddress(row.asset, a1);
  if (!chk.ok) return fail(chk.error);
  const { data, error } = await sb.rpc('crypto_refund_set_address', {
    p_token: body.token,
    p_address: chk.address,
    p_by: 'customer'
  });
  if (error) return fail(cryptoSqlMissing(error) ? 'crypto_unavailable' : 'save_failed', cryptoSqlMissing(error) ? 503 : 500);
  const d = data || {};
  if (d.success !== true) {
    return json({
      success: false,
      error: d.error || 'save_failed',
      status: d.status ?? null
    }, d.error === 'wrong_status' ? 409 : d.error === 'token_expired' ? 410 : 400);
  }
  try {
    await sb.from('admin_audit_log').insert({
      admin_id: null,
      action: 'crypto_refund_address_set',
      entity_type: 'crypto_refund',
      entity_id: row.id,
      new_data: {
        by: 'customer',
        asset: row.asset
      }
    });
  } catch  {}
  const after = await loadRefund(sb, body.token);
  return json({
    success: true,
    ...refundPublic(after.row || {
      ...row,
      address: chk.address,
      status: 'ready'
    }),
    ...chk.warning ? {
      warning: chk.warning
    } : {}
  });
}
