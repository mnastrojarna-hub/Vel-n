// ===== ai-moto-agent/preview.ts =====
// Testovací harness (2026-12-17): sestaví KOMPLETNÍ systémový prompt a seznam nástrojů agenta v aplikaci pro
// zadaný kanál (platforma, verze), stav přepínačů a data — bez volání Anthropic, bez DB a bez sítě. Stejná
// funkce (buildAppSystemBlocks) skládá prompt i v ostrém index.ts.
//
//   import { previewAppAgent } from '../ai-moto-agent/preview.ts'
//   const p = previewAppAgent({ request: { platform: 'ios', app_version: '5.0.5' }, flags: { subscription: true } })
//   p.system / p.systemText / p.tools / p.channel
// Nástroje jdou spustit proti vlastnímu (falešnému) klientovi: executeTool(name, input, sb, userId, lang,
// { ch: p.channel, userSb }) z ./tools-executor.ts.

import type { Company } from '../_shared/company.ts'
import { type AgentChannel, appChannel, type ChannelFlags, FLAGS_OFF } from '../_shared/agent-knowledge/channel.ts'
import type { AgentConfig } from './booking-context.ts'
import { buildAppSystemBlocks, type SystemBlock, systemText } from './prompt-build.ts'
import { TOOLS } from './tools-definitions.ts'

export type AppPreviewInput = {
  /** Tělo požadavku z appky — čte se jen platform / app_version / supports_gear (nic = starší appka). */
  request?: Record<string, unknown>
  flags?: Partial<Omit<ChannelFlags, 'gear' | 'chatBooking'>> & { gear?: Partial<ChannelFlags['gear']> }
  subscriptionSalesOpen?: boolean
  ownSubscriptionNote?: string
  config?: AgentConfig | null
  company?: Company | null
  kb?: string
  supportsImages?: boolean
  bookingContext?: string
  branchesContext?: string
  custLang?: string
  userLang?: string
}

export function previewAppAgent(i: AppPreviewInput = {}): { system: SystemBlock[]; systemText: string; tools: typeof TOOLS; channel: AgentChannel } {
  const channel = appChannel(i.request || {})
  const flags: ChannelFlags = { ...FLAGS_OFF, ...(i.flags || {}), gear: { ...FLAGS_OFF.gear, ...(i.flags?.gear || {}) } }
  const custLang = i.custLang || 'cs'
  const system = buildAppSystemBlocks({
    config: i.config ?? null, channel, flags, subscriptionSalesOpen: i.subscriptionSalesOpen, ownSubscriptionNote: i.ownSubscriptionNote || '',
    company: i.company ?? null, kb: i.kb || '', supportsImages: i.supportsImages === true,
    bookingContext: i.bookingContext || '', branchesContext: i.branchesContext || '', custLang, userLang: i.userLang || custLang,
  })
  return { system, systemText: systemText(system), tools: TOOLS, channel }
}
