// Úloha „seed“: nahraje předlohy z repozitáře do Velínu — texty (bible, děj) do mkt_docs a referenční
// obrázky do úložiště marketing/reference/. Existující texty NEPŘEPISUJE (ve Velínu se upravují dál),
// obrázky nahraje jen ty, které v úložišti chybí. Bezpečné spouštět opakovaně.
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sb, must, upload } from './db.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SEED = path.join(HERE, '..', 'seed')
const DOCS = [
  ['BIBLE-1-postava.md', 'bible', 'bible-postava', 'Bible postavy — kdo je Baba Babu', 10],
  ['BIBLE-2-projev.md', 'language', 'bible-projev', 'Bible postavy — jak mluví, humor', 20],
  ['DEJ-1-svet.md', 'storyline', 'dej-svet', 'Děj — svět, obsazení, běžící vtipy', 30],
  ['DEJ-2-rady.md', 'season', 'dej-rady', 'Děj — fáze a náměty dílů', 40],
]

export async function seed() {
  const series = must(await sb.from('mkt_series').select('id').eq('slug', 'baba-nab').maybeSingle(), 'seriál')
  if (!series) throw new Error('Seriál baba-nab v databázi chybí (SQL 20261226g).')

  let docs = 0
  for (const [file, kind, slug, title, sort] of DOCS) {
    const body = await fs.readFile(path.join(SEED, 'docs', file), 'utf8')
    const { data } = await sb.from('mkt_docs').select('id').eq('series_id', series.id).eq('slug', slug).maybeSingle()
    if (data) continue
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
  return { result: { docs_added: docs, images_uploaded: images } }
}
