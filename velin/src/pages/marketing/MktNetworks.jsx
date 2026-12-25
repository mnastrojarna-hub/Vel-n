import { useState, useEffect } from 'react'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { saveSetting, adminStatus, adminTest } from './mktApi'
import { Notice, H, L, Muted, Toggle, inputCls, inputStyle, errText } from './mktUi'

// Sítě: zapnutí Instagramu, Facebooku a YouTube, jejich ID (nejsou tajná) a zkouška spojení.
// Tokeny se sem nezadávají — patří do Supabase → Edge Functions → Secrets.
const Missing = ({ names }) => <div className="text-xs mt-2" style={{ color: '#92400e' }}>Chybí přístup v Supabase Secrets: <b>{names.join(', ')}</b></div>

export default function MktNetworks({ ctx }) {
  const [f, setF] = useState(() => structuredClone({ instagram: {}, facebook: {}, youtube: {}, ...ctx.settings.publish }))
  const [st, setSt] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [test, setTest] = useState({})
  useEffect(() => { adminStatus().then(r => setSt(r.ok ? r.data : null)) }, [])
  const set = (net, k, v) => setF(x => ({ ...x, [net]: { ...x[net], [k]: v } }))
  const miss = (names) => (st?.edge ? names.filter(n => !st.edge[n]) : [])
  const metaMiss = miss(['MKT_META_TOKEN']), ytMiss = miss(['MKT_YT_CLIENT_ID', 'MKT_YT_CLIENT_SECRET', 'MKT_YT_REFRESH_TOKEN'])

  async function save() {
    if (busy) return
    if (f.instagram.enabled && !/^\d+$/.test((f.instagram.ig_user_id || '').trim())) { setMsg({ bad: true, t: 'Instagram: vyplňte číselné ID účtu.' }); return }
    if (f.facebook.enabled && !/^\d+$/.test((f.facebook.page_id || '').trim())) { setMsg({ bad: true, t: 'Facebook: vyplňte číselné ID stránky.' }); return }
    setBusy(true); setMsg(null)
    const r = await saveSetting('publish', { ...f, instagram: { ...f.instagram, ig_user_id: (f.instagram.ig_user_id || '').trim() }, facebook: { ...f.facebook, page_id: (f.facebook.page_id || '').trim() } })
    setBusy(false)
    if (!r.ok) { setMsg({ bad: true, t: errText(r) }); return }
    setMsg({ t: 'Uloženo.' }); ctx.reloadSettings()
  }
  async function run(service) {
    setTest(t => ({ ...t, [service]: { busy: true } }))
    const r = await adminTest(service)
    setTest(t => ({ ...t, [service]: r.ok ? r.data : { ok: false, lines: [errText(r)] } }))
  }
  const result = (service) => test[service] && !test[service].busy && (
    <div className="mt-3 text-sm rounded-card p-3" style={{ background: test[service].ok ? '#f1faf7' : '#fee2e2', color: test[service].ok ? '#1a2e22' : '#b91c1c' }}>
      {(test[service].lines || []).map((l, i) => <div key={i}>{l}</div>)}
    </div>
  )

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <H>Instagram a Facebook</H>
        <div className="grid grid-cols-1 gap-3">
          <Toggle label="Zveřejňovat na Instagram" checked={f.instagram.enabled} onChange={v => set('instagram', 'enabled', v)} />
          <div><L hint="číslo profesionálního účtu z Meta Business Suite">ID Instagram účtu</L><input className={inputCls} style={inputStyle} inputMode="numeric" value={f.instagram.ig_user_id || ''} onChange={e => set('instagram', 'ig_user_id', e.target.value)} /></div>
          <Toggle label="Zveřejňovat na Facebook" checked={f.facebook.enabled} onChange={v => set('facebook', 'enabled', v)} />
          <div><L hint="Facebook → stránka → Informace → Transparentnost">ID Facebook stránky</L><input className={inputCls} style={inputStyle} inputMode="numeric" value={f.facebook.page_id || ''} onChange={e => set('facebook', 'page_id', e.target.value)} /></div>
        </div>
        {!!metaMiss.length && <Missing names={metaMiss} />}
        <div className="mt-3"><Button small onClick={() => run('meta')} disabled={test.meta?.busy}>{test.meta?.busy ? 'Zkouším…' : 'Vyzkoušet spojení'}</Button></div>
        {result('meta')}
      </Card>
      <Card>
        <H>YouTube</H>
        <div className="grid grid-cols-1 gap-3">
          <Toggle label="Zveřejňovat na YouTube (Shorts)" checked={f.youtube.enabled} onChange={v => set('youtube', 'enabled', v)} />
          <div><L>Viditelnost</L>
            <select className={inputCls} style={inputStyle} value={f.youtube.privacy || 'public'} onChange={e => set('youtube', 'privacy', e.target.value)}>
              <option value="public">Veřejné</option><option value="unlisted">Neveřejné (jen s odkazem)</option><option value="private">Soukromé</option>
            </select>
          </div>
          <Muted>Video na výšku do 3 minut zařadí YouTube mezi Shorts samo.</Muted>
        </div>
        {!!ytMiss.length && <Missing names={ytMiss} />}
        <div className="mt-3"><Button small onClick={() => run('youtube')} disabled={test.youtube?.busy}>{test.youtube?.busy ? 'Zkouším…' : 'Vyzkoušet spojení'}</Button></div>
        {result('youtube')}
      </Card>
      <Card className="lg:col-span-2">
        <Toggle label="Označovat videa jako vytvořená umělou inteligencí" checked={f.ai_label !== false} onChange={v => setF(x => ({ ...x, ai_label: v }))} />
        <div className="mt-1"><Muted>Sítě označení u realistického obsahu z umělé inteligence vyžadují. Doporučeno nechat zapnuté.</Muted></div>
        {msg && <div className="mt-3"><Notice tone={msg.bad ? 'bad' : undefined}>{msg.t}</Notice></div>}
        <div className="mt-4"><Button green onClick={save} disabled={busy}>Uložit sítě</Button></div>
      </Card>
    </div>
  )
}
