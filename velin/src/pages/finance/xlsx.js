// Malý zápis tabulky do souboru .xlsx (bez knihovny): jeden list, záhlaví + řádky, čísla jako čísla.
// Export ve Financích dřív volal serverovou funkci s jinými parametry, než zná, a nikdy nic nestáhl.
const enc = new TextEncoder()
const esc = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const le = (n, v) => Array.from({ length: n }, (_, i) => (v >>> (8 * i)) & 255)

/** ZIP bez komprese: [[název, text], …] → Uint8Array. */
function zip(files) {
  const parts = [], central = []
  let at = 0
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text)
    const meta = [...le(2, 20), ...le(2, 0x0800), ...le(2, 0), ...le(2, 0), ...le(2, 0x21), ...le(4, crc32(d)), ...le(4, d.length), ...le(4, d.length), ...le(2, n.length), ...le(2, 0)]
    parts.push(Uint8Array.from([0x50, 0x4b, 3, 4, ...meta]), n, d)
    central.push(Uint8Array.from([0x50, 0x4b, 1, 2, ...le(2, 20), ...meta, ...le(2, 0), ...le(2, 0), ...le(2, 0), ...le(4, 0), ...le(4, at)]), n)
    at += 30 + n.length + d.length
  }
  const size = central.reduce((s, c) => s + c.length, 0)
  return new Blob([...parts, ...central, Uint8Array.from([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...le(2, files.length), ...le(2, files.length), ...le(4, size), ...le(4, at), 0, 0])],
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
/** `columns` = [{ key, label, format? }] jako u exportToCsv. */
export function xlsxBlob(columns, rows) {
  const cell = (v) => (typeof v === 'number' && Number.isFinite(v) ? `<c><v>${v}</v></c>` : `<c t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`)
  const line = (vals) => `<row>${vals.map(cell).join('')}</row>`
  const sheet = `${X}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${line(columns.map(c => c.label))}${rows.map(r => line(columns.map(c => (c.format ? c.format(r[c.key], r) : r[c.key]) ?? ''))).join('')}</sheetData></worksheet>`
  return zip([
    ['[Content_Types].xml', `${X}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><sheets><sheet name="List1" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`],
    ['xl/worksheets/sheet1.xml', sheet],
  ])
}

export function exportToXlsx(filename, columns, rows) {
  const url = URL.createObjectURL(xlsxBlob(columns, rows)), a = document.createElement('a')
  a.href = url; a.download = `${filename}.xlsx`; a.click()
  URL.revokeObjectURL(url)
}
