import { useState } from 'react'
import { Link } from 'react-router-dom'
import Button from '../../components/ui/Button'
import CryptoNoteDialog from '../accounting/crypto/CryptoNoteDialog'
import { debtWriteOff, refundDone, createOrder, rpcMissing } from './subscriptionApi'
import { MarkPaidModal } from './SubPayActions'
import { cryptoLink } from '../../lib/financeLinks'
import { errText, fmtKc } from './subscriptionFormat'
import { refreshOpenRefunds } from '../booking/refundBadgeStore'
import { useRefundSplit } from './subRefundSplit'

// Akce obsluhy nad pohledávkou a vratkou předplatného — sdílené detailem předplatitele i záložkami Pohledávky / Vratky.

/** Pohledávka: výzva k úhradě převodem (objednávka s QR; zaplacení potvrdí běžná cesta objednávky), zaplaceno mimo systém, odpis. */
export function DebtActions({ debt, sub = null, onChanged }) {
  const [dlg, setDlg] = useState(null)
  const [msg, setMsg] = useState(null)
  if (debt.status !== 'open') return null
  const subId = debt.subscription_id
  const s = sub || { ...(debt.subscriptions || {}), id: subId, number: debt.subscriptions?.number || '' }
  return (
    <div className="flex flex-wrap gap-1.5 items-center">
      <Button small onClick={() => setDlg('order')}>Výzva k úhradě</Button>
      {!rpcMissing('admin_subscription_mark_paid') && <Button small green onClick={() => setDlg('paid')}>Zaplaceno</Button>}
      <Button small onClick={() => setDlg('off')} style={{ color: '#b91c1c' }}>Odepsat</Button>
      {msg && <span className="text-xs font-bold" style={{ color: '#15803d' }}>{msg}</span>}
      {dlg === 'order' && (
        <CryptoNoteDialog title="Výzva k úhradě pohledávky" confirmLabel="Vystavit výzvu"
          text={<>Vytvoří se objednávka na {fmtKc(debt.amount)} k úhradě převodem / QR (platební údaje ze serveru). Po připsání platby se pohledávka uhradí sama
            (potvrzení platby objednávky: Finance → Banka nebo E-shop). Existuje-li už nezaplacená výzva, použije se znovu.</>}
          onClose={() => setDlg(null)}
          onConfirm={async () => {
            const r = await createOrder(subId, debt.kind === 'accelerated' ? 'accelerated' : 'installments')
            if (!r.ok) return { ok: false, text: errText(r) }
            setDlg(null); setMsg(`Výzva ${r.data?.order_number || ''} (${fmtKc(r.data?.amount)})${r.data?.reused ? ' — existující' : ''}`); onChanged?.()
            return { ok: true }
          }} />
      )}
      {dlg === 'paid' && <MarkPaidModal s={s} debts={[debt]} preset={`debt:${debt.id}`} only onClose={() => setDlg(null)} onDone={() => onChanged?.()} />}
      {dlg === 'off' && (
        <CryptoNoteDialog title="Odepsat pohledávku" confirmLabel="Odepsat" danger required
          text={`Pohledávka ${fmtKc(debt.amount)} se označí jako odepsaná (nevymáhá se). Akce se zapíše do časové osy.`}
          onClose={() => setDlg(null)}
          onConfirm={async (note) => {
            const r = await debtWriteOff(debt.id, note)
            if (!r.ok) return { ok: false, text: errText(r) }
            setDlg(null); onChanged?.(); return { ok: true }
          }} />
      )}
    </div>
  )
}

const REFUND_TEXT = {
  sent: (r, rest) => rest > 0
    ? `Krypto část vratky je odeslaná. Potvrďte, že zbývajících ${fmtKc(rest)} bylo ODESLÁNO převodem${r.bank_account ? ` na účet ${r.bank_account}` : ''} — tím se vratka uzavře. Do poznámky uveďte datum a účet.`
    : r.method === 'crypto'
    ? (r.crypto_refund_id
      ? <>Odeslání krypto vratky se potvrzuje ve <Link to={cryptoLink('refunds')} style={{ color: '#2563eb', fontWeight: 700 }}>Finance → Krypto → Vratky ↗</Link> (adresa, množství, ID transakce).
        Zde potvrzujte jen tehdy, když je tam vratka už odeslaná a tento řádek přesto zůstal otevřený — do poznámky uveďte ID transakce.</>
      : <>Tato vratka zatím <strong>čeká na adresu zákazníka</strong> (odkaz pro její zadání dostává e-mailem) — bez adresy ji nelze poslat.
        Potvrzujte jen tehdy, když jste ji prokazatelně odeslali jinou cestou; do poznámky uveďte minci, adresu a ID transakce.</>)
    : r.method === 'card' ? 'Potvrďte, že vratka na kartu proběhla (např. ručně ve Stripe, když automatická selhala).'
      : `Potvrďte, že vratka ${fmtKc(r.amount)} byla ODESLÁNA převodem${r.bank_account ? ` na účet ${r.bank_account}` : ''}.`,
  failed: () => 'Označit vratku jako neúspěšnou (např. neplatný účet) — zůstane v přehledu k vyřízení.',
  cancelled: () => 'Zrušit vratku (nebude se posílat). Uveďte důvod.',
}

/** Vratka: odesláno / selhalo / zrušit (admin_subscription_refund_done). */
export function RefundActions({ refund, onChanged }) {
  const [dlg, setDlg] = useState(null)
  const split = useRefundSplit(refund)
  if (!['pending', 'failed'].includes(refund.status)) return null
  const title = { sent: 'Vratka odeslána', failed: 'Vratka selhala', cancelled: 'Zrušit vratku' }
  // krypto část už odešla a zbývá doplatit převodem → potvrzuje se tady (ne ve Finance → Krypto)
  const rest = split && !split.cryptoOpen ? split.remainder : 0
  const crypto = refund.method === 'crypto' && !(rest > 0)
  return (
    <div className="flex flex-wrap gap-1.5">
      {crypto && refund.crypto_refund_id && <Link to={cryptoLink('refunds')} className="rounded-btn text-xs font-extrabold uppercase tracking-wide" style={{ padding: '6px 12px', background: '#74FB71', color: '#1a2e22', textDecoration: 'none' }}>Vyřídit v Krypto ↗</Link>}
      <Button small green={!crypto} onClick={() => setDlg('sent')}>{rest > 0 ? 'Zbytek odeslán převodem' : 'Odesláno'}</Button>
      {refund.status === 'pending' && <Button small onClick={() => setDlg('failed')}>Selhalo</Button>}
      <Button small onClick={() => setDlg('cancelled')} style={{ color: '#b91c1c' }}>Zrušit</Button>
      {dlg && (
        <CryptoNoteDialog title={title[dlg]} confirmLabel="Potvrdit" required={dlg === 'cancelled' || ((crypto || rest > 0) && dlg === 'sent')} danger={dlg === 'cancelled'}
          text={REFUND_TEXT[dlg](refund, rest)} onClose={() => setDlg(null)}
          onConfirm={async (note) => {
            const r = await refundDone(refund.id, dlg, note)
            if (!r.ok) return { ok: false, text: errText(r) }
            setDlg(null); refreshOpenRefunds(); onChanged?.(); return { ok: true }
          }} />
      )}
    </div>
  )
}
