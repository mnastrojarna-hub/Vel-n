import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { fetchAllRows } from '../../lib/branchFleet'
import { debugError } from '../../lib/debugLog'
import { dateTimeText, num } from '../../lib/format'
import Tabs, { useTabParam } from '../../components/ui/Tabs'
import { Loading, LoadError } from '../../components/ui/States'
import { Tiles, DataTable } from './analyzaUi'
import ConversationDrawer, { OUTCOMES } from './AiConversationDrawer'

// Konverzace s AI: na webu (ai_public_conversations, bez přihlášení) a v appce (ai_customer_conversations, přihlášení
// zákazníci). Každý řádek = jedna konverzace, klepnutím se otevře celá. Čísla jsou ze všech konverzací období.
const PERIODS = [{ key: '1', label: '24 hodin' }, { key: '7', label: '7 dní' }, { key: '30', label: '30 dní' }, { key: '90', label: '90 dní' }]
const FILTERS = [{ key: 'all', label: 'Všechny' }, { key: 'booking_created', label: 'Vznikla rezervace' }, { key: 'view', label: 'Jen prohlížení' }, { key: 'error', label: 'Chyby' }]
const SOURCES = {
  web: { label: 'Na webu', table: 'ai_public_conversations', started: 'started_at', last: 'last_activity_at', cols: 'id, session_id, lang, page_context, messages, message_count, outcome, booking_id, started_at, last_activity_at',
    about: 'Celé konverzace návštěvníků s AI asistentem na webu motogo24.cz — co řeší, kde se zaseknou a jak to skončí.' },
  app: { label: 'V appce', table: 'ai_customer_conversations', started: 'created_at', last: 'updated_at', cols: 'id, user_id, title, messages, booking_id, created_at, updated_at',
    about: 'Konverzace přihlášených zákazníků s AI asistentem v appce — závady, dotazy k motorce a k rezervaci.' },
}
const msgs = r => (Array.isArray(r.messages) ? r.messages.filter(Boolean) : [])
const textOf = m => (typeof m?.content === 'string' ? m.content : JSON.stringify(m?.content ?? ''))
const lastQuestion = r => { const all = msgs(r); return textOf([...all].reverse().find(m => m.role === 'user') || all[0] || { content: r.title || '' }) }

function ago(iso) {
  const min = Math.floor((Date.now() - Date.parse(iso)) / 60000)
  if (Number.isNaN(min)) return '—'
  return min < 1 ? 'právě teď' : min < 60 ? `před ${min} min` : min < 1440 ? `před ${Math.floor(min / 60)} h` : `před ${Math.floor(min / 1440)} dny`
}

async function load(src, days) {
  const s = SOURCES[src], from = new Date(Date.now() - days * 864e5).toISOString()
  const rows = await fetchAllRows(() => supabase.from(s.table).select(s.cols).gte(src === 'web' ? s.started : s.last, from).order(s.last, { ascending: false }).order('id'))
  if (src === 'web') return rows
  const ids = [...new Set(rows.map(r => r.user_id).filter(Boolean))], people = {}
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase.from('profiles').select('id, full_name, email').in('id', ids.slice(i, i + 200))
    if (error) throw error
    for (const p of data || []) people[p.id] = p
  }
  return rows.map(r => ({ ...r, person: people[r.user_id] || null }))
}

const columns = (src) => {
  const s = SOURCES[src]
  return [
    { label: 'Poslední dotaz', key: 'text', str: true, value: lastQuestion, cell: r => <span className="block md:max-w-[380px] md:truncate" title={lastQuestion(r)}>{lastQuestion(r).slice(0, 160) || '—'}</span> },
    { label: 'Začátek', key: s.started, value: r => Date.parse(r[s.started]), cell: r => <span className="whitespace-nowrap">{dateTimeText(r[s.started])}</span> },
    { label: 'Naposledy', key: s.last, value: r => Date.parse(r[s.last]), cell: r => <span className="whitespace-nowrap">{ago(r[s.last])}</span> },
    { label: 'Zpráv', key: 'count', value: r => r.message_count ?? msgs(r).length, cell: r => r.message_count ?? msgs(r).length },
    src === 'web' && { label: 'Stránka', key: 'page', str: true, value: r => r.page_context?.type || r.page_context?.path || '', cell: r => r.page_context?.type || r.page_context?.path || '—' },
    src === 'web' && { label: 'Jazyk', key: 'lang', str: true, cell: r => r.lang || '—' },
    src === 'web' && { label: 'Výsledek', key: 'outcome', str: true, value: r => OUTCOMES[r.outcome]?.label || r.outcome || '', cell: r => <span className="font-bold" style={{ color: OUTCOMES[r.outcome]?.color || '#6b7280' }}>{OUTCOMES[r.outcome]?.label || r.outcome || '—'}</span> },
    src === 'app' && { label: 'Zákazník', key: 'person', str: true, value: r => r.person?.full_name || r.person?.email || '', cell: r => r.person?.full_name || r.person?.email || '—' },
    { label: 'Rezervace', key: 'booking', value: r => (r.booking_id ? 1 : 0), cell: r => (r.booking_id ? <b style={{ color: '#166534' }}>ano</b> : '—') },
  ]
}

export default function AiConversations() {
  const [src, setSrc] = useTabParam(['web', 'app'], { param: 'zdroj', page: 'Analyza' })
  const [days, setDays] = useState('7')
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [state, setState] = useState({ loading: true, rows: [], error: null })
  const [open, setOpen] = useState(null)

  const reload = useCallback(async () => {
    setState({ loading: true, rows: [], error: null })
    try { setState({ loading: false, rows: await load(src, Number(days)), error: null }) }
    catch (e) { debugError('Analyza', 'aiConversations', e); setState({ loading: false, rows: [], error: e }) }
  }, [src, days])
  useEffect(() => { reload() }, [reload])

  const { rows, loading, error } = state
  const shown = useMemo(() => {
    const s = search.trim().toLowerCase()
    return rows.filter(r => (src === 'app' || filter === 'all' || r.outcome === filter)
      && (!s || [r.session_id, r.booking_id, r.title, r.person?.full_name, r.person?.email, ...msgs(r).map(textOf)].some(x => String(x || '').toLowerCase().includes(s))))
  }, [rows, search, filter, src])
  const booked = rows.filter(r => r.booking_id || r.outcome === 'booking_created').length, failed = rows.filter(r => r.outcome === 'error').length

  return (
    <div>
      <Tabs small tabs={Object.entries(SOURCES).map(([key, s]) => ({ key, label: s.label }))} active={src} onChange={k => { setSrc(k); setOpen(null) }} />
      <div className="flex flex-wrap items-start gap-3">
        <p className="text-sm flex-1 min-w-[240px]" style={{ color: '#6b7280' }}>{SOURCES[src].about}</p>
        <Tabs small tabs={PERIODS} active={days} onChange={setDays} />
      </div>
      {loading ? <Loading /> : error ? <LoadError error={error} what="konverzace" onRetry={reload} /> : (
        <>
          <Tiles className="lg:grid-cols-3" items={[
            { label: 'Konverzací', value: num(rows.length) },
            { label: 'S rezervací', value: num(booked) },
            src === 'web' ? { label: 'Skončilo chybou', value: failed, color: failed ? '#dc2626' : '#6b7280' } : { label: 'Zákazníků', value: new Set(rows.map(r => r.user_id).filter(Boolean)).size },
          ]} />
          <div className="flex flex-wrap items-start gap-3 mb-1">
            {src === 'web' && <Tabs small tabs={FILTERS} active={filter} onChange={setFilter} />}
            <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder={src === 'web' ? 'Hledat v textu nebo číslo rezervace' : 'Hledat v textu, jméno, e-mail nebo číslo rezervace'}
              className="flex-1 min-w-[240px] rounded-btn text-sm outline-none mb-4" style={{ padding: '8px 14px', background: '#f1faf7', border: '1px solid #d4e8e0' }} />
          </div>
          <DataTable columns={columns(src)} rows={shown} pageSize={50} onRow={setOpen} empty="Za zvolené období tu není žádná konverzace." />
        </>
      )}
      {open && <ConversationDrawer row={open} src={src} messages={msgs(open).map(m => ({ role: m.role, text: textOf(m) }))} started={open[SOURCES[src].started]} last={open[SOURCES[src].last]} onClose={() => setOpen(null)} />}
    </div>
  )
}
