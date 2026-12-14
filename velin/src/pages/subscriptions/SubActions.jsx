import { useState } from 'react'
import Button from '../../components/ui/Button'
import CryptoNoteDialog from '../accounting/crypto/CryptoNoteDialog'
import { adminAction, createOrder } from './subscriptionApi'
import { errText, fmtKc, isLive } from './subscriptionFormat'
import SubEditModal from './SubEditModal'

// Zásahy obsluhy v detailu předplatného (admin_subscription_action / _update, výzva k úhradě převodem).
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

export default function SubActions({ s, onChanged }) {
  const [dlg, setDlg] = useState(null)
  const [edit, setEdit] = useState(false)
  const [msg, setMsg] = useState(null)
  const canAnnualOrder = s.status === 'pending' && s.billing === 'annual' && s.pay_channel !== 'card'

  return (
    <div className="flex flex-wrap gap-2 items-center p-3 rounded-card" style={{ background: '#f1faf7' }}>
      {Object.entries(ACTIONS).filter(([, a]) => a.when(s)).map(([k, a]) => (
        <Button key={k} small onClick={() => setDlg(k)} style={a.danger ? { color: '#b91c1c' } : undefined}>{a.label}</Button>
      ))}
      <Button small onClick={() => setEdit(true)}>Upravit / prodloužit / změnit tarif</Button>
      {canAnnualOrder && <Button small onClick={() => setDlg('order')}>Výzva k úhradě převodem</Button>}
      {msg && <span className="text-sm font-bold" style={{ color: '#15803d' }}>{msg}</span>}
      {dlg && ACTIONS[dlg] && (
        <CryptoNoteDialog title={`${ACTIONS[dlg].label} předplatné ${s.number}`} text={ACTIONS[dlg].text}
          confirmLabel={ACTIONS[dlg].label} danger={ACTIONS[dlg].danger} required={ACTIONS[dlg].required}
          onClose={() => setDlg(null)}
          onConfirm={async (note) => {
            const r = await adminAction(s.id, dlg, note)
            if (!r.ok) return { ok: false, text: errText(r) }
            setDlg(null); onChanged(); return { ok: true }
          }} />
      )}
      {dlg === 'order' && (
        <CryptoNoteDialog title="Výzva k roční platbě převodem" confirmLabel="Vystavit výzvu"
          text={`Vytvoří se objednávka na ${fmtKc(s.price_period)} k úhradě převodem / QR. Po připsání platby se předplatné samo aktivuje. Existující nezaplacená výzva se použije znovu.`}
          onClose={() => setDlg(null)}
          onConfirm={async () => {
            const r = await createOrder(s.id, 'annual')
            if (!r.ok) return { ok: false, text: errText(r) }
            setDlg(null); setMsg(`Výzva ${r.data?.order_number || ''} · ${fmtKc(r.data?.amount)}`); onChanged(); return { ok: true }
          }} />
      )}
      {edit && <SubEditModal s={s} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); onChanged() }} />}
    </div>
  )
}
