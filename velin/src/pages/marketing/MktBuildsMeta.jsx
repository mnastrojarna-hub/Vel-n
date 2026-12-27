import { uploadAdImage, fileUrl } from './mktApi'
import { czk } from './mktUi'

// Nové kampaně — obrázky z návrhu (Facebook i Google Ads) a části stránky „Nové kampaně“ (MktBuilds.jsx) pro
// Facebook a Instagram. Návrh nese obrázky přímo v souboru ({ campaigns: [...], images: { klíč: obrázek v base64 } });
// Velín je uloží do úložiště „marketing“ (složka ads/, název = otisk obsahu) a do návrhu zapíše jen adresu.
// Facebook: obrázky reklam (image_feed / image_story). Google Ads: obrázky k reklamám ve vyhledávání (images)
// a logo — bez nich pracovník kampaň nezaloží (žádná reklama bez obrázku). Kampaň vzniká vždy pozastavená.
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

/** Uloží obrázky návrhů (Facebook i Google Ads) a v návrzích je nahradí adresou. Vrací { ok, items, n } nebo { ok: false, t }. */
export async function packImages(items, images) {
  const bank = images && typeof images === 'object' ? images : {}, done = new Map()
  class Missing extends Error {}
  const put = async (v, what) => {
    if (!v || /^ads\//.test(v)) return v
    const src = bank[v] ?? (/^data:image\//.test(v) ? v : null)
    if (!src) throw new Missing(`${what}: obrázek „${String(v).slice(0, 40)}“ v souboru chybí.`)
    if (!done.has(src)) done.set(src, await store(src))
    return done.get(src)
  }
  try {
    const out = []
    for (const it of items) {
      if (it?.platform !== 'meta_ads') {   // Google Ads: obrázky k reklamám a logo
        const next = { ...it }
        if (Array.isArray(it?.images)) { next.images = []; for (const v of it.images) next.images.push(await put(v, `Kampaň „${it.name || '?'}“`)) }
        if (it?.logo) next.logo = await put(it.logo, `Kampaň „${it.name || '?'}“ (logo)`)
        if (Array.isArray(it?.groups)) {   // fotky u sestav slov (fotka podle toho, co člověk hledá)
          next.groups = []
          for (const g of it.groups) {
            if (!Array.isArray(g?.images)) { next.groups.push(g); continue }
            const imgs = []
            for (const v of g.images) imgs.push(await put(v, `Sestava „${g.name || '?'}“`))
            next.groups.push({ ...g, images: imgs })
          }
        }
        out.push(next); continue
      }
      const ads = []
      for (const ad of Array.isArray(it.ads) ? it.ads : []) {
        const next = { ...ad }
        for (const k of ['image_feed', 'image_story']) if (ad?.[k]) next[k] = await put(ad[k], `Reklama „${ad.name || '?'}“`)
        ads.push(next)
      }
      const { images: _drop, ...rest } = it
      out.push({ ...rest, ads })
    }
    return { ok: true, items: out, n: done.size }
  } catch (e) { return { ok: false, t: e instanceof Missing ? e.message : `Nahrání obrázků se nepovedlo: ${e.message}.` } }
}

const Thumb = ({ path, label }) => (path ? <a href={fileUrl(path)} target="_blank" rel="noreferrer" className="block text-xs" style={{ color: '#6b7280' }}>
  <img src={fileUrl(path)} alt="" loading="lazy" style={{ height: 120, borderRadius: 8, border: '1px solid #e2efe9', display: 'block' }} />{label}</a> : null)

/** Google Ads: obrázky (u kampaně nebo u sestav slov), logo a název firmy u návrhu vyhledávací kampaně. */
const stored = (list) => (Array.isArray(list) ? list.filter(p => /^ads\//.test(p)) : [])
export const googleMediaCount = (s) => stored(s?.images).length + (Array.isArray(s?.groups) ? s.groups.reduce((n, g) => n + stored(g?.images).length, 0) : 0)
export function GoogleMedia({ s }) {
  const imgs = stored(s?.images), groups = (Array.isArray(s?.groups) ? s.groups : []).filter(g => stored(g?.images).length)
  return (
    <div className="rounded-card p-2" style={{ background: '#f8fcfa', border: '1px solid #e2efe9' }}>
      <div className="font-extrabold">Obrázky k reklamě{s?.business_name ? ` · název firmy: ${s.business_name}` : ''}</div>
      {googleMediaCount(s) === 0 && <div style={{ color: '#991b1b' }}>Návrh nemá žádný obrázek — reklama bez obrázku se nezakládá. Nahrajte návrh s obrázky.</div>}
      {groups.length > 0 && <div className="text-xs" style={{ color: '#6b7280' }}>Každá sestava slov má vlastní fotky — podle toho, co člověk hledá. Jsou u jednotlivých sestav níže.</div>}
      <div className="flex gap-3 flex-wrap mt-1">
        {imgs.map((p, i) => <Thumb key={i} path={p} label={`obrázek ${i + 1}`} />)}
        {/^ads\//.test(s?.logo || '') && <Thumb path={s.logo} label="logo" />}
      </div>
      <div className="text-xs mt-1" style={{ color: '#6b7280' }}>Jestli a jak velký obrázek u konkrétního hledání ukáže, rozhoduje Google. Bez obrázků a loga se kampaň nezaloží ani nespustí.</div>
    </div>
  )
}
/** Fotky jedné sestavy slov. */
export const GroupMedia = ({ g }) => (stored(g?.images).length ? <div className="flex gap-3 flex-wrap mt-1 mb-1">{stored(g.images).map((p, i) => <Thumb key={i} path={p} label={`fotka ${i + 1}`} />)}</div> : null)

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
