// Ladění / obsluha: vrátí obrázky dílu ke kreslení a zařadí úlohu „images“ (vyřídí ji hned následující běh pracovníka).
//   node src/redo.js 1        → obrázky dílu č. 1, které neprošly kontrolou
//   node src/redo.js 1:3,5    → obrázky 3 a 5 dílu č. 1
//   node src/redo.js 1:all    → celý díl č. 1 znovu: nová výtvarná příprava a všechny obrázky (začátek, prostředek, konec)
//   node src/redo.js video:1        → celé video dílu č. 1 znovu ze schválených obrázků (nová verze; dosavadní klipy zůstávají v úložišti)
//   node src/redo.js video:1:google → totéž a video tohoto dílu od teď vyrábí Google (nebo „kling“) bez ohledu na nastavení studia
//   node src/redo.js voice:baba → „konkurz“ hlasů pro postavu (několik vysokých hlasů s ukázkou na výběr ve Velínu)
//   node src/redo.js voice:baba=<Voice ID> → nastaví hlas postavy podle Voice ID z ElevenLabs a zadá ukázku s větou postavy
//   node src/redo.js voices     → načte seznam hlasů knihovny ElevenLabs pro výběr ve Velínu (jazyk → muž / žena → hlas)
//   node src/redo.js ads         → stáhne stav kampaní (zkouška přístupu ke Google Ads / Skliku)
//   node src/redo.js ads:archive → záloha celé historie účtu Google Ads do neveřejného úložiště (jen čte)
//   node src/redo.js fb          → záloha podkladů z Facebooku: příspěvky a bannery reklam do neveřejného úložiště (jen čte)
//   node src/redo.js fb:build    → zkouška nanečisto: zakládání kampaní na Facebooku (přístup, měřicí kód, stránka; nic nezakládá)
//   node src/redo.js rez         → podklad k rozboru: rezervace a odkud na web přišly, do neveřejného úložiště (jen čte)
//   node src/redo.js conv        → zkouška nanečisto: hlášení zaplacených rezervací do Google Ads (nic nezakládá ani neposílá)
//   node src/redo.js build       → zkouška nanečisto: zakládání kampaní Google Ads na obecném vzorku (nic nezakládá)
//   node src/redo.js stav        → kontrola kampaní založených z Velínu: existují v Google Ads, jsou pozastavené, co obsahují (jen čte, jen počty)
//   node src/redo.js seed:update → předlohy seriálu z repozitáře přepíšou ty ve Velínu (staré znění se zazálohuje) a vyřadí se postavy, které už v seriálu nejsou
// Jde to ve schvalování obrázků i videa (hotové klipy vrácených záběrů přestávají platit). Nic neschvaluje
// a nic nezveřejňuje — díl se po kreslení vrátí majiteli ke schválení obrázků.
import { sb, must } from './db.js'

const [num, list] = String(process.argv[2] || '').split(':')
if (num === 'voices') {
  must(await sb.from('mkt_jobs').insert({ kind: 'voice', payload: { catalog: true, source: 'redo' } }), 'úloha')
  console.log('Načtení seznamu hlasů zařazeno.')
  process.exit(0)
}
if (num === 'voice' && String(list || '').includes('=')) {
  const [key, id] = list.split('=')
  if (!/^[A-Za-z0-9]{10,40}$/.test(id)) { console.log(`„${id}“ nevypadá jako Voice ID z ElevenLabs.`); process.exit(1) }
  const rows = must(await sb.from('mkt_assets').select('id, name').eq('kind', 'character').eq('key', key), 'postava')
  if (!rows.length) { console.log(`Postava „${key}“ v předlohách není.`); process.exit(1) }
  must(await sb.from('mkt_assets').update({ voice_id: id, updated_at: new Date().toISOString() }).eq('id', rows[0].id), 'uložení hlasu')
  must(await sb.from('mkt_jobs').insert({ kind: 'voice', payload: { key, sample: true, source: 'redo' } }), 'úloha')
  console.log(`${rows[0].name}: hlas ${id} nastaven, ukázka zařazena.`)
  process.exit(0)
}
if (num === 'voice') {
  must(await sb.from('mkt_jobs').insert({ kind: 'voice', payload: { key: list || 'baba', audition: true, source: 'redo' } }), 'úloha')
  console.log(`Konkurz hlasů pro postavu „${list || 'baba'}“ zařazen.`)
  process.exit(0)
}
if (num === 'ads') {
  const archive = list === 'archive'
  if (list && !archive) { console.log(`Neznámý příkaz „ads:${list}“ (ads nebo ads:archive).`); process.exit(1) }
  if (must(await sb.from('mkt_jobs').select('id').eq('kind', 'ads_sync').in('status', ['queued', 'running']), 'úlohy').length) { console.log('Stahování kampaní už běží nebo čeká ve frontě.'); process.exit(0) }
  must(await sb.from('mkt_jobs').insert({ kind: 'ads_sync', payload: archive ? { archive: true, source: 'redo' } : { trigger: 'manual', source: 'redo' } }), 'úloha')
  console.log(archive ? 'Záloha celé historie Google Ads zařazena.' : 'Stažení stavu kampaní zařazeno.')
  process.exit(0)
}
if (num === 'fb' && list === 'build') {
  must(await sb.from('mkt_jobs').insert({ kind: 'ads_sync', payload: { meta_build_test: true, source: 'redo' } }), 'úloha')
  console.log('Zkouška zakládání kampaní na Facebooku zařazena.')
  process.exit(0)
}
if (num === 'fb') {
  must(await sb.from('mkt_jobs').insert({ kind: 'ads_sync', payload: { meta_media: true, source: 'redo' } }), 'úloha')
  console.log('Záloha podkladů z Facebooku zařazena.')
  process.exit(0)
}
if (num === 'stav') {
  must(await sb.from('mkt_jobs').insert({ kind: 'ads_sync', payload: { builds_check: true, source: 'redo' } }), 'úloha')
  console.log('Kontrola založených kampaní zařazena.')
  process.exit(0)
}
if (num === 'build') {
  must(await sb.from('mkt_jobs').insert({ kind: 'ads_sync', payload: { build_test: true, source: 'redo' } }), 'úloha')
  console.log('Zkouška zakládání kampaní zařazena.')
  process.exit(0)
}
if (num === 'rez') {
  must(await sb.from('mkt_jobs').insert({ kind: 'measure', payload: { sources_export: true, source: 'redo' } }), 'úloha')
  console.log('Podklad „rezervace a jejich zdroj“ zařazen.')
  process.exit(0)
}
if (num === 'conv') {
  must(await sb.from('mkt_jobs').insert({ kind: 'measure', payload: { conversions_test: true, source: 'redo' } }), 'úloha')
  console.log('Zkouška hlášení rezervací Googlu zařazena.')
  process.exit(0)
}
if (num === 'seed') {
  must(await sb.from('mkt_jobs').insert({ kind: 'seed', payload: { update: list === 'update', source: 'redo' } }), 'úloha')
  console.log(`Nahrání předloh zařazeno${list === 'update' ? ' (texty z repozitáře přepíšou ty ve Velínu)' : ''}.`)
  process.exit(0)
}
if (num === 'video') {
  const [, n, provider] = String(process.argv[2]).split(':')
  if (provider && !['google', 'kling'].includes(provider)) { console.log(`Neznámý výrobce videa „${provider}“ (google nebo kling).`); process.exit(1) }
  const e = must(await sb.from('mkt_episodes').select('id, number, title, status, version, images_approved_at, script').eq('number', Number(n)).order('created_at', { ascending: false }).limit(1), 'díl')[0]
  if (!e) { console.log(`Díl č. ${n} neexistuje.`); process.exit(1) }
  if (!e.images_approved_at || !['failed', 'video_review'].includes(e.status)) { console.log(`Díl ${e.number} je ve stavu „${e.status}“ — video jde znovu vyrobit jen se schválenými obrázky, po chybě výroby nebo ve schvalování videa.`); process.exit(1) }
  if (must(await sb.from('mkt_jobs').select('id').eq('episode_id', e.id).in('status', ['queued', 'running']), 'úlohy').length) { console.log('Na dílu se už pracuje.'); process.exit(1) }
  must(await sb.from('mkt_episode_shots').update({ status: 'redo', redo_note: null, task_id: null, attempts: 0, error: null }).eq('episode_id', e.id), 'záběry')
  // volba výrobce se zapíše k dílu — platí i pro „Zkusit znovu“ a pozdější přetočení záběrů
  must(await sb.from('mkt_episodes').update({ status: 'producing', version: e.version + 1, error: null, updated_at: new Date().toISOString(), ...(provider ? { script: { ...e.script, video_provider: provider } } : {}) }).eq('id', e.id).eq('status', e.status), 'díl')
  must(await sb.from('mkt_jobs').insert({ kind: 'reshoot', episode_id: e.id, payload: { source: 'redo' } }), 'úloha')
  console.log(`Díl ${e.number} „${e.title}“: celé video se vyrobí znovu ze schválených obrázků${provider ? ` (tento díl od teď vyrábí ${provider === 'google' ? 'Google' : 'Kling'})` : ''}.`)
  process.exit(0)
}
const ep = must(await sb.from('mkt_episodes').select('id, number, title, status, version').eq('number', Number(num)).order('created_at', { ascending: false }).limit(1), 'díl')[0]
if (!ep) { console.log(`Díl č. ${num} neexistuje.`); process.exit(0) }
if (!['images_review', 'video_review'].includes(ep.status)) { console.log(`Díl ${ep.number} je ve stavu „${ep.status}“ — obrázky jdou vrátit jen ve schvalování obrázků nebo videa.`); process.exit(0) }
const busy = must(await sb.from('mkt_jobs').select('id').eq('episode_id', ep.id).in('status', ['queued', 'running']), 'úlohy')
if (busy.length) { console.log('Na dílu se už pracuje.'); process.exit(0) }
const shots = must(await sb.from('mkt_episode_shots').select('id, idx, meta, clip_path').eq('episode_id', ep.id).order('idx'), 'záběry')
const fresh = list === 'all'
const want = list && !fresh ? new Set(list.split(',').map(Number)) : null
const failed = (s) => s.meta?.image_check?.ok === false || ['mid', 'end'].some((at) => s.meta?.frames?.[at]?.check?.ok === false)   // začátek, prostředek nebo konec
const pick = shots.filter((s) => fresh || (want ? want.has(s.idx) : failed(s)))
if (!pick.length) { console.log('Žádný obrázek k překreslení.'); process.exit(0) }
must(await sb.from('mkt_episode_shots').update({ image_status: 'redo', image_note: null, image_error: null, image_task_id: null }).in('id', pick.map((s) => s.id)), 'záběry')
const filmed = pick.filter((s) => s.clip_path).map((s) => s.id)
if (filmed.length) must(await sb.from('mkt_episode_shots').update({ status: 'redo', redo_note: null }).in('id', filmed), 'klipy')
must(await sb.from('mkt_episodes').update({ status: 'drawing', version: ep.version + 1, images_approved_at: null, error: null, updated_at: new Date().toISOString() }).eq('id', ep.id).eq('status', ep.status), 'díl')
must(await sb.from('mkt_jobs').insert({ kind: 'images', episode_id: ep.id, payload: { source: 'redo', ...(fresh ? { fresh: true } : {}) } }), 'úloha')
console.log(`Díl ${ep.number} „${ep.title}“: ke kreslení vráceny obrázky ${pick.map((s) => s.idx).join(', ')}${fresh ? ' (všechno znovu)' : ''}.`)
