import { useState, useEffect } from 'react'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { LoadError } from '../../components/ui/States'
import { supabase } from '../../lib/supabase'
import { debugAction, debugError } from '../../lib/debugLog'
import { fetchAllRows } from '../../lib/branchFleet'
import { staffErr } from '../../lib/staffError'
import { num } from '../../lib/format'
import { tell } from '../../lib/ask'
import { useIsMobile } from '../../hooks/useIsMobile'
import { once } from '../sos/once'
import ChatMobileNewCustomer from './ChatMobileNewCustomer'

const SHOWN = 100
const FIELD = { padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }
// Tlačítka na dotyku: půl na půl, výška pro prst
const M_BTN = { flex: '1 1 0', justifyContent: 'center', minHeight: 44 }

/** Zprávy → Chat → „+ Nová“: výběr zákazníka a první zpráva. `onCreated(thread)` konverzaci otevře. */
export default function NewThreadModal({ onClose, onCreated }) {
  const isMobile = useIsMobile()
  const [customers, setCustomers] = useState([])
  const [loadErr, setLoadErr] = useState(null)
  const [customerId, setCustomerId] = useState('')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => { loadCustomers() }, [])

  // Všichni zákazníci (dřív jen prvních 100 podle abecedy — ostatním nešlo z Velínu napsat první zprávu)
  async function loadCustomers() {
    setLoadErr(null)
    try {
      setCustomers(await debugAction('messages.loadCustomers', 'Messages', () => fetchAllRows(() =>
        supabase.from('profiles').select('id, full_name, email').order('full_name').order('id'))))
    } catch (e) { debugError('Messages', 'loadCustomers', e); setLoadErr(e) }
  }

  const create = () => once('zpravy-nova-konverzace', async () => {
    if (!customerId || !message.trim()) return
    setCreating(true); setError(null)
    let thread = null
    try {
      const row = { customer_id: customerId, channel: 'web', status: 'open', subject: subject || null, last_message_at: new Date().toISOString() }
      const t = await debugAction('messages.createThread', 'Messages', () =>
        supabase.from('message_threads').insert(row).select('*, profiles(full_name, email)').single(), row)
      if (t.error) throw t.error
      thread = t.data
      const msg = { thread_id: thread.id, direction: 'admin', sender_name: 'Admin', content: message.trim(), read_at: new Date().toISOString() }
      const m = await debugAction('messages.insertMessage', 'Messages', () => supabase.from('messages').insert(msg), msg)
      if (m.error) throw m.error
      onCreated(thread)
      onClose()
    } catch (e) {
      debugError('Messages', 'createThread', e)
      if (thread) {
        onCreated(thread); onClose()
        await tell('Konverzace vznikla, ale zpráva se neodeslala — napište ji znovu přímo v konverzaci.', { danger: true })
      } else setError('Zprávu se nepodařilo odeslat. ' + staffErr(e))
    }
    setCreating(false)
  })

  const q = search.trim().toLowerCase()
  const filtered = q ? customers.filter(c => (c.full_name || '').toLowerCase().includes(q) || (c.email || '').toLowerCase().includes(q)) : customers
  const shown = filtered.slice(0, SHOWN)

  return (
    <Modal open title="Nová konverzace" onClose={onClose}>
      <div className="space-y-3">
        <div>
          <Label>Zákazník</Label>
          <LoadError error={loadErr} onRetry={loadCustomers} what="zákazníky" />
          {isMobile ? (
            <ChatMobileNewCustomer customers={customers} filteredCustomers={shown} customerId={customerId}
              onSelect={setCustomerId} search={search} onSearch={setSearch} />
          ) : (<>
            <input type="text" placeholder="Hledat zákazníka…" value={search} onChange={e => setSearch(e.target.value)}
              className="w-full rounded-btn text-sm outline-none mb-1" style={FIELD} />
            <select value={customerId} onChange={e => setCustomerId(e.target.value)} className="w-full rounded-btn text-sm outline-none" style={FIELD}
              size={Math.min(shown.length + 1, 6)}>
              <option value="">— Vyberte zákazníka —</option>
              {shown.map(c => <option key={c.id} value={c.id}>{c.full_name || 'Bez jména'} ({c.email})</option>)}
            </select>
          </>)}
          {!customerId && filtered.length > SHOWN && (
            <div className="text-sm mt-1" style={{ color: '#6b7280' }}>Zobrazeno prvních {SHOWN} z {num(filtered.length)} — upřesněte hledání.</div>
          )}
        </div>
        <div>
          <Label>Předmět (volitelné)</Label>
          <input type="text" value={subject} onChange={e => setSubject(e.target.value)} placeholder="Např. Rezervace #123"
            className="w-full rounded-btn text-sm outline-none" style={FIELD} />
        </div>
        <div>
          <Label>Zpráva</Label>
          <textarea value={message} onChange={e => setMessage(e.target.value)} placeholder="Napište první zprávu…"
            className="w-full rounded-btn text-sm outline-none" style={{ ...FIELD, minHeight: 80, resize: 'vertical' }} />
        </div>
        {error && <div role="alert" className="p-3 rounded-card text-sm" style={{ background: '#fee2e2', color: '#991b1b' }}>{error}</div>}
        <div className="flex justify-end gap-2 pt-2">
          <Button onClick={onClose} style={isMobile ? M_BTN : undefined}>Zrušit</Button>
          <Button green onClick={create} disabled={creating || !customerId || !message.trim()} style={isMobile ? M_BTN : undefined}>
            {creating ? 'Vytvářím…' : 'Odeslat'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

const Label = ({ children }) => <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{children}</label>
