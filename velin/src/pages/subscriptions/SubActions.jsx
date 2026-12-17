import { useState } from 'react'
import Button from '../../components/ui/Button'
import CryptoNoteDialog from '../accounting/crypto/CryptoNoteDialog'
import { adminAction, createOrder, setBilling, rpcMissing } from './subscriptionApi'
import { BILLING, lbl, errText, fmtKc, isLive } from './subscriptionFormat'
import SubEditModal from './SubEditModal'
import { MarkPaidModal, ResendModal } from './SubPayActions'

// Zásahy obsluhy v detailu předplatného (admin_subscription_action / _update, výzva k úhradě převodem) + druhá vlna
// (P13 C3): roční ↔ měsíční platba, označit jako zaplacené, poslat znovu. Tlačítka druhé vlny zmizí, jakmile server
// odpoví, že RPC ještě nemá (nasazená jen první vlna SQL) — místo nich klidná věta.
const ACTIONS = {
  suspend: { label: 'Pozastavit', when: (s) => s.status === 'active', danger: true,
    text: 'Předplatné se pozastaví — zákazník nové výpůjčky z předplatného nevytvoří, dokud ho neobnovíte.' },
  resume: { label: 'Obnovit', when: (s) => ['suspended', 'defaulted'].includes(s.status),
    text: 'Předplatné bude znovu aktivní (zruší se i příznak „po splatnosti“). Otevřené pohledávky zůstávají — odepište je nebo nechte uhradit.' },
  end: { label: 'Ukončit', when: isLive, danger: true, required: true,
    text: 'Předplatné se ukončí hned, automatické obnovení se vypne a budoucí výpůjčky z předplatného se systémově zruší (placená část se vrátí celá). Zákazník dostane e-mail.' },
  cancel: { label: 'Zrušit', when: isLive, danger: true, required: true,
    text: 'Předplatné se zruší (např. založené omylem). Budoucí výpůjčky z předplatného se systémově zruší. Vratku případné platby řešte zvlášť.' },
}
const RPC = { billing: 'admin_subscription_set_billing', paid: 'admin_subscription_mark_paid', resend: 'admin_subscription_resend' }

export default function SubActions({ s, debts = [], onChanged }) {
  const [dlg, setDlg] = useState(null)
  const [edit, setEdit] = useState(false)
  const [msg, setMsg] = useState(null)
  const [, bump] = useState(0)   // překreslit po zjištění „RPC chybí“
  const canAnnualOrder = s.status === 'pending' && s.billing === 'annual' && s.pay_channel !== 'card'
  // roční ↔ měsíční: cíl = opak toho, jak je nastavené DALŠÍ období
  const nextBilling = s.next_billing || s.billing
  const billingTo = nextBilling === 'annual' ? 'monthly' : 'annual'
  const canBilling = s.status === 'active' && !rpcMissing(RPC.billing)   // server pozastavené odmítá (wrong_status)
  const gone = Object.values(RPC).some(rpcMissing)
  const close = () => { setDlg(null); bump(x => x + 1) }

  return (
    <div className="p-3 rounded-card" style={{ background: '#f1faf7' }}>
      <div className="flex flex-wrap gap-2 items-center">
        {Object.entries(ACTIONS).filter(([, a]) => a.when(s)).map(([k, a]) => (
          <Button key={k} small onClick={() => setDlg(k)} style={a.danger ? { color: '#b91c1c' } : undefined}>{a.label}</Button>
        ))}
        <Button small onClick={() => setEdit(true)}>Upravit / prodloužit / změnit tarif</Button>
        {canBilling && <Button small onClick={() => setDlg('billing')}>{billingTo === 'monthly' ? 'Přejít na měsíční platbu' : 'Přejít na roční platbu'}</Button>}
        {!rpcMissing(RPC.paid) && <Button small onClick={() => setDlg('paid')}>Označit jako zaplacené</Button>}
        {!rpcMissing(RPC.resend) && <Button small onClick={() => setDlg('resend')}>Poslat znovu…</Button>}
        {canAnnualOrder && <Button small onClick={() => setDlg('order')}>Výzva k úhradě převodem</Button>}
      </div>
      {msg && <div className="text-sm font-bold mt-2" style={{ color: msg.warn ? '#b45309' : '#15803d' }}>{msg.t}</div>}
      {gone && <div className="text-xs mt-2" style={{ color: '#6b8c7a' }}>Některé zásahy (roční ↔ měsíční platba, označit jako zaplacené, poslat znovu) budou dostupné po nasazení aktualizace databáze předplatného.</div>}
      {dlg && ACTIONS[dlg] && (
        <CryptoNoteDialog title={`${ACTIONS[dlg].label} předplatné ${s.number}`} text={ACTIONS[dlg].text}
          confirmLabel={ACTIONS[dlg].label} danger={ACTIONS[dlg].danger} required={ACTIONS[dlg].required}
          onClose={() => setDlg(null)}
          onConfirm={async (note) => {
            const r = await adminAction(s.id, dlg, note)
            if (!r.ok) return { ok: false, text: errText(r) }
            setDlg(null); setMsg({ t: `${ACTIONS[dlg].label}: provedeno.` }); onChanged(); return { ok: true }
          }} />
      )}
      {dlg === 'order' && (
        <CryptoNoteDialog title="Výzva k roční platbě převodem" confirmLabel="Vystavit výzvu"
          text={`Vytvoří se objednávka na ${fmtKc(s.price_period)} k úhradě převodem / QR. Po připsání platby se předplatné samo aktivuje. Existující nezaplacená výzva se použije znovu.`}
          onClose={() => setDlg(null)}
          onConfirm={async () => {
            const r = await createOrder(s.id, 'annual')
            if (!r.ok) return { ok: false, text: errText(r) }
            setDlg(null); setMsg({ t: `Výzva ${r.data?.order_number || ''} · ${fmtKc(r.data?.amount)}` }); onChanged(); return { ok: true }
          }} />
      )}
      {dlg === 'billing' && (
        <CryptoNoteDialog required confirmLabel={billingTo === 'monthly' ? 'Přejít na měsíční' : 'Přejít na roční'}
          title={`${billingTo === 'monthly' ? 'Přejít na měsíční platbu' : 'Přejít na roční platbu'} — ${s.number}`}
          text={billingTo === 'monthly'
            ? 'Od DALŠÍHO období se bude platit měsíčně kartou (běžící období se nemění). Nemá-li zákazník uloženou kartu, pošleme mu e-mail s odkazem na její zadání — první splátka se strhne první den nového období.'
            : 'Od DALŠÍHO období se bude platit ročně (běžící období se nemění; měsíční splátky doběhnou do konce období).'}
          onClose={close}
          onConfirm={async (note) => {
            const r = await setBilling(s.id, billingTo, note)
            if (!r.ok) return { ok: false, text: errText(r) }
            const nb = r.data?.next_billing || billingTo
            setMsg(r.data?.needs_card
              ? { warn: true, t: `Další období: ${lbl(BILLING, nb)}. Zákazník zatím NEMÁ uloženou kartu — poslali jsme mu e-mail s odkazem na její zadání; dokud ji nezadá, měsíční platba se nespustí.` }
              : { t: `Další období: ${lbl(BILLING, nb)}.` })
            setDlg(null); onChanged(); return { ok: true }
          }} />
      )}
      {dlg === 'paid' && <MarkPaidModal s={s} debts={debts} onClose={close} onDone={onChanged} />}
      {dlg === 'resend' && <ResendModal s={s} onClose={close} onDone={onChanged} />}
      {edit && <SubEditModal s={s} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); onChanged() }} />}
    </div>
  )
}
