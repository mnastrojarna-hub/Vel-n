import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/branchFleet'
import { debugLog } from '../lib/debugLog'
import { dateTimeText } from '../lib/format'
import Button from '../components/ui/Button'
import { Table, TRow, TH, TD } from '../components/ui/Table'
import { Loading, Empty, LoadError } from '../components/ui/States'
import { StatusPill, Summary, voucherAmount } from './DiscountCodesParts'

// Přehled automatického uplatňování poukazů na Slevomatu. Uplatňuje je samostatný automat (GitHub Actions,
// jednou denně) a výsledek zapisuje do vouchers.slevomat_apply_*; tady se jen čte.
const OK = { bg: '#dcfce7', color: '#1a8a18' }, BAD = { bg: '#fee2e2', color: '#dc2626' }
const STATUS = {
  applied: { ...OK, label: 'Uplatněno' }, already_redeemed: { ...OK, label: 'Už bylo uplatněno' },
  invalid: { ...BAD, label: 'Neplatný' }, not_paid: { ...BAD, label: 'Nezaplaceno' }, cancelled: { ...BAD, label: 'Stornováno' },
  failed: { bg: '#fef3c7', color: '#b45309', label: 'Chyba (zkusí znovu)' }, pending: { bg: '#dbeafe', color: '#2563eb', label: 'Čeká na automat' },
}
const PROBLEMS = ['failed', 'invalid', 'not_paid', 'cancelled']
const SHOWN = 300

async function loadAll() {
  const slevomat = (cols, opt) => supabase.from('vouchers').select(cols, opt).eq('source', 'slevomat')
  const [list, applied, queue] = await Promise.all([
    slevomat('id, code, amount, currency, status, redeemed_at, slevomat_applied_at, slevomat_apply_status, slevomat_apply_error, slevomat_apply_attempts, slevomat_apply_last_at')
      .order('redeemed_at', { ascending: false, nullsFirst: false }).limit(SHOWN),
    slevomat('id', { count: 'exact', head: true }).not('slevomat_applied_at', 'is', null),
    fetchAllRows(() => slevomat('id, slevomat_apply_status').eq('status', 'redeemed').is('slevomat_applied_at', null).order('id')),
  ])
  if (list.error || applied.error) throw list.error || applied.error
  const problems = queue.filter(r => PROBLEMS.includes(r.slevomat_apply_status)).length
  return { rows: list.data || [], applied: applied.count ?? 0, problems, waiting: queue.length - problems, at: new Date() }
}

// uplatněný u nás → výsledek na Slevomatu; dosud neuplatněný = nic se neposílá
const stateOf = (r) => (r.slevomat_applied_at ? r.slevomat_apply_status : r.status === 'redeemed' ? (r.slevomat_apply_status || 'pending') : null)

export default function Slevomat() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    try { setData(await loadAll()); setError(null) } catch (e) { setError(e) }
  }, [])
  useEffect(() => {
    debugLog('page.mount', 'Slevomat')
    load()
    const t = setInterval(() => { if (!document.hidden) load() }, 30000)
    return () => clearInterval(t)
  }, [load])

  return (
    <div>
      <p className="text-sm mb-4" style={{ color: '#4a6357' }}>Poukazy uplatněné u nás odepisuje na Slevomatu automat, jednou denně ráno. Tady je vidět výsledek; přehled se obnovuje sám každých 30 sekund.</p>
      <Summary items={[['Čeká na uplatnění', data?.waiting, '#2563eb'], ['Chyby k řešení', data?.problems, '#dc2626'], ['Uplatněno celkem', data?.applied, '#1a8a18']]} />
      <div className="flex items-center gap-3 mb-3">
        <Button small onClick={load}>Obnovit</Button>
        {data && <span className="text-xs" style={{ color: '#4a6357' }}>Naposledy {data.at.toLocaleTimeString('cs-CZ')}</span>}
      </div>
      <LoadError error={error} what="poukazy ze Slevomatu" onRetry={load} />
      {!data ? !error && <Loading /> : data.rows.length === 0 ? <Empty>Zatím žádné poukazy ze Slevomatu.</Empty> : (
        <Table stack>
          <thead><TRow header><TH>Kód</TH><TH>Částka</TH><TH>Stav na Slevomatu</TH><TH>Uplatněno u nás</TH><TH>Odesláno na Slevomat</TH><TH>Pokusů</TH><TH>Poznámka</TH></TRow></thead>
          <tbody>
            {data.rows.map(r => {
              const st = stateOf(r)
              return (
                <TRow key={r.id}>
                  <TD mono bold>{r.code}</TD>
                  <TD className="whitespace-nowrap">{r.amount != null ? voucherAmount(r) : '—'}</TD>
                  <TD>{st ? <StatusPill state={STATUS[st] || STATUS.pending} /> : '—'}</TD>
                  <TD>{dateTimeText(r.redeemed_at)}</TD>
                  <TD>{dateTimeText(r.slevomat_applied_at)}</TD>
                  <TD>{r.slevomat_apply_attempts || 0}</TD>
                  <TD color="#dc2626" style={{ maxWidth: 320, overflowWrap: 'anywhere' }}>{r.slevomat_apply_error || '—'}</TD>
                </TRow>
              )
            })}
          </tbody>
        </Table>
      )}
      {data?.rows.length === SHOWN && <p className="text-xs mt-2" style={{ color: '#4a6357' }}>Zobrazeno posledních {SHOWN} poukazů; počty nahoře jsou ze všech.</p>}
    </div>
  )
}
