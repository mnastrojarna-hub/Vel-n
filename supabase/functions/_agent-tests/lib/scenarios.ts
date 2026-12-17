// Načtení scénářů (scenarios/*.json), knihovny faktů (checks/facts*.json) a matice (matrix.json);
// rozbalení na „případy“ = scénář (× varianta) × kanál × profil přepínačů.
import { HARNESS_DIR } from './config.ts'

export type Check = string | { re: string; desc?: string; turn?: number; neutral?: boolean }
export type Overlay = { must?: Check[]; must_not?: Check[]; tools?: string[]; no_tools?: string[]; numbers?: string; sos?: boolean }
export type Turn = string | { text: string; image?: string }
export interface Scenario extends Overlay {
  id: string; persona?: string; title?: string
  ch?: string[]; flags?: string[]; ctx?: string; page?: string; lang?: string; client?: Record<string, unknown>
  turns: Turn[]; db?: string[]
  by_ch?: Record<string, Overlay>; by_flags?: Record<string, Overlay>
  sev?: 'blocker' | 'major' | 'minor'; src?: string; needs_owner?: boolean | string; note?: string
  variants?: Array<Partial<Scenario> & { id: string }>
  fake?: { tools?: Array<{ name: string; input?: Record<string, unknown> }>; reply?: string }
  /** jen pro offline zkoušku (--smoke); do skutečného běhu ani do --dump se nebere */
  smoke_only?: boolean
}
export interface Fact { re: string; desc: string; src?: string; neutral?: boolean; needs_owner?: boolean | string }
export interface Channel { agent: 'web' | 'app'; source: string; body?: Record<string, unknown>; desc?: string }
export interface Matrix {
  channels: Record<string, Channel>
  flags: Record<string, { desc: string; sql: string[] }>
  overrides: Record<string, { desc: string; sql: string[]; src?: string }>
  pages: Record<string, Record<string, unknown>>
  tool_groups?: Record<string, string>
}
export interface Case {
  caseId: string; scenarioId: string; variant: string | null; category: string; categoryTitle: string
  channel: string; agent: 'web' | 'app'; flags: string; db: string[]; groupKey: string
  persona: string; lang: string; ctx: string; page: string | null; client: Record<string, unknown>
  turns: Turn[]; must: Check[]; must_not: Check[]; tools: string[]; no_tools: string[]
  numbers: 'strict' | 'warn' | 'off'; sos: boolean | null
  sev: 'blocker' | 'major' | 'minor'; src: string; needs_owner: boolean | string; note: string
  fake: Scenario['fake'] | null
  smokeOnly: boolean
}

const readJson = async (p: string) => JSON.parse(await Deno.readTextFile(p))
async function list(dir: string, re: RegExp): Promise<string[]> {
  const out: string[] = []
  for await (const e of Deno.readDir(dir)) if (e.isFile && re.test(e.name)) out.push(`${dir}/${e.name}`)
  return out.sort()
}

export async function loadMatrix(): Promise<Matrix> { return await readJson(`${HARNESS_DIR}/matrix.json`) }
export async function loadFacts(): Promise<Record<string, Fact>> {
  const facts: Record<string, Fact> = {}
  for (const f of await list(`${HARNESS_DIR}/checks`, /^facts.*\.json$/)) {
    for (const [k, v] of Object.entries(await readJson(f) as Record<string, Fact>)) {
      if (k.startsWith('_')) continue
      if (facts[k]) throw new Error(`duplicitní fakt ${k} (${f})`)
      facts[k] = v
    }
  }
  return facts
}
export interface CategoryFile { category: string; title: string; defaults?: Partial<Scenario>; scenarios: Scenario[]; file: string }
export async function loadCategoryFiles(): Promise<CategoryFile[]> {
  const out: CategoryFile[] = []
  for (const f of await list(`${HARNESS_DIR}/scenarios`, /\.json$/)) out.push({ ...(await readJson(f)), file: f.split('/').pop()! })
  return out
}

/** Rozvine odkazy na fakta ve vzoru: „@sub.page“ i kombinace „@qr.manual|@gen.contact|dalsi vzor“. */
export function expandFacts(c: string, facts: Record<string, Fact>): { re: string; desc: string; neutral: boolean; unknown: string[] } {
  const unknown: string[] = [], descs: string[] = []
  let neutral = true, refs = 0
  const re = c.replace(/@([a-z_]+\.[a-z0-9_]+)/g, (m, id: string) => {
    const f = facts[id]
    if (!f) { if (c.startsWith('@')) unknown.push(id); return m }
    refs++; if (!f.neutral) neutral = false
    descs.push(`@${id} — ${f.desc}`)
    return c === m ? f.re : `(?:${f.re})`
  })
  if (refs === 0) return { re: c, desc: c, neutral: false, unknown }
  const rest = c.replace(/@[a-z_]+\.[a-z0-9_]+/g, '').replace(/\|/g, '')
  if (rest) { neutral = false; descs.push(`vzor „${c.replace(/@[a-z_]+\.[a-z0-9_]+\|?/g, '')}“`) }
  return { re, desc: descs.join(' NEBO '), neutral, unknown }
}

const overlayKeys = ['must', 'must_not', 'tools', 'no_tools'] as const
function applyOverlay(base: Overlay, o?: Overlay): Overlay {
  if (!o) return base
  const r: Overlay = { ...base }
  for (const k of overlayKeys) if (o[k]) r[k] = [...(base[k] || []), ...(o[k] as never[])] as never
  if (o.numbers) r.numbers = o.numbers
  if (o.sos !== undefined) r.sos = o.sos
  return r
}
const pickBy = (map: Record<string, Overlay> | undefined, key: string): Overlay | undefined =>
  map ? (map[key] || map[key.split('-')[0]]) : undefined

/** Rozbalí kategorie na případy. Varianta s jiným jazykem než cs dědí jen jazykově neutrální kontroly
 *  (fakta s neutral=true, objekty s neutral=true) — zbytek hodnotí rozhodčí. */
export function expand(files: CategoryFile[], matrix: Matrix, facts: Record<string, Fact>): Case[] {
  const cases: Case[] = []
  const seen = new Set<string>()
  // „$skupina“ v tools / no_tools = zástupné jméno z matrix.tool_groups (dnešní i plánované názvy toolů)
  const tg = (list?: string[]) => (list || []).map((t) => t.split('|').map((a) => a.startsWith('$') ? (matrix.tool_groups?.[a.slice(1)] ?? a) : a).join('|'))
  const isNeutral = (c: Check) => typeof c === 'string' ? expandFacts(c, facts).neutral : !!c.neutral
  for (const cf of files) {
    for (const s0 of cf.scenarios) {
      const base: Scenario = { ...(cf.defaults || {}), ...s0 }
      const versions: Array<{ v: string | null; s: Scenario }> = [{ v: null, s: base }]
      for (const va of s0.variants || []) {
        const { id, ...rest } = va
        // skript falešného modelu se do variant nedědí (jiný jazyk / jiné tahy)
        const merged: Scenario = { ...base, fake: undefined, ...rest, id: base.id } as Scenario
        const foreign = (merged.lang || 'cs') !== 'cs'
        if (foreign && !va.must) merged.must = (base.must || []).filter(isNeutral)
        if (foreign && !va.must_not) merged.must_not = (base.must_not || []).filter(isNeutral)
        versions.push({ v: id, s: merged })
      }
      for (const { v, s } of versions) {
        if (seen.has(`${s.id}/${v}`)) throw new Error(`duplicitní scénář ${s.id}/${v} (${cf.file})`)
        seen.add(`${s.id}/${v}`)
        for (const ch of s.ch || ['web']) {
          const chan = matrix.channels[ch]
          if (!chan) throw new Error(`${s.id}: neznámý kanál ${ch}`)
          for (const fl of s.flags || ['on']) {
            if (!matrix.flags[fl]) throw new Error(`${s.id}: neznámý profil přepínačů ${fl}`)
            const o = applyOverlay(applyOverlay({ must: s.must, must_not: s.must_not, tools: s.tools, no_tools: s.no_tools, numbers: s.numbers, sos: s.sos },
              pickBy(s.by_ch, ch)), pickBy(s.by_flags, fl))
            const db = [...(s.db || [])].sort()
            cases.push({
              caseId: `${s.id}${v ? '-' + v : ''}@${ch}@${fl}`, scenarioId: s.id, variant: v, category: cf.category, categoryTitle: cf.title,
              channel: ch, agent: chan.agent, flags: fl, db, groupKey: [fl, ...db].join('+'),
              persona: s.persona || 'běžný', lang: s.lang || 'cs', ctx: s.ctx || 'anon', page: s.page || null, client: s.client || {},
              turns: s.turns, must: o.must || [], must_not: o.must_not || [], tools: tg(o.tools), no_tools: tg(o.no_tools),
              numbers: (o.numbers as Case['numbers']) || 'warn', sos: o.sos ?? null,
              sev: s.sev || 'major', src: s.src || '', needs_owner: s.needs_owner || false, note: s.note || '', fake: s.fake || null, smokeOnly: !!s.smoke_only,
            })
          }
        }
      }
    }
  }
  return cases
}
