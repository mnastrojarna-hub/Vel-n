import { useState } from 'react'
import Button from '../../components/ui/Button'
import { saveAsset, uploadAssetImage, fileUrl } from './mktApi'
import { L, Notice, inputCls, inputStyle, errText } from './mktUi'
import { queueJob } from './mktActions'
import MktVoicePicker from './MktVoicePicker'
import { ask } from '../../lib/ask'

// Karta postavy / rekvizity / místa: obrázky (první = hlavní vzor pro video), popis podoby a hlas.
const KIND = { character: 'postava', prop: 'rekvizita', location: 'místo', style: 'styl' }
const SAMPLE_BUSY = 'Ukázka se teď nezadala, protože ještě běží jiná úloha s hlasy — až doběhne, klepněte na „Namluvit ukázku“.'
const pathOf = (i) => (typeof i === 'string' ? i : i?.path)

export default function MktAssetCard({ asset: a, onSaved }) {
  const [f, setF] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [note, setNote] = useState(null)
  const [pick, setPick] = useState(false)   // otevřený výběr hlasu z knihovny
  const [asked, setAsked] = useState(false) // ukázka hlasu je zadaná, čeká se na ni
  const [lost, setLost] = useState({})   // obrázky, jejichž soubor v úložišti (zatím) není
  const imgs = a.images || []
  const primary = imgs.findIndex(i => i?.primary)
  async function save(patch, close) {
    setBusy(true); setErr(null)
    const r = await saveAsset(a.id, patch); setBusy(false)
    if (!r.ok) { setErr(errText(r)); return false }
    if (close) setF(null)
    onSaved()
    return true
  }
  async function upload(e) {
    const file = e.target.files?.[0]; e.target.value = ''
    if (!file) return
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) { setErr('Obrázek musí být PNG, JPG nebo WebP.'); return }
    setBusy(true); setErr(null)
    const r = await uploadAssetImage(a.key, file); setBusy(false)
    if (!r.ok) { setErr(errText(r)); return }
    save({ images: [...imgs, { path: r.data, label: '', primary: !imgs.length }] })
  }
  const v = a.ext?.voice
  const pitch = Number(a.ext?.voice_pitch ?? 0)
  const voiceNow = v && a.voice_id && (v.tried || []).includes(a.voice_id) ? v : null   // ukázka patří k uloženému hlasu
  async function saveForm() {
    const p = Number(String(f.pitch).replace(',', '.'))
    if (a.kind === 'character' && (!Number.isFinite(p) || p < -12 || p > 12)) { setErr('Výška hlasu: zadejte číslo −12 až 12.'); return }
    const { pitch: _, ...rest } = f
    const changed = a.kind === 'character' && a.voice_id && p !== pitch
    const id = f.voice_id.trim(), newVoice = a.kind === 'character' && id && id !== (a.voice_id || '')   // Voice ID vložené ručně
    const ok = await save({ ...rest, name: f.name.trim(), voice_id: id, ...(a.kind === 'character' ? { ext: { ...(a.ext || {}), voice_pitch: p } } : {}) }, true)
    if (ok && newVoice) { makeSample('Hlas je uložený. '); return }
    if (!ok || !changed) return
    // ukázka má znít jako ve videu → po změně výšky se namluví znovu
    const m = await queueJob('voice', { key: a.key, sample: true }, 'Ukázka s novou výškou hlasu se připravuje — za pár minut ji tu půjde přehrát. Hlas v hotovém dílu se změní při další výrobě videa.')
    if (!m.bad) setNote(m.queued ? m.t : SAMPLE_BUSY)
  }
  async function findVoice() {
    setBusy(true); setErr(null)
    const m = await queueJob('voice', { key: a.key }, 'Hledá se hlas v ElevenLabs — za pár minut se tu objeví i s ukázkou.')
    setBusy(false); if (m.bad) setErr(m.t); else setNote(m.t)
  }
  // konkurz: několik vysokých hlasů z ElevenLabs s ukázkou — vybere se poslechem
  const options = a.ext?.voice_options?.list || []
  async function audition() {
    setBusy(true); setErr(null)
    const m = await queueJob('voice', { key: a.key, audition: true }, 'Hledají se vysoké hlasy v ElevenLabs — za pár minut se tu objeví na výběr i s ukázkami.')
    setBusy(false); if (m.bad) setErr(m.t); else setNote(m.t)
  }
  const useVoice = (o) => save({ voice_id: o.voice_id, ext: { ...(a.ext || {}), voice_pitch: 0,
    voice: { name: o.name, accent: o.note || '', sample: o.sample, library_id: o.library_id || o.voice_id, tried: [...new Set([...(v?.tried || []), o.voice_id])] } } })
  // ukázka hlasu s větou postavy (po výběru hlasu z knihovny, nebo když ukázka chybí)
  async function makeSample(lead = '') {
    const m = await queueJob('voice', { key: a.key, sample: true }, 'Ukázka s větou postavy se připravuje — za pár minut ji tu půjde přehrát.')
    setAsked(m.queued)
    setNote(lead + (m.bad ? `Ukázku se nepodařilo zadat (${m.t})` : m.queued ? m.t : SAMPLE_BUSY))
  }
  async function pickVoice(o) {
    const ok = await save({ voice_id: o.voice_id, ext: { ...(a.ext || {}), voice_pitch: 0,
      voice: { name: o.name, accent: o.about || '', sample: null, library_id: o.voice_id, owner: o.owner || '', tried: [...new Set([...(v?.tried || []), o.voice_id])] } } })
    if (ok) { setPick(false); makeSample(`Hlas „${o.name}“ je nastavený. `) }
  }
  const setPrimary = (n) => save({ images: imgs.map((i, k) => ({ ...(typeof i === 'string' ? { path: i } : i), primary: k === n })) })
  const remove = async (n) => {
    if (!(await ask('Obrázek přestane sloužit jako vzor podoby. Soubor v úložišti zůstane.', { title: 'Odebrat obrázek z karty', danger: true, confirmLabel: 'Odebrat' }))) return
    const left = imgs.filter((_, k) => k !== n).map(i => (typeof i === 'string' ? { path: i } : { ...i }))
    if (left.length && !left.some(i => i.primary)) left[0].primary = true
    save({ images: left })
  }
  return (
    <div className="rounded-card p-3" style={{ border: '1px solid #d4e8e0', opacity: a.active ? 1 : 0.55 }}>
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-extrabold">{a.name} <span className="text-xs font-normal" style={{ color: '#6b7280' }}>{KIND[a.kind]} · {a.key}</span></div>
        {!f && <Button small onClick={() => setF({ name: a.name, prompt: a.prompt, notes: a.notes, voice_id: a.voice_id, pitch: String(pitch) })}>Upravit</Button>}
      </div>
      <div className="flex gap-2 mt-2 flex-wrap items-start">
        {imgs.map((i, n) => (
          <div key={pathOf(i)} style={{ width: 84 }}>
            <a href={fileUrl(pathOf(i))} target="_blank" rel="noreferrer">{lost[pathOf(i)]
              ? <div className="flex items-center justify-center text-xs text-center" style={{ width: 84, height: 84, borderRadius: 8, border: '1px solid #d4e8e0', background: '#f1faf7', color: '#6b7280' }}>obrázek zatím není nahraný</div>
              : <img src={fileUrl(pathOf(i))} alt={i?.label || a.name} loading="lazy" onError={() => setLost(x => ({ ...x, [pathOf(i)]: true }))} style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 8, border: n === (primary < 0 ? 0 : primary) ? '3px solid #74FB71' : '1px solid #d4e8e0' }} />}</a>
            <div className="flex justify-between text-xs mt-0.5">
              {n === (primary < 0 ? 0 : primary) ? <span style={{ color: '#1a8a18' }}>hlavní</span> : <button disabled={busy} onClick={() => setPrimary(n)} className="underline cursor-pointer" style={{ background: 'none', border: 'none', padding: 0, color: '#4b5563' }}>hlavní</button>}
              <button disabled={busy} onClick={() => remove(n)} title="Odebrat" className="cursor-pointer" style={{ background: 'none', border: 'none', padding: 0, color: '#b91c1c' }}>✕</button>
            </div>
          </div>
        ))}
        <label className="flex items-center justify-center text-xs text-center cursor-pointer" style={{ width: 84, height: 84, borderRadius: 8, border: '1px dashed #9ca3af', color: '#6b7280' }}>
          {busy ? 'Pracuji…' : '+ obrázek'}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={upload} disabled={busy} style={{ display: 'none' }} />
        </label>
      </div>
      {err && <div className="mt-2"><Notice tone="bad">{err}</Notice></div>}
      {f ? (
        <div className="grid grid-cols-1 gap-2 mt-3">
          <div><L>Jméno</L><input className={inputCls} style={inputStyle} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
          <div><L hint="anglicky, jde do každého záběru">Popis podoby</L><textarea className={inputCls} style={inputStyle} rows={4} value={f.prompt} onChange={e => setF({ ...f, prompt: e.target.value })} /></div>
          <div><L hint="povaha a role, česky pro scenáristu">Poznámky</L><textarea className={inputCls} style={inputStyle} rows={2} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></div>
          {a.kind === 'character' && <div><L hint="kód hlasu z ElevenLabs">Hlas</L><input className={inputCls} style={inputStyle} value={f.voice_id} onChange={e => setF({ ...f, voice_id: e.target.value })} /></div>}
          {a.kind === 'character' && <div><L hint="doladění v půltónech, −12 až 12: kladné číslo = vyšší hlas, 0 = jak ho ElevenLabs namluví; větší posun zní uměle">Výška hlasu</L><input className={inputCls} style={inputStyle} inputMode="decimal" value={f.pitch} onChange={e => setF({ ...f, pitch: e.target.value })} /></div>}
          <div className="flex gap-2"><Button small green disabled={busy || !f.name.trim()} onClick={saveForm}>Uložit</Button><Button small onClick={() => setF(null)}>Zrušit</Button></div>
        </div>
      ) : (
        <div className="text-xs mt-2" style={{ color: '#6b7280' }}>{a.notes}{a.kind === 'character' && (
          <div className="mt-1">
            {a.voice_id ? `Hlas: ${voiceNow ? `${voiceNow.name}${voiceNow.accent ? ` (${voiceNow.accent})` : ''}` : a.voice_id}${pitch ? ` · výška ${pitch > 0 ? '+' : ''}${pitch}` : ''}` : 'Hlas zatím není nastavený'}
            {voiceNow?.sample && <audio src={fileUrl(voiceNow.sample)} controls preload="none" className="block mt-1" style={{ width: '100%', height: 36 }} />}
            {a.voice_id && !voiceNow?.sample && !asked && <button disabled={busy} onClick={() => makeSample()} className="underline cursor-pointer mt-1 block" style={{ background: 'none', border: 'none', padding: 0, color: '#1a8a18', fontWeight: 800 }}>Namluvit ukázku</button>}
            <button disabled={busy} onClick={() => setPick(!pick)} className="underline cursor-pointer mt-1 block" style={{ background: 'none', border: 'none', padding: 0, color: '#1a8a18', fontWeight: 800 }}>{pick ? 'Zavřít výběr hlasu' : 'Vybrat hlas z knihovny (jazyk → muž / žena → hlas)'}</button>
            {pick && <MktVoicePicker current={a.voice_id} busy={busy} onPick={pickVoice} />}
            <button disabled={busy} onClick={findVoice} className="underline cursor-pointer mt-1 block" style={{ background: 'none', border: 'none', padding: 0, color: '#1a8a18', fontWeight: 800 }}>{a.voice_id ? 'Najít jiný hlas' : 'Najít hlas'}</button>
            <button disabled={busy} onClick={audition} className="underline cursor-pointer mt-1 block" style={{ background: 'none', border: 'none', padding: 0, color: '#1a8a18', fontWeight: 800 }}>Nabídnout vysoké hlasy na výběr</button>
            {note && <div style={{ color: '#1d4ed8' }}>{note}</div>}
            {options.length > 0 && (
              <div className="mt-2">
                <div className="font-extrabold" style={{ color: '#1a2e22' }}>Hlasy na výběr (od nejvyššího) — poslechněte si a zvolte:</div>
                {options.map(o => (
                  <div key={o.voice_id} className="mt-2">
                    <div style={{ color: '#0f1a14' }}>{o.name}{o.hz > 0 && ` · ${o.hz} Hz`}{o.note && <span style={{ color: '#6b7280' }}> · {o.note}</span>}{o.voice_id === a.voice_id && <span style={{ color: '#15803d', fontWeight: 800 }}> · používá se</span>}</div>
                    <div className="flex items-center gap-2 mt-1">
                      <audio src={fileUrl(o.sample)} controls preload="none" style={{ flex: 1, minWidth: 0, height: 36 }} />
                      {o.voice_id !== a.voice_id && <Button small green disabled={busy} onClick={() => useVoice(o)}>Použít</Button>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}</div>
      )}
    </div>
  )
}
