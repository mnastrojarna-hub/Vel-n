import { useState, useEffect } from 'react'
import Card from '../../components/ui/Card'
import { saveSetting, adminStatus } from './mktApi'
import { H, L, Muted, Msg, Toggle, inputCls, inputStyle, errText } from './mktUi'
import { useForm, SaveBar, Fields } from './mktForm'
import { Go } from './MktOverview'

// Sítě: kam se videa zveřejňují a do kterého účtu (čísla účtů nejsou tajná). Přístupy a zkouška spojení
// jsou v Připojení služeb.
export default function MktNetworks({ ctx }) {
  const { f, setF, dirty, reset, saved } = useForm('publish', () => structuredClone({ instagram: {}, facebook: {}, youtube: {}, ...ctx.settings.publish }), [ctx.settings.publish])
  const [st, setSt] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  useEffect(() => { adminStatus().then(r => setSt(r.ok ? r.data : null)) }, [])
  const set = (net, k, v) => setF(x => ({ ...x, [net]: { ...x[net], [k]: v } }))
  const miss = (names) => !!st?.edge && names.some(n => !st.edge[n])
  const metaMiss = miss(['MKT_META_TOKEN']), ytMiss = miss(['MKT_YT_CLIENT_ID', 'MKT_YT_CLIENT_SECRET', 'MKT_YT_REFRESH_TOKEN'])
  const Missing = () => <div className="text-sm sm:col-span-2" style={{ color: '#92400e' }}>Služba ještě není připojená. <Go onClick={() => ctx.go('nastaveni', { pohled: 'pripojeni' })}>Připojení služeb</Go></div>

  async function save() {
    if (busy) return
    if (f.instagram.enabled && !/^\d+$/.test((f.instagram.ig_user_id || '').trim())) { setMsg({ bad: true, t: 'Instagram: vyplňte číselné ID účtu.' }); return }
    if (f.facebook.enabled && !/^\d+$/.test((f.facebook.page_id || '').trim())) { setMsg({ bad: true, t: 'Facebook: vyplňte číselné ID stránky.' }); return }
    setBusy(true); setMsg(null)
    const r = await saveSetting('publish', { ...f, instagram: { ...f.instagram, ig_user_id: (f.instagram.ig_user_id || '').trim() }, facebook: { ...f.facebook, page_id: (f.facebook.page_id || '').trim() } })
    if (r.ok) { saved(); await ctx.reloadSettings() }
    setBusy(false); setMsg(r.ok ? { t: 'Sítě jsou uložené.' } : { bad: true, t: errText(r) })
  }

  return (
    <Card>
      <H>Sítě — kam se videa zveřejňují</H>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3 items-start">
        <Fields title="Instagram" cols={1}>
          <Toggle label="Zveřejňovat na Instagram" checked={f.instagram.enabled} onChange={v => set('instagram', 'enabled', v)} />
          <div><L hint="číslo profesionálního účtu z Meta Business Suite">ID Instagram účtu</L><input aria-label="ID Instagram účtu" className={inputCls} style={inputStyle} inputMode="numeric" value={f.instagram.ig_user_id || ''} onChange={e => set('instagram', 'ig_user_id', e.target.value)} /></div>
          {metaMiss && <Missing />}
        </Fields>
        <Fields title="Facebook" cols={1}>
          <Toggle label="Zveřejňovat na Facebook" checked={f.facebook.enabled} onChange={v => set('facebook', 'enabled', v)} />
          <div><L hint="Facebook → stránka → Informace → Transparentnost">ID Facebook stránky</L><input aria-label="ID Facebook stránky" className={inputCls} style={inputStyle} inputMode="numeric" value={f.facebook.page_id || ''} onChange={e => set('facebook', 'page_id', e.target.value)} /></div>
          {metaMiss && <Missing />}
        </Fields>
        <Fields title="YouTube" cols={1}>
          <Toggle label="Zveřejňovat na YouTube (krátká videa)" checked={f.youtube.enabled} onChange={v => set('youtube', 'enabled', v)} />
          <div><L>Kdo video uvidí</L>
            <select aria-label="Kdo video uvidí" className={inputCls} style={inputStyle} value={f.youtube.privacy || 'public'} onChange={e => set('youtube', 'privacy', e.target.value)}>
              <option value="public">Všichni</option><option value="unlisted">Jen kdo má odkaz</option><option value="private">Nikdo (soukromé)</option>
            </select>
          </div>
          <Muted>Video na výšku do 3 minut zařadí YouTube mezi krátká videa (Shorts) samo.</Muted>
          {ytMiss && <Missing />}
        </Fields>
      </div>
      <div className="mt-3"><Toggle label="Označovat videa jako vytvořená umělou inteligencí" checked={f.ai_label !== false} onChange={v => setF(x => ({ ...x, ai_label: v }))} />
        <Muted>Sítě označení u realistického obsahu z umělé inteligence vyžadují. Doporučeno nechat zapnuté.</Muted></div>
      {msg && <div className="mt-3"><Msg m={msg} /></div>}
      <SaveBar dirty={dirty} busy={busy} onSave={save} onReset={reset} label="Uložit sítě" />
    </Card>
  )
}
