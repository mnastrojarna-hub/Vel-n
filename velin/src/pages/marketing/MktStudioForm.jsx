import { useState } from 'react'
import Card from '../../components/ui/Card'
import { saveSetting } from './mktApi'
import { H, L, Muted, Msg, Toggle, inputCls, inputStyle, errText } from './mktUi'
import { SubFold } from './mktFold'
import { useForm, SaveBar, Fields } from './mktForm'

// Výroba videí: rozpočet, délka dílu, kreslení, video, hlas. Klíče, které formulář nezná, se zachovají.
export const MODELS = [['claude-opus-5-6', 'Claude Opus 5.6 (doporučeno)'], ['claude-fable-5-2', 'Claude Fable 5.2 (nejschopnější, dvojnásobná cena)'], ['claude-sonnet-5-6', 'Claude Sonnet 5.6 (levnější)']]
export const ModelSelect = ({ value, onChange, disabled, label }) => (
  <select aria-label={label} className={inputCls} style={inputStyle} value={value} disabled={disabled} onChange={e => onChange(e.target.value)}>
    {!MODELS.some(([id]) => id === value) && <option value={value}>{value}</option>}
    {MODELS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
  </select>
)
// [klíč, název, nejméně, nejvíc, vysvětlení]
const NUMS = {
  monthly_budget_czk: ['Rozpočet na měsíc (Kč)', 0, 1000000, '0 = bez stropu; počítají se i vyhodnocení kampaní'],
  brand_free_episodes: ['Prvních dílů bez zmínky o MotoGo24', 0, 1000],
  target_seconds: ['Délka nového dílu (s)', 15, 90, 'u dílu jde změnit'],
  image_max_attempts: ['Nejvíc pokusů na jeden obrázek', 1, 8, 'kontrola ho vrací, dokud nesedí'],
  image_min_score: ['Nejnižší známka kontroly', 5, 10, '0–10; s horší se obrázek kreslí znovu'],
  image_kling_attempts: ['Kolik prvních pokusů má kreslit Kling', 0, 8, '0 = kreslí rovnou OpenAI, je-li připojené'],
  clip_audio_volume: ['Ruchy z videa v záběrech beze slov', 0, 1, '0 = vypnout, 1 = naplno; pod řečí se nepoužívají'],
}
const DEF = { clip_audio_volume: 0.35, target_seconds: 30, image_max_attempts: 4, image_kling_attempts: 0, image_min_score: 8 }
const SAY = 'MotoGo24 = motogou dvacet čtyři\nMotoGo = motogou'

export default function MktStudioForm({ ctx }) {
  const s = ctx.settings.studio || {}
  const { f, set, dirty, reset, saved } = useForm('studio', () => ({
    ...Object.fromEntries(Object.keys(NUMS).map(k => [k, String(s[k] ?? DEF[k] ?? '')])),
    model_writer: s.model_writer || MODELS[0][0], model_checker: s.model_checker || MODELS[0][0], default_voice_id: s.default_voice_id || '', say_dict: s.say_dict ?? SAY,
    tts_model: s.tts_model || 'eleven_multilingual_v2', resolution: s.resolution || '1080p', video_provider: s.video_provider === 'google' ? 'google' : 'kling', subtitles: s.subtitles !== false, lip_sync: s.lip_sync === true,
  }), [ctx.settings.studio])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  async function save() {
    if (busy) return
    const n = {}
    for (const [k, [l, min, max]] of Object.entries(NUMS)) {
      const v = Number(String(f[k]).replace(',', '.'))
      if (f[k] === '' || !Number.isFinite(v) || v < min || v > max) { setMsg({ bad: true, t: `${l}: zadejte číslo ${min}–${max}.` }); return }
      n[k] = v
    }
    setBusy(true); setMsg(null)
    const r = await saveSetting('studio', { ...s, ...f, ...n, default_voice_id: f.default_voice_id.trim() })
    if (r.ok) { saved(); await ctx.reloadSettings() }
    setBusy(false); setMsg(r.ok ? { t: 'Výroba videí je uložená.' } : { bad: true, t: errText(r) })
  }
  const Num = (k) => <div key={k}><L hint={NUMS[k][3]}>{NUMS[k][0]}</L><input aria-label={NUMS[k][0]} inputMode="numeric" className={inputCls} style={inputStyle} value={f[k]} onChange={e => set(k, e.target.value)} /></div>
  const Pick = (k, label, hint, opts) => <div><L hint={hint}>{label}</L><select aria-label={label} className={inputCls} style={inputStyle} value={f[k]} onChange={e => set(k, e.target.value)}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>

  return (
    <Card>
      <H>Výroba videí</H>
      <div className="grid grid-cols-1 gap-3">
        <Fields title="Rozpočet a díl">
          {Num('monthly_budget_czk')}{Num('target_seconds')}{Num('brand_free_episodes')}
          <div className="flex items-end pb-2"><Toggle label="Titulky přímo v obraze" checked={f.subtitles} onChange={v => set('subtitles', v)} /></div>
          <div className="sm:col-span-2"><Muted>Když by další díl rozpočet překročil, výroba se zastaví a díl čeká s hlášením. Facebook přijímá videa nejvýš 90 sekund.</Muted></div>
        </Fields>
        <SubFold id="set.studio.more" title="Podrobné nastavení výroby" count="obrázky, video, hlas, kdo píše">
          <div className="grid grid-cols-1 gap-3">
            <Fields title="Obrázky scén">{Num('image_max_attempts')}{Num('image_min_score')}{Num('image_kling_attempts')}</Fields>
            <Fields title="Video">
              {Pick('video_provider', 'Video vyrábí', 'platí pro záběry, které se teprve budou vyrábět', [['kling', 'Kling'], ['google', 'Google']])}
              {Pick('resolution', 'Rozlišení videa', null, [['1080p', '1080p'], ['720p', '720p (levnější)']])}
              <div className="flex items-end pb-2"><Toggle label="Pohyb rtů podle řeči (dražší, zkušební)" checked={f.lip_sync} onChange={v => set('lip_sync', v)} /></div>
            </Fields>
            <Fields title="Hlas a zvuk">
              <div><L hint="kód hlasu z ElevenLabs, pro postavy bez vlastního hlasu">Výchozí hlas</L><input aria-label="Výchozí hlas" className={inputCls} style={inputStyle} value={f.default_voice_id} onChange={e => set('default_voice_id', e.target.value)} /></div>
              {Pick('tts_model', 'Jak hlas čte', null, [['eleven_multilingual_v2', 'Stálý hlas (Multilingual v2)'], ['eleven_v4', 'Výraznější herectví (Eleven v4)']])}
              {Num('clip_audio_volume')}
              <div className="sm:col-span-2"><L hint="řádek = slovo a jak ho má hlas přečíst; v titulku zůstane původní slovo">Výslovnost</L><textarea aria-label="Výslovnost" className={inputCls} style={inputStyle} rows={3} value={f.say_dict} onChange={e => set('say_dict', e.target.value)} placeholder={SAY} /></div>
            </Fields>
            <Fields title="Kdo píše a kontroluje">
              <div><L>Scenárista</L><ModelSelect label="Scenárista" value={f.model_writer} onChange={v => set('model_writer', v)} /></div>
              <div><L>Kontrola návaznosti</L><ModelSelect label="Kontrola návaznosti" value={f.model_checker} onChange={v => set('model_checker', v)} /></div>
            </Fields>
          </div>
        </SubFold>
      </div>
      {msg && <div className="mt-3"><Msg m={msg} /></div>}
      <SaveBar dirty={dirty} busy={busy} onSave={save} onReset={reset} label="Uložit výrobu videí" />
    </Card>
  )
}
