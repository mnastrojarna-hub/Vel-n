// Obrázky k vyhledávacím reklamám Google Ads — čistý kód bez sítě (testovaný).
// Majitel 2026-12-27: žádná reklama na Googlu nesmí být bez obrázku. Vyhledávací kampaň se proto zakládá jen
// s obrázky motorek (bez textu a loga — jiné Google u vyhledávání nepřijme), s logem a s názvem firmy.
// O tom, jestli obrázek u konkrétního hledání ukáže, rozhoduje Google — vynutit to nejde.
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

/**
 * Kontrola nahraných souborů proti požadavkům Googlu.
 * @param {{images: string[], logo: string}} c návrh po kontrole (checkBuild)
 * @param {Map<string, Buffer>} files adresa → obsah souboru
 * @returns {string[]} důvody, proč kampaň nezaložit (prázdné = v pořádku)
 */
export function checkMedia(c, files) {
  const reasons = []
  let square = 0
  for (const p of c.images) {
    const f = files.get(p), s = f && imageSize(f)
    if (!s) { reasons.push(`obrázek ${p} není nahraný nebo to není JPG ani PNG — nahrajte návrh ve Velínu znovu`); continue }
    if (f.length > MEDIA_LIMIT.bytes) reasons.push(`obrázek ${p} je větší než 5 MB`)
    const k = shape(s)
    if (k === 'square' && s.w >= 300) square++
    else if (!(k === 'wide' && s.w >= 600 && s.h >= 314)) reasons.push(`obrázek ${p} má ${s.w}×${s.h} bodů — Google bere čtverec (nejméně 300×300) nebo šířku 1,91:1 (nejméně 600×314)`)
  }
  if (!square) reasons.push('chybí čtvercový obrázek — bez něj Google obrázek k reklamě neukáže')
  const l = files.get(c.logo), ls = l && imageSize(l)
  if (!ls) reasons.push('logo není nahrané nebo to není JPG ani PNG — nahrajte návrh ve Velínu znovu')
  else if (shape(ls) !== 'square' || ls.w < 128 || l.length > MEDIA_LIMIT.bytes) reasons.push(`logo má ${ls.w}×${ls.h} bodů — má to být čtverec nejméně 128×128 do 5 MB`)
  return reasons
}

/**
 * Operace, které ke kampani připojí obrázky, logo a název firmy.
 * @param {object} c návrh po kontrole
 * @param {string} base „customers/<číslo>“
 * @param {string} campaign dočasná adresa kampaně
 * @param {Map<string, string>} media adresa → obsah v base64
 * @param {boolean} brand false = bez loga a názvu firmy (když je Google u účtu nepovolí)
 * @returns {Array<[string, object]>} [popisek, operace]
 */
export function mediaOps(c, base, campaign, media, brand = true) {
  const out = []
  const image = (label, id, path, fieldType) => {
    const data = media?.get(path)
    if (!data) throw new Error(`chybí obsah obrázku ${path} — reklama bez obrázku se nezakládá`)
    const asset = `${base}/assets/${id}`
    out.push([label, { assetOperation: { create: { resourceName: asset, name: `MotoGo24 ${path.split('/').pop()}`, imageAsset: { data } } } }])
    out.push([label, { campaignAssetOperation: { create: { campaign, asset, fieldType } } }])
  }
  if (!c.images?.length) throw new Error('návrh nemá žádný obrázek — reklama bez obrázku se nezakládá')
  c.images.forEach((p, i) => image(`obrázek ${i + 1}`, -200 - i, p, 'AD_IMAGE'))
  if (brand) {
    image(BRAND_LABELS[0], -300, c.logo, 'BUSINESS_LOGO')
    const name = `${base}/assets/-301`
    out.push([BRAND_LABELS[1], { assetOperation: { create: { resourceName: name, textAsset: { text: c.business_name } } } }])
    out.push([BRAND_LABELS[1], { campaignAssetOperation: { create: { campaign, asset: name, fieldType: 'BUSINESS_NAME' } } }])
  }
  return out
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

/** Jednobarevný PNG — jen pro zkoušku nanečisto (nic se nezakládá). */
export function solidPng(w, h, [r, g, b] = [26, 46, 34]) {
  const row = Buffer.alloc(1 + w * 3)
  for (let x = 0; x < w; x++) row.set([r, g, b], 1 + x * 3)
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type, 'latin1'), data]), out = Buffer.alloc(8 + data.length + 4); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), 8 + data.length); return out }
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))])
}
