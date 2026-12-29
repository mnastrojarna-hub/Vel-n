// Okna detailu zákazníka: nové heslo a zablokování / odblokování.
import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import { staffErr } from '../../lib/staffError'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'

const INPUT = { padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }
const FieldLabel = ({ children }) => <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{children}</label>

export function ResetPasswordModal({ userId, onClose }) {
  const [mode, setMode] = useState('email')
  const [newPassword, setNewPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  async function submit() {
    if (busy) return
    setBusy(true)
    setMsg(null)
    try {
      const result = await debugAction('customer.resetPassword', 'CustomerDetail', async () => {
        const { data, error } = await supabase.functions.invoke('admin-reset-password', {
          body: { user_id: userId, ...(mode === 'manual' && newPassword ? { new_password: newPassword } : {}) },
        })
        if (error) {
          // FunctionsHttpError — přečti skutečnou chybovou zprávu z response body
          if (error.context && typeof error.context.json === 'function') return { data: await error.context.json() }
          throw error
        }
        return { data }
      }, { user_id: userId, mode })
      const r = result?.data
      if (r?.success) {
        setMsg({ ok: true, text: r.method === 'email' ? `E-mail s odkazem odeslán na ${r.email}` : 'Heslo bylo změněno' })
        setNewPassword('')
      } else setMsg({ text: staffErr(r, 'Heslo se nepodařilo změnit.') })
    } catch (e) {
      setMsg({ text: staffErr(e) })
    }
    setBusy(false)
  }

  const modeBtn = (key, label) => (
    <button onClick={() => setMode(key)} className="rounded-btn text-sm font-bold cursor-pointer max-lg:min-h-[40px]"
      style={{ padding: '6px 14px', background: mode === key ? '#74FB71' : '#f1faf7', color: '#1a2e22', border: 'none' }}>{label}</button>
  )
  return (
    <Modal open title="Nové heslo zákazníka" onClose={onClose}>
      <div className="space-y-3">
        <div className="flex gap-2 max-sm:flex-wrap">{modeBtn('email', 'Poslat e-mail s odkazem')}{modeBtn('manual', 'Nastavit heslo ručně')}</div>
        {mode === 'email' && <p className="text-sm" style={{ color: '#1a2e22' }}>Zákazníkovi bude odeslán e-mail s odkazem pro nastavení nového hesla.</p>}
        {mode === 'manual' && (
          <div>
            <FieldLabel>Nové heslo</FieldLabel>
            <input type="text" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="Alespoň 8 znaků" className="w-full rounded-btn text-sm outline-none" style={INPUT} />
          </div>
        )}
        {msg && <p className="text-sm" style={{ color: msg.ok ? '#1a8a18' : '#dc2626' }}>{msg.text}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Button onClick={onClose}>Zrušit</Button>
          <Button green onClick={submit} disabled={busy || (mode === 'manual' && newPassword.length < 8)}>
            {busy ? 'Zpracovávám…' : mode === 'email' ? 'Odeslat e-mail' : 'Nastavit heslo'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

/** `onConfirm(důvod)` = uložení; okno hlídá, aby se dvojklikem neposlalo dvakrát. */
export function BlockCustomerModal({ blocked, onConfirm, onClose }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => { if (busy) return; setBusy(true); await onConfirm(reason) }
  return (
    <Modal open title={blocked ? 'Odblokovat zákazníka' : 'Zablokovat zákazníka'} onClose={onClose}>
      <div className="space-y-3">
        {!blocked ? (
          <>
            <p className="text-sm" style={{ color: '#dc2626' }}>Zablokovaný zákazník si nemůže půjčit motorku.</p>
            <div>
              <FieldLabel>Důvod blokování</FieldLabel>
              <input type="text" value={reason} onChange={e => setReason(e.target.value)} placeholder="Důvod…" className="w-full rounded-btn text-sm outline-none" style={INPUT} />
            </div>
          </>
        ) : <p className="text-sm" style={{ color: '#1a2e22' }}>Zákazník bude odblokovaný a bude si moci opět půjčit motorku.</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Button onClick={onClose}>Zrušit</Button>
          <Button green={blocked} onClick={submit} disabled={busy} style={!blocked ? { background: '#dc2626', color: '#fff' } : {}}>
            {busy ? 'Ukládám…' : blocked ? 'Odblokovat' : 'Zablokovat'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
