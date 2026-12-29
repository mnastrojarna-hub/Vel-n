import { useState } from 'react'
import Button from '../../components/ui/Button'
import { Empty } from '../../components/ui/States'
import { Btn, Chip } from '../BranchRpiUi'
import { HintedLabel } from '../BranchRpiTouchHint'

// ─── Technik: správa servisních hesel (branch_service_codes) ───
const INPUT = { padding: '6px 8px', background: '#f1faf7', border: '1px solid #d4e8e0' }
const CELL = 'flex flex-col gap-0.5 max-sm:!w-full'

export default function ServiceCodesBlock({ ss }) {
  const { codes, busy, addCode, toggleCode, deleteCode } = ss
  const [code, setCode] = useState('')
  const [label, setLabel] = useState('')
  const [action, setAction] = useState('service')
  function add() { addCode(code, label, action); setCode(''); setLabel(''); setAction('service') }
  return (
    <>
      <div className="flex items-end gap-2 mb-3 flex-wrap">
        <HintedLabel className={CELL} style={{ width: 170 }} text="Heslo"
          hint="Kód, který technik zadá na displeji pobočky místo zákaznického kódu. Volte něco, co se nedá uhodnout, a po odchodu technika heslo vypněte nebo smažte.">
          <input value={code} onChange={e => setCode(e.target.value)} placeholder="např. servis2026" className="rounded-btn text-sm outline-none" style={INPUT} />
        </HintedLabel>
        <HintedLabel className={CELL} style={{ width: 200 }} text="Komu patří (volitelné)"
          hint="Poznámka jen pro vás, ať víte, které heslo zrušit, když někdo skončí.">
          <input value={label} onChange={e => setLabel(e.target.value)} placeholder="Technik Petr" className="rounded-btn text-sm outline-none" style={INPUT} />
        </HintedLabel>
        <HintedLabel className={CELL} style={{ width: 220 }} text="Účel"
          hint="„Servisní panel (vše)“ = otevírání všech dveří, světla, hudba, restart jednotky. „Jen diagnostika“ = spustí pouze kontrolu pobočky, nic neotevře — pro cizí techniky.">
          <select value={action} onChange={e => setAction(e.target.value)} className="rounded-btn text-sm outline-none" style={{ ...INPUT, background: '#fff' }}>
            <option value="service">Servisní panel (vše)</option>
            <option value="diagnostics">Jen diagnostika</option>
          </select>
        </HintedLabel>
        <Button small disabled={busy || !code.trim()} onClick={add}>Přidat heslo</Button>
      </div>
      {codes.length === 0 ? <Empty compact>Žádná servisní hesla.</Empty> : (
        <div className="space-y-1">
          {codes.map(c => (
            <div key={c.id} className="flex items-center gap-2 p-2 rounded-lg flex-wrap lg:flex-nowrap" style={{ background: '#f8fcfa', border: '1px solid #d4e8e0' }}>
              <span className="font-mono font-extrabold text-sm" style={{ color: '#0f1a14' }}>{c.code}</span>
              {c.label && <span className="text-sm" style={{ color: '#1a2e22' }}>{c.label}</span>}
              {c.action === 'diagnostics' && <Chip tone="blue">jen diagnostika</Chip>}
              <Chip tone={c.is_active ? 'green' : 'gray'}>{c.is_active ? 'Platí' : 'Vypnuté'}</Chip>
              <span className="ml-auto flex gap-1">
                <Btn small tone="blue" onClick={() => toggleCode(c)}>{c.is_active ? 'Vypnout' : 'Zapnout'}</Btn>
                <Btn small tone="red" onClick={() => deleteCode(c.id)}>Smazat</Btn>
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
