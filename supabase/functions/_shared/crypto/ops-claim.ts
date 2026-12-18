// ===== _shared/crypto/ops-claim.ts =====
// H3: e-mail obsluze, když platba POPRVÉ potřebuje rozhodnutí člověka (stav „ke kontrole“ zapsaný v SQL — nedoplatek,
// dvojí platba, pozdní platba…) nebo když přišel převod, který se nepodařilo spárovat. Každou věc jednou: řádky
// vydává RPC crypto_claim_notifications (SQL 20261214d2) a rovnou si je označí. Volá crypto-sync na konci běhu
// a po akcích Velínu. Bez SQL (RPC chybí) nedělá nic. Adresy peněženek se do e-mailu nepíší.
// + vratka, u které zákazníkovi VYPRŠEL odkaz pro zadání adresy (RPC crypto_claim_expired_refund_links, SQL 20261215b1)
//   — jednou za každé vypršení; volá jen pravidelný běh crypto-sync.
import { ASSETS, type AssetCode, isAsset } from './assets.ts'
import { fmtCrypto, fmtCzk } from './math.ts'
import { notifyCryptoReview, type OpsEnv, sendOps } from './ops.ts'

// deno-lint-ignore no-explicit-any
type Sb = any
type Row = Record<string, unknown>

/** Důvod (crypto_payment_requests.reason) → nadpis a pokyn pro obsluhu. */
export const REVIEW_TEXT: Record<string, { title: string; text: string }> = {
  underpaid: { title: 'přišlo méně, než bylo požadováno',
    text: 'Zákazník poslal nižší částku a lhůta platby vypršela. Rozhodněte: přijmout (cíl se potvrdí), počkat na doplatek, nebo platbu vrátit.' },
  double_payment: { title: 'peníze přišly na dva požadavky téhož cíle',
    text: 'Zákazník zaplatil dvěma mincemi / dvakrát. Jednu platbu přijměte a druhou vraťte.' },
  late_rate: { title: 'pozdní platba — kurz se mezitím zhoršil',
    text: 'Platba přišla víc než hodinu po lhůtě a při dnešním kurzu má nižší hodnotu, než kolik stojí cíl. Rozhodněte: přijmout, nebo vrátit.' },
  late_rate_unknown: { title: 'pozdní platba — dnešní kurz není k dispozici',
    text: 'Platba přišla víc než hodinu po lhůtě a aktuální kurz mince není k dispozici, takže ji nešlo ocenit. Rozhodněte: přijmout, nebo vrátit.' },
  late_started: { title: 'pozdní platba — termín rezervace už začal',
    text: 'Platba přišla po lhůtě a rezervace už měla začít. Sama se neobnovila — domluvte se se zákazníkem a platbu přijměte, nebo vraťte.' },
  source_unavailable: { title: 'platbu nad 20 000 Kč nejde ověřit druhým zdrojem',
    text: 'Druhý nezávislý zdroj dat je přes hodinu nedostupný. Ověřte platbu ve své peněžence a potvrďte ji ručně (Přijmout), nebo počkejte a dejte Zpracovat znovu.' },
  manual: { title: 'platba předána obsluze', text: 'Platbu předala k rozhodnutí obsluha.' },
}
const reviewText = (reason: unknown) => REVIEW_TEXT[String(reason || '')] ||
  { title: 'platba čeká na rozhodnutí', text: `Platbu nešlo potvrdit automaticky (důvod: ${String(reason || 'neuveden')}). Rozhodněte: přijmout, zpracovat znovu, nebo vrátit.` }

function transfersHtml(list: Row[]): string {
  const rows = list.map((t) => {
    const a = isAsset(t.asset) ? ASSETS[t.asset as AssetCode] : null
    const amt = a ? fmtCrypto(String(t.amount ?? 0), a.chainDecimals > 8 ? 8 : Math.max(a.decimals, 6), a.symbol) : String(t.amount ?? '')
    return `<tr><td style="padding:6px 0;font-size:13px;color:#0f1a14">${a ? `${a.name} (${a.network})` : String(t.asset)}</td>` +
      `<td style="padding:6px 0;font-size:13px;font-weight:700;text-align:right">${amt}</td>` +
      `<td style="padding:6px 0 6px 10px;font-size:12px;color:#6b7280">${String(t.txid || '').slice(0, 12)}…${t.note ? ' — ' + String(t.note).slice(0, 120) : ''}</td></tr>`
  }).join('')
  return `<table style="width:100%;border-collapse:collapse;margin:0 0 12px">${rows}</table>`
}

/** Vyzvedne a rozešle upozornění. Vrací počty (pro odpověď běhu). Nikdy nevyhodí. */
export async function notifyClaimed(sb: Sb, env: OpsEnv): Promise<{ requests: number; transfers: number }> {
  let d: Row | null = null
  try {
    const { data, error } = await sb.rpc('crypto_claim_notifications')
    if (error) return { requests: 0, transfers: 0 }
    d = (data || null) as Row | null
  } catch { return { requests: 0, transfers: 0 } }
  const reqs = Array.isArray(d?.requests) ? d!.requests as Row[] : []
  const txs = Array.isArray(d?.transfers) ? d!.transfers as Row[] : []
  for (const r of reqs) {
    const t = reviewText(r.reason)
    await notifyCryptoReview(env, r, t.title, t.text)
  }
  if (txs.length) {
    await sendOps(env, `🔔 Krypto: ${txs.length === 1 ? 'příchozí převod' : txs.length + ' příchozí převody'} bez přiřazení`,
      `<h2 style="margin:0 0 8px;font-size:18px;color:#0f1a14">🔔 Příchozí převod, který nepatří k žádné čekající platbě</h2>
       <p style="margin:0 0 12px;color:#374151;font-size:14px">Na vaši peněženku přišly peníze, které se nepodařilo spárovat (jiná částka, platba po lhůtě,
       převod mimo systém). Peníze máte v peněžence — přiřaďte je k platbě, nebo označte jako nesouvisející.</p>${transfersHtml(txs)}
       <p style="margin:0;color:#6b7280;font-size:12px">Vyřízení: Velín → Finance → Krypto → K vyřešení.</p>`)
  }
  return { requests: reqs.length, transfers: txs.length }
}

/** H4: kurz, který se NEULOŽIL (zdroje se rozcházejí / mimo pásmo) — nejvýš 1× za 6 h (crypto_alert_due). */
export async function notifyRateWarnings(sb: Sb, env: OpsEnv, warnings: string[]): Promise<boolean> {
  if (!warnings.length) return false
  try {
    const { data, error } = await sb.rpc('crypto_alert_due', { p_key: 'rates_warn', p_hours: 6 })
    if (error || data !== true) return false
  } catch { return false }
  await sendOps(env, '⚠️ Krypto: kurz některých mincí se neuložil',
    `<h2 style="margin:0 0 8px;font-size:18px;color:#0f1a14">⚠️ Kurz se neuložil — mince se dočasně nenabízí</h2>
     <p style="margin:0 0 12px;color:#374151;font-size:14px">Zdroje kurzů se rozcházejí nebo vrátily hodnotu mimo rozumné pásmo. Kurz se proto
     nepřevzal; dokud se zdroje nesrovnají, zákazníkům se platba touto mincí nenabídne (starý kurz přestane platit po 15 minutách).</p>
     <ul style="margin:0 0 12px;padding-left:18px;color:#0f1a14;font-size:13px">${warnings.slice(0, 12).map((w) => `<li>${w}</li>`).join('')}</ul>
     <p style="margin:0;color:#6b7280;font-size:12px">Velín → Finance → Krypto. Pokud to trvá déle, ověřte kurzy na coingecko.com, coinpaprika.com, coinbase.com a coinmate.io.</p>`)
  return true
}

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))
const cell = (l: string, v: string) => `<tr><td style="padding:6px 0;color:#16a34a;font-weight:600;font-size:13px">${l}</td>` +
  `<td style="padding:6px 0;text-align:right;color:#0f1a14;font-weight:700;font-size:14px">${v}</td></tr>`

/** Cíl vratky pro obsluhu: rezervace / objednávka (číslo objednávky, jinak konec ID). */
function refundTarget(f: Row): string {
  const tail = (v: unknown) => String(v || '').slice(-8).toUpperCase()
  if (f.order_id) return 'objednávka ' + (f.order_number ? String(f.order_number) : '#' + tail(f.order_id))
  if (f.booking_id) return 'rezervace #' + tail(f.booking_id)
  return 'vratka #' + tail(f.id)
}

/**
 * Zákazníkovi vypršel odkaz pro zadání adresy vratky → e-mail obsluze, jednou za každé vypršení (řádky vydává a rovnou
 * označí RPC crypto_claim_expired_refund_links; po „poslat nový odkaz“ a dalším vypršení je vydá znovu).
 * Bez SQL 20261215b1 (RPC chybí / chyba) nedělá nic. Vrací počet odeslaných upozornění. Nikdy nevyhodí.
 */
export async function notifyExpiredRefundLinks(sb: Sb, env: OpsEnv): Promise<number> {
  let list: Row[] = []
  try {
    const { data, error } = await sb.rpc('crypto_claim_expired_refund_links')
    if (error) return 0
    const r = (data as Row | null)?.refunds
    list = Array.isArray(r) ? r as Row[] : []
  } catch { return 0 }
  for (const f of list) {
    const a = isAsset(f.asset) ? ASSETS[f.asset as AssetCode] : null
    const amount = (a ? fmtCrypto(String(f.amount_crypto ?? 0), a.decimals, a.symbol) : `${f.amount_crypto ?? ''} ${f.asset ?? ''}`) +
      ` = ${fmtCzk(Number(f.amount_czk) || 0)}`
    const who = [f.customer_name, f.customer_email].filter(Boolean).map(esc).join(', ') || 'neznámý'
    const until = f.token_expires_at ? new Date(String(f.token_expires_at)).toLocaleDateString('cs-CZ', { timeZone: 'Europe/Prague' }) : '—'
    const target = refundTarget(f)
    await sendOps(env, `🔔 Krypto vratka: ${target} — zákazníkovi vypršel odkaz pro zadání adresy`,
      `<h2 style="margin:0 0 8px;font-size:18px;color:#0f1a14">🔔 Vratka čeká — odkaz pro zadání adresy vypršel</h2>
       <p style="margin:0 0 12px;color:#374151;font-size:14px">Zákazník nezadal adresu své peněženky a odkaz z e-mailu už neplatí, takže vratku
       teď nemá jak převzít. Peníze zůstávají u vás, dokud adresu nezadá.</p>
       <table style="width:100%;border-collapse:collapse;margin:0 0 12px">${cell('Cíl', esc(target))}${cell('Zákazník', who)}
       ${cell('Částka vratky', esc(amount))}${cell('Mince', a ? `${a.name} (${a.network})` : esc(f.asset))}${cell('Odkaz platil do', until)}</table>
       <p style="margin:0;color:#0f1a14;font-size:14px;font-weight:600">Co s tím: ve Velínu → Finance → Krypto → vratky pošlete zákazníkovi nový odkaz.</p>`)
  }
  return list.length
}
