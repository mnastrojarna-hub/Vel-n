import { uploadAdImage, fileUrl } from './mktApi'
import { czk } from './mktUi'

// Nové kampaně na Facebooku a Instagramu — části stránky „Nové kampaně“ (MktBuilds.jsx), které se liší od
// Google Ads: nahrání obrázků z návrhu, souhrn a podrobnosti. Návrh nese obrázky přímo v souboru
// ({ campaigns: [...], images: { klíč: obrázek v base64 } }); Velín je uloží do úložiště „marketing“
// (složka ads/, název = otisk obsahu) a do návrhu zapíše jen adresu. Kampaň zakládá pracovník
// (marketing-worker/src/ads/metaBuild.js) vždy pozastavenou.
export const isMeta = (b) => (b?.platform || b?.spec?.platform) === 'meta_ads'
export const metaCount = (s) => ({ adsets: Array.isArray(s?.adsets) ? s.adsets.length : 0, ads: Array.isArray(s?.ads) ? s.ads.length : 0 })
export const metaLine = (s, note = '') => { const c = metaCount(s); return `${czk(s?.daily_budget_czk)} denně${note} · okruhů ${c.adsets} · bannerů ${c.ads} · reklam ${c.adsets * c.ads}` }
const GENDER = { men: 'muži', women: 'ženy', all: 'všichni' }
const GOAL = { purchase: 'zaplacená rezervace', link_clicks: 'prokliky na web' }
const MAX = 4 * 1024 * 1024

function bytesOf(v) {
  const b64 = String(v || '').replace(/^data:[^,]*,/, '').replace(/\s+/g, '')
  const bin = atob(b64), out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
async function store(v) {
  const bytes = bytesOf(v)
  const png = bytes[0] === 0x89 && bytes[1] === 0x50, jpg = bytes[0] === 0xff && bytes[1] === 0xd8
  if ((!png && !jpg) || bytes.length < 2000 || bytes.length > MAX) throw new Error('obrázek není JPG ani PNG, nebo je větší než 4 MB')
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 24)
  const path = `ads/${hash}.${png ? 'png' : 'jpg'}`
  const r = await uploadAdImage(path, new Blob([bytes], { type: png ? 'image/png' : 'image/jpeg' }))
  if (!r.ok) throw new Error('obrázek se nepodařilo uložit')
  return path
}

/** Uloží obrázky návrhů pro Facebook a v návrzích je nahradí adresou. Vrací { ok, items, n } nebo { ok: false, t }. */
export async function packImages(items, images) {
  const bank = images && typeof images === 'object' ? images : {}, done = new Map()
  try {
    const out = []
    for (const it of items) {
      if (it?.platform !== 'meta_ads') { out.push(it); continue }
      const ads = []
      for (const ad of Array.isArray(it.ads) ? it.ads : []) {
        const next = { ...ad }
        for (const k of ['image_feed', 'image_story']) {
          const v = ad?.[k]
          if (!v || /^ads\//.test(v)) continue
          const src = bank[v] ?? (/^data:image\//.test(v) ? v : null)
          if (!src) return { ok: false, t: `Reklama „${ad.name || '?'}“: obrázek „${String(v).slice(0, 40)}“ v souboru chybí.` }
          if (!done.has(src)) done.set(src, await store(src))
          next[k] = done.get(src)
        }
        ads.push(next)
      }
      const { images: _drop, ...rest } = it
      out.push({ ...rest, ads })
    }
    return { ok: true, items: out, n: done.size }
  } catch (e) { return { ok: false, t: `Nahrání obrázků se nepovedlo: ${e.message}.` } }
}

const Thumb = ({ path, label }) => (path ? <a href={fileUrl(path)} target="_blank" rel="noreferrer" className="block text-xs" style={{ color: '#6b7280' }}>
  <img src={fileUrl(path)} alt="" loading="lazy" style={{ height: 120, borderRadius: 8, border: '1px solid #e2efe9', display: 'block' }} />{label}</a> : null)

export function MetaDetail({ s }) {
  return (
    <div className="mt-2 grid gap-2 text-sm" style={{ color: '#1a2e22' }}>
      <div><b>Cíl:</b> {GOAL[s.goal || 'purchase'] || s.goal} · <b>vede na:</b> {s.final_url || '—'}</div>
      {s.area && <div><b>Kde se ukazuje:</b> {s.area}</div>}
      {s.note && <div><b>Poznámka:</b> {s.note}</div>}
      {(s.adsets || []).map((a, i) => (
        <div key={i} className="rounded-card p-2" style={{ background: '#f8fcfa', border: '1px solid #e2efe9' }}>
          <div className="font-extrabold">{a.name}</div>
          <div>okruh {a.geo?.km} km · {GENDER[a.gender] || GENDER.all} · věk {a.age?.[0] ?? 18}–{a.age?.[1] ?? 65}
            {a.audiences?.include?.length > 0 && ` · jen vybrané okruhy lidí (${a.audiences.include.length})`}{a.audiences?.exclude?.length > 0 && ` · vyloučené okruhy lidí (${a.audiences.exclude.length})`}</div>
        </div>
      ))}
      {(s.ads || []).map((a, i) => (
        <div key={i} className="rounded-card p-2 flex gap-3 flex-wrap" style={{ background: '#f8fcfa', border: '1px solid #e2efe9' }}>
          <Thumb path={a.image_feed} label="výpis" /><Thumb path={a.image_story} label="příběhy" />
          <div className="flex-1" style={{ minWidth: 200 }}>
            <div className="font-extrabold">{a.headline}</div>
            <div style={{ whiteSpace: 'pre-wrap' }}>{a.text}</div>
            {a.description && <div style={{ color: '#6b7280' }}>{a.description}</div>}
            <div className="text-xs mt-1" style={{ color: '#6b7280' }}>označení pro měření: {a.name}</div>
          </div>
        </div>
      ))}
    </div>
  )
}
