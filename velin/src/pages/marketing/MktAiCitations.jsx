import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import Button from '../../components/ui/Button'
import { LoadError, Empty } from '../../components/ui/States'
import { safeHttpUrl } from '../../lib/htmlEscape'
import { staffErr } from '../../lib/staffError'
import { tell } from '../../lib/ask'
import { dateText } from '../../lib/format'
import { L, Muted, inputCls, inputStyle } from './mktUi'
import { Fold, plural } from './mktFold'
import { SortTable } from './mktStats'
import { PLATFORMS } from './mktAi'

// Zmínky o nás v odpovědích AI — ručně zapisovaný seznam (tabulka ai_citations).
const EMPTY = { ai_platform: 'chatgpt', query: '', cited_url: '', rank: '', notes: '' }
const name = (c) => PLATFORMS.find(p => p.id === c.ai_platform)?.label || 'Ostatní'
const COLS = [
  { key: 'query', label: 'Na co se ptali', str: true, full: true, bold: true, cell: c => c.query },
  { key: 'observed_at', label: 'Datum', value: c => new Date(c.observed_at).getTime(), cell: c => dateText(c.observed_at) },
  { key: 'ai_platform', label: 'Kdo odpověděl', str: true, value: name, cell: name },
  { key: 'rank', label: 'Pořadí', right: true, cell: c => c.rank || '—' },
  { key: 'cited_url', label: 'Odkaz na náš web', str: true, cell: c => (c.cited_url ? <a href={safeHttpUrl(c.cited_url) || undefined} target="_blank" rel="noopener noreferrer" style={{ color: '#1a8a18', overflowWrap: 'anywhere' }}>{c.cited_url}</a> : '—') },
  { key: 'notes', label: 'Poznámka', str: true, cell: c => c.notes || '—' },
]

function Form({ onSaved }) {
  const [f, setF] = useState(EMPTY)
  const [saving, setSaving] = useState(false)
  const set = (k) => (e) => setF(x => ({ ...x, [k]: e.target.value }))
  async function save() {
    if (!f.query || saving) return
    setSaving(true)
    const { error } = await supabase.from('ai_citations').insert({ ai_platform: f.ai_platform, query: f.query, cited_url: f.cited_url || null, rank: f.rank ? parseInt(f.rank) : null, notes: f.notes || null })
    setSaving(false)
    if (error) { tell(`Zmínku se nepodařilo uložit: ${staffErr(error)}`, { danger: true }); return }
    onSaved()
  }
  const inp = (k, label, props) => <div className={props?.wide ? 'sm:col-span-2' : ''}><L>{label}</L><input aria-label={label} className={inputCls} style={inputStyle} value={f[k]} onChange={set(k)} type={props?.type} placeholder={props?.ph} /></div>
  return (
    <div className="rounded-card p-3 mb-3" style={{ background: '#fcfefd', border: '1px solid #d4e8e0' }}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div><L>Kdo odpověděl</L><select aria-label="Kdo odpověděl" className={inputCls} style={inputStyle} value={f.ai_platform} onChange={set('ai_platform')}>{PLATFORMS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select></div>
        {inp('rank', 'Kolikátí jsme byli v odpovědi (1–10)', { type: 'number' })}
        {inp('query', 'Na co jsem se ptal', { wide: true })}
        {inp('cited_url', 'Odkaz na náš web, který uvedla', { wide: true, ph: 'https://www.motogo24.cz/…' })}
        <div className="sm:col-span-2"><L hint="nemusí být">Poznámka</L><textarea aria-label="Poznámka" rows={2} className={inputCls} style={inputStyle} value={f.notes} onChange={set('notes')} /></div>
      </div>
      <div className="mt-3"><Button small green disabled={saving || !f.query} onClick={save}>{saving ? 'Ukládám…' : 'Uložit zmínku'}</Button></div>
    </div>
  )
}

export default function MktAiCitations({ part, onChanged }) {
  const [add, setAdd] = useState(false)
  const rows = part.data || []
  if (part.missing) return null
  return (
    <Fold id="ai.citations" title="Zmínky o nás v odpovědích AI" summary={part.error ? 'Nepodařilo se načíst' : rows.length ? `${plural(rows.length, ['zmínka', 'zmínky', 'zmínek'])} v období` : 'v období žádná'} right={<Button small onClick={() => setAdd(!add)}>{add ? 'Zavřít' : 'Přidat zmínku'}</Button>}>
      <LoadError error={part.error} onRetry={onChanged} what="zmínky" />
      <div className="mb-3"><Muted>Zapisuje se ručně: když nás ChatGPT, Claude nebo jiná AI doporučí, uložte si to sem a uvidíte, jak se to v čase mění.</Muted></div>
      {add && <Form onSaved={() => { setAdd(false); onChanged() }} />}
      {rows.length ? <SortTable columns={COLS} rows={rows} rowKey={c => c.id} /> : !part.error && !add && <Empty compact>V tomto období žádná zapsaná zmínka.</Empty>}
    </Fold>
  )
}
