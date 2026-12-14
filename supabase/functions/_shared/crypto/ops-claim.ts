// ===== _shared/crypto/ops-claim.ts =====
// H3: e-mail obsluze, když platba POPRVÉ potřebuje rozhodnutí člověka (stav „ke kontrole“ zapsaný v SQL — nedoplatek,
// dvojí platba, pozdní platba…) nebo když přišel převod, který se nepodařilo spárovat. Každou věc jednou: řádky
// vydává RPC crypto_claim_notifications (SQL 20261214d2) a rovnou si je označí. Volá crypto-sync na konci běhu
// a po akcích Velínu. Bez SQL (RPC chybí) nedělá nic. Adresy peněženek se do e-mailu nepíší.
import { ASSETS, type AssetCode, isAsset } from './assets.ts'
import { fmtCrypto } from './math.ts'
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
     <p style="margin:0;color:#6b7280;font-size:12px">Velín → Finance → Krypto. Pokud to trvá déle, ověřte kurzy na coingecko.com a coinpaprika.com.</p>`)
  return true
}
