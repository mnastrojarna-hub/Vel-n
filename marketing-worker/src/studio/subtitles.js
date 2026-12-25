// Titulky: slova s časy → krátké řádky (čitelné na výšku) → SRT (ke stažení) a ASS (vypálení do obrazu).

/** Slova [{text,start,end}] (časy od začátku videa) → titulky [{start,end,text}]. */
export function cuesFromWords(words, { maxChars = 24, maxGap = 0.55, minDur = 0.7 } = {}) {
  const cues = []
  let cur = null
  for (const w of words) {
    const fits = cur && (cur.text.length + 1 + w.text.length) <= maxChars && (w.start - cur.end) <= maxGap
    if (fits) { cur.text += ` ${w.text}`; cur.end = w.end } else {
      if (cur) cues.push(cur)
      cur = { start: w.start, end: w.end, text: w.text }
    }
    if (/[.!?…]$/.test(w.text)) { cues.push(cur); cur = null }
  }
  if (cur) cues.push(cur)
  // krátký titulek podržet aspoň minDur, ale nepřekrýt následující
  for (let i = 0; i < cues.length; i++) {
    const next = cues[i + 1]?.start ?? Infinity
    cues[i].end = Math.min(Math.max(cues[i].end, cues[i].start + minDur), next - 0.02)
    if (cues[i].end <= cues[i].start) cues[i].end = cues[i].start + 0.1
  }
  return cues
}

const pad = (n, l = 2) => String(Math.floor(n)).padStart(l, '0')
const srtTime = (t) => `${pad(t / 3600)}:${pad((t % 3600) / 60)}:${pad(t % 60)},${pad(Math.round((t % 1) * 1000) % 1000, 3)}`
const assTime = (t) => `${Math.floor(t / 3600)}:${pad((t % 3600) / 60)}:${pad(t % 60)}.${pad(Math.round((t % 1) * 100) % 100)}`

export const toSrt = (cues) => cues.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`).join('\n')

/** ASS pro video 1080×1920: velké tučné bílé písmo s černým obrysem, ve spodní třetině. */
export function toAss(cues, { width = 1080, height = 1920, font = 'DejaVu Sans', size = 74 } = {}) {
  const head = `[Script Info]
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${font},${size},&H00FFFFFF,&H000000FF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,5,2,2,70,70,${Math.round(height * 0.2)},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`
  const esc = (t) => t.replace(/\\/g, '').replace(/[{}]/g, '').replace(/\n/g, '\\N')
  return head + cues.map((c) => `Dialogue: 0,${assTime(c.start)},${assTime(c.end)},Default,,0,0,0,,${esc(c.text)}`).join('\n') + '\n'
}
