import { fileUrl } from './mktApi'
import { czk } from './mktUi'

// Nové kampaně — Google Ads: Performance Max (spec.type „pmax“) a bannery v obsahové síti („display“).
// Vyhledávací kampaň („search“) má podrobnosti v MktBuilds.jsx. Obrázky nese soubor návrhu; Velín je uloží
// do úložiště „marketing“ a do návrhu zapíše jen adresu (packGoogle — volá ho packImages v MktBuildsMeta.jsx).
// Pojistky a samotné založení: marketing-worker/src/ads/pmaxSpec.js, displaySpec.js. Kampaň vzniká pozastavená.
export const googleKind = (s) => (s?.type === 'pmax' ? 'pmax' : s?.type === 'display' ? 'display' : 'search')
const stored = (list) => (Array.isArray(list) ? list.filter(p => /^ads\//.test(p)) : [])
const SHAPES = [['landscape', 'na šířku'], ['square', 'čtverec'], ['portrait', 'na výšku']]
const groupsOf = (s) => (Array.isArray(s?.asset_groups) ? s.asset_groups : [])
const setsOf = (s) => (Array.isArray(s?.groups) ? s.groups : [])
const bannersOf = (g) => (Array.isArray(g?.banners) ? g.banners : [])

/** Kolik obrázků návrh má (jen ty už uložené). */
export const googleImages = (s) => (googleKind(s) === 'pmax' ? groupsOf(s).reduce((n, g) => n + SHAPES.reduce((m, [k]) => m + stored(g?.[k]).length, 0), 0)
  : googleKind(s) === 'display' ? setsOf(s).reduce((n, g) => n + bannersOf(g).filter(b => /^ads\//.test(b?.image || '')).length, 0) : null)
/** Návrh nese obrázky, které je potřeba nejdřív uložit. */
export const hasGoogleImages = (it) => !!it?.logo || (Array.isArray(it?.images) && it.images.length > 0) || setsOf(it).some(g => (Array.isArray(g?.images) && g.images.length > 0) || bannersOf(g).length > 0)
  || groupsOf(it).some(g => SHAPES.some(([k]) => Array.isArray(g?.[k]) && g[k].length > 0))

/** Řádek pod názvem návrhu. */
export function googleLine(s, note = '') {
  if (googleKind(s) === 'pmax') {
    const g = groupsOf(s), texts = g.reduce((n, x) => n + (x.headlines?.length || 0) + (x.long_headlines?.length || 0) + (x.descriptions?.length || 0), 0)
    return `Performance Max · ${czk(s?.daily_budget_czk)} denně${note} · sad podkladů ${g.length} · textů ${texts} · obrázků ${googleImages(s)} · témat hledání ${g.reduce((n, x) => n + (x.search_themes?.length || 0), 0)} · vylučujících slov ${s?.negatives?.length || 0}`
  }
  const g = setsOf(s)
  return `Bannery · ${czk(s?.daily_budget_czk)} denně${note} · klik nejvýš ${czk(s?.cpc_cap_czk)} · sestav ${g.length} · bannerů ${g.reduce((n, x) => n + bannersOf(x).length, 0)}`
}
export const googleDetailLabel = (s) => (googleKind(s) === 'pmax' ? 'Zobrazit texty a obrázky' : 'Zobrazit okruhy lidí a bannery')

/** Uloží obrázky jednoho návrhu Google Ads (všechny typy) a vrátí návrh s adresami. `put(hodnota, popis)` ukládá jeden obrázek. */
export async function packGoogle(it, put) {
  const name = `Kampaň „${it?.name || '?'}“`, next = { ...it }
  const list = async (arr, what) => { const out = []; for (const v of arr) out.push(await put(v, what)); return out }
  if (Array.isArray(it?.images)) next.images = await list(it.images, name)
  if (it?.logo) next.logo = await put(it.logo, `${name} (logo)`)
  if (Array.isArray(it?.groups)) {   // vyhledávání: fotky u sestav slov; bannery: obrázek každého banneru
    next.groups = []
    for (const g of it.groups) {
      const ng = { ...g }, what = `Sestava „${g?.name || '?'}“`
      if (Array.isArray(g?.images)) ng.images = await list(g.images, what)
      if (Array.isArray(g?.banners)) { ng.banners = []; for (const b of g.banners) ng.banners.push({ ...b, image: await put(b?.image, `${what}, banner „${b?.name || '?'}“`) }) }
      next.groups.push(ng)
    }
  }
  if (Array.isArray(it?.asset_groups)) {   // Performance Max: obrázky tří tvarů u sady podkladů
    next.asset_groups = []
    for (const g of it.asset_groups) {
      const ng = { ...g }
      for (const [k] of SHAPES) if (Array.isArray(g?.[k])) ng[k] = await list(g[k], `Sada „${g?.name || '?'}“`)
      next.asset_groups.push(ng)
    }
  }
  return next
}

const box = { background: '#f8fcfa', border: '1px solid #e2efe9' }
const Thumb = ({ path, label, h = 96 }) => (/^ads\//.test(path || '') ? <a href={fileUrl(path)} target="_blank" rel="noreferrer" className="block text-xs" style={{ color: '#6b7280' }}>
  <img src={fileUrl(path)} alt="" loading="lazy" style={{ height: h, maxWidth: 260, objectFit: 'contain', borderRadius: 6, border: '1px solid #e2efe9', display: 'block' }} />{label}</a> : null)
const kwText = (k) => (typeof k === 'string' ? k : k?.text)

function PmaxDetail({ s }) {
  return (
    <>
      <div className="rounded-card p-2" style={box}>
        <div className="font-extrabold">Co kampaň smí a nesmí</div>
        <div>Ukazuje jen tyto texty, obrázky, logo a název firmy{s.business_name ? ` „${s.business_name}“` : ''}. Přepisování textů, jiné stránky webu, úpravy obrázků a obrázky z webu má Google vypnuté. Učí se jen ze zaplacených rezervací a vede na úvodní stránku.</div>
        <div className="text-xs mt-1" style={{ color: '#6b7280' }}>Video složené z těchto obrázků Google u tohoto typu kampaně vypnout nedovoluje — zabrání mu jen vlastní video v návrhu.</div>
        <div className="flex gap-3 flex-wrap mt-1"><Thumb path={s.logo} label="logo" h={72} /></div>
      </div>
      {groupsOf(s).map((g, i) => (
        <div key={i} className="rounded-card p-2" style={box}>
          <div className="font-extrabold">{g.name}</div>
          <div><b>Nadpisy:</b> {(g.headlines || []).join(' | ')}</div>
          <div><b>Dlouhé nadpisy:</b> {(g.long_headlines || []).join(' | ')}</div>
          <div><b>Popisy:</b> {(g.descriptions || []).join(' | ')}</div>
          {g.search_themes?.length > 0 && <div><b>Témata hledání:</b> {g.search_themes.join(' · ')}</div>}
          {g.videos?.length > 0 && <div><b>Videa (YouTube):</b> {g.videos.join(' · ')}</div>}
          {SHAPES.map(([k, label]) => stored(g[k]).length > 0 && (
            <div key={k} className="mt-1"><b>Obrázky {label} ({stored(g[k]).length}):</b>
              <div className="flex gap-2 flex-wrap mt-1">{stored(g[k]).map((p, j) => <Thumb key={j} path={p} />)}</div></div>
          ))}
        </div>
      ))}
      {s.negatives?.length > 0 && <div><b>Vylučující slova:</b> {s.negatives.map(kwText).join(' · ')}</div>}
    </>
  )
}

function DisplayDetail({ s }) {
  return (
    <>
      <div className="rounded-card p-2" style={box}>
        <div className="font-extrabold">Co kampaň smí a nesmí</div>
        <div>Google ukáže tyto bannery přesně tak, jak jsou nahrané — nic neskládá ani neupravuje. Vidí je jen okruh lidí uvedený u sestavy (Google ho sám nerozšiřuje), ne v mobilních aplikacích, jednomu člověku nejvýš {s.frequency_per_day || 5}× denně. Klik vede na úvodní stránku a nese název banneru pro měření.</div>
      </div>
      {setsOf(s).map((g, i) => (
        <div key={i} className="rounded-card p-2" style={box}>
          <div className="font-extrabold">{g.name}</div>
          <div><b>Komu se ukazuje:</b> {[g.audience?.visitors && 'návštěvníci webu (pokud je jich v účtu dost)', g.audience?.search_terms?.length > 0 && `lidé, kteří se zajímají o: ${g.audience.search_terms.join(' · ')}`].filter(Boolean).join(' + ') || '—'}</div>
          <div className="flex gap-2 flex-wrap mt-1">{bannersOf(g).map((b, j) => <Thumb key={j} path={b.image} label={b.name} h={72} />)}</div>
        </div>
      ))}
    </>
  )
}

/** Podrobnosti návrhu Performance Max nebo bannerové kampaně. */
export function GoogleDetail({ s }) {
  return (
    <div className="mt-2 grid gap-2 text-sm" style={{ color: '#1a2e22' }}>
      {s.area && <div><b>Kde se ukazuje:</b> {s.area}</div>}
      {s.note && <div><b>Poznámka:</b> {s.note}</div>}
      {googleKind(s) === 'pmax' ? <PmaxDetail s={s} /> : <DisplayDetail s={s} />}
    </div>
  )
}
