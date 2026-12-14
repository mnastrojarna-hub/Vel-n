// Přegeneruje výchozí texty webu pro Velín → CMS → Texty webu (stránky Předplatné a Platba kryptoměnou)
// z českých jazykových souborů webu. Spustit z adresáře velin/ po každé změně těchto souborů:
//   node scripts/gen-web-texts-sub.mjs
// Výstup: src/pages/cms/webTextsSub*Data.js + webTextsCryptoPayData.js (pole [klíč, český text]).
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const LANG = join(here, '..', '..', 'motogo-web-php', 'lang')
const OUT = join(here, '..', 'src', 'pages', 'cms')
const FILES = [
  ['subscription/cs/page.php', 'webTextsSubPageData.js'],
  ['subscription/cs/ui.php', 'webTextsSubUiData.js'],
  ['subscription/cs/ui-buttons.php', 'webTextsSubButtonsData.js'],
  ['subscription/cs/ui-flows.php', 'webTextsSubFlowsData.js'],
  ['cryptopay/cs.php', 'webTextsCryptoPayData.js'],
]
const ROW = /'((?:sub|cryptopay)\.[^']+)'\s*=>\s*'((?:[^'\\]|\\.)*)'/gs

for (const [src, out] of FILES) {
  const php = readFileSync(join(LANG, src), 'utf8')
  const rows = [...php.matchAll(ROW)].map(m => [m[1], m[2].replace(/\\(['\\])/g, '$1')])
  if (!rows.length) throw new Error('Žádné klíče v ' + src)
  const body = rows.map(([k, v]) => `  [${JSON.stringify(k)}, ${JSON.stringify(v)}],`).join('\n')
  writeFileSync(join(OUT, out),
    `// GENEROVÁNO skriptem velin/scripts/gen-web-texts-sub.mjs z motogo-web-php/lang/${src} — neupravovat ručně.\n` +
    `// [klíč textu na webu, český výchozí text]; ve Velínu se ukládá jako cms_variables.key = 'web.layout.' + klíč.\n` +
    `export default [\n${body}\n]\n`)
  console.log(out, rows.length)
}
