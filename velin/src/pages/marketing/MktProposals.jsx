import { useState } from 'react'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { ask } from '../../lib/ask'
import { decideProposal, rollbackProposal, kickWorker } from './mktApi'
import { H, Pill, Muted, Msg, PLATFORMS, PROPOSAL_STATUS, errText, czk, dt } from './mktUi'
import { SubFold } from './mktFold'
import { capText, usdText, writesOn } from './mktMoney'
import { CostButton, askCost, queueJob } from './mktActions'

// Návrhy změn kampaní: čekající k rozhodnutí nahoře, pod nimi historie s možností vrátit provedenou změnu.
const ACTION = { set_budget: 'Změnit denní rozpočet', pause_campaign: 'Pozastavit kampaň', enable_campaign: 'Zapnout kampaň', add_negative: 'Vyloučit hledaný výraz', note: 'Doporučení' }
const MATCH = { exact: 'přesná shoda', phrase: 'frázová shoda', broad: 'volná shoda' }

function what(p) {
  const c = p.change || {}
  if (p.action === 'set_budget') return `${czk(c.from)} → ${czk(c.to)} denně${c.clamped ? ` (správce chtěl ${czk(c.wanted)}, krok omezila pojistka)` : ''}`
  if (p.action === 'add_negative') return `„${c.keyword}“ (${MATCH[c.match_type] || c.match_type || 'frázová shoda'})`
  return ''
}
/** Přidává návrh útratu? (zapnutí kampaně nebo vyšší rozpočet) */
const costs = (p) => p.action === 'enable_campaign' || (p.action === 'set_budget' && Number(p.change?.to) > Number(p.change?.from))

export default function MktProposals({ ctx, rows, lastRun, canRun, onChanged }) {
  const ads = ctx.settings.ads || {}
  const [busy, setBusy] = useState(null)
  const [msg, setMsg] = useState(null)
  const writes = writesOn(ads)
  const open = rows.filter(p => p.status === 'proposed')
  const rest = rows.filter(p => p.status !== 'proposed')

  async function run(p, fn, ok) {
    setBusy(p.id); setMsg(null)
    const r = await fn()
    setBusy(null)
    if (!r.ok) { setMsg({ bad: true, t: errText(r) }); return }
    if (r.data?.queued !== false) kickWorker()
    setMsg({ t: ok(r.data) }); onChanged()
  }
  const approve = async (p) => {
    if (writes && p.action !== 'note') {
      const c = p.change || {}, extra = p.action === 'set_budget' && costs(p) ? `\nKampaň bude smět utratit o ${czk(c.to - c.from)} denně víc.` : p.action === 'enable_campaign' ? '\nKampaň začne utrácet.' : ''
      if (!(await askCost(`Provést v ${PLATFORMS[p.platform]}: ${ACTION[p.action]} ${what(p)}${p.target?.campaign_name ? ` — ${p.target.campaign_name}` : ''}?${extra}\nPřed zápisem se ještě jednou zkontrolují stropy (denně ${capText(ads.daily_cap_czk)}, měsíčně ${capText(ads.monthly_cap_czk)}).`, 'Schválit a provést', 'Změna kampaně'))) return
    }
    run(p, () => decideProposal(p.id, 'approve'), d => (d?.queued ? 'Schváleno — změna se provádí, před zápisem se ještě jednou zkontroluje.' : p.action === 'note' ? 'Vzato na vědomí.' : 'Schváleno. Zápis je vypnutý, v reklamním systému se nic nezměnilo.'))
  }
  async function evaluate() {
    const auto = ads.mode === 'auto' && writes ? '\nVylučující slova může podle nastavení rovnou doplnit sám.' : ''
    const price = lastRun?.cost_usd != null ? `\nPoslední vyhodnocení stálo ${usdText(lastRun.cost_usd, ctx.settings)}.` : ''
    if (!(await askCost(`Nechat teď vyhodnotit kampaně?\nProjdou se čísla kampaní a zaplacené rezervace a připraví se návrhy změn. Placené je samotné vyhodnocení.${price}${auto}`, 'Vyhodnotit teď'))) return
    setBusy('run'); setMsg(null)
    const m = await queueJob('ads_run', { trigger: 'manual' }, 'Zařazeno — návrhy a zpráva se tu objeví samy, obvykle do 5 minut.')
    setBusy(null); setMsg(m)
  }

  const row = (p, decide) => {
    const Yes = writes && costs(p) ? CostButton : Button
    return (
      <div key={p.id} className="py-3" style={{ borderBottom: '1px solid #eef5f1' }}>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex-1" style={{ minWidth: 220 }}>
            <div className="text-sm font-extrabold">{ACTION[p.action] || 'Jiná změna'}{p.target?.campaign_name && ` — ${p.target.campaign_name}`} <span className="text-xs font-normal" style={{ color: '#6b7280' }}>{PLATFORMS[p.platform]}</span></div>
            {what(p) && <div className="text-sm font-bold" style={{ color: '#1a8a18' }}>{what(p)}</div>}
            <div className="text-sm" style={{ color: '#4b5563' }}>{p.reason}</div>
            {p.expected && <div className="text-xs mt-0.5" style={{ color: '#6b7280' }}>Očekávaný dopad: {p.expected}</div>}
            {(p.guard?.reasons || []).map((r, i) => <div key={i} className="text-xs" style={{ color: '#92400e' }}>Pojistka: {r}</div>)}
            {p.result?.error && <div className="text-xs" style={{ color: '#b91c1c' }}>{p.result.error}</div>}
            {!decide && <div className="text-xs mt-0.5" style={{ color: '#6b7280' }}>{dt(p.applied_at || p.decided_at || p.created_at)}</div>}
          </div>
          {decide ? (
            <div className="flex gap-2">
              <Yes small green={Yes === Button || undefined} disabled={!!busy || !ctx.superadmin || (!ctx.masterOn && writes && p.action !== 'note')} onClick={() => approve(p)}>{p.action === 'note' ? 'Vzít na vědomí' : 'Schválit'}</Yes>
              <Button small disabled={!!busy || !ctx.superadmin} onClick={() => run(p, () => decideProposal(p.id, 'reject'), () => 'Zamítnuto.')}>Zamítnout</Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              {p.status === 'applied' && writes && <Button small disabled={!!busy || !ctx.masterOn || !ctx.superadmin} onClick={async () => (await ask('Vrátit kampaň do stavu před touto změnou?', { danger: true, confirmLabel: 'Vrátit zpět' })) && run(p, () => rollbackProposal(p.id), () => 'Vrací se do původního stavu.')}>Vrátit zpět</Button>}
              <Pill s={PROPOSAL_STATUS[p.status] || PROPOSAL_STATUS.proposed} />
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <Card>
      <H right={<CostButton small onClick={evaluate} disabled={!!busy || !ctx.masterOn || !canRun}>Vyhodnotit teď</CostButton>}>Návrhy změn{open.length > 0 && ` (${open.length})`}</H>
      {!ctx.superadmin && open.length > 0 && <div className="text-sm font-bold mb-2" style={{ color: '#92400e' }}>O změnách kampaní rozhoduje jen majitel.</div>}
      {open.length > 0 && !writes && <div className="mb-2"><Muted>Zápis do reklamních systémů je vypnutý: schválením se v nich nic nezmění.</Muted></div>}
      {msg && <div className="mb-2"><Msg m={msg} /></div>}
      {!open.length && <Muted>Žádný návrh nečeká na rozhodnutí.</Muted>}
      {open.map(p => row(p, true))}
      {!!rest.length && <div className="mt-3"><SubFold id="ads.prop.history" title="Historie" count={`(${rest.length})`}>{rest.map(p => row(p, false))}</SubFold></div>}
    </Card>
  )
}
