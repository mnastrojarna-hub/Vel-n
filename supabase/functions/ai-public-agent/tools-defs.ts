// ===== ai-public-agent/tools-defs.ts =====
// Úplný seznam nástrojů webového agenta. Definice jsou vyčleněné z index.ts (2026-12-17) beze změny obsahu, aby šel
// seznam sestavit i bez spuštění funkce (testovací harness — viz preview.ts): katalog a znalosti (tools-defs-catalog.ts),
// existující rezervace (tools-defs-manage.ts), odkaz na předvyplněný formulář (prefill-link.ts — chat rezervace nezakládá). Živé nástroje sdílené
// s aplikací (get_knowledge, předplatné, platby, storno, kalendář poboček) přidává liveToolDefs('web').

import { liveToolDefs } from '../_shared/agent-knowledge/live-tools.ts'
import { CATALOG_TOOLS } from './tools-defs-catalog.ts'
import { PREFILL_TOOL } from './prefill-link.ts'
import { MANAGE_TOOLS } from './tools-defs-manage.ts'
import { CREATE_MOTO_TOOL } from './tools-defs-create.ts'
import { CREATE_GEAR_TOOL, CREATE_SUB_TOOL } from './tools-defs-create-2.ts'
import type { ChannelFlags } from '../_shared/agent-knowledge/channel.ts'

export const PUBLIC_TOOLS = [...CATALOG_TOOLS, ...MANAGE_TOOLS, PREFILL_TOOL, ...liveToolDefs('web')]

/** Seznam nástrojů podle vypínačů z Velína: zakládání v chatu (motorka / výbava / předplatné) jen když je zapnuté. */
export function publicTools(flags?: Pick<ChannelFlags, 'chatBooking'> | null) {
  const cb = flags?.chatBooking
  if (!cb || (!cb.moto && !cb.gear && !cb.subscription)) return PUBLIC_TOOLS
  return [...PUBLIC_TOOLS, ...(cb.moto ? [CREATE_MOTO_TOOL] : []), ...(cb.gear ? [CREATE_GEAR_TOOL] : []), ...(cb.subscription ? [CREATE_SUB_TOOL] : [])]
}
