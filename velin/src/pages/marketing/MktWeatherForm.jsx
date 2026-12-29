import { useState } from 'react'
import { saveSetting } from './mktApi'
import { L, Muted, Msg, inputCls, inputStyle, errText } from './mktUi'
import { Fold } from './mktFold'
import { useForm, SaveBar } from './mktForm'

// Počasí pro měření: místo, pro které se k denním číslům stahuje teplota a srážky (nastavení „measure“).
export default function MktWeatherForm({ ctx }) {
  const m = ctx.settings.measure, w = m?.weather || {}
  const { f, set, dirty, reset, saved } = useForm('measure', () => ({ name: w.name || '', lat: String(w.lat ?? ''), lon: String(w.lon ?? '') }), [ctx.settings.measure])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  async function save() {
    if (busy) return
    const lat = Number(f.lat.replace(',', '.')), lon = Number(f.lon.replace(',', '.'))
    if (!f.lat || !f.lon || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) { setMsg({ bad: true, t: 'Neplatné souřadnice (šířka −90 až 90, délka −180 až 180).' }); return }
    setBusy(true); setMsg(null)
    const r = await saveSetting('measure', { ...m, weather: { ...w, name: f.name.trim(), lat, lon } })
    if (r.ok) { saved(); await ctx.reloadSettings() }
    setBusy(false); setMsg(r.ok ? { t: 'Místo pro počasí je uložené.' } : { bad: true, t: errText(r) })
  }
  const field = (k, label) => <div><L>{label}</L><input aria-label={label} className={inputCls} style={inputStyle} value={f[k]} onChange={e => set(k, e.target.value)} /></div>
  return (
    <Fold id="measure.weather" title="Počasí u denních čísel" summary={w.name ? `podle místa ${w.name}` : 'místo není nastavené'}>
      <Muted>K denním číslům se stahuje teplota a srážky, aby bylo vidět, kdy za výkyvem stojí počasí.</Muted>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 mt-3">{field('name', 'Místo')}{field('lat', 'Zeměpisná šířka')}{field('lon', 'Zeměpisná délka')}</div>
      {msg && <div className="mt-3"><Msg m={msg} /></div>}
      <SaveBar dirty={dirty} busy={busy} onSave={save} onReset={reset} label="Uložit místo" />
    </Fold>
  )
}
