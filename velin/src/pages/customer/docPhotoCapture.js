// Práce s kamerou a soubory pro AdminDocUploadModal: stream ve vysokém rozlišení,
// plná fotka (ImageCapture.takePhoto), ořez do JPEG a příprava souboru z úložiště.
// Nic tady nesmí obsluhu zablokovat — každá cesta má tichý návrat k dřívějšímu chování.
import { blurCheck, fitWithin } from './docPhotoQuality'

export const OUT_MAX_W = 2400 // největší šířka uloženého výřezu (nikdy nezvětšujeme)
export const OUT_QUALITY = 0.9
const STILL_TIMEOUT_MS = 4000
const FILE_MAX_BYTES = 6 * 1024 * 1024 // server odmítá nad 8 MB
const FILE_MAX_SIDE = 4000
const FILE_OUT_SIDE = 3000
const FILE_OK_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export function stripB64(dataUrl) {
  return dataUrl && dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl
}

function hasImageCapture() {
  return typeof window !== 'undefined' && typeof window.ImageCapture === 'function'
}

// Ostrost snímku = rozptyl (variance) Laplacian-like operátoru přes podvzorek
// pixelů v šedi. Vyšší = ostřejší. Stejný princip jako web pages-rezervace-camera.js.
export function computeSharpness(ctx, w, h) {
  try {
    if (w < 12 || h < 12) return 0
    const data = ctx.getImageData(0, 0, w, h).data
    let sum = 0, sumSq = 0, n = 0
    const gray = (i) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
    for (let y = 1; y < h - 1; y += 4) {
      for (let x = 1; x < w - 1; x += 4) {
        const c = (y * w + x) * 4
        const l = (y * w + (x - 1)) * 4
        const r = (y * w + (x + 1)) * 4
        const t = ((y - 1) * w + x) * 4
        const b = ((y + 1) * w + x) * 4
        const lap = Math.abs(4 * gray(c) - gray(l) - gray(r) - gray(t) - gray(b))
        sum += lap; sumSq += lap * lap; n++
      }
    }
    if (n === 0) return 0
    const mean = sum / n
    return sumSq / n - mean * mean
  } catch { return 0 }
}

// Průběžné ostření a expozice — jen kde je zařízení hlásí; odmítnutí ignorujeme.
function tuneTrack(track) {
  try {
    const caps = track && track.getCapabilities ? track.getCapabilities() : null
    if (!caps) return
    const adv = []
    if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) adv.push({ focusMode: 'continuous' })
    if (Array.isArray(caps.exposureMode) && caps.exposureMode.includes('continuous')) adv.push({ exposureMode: 'continuous' })
    if (!adv.length) return
    const p = track.applyConstraints({ advanced: adv })
    if (p && typeof p.catch === 'function') p.catch(() => {})
  } catch { /* ladění kamery je jen bonus */ }
}

// Zadní kamera v co nejvyšším rozlišení. S ImageCapture stačí Full HD náhled
// (fotka jde z takePhoto), bez něj chceme co největší snímek videa. Když zařízení
// vysoké rozlišení odmítne, zkusíme to jednou po staru (jen facingMode).
export async function openDocCamera() {
  const facingMode = { ideal: 'environment' }
  const hi = hasImageCapture()
    ? { facingMode, width: { ideal: 1920 }, height: { ideal: 1080 } }
    : { facingMode, width: { ideal: 3840 }, height: { ideal: 2160 } }
  let stream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: hi, audio: false })
  } catch (e) {
    const name = e && e.name
    if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'NotFoundError') throw e
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode }, audio: false })
  }
  tuneTrack(stream.getVideoTracks()[0])
  return stream
}

// Plná fotka z fotoaparátu (Chrome / Android). Vrací Blob, nebo null když to
// nejde nebo to trvá déle než 4 s — volající pak použije snímky z videa.
export function takeStill(track) {
  if (!hasImageCapture() || !track || track.readyState !== 'live') return Promise.resolve(null)
  const shot = (async () => {
    try {
      const ic = new window.ImageCapture(track)
      let settings
      try {
        const caps = await ic.getPhotoCapabilities()
        if (caps && Array.isArray(caps.fillLightMode) && caps.fillLightMode.includes('off')) settings = { fillLightMode: 'off' }
      } catch { /* bez nastavení blesku */ }
      const blob = await (settings ? ic.takePhoto(settings) : ic.takePhoto())
      return blob && blob.size ? blob : null
    } catch { return null }
  })()
  return Promise.race([shot, new Promise(r => setTimeout(() => r(null), STILL_TIMEOUT_MS))])
}

// Dekóduje obrázek s ohledem na otočení z EXIF. Vrací { source, width, height,
// close() }, nebo null (např. HEIC v Chrome).
export async function decodeImage(blob) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' })
      if (bmp && bmp.width && bmp.height) {
        return { source: bmp, width: bmp.width, height: bmp.height, close: () => { try { bmp.close() } catch { /* nic */ } } }
      }
    } catch { /* zkusíme <img> */ }
  }
  try {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = url })
    if (!img.naturalWidth || !img.naturalHeight) { URL.revokeObjectURL(url); return null }
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) }
  } catch { return null }
}

// Výřez zdroje (video / fotka) do JPEG: šířka nejvýš `maxW`, nikdy nezvětšujeme.
// Vrací { dataUrl, b64, sharp, blurry }.
export function renderCrop(source, rect, maxW = OUT_MAX_W, quality = OUT_QUALITY) {
  const { w, h } = fitWithin(rect.sw, rect.sh, maxW, true)
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const ctx = c.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, w, h)
  const sharp = computeSharpness(ctx, w, h)
  const blurry = blurCheck(c).blurry
  const dataUrl = c.toDataURL('image/jpeg', quality)
  return { dataUrl, b64: stripB64(dataUrl), sharp, blurry }
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = reject
    r.readAsDataURL(file)
  })
}

// Soubor z úložiště → { dataUrl, mime, blurry }.
//  • obrázek, který prohlížeč umí dekódovat a je moc velký (> 6 MB nebo delší
//    strana > 4000 px) nebo není JPEG / PNG / WebP → překódujeme do JPEG
//    (delší strana nejvýš 3000 px, kvalita 0,9), mime 'image/jpeg';
//  • jinak původní bajty + skutečný typ souboru (dřív se PNG / WebP uložil jako .jpg);
//  • nejde dekódovat → původní bajty bez mime, jako dřív.
export async function prepareUploadFile(file) {
  const dec = await decodeImage(file)
  if (!dec) return { dataUrl: await readFileAsDataUrl(file), mime: null, blurry: false }
  try {
    const blurry = blurCheck(dec.source).blurry
    const typeOk = FILE_OK_TYPES.includes(file.type)
    const needs = file.size > FILE_MAX_BYTES || Math.max(dec.width, dec.height) > FILE_MAX_SIDE || !typeOk
    if (needs) {
      try {
        const { w, h } = fitWithin(dec.width, dec.height, FILE_OUT_SIDE)
        const c = document.createElement('canvas')
        c.width = w; c.height = h
        const ctx = c.getContext('2d')
        ctx.fillStyle = '#fff' // průhledné PNG → bílé pozadí
        ctx.fillRect(0, 0, w, h)
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(dec.source, 0, 0, dec.width, dec.height, 0, 0, w, h)
        const dataUrl = c.toDataURL('image/jpeg', OUT_QUALITY)
        if (dataUrl && dataUrl.startsWith('data:image/jpeg')) return { dataUrl, mime: 'image/jpeg', blurry }
      } catch { /* překódování selhalo → původní soubor */ }
    }
    return { dataUrl: await readFileAsDataUrl(file), mime: typeOk ? file.type : null, blurry }
  } finally { dec.close() }
}
