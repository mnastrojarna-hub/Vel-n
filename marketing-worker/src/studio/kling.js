// Video: Kling AI (nové API, klíč v hlavičce Authorization). Jeden záběr = jedna úloha: anglické zadání +
// referenční obrázky postav (v zadání se na ně odkazuje @klíč). Napsáno podle dokumentace
// (https://kling.ai/document-api/llms.txt); odpovědi se čtou tolerantně, protože tvar se mezi verzemi liší.
import { http, sleep } from '../db.js'
import { env, UserError } from '../env.js'

const base = (studio) => String(studio.kling_base || 'https://api-singapore.klingai.com').replace(/\/+$/, '')
const headers = () => ({ Authorization: `Bearer ${env('KLING_API_KEY')}`, 'Content-Type': 'application/json' })
export const unitsPerSecond = (studio) => (String(studio.resolution || '1080p') === '720p' ? 1.0 : 1.5)

function fail(r, what) {
  const code = Number(r.data?.code) || 0
  const msg = r.data?.message || r.text || ''
  if (r.status === 401 || r.status === 403) throw new UserError('Kling odmítl přístupový klíč (KLING_API_KEY).')
  if (code === 1101 || code === 1102) throw new UserError('Na účtu Kling došel kredit — je potřeba dokoupit balíček.')
  if (code === 1301) throw new UserError(`Kling záběr odmítl kvůli pravidlům obsahu: ${msg}`)
  throw new Error(`Kling ${what}: HTTP ${r.status}${code ? ` kód ${code}` : ''} ${String(msg).slice(0, 200)}`)
}

/** Zadá výrobu záběru; vrátí id úlohy. Při plné frontě (kód 1303) čeká a zkouší znovu. */
export async function submitShot({ prompt, refs, seconds, tag }, studio) {
  if (!env('KLING_API_KEY')) throw new UserError('Chybí přístup ke Kling (KLING_API_KEY v GitHub Secrets).')
  const model = studio.kling_model || 'kling-4.0'
  const body = {
    contents: [{ type: 'prompt', text: prompt }, ...refs.map((r) => ({ type: 'refer_image', url: r.url, id: r.id }))],
    settings: { aspect_ratio: '9:16', resolution: studio.resolution || '1080p', duration: seconds, audio: 'native' },
    options: { external_task_id: tag, watermark_info: { enabled: false } },
  }
  for (let i = 0; i < 12; i++) {
    const r = await http(`${base(studio)}/omni-video/${model}`, { method: 'POST', headers: headers(), body: JSON.stringify(body) }, 60000)
    const id = r.data?.data?.id || r.data?.data?.task_id
    if (r.ok && id) return String(id)
    const busy = r.status === 429 || Number(r.data?.code) === 1303 || r.status >= 500 || r.status === 0
    if (!busy) fail(r, 'zadání záběru')
    await sleep(20000)
  }
  throw new Error('Kling je dlouhodobě zahlcený (fronta plná) — zkusí se později.')
}

/** Stav úloh: { id: {state: 'wait'|'done'|'failed', url?, units?, message?} } */
export async function pollTasks(ids, studio) {
  const out = {}
  for (let i = 0; i < ids.length; i += 20) {
    const part = ids.slice(i, i + 20)
    const r = await http(`${base(studio)}/tasks?task_ids=${part.map(encodeURIComponent).join(',')}`, { headers: headers() }, 60000)
    if (!r.ok) { if (r.status === 401 || r.status === 403) fail(r, 'stav úloh'); continue }
    const list = Array.isArray(r.data?.data) ? r.data.data : r.data?.data ? [r.data.data] : []
    for (const t of list) {
      const st = String(t.status || t.task_status || '')
      const id = String(t.id || t.task_id || '')
      if (/^succe/.test(st)) {
        const url = t.outputs?.find?.((o) => o.url)?.url || t.task_result?.videos?.[0]?.url
        const units = (t.billing || []).reduce((a, b) => a + (Number(b.amount) || 0), 0)
        out[id] = url ? { state: 'done', url, units } : { state: 'failed', message: 'hotovo, ale bez adresy videa' }
      } else if (st === 'failed') out[id] = { state: 'failed', message: t.message || t.task_status_msg || 'výroba selhala' }
      else out[id] = { state: 'wait' }
    }
  }
  return out
}

/**
 * Volitelné: synchronizace rtů podle hlasu (studio.lip_sync). Vrátí adresu upraveného videa, nebo null,
 * když v záběru není rozpoznaný obličej. Starší část API (/v1/…), stejné přihlášení.
 */
export async function lipSync({ videoUrl, audioUrl, seconds }, studio) {
  const f = await http(`${base(studio)}/v1/videos/identify-face`, { method: 'POST', headers: headers(), body: JSON.stringify({ video_url: videoUrl }) }, 120000)
  const face = f.data?.data?.face_data?.[0]
  if (!f.ok || !face) return null
  const ms = Math.round(seconds * 1000)
  const r = await http(`${base(studio)}/v1/videos/advanced-lip-sync`, { method: 'POST', headers: headers(), body: JSON.stringify({
    session_id: f.data.data.session_id,
    face_choose: [{ face_id: face.face_id, sound_file: audioUrl, sound_start_time: 0, sound_end_time: ms, sound_insert_time: 250,
      sound_volume: 1, original_audio_volume: 0 }],
  }) }, 60000)
  const id = r.data?.data?.task_id
  if (!r.ok || !id) return null
  for (let i = 0; i < 60; i++) {
    await sleep(10000)
    const p = await http(`${base(studio)}/v1/videos/advanced-lip-sync/${id}`, { headers: headers() }, 60000)
    const st = p.data?.data?.task_status
    if (st === 'succeed') return p.data.data.task_result?.videos?.[0]?.url || null
    if (st === 'failed') return null
  }
  return null
}
