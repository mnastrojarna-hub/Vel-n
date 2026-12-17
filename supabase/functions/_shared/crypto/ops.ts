// ===== _shared/crypto/ops.ts =====
// Provozní e-maily obsluze (info@motogo24.cz) — jen u UDÁLOSTI, kterou musí někdo vyřešit (platba k rozhodnutí,
// vratka) a u výpadku synchronizace / kurzů (nejvýš 1× za 24 h — rozhoduje SQL crypto_sync_end). Vzhled jako
// fio-sync/ops-mail.ts. Adresy peněženek se do mailu nepíší (jen zkrácené ID transakce a částky).
import { ASSETS, type AssetCode, isAsset } from './assets.ts'
import { fmtCrypto, fmtCzk } from './math.ts'

export type OpsEnv = { url: string; key: string }
const OPS_EMAIL = 'info@motogo24.cz'   // záloha, když app_settings.company_info nejde přečíst
const EMAIL_RX = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/
let opsTo: { at: number; to: string } | null = null

/** Adresa obsluhy = e-mail provozovatele z app_settings.company_info (jako ostatní provozní maily); čte se nejvýš
 *  1× za 10 min, bez nastavení / při chybě dosavadní pevná adresa. */
export async function opsEmail(env: OpsEnv): Promise<string> {
  if (opsTo && Date.now() - opsTo.at < 600_000) return opsTo.to
  let to = OPS_EMAIL
  try {
    const r = await fetch(env.url + '/rest/v1/app_settings?key=eq.company_info&select=value', { headers: { apikey: env.key, Authorization: 'Bearer ' + env.key } })
    if (r.ok) {
      const rows = await r.json() as Array<{ value?: unknown }>
      let v = rows?.[0]?.value
      if (typeof v === 'string') { try { v = JSON.parse(v) } catch { v = null } }
      const mail = String((v as Record<string, unknown> | null)?.email ?? '').trim()
      if (EMAIL_RX.test(mail)) to = mail
      opsTo = { at: Date.now(), to }
    }
  } catch { /* záloha */ }
  return to
}
const HINT = 'Velín → Finance → Krypto'
type Row = Record<string, unknown>

export async function sendOps(env: OpsEnv, subject: string, html: string): Promise<void> {
  try {
    await fetch(env.url + '/functions/v1/send-email', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.key, apikey: env.key },
      body: JSON.stringify({ to: await opsEmail(env), subject, raw_html: html }),
    })
  } catch (e) { console.warn('[crypto] ops mail failed:', (e as Error).message) }
}

const tr = (l: string, v: string) => `<tr><td style="padding:6px 0;color:#16a34a;font-weight:600;font-size:13px">${l}</td><td style="padding:6px 0;text-align:right;color:#0f1a14;font-weight:700;font-size:14px">${v}</td></tr>`
const short = (v: unknown) => String(v || '').slice(-8).toUpperCase()

export function targetLabel(r: Row): string {
  if (r.kind === 'shop_order') return 'objednávka #' + short(r.order_id)
  if (r.kind === 'surcharge') return 'doplatek rezervace #' + short(r.booking_id)
  if (r.kind === 'booking_change') return 'úprava rezervace #' + short(r.booking_id)
  return 'rezervace #' + short(r.booking_id)
}

function table(r: Row): string {
  const a = isAsset(r.asset) ? ASSETS[r.asset as AssetCode] : null
  const c = (v: unknown) => (a ? fmtCrypto(String(v ?? 0), a.decimals, a.symbol) : String(v ?? ''))
  const tx = Array.isArray(r.txids) ? (r.txids as string[]).map((t) => String(t).slice(0, 12) + '…').join(', ') : '—'
  return `<table style="width:100%;border-collapse:collapse;margin:0 0 12px">
    ${tr('Cíl', targetLabel(r))}${tr('Mince', a ? `${a.name} (${a.network})` : String(r.asset))}
    ${tr('Požadováno', `${c(r.amount_crypto)} = ${fmtCzk(Number(r.amount_czk))}`)}${tr('Přijato', c(r.received_crypto))}
    ${tr('Transakce', tx || '—')}${tr('Požadavek', short(r.id ?? r.request_id))}
  </table>`
}

/** Platba, kterou stroj NESMÍ potvrdit sám (duplicita, pozdní platba, uzavřený cíl, úpravu nešlo provést…). */
export async function notifyCryptoReview(env: OpsEnv, r: Row, title: string, text: string): Promise<void> {
  await sendOps(env, `🔔 Krypto: ${targetLabel(r)} čeká na obsluhu — ${title}`,
    `<h2 style="margin:0 0 8px;font-size:18px;color:#0f1a14">🔔 ${title}</h2>
     <p style="margin:0 0 12px;color:#374151;font-size:14px">${text}</p>${table(r)}
     <p style="margin:0;color:#6b7280;font-size:12px">Vyřízení: ${HINT} → K vyřešení.</p>`)
}

/** Výpadek / obnova synchronizace, zastaralé kurzy (o frekvenci rozhoduje SQL crypto_sync_end). */
export async function notifySync(env: OpsEnv, kind: 'failing' | 'recovered' | 'rates', info: { error?: string | null; failures?: number; stale?: string[] }): Promise<void> {
  const subj = kind === 'failing' ? `⚠️ Krypto: synchronizace selhává (${info.failures ?? '?'}× po sobě)`
    : kind === 'recovered' ? '✅ Krypto: synchronizace znovu běží' : `⚠️ Krypto: kurzy jsou zastaralé (${(info.stale || []).join(', ')})`
  const body = kind === 'failing'
    ? `Synchronizace plateb kryptoměnou opakovaně selhává. Poslední chyba: <strong>${String(info.error || '—').slice(0, 300)}</strong>. Platby se nepotvrzují, dokud se zdroj dat neobnoví (peníze nejsou ztracené — po obnově se dohledají).`
    : kind === 'recovered' ? 'Synchronizace plateb kryptoměnou znovu běží; zachycené platby se dohledají automaticky.'
    : 'Kurzy vybraných mincí jsou starší než 30 minut — zákazníkům se platba touto mincí nenabízí, dokud se kurz neobnoví.'
  await sendOps(env, subj, `<h2 style="margin:0 0 8px;font-size:18px;color:#0f1a14">${subj}</h2><p style="margin:0 0 12px;color:#374151;font-size:14px">${body}</p><p style="margin:0;color:#6b7280;font-size:12px">${HINT}</p>`)
}
