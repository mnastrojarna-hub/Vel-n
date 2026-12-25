// Ladění / obsluha: vrátí obrázky dílu ke kreslení a zařadí úlohu „images“ (vyřídí ji hned následující běh pracovníka).
//   node src/redo.js 1        → obrázky dílu č. 1, které neprošly kontrolou
//   node src/redo.js 1:3,5    → obrázky 3 a 5 dílu č. 1
// Nic neschvaluje a nic nezveřejňuje — díl se po kreslení vrátí majiteli ke schválení obrázků.
import { sb, must } from './db.js'

const [num, list] = String(process.argv[2] || '').split(':')
const ep = must(await sb.from('mkt_episodes').select('id, number, title, status, version').eq('number', Number(num)).order('created_at', { ascending: false }).limit(1), 'díl')[0]
if (!ep) { console.log(`Díl č. ${num} neexistuje.`); process.exit(0) }
if (ep.status !== 'images_review') { console.log(`Díl ${ep.number} je ve stavu „${ep.status}“ — obrázky jdou vrátit jen ve schvalování obrázků.`); process.exit(0) }
const busy = must(await sb.from('mkt_jobs').select('id').eq('episode_id', ep.id).in('status', ['queued', 'running']), 'úlohy')
if (busy.length) { console.log('Na dílu se už pracuje.'); process.exit(0) }
const shots = must(await sb.from('mkt_episode_shots').select('id, idx, meta').eq('episode_id', ep.id).order('idx'), 'záběry')
const want = list ? new Set(list.split(',').map(Number)) : null
const pick = shots.filter((s) => (want ? want.has(s.idx) : s.meta?.image_check?.ok === false))
if (!pick.length) { console.log('Žádný obrázek k překreslení.'); process.exit(0) }
must(await sb.from('mkt_episode_shots').update({ image_status: 'redo', image_note: null, image_error: null, image_task_id: null }).in('id', pick.map((s) => s.id)), 'záběry')
must(await sb.from('mkt_episodes').update({ status: 'drawing', version: ep.version + 1, error: null, updated_at: new Date().toISOString() }).eq('id', ep.id).eq('status', 'images_review'), 'díl')
must(await sb.from('mkt_jobs').insert({ kind: 'images', episode_id: ep.id, payload: { source: 'redo' } }), 'úloha')
console.log(`Díl ${ep.number} „${ep.title}“: ke kreslení vráceny obrázky ${pick.map((s) => s.idx).join(', ')}.`)
