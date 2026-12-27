import { useState } from 'react'
import Button from '../../components/ui/Button'
import { saveSetting } from './mktApi'
import { Notice, L, Muted, Toggle, inputCls, inputStyle, errText, czk } from './mktUi'
import { Fold } from './mktFold'

// Výroba videí a měření: rozpočet, délka dílu, modely, hlas, počasí. Klíče, které formulář nezná, se zachovají.
export const MODELS = [['claude-opus-5-6', 'Claude Opus 5.6 (doporučeno)'], ['claude-fable-5-2', 'Claude Fable 5.2 (nejschopnější, dvojnásobná cena)'], ['claude-sonnet-5-6', 'Claude Sonnet 5.6 (levnější)']]
export const ModelSelect = ({ value, onChange, disabled }) => (
  <select className={inputCls} style={inputStyle} value={value} disabled={disabled} onChange={e => onChange(e.target.value)}>
    {!MODELS.some(([id]) => id === value) && <option value={value}>{value}</option>}
    {MODELS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
  </select>
)
const NUMS = [
  ['monthly_budget_czk', 'Rozpočet na výrobu videí měsíčně (Kč)', 0, 1000000], ['brand_free_episodes', 'Prvních dílů bez zmínky o MotoGo24', 0, 1000],
  ['target_seconds', 'Délka nového dílu (s) — u dílu jde změnit', 15, 90],
  ['image_max_attempts', 'Nejvíc pokusů na jeden obrázek (kontrola ho vrací, dokud nesedí)', 1, 8],
  ['image_min_score', 'Nejnižší známka kontroly (0–10), se kterou obrázek projde', 5, 10],
  ['image_kling_attempts', 'Obrázky kreslí GPT (je-li uložen klíč OpenAI). Kolik prvních pokusů má místo něj zkusit Kling (0 = žádný)', 0, 8],
  ['clip_audio_volume', 'Ruchy z videa v záběrech beze slov (0 = vypnout, 1 = naplno) — pod řečí se nepoužívají', 0, 1],
]
const DEF = { clip_audio_volume: 0.35, target_seconds: 30, image_max_attempts: 4, image_kling_attempts: 0, image_min_score: 8 }
const SAY = 'MotoGo24 = motogou dvacet čtyři\nMotoGo = motogou'

export default function MktStudioForm({ ctx }) {
  const s = ctx.settings.studio || {}, w = ctx.settings.measure?.weather || {}
  const [f, setF] = useState(() => ({
    ...Object.fromEntries(NUMS.map(([k]) => [k, String(s[k] ?? DEF[k] ?? '')])),
    model_writer: s.model_writer || MODELS[0][0], model_checker: s.model_checker || MODELS[0][0], default_voice_id: s.default_voice_id || '', say_dict: s.say_dict ?? SAY,
    tts_model: s.tts_model || 'eleven_multilingual_v2', resolution: s.resolution || '1080p', video_provider: s.video_provider === 'google' ? 'google' : 'kling', subtitles: s.subtitles !== false, lip_sync: s.lip_sync === true,
    w_name: w.name || '', w_lat: String(w.lat ?? ''), w_lon: String(w.lon ?? ''),
  }))
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))

  async function save() {
    if (busy) return
    const n = {}
    for (const [k, l, min, max] of NUMS) {
      const v = Number(String(f[k]).replace(',', '.'))
      if (f[k] === '' || !Number.isFinite(v) || v < min || v > max) { setMsg({ bad: true, t: `${l}: zadejte číslo ${min}–${max}.` }); return }
      n[k] = v
    }
    const lat = Number(f.w_lat.replace(',', '.')), lon = Number(f.w_lon.replace(',', '.'))
    if (!f.w_lat || !f.w_lon || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) { setMsg({ bad: true, t: 'Počasí: neplatné souřadnice.' }); return }
    setBusy(true); setMsg(null)
    const { w_name, w_lat, w_lon, ...rest } = f
    void w_lat; void w_lon
    let r = await saveSetting('studio', { ...s, ...rest, ...n, default_voice_id: f.default_voice_id.trim() })
    if (r.ok) r = await saveSetting('measure', { ...ctx.settings.measure, weather: { ...w, name: w_name.trim(), lat, lon } })
    setBusy(false)
    if (!r.ok) { setMsg({ bad: true, t: errText(r) }); return }
    setMsg({ t: 'Uloženo.' }); ctx.reloadSettings()
  }
  const input = (k, extra = {}) => <input className={inputCls} style={inputStyle} value={f[k]} onChange={e => set(k, e.target.value)} {...extra} />

  return (
    <Fold id="set.studio" title="Výroba videí"
      summary={[`díl ${s.target_seconds ?? DEF.target_seconds} s`, `video vyrábí ${s.video_provider === 'google' ? 'Google' : 'Kling'}`, Number(s.monthly_budget_czk) > 0 && `rozpočet ${czk(s.monthly_budget_czk)} měsíčně`, s.subtitles !== false && 'titulky v obraze'].filter(Boolean).join(' · ')}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {NUMS.map(([k, l]) => <div key={k}><L>{l}</L>{input(k, { inputMode: 'numeric' })}</div>)}
        <div><L>Scenárista</L><ModelSelect value={f.model_writer} onChange={v => set('model_writer', v)} /></div>
        <div><L>Kontrola návaznosti</L><ModelSelect value={f.model_checker} onChange={v => set('model_checker', v)} /></div>
        <div><L hint="Voice ID z ElevenLabs, pro postavy bez vlastního hlasu">Výchozí hlas</L>{input('default_voice_id')}</div>
        <div><L>Model hlasu</L><select className={inputCls} style={inputStyle} value={f.tts_model} onChange={e => set('tts_model', e.target.value)}><option value="eleven_multilingual_v2">Multilingual v2 (stálý hlas)</option><option value="eleven_v4">Eleven v4 (výraznější herectví)</option></select></div>
        <div><L hint="změna platí pro záběry, které se teprve budou vyrábět; Google potřebuje klíč GEMINI_API_KEY">Video vyrábí</L><select className={inputCls} style={inputStyle} value={f.video_provider} onChange={e => set('video_provider', e.target.value)}><option value="kling">Kling</option><option value="google">Google (Gemini Omni)</option></select></div>
        <div><L>Rozlišení videa</L><select className={inputCls} style={inputStyle} value={f.resolution} onChange={e => set('resolution', e.target.value)}><option value="1080p">1080p</option><option value="720p">720p (levnější)</option></select></div>
        <div className="flex flex-col gap-2 pt-5"><Toggle label="Titulky přímo v obraze" checked={f.subtitles} onChange={v => set('subtitles', v)} /><Toggle label="Synchronizace rtů (dražší, zkušební)" checked={f.lip_sync} onChange={v => set('lip_sync', v)} /></div>
      </div>
      <div className="mt-3"><L hint="řádek = slovo a jak ho má hlas přečíst; v titulku zůstane původní slovo">Výslovnost</L><textarea className={inputCls} style={inputStyle} rows={3} value={f.say_dict} onChange={e => set('say_dict', e.target.value)} placeholder={SAY} /></div>
      <div className="mt-2"><Muted>Když by další díl rozpočet překročil, výroba se zastaví a díl čeká s hlášením. Facebook přijímá Reels nejvýš 90 sekund.</Muted></div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 mt-4">
        <div><L>Počasí pro měření — místo</L>{input('w_name')}</div><div><L>Zeměpisná šířka</L>{input('w_lat')}</div><div><L>Zeměpisná délka</L>{input('w_lon')}</div>
      </div>
      {msg && <div className="mt-3"><Notice tone={msg.bad ? 'bad' : undefined}>{msg.t}</Notice></div>}
      <div className="mt-4"><Button green onClick={save} disabled={busy}>Uložit</Button></div>
    </Fold>
  )
}
