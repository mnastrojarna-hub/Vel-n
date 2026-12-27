// Obrázky k vyhledávacím reklamám Google Ads — čistý kód bez sítě (testovaný).
// Majitel 2026-12-27: žádná reklama na Googlu nesmí být bez obrázku. Vyhledávací kampaň se proto zakládá jen
// s obrázky motorek (bez textu a loga — jiné Google u vyhledávání nepřijme), s logem a s názvem firmy.
// O tom, jestli a jak velký obrázek u konkrétního hledání ukáže, rozhoduje Google — vynutit to nejde.
// Majitel 2026-12-28: fotka má sedět k tomu, co člověk hledá — obrázky proto patří k sestavám slov
// (chopper k chopperům, naked k naked, cestovní k dalekým cestám). Google bere nejvýš 20 obrázků na kampaň
// včetně obrázků sestav; tři čtverce a jeden na šířku na sestavu stačí i na větší formáty s více fotkami.
import zlib from 'node:zlib'

export const IMAGE_PATH = /^ads\/[a-z0-9][a-z0-9._-]{1,90}\.(jpg|jpeg|png)$/
export const MEDIA_LIMIT = { images: 20, name: 25, bytes: 5 * 1024 * 1024 }

/** Rozměry obrázku z hlavičky souboru (JPG i PNG); null = není to obrázek, který umíme poslat. */
export function imageSize(buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf || [])
  if (b.length > 24 && b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) { i++; continue }
    const m = b[i + 1]
    if (m === 0xff) { i++; continue }
    if ((m >= 0xd0 && m <= 0xd9) || m === 0x01) { i += 2; continue }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) }
    i += 2 + b.readUInt16BE(i + 2)
  }
  return null
}

const shape = (s) => { const r = s.w / s.h; return Math.abs(r - 1) <= 0.02 ? 'square' : Math.abs(r - 1.91) <= 0.03 ? 'wide' : null }

/** Všechny obrázky návrhu bez opakování (kampaň i sestavy) — pořadí určuje dočasná čísla. */
export const allImages = (c) => [...new Set([...(c.images || []), ...(c.groups || []).flatMap((g) => g.images || [])])]

/**
 * Kontrola nahraných souborů proti požadavkům Googlu. Čtverec musí mít kampaň i každá sestava s vlastními obrázky.
 * @param {{images: string[], logo: string, groups?: Array<{name: string, images?: string[]}>}} c návrh po kontrole (checkBuild)
 * @param {Map<string, Buffer>} files adresa → obsah souboru
 * @returns {string[]} důvody, proč kampaň nezaložit (prázdné = v pořádku)
 */
export function checkMedia(c, files) {
  const reasons = [], seen = new Set()
  const sets = [['', c.images || []], ...(c.groups || []).map((g) => [`sestava „${g.name}“: `, g.images || []])].filter(([, list]) => list.length)
  for (const [where, list] of sets) {
    let square = 0
    for (const p of list) {
      const f = files.get(p), s = f && imageSize(f), k = s && shape(s)
      const isSquare = k === 'square' && s.w >= 300
      if (isSquare) square++
      if (seen.has(p)) continue
      seen.add(p)
      if (!s) { reasons.push(`obrázek ${p} není nahraný nebo to není JPG ani PNG — nahrajte návrh ve Velínu znovu`); continue }
      if (f.length > MEDIA_LIMIT.bytes) reasons.push(`obrázek ${p} je větší než 5 MB`)
      if (!isSquare && !(k === 'wide' && s.w >= 600 && s.h >= 314)) reasons.push(`obrázek ${p} má ${s.w}×${s.h} bodů — Google bere čtverec (nejméně 300×300) nebo šířku 1,91:1 (nejméně 600×314)`)
    }
    if (!square) reasons.push(`${where}chybí čtvercový obrázek — bez něj Google obrázek k reklamě neukáže`)
  }
  if (!sets.length) reasons.push('chybí čtvercový obrázek — bez něj Google obrázek k reklamě neukáže')
  const l = files.get(c.logo), ls = l && imageSize(l)
  if (!ls) reasons.push('logo není nahrané nebo to není JPG ani PNG — nahrajte návrh ve Velínu znovu')
  else if (shape(ls) !== 'square' || ls.w < 128 || l.length > MEDIA_LIMIT.bytes) reasons.push(`logo má ${ls.w}×${ls.h} bodů — má to být čtverec nejméně 128×128 do 5 MB`)
  return reasons
}

const assetOf = (c, base, p) => `${base}/assets/${-200 - allImages(c).indexOf(p)}`

/**
 * Operace, které založí obrázky (každý jednou) a ke kampani připojí její obrázky, logo a název firmy.
 * Obrázky sestav připojuje groupMediaOps — až po založení sestavy.
 * @param {object} c návrh po kontrole
 * @param {string} base „customers/<číslo>“
 * @param {string} campaign dočasná adresa kampaně
 * @param {Map<string, string>} media adresa → obsah v base64
 * @param {boolean} brand false = bez loga a názvu firmy (když je Google u účtu nepovolí)
 * @returns {Array<[string, object]>} [popisek, operace]
 */
export function mediaOps(c, base, campaign, media, brand = true) {
  const out = [], all = allImages(c)
  const create = (label, asset, path) => {
    const data = media?.get(path)
    if (!data) throw new Error(`chybí obsah obrázku ${path} — reklama bez obrázku se nezakládá`)
    out.push([label, { assetOperation: { create: { resourceName: asset, name: `MotoGo24 ${path.split('/').pop()}`, imageAsset: { data } } } }])
  }
  if (!all.length) throw new Error('návrh nemá žádný obrázek — reklama bez obrázku se nezakládá')
  all.forEach((p, i) => {
    create(`obrázek ${i + 1}`, assetOf(c, base, p), p)
    if ((c.images || []).includes(p)) out.push([`obrázek ${i + 1}`, { campaignAssetOperation: { create: { campaign, asset: assetOf(c, base, p), fieldType: 'AD_IMAGE' } } }])
  })
  if (brand) {
    const logo = `${base}/assets/-300`, name = `${base}/assets/-301`
    create(BRAND_LABELS[0], logo, c.logo)
    out.push([BRAND_LABELS[0], { campaignAssetOperation: { create: { campaign, asset: logo, fieldType: 'BUSINESS_LOGO' } } }])
    out.push([BRAND_LABELS[1], { assetOperation: { create: { resourceName: name, textAsset: { text: c.business_name } } } }])
    out.push([BRAND_LABELS[1], { campaignAssetOperation: { create: { campaign, asset: name, fieldType: 'BUSINESS_NAME' } } }])
  }
  return out
}

/** Připojení obrázků k sestavě slov (fotka podle toho, co člověk hledá). */
export function groupMediaOps(c, base, g, adGroup) {
  const all = allImages(c)
  return (g.images || []).map((p) => [`sestava „${g.name}“, obrázek ${all.indexOf(p) + 1}`, { adGroupAssetOperation: { create: { adGroup, asset: assetOf(c, base, p), fieldType: 'AD_IMAGE' } } }])
}
export const BRAND_LABELS = ['logo', 'název firmy']

/** Míří všechny chyby Googlu jen na logo a název firmy? (pak jde kampaň založit s obrázky, ale bez nich) */
export function onlyBrandErrors(e, labels) {
  const list = Array.isArray(e?.errors) ? e.errors : []
  return list.length > 0 && list.every((x) => {
    const at = (x.location?.fieldPathElements || []).find((f) => f.fieldName === 'mutate_operations' || f.fieldName === 'mutateOperations')
    return at && BRAND_LABELS.includes(labels[at.index])
  })
}

const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 } return t })()
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }

/**
 * Jednobarevný PNG — jen pro zkoušku nanečisto (nic se nezakládá).
 * @param {number} noise semínko šumu: soubor pak má velikost skutečné fotky (zkouška velikosti zápisu); 0 = jedna barva
 */
export function solidPng(w, h, [r, g, b] = [26, 46, 34], noise = 0) {
  if (noise) {
    const raw = Buffer.alloc(h * (1 + w * 3)); let v = (noise * 2654435761) >>> 0
    for (let i = 0; i < raw.length; i++) { v = (Math.imul(v, 1664525) + 1013904223) >>> 0; raw[i] = i % (1 + w * 3) ? v >>> 24 : 0 }
    return png(w, h, raw)
  }
  const row = Buffer.alloc(1 + w * 3)
  for (let x = 0; x < w; x++) row.set([r, g, b], 1 + x * 3)
  return png(w, h, Buffer.concat(Array(h).fill(row)))
}
function png(w, h, raw) {
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type, 'latin1'), data]), out = Buffer.alloc(8 + data.length + 4); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), 8 + data.length); return out }
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
