// Úloha „seed“: nahraje předlohy z repozitáře do Velínu — texty (bible, děj) do mkt_docs a referenční
// obrázky do úložiště marketing/reference/. Existující texty NEPŘEPISUJE (ve Velínu se upravují dál),
// obrázky nahraje jen ty, které v úložišti chybí. Bezpečné spouštět opakovaně.
// S payload.update (obsluha po změně koncepce seriálu, `node src/redo.js seed:update`) texty z repozitáře
// PŘEPÍŠE — dosavadní znění předtím uloží do úložiště marketing/backup/docs/ — a postavy ze seznamu RETIRED
// vyřadí z obsazení (active=false; rozepsané díly s nimi dál počítají, scenárista je už nedostane).
// Vždy také doplní trvalá pravidla majitele pro správce kampaní (seed/ads/pravidla.md), která ve Velínu chybí.
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sb, must, upload } from './db.js'
import { seedRules } from './ads/rulesSeed.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SEED = path.join(HERE, '..', 'seed')
const DOCS = [
  ['BIBLE-1-postava.md', 'bible', 'bible-postava', 'Bible postavy — kdo je Baba Babu', 10],
  ['BIBLE-2-projev.md', 'language', 'bible-projev', 'Bible postavy — jak mluví, humor', 20],
  ['DEJ-1-svet.md', 'storyline', 'dej-svet', 'Děj — svět, obsazení, běžící vtipy', 30],
  ['DEJ-2-rady.md', 'season', 'dej-rady', 'Děj — fáze a náměty dílů', 40],
]

// majitel 2026-12-26: rodina v seriálu není — skeče jsou Baba, moped a nejvýš jeden host
const RETIRED = ['rany', 'dcera', 'nejmladsi', 'syn_brasna', 'syn_prak', 'syn_vesta', 'syn_zeleny', 'rodina']

export async function seed(job) {
  const update = job?.payload?.update === true
  const series = must(await sb.from('mkt_series').select('id').eq('slug', 'baba-nab').maybeSingle(), 'seriál')
  if (!series) throw new Error('Seriál baba-nab v databázi chybí (SQL 20261226g).')

  let docs = 0, updated = 0
  for (const [file, kind, slug, title, sort] of DOCS) {
    const body = await fs.readFile(path.join(SEED, 'docs', file), 'utf8')
    const { data } = await sb.from('mkt_docs').select('id, body').eq('series_id', series.id).eq('slug', slug).maybeSingle()
    if (data) {
      if (!update || data.body.trim() === body.trim()) continue
      await upload(`backup/docs/${slug}-${new Date().toISOString().replace(/[:.]/g, '-')}.md`, Buffer.from(data.body, 'utf8'), 'text/markdown; charset=utf-8')
      must(await sb.from('mkt_docs').update({ body, title, updated_at: new Date().toISOString() }).eq('id', data.id), `text ${slug}`)
      updated++
      continue
    }
    must(await sb.from('mkt_docs').insert({ series_id: series.id, kind, slug, title, body, sort }), `text ${slug}`)
    docs++
  }

  const have = new Set((must(await sb.storage.from('marketing').list('reference', { limit: 200 }), 'výpis obrázků') || []).map((f) => f.name))
  let images = 0
  for (const name of (await fs.readdir(path.join(SEED, 'reference'))).filter((n) => /\.(png|jpe?g|webp)$/i.test(n)).sort()) {
    if (have.has(name)) continue
    const type = /\.png$/i.test(name) ? 'image/png' : /\.webp$/i.test(name) ? 'image/webp' : 'image/jpeg'
    await upload(`reference/${name}`, await fs.readFile(path.join(SEED, 'reference', name)), type)
    images++
  }
  let retired = 0
  if (update) {
    retired = (must(await sb.from('mkt_assets').update({ active: false, updated_at: new Date().toISOString() }).eq('series_id', series.id).eq('active', true).in('key', RETIRED).select('key'), 'vyřazení postav') || []).length
  }
  const rules = await seedRules(sb, must, path.join(SEED, 'ads', 'pravidla.md'))
  return { result: { docs_added: docs, images_uploaded: images, rules_added: rules, ...(update ? { docs_updated: updated, cast_retired: retired } : {}) } }
}
