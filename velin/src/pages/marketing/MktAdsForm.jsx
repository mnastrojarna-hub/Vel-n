import { useState } from 'react'
import Card from '../../components/ui/Card'
import { saveSetting } from './mktApi'
import { Notice, H, L, Muted, Msg, Toggle, inputCls, inputStyle, errText } from './mktUi'
import { ModelSelect } from './MktStudioForm'
import { RampFields, rampRows, rampOnOf, rampValue } from './MktRamp'
import { capText, CAP_HINT } from './mktMoney'
import { askCost } from './mktActions'
import { useForm, SaveBar, Fields } from './mktForm'
import { adsRisks, MODE_LABEL, DAYS } from './mktAdsRisks'

// Správce kampaní: co smí, stropy, kdy vyhodnocuje a které účty. Mění jen majitel (superadmin). Hodnoty stropů
// hlídá pojistka v marketing-worker/src/ads/guard.js — tady se jen zapisují.
const NUMS = { daily_cap_czk: ['Denní strop všech kampaní (Kč)', 0, 1000000], monthly_cap_czk: ['Měsíční strop všech kampaní (Kč)', 0, 10000000], max_change_pct: ['Největší změna rozpočtu najednou (%)', 1, 50], run_hour: ['Hodina vyhodnocení (0–23)', 0, 23] }
const digits = (t) => t.replace(/\D/g, '')
const toNum = (t) => Number(String(t).trim().replace(',', '.'))

export default function MktAdsForm({ ctx }) {
  const a = ctx.settings.ads || {}, ro = !ctx.superadmin
  const { f, set, dirty, reset, saved } = useForm('ads', () => ({
    ...Object.fromEntries(Object.keys(NUMS).map(k => [k, String(a[k] ?? '')])),
    mode: a.mode || 'shadow', write_enabled: a.write_enabled === true, model: a.model || 'claude-opus-5-6', run_days: a.run_days || [1, 4], auto_tier: Number(a.auto_tier) === 2 ? 2 : 1,
    hours: Object.fromEntries(DAYS.map((_, i) => [i + 1, String(a.run_hours?.[i + 1] ?? '')])),
    g_on: a.google_ads?.enabled === true, g_id: a.google_ads?.customer_id || '', g_login: a.google_ads?.login_customer_id || '', s_on: a.sklik?.enabled === true, m_sync: a.meta_ads?.sync === true,
    m_on: a.meta_ads?.enabled === true, m_cap: String(a.meta_ads?.monthly_cap_czk ?? ''), run_from: /^\d{4}-\d{2}-\d{2}$/.test(a.run_from || '') ? a.run_from : '',
    ramp: rampRows(a), ramp_on: rampOnOf(a),
  }), [ctx.settings.ads])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const perDay = a.run_hours && typeof a.run_hours === 'object'   // umí to až databáze s plánovačem po dnech (SQL 20261230a)

  /** Formulář → hodnota k uložení, nebo { error }. */
  function build() {
    const n = {}
    for (const [k, [l, min, max]] of Object.entries(NUMS)) {
      const v = toNum(f[k])
      if (f[k].trim() === '' || !Number.isFinite(v) || v < min || v > max) return { error: `${l}: zadejte číslo ${min}–${max}${k.endsWith('_cap_czk') ? ' (0 = bez stropu)' : ''}.` }
      n[k] = v
    }
    const run_hours = {}   // vlastní hodina dne (např. čtvrtek večer); prázdné = společná hodina
    for (const d of f.run_days) {
      const t = String(f.hours[d] ?? '').trim()
      if (t === '') continue
      const h = Number(t)
      if (!Number.isInteger(h) || h < 0 || h > 23) return { error: `${DAYS[d - 1]}: hodina musí být celé číslo 0–23 (nebo nechte prázdné).` }
      run_hours[d] = h
    }
    if (f.g_on && digits(f.g_id).length !== 10) return { error: 'Google Ads: číslo účtu má 10 číslic (např. 123-456-7890).' }
    if (f.g_login && digits(f.g_login).length !== 10) return { error: 'Google Ads: číslo správcovského účtu má 10 číslic.' }
    const mCap = f.m_cap.trim() === '' ? null : toNum(f.m_cap)
    if (mCap == null && a.meta_ads?.monthly_cap_czk != null) return { error: 'Měsíční strop Facebooku a Instagramu: zadejte číslo. Chcete-li být bez vlastního stropu, napište 0.' }
    if (mCap != null && (!Number.isFinite(mCap) || mCap < 0 || mCap > 10000000)) return { error: 'Měsíční strop Facebooku a Instagramu: zadejte číslo 0–10000000.' }
    const rv = rampValue(f.ramp, f.ramp_on)
    if (rv.error) return { error: rv.error }
    return { value: { ...a, ...n, run_hour: Math.round(n.run_hour), mode: f.mode, write_enabled: f.write_enabled, auto_tier: f.auto_tier, model: f.model, run_days: [...f.run_days].sort(), run_from: f.run_from || '', ...(perDay ? { run_hours } : {}), ...(rv.value.steps.length || a.ramp ? { ramp: rv.value } : {}),
      google_ads: { ...a.google_ads, enabled: f.g_on, customer_id: digits(f.g_id), login_customer_id: digits(f.g_login) }, sklik: { ...a.sklik, enabled: f.s_on }, meta_ads: { ...a.meta_ads, sync: f.m_sync, enabled: f.m_on, ...(mCap != null ? { monthly_cap_czk: mCap } : {}) } } }
  }
  async function save() {
    if (busy) return
    const b = build()
    if (b.error) { setMsg({ bad: true, t: b.error }); return }
    const risks = adsRisks(a, b.value)
    if (risks.length && !(await askCost(`Uloží se tyto změny pravidel útraty:\n${risks.map(x => `• ${x}`).join('\n')}`, 'Uložit změny', 'Změna pravidel útraty'))) return
    setBusy(true); setMsg(null)
    const r = await saveSetting('ads', b.value)
    if (r.ok) { saved(); await ctx.reloadSettings() }
    setBusy(false); setMsg(r.ok ? { t: 'Správce kampaní je uložený.' } : { bad: true, t: errText(r) })
  }
  const inp = (label, props) => <input aria-label={label} className={inputCls} style={inputStyle} {...props} />
  const Num = (k, hint) => <div><L hint={hint}>{NUMS[k][0]}</L>{inp(NUMS[k][0], { inputMode: 'numeric', value: f[k], onChange: e => set(k, e.target.value) })}{k.endsWith('_cap_czk') && f[k].trim() !== '' && !(toNum(f[k]) > 0) && <NoCap />}</div>

  return (
    <Card>
      <H>Správce kampaní</H>
      {ro && <div className="mb-3"><Notice>Toto nastavení mění jen majitel (superadmin).</Notice></div>}
      <fieldset disabled={ro} className="grid grid-cols-1 gap-3" style={{ border: 'none', padding: 0, margin: 0, minWidth: 0 }}>
        <Fields title="Co správce smí">
          <div><L>Režim</L><select aria-label="Režim" className={inputCls} style={inputStyle} value={f.mode} onChange={e => set('mode', e.target.value)}>{Object.entries(MODE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div className="flex items-end pb-2"><Toggle label="Povolit zápis do reklamních systémů" checked={f.write_enabled} disabled={ro || f.mode === 'shadow'} onChange={v => set('write_enabled', v)} /></div>
          {f.mode === 'auto' && <div className="sm:col-span-2"><L>Co smí udělat bez schválení</L><select aria-label="Co smí udělat bez schválení" className={inputCls} style={inputStyle} value={f.auto_tier} onChange={e => set('auto_tier', Number(e.target.value))}>
            <option value={1}>Jen přidat vylučující slova</option><option value={2}>I měnit rozpočty — v mezích stropů a největší změny najednou</option></select></div>}
          <div className="sm:col-span-2"><Muted>Spuštění a pozastavení kampaně čeká vždy na schválení majitelem.</Muted></div>
        </Fields>
        <Fields title="Stropy útraty" note={`Pojistka nepustí změnu, která by strop překročila. ${CAP_HINT}.`}>
          {Num('daily_cap_czk')}{Num('monthly_cap_czk')}
          <div><L hint="hlídá se navíc k celkovému">Měsíční strop Facebooku a Instagramu (Kč)</L>{inp('Měsíční strop Facebooku a Instagramu', { inputMode: 'numeric', value: f.m_cap, onChange: e => set('m_cap', e.target.value) })}{f.m_cap.trim() !== '' && !(toNum(f.m_cap) > 0) && <NoCap text="bez vlastního stropu" />}</div>
          {Num('max_change_pct', 'nejvýš 50 %')}
        </Fields>
        <Fields title="Kdy vyhodnocuje" note="Do data níže se samo nic nevyhodnocuje. Tlačítko „Vyhodnotit teď“ v Kampaních funguje kdykoli.">
          <div><L>Dny</L><div className="flex gap-3 flex-wrap pt-1.5">{DAYS.map((d, i) => <Toggle key={d} label={d} disabled={ro} checked={f.run_days.includes(i + 1)} onChange={v => set('run_days', v ? [...f.run_days, i + 1] : f.run_days.filter(x => x !== i + 1))} />)}</div></div>
          {Num('run_hour')}
          {perDay && f.run_days.length > 0 && <div><L hint="prázdné = společná hodina">Jiná hodina pro některý den</L><div className="flex gap-2 flex-wrap pt-1.5">
            {[...f.run_days].sort().map(d => <label key={d} className="flex items-center gap-1 text-sm">{DAYS[d - 1]}
              <input className={inputCls} style={{ ...inputStyle, width: 56 }} inputMode="numeric" placeholder="—" value={f.hours[d] ?? ''} onChange={e => set('hours', { ...f.hours, [d]: e.target.value })} /> h</label>)}</div></div>}
          <div><L hint="prázdné = hned">Pravidelně až od</L>{inp('Pravidelně vyhodnocovat až od', { type: 'date', value: f.run_from, onChange: e => set('run_from', e.target.value) })}</div>
          <div><L>Kdo kampaně vyhodnocuje</L><ModelSelect label="Kdo kampaně vyhodnocuje" value={f.model} disabled={ro} onChange={v => set('model', v)} /></div>
        </Fields>
        <Fields title="Postupný náběh rozpočtu nových kampaní"><RampFields rows={f.ramp} setRows={v => set('ramp', v)} on={f.ramp_on} setOn={v => set('ramp_on', v)} ro={ro} /></Fields>
        <Fields title="Reklamní účty">
          <div className="grid grid-cols-1 gap-2 content-start"><Toggle label="Google Ads" checked={f.g_on} disabled={ro} onChange={v => set('g_on', v)} />
            {inp('Číslo účtu Google Ads', { placeholder: 'Číslo účtu 123-456-7890', value: f.g_id, onChange: e => set('g_id', e.target.value) })}
            {inp('Správcovský účet Google Ads', { placeholder: 'Správcovský účet (jen když ho používáte)', value: f.g_login, onChange: e => set('g_login', e.target.value) })}</div>
          <div className="grid grid-cols-1 gap-2 content-start"><Toggle label="Facebook a Instagram — zapojit do správce kampaní" checked={f.m_on} disabled={ro} onChange={v => set('m_on', v)} />
            <Muted>Vyhodnocují se ve stejné dny jako Google Ads: kde útrata přináší zaplacené rezervace, navrhne se přidat, kde ne, ubrat.</Muted>
            <Toggle label="Facebook a Instagram — stahovat denní útratu" checked={f.m_sync || f.m_on} disabled={ro || f.m_on} onChange={v => set('m_sync', v)} />
            <Muted>Jen čte: každý den stáhne, kolik která kampaň utratila (Výsledky → Odkud přišly rezervace).</Muted></div>
          <div><Toggle label="Sklik (Seznam)" checked={f.s_on} disabled={ro} onChange={v => set('s_on', v)} /><div className="mt-1"><Muted>Účet se pozná sám podle klíče.</Muted></div></div>
        </Fields>
      </fieldset>
      {msg && <div className="mt-3"><Msg m={msg} /></div>}
      {!ro && <SaveBar dirty={dirty} busy={busy} onSave={save} onReset={reset} label="Uložit správce kampaní" />}
      {ro && <div className="mt-2 text-xs" style={{ color: '#6b7280' }}>Stropy dnes: denně {capText(a.daily_cap_czk)}, měsíčně {capText(a.monthly_cap_czk)}.</div>}
    </Card>
  )
}
const NoCap = ({ text = 'bez stropu' }) => <div className="text-xs font-bold mt-1" style={{ color: '#92400e' }}>= {text}, pojistka útratu neomezuje</div>
