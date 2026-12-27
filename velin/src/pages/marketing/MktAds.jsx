import { useState, useEffect } from 'react'
import Button from '../../components/ui/Button'
import { listAdAccounts, listAdRuns, listProposals, listCampaignDays, enqueue, kickWorker } from './mktApi'
import { Spinner, Notice, Muted, PLATFORMS, errText, czk, num, dt, daysAgo } from './mktUi'
import { Fold, Group } from './mktFold'
import MktProposals from './MktProposals'
import MktRules from './MktRules'
import MktAdsArchive from './MktAdsArchive'
import MktMetaMedia from './MktMetaMedia'
import MktBuilds from './MktBuilds'

// Kampaně: sbalitelné bloky ve třech skupinách — řízení (správce, nové kampaně, návrhy změn, zpráva, stav za 28 dní),
// historie a podklady (zálohy Google Ads, Facebook a Instagram) a trvalá pravidla.
const MODE = {
  shadow: 'Stínový režim — jen navrhuje, do reklamních systémů se nic nezapisuje.',
  approve: 'Změny se provádějí až po vašem schválení.',
  auto: 'Drobnosti (vylučující slova) provádí sám, ostatní po vašem schválení.',
}
const MODE_SHORT = { shadow: 'Stínový režim — jen navrhuje', approve: 'Mění až po schválení', auto: 'Drobnosti sám, ostatní po schválení' }
const CHANNEL = { search: 'vyhledávání', display: 'obsahová síť', pmax: 'Performance Max', video: 'video', shopping: 'nákupy' }

/** Zpráva správce: odstavce, odrážky, nadpisy a **tučně** — vždy jako text, nikdy jako HTML. */
export function Report({ text }) {
  const bold = (l) => l.split(/(\*\*[^*]+\*\*)/).map((x, i) => (x.startsWith('**') && x.endsWith('**') ? <b key={i}>{x.slice(2, -2)}</b> : x))
  return (
    <div className="text-sm grid gap-1.5" style={{ color: '#1a2e22' }}>
      {String(text || '').split('\n').map(l => l.trim()).filter(Boolean).map((l, i) => {
        if (/^#{1,4}\s/.test(l)) return <div key={i} className="font-extrabold mt-2">{bold(l.replace(/^#+\s*/, ''))}</div>
        if (/^[-*•]\s/.test(l)) return <div key={i} style={{ paddingLeft: 14, textIndent: -10 }}>• {bold(l.replace(/^[-*•]\s*/, ''))}</div>
        return <div key={i}>{bold(l)}</div>
      })}
    </div>
  )
}

function campaignTable(days) {
  const map = new Map()
  for (const r of days) {   // řádky jdou od nejnovějšího dne → první výskyt nese aktuální stav
    const k = `${r.account_id}:${r.external_id}`
    if (!map.has(k)) map.set(k, { ...r, cost: 0, clicks: 0, conv: 0, value: 0 })
    const c = map.get(k)
    c.cost += Number(r.cost_czk); c.clicks += Number(r.clicks); c.conv += Number(r.conversions); c.value += Number(r.conv_value_czk)
  }
  return [...map.values()].sort((a, b) => b.cost - a.cost)
}

export default function MktAds({ ctx }) {
  const ads = ctx.settings.ads || {}
  const [d, setD] = useState(null)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [openRun, setOpenRun] = useState(null)
  const [again, setAgain] = useState(0)
  useEffect(() => {
    let alive = true
    Promise.all([listAdAccounts(), listAdRuns(), listProposals(), listCampaignDays(daysAgo(28))]).then(([a, r, p, c]) => {
      if (!alive) return
      const bad = [a, r, p, c].find(x => !x.ok)
      if (bad) setMsg({ bad: true, t: `Část dat se nepodařilo načíst — ${errText(bad)}` })
      setD({ accounts: a.data || [], runs: r.data || [], props: p.data || [], camps: campaignTable(c.data || []) })
    })
    return () => { alive = false }
  }, [ctx.tick, again])
  if (!d) return <Spinner />
  const on = ['google_ads', 'sklik', 'meta_ads'].filter(p => ads[p]?.enabled)
  const run = openRun ? d.runs.find(r => r.id === openRun) : d.runs[0]
  const failing = d.accounts.some(a => a.last_error), live = d.camps.filter(c => c.status === 'enabled').length
  const sum = (k) => d.camps.reduce((a, c) => a + Number(c[k] || 0), 0)
  const platformOf = (id) => PLATFORMS[d.accounts.find(a => a.id === id)?.platform] || ''

  async function start(kind) {
    if (busy) return
    setBusy(true); setMsg(null)
    const r = await enqueue(kind, { trigger: 'manual' })
    setBusy(false)
    if (!r.ok) { setMsg({ bad: true, t: errText(r) }); return }
    kickWorker()
    setMsg({ t: r.data?.already ? 'Už to běží nebo čeká ve frontě.' : 'Zařazeno — výsledek se tu objeví sám, obvykle do 5 minut.' })
  }

  return (
    <div className="grid grid-cols-1 gap-3">
      <Group all>Řízení kampaní</Group>
      <Fold id="ads.manager" title="Správce kampaní" defaultOpen
        summary={`${MODE_SHORT[ads.mode] || MODE_SHORT.shadow} · stropy ${czk(ads.daily_cap_czk)} denně / ${czk(ads.monthly_cap_czk)} měsíčně`}
        badge={failing ? { label: 'Chyba stahování', bg: '#fee2e2', color: '#b91c1c' } : !on.length ? { label: 'Žádná platforma není zapnutá' } : null}
        right={<>
          <Button small green onClick={() => start('ads_run')} disabled={busy || !ctx.masterOn || !on.length}>Vyhodnotit teď</Button>
          <Button small onClick={() => start('ads_sync')} disabled={busy || !ctx.masterOn || (!on.length && ads.meta_ads?.sync !== true)}>Jen stáhnout stav</Button>
        </>}>
        <div className="text-sm"><b>Režim:</b> {MODE[ads.mode] || MODE.shadow}{ads.mode !== 'shadow' && ads.write_enabled !== true && <b style={{ color: '#92400e' }}> Zápis je ale vypnutý.</b>}</div>
        <div className="text-sm mt-1"><b>Stropy:</b> {czk(ads.daily_cap_czk)} denně, {czk(ads.monthly_cap_czk)} měsíčně, krok změny rozpočtu nejvýš {num(ads.max_change_pct)} %.</div>
        {!on.length && <div className="mt-2"><Muted>Žádná reklamní platforma není zapnutá (Nastavení → Kampaně).</Muted></div>}
        {d.accounts.map(a => (
          <div key={a.id} className="text-xs mt-1" style={{ color: a.last_error ? '#b91c1c' : '#6b7280' }}>
            {PLATFORMS[a.platform]} {a.name || a.external_id}: {a.last_error ? `chyba — ${a.last_error}` : `staženo ${dt(a.last_sync_at)}`}
          </div>
        ))}
      </Fold>
      {msg && <Notice tone={msg.bad ? 'bad' : undefined}>{msg.t}</Notice>}

      <MktBuilds ctx={ctx} />
      <MktProposals rows={d.props} ads={ads} onChanged={() => setAgain(x => x + 1)} />

      <Fold id="ads.report" title="Zpráva správce" defaultOpen
        summary={run ? `${dt(run.started_at)} · ${run.trigger === 'cron' ? 'automaticky' : 'ručně'}${run.status === 'running' ? ' · právě se vyhodnocuje' : ''}` : 'Zatím neproběhlo žádné vyhodnocení'}
        badge={run?.error ? { label: 'Chyba', bg: '#fee2e2', color: '#b91c1c' } : null}
        right={d.runs.length > 1 && (
          <select value={run?.id || ''} onChange={e => setOpenRun(e.target.value)} aria-label="Vybrat starší zprávu" className="text-xs rounded-btn" style={{ padding: '5px 8px', border: '1px solid #d4e8e0', background: '#f1faf7' }}>
            {d.runs.map(r => <option key={r.id} value={r.id}>{dt(r.started_at)}{r.status === 'failed' ? ' — chyba' : ''}</option>)}
          </select>
        )}>
        {!run && <Muted>Zatím neproběhlo žádné vyhodnocení.</Muted>}
        {run && (
          <>
            {run.cost_usd != null && <div className="text-xs mb-2" style={{ color: '#6b7280' }}>Cena vyhodnocení {Number(run.cost_usd).toFixed(2)} $</div>}
            {run.status === 'running' && <Muted>Právě se vyhodnocuje…</Muted>}
            {run.error && <Notice tone="bad">{run.error}</Notice>}
            {run.report_md && <Report text={run.report_md} />}
          </>
        )}
      </Fold>

      <Fold id="ads.last28" title="Kampaně za posledních 28 dní" defaultOpen
        summary={d.camps.length ? `běží ${live} z ${d.camps.length} · útrata ${czk(sum('cost'))} · konverzí ${num(sum('conv'), 1)}` : 'Zatím nejsou stažená žádná data'}>
        {!d.camps.length ? <Muted>Zatím nejsou stažená žádná data.</Muted> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" style={{ borderCollapse: 'collapse', minWidth: 640 }}>
              <thead><tr style={{ color: '#6b7280', textAlign: 'right' }} className="text-xs">
                <th style={{ textAlign: 'left', padding: 6 }}>Kampaň</th><th style={{ padding: 6 }}>Denní rozpočet</th><th style={{ padding: 6 }}>Útrata</th><th style={{ padding: 6 }}>Kliky</th><th style={{ padding: 6 }}>Konverze</th><th style={{ padding: 6 }}>Cena za konverzi</th>
              </tr></thead>
              <tbody>{d.camps.map(c => (
                <tr key={`${c.account_id}:${c.external_id}`} style={{ borderTop: '1px solid #eef5f1', textAlign: 'right', opacity: c.status === 'enabled' ? 1 : 0.55, fontVariantNumeric: 'tabular-nums' }}>
                  <td style={{ textAlign: 'left', padding: 6 }}><b>{c.name}</b><div className="text-xs" style={{ color: '#6b7280' }}>{platformOf(c.account_id)}{c.channel && ` · ${CHANNEL[c.channel] || c.channel}`}{c.status !== 'enabled' && ' · pozastavená'}{c.meta?.shared_budget && ' · sdílený rozpočet'}</div></td>
                  <td style={{ padding: 6 }}>{c.budget_czk != null ? czk(c.budget_czk) : '—'}</td><td style={{ padding: 6 }}>{czk(c.cost)}</td><td style={{ padding: 6 }}>{num(c.clicks)}</td><td style={{ padding: 6 }}>{num(c.conv, 1)}</td><td style={{ padding: 6 }}>{c.conv > 0 ? czk(c.cost / c.conv) : '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <div className="mt-2"><Muted>Konverze hlásí reklamní systémy; část zákazníků bez souhlasu s cookies v nich chybí. Skutečné rezervace jsou v záložce Měření.</Muted></div>
      </Fold>

      <Group>Historie a podklady ke stažení</Group>
      <MktAdsArchive ctx={ctx} />
      <MktMetaMedia ctx={ctx} />

      <Group>Pravidla</Group>
      <MktRules />
    </div>
  )
}
