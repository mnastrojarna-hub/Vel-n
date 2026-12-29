import { useState, useEffect, useRef } from 'react'
import Button from '../../components/ui/Button'
import { enqueue, kickWorker, listJobs, fileUrl } from './mktApi'
import { inputCls, inputStyle, errText } from './mktUi'

// Výběr hlasu z knihovny ElevenLabs: jazyk → muž / žena → hlas. Ukázka u hlasu je hotová nahrávka ElevenLabs
// (nic nestojí). Seznam načítá zpracování na pozadí (úloha „voice“ { catalog: true }) do úložiště voices/katalog-<jazyk>.json.
const LANGS = [['cs', 'Čeština'], ['sk', 'Slovenština'], ['en', 'Angličtina'], ['ur', 'Urdština'], ['hi', 'Hindština']]
const GENDERS = [['male', 'Muž'], ['female', 'Žena']]
const AGE = { young: 'mladý hlas', 'middle aged': 'střední věk', old: 'starší hlas' }
const PAGE = 20
const voices = (n) => (n === 1 ? '1 hlas' : n >= 2 && n <= 4 ? `${n} hlasy` : `${n} hlasů`)
const link = { background: 'none', border: 'none', padding: 0, color: '#1a8a18', fontWeight: 800 }

export default function MktVoicePicker({ current, busy, onPick }) {
  const [lang, setLang] = useState('cs')
  const [gender, setGender] = useState('male')
  const [cat, setCat] = useState({})        // jazyk → seznam, nebo 'missing' (ještě nenačteno z ElevenLabs)
  const [shown, setShown] = useState(PAGE)
  const [wait, setWait] = useState(false)   // běží načítání seznamu na pozadí
  const [err, setErr] = useState(null)
  const timer = useRef(null)

  async function fetchCat(l) {
    let data = null
    try {
      const r = await fetch(`${fileUrl(`voices/katalog-${l}.json`)}?t=${Date.now()}`)
      if (r.ok) data = await r.json()
    } catch { /* soubor zatím není */ }
    setCat(c => ({ ...c, [l]: data && Array.isArray(data.male) && Array.isArray(data.female) ? data : 'missing' }))
  }
  useEffect(() => { if (!cat[lang]) fetchCat(lang) }, [lang])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearInterval(timer.current), [])

  async function refresh() {
    setErr(null)
    const r = await enqueue('voice', { catalog: true })
    if (!r.ok) { setErr(errText(r)); return }
    kickWorker()
    if (r.data?.already) { setErr('Seznam se teď nezačal načítat, protože ještě běží jiná úloha s hlasy. Zkuste to za chvíli znovu.'); return }
    setWait(true)
    const id = r.data?.job_id
    let n = 0
    clearInterval(timer.current)
    timer.current = setInterval(async () => {
      n++
      const j = await listJobs(20)
      const job = j.ok ? (j.data || []).find(x => x.id === id) : null
      const end = (text) => { clearInterval(timer.current); setWait(false); if (text) setErr(text) }
      if (job?.status === 'done') { end(null); setCat({}); fetchCat(lang) }
      else if (job?.status === 'failed') end(job.error || 'Načtení hlasů se nepovedlo.')
      else if (n >= 40) end('Načítání trvá déle než obvykle. Zkuste to za chvíli znovu.')
    }, 15000)
  }

  const c = cat[lang]
  const list = c && c !== 'missing' ? c[gender] : []
  const langName = LANGS.find(l => l[0] === lang)[1].toLowerCase()
  return (
    <div className="mt-2 p-2 rounded-lg" style={{ background: '#f7fbf8', border: '1px solid #e2f5ec' }}>
      <div className="flex flex-wrap items-center gap-2">
        <select className={inputCls} style={{ ...inputStyle, width: 'auto' }} value={lang} aria-label="Jazyk hlasu"
          onChange={e => { setLang(e.target.value); setShown(PAGE) }}>
          {LANGS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
        {GENDERS.map(([k, n]) => <Button key={k} small green={gender === k} onClick={() => { setGender(k); setShown(PAGE) }}>{n}</Button>)}
      </div>
      {err && <div className="mt-2" style={{ color: '#b91c1c' }}>{err}</div>}
      {wait && <div className="mt-2" style={{ color: '#1d4ed8' }}>Seznam hlasů se načítá z ElevenLabs — obvykle to trvá 2 až 4 minuty. Objeví se tu sám.</div>}
      {!c && <div className="mt-2">Načítám seznam…</div>}
      {c === 'missing' && !wait && (
        <div className="mt-2">
          <div>Seznam hlasů z ElevenLabs tu zatím není.</div>
          <Button small green className="mt-1" onClick={refresh}>Načíst hlasy z ElevenLabs</Button>
        </div>
      )}
      {c && c !== 'missing' && (
        <div className="mt-2">
          <div style={{ color: '#1a2e22' }}>
            <span className="font-extrabold">{list.length ? voices(list.length) : 'Žádný hlas'}</span> · {langName}, {gender === 'male' ? 'muž' : 'žena'} · od nejpoužívanějšího
            {!wait && <> · <button onClick={refresh} className="underline cursor-pointer" style={link}>načíst znovu</button></>}
          </div>
          {!list.length && <div className="mt-1">Pro tento jazyk knihovna ElevenLabs teď žádný takový hlas nenabízí.</div>}
          {list.slice(0, shown).map(o => (
            <div key={o.voice_id} className="mt-2">
              <div style={{ color: '#0f1a14' }}><span className="font-extrabold">{o.name}</span>
                <span style={{ color: '#6b7280' }}>{[AGE[o.age] || o.age, o.accent, o.tags].filter(Boolean).map(t => ` · ${t}`).join('')}</span>
                {o.voice_id === current && <span style={{ color: '#15803d', fontWeight: 800 }}> · používá se</span>}</div>
              <div className="flex items-center gap-2 mt-1">
                <audio src={o.preview} controls preload="none" style={{ flex: 1, minWidth: 0, height: 36 }} />
                {o.voice_id !== current && <Button small green disabled={busy} onClick={() => onPick({ ...o, about: [AGE[o.age] || o.age, o.accent].filter(Boolean).join(', ') })}>Použít</Button>}
              </div>
            </div>
          ))}
          {list.length > shown && <button onClick={() => setShown(shown + PAGE)} className="underline cursor-pointer mt-2 block" style={link}>Zobrazit další ({list.length - shown})</button>}
        </div>
      )}
    </div>
  )
}
