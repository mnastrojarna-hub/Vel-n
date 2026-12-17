import { useState } from 'react'
import Modal from '../../../components/ui/Modal'
import Button from '../../../components/ui/Button'
import { errorText, fmtMoney, fmtDate } from './bankFormat'
import { categoriesFor, categoryLabel, isIncoming, NOTE_REQUIRED, setOtherPayment } from './bankOther'

// Dialog „Jiná platba (není za rezervaci)“ / „Zařadit výdaj“: kategorie + nepovinná poznámka.
// Jen zařazení pohybu — na rezervace ani objednávky nesahá a nic nepotvrzuje.
export default function BankOtherDialog({ tx, onClose, onDone }) {
  const incoming = isIncoming(tx)
  const [category, setCategory] = useState(tx.other_category || '')
  const [note, setNote] = useState(tx.other_note || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const needNote = NOTE_REQUIRED.includes(category)

  async function save() {
    if (!category) { setError('Vyberte kategorii.'); return }
    if (needNote && !note.trim()) { setError('U kategorie „ostatní“ napište do poznámky, o co jde.'); return }
    setBusy(true); setError(null)
    const r = await setOtherPayment(tx.fio_id, category, note.trim())
    setBusy(false)
    if (!r.ok) {
      setError(r.missing ? 'Akce bude dostupná po nasazení databázové části.' : r.lost ? 'Akce se nezdařila — zkontrolujte připojení a zkuste to znovu.' : errorText(r.code))
      return
    }
    onDone({ text: `Pohyb je zařazený: ${categoryLabel(category)}.` })
  }

  const field = { padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', borderRadius: 10, outline: 'none', fontSize: 14, color: '#1a2e22', width: '100%' }
  const lbl = 'block text-sm font-extrabold uppercase tracking-wide mb-1'
  return (
    <Modal open onClose={() => !busy && onClose()} title={incoming ? 'Jiná platba (není za rezervaci)' : 'Zařadit výdaj'}>
      <div data-bank="other-dialog">
        <p className="mb-4" style={{ fontSize: 13, color: '#1a2e22', lineHeight: 1.55, overflowWrap: 'anywhere' }}>
          <b>{incoming ? '+' : ''}{fmtMoney(tx.amount, tx.currency)}</b> · {fmtDate(tx.tx_date)}{tx.counter_name ? ` · ${tx.counter_name}` : ''}{tx.message ? ` · ${tx.message}` : ''}
          <br />
          {incoming
            ? 'Pohyb se jen zařadí do kategorie a zmizí ze seznamu „K vyřešení“. Žádná rezervace ani objednávka se tím nepotvrdí.'
            : 'Pohyb se jen zařadí do kategorie. Nic dalšího se tím nemění.'}
        </p>
        <label className={lbl} style={{ color: '#1a2e22' }} htmlFor="bank-other-category">Kategorie</label>
        <select id="bank-other-category" value={category} onChange={e => { setCategory(e.target.value); setError(null) }} style={field} className="cursor-pointer">
          <option value="">— vyberte —</option>
          {categoriesFor(tx).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select>
        <label className={`${lbl} mt-4`} style={{ color: '#1a2e22' }} htmlFor="bank-other-note">Poznámka ({needNote ? 'povinná' : 'nepovinná'})</label>
        <textarea id="bank-other-note" value={note} onChange={e => setNote(e.target.value)} maxLength={500} style={{ ...field, minHeight: 70 }}
          placeholder={incoming ? 'Např. vklad jednatele na provoz, prodej Yamahy MT-07 (kupní smlouva z 12. 12.) …' : 'Např. faktura č. …, splátka za prosinec …'} />
        {error && <div className="mt-3 p-3 rounded-card" style={{ background: '#fee2e2', color: '#dc2626', fontSize: 13 }}>{error}</div>}
        <div className="flex flex-wrap justify-end gap-2 mt-4">
          <Button onClick={onClose} disabled={busy}>Zrušit</Button>
          <Button green onClick={save} disabled={busy}>{busy ? 'Ukládám…' : tx.other_category ? 'Uložit zařazení' : 'Zařadit pohyb'}</Button>
        </div>
      </div>
    </Modal>
  )
}
