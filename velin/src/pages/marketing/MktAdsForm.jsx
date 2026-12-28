import { useState } from 'react'
import Button from '../../components/ui/Button'
import { saveSetting } from './mktApi'
import { Notice, L, Muted, Toggle, inputCls, inputStyle, errText, czk, isoDay } from './mktUi'
import { Fold } from './mktFold'
import { ModelSelect } from './MktStudioForm'
import { RampFields, rampRows, rampOnOf, rampValue } from './MktRamp'
import { ask } from '../../lib/ask'

// Správce kampaní: režim, povolení zápisu, stropy, dny běhu a připojené platformy. Mění jen majitel (superadmin).
const DAYS = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne']
const MODE_SHORT = { shadow: 'jen navrhuje (stínový režim)', approve: 'mění až po schválení', auto: 'drobnosti sám, ostatní po schválení' }
const NUMS = [['daily_cap_czk', 'Denní strop všech kampaní (Kč)', 0, 1000000], ['monthly_cap_czk', 'Měsíční strop (Kč)', 0, 10000000], ['max_change_pct', 'Největší změna rozpočtu najednou (%)', 1, 50], ['run_hour', 'Hodina spuštění (0–23)', 0, 23]]

export default function MktAdsForm({ ctx }) {
  const a = ctx.settings.ads || {}
  const ro = !ctx.superadmin
  const [f, setF] = useState(() => ({
    ...Object.fromEntries(NUMS.map(([k]) => [k, String(a[k] ?? '')])),
    mode: a.mode || 'shadow', write_enabled: a.write_enabled === true, model: a.model || 'claude-opus-5-6', run_days: a.run_days || [1, 4], auto_tier: Number(a.auto_tier) === 2 ? 2 : 1,
    hours: Object.fromEntries(DAYS.map((_, i) => [i + 1, String(a.run_hours?.[i + 1] ?? '')])),
    g_on: a.google_ads?.enabled === true, g_id: a.google_ads?.customer_id || '', g_login: a.google_ads?.login_customer_id || '', s_on: a.sklik?.enabled === true, m_sync: a.meta_ads?.sync === true,
    m_on: a.meta_ads?.enabled === true, m_cap: String(a.meta_ads?.monthly_cap_czk ?? ''), run_from: /^\d{4}-\d{2}-\d{2}$/.test(a.run_from || '') ? a.run_from : '',
    ramp: rampRows(a), ramp_on: rampOnOf(a),
  }))
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const digits = (t) => t.replace(/\D/g, '')
  const perDay = a.run_hours && typeof a.run_hours === 'object'   // umí to až databáze s plánovačem po dnech (SQL 20261230a)

  async function save() {
    if (busy) return
    const n = {}
    for (const [k, l, min, max] of NUMS) {
      const v = Number(String(f[k]).replace(',', '.'))
      if (f[k] === '' || !Number.isFinite(v) || v < min || v > max) { setMsg({ bad: true, t: `${l}: zadejte číslo ${min}–${max}.` }); return }
      n[k] = v
    }
    const run_hours = {}   // vlastní hodina dne (např. čtvrtek večer); prázdné = společná hodina
    for (const d of f.run_days) {
      const t = String(f.hours[d] ?? '').trim()
      if (t === '') continue
      const h = Number(t)
      if (!Number.isInteger(h) || h < 0 || h > 23) { setMsg({ bad: true, t: `${DAYS[d - 1]}: hodina musí být celé číslo 0–23 (nebo nechte prázdné).` }); return }
      run_hours[d] = h
    }
    if (f.g_on && digits(f.g_id).length !== 10) { setMsg({ bad: true, t: 'Google Ads: číslo účtu má 10 číslic (např. 123-456-7890).' }); return }
    if (f.g_login && digits(f.g_login).length !== 10) { setMsg({ bad: true, t: 'Google Ads: číslo správcovského účtu má 10 číslic.' }); return }
    const mCap = f.m_cap.trim() === '' ? null : Number(f.m_cap.replace(',', '.'))
    if (mCap != null && (!Number.isFinite(mCap) || mCap < 0 || mCap > 10000000)) { setMsg({ bad: true, t: 'Facebook a Instagram — měsíční strop: zadejte číslo 0–10000000 (nebo nechte prázdné).' }); return }
    const rv = rampValue(f.ramp, f.ramp_on)
    if (rv.error) { setMsg({ bad: true, t: rv.error }); return }
    if (f.m_on && !a.meta_ads?.enabled && !(await ask('Zapojit Facebook a Instagram do správce kampaní? Kampaně se začnou pravidelně vyhodnocovat stejně jako Google Ads a vzniknou návrhy změn rozpočtů. Do Facebooku se zapíše jen to, co schválíte (nebo co dovoluje zvolený režim), vždy v mezích stropů.'))) return
    if (f.write_enabled && !a.write_enabled && !(await ask('Povolit zápis do reklamních systémů? Schválené návrhy se od této chvíle opravdu provedou (v mezích stropů). První změnu udělejte malou a zkontrolujte ji přímo v Google Ads / Skliku.'))) return
    setBusy(true); setMsg(null)
    const r = await saveSetting('ads', { ...a, ...n, run_hour: Math.round(n.run_hour), mode: f.mode, write_enabled: f.write_enabled, auto_tier: f.auto_tier, model: f.model, run_days: [...f.run_days].sort(), run_from: f.run_from || '', ...(perDay ? { run_hours } : {}), ...(rv.value.steps.length || a.ramp ? { ramp: rv.value } : {}),
      google_ads: { ...a.google_ads, enabled: f.g_on, customer_id: digits(f.g_id), login_customer_id: digits(f.g_login) }, sklik: { ...a.sklik, enabled: f.s_on }, meta_ads: { ...a.meta_ads, sync: f.m_sync, enabled: f.m_on, ...(mCap != null ? { monthly_cap_czk: mCap } : {}) } })
    setBusy(false)
    if (!r.ok) { setMsg({ bad: true, t: errText(r) }); return }
    setMsg({ t: 'Uloženo.' }); ctx.reloadSettings()
  }

  return (
    <Fold id="set.ads" title="Správce kampaní"
      summary={[MODE_SHORT[a.mode] || MODE_SHORT.shadow, `stropy ${czk(a.daily_cap_czk)} denně / ${czk(a.monthly_cap_czk)} měsíčně`, (a.run_days || [1, 4]).length ? `vyhodnocuje ${(a.run_days || [1, 4]).map(d => DAYS[d - 1]).join(', ')}${a.run_from > isoDay(new Date()) ? ` (od ${a.run_from.split('-').reverse().map(Number).join('. ')})` : ''}` : 'samo nevyhodnocuje'].join(' · ')}
      badge={a.mode && a.mode !== 'shadow' && a.write_enabled !== true ? { label: 'Zápis je vypnutý' } : !a.google_ads?.enabled && !a.sklik?.enabled && !a.meta_ads?.enabled ? { label: 'Žádná platforma není zapnutá' } : null}>
      {ro && <div className="mb-3"><Notice>Toto nastavení mění jen majitel (superadmin).</Notice></div>}
      <fieldset disabled={ro} style={{ border: 'none', padding: 0, margin: 0, minWidth: 0 }}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div><L>Režim</L><select className={inputCls} style={inputStyle} value={f.mode} onChange={e => set('mode', e.target.value)}>
            <option value="shadow">Stínový — jen navrhuje, nic nemění</option><option value="approve">Mění až po schválení</option><option value="auto">Drobnosti sám, zbytek po schválení</option></select>
            {f.mode === 'auto' && <div className="mt-2"><L>Sám smí (bez schválení)</L><select className={inputCls} style={inputStyle} value={f.auto_tier} onChange={e => set('auto_tier', Number(e.target.value))}>
              <option value={1}>Jen přidat vylučující slova</option><option value={2}>I měnit rozpočty — v mezích stropů a největší změny najednou</option></select>
              <div className="mt-1"><Muted>Spuštění a pozastavení kampaně čeká vždy na vaše schválení.</Muted></div></div>}</div>
          <div className="flex items-end pb-2"><Toggle label="Povolit zápis do reklamních systémů" checked={f.write_enabled} disabled={ro || f.mode === 'shadow'} onChange={v => set('write_enabled', v)} /></div>
          {NUMS.map(([k, l]) => <div key={k}><L>{l}</L><input className={inputCls} style={inputStyle} inputMode="numeric" value={f[k]} onChange={e => set(k, e.target.value)} /></div>)}
          <div><L>Kdy vyhodnocovat</L><div className="flex gap-3 flex-wrap pt-1.5">{DAYS.map((d, i) => <Toggle key={d} label={d} disabled={ro} checked={f.run_days.includes(i + 1)} onChange={v => set('run_days', v ? [...f.run_days, i + 1] : f.run_days.filter(x => x !== i + 1))} />)}</div></div>
          {perDay && f.run_days.length > 0 && <div><L>Jiná hodina pro některý den (prázdné = společná hodina)</L><div className="flex gap-2 flex-wrap pt-1.5">
            {[...f.run_days].sort().map(d => <label key={d} className="flex items-center gap-1 text-sm">{DAYS[d - 1]}
              <input className={inputCls} style={{ ...inputStyle, width: 56 }} inputMode="numeric" placeholder="—" value={f.hours[d] ?? ''} onChange={e => set('hours', { ...f.hours, [d]: e.target.value })} /> h</label>)}</div></div>}
          <div><L>Pravidelně vyhodnocovat až od (prázdné = hned)</L><input type="date" className={inputCls} style={inputStyle} value={f.run_from} onChange={e => set('run_from', e.target.value)} />
            <div className="mt-1"><Muted>Do tohoto dne se samo nic nevyhodnocuje. Tlačítko „Vyhodnotit teď“ v Kampaních funguje kdykoli.</Muted></div></div>
          <RampFields rows={f.ramp} setRows={v => set('ramp', v)} on={f.ramp_on} setOn={v => set('ramp_on', v)} ro={ro} />
          <div><L>Model správce</L><ModelSelect value={f.model} disabled={ro} onChange={v => set('model', v)} /></div>
          <div className="grid grid-cols-1 gap-2"><Toggle label="Google Ads" checked={f.g_on} disabled={ro} onChange={v => set('g_on', v)} />
            <input className={inputCls} style={inputStyle} placeholder="Číslo účtu 123-456-7890" value={f.g_id} onChange={e => set('g_id', e.target.value)} />
            <input className={inputCls} style={inputStyle} placeholder="Správcovský účet (jen když ho používáte)" value={f.g_login} onChange={e => set('g_login', e.target.value)} /></div>
          <div><Toggle label="Sklik (Seznam)" checked={f.s_on} disabled={ro} onChange={v => set('s_on', v)} /><div className="mt-1"><Muted>Účet se pozná sám podle klíče.</Muted></div></div>
          <div><Toggle label="Facebook a Instagram — stahovat denní útratu" checked={f.m_sync || f.m_on} disabled={ro || f.m_on} onChange={v => set('m_sync', v)} />
            <div className="mt-1"><Muted>Jen čte: každý den stáhne, kolik která kampaň utratila (Měření → Odkud přišly rezervace).</Muted></div></div>
          <div className="grid grid-cols-1 gap-2"><Toggle label="Facebook a Instagram — zapojit do správce kampaní" checked={f.m_on} disabled={ro} onChange={v => set('m_on', v)} />
            <Muted>Kampaně se vyhodnocují ve stejné dny jako Google Ads: kde útrata přináší zaplacené rezervace, navrhne se přidat, kde ne, ubrat. Přístup drží token Facebooku na serveru.</Muted>
            <div><L>Měsíční strop Facebooku a Instagramu (Kč) — navíc k celkovému stropu</L><input className={inputCls} style={inputStyle} inputMode="numeric" placeholder="bez vlastního stropu" value={f.m_cap} onChange={e => set('m_cap', e.target.value)} /></div></div>
        </div>
        {msg && <div className="mt-3"><Notice tone={msg.bad ? 'bad' : undefined}>{msg.t}</Notice></div>}
        {!ro && <div className="mt-4"><Button green onClick={save} disabled={busy}>Uložit kampaně</Button></div>}
      </fieldset>
    </Fold>
  )
}
