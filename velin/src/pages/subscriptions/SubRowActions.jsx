import { useState } from 'react'
import Button from '../../components/ui/Button'
import CryptoNoteDialog from '../accounting/crypto/CryptoNoteDialog'
import { debtWriteOff, refundDone, createOrder } from './subscriptionApi'
import { errText, fmtKc } from './subscriptionFormat'
import { refreshOpenRefunds } from '../booking/refundBadgeStore'

// Akce obsluhy nad pohledávkou a vratkou předplatného — sdílené detailem předplatitele i záložkami Pohledávky / Vratky.

/** Pohledávka: výzva k úhradě převodem (objednávka s QR; zaplacení potvrdí běžná cesta objednávky), odpis. */
export function DebtActions({ debt, onChanged }) {
  const [dlg, setDlg] = useState(null)
  const [msg, setMsg] = useState(null)
  if (debt.status !== 'open') return null
  const subId = debt.subscription_id
  return (
    <div className="flex flex-wrap gap-1.5 items-center">
      <Button small onClick={() => setDlg('order')}>Výzva k úhradě</Button>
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
  sent: (r) => r.method === 'crypto'
    ? 'Potvrďte, že vratka v kryptoměně byla ODESLÁNA (adresu a částku najdete ve Finance → Krypto → Vratky, tam potvrďte i ID transakce).'
    : r.method === 'card' ? 'Potvrďte, že vratka na kartu proběhla (např. ručně ve Stripe, když automatická selhala).'
      : `Potvrďte, že vratka ${fmtKc(r.amount)} byla ODESLÁNA převodem${r.bank_account ? ` na účet ${r.bank_account}` : ''}.`,
  failed: () => 'Označit vratku jako neúspěšnou (např. neplatný účet) — zůstane v přehledu k vyřízení.',
  cancelled: () => 'Zrušit vratku (nebude se posílat). Uveďte důvod.',
}

/** Vratka: odesláno / selhalo / zrušit (admin_subscription_refund_done). */
export function RefundActions({ refund, onChanged }) {
  const [dlg, setDlg] = useState(null)
  if (!['pending', 'failed'].includes(refund.status)) return null
  const title = { sent: 'Vratka odeslána', failed: 'Vratka selhala', cancelled: 'Zrušit vratku' }
  return (
    <div className="flex flex-wrap gap-1.5">
      <Button small green onClick={() => setDlg('sent')}>Odesláno</Button>
      {refund.status === 'pending' && <Button small onClick={() => setDlg('failed')}>Selhalo</Button>}
      <Button small onClick={() => setDlg('cancelled')} style={{ color: '#b91c1c' }}>Zrušit</Button>
      {dlg && (
        <CryptoNoteDialog title={title[dlg]} confirmLabel="Potvrdit" required={dlg === 'cancelled'} danger={dlg === 'cancelled'}
          text={REFUND_TEXT[dlg](refund)} onClose={() => setDlg(null)}
          onConfirm={async (note) => {
            const r = await refundDone(refund.id, dlg, note)
            if (!r.ok) return { ok: false, text: errText(r) }
            setDlg(null); refreshOpenRefunds(); onChanged?.(); return { ok: true }
          }} />
      )}
    </div>
  )
}
