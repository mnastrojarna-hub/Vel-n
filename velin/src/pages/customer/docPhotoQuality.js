// Čistá matematika kolem kvality fotky dokladu (bez Reactu; DOM jen v blurCheck).
// Kontrola rozmazání je STEJNÝ algoritmus jako v mobilní appce a na webu —
// při změně upravit všude najednou.

export const BLUR_WIDTH = 640 // šířka, na kterou se obrázek před měřením překreslí
export const BLUR_MIN_CONTRAST = 36 // S: pod tím je obraz skoro jednobarevný → neposuzujeme
export const BLUR_MIN_SCORE = 4 // skóre pod tím = rozmazané

// Měření nad pixely { data (RGBA), width, height }:
//   šedá = 0,299 R + 0,587 G + 0,114 B
//   pro všechny vnitřní pixely lap = |4·střed − vlevo − vpravo − nahoře − dole|
//   V = průměr(lap²) − průměr(lap)²,  S = rozptyl šedé přes tytéž pixely
//   skóre = 100 · V / max(S, 1);  rozmazané = S ≥ 36 a skóre < 4
export function blurStats(img) {
  const none = { score: 0, contrast: 0, blurry: false }
  const w = img && img.width, h = img && img.height, data = img && img.data
  if (!data || !(w >= 3) || !(h >= 3)) return none
  const gray = new Float64Array(w * h)
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]
  }
  let sumL = 0, sumL2 = 0, sumG = 0, sumG2 = 0, n = 0
  for (let y = 1; y < h - 1; y++) {
    const row = y * w
    for (let x = 1; x < w - 1; x++) {
      const i = row + x
      const c = gray[i]
      const lap = Math.abs(4 * c - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w])
      sumL += lap; sumL2 += lap * lap
      sumG += c; sumG2 += c * c
      n++
    }
  }
  if (!n) return none
  const mL = sumL / n, mG = sumG / n
  const V = sumL2 / n - mL * mL
  const S = sumG2 / n - mG * mG
  const score = 100 * V / Math.max(S, 1)
  return { score, contrast: S, blurry: S >= BLUR_MIN_CONTRAST && score < BLUR_MIN_SCORE }
}

function sourceSize(src) {
  return {
    w: src.videoWidth || src.naturalWidth || src.width || 0,
    h: src.videoHeight || src.naturalHeight || src.height || 0,
  }
}

// Překreslí obrázek / canvas na šířku 640 px (výška úměrně) a změří ho.
// Nikdy nevyhazuje — při chybě vrátí „není rozmazané“ (kontrola nesmí nic blokovat).
export function blurCheck(src) {
  try {
    const { w, h } = sourceSize(src)
    if (!w || !h) return blurStats(null)
    const cw = BLUR_WIDTH
    const ch = Math.max(1, Math.round(BLUR_WIDTH * h / w))
    const c = document.createElement('canvas')
    c.width = cw; c.height = ch
    const ctx = c.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(src, 0, 0, w, h, 0, 0, cw, ch)
    return blurStats(ctx.getImageData(0, 0, cw, ch))
  } catch { return blurStats(null) }
}

export function blurScore(src) { return blurCheck(src).score }

// Hodí se plná fotka (takePhoto) místo snímku z videa? Jen když má stejnou
// orientaci jako video a není menší než snímek videa.
export function photoMatchesVideo(pw, ph, vw, vh) {
  if (!(pw > 0 && ph > 0 && vw > 0 && vh > 0)) return false
  if ((pw >= ph) !== (vw >= vh)) return false
  return pw >= vw && ph >= vh
}

// Přepočet výřezu ze souřadnic videa do plné fotky. Předpoklad: video je
// vystředěný výřez fotky (jiný poměr stran → ořez po stranách / nahoře a dole).
// Výřez se o `pad` (4 %) na každé straně zvětší a ořízne na rozměr fotky.
export function mapVideoRectToPhoto(rect, vw, vh, pw, ph, pad = 0.04) {
  // Video = vystředěný výřez fotky (fotka mívá širší záběr) → menší z poměrů.
  const scale = Math.min(pw / vw, ph / vh)
  const offX = (pw - vw * scale) / 2
  const offY = (ph - vh * scale) / 2
  let sx = rect.sx * scale + offX
  let sy = rect.sy * scale + offY
  let sw = rect.sw * scale
  let sh = rect.sh * scale
  sx -= sw * pad; sy -= sh * pad
  sw *= 1 + 2 * pad; sh *= 1 + 2 * pad
  const x0 = Math.max(0, sx), y0 = Math.max(0, sy)
  const x1 = Math.min(pw, sx + sw), y1 = Math.min(ph, sy + sh)
  return { sx: x0, sy: y0, sw: Math.max(0, x1 - x0), sh: Math.max(0, y1 - y0) }
}

// Cílová velikost: nejdelší / zvolená strana nejvýš `max`, nikdy nezvětšovat.
export function fitWithin(w, h, max, byWidth = false) {
  const ref = byWidth ? w : Math.max(w, h)
  const scale = ref > 0 ? Math.min(1, max / ref) : 1
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)), scale }
}
