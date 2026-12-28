import { useState } from 'react'
import Button from '../../components/ui/Button'
import { decideProposal, rollbackProposal, kickWorker } from './mktApi'
import { Pill, Notice, Muted, PLATFORMS, PROPOSAL_STATUS, errText, czk, dt } from './mktUi'
import { Fold } from './mktFold'
import { ask } from '../../lib/ask'

// Návrhy změn kampaní: čekající k rozhodnutí nahoře, pod nimi historie s možností vrátit provedenou změnu.
const ACTION = { set_budget: 'Změnit denní rozpočet', pause_campaign: 'Pozastavit kampaň', enable_campaign: 'Zapnout kampaň', add_negative: 'Vyloučit hledaný výraz', note: 'Doporučení' }
const MATCH = { exact: 'přesná shoda', phrase: 'frázová shoda', broad: 'volná shoda' }

function what(p) {
  const c = p.change || {}
  if (p.action === 'set_budget') return `${czk(c.from)} → ${czk(c.to)} denně${c.clamped ? ` (správce chtěl ${czk(c.wanted)}, krok omezila pojistka)` : ''}`
  if (p.action === 'add_negative') return `„${c.keyword}“ (${MATCH[c.match_type] || c.match_type || 'frázová shoda'})`
  return ''
}

export default function MktProposals({ rows, ads, onChanged }) {
  const [busy, setBusy] = useState(null)
  const [msg, setMsg] = useState(null)
  const [all, setAll] = useState(false)
  const writes = ads.write_enabled === true && ads.mode !== 'shadow'
  const open = rows.filter(p => p.status === 'proposed')
  const rest = rows.filter(p => p.status !== 'proposed' && p.status !== 'expired')

  async function run(p, fn, ok) {
    setBusy(p.id); setMsg(null)
    const r = await fn()
    setBusy(null)
    if (!r.ok) { setMsg({ bad: true, t: errText(r) }); return }
    if (r.data?.queued !== false) kickWorker()
    setMsg({ t: ok(r.data) }); onChanged()
  }
  const approve = async (p) => {
    if (writes && p.action !== 'note' && !(await ask(`Provést v ${PLATFORMS[p.platform]}: ${ACTION[p.action]} ${what(p)} — ${p.target?.campaign_name || ''}?`))) return
    run(p, () => decideProposal(p.id, 'approve'), d => (d?.queued ? 'Schváleno — změna se provádí, před zápisem se ještě jednou zkontroluje.' : p.action === 'note' ? 'Vzato na vědomí.' : 'Schváleno. Zápis je vypnutý, v reklamním systému se nic nezměnilo.'))
  }

  const row = (p, decide) => (
    <div key={p.id} className="py-3" style={{ borderBottom: '1px solid #eef5f1' }}>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex-1" style={{ minWidth: 220 }}>
          <div className="text-sm font-extrabold">{ACTION[p.action] || p.action}{p.target?.campaign_name && ` — ${p.target.campaign_name}`} <span className="text-xs font-normal" style={{ color: '#6b7280' }}>{PLATFORMS[p.platform]}</span></div>
          {what(p) && <div className="text-sm font-bold" style={{ color: '#1a8a18' }}>{what(p)}</div>}
          <div className="text-sm" style={{ color: '#4b5563' }}>{p.reason}</div>
          {p.expected && <div className="text-xs mt-0.5" style={{ color: '#6b7280' }}>Očekávaný dopad: {p.expected}</div>}
          {(p.guard?.reasons || []).map((r, i) => <div key={i} className="text-xs" style={{ color: '#92400e' }}>Pojistka: {r}</div>)}
          {p.result?.error && <div className="text-xs" style={{ color: '#b91c1c' }}>{p.result.error}</div>}
          {!decide && <div className="text-xs mt-0.5" style={{ color: '#6b7280' }}>{dt(p.applied_at || p.decided_at || p.created_at)}</div>}
        </div>
        {decide ? (
          <div className="flex gap-2">
            <Button small green disabled={!!busy} onClick={() => approve(p)}>{p.action === 'note' ? 'Vzít na vědomí' : 'Schválit'}</Button>
            <Button small disabled={!!busy} onClick={() => run(p, () => decideProposal(p.id, 'reject'), () => 'Zamítnuto.')}>Zamítnout</Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            {p.status === 'applied' && writes && <Button small disabled={!!busy} onClick={async () => (await ask('Vrátit kampaň do stavu před touto změnou?')) && run(p, () => rollbackProposal(p.id), () => 'Vrací se do původního stavu.')}>Vrátit zpět</Button>}
            <Pill s={PROPOSAL_STATUS[p.status] || PROPOSAL_STATUS.proposed} />
          </div>
        )}
      </div>
    </div>
  )

  return (
    <Fold id="ads.proposals" title="Návrhy změn" defaultOpen={open.length > 0}
      summary={open.length ? null : `Žádný návrh nečeká na rozhodnutí${rest.length ? ` · v historii ${rest.length}` : ''}`}
      badge={open.length ? { label: `${open.length} ${open.length === 1 ? 'čeká' : 'čekají'} na rozhodnutí` } : null}>
      {msg && <div className="mb-2"><Notice tone={msg.bad ? 'bad' : undefined}>{msg.t}</Notice></div>}
      {!open.length && <Muted>Žádný návrh nečeká na rozhodnutí.</Muted>}
      {open.map(p => row(p, true))}
      {!!rest.length && (
        <div className="mt-4">
          <button onClick={() => setAll(x => !x)} className="text-sm font-extrabold underline cursor-pointer" style={{ background: 'none', border: 'none', padding: 0, color: '#1a8a18' }}>{all ? 'Skrýt historii' : `Historie (${rest.length})`}</button>
          {all && rest.map(p => row(p, false))}
        </div>
      )}
    </Fold>
  )
}
