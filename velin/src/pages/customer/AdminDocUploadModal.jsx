import { useState, useRef, useEffect } from 'react'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { supabase } from '../../lib/supabase'
import { staffErr } from '../../lib/staffError'
import { photoMatchesVideo, mapVideoRectToPhoto } from './docPhotoQuality'
import { openDocCamera, takeStill, decodeImage, renderCrop, prepareUploadFile, stripB64 } from './docPhotoCapture'

// Admin dodatečné nahrání fotek dokladů za zákazníka.
// REUSE existující infrastruktury: edge fn `scan-document` (Mindee OCR) +
// `save-verification-document` (uložení fotky + řádek v documents → trigger
// release_withheld_door_codes uvolní zadržené kódy, ale JEN když je brána dokladů
// kompletní — OP líc + rub nebo pas, ŘP líc + rub, 18+, platný ŘP, skupina; jedna
// strana nestačí). Nové je jen UX/UI ve Velíně.
//
// Focení má 100% stejný flow jako appka / web rezervace (pages-rezervace-camera.js):
//   1) z jednoho stisku se pořídí BURST více snímků (BURST_FRAMES),
//   2) u každého se spočte ostrost (Laplacian variance) ve vodícím rámečku,
//   3) snímky se seřadí od nejostřejšího — nejostřejší je náhled k uložení,
//   4) OCR (Mindee) jede přes snímky od nejostřejšího, dokud nějaký nevrátí pole
//      (burst OCR). Pokud Mindee NEODPOVÍ / nevrátí pole, fotka se i tak uloží
//      (mindee_status='failed') → výsledek je VŽDY success.
// Kvalita fotky (docPhotoCapture.js / docPhotoQuality.js): kamera se žádá ve vysokém
// rozlišení s průběžným ostřením; kde to prohlížeč umí, první kandidát je plná
// fotka z fotoaparátu (takePhoto) oříznutá na rámeček, snímky z videa zůstávají
// jako záloha pro OCR. Rozmazaná fotka se v náhledu jen OZNÁMÍ — nic neblokuje.
// Ručně vyplněná čísla v profilu mají přednost před OCR — applyOcrToProfile
// proto nikdy nepřepíše už vyplněné id_number / license_number / license_expiry,
// jen doplní prázdná pole a nastaví verified_at (reálný sken proběhl).

// Počet snímků v burstu (web/app dělá 5; minimum pro výběr nejostřejšího jsou 3).
const BURST_FRAMES = 5
const BURST_INTERVAL_MS = 300

function sleep(ms) { return new Promise(r => setTimeout(r, ms)) }

// Má OCR výsledek alespoň jedno použitelné pole pro daný typ dokladu?
// (Stejná logika jako _rezOcrBurst na webu.) Klíče = výstup scan-document
// (mindee-parser.ts): datum narození `dob`, platnost dokladu `expiryDate`.
function hasUsefulFields(scan, d) {
  if (!d || typeof d !== 'object') return false
  if (scan === 'dl') return !!(d.licenseNumber || d.licenseCategory || d.licenseExpiry || d.expiryDate || d.idNumber)
  return !!(d.idNumber || d.firstName || d.lastName || d.dob)
}

// scan-document vrací platnost jako `expiryDate`; profil i save-verification-document čtou
// `licenseExpiry` → u ŘP namapovat (jinak se platnost z OCR nikdy neuložila).
function normalizeOcrFields(scan, d) {
  if (!d || typeof d !== 'object') return d
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(String(d.expiryDate || ''))
  return scan === 'dl' && !d.licenseExpiry && iso ? { ...d, licenseExpiry: d.expiryDate } : d
}

// Doklady jsou organizované do "flow" — uživatel vybere doklad a pak KONKRÉTNÍ
// stranu (líc / rub). Každá strana se nahrává a ukládá SAMOSTATNĚ: vyfotit nebo
// vybrat soubor → Uložit → další strana. Pas má jen jednu (datovou) stranu.
// aspect = poměr stran vodícího rámečku (š/v): občanka i řidičák jsou ISO ID-1
// (85,6 × 54 mm → ~1.585), pas se fotí datová strana na šířku (~1.42).
const FLOWS = [
  { key: 'op', scan: 'id', label: 'Občanský průkaz', steps: [
    { side: 'front', label: 'líc', aspect: 1.585 },
    { side: 'back', label: 'rub', aspect: 1.585 },
  ] },
  { key: 'passport', scan: 'passport', label: 'Cestovní pas', steps: [
    { side: null, label: 'datová strana', aspect: 1.42 },
  ] },
  { key: 'dl', scan: 'dl', label: 'Řidičský průkaz', steps: [
    { side: 'front', label: 'líc', aspect: 1.585 },
    { side: 'back', label: 'rub', aspect: 1.585 },
  ] },
]

function stepLabel(flow, step) {
  return flow.steps.length > 1 ? `${flow.label} — ${step.label}` : flow.label
}

// Ořez pořízeného snímku na vodící rámeček, aby se uložil jen samotný doklad bez
// okolního pozadí. Geometrii zrcadlíme 1:1 s overlay rámečkem v renderu (šířka
// 88 %, výška dopočítaná z poměru stran a omezená na 84 % výšky), takže výřez
// přesně odpovídá zelenému rámečku, do kterého uživatel doklad zarovnal.
// <video> má jen max-width/max-height (žádnou pevnou velikost), takže zobrazená
// plocha má stejný poměr stran jako nativní snímek a normalizované souřadnice
// rámečku sedí přímo na zdrojové rozlišení.
function cropRectForGuide(vw, vh, aspect) {
  let fw = 0.88 * vw
  let fh = fw / aspect
  const maxH = 0.84 * vh
  if (fh > maxH) fh = maxH
  return { sx: (vw - fw) / 2, sy: (vh - fh) / 2, sw: fw, sh: fh }
}

export default function AdminDocUploadModal({ userId, bookingId, onClose, onUploaded }) {
  const [flowKey, setFlowKey] = useState('op')
  const [stepIdx, setStepIdx] = useState(0)
  const [camState, setCamState] = useState('idle') // idle | starting | on | denied | unavailable
  const [imageData, setImageData] = useState(null) // data URL náhledu (nejostřejší snímek)
  const [burstFrames, setBurstFrames] = useState([]) // [b64,…] plná fotka (je-li) + snímky od nejostřejšího (jen z kamery)
  const noStillRef = useRef(false)
  const lastStillRef = useRef(false)
  const [blurry, setBlurry] = useState(false) // náhled vypadá rozmazaně → jen upozornění
  const [imageMime, setImageMime] = useState(null) // typ souboru z úložiště (kamera = JPEG)
  const [capturing, setCapturing] = useState(false) // probíhá burst snímání
  const [burstProgress, setBurstProgress] = useState(0) // n pořízených snímků
  const [saved, setSaved] = useState({}) // { 'op:front': true, … } — strany uložené v této session
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null) // { ocr: 'ok'|'failed', fields, label, nextLabel, mode }
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const fileRef = useRef(null)

  const flow = FLOWS.find(f => f.key === flowKey) || FLOWS[0]
  const step = flow.steps[stepIdx] || flow.steps[0]
  const docType = { scan: flow.scan, side: step.side, aspect: step.aspect, label: stepLabel(flow, step) }
  const sideKey = (f, s) => `${f.key}:${s.side || 'single'}`
  // Další NEuložená strana aktuálního dokladu (po uložení na ni přepneme).
  const nextUnsavedIdx = flow.steps.findIndex((s, i) => i !== stepIdx && !saved[sideKey(flow, s)])
  const nextStep = nextUnsavedIdx >= 0 ? flow.steps[nextUnsavedIdx] : null

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop())
      streamRef.current = null
    }
  }

  useEffect(() => () => stopCamera(), [])

  // <video> se do DOM vykreslí až když camState === 'on' a není zobrazen
  // náhled (imageData). Stream proto připojíme až po vykreslení elementu –
  // jinak je videoRef.current null a obraz zůstane černý (typicky iOS Safari).
  // Závislost na imageData zajistí znovupřipojení streamu při návratu z náhledu
  // na živou kameru (např. plynulé focení rubu po líci).
  useEffect(() => {
    if (camState !== 'on' || imageData) return
    const v = videoRef.current
    if (!v || !streamRef.current) return
    v.srcObject = streamRef.current
    const p = v.play()
    if (p && typeof p.catch === 'function') p.catch(() => {})
  }, [camState, imageData])

  async function startCamera() {
    setError(null)
    setImageData(null)
    setBurstFrames([])
    setBlurry(false); setImageMime(null)
    setResult(null)
    setCamState('starting')
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamState('unavailable')
      return
    }
    try {
      // Vysoké rozlišení + průběžné ostření; když to zařízení odmítne, jede po staru.
      streamRef.current = await openDocCamera()
      // Nejdřív vykreslíme <video> (camState='on'); připojení streamu
      // řeší useEffect výše, až element existuje v DOM.
      setCamState('on')
    } catch (e) {
      setCamState(e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'denied' : 'unavailable')
    }
  }

  // Jeden snímek videa ořízlý na vodící rámeček → { dataUrl, b64, sharp, blurry }.
  function grabFrame(v, aspect) {
    return renderCrop(v, cropRectForGuide(v.videoWidth, v.videoHeight, aspect))
  }

  // Plná fotka z fotoaparátu oříznutá na vodící rámeček (o 4 % volněji — náhled
  // videa a fotka se nemusí krýt na pixel). Vrací null, když fotku pořídit nejde,
  // má jinou orientaci nebo je menší než snímek videa → použije se jen burst.
  async function grabStill(v, aspect) {
    let dec = null
    try {
      const track = streamRef.current?.getVideoTracks?.()[0]
      const blob = await takeStill(track)
      if (!blob) return null
      dec = await decodeImage(blob)
      const vw = v.videoWidth, vh = v.videoHeight
      if (!dec || !photoMatchesVideo(dec.width, dec.height, vw, vh)) return null
      const rect = mapVideoRectToPhoto(cropRectForGuide(vw, vh, aspect), vw, vh, dec.width, dec.height)
      if (rect.sw < 16 || rect.sh < 16) return null
      return renderCrop(dec.source, rect)
    } catch { return null } finally { if (dec) dec.close() }
  }

  // Burst snímání jako v appce/webu: pořídí BURST_FRAMES snímků, seřadí podle
  // ostrosti a nejostřejší nabídne jako náhled. Všechny snímky (od nejostřejšího)
  // si ponecháme pro burst OCR. Kde to jde, pořídí se nejdřív plná fotka — ta je
  // pak náhledem a prvním kandidátem, snímky z videa zůstávají za ní. Kameru
  // ZÁMĚRNĚ nezastavujeme – po uložení jde plynule pokračovat na rub bez nového
  // getUserMedia (iOS vyžaduje gesto).
  async function captureBurst() {
    const v = videoRef.current
    if (!v || !v.videoWidth || capturing || busy) return
    setError(null); setResult(null)
    setCapturing(true); setBurstProgress(0)
    const aspect = docType.aspect
    let still = null
    const frames = []
    try {
      // Po „Znovu“ u plné fotky už jen snímky z videa (kdyby výřez fotky neseděl).
      if (!noStillRef.current) still = await grabStill(v, aspect)
      lastStillRef.current = !!still
      for (let i = 0; i < BURST_FRAMES; i++) {
        if (!videoRef.current || !videoRef.current.videoWidth) break
        try { frames.push(grabFrame(videoRef.current, aspect)) } catch { /* jeden snímek nevyšel */ }
        setBurstProgress(i + 1)
        if (i < BURST_FRAMES - 1) await sleep(BURST_INTERVAL_MS)
      }
    } catch { /* použijeme, co se stihlo pořídit */ }
    frames.sort((a, b) => b.sharp - a.sharp)
    // Fotka první; je-li rozmazaná a snímek z videa ne, jde první ostrý snímek.
    const all = !still ? frames
      : (still.blurry && frames[0] && !frames[0].blurry) ? [frames[0], still, ...frames.slice(1)] : [still, ...frames]
    setBurstFrames(all.map(f => f.b64))
    setImageData(all.length ? all[0].dataUrl : null)
    setBlurry(all.length ? !!all[0].blurry : false)
    setImageMime(null)
    setCapturing(false)
    setBurstProgress(0)
  }

  async function onFilePick(e) {
    const file = (e.target.files || [])[0]
    e.target.value = ''
    if (!file) return
    setError(null); setResult(null); setBurstFrames([]); setBlurry(false); setImageMime(null)
    try {
      // Jeden soubor = právě zvolená strana dokladu. Každá strana se nahrává
      // a ukládá samostatně (žádná fronta líc+rub najednou).
      // Příliš velká fotka nebo neobvyklý formát se překóduje do JPEG, jinak jdou
      // původní bajty se správným typem souboru (prepareUploadFile).
      const f = await prepareUploadFile(file)
      setImageMime(f.mime)
      setBlurry(!!f.blurry)
      setImageData(f.dataUrl)
    } catch {
      setError('Nepodařilo se načíst soubor.')
    }
  }

  function retake() {
    if (lastStillRef.current) noStillRef.current = true
    setImageData(null)
    setBurstFrames([])
    setBlurry(false); setImageMime(null)
    setResult(null)
    setError(null)
  }

  function selectFlow(key) {
    if (busy || capturing) return
    const f = FLOWS.find(x => x.key === key) || FLOWS[0]
    // Předvybereme první ještě neuloženou stranu nového dokladu.
    const idx = f.steps.findIndex(s => !saved[sideKey(f, s)])
    setFlowKey(key)
    setStepIdx(idx >= 0 ? idx : 0)
    retake()
  }

  // Explicitní volba strany (líc / rub) — uživatel si vybírá, kterou stranu
  // právě nahrává; každá se ukládá zvlášť.
  function selectStep(idx) {
    if (busy || capturing || idx === stepIdx) return
    setStepIdx(idx)
    retake()
  }

  // Zapíše OCR do profilu, ale RUČNĚ vyplněné údaje mají přednost před Mindee:
  // už vyplněné id_number / license_number / license_expiry se NIKDY nepřepíšou,
  // doplní se jen prázdná pole. verified_at se nastaví vždy (reálný sken proběhl),
  // takže doklad je ověřený i když si necháme ručně zadané číslo. Platnost OP / pasu
  // (id_verified_until / passport_verified_until, jen záznam do smlouvy) se doplní do
  // prázdné nebo posune na pozdější (nový doklad platí déle) — nikdy nezkrátí.
  async function applyOcrToProfile(scanType, fields) {
    if (!fields) return
    const empty = (v) => !(v != null && String(v).trim() !== '')
    const exp = /^\d{4}-\d{2}-\d{2}$/.test(String(fields.expiryDate || '')) ? fields.expiryDate : null
    const later = (v) => !!exp && (empty(v) || exp > String(v).slice(0, 10))
    let cur
    try {
      const { data } = await supabase.from('profiles')
        .select('id_number, license_number, license_expiry, id_verified_until, passport_verified_until').eq('id', userId).single()
      cur = data
    } catch { cur = null }
    // když se profil nenačte, raději nic nepřepisujeme
    if (!cur) cur = { id_number: 'x', license_number: 'x', license_expiry: 'x', id_verified_until: '9999-12-31', passport_verified_until: '9999-12-31' }
    const upd = {}
    const now = new Date().toISOString()
    if (scanType === 'id') {
      if (fields.idNumber && empty(cur.id_number)) upd.id_number = fields.idNumber
      if (later(cur.id_verified_until)) upd.id_verified_until = exp
      upd.id_verified_at = now
    }
    if (scanType === 'passport') {
      if (fields.idNumber && empty(cur.id_number)) upd.id_number = fields.idNumber
      if (later(cur.passport_verified_until)) upd.passport_verified_until = exp
      upd.passport_verified_at = now
    }
    if (scanType === 'dl') {
      if (fields.licenseNumber && empty(cur.license_number)) upd.license_number = fields.licenseNumber
      if (fields.licenseExpiry && empty(cur.license_expiry)) { upd.license_expiry = fields.licenseExpiry; upd.license_verified_until = fields.licenseExpiry }
      upd.license_verified_at = now
    }
    if (Object.keys(upd).length > 0) {
      try { await supabase.from('profiles').update(upd).eq('id', userId) } catch { /* fotka stejně dorazí */ }
    }
  }

  async function uploadCurrent() {
    if (!imageData || busy || capturing) return
    setBusy(true); setError(null)
    try {
      // Snímky pro OCR: z kamery máme burst (od nejostřejšího), z úložiště 1 soubor.
      const frames = burstFrames.length ? burstFrames : [stripB64(imageData)]

      // 1) Burst OCR přes scan-document (Mindee) — zkoušíme od nejostřejšího,
      //    dokud nějaký snímek nevrátí použitelná pole. Pokud Mindee NEODPOVÍ
      //    nebo nevrátí pole, pokračujeme s mindee_status='failed' (fotka se
      //    stejně uloží → výsledek je vždy success).
      let ocrStatus = 'failed'
      let fields = null
      let bestB64 = frames[0]
      for (const b64 of frames) {
        try {
          const { data: ocr, error: ocrErr } = await supabase.functions.invoke('scan-document', {
            body: { image_base64: b64, document_type: docType.scan, user_id: userId },
          })
          // Líc/pas: vyžadujeme čitelné identifikační pole (číslo/jméno). Rub nenese
          // čísla → stačí, že Mindee vrátil jakákoli data (typicky adresa/skupiny).
          const ok = !ocrErr && ocr?.success && ocr?.data && (
            docType.side === 'back'
              ? Object.keys(ocr.data).length > 0
              : hasUsefulFields(docType.scan, ocr.data)
          )
          if (ok) {
            ocrStatus = 'ok'
            fields = normalizeOcrFields(docType.scan, ocr.data)
            bestB64 = b64 // ulož ten snímek, který se reálně přečetl
            break
          }
        } catch { /* OCR výpadek nesmí zablokovat uložení fotky */ }
      }
      // Profil aktualizujeme jen z líce / pasu (rub nenese čísla); ruční zápis vyhrává.
      if (ocrStatus === 'ok' && docType.side !== 'back') await applyOcrToProfile(docType.scan, fields)

      // 2) Uložení fotky přes existující edge fn save-verification-document
      //    (vloží řádek do documents → trigger release_withheld_door_codes uvolní kódy)
      const { data: saveRes, error: saveErr } = await supabase.functions.invoke('save-verification-document', {
        body: {
          user_id: userId,
          booking_id: bookingId || null,
          doc_type: docType.scan,
          image_base64: bestB64,
          mindee_status: ocrStatus,
          ocr_fields: ocrStatus === 'ok' ? fields : null,
          doc_side: docType.side,
          // Soubor z úložiště: skutečný typ (PNG / WebP se dřív uložil jako .jpg).
          ...(imageMime ? { mime: imageMime } : {}),
        },
      })
      if (saveErr) throw saveErr
      if (saveRes && saveRes.success === false) throw new Error(staffErr(saveRes, 'Uložení selhalo'))

      setSaved(s => ({ ...s, [sideKey(flow, step)]: true }))
      setResult({
        ocr: ocrStatus, fields, label: docType.label,
        nextLabel: nextStep ? stepLabel(flow, nextStep) : null,
        mode: camState === 'on' ? 'camera' : 'idle',
      })
      setBurstFrames([])
      setImageData(null)
      setBlurry(false); setImageMime(null)
      if (nextStep) {
        // Strana uložena → předvybereme zbývající stranu dokladu. Kamera (pokud
        // běží) zůstává zapnutá, ale uložení další strany je opět samostatný krok.
        setStepIdx(nextUnsavedIdx)
      } else {
        // Doklad je kompletní – kameru vypneme (uživatel může vybrat další
        // doklad, např. ŘP po OP).
        stopCamera()
        setCamState('idle')
      }
      if (onUploaded) await onUploaded()
    } catch (e) {
      setError('Nahrání selhalo: ' + (e?.message || String(e)))
    }
    setBusy(false)
  }

  function handleClose() {
    stopCamera()
    onClose && onClose()
  }

  return (
    <Modal open title="Nahrát doklady za zákazníka" onClose={handleClose} wide>
      {error && <div className="p-2 mb-3 rounded-lg" style={{ background: '#fee2e2', color: '#dc2626', fontSize: 13 }}>{error}</div>}

      {result && (
        <div className="p-2 mb-3 rounded-lg" style={{ background: '#dcfce7', border: '1px solid #86efac', color: '#1a8a18', fontSize: 13 }}>
          ✅ {result.label} uložen{result.ocr === 'ok' ? ' — údaje se přečetly a doplnily do profilu (ručně zadané se zachovávají).' : ' (údaje se nepodařilo přečíst — fotka je uložená, ověří se na pobočce).'}
          {result.nextLabel
            ? (result.mode === 'camera'
                ? <>{' '}Pokračujte: vyfoťte <strong>{result.nextLabel}</strong> — kamera je připravená.</>
                : <>{' '}Pokračujte: vyfoťte nebo nahrajte <strong>{result.nextLabel}</strong>.</>)
            : <>{' '}Kódy ke kóji se uvolní samy, až bude vše kompletní: OP líc + rub (nebo pas), ŘP líc + rub, datum narození (18+), platnost ŘP do konce pronájmu a skupina ŘP pro motorku.</>}
        </div>
      )}

      <div className="mb-3">
        <div className="text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#5a6b63' }}>Doklad</div>
        <div className="flex flex-wrap gap-2">
          {FLOWS.map(f => (
            <button key={f.key} onClick={() => selectFlow(f.key)} disabled={busy || capturing}
              className="rounded-btn text-sm font-bold cursor-pointer max-lg:min-h-[40px]"
              style={{
                padding: '6px 12px', border: 'none',
                background: flowKey === f.key ? '#74FB71' : '#f1faf7',
                color: '#1a2e22',
                boxShadow: flowKey === f.key ? '0 4px 16px rgba(116,251,113,.35)' : 'none',
                opacity: (busy || capturing) ? .6 : 1,
              }}>
              {f.label}
            </button>
          ))}
        </div>
        {flow.steps.length > 1 && (
          <div className="mt-2">
            <div className="text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#5a6b63' }}>Strana</div>
            <div className="flex flex-wrap gap-2">
              {flow.steps.map((s, i) => {
                const done = !!saved[sideKey(flow, s)]
                return (
                  <button key={s.side || i} onClick={() => selectStep(i)} disabled={busy || capturing}
                    className="rounded-btn text-sm font-bold cursor-pointer max-lg:min-h-[40px]"
                    style={{
                      padding: '6px 12px', border: 'none',
                      background: stepIdx === i ? '#74FB71' : '#f1faf7',
                      color: '#1a2e22',
                      boxShadow: stepIdx === i ? '0 4px 16px rgba(116,251,113,.35)' : 'none',
                      opacity: (busy || capturing) ? .6 : 1,
                    }}>
                    {done ? '✓ ' : ''}{s.label}
                  </button>
                )
              })}
            </div>
            <div className="text-xs mt-2" style={{ color: '#5a6b63' }}>
              Každá strana se nahrává a ukládá samostatně: vyfoťte / nahrajte <strong>{step.label}</strong> a uložte, pak stejně druhou stranu.
            </div>
          </div>
        )}
      </div>

      {/* Náhled pořízené fotky */}
      {imageData ? (
        <div className="mb-3">
          <div className="flex justify-center" style={{ background: '#0f1a14', padding: 12, borderRadius: 8 }}>
            {/* < 1024 px: výška dle displeje — na telefonu na šířku zůstane Uložit / Vyfotit na obrazovce */}
            <img src={imageData} alt="náhled dokladu" className="max-h-[360px] max-lg:max-h-[min(360px,50dvh)]" style={{ maxWidth: '100%', borderRadius: 4 }} />
          </div>
          {blurry && (
            <div className="p-2 mt-2 rounded-lg" style={{ background: '#fef3c7', border: '1px solid #fcd34d', color: '#92400e', fontSize: 13 }}>
              Fotka vypadá rozmazaně. Zkuste to znovu — držte telefon v klidu a počkejte na zaostření.
            </div>
          )}
          <div className="flex justify-between gap-3 mt-3 max-sm:flex-wrap">
            <Button onClick={retake} disabled={busy}>Znovu</Button>
            <Button green onClick={uploadCurrent} disabled={busy}>
              {busy ? 'Ukládám…' : `Uložit: ${docType.label}`}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mb-3">
          {/* Živá kamera */}
          {camState === 'on' ? (
            <div>
              <div className="flex justify-center" style={{ background: '#0f1a14', padding: 12, borderRadius: 8 }}>
                <div style={{ position: 'relative', maxWidth: '100%', lineHeight: 0 }}>
                  <video ref={videoRef} playsInline muted autoPlay className="max-h-[360px] max-lg:max-h-[min(360px,50dvh)]"
                    style={{ display: 'block', maxWidth: '100%', borderRadius: 4 }} />
                  {/* Vodící rámeček ve tvaru dokladu – pomáhá se zarovnáním a ostřením.
                      Snímek se po vyfocení ořízne přesně na tento rámeček (cropRectForGuide). */}
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                    <div style={{
                      width: '88%',
                      maxHeight: '84%',
                      aspectRatio: String(docType.aspect),
                      border: '2px solid rgba(116,251,113,.95)',
                      borderRadius: 12,
                      boxShadow: '0 0 0 9999px rgba(0,0,0,.30)',
                    }} />
                  </div>
                  <div style={{ position: 'absolute', left: 0, right: 0, bottom: 8, textAlign: 'center', pointerEvents: 'none' }}>
                    <span style={{ fontSize: 12, color: '#fff', background: 'rgba(0,0,0,.5)', padding: '3px 10px', borderRadius: 999 }}>
                      {capturing
                        ? `Snímám… ${burstProgress}/${BURST_FRAMES} — držte doklad v rámečku`
                        : `Zarovnejte do rámečku: ${docType.label}`}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex flex-col items-center mt-3">
                <Button green onClick={captureBurst} disabled={capturing || busy}>
                  {capturing ? `📸 Snímám… ${burstProgress}/${BURST_FRAMES}` : '📸 Vyfotit'}
                </Button>
                <div className="text-xs mt-2" style={{ color: '#5a6b63' }}>
                  Pořídí se {BURST_FRAMES} snímků a vybere se nejostřejší (stejně jako v aplikaci).
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-lg text-center" style={{ background: '#f1faf7', border: '1px dashed #b6dccb' }}>
              <div className="text-sm mb-3" style={{ color: '#1a2e22' }}>
                Vyfoťte <strong>{docType.label}</strong> fotoaparátem zařízení, nebo nahrajte fotku z úložiště (galerie).
              </div>
              {camState === 'denied' && (
                <div className="text-xs mb-3" style={{ color: '#b45309' }}>
                  ⚠️ Přístup k fotoaparátu byl odmítnut. Povolte kameru v nastavení prohlížeče, nebo použijte nahrání z úložiště.
                </div>
              )}
              {camState === 'unavailable' && (
                <div className="text-xs mb-3" style={{ color: '#b45309' }}>
                  ⚠️ Fotoaparát není dostupný (potřeba HTTPS / podporovaný prohlížeč). Použijte nahrání z úložiště.
                </div>
              )}
              <div className="flex justify-center gap-3 flex-wrap">
                <Button green onClick={startCamera} disabled={camState === 'starting'}>
                  {camState === 'starting' ? 'Spouštím kameru…' : '📷 Zapnout fotoaparát'}
                </Button>
                <Button onClick={() => fileRef.current?.click()}>📁 Nahrát z úložiště</Button>
              </div>
              {/* Bez atributu `capture` → na mobilu se otevře výběr z galerie/souborů,
                  ne přímo kamera (focení řeší samostatné tlačítko „Zapnout fotoaparát").
                  Jeden soubor = právě zvolená strana — každá strana se ukládá zvlášť. */}
              <input ref={fileRef} type="file" accept="image/*"
                onChange={onFilePick} style={{ display: 'none' }} />
            </div>
          )}
        </div>
      )}

      <div className="flex justify-end mt-2">
        <Button onClick={handleClose} disabled={busy || capturing}>Zavřít</Button>
      </div>
    </Modal>
  )
}
