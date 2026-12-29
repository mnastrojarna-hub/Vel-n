import { useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { purgeWebCache } from '../lib/webCache'
import Card from '../components/ui/Card'
import { Loading, LoadError, Empty } from '../components/ui/States'
import { tell } from '../lib/ask'
import { czk, dateText, num } from '../lib/format'
import { staffErr } from '../lib/staffError'
import ImageUploader from '../components/ui/ImageUploader'
import VideoUploader from '../components/ui/VideoUploader'

function PhotoGallery({ motoId }) {
  const [images, setImages] = useState([])
  const [imageAlts, setImageAlts] = useState([])
  const [videos, setVideos] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)   // výpadek ≠ prázdná galerie (další nahrání by přepsalo stávající fotky)

  useEffect(() => { load() }, [motoId])

  async function load() {
    setLoading(true)
    const { data, error: e } = await supabase.from('motorcycles').select('images, image_alts, videos').eq('id', motoId).single()
    setError(e || null)
    if (!e) {
      const list = Array.isArray(data?.images) ? data.images.filter(Boolean) : []
      const altsList = Array.isArray(data?.image_alts) ? data.image_alts : []
      const vidList = Array.isArray(data?.videos) ? data.videos.filter(Boolean) : []
      setImages(list)
      setImageAlts(altsList)
      setVideos(vidList)
    }
    setLoading(false)
  }

  // neuložená změna: ohlásit a vrátit na obrazovku skutečný stav
  async function save(values) {
    const { error: e } = await supabase.from('motorcycles').update(values).eq('id', motoId)
    if (e) { await tell(`Galerie se nepodařilo uložit: ${staffErr(e)}`, { danger: true }); await load(); return }
    purgeWebCache()
  }

  async function syncVideos(urls) {
    const cleaned = (urls || []).filter(u => u && typeof u === 'string')
    setVideos(cleaned)
    await save({ videos: cleaned })
  }

  async function syncImages(urls) {
    const cleaned = (urls || []).filter(u => u && typeof u === 'string')
    setImages(cleaned)
    // Re-align imageAlts pole na stejnou délku — ImageUploader dorovná přes onAltsChange,
    // ale pro jistotu uložíme i tady aby DB nikdy nemělo image_alts > images.
    const alignedAlts = cleaned.map(u => {
      const idx = images.indexOf(u)
      return idx >= 0 ? (imageAlts[idx] || '') : ''
    })
    setImageAlts(alignedAlts)
    await save({
      image_url: cleaned[0] || null,
      images: cleaned,
      image_alts: alignedAlts,
    })
  }

  // Debounced save — ukládá `image_alts` 600 ms po posledním psaní v inputech.
  // Bez debouncingu by každé písmeno znamenalo UPDATE na DB.
  const altsSaveTimer = useRef(null)
  async function syncAlts(alts) {
    setImageAlts(alts)
    if (altsSaveTimer.current) clearTimeout(altsSaveTimer.current)
    altsSaveTimer.current = setTimeout(() => save({ image_alts: alts }), 600)
  }

  if (loading) return null
  if (error) return <div className="mt-5"><LoadError error={error} onRetry={load} what="fotky a videa" /></div>

  return (
    <div className="mt-5">
      <div className="text-sm font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>
        Fotogalerie ({images.length})
      </div>
      <ImageUploader
        value={images}
        onChange={syncImages}
        alts={imageAlts}
        onAltsChange={syncAlts}
        altPlaceholder={'Popisek (např. „zepředu")'}
        folder={`motos/${motoId}`}
        helperText={'Přetáhněte fotky z počítače nebo klikněte pro výběr. První fotka je hlavní — zobrazí se v aplikaci, kalendáři i seznamu motorek. Pod každou fotkou vyplňte krátký popisek (např. „zepředu", „detail palubky") — web složí alt jako „{model} {barva} – {popisek}" pro lepší SEO.'}
      />

      <div className="text-sm font-extrabold uppercase tracking-wide mb-2 mt-6" style={{ color: '#1a2e22' }}>
        Videa MP4 ({videos.length})
      </div>
      <VideoUploader
        value={videos}
        onChange={syncVideos}
        folder={`motos/${motoId}/videos`}
        helperText={'Volitelné. Pokud video přidáte, web ho přehraje v hlavním banneru (přepne na další motorku až po dovysílání všech videí), v detailu motorky i ve 2. kroku rezervace; aplikace ve starém vzhledu přehraje videa po otevření detailu motorky; nový vzhled aplikace (od 5.0.1) ukáže v seznamu i v detailu nejdřív fotku a po cca 5 s na Wi‑Fi video (na mobilních datech tlačítko „Pustit video“). Na webu v přehledu/seznamu zůstává vždy fotka. Pořadí videí = pořadí přehrávání (přetáhněte tlačítkem „1." dopředu).'}
      />
    </div>
  )
}

const PERF = [
  ['period_start', 'Období od', dateText], ['period_end', 'Období do', dateText], ['revenue', 'Tržby', czk],
  ['bookings_count', 'Počet rezervací', num], ['utilization_pct', 'Vytížení', v => `${num(v)} %`], ['avg_daily_price', 'Průměrná cena za den', czk],
  ['maintenance_cost', 'Náklady na servis', czk], ['profit', 'Zisk', czk], ['roi', 'Návratnost', num],
]

function PerformanceTab({ motoId }) {
  const [perf, setPerf] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  useEffect(() => { load() }, [motoId])   // eslint-disable-line react-hooks/exhaustive-deps
  async function load() {
    setLoading(true); setError(null)
    const { data, error: e } = await supabase.from('moto_performance').select('*').eq('moto_id', motoId)
      .order('period_end', { ascending: false }).limit(1).maybeSingle()
    setPerf(data || null); setError(e || null); setLoading(false)
  }
  if (loading) return <Loading compact />
  if (error) return <LoadError error={error} onRetry={load} what="výkon motorky" />
  if (!perf) return <Card><Empty compact hint="Vytížení za posledních 90 dní najdete v seznamu flotily, tržby a náklady motorek v Analýze.">Žádné výkonové statistiky</Empty></Card>
  return (
    <Card>
      <div className="grid grid-cols-3 gap-4 max-md:grid-cols-2">
        {PERF.map(([k, label, fmt]) => (
          <div key={k} className="p-3 rounded-lg" style={{ background: '#f1faf7' }}>
            <div className="text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{label}</div>
            <div className="text-lg font-bold" style={{ color: '#0f1a14' }}>{perf[k] == null ? '—' : fmt(perf[k])}</div>
          </div>
        ))}
      </div>
    </Card>
  )
}

export { PhotoGallery, PerformanceTab }
