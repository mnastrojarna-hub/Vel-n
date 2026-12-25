// Výpis dílu do protokolu běhu (jen k ladění, nic nemění): scénář, záběry, zadání obrázků, cesty k souborům,
// předlohy a poslední úlohy. Spouští se ručně: Actions → „Marketing — pracovník“ → Run workflow → report = číslo
// dílu (nebo „last“). Protokol běhu je u veřejného repozitáře veřejný — vypisuje se jen obsah seriálu.
import { sb, must, publicUrl } from './db.js'

const which = process.argv[2] || 'last'
const q = sb.from('mkt_episodes').select('*').order('created_at', { ascending: false }).limit(1)
const ep = must(await (/^\d+$/.test(which) ? q.eq('number', Number(which)) : q.not('number', 'is', null)), 'díl')[0]
if (!ep) { console.log('Žádný díl.'); process.exit(0) }
const out = (label, v) => console.log(`${label}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
const { script, check_report: check, captions, ...head } = ep
out('DÍL', head)
out('KONTROLA SCÉNÁŘE', check)
const series = must(await sb.from('mkt_series').select('*').eq('id', ep.series_id).single(), 'seriál')
out('STYL', { style: series.style_prompt, avoid: series.negative_prompt })
for (const s of must(await sb.from('mkt_episode_shots').select('*').eq('episode_id', ep.id).order('idx'), 'záběry')) {
  out(`ZÁBĚR ${s.idx}`, { ...s, image_url: s.image_path ? publicUrl(s.image_path) : null, clip_url: s.clip_path ? publicUrl(s.clip_path) : null })
}
for (const a of must(await sb.from('mkt_assets').select('key, kind, name, prompt, images, primary_image, voice_id, active').eq('series_id', ep.series_id), 'předlohy')) {
  out(`PŘEDLOHA ${a.key}`, { ...a, urls: (a.images || []).map((p) => publicUrl(p.path || p)) })
}
for (const j of must(await sb.from('mkt_jobs').select('kind, status, attempts, error, result, cost_czk, created_at, finished_at').eq('episode_id', ep.id).order('created_at'), 'úlohy')) out('ÚLOHA', j)
out('NASTAVENÍ', must(await sb.from('mkt_settings').select('value').eq('key', 'studio').single(), 'nastavení').value)
