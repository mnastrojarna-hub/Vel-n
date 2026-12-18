// ===== ai-public-agent/preview.ts =====
// Testovací harness (2026-12-17): sestaví KOMPLETNÍ systémový prompt a seznam nástrojů webového agenta pro
// zadaný stav přepínačů a data — bez volání Anthropic, bez DB a bez sítě. Stejná funkce (buildWebSystemBlocks)
// skládá prompt i v ostrém index.ts, takže náhled = to, co model opravdu dostane.
//
//   import { previewWebAgent } from '../ai-public-agent/preview.ts'
//   const p = previewWebAgent({ flags: { crypto: true }, subBlock: '' })
//   p.system  → bloky pro Anthropic (cache_control na stabilním prefixu); p.systemText → jeden řetězec
//   p.tools   → definice nástrojů (PUBLIC_TOOLS)
// Živé nástroje jdou spustit proti vlastnímu (falešnému) klientovi přes execLiveTool z
// _shared/agent-knowledge/live-tools-exec.ts s kanálem WEB_CHANNEL.

import { type ChannelFlags, FLAGS_OFF } from '../_shared/agent-knowledge/channel.ts'
import type { BranchRow, CompanyInfo, FleetMoto } from '../_shared/agent-knowledge/snapshots.ts'
import type { PageContext, WebAgentConfig } from './prompt.ts'
import { buildWebSystemBlocks, type WebSystemBlock } from './system-blocks.ts'
import { PUBLIC_TOOLS, publicTools } from './tools-defs.ts'

export type WebPreviewInput = {
  lang?: string
  hintLang?: string
  cfg?: WebAgentConfig
  company?: CompanyInfo
  fleet?: FleetMoto[]
  branches?: BranchRow[]
  pageCtx?: PageContext | null
  kb?: string
  /** Výstup subscriptionPromptBlock (živá nabídka); '' = předplatné se na webu neprodává. */
  subBlock?: string
  flags?: Partial<Omit<ChannelFlags, 'gear' | 'chatBooking'>> & { gear?: Partial<ChannelFlags['gear']>; chatBooking?: Partial<ChannelFlags['chatBooking']> }
  supportsImages?: boolean
}

export function previewWebAgent(i: WebPreviewInput = {}): { system: WebSystemBlock[]; systemText: string; tools: typeof PUBLIC_TOOLS } {
  const flags: ChannelFlags = { ...FLAGS_OFF, ...(i.flags || {}), gear: { ...FLAGS_OFF.gear, ...(i.flags?.gear || {}) },
    chatBooking: { ...FLAGS_OFF.chatBooking, ...(i.flags?.chatBooking || {}) } }
  const lang = i.lang || 'cs'
  const system = buildWebSystemBlocks({
    lang, hintLang: i.hintLang || lang, cfg: i.cfg || {}, company: i.company || {}, fleet: i.fleet || [], branches: i.branches || [],
    pageCtx: i.pageCtx ?? null, kb: i.kb || '', subBlock: i.subBlock || '', flags, supportsImages: i.supportsImages === true,
  })
  return { system, systemText: system.map((b) => b.text).join('\n\n'), tools: publicTools(flags) as typeof PUBLIC_TOOLS }
}
