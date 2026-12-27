// Hlášení chyb z appky → stručný text pro vývoj (tlačítko „Zkopírovat pro opravu“ v AppCrashReports).
// Stejné chyby se sloučí do skupin (typ + text bez čísel + první řádky stack trace), u každé skupiny počet,
// verze, platformy, obrazovky a jeden celý příklad s logem před pádem. Bez jmen a id uživatelů, e-maily skryté.
const mask = (s) => String(s ?? '')
  .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<e-mail>')
  .replace(/\+?\d[\d ]{8,}\d/g, '<číslo>')
const norm = (s) => mask(s).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<id>').replace(/\d+/g, '#').slice(0, 160)
const frames = (st) => String(st || '').split('\n').map((l) => l.trim()).filter((l) => /package:motogo|lib\//.test(l)).slice(0, 3).join(' | ')
const uniq = (list) => [...new Set(list.filter(Boolean))]
const cut = (s, n) => { const t = mask(s); return t.length > n ? `${t.slice(0, n)} …(zkráceno)` : t }

export function crashReportText(rows, maxChars = 60000) {
  const groups = new Map()
  for (const r of rows || []) {
    const key = `${r.error_type}|${norm(r.error_message)}|${frames(r.stack_trace)}`
    const g = groups.get(key) || { rows: [] }
    g.rows.push(r)
    groups.set(key, g)
  }
  const list = [...groups.values()].sort((a, b) => String(b.rows[0].created_at).localeCompare(String(a.rows[0].created_at)))
  const out = [`HLÁŠENÍ CHYB APLIKACE MotoGo24 — ${rows?.length || 0} hlášení, ${list.length} různých chyb (staženo ${new Date().toISOString().slice(0, 16)}Z)`]
  list.forEach((g, i) => {
    const r = g.rows[0], times = g.rows.map((x) => String(x.created_at)).sort()
    const part = [
      '', `=== ${i + 1}. ${r.error_type}: ${cut(r.error_message, 400)}`,
      `počet ${g.rows.length} · závažnost ${uniq(g.rows.map((x) => x.severity)).join(', ')} · platformy ${uniq(g.rows.map((x) => x.platform)).join(', ') || '?'} · verze ${uniq(g.rows.map((x) => x.app_version)).join(', ') || '?'}`,
      `obrazovky: ${uniq(g.rows.map((x) => x.screen || x.extra_data?.current_screen)).slice(0, 6).join(', ') || '—'} · akce: ${uniq(g.rows.map((x) => x.action)).slice(0, 4).join(', ') || '—'}`,
      `poprvé ${times[0]?.slice(0, 16)} · naposledy ${times[times.length - 1]?.slice(0, 16)}`,
      r.stack_trace ? `stack trace:\n${cut(r.stack_trace, 1800)}` : 'stack trace: —',
    ]
    const crumbs = Array.isArray(r.extra_data?.breadcrumbs) ? r.extra_data.breadcrumbs.slice(-15) : []
    if (crumbs.length) {
      part.push('log před pádem:')
      for (const b of crumbs) part.push(`  ${String(b.t || '').slice(11, 19)} ${b.cat || ''} ${b.action || ''}${b.detail ? ` · ${cut(b.detail, 160)}` : ''}${b.data ? ` ${cut(JSON.stringify(b.data), 200)}` : ''}`)
    }
    const extra = r.extra_data ? Object.fromEntries(Object.entries(r.extra_data).filter(([k]) => k !== 'breadcrumbs')) : null
    if (extra && Object.keys(extra).length) part.push(`kontext: ${cut(JSON.stringify(extra), 500)}`)
    const text = part.join('\n')
    if (out.join('\n').length + text.length <= maxChars) out.push(text)
    else if (!out.includes('\n(další chyby se nevešly — po opravě těchto je zkopírujte znovu)')) out.push('\n(další chyby se nevešly — po opravě těchto je zkopírujte znovu)')
  })
  return out.join('\n')
}

/** Zkopíruje text do schránky; když to prohlížeč nedovolí, stáhne ho jako soubor. Vrací 'copied' | 'file'. */
export async function deliverText(text, filename) {
  try { await navigator.clipboard.writeText(text); return 'copied' } catch { /* schránka nedostupná → soubor */ }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  a.download = filename
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  return 'file'
}
