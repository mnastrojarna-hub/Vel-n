import { useState, useEffect } from 'react'
import Button from '../../components/ui/Button'
import { listRules, addRule, setRuleActive, deleteRule } from './mktApi'
import { LoadError } from '../../components/ui/States'
import { Notice, Muted, Toggle, Dictate, errText } from './mktUi'
import { Fold, plural } from './mktFold'
import { ask } from '../../lib/ask'

// Trvalá pravidla pro správce kampaní (např. „značkovou kampaň nikdy nepozastavovat“) — dostane je při každém vyhodnocení.
export default function MktRules() {
  const [rows, setRows] = useState(null)
  const [text, setText] = useState('')
  const [err, setErr] = useState(null)
  const [loadErr, setLoadErr] = useState(null)
  const load = () => listRules().then(r => { if (r.ok) { setRows(r.data || []); setLoadErr(null) } else setLoadErr(r.lost ? 'network' : r.code) })
  useEffect(() => { load() }, [])
  async function run(fn) { setErr(null); const r = await fn(); if (!r.ok) setErr(errText(r)); load(); return r.ok }
  return (
    <Fold id="ads.rules" title="Pravidla pro správce" summary={rows ? `${plural(rows.length, ['pravidlo', 'pravidla', 'pravidel'])}, zapnutých ${rows.filter(r => r.active).length}` : null}>
      <Muted>Co má správce kampaní vždy dodržet. Dostane je při každém vyhodnocení.</Muted>
      {loadErr && <div className="mt-2"><LoadError error={loadErr} onRetry={load} what="pravidla" /></div>}
      {err && <div className="mt-2"><Notice tone="bad">{err}</Notice></div>}
      {(rows || []).map(r => (
        <div key={r.id} className="flex items-center justify-between gap-3 py-2" style={{ borderBottom: '1px solid #eef5f1' }}>
          <Toggle label={r.body} checked={r.active} onChange={v => run(() => setRuleActive(r.id, v))} />
          <button title="Smazat" aria-label="Smazat pravidlo" onClick={async () => (await ask(`Smazat pravidlo „${r.body}“?`, { danger: true, confirmLabel: 'Smazat pravidlo' })) && run(() => deleteRule(r.id))} className="cursor-pointer" style={{ background: 'none', border: 'none', color: '#b91c1c' }}>✕</button>
        </div>
      ))}
      <div className="mt-3"><Dictate rows={2} value={text} onChange={setText} placeholder="Např. Kampaň na značku nikdy nepozastavovat." /></div>
      <div className="mt-2"><Button small green disabled={!text.trim()} onClick={async () => { if (await run(() => addRule(text.trim()))) setText('') }}>Přidat pravidlo</Button></div>
    </Fold>
  )
}
