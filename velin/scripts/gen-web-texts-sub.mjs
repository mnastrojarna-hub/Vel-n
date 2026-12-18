// Přegeneruje výchozí texty webu pro Velín → CMS → Texty webu (skupiny „Předplatné“ a „Krypto platby“)
// z českých jazykových souborů webu. Spustit z adresáře velin/ po každé změně těchto souborů:
//   node scripts/gen-web-texts-sub.mjs
// Výstup: src/pages/cms/webTextsSubData.js (rejstřík) + webTextsSubData_<zdroj><n>.js (pole [klíč, český text],
// každý soubor nejvýš ~9 kB kvůli limitu velikosti souboru v repu). Staré výstupy téhož vzoru smaže.
import { readFileSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const LANG = join(here, '..', '..', 'motogo-web-php', 'lang')
const OUT = join(here, '..', 'src', 'pages', 'cms')
const MAX = 9000
// [zdroj, název exportu]; pořadí předplatného = pořadí, v jakém je načítá web (pozdější soubor přebíjí dřívější)
const FILES = [
  ['subscription/cs/p13.php', 'P13'],
  ['subscription/cs/page.php', 'PAGE'],
  ['subscription/cs/ui-buttons.php', 'BUTTONS'],
  ['subscription/cs/ui-flows.php', 'FLOWS'],
  ['subscription/cs/ui.php', 'UI'],
  ['subscription/cs/card.php', 'CARD'],
  ['subscription/cs/codes.php', 'CODES'],
  ['subscription/cs/why.php', 'WHY'],
  ['subscription/cs/codes2.php', 'CODES2'],
  ['subscription/cs/facts.php', 'FACTS'],
  ['subscription/cs/offer.php', 'OFFER'],
  ['subscription/cs/discount.php', 'DISCOUNT'],
  ['subscription/cs/identity.php', 'IDENTITY'],
  ['subscription/cs/company.php', 'COMPANY'],
  ['cryptopay/cs.php', 'CRYPTO'],
]
const ROW = /'((?:sub|cryptopay)\.[^']+)'\s*=>\s*'((?:[^'\\]|\\.)*)'/gs

for (const f of readdirSync(OUT)) if (/^webTextsSubData(_\w+)?\.js$/.test(f)) unlinkSync(join(OUT, f))
const seen = new Map()
const index = []
let total = 0
for (const [src, name] of FILES) {
  const php = readFileSync(join(LANG, src), 'utf8')
  const rows = [...php.matchAll(ROW)].map(m => [m[1], m[2].replace(/\\(['\\])/g, '$1')])
  const declared = (php.match(/=>/g) || []).length // každá šipka = jeden klíč (soubory nemají vnořená pole)
  if (!rows.length || rows.length !== declared) throw new Error(`${src}: načteno ${rows.length} z ${declared} klíčů`)
  for (const [k] of rows) { if (seen.has(k)) throw new Error(`Klíč ${k} je v ${seen.get(k)} i v ${src}`); seen.set(k, src) }
  const parts = [[]]
  let size = 0
  for (const r of rows) {
    const line = `  [${JSON.stringify(r[0])}, ${JSON.stringify(r[1])}],`
    if (size + line.length > MAX && parts[parts.length - 1].length) { parts.push([]); size = 0 }
    parts[parts.length - 1].push(line); size += line.length + 1
  }
  const ids = parts.map((lines, i) => {
    const id = `${name}${parts.length > 1 ? i + 1 : ''}`
    writeFileSync(join(OUT, `webTextsSubData_${id}.js`),
      `// GENEROVÁNO skriptem velin/scripts/gen-web-texts-sub.mjs z motogo-web-php/lang/${src} — neupravovat ručně.\n` +
      `// [klíč textu na webu, český výchozí text]; ve Velínu se ukládá jako cms_variables.key = 'web.layout.' + klíč.\n` +
      `export default [\n${lines.join('\n')}\n]\n`)
    return id
  })
  index.push({ name, ids, count: rows.length, src })
  total += rows.length
  console.log(src, rows.length, `(${parts.length} soubor${parts.length > 1 ? 'y' : ''})`)
}
writeFileSync(join(OUT, 'webTextsSubData.js'),
  `// GENEROVÁNO skriptem velin/scripts/gen-web-texts-sub.mjs — neupravovat ručně. Celkem ${total} klíčů.\n` +
  index.flatMap(x => x.ids.map(id => `import d${id} from './webTextsSubData_${id}'`)).join('\n') + '\n\n' +
  index.map(x => `/** ${x.src} — ${x.count} klíčů */\nexport const ${x.name} = [${x.ids.map(id => `...d${id}`).join(', ')}]`).join('\n') + '\n')
console.log('celkem', total)
