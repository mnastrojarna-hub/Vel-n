// ===== ai-public-agent/system-blocks.ts =====
// Kompletní systémové bloky webového agenta (2026-12-17): cachovaný prefix z prompt.ts + proměnlivé bloky
// (živá nabídka předplatného, stav kanálu z přepínačů ve Velínu, jazyk a odkazy, fotky). Čistá funkce bez DB
// a bez sítě — volá ji index.ts i testovací harness (preview.ts).

import type { BranchRow, CompanyInfo, FleetMoto } from '../_shared/agent-knowledge/snapshots.ts'
import type { ChannelFlags } from '../_shared/agent-knowledge/channel.ts'
import { LANG_NAME_CS } from '../_shared/agent-knowledge/customer-language.ts'
import { webLinksBlock } from '../_shared/agent-knowledge/site-url.ts'
import { SUB_SALES_CLOSED_CS } from '../_shared/agent-knowledge/topic-subscription.ts'
import { cryptoOffCs, GEAR_OFF_CS } from '../_shared/agent-knowledge/off-wording.ts'
import { CHAT_CREATE_MOTO_1_CS } from '../_shared/agent-knowledge/rules-web-create-moto.ts'
import { CHAT_CREATE_MOTO_2_CS } from '../_shared/agent-knowledge/rules-web-create-moto-2.ts'
import { CHAT_CREATE_GEAR_CS, CHAT_CREATE_SUB_CS } from '../_shared/agent-knowledge/rules-web-create-other.ts'
import { buildSystemPrompt, type PageContext, type WebAgentConfig } from './prompt.ts'

export type WebSystemBlock = { type: 'text'; text: string; cache_control?: { type: 'ephemeral' } }

export type WebPromptInput = {
  lang: string
  /** Jazyk UI webu (nápověda z widgetu). */
  hintLang: string
  cfg: WebAgentConfig
  company: CompanyInfo
  fleet: FleetMoto[]
  branches: BranchRow[]
  pageCtx: PageContext | null
  kb: string
  /** Výstup subscriptionPromptBlock(sb, 'web'); '' = předplatné se na webu neprodává. */
  subBlock: string
  flags: ChannelFlags
  supportsImages: boolean
}

/** Živý stav kanálu WEB (přepínače z Velína) — necachovaný blok, mění se bez nasazení. */
export function webChannelBlockCs(flags: ChannelFlags, subscriptionSalesOpen: boolean): string {
  const gear = !flags.gear.enabled
    ? GEAR_OFF_CS
    : `objednává se na webu (get_gear_rental_offer → order_url).${flags.gear.selfService ? '' : ' Na samoobslužné pobočce se výbava bez motorky zatím nepůjčuje (nástroj takové pobočky nevrací).'}`
  return `ŽIVÝ STAV KANÁLU WEB (přepínače z Velína — mají přednost před obecným textem pravidel):
- PLATBA NA WEBU: kartou nebo QR / bankovním převodem (převod se páruje sám podle variabilního symbolu). Kryptoměna: ${flags.crypto ? 'ZAPNUTÁ — mince a podmínky jen z get_payment_options' : `VYPNUTÁ — ${cryptoOffCs(true)}`}.
- PŘEDPLATNÉ: ${subscriptionSalesOpen ? 'prodej na webu BĚŽÍ — tarify a ceny z bloku PŘEDPLATNÉ výše / z get_subscription_info.' : SUB_SALES_CLOSED_CS}
- VÝPŮJČKA JEN VÝBAVY: ${gear}
- E-SHOP: ${flags.eshop ? 'na webu viditelný.' : 've Velínu skrytý — neodkazuj na něj a zboží nenabízej.'}`
}

/** Pravidla zakládání přímo v chatu — jen pro to, co je ve Velínu zapnuté (jinak '' a platí bod 6 = předvyplněný formulář). */
export function chatCreateBlockCs(flags: ChannelFlags, subscriptionSalesOpen: boolean): string {
  const cb = flags.chatBooking
  const parts: string[] = []
  if (cb?.moto) parts.push(`${CHAT_CREATE_MOTO_1_CS}\n${CHAT_CREATE_MOTO_2_CS}`)
  if (cb?.gear && flags.gear.enabled) parts.push(CHAT_CREATE_GEAR_CS)
  if (cb?.subscription && subscriptionSalesOpen) parts.push(CHAT_CREATE_SUB_CS)
  return parts.join('\n\n')
}

export function buildWebSystemBlocks(i: WebPromptInput): WebSystemBlock[] {
  const blocks: WebSystemBlock[] = buildSystemPrompt(i.lang, i.cfg, i.company, i.fleet, i.branches, i.pageCtx, i.kb)
  const subOpen = !!i.subBlock
  if (i.subBlock) blocks.push({ type: 'text', text: i.subBlock })
  blocks.push({ type: 'text', text: webChannelBlockCs(i.flags, subOpen) })
  const createBlock = chatCreateBlockCs(i.flags, subOpen)
  if (createBlock) blocks.push({ type: 'text', text: createBlock })
  // Jazyk zákazníka + odkazy v jeho jazyce (mění se per request).
  blocks.push({
    type: 'text',
    text: `JAZYK ZÁKAZNÍKA (odhad serveru z jeho zpráv; UI webu: ${i.hintLang}): ${LANG_NAME_CS[i.lang as keyof typeof LANG_NAME_CS] ?? i.lang} (${i.lang}). Tooly vrací odkazy v tomto jazyce. Do redirect_to_booking předej customer_language = jazyk, kterým zákazník skutečně píše (při pochybnosti tento).\n\n${webLinksBlock(i.lang, { subscriptionSales: subOpen })}`,
  })
  // Fotky: nový widget posílá supports_images=true a má tlačítko 📷 — agent smí o fotku AKTIVNĚ požádat.
  // Starý widget (cache prohlížeče) tlačítko nemá — tam o fotku nežádat.
  blocks.push({
    type: 'text',
    text: i.supportsImages
      ? 'FOTKY OD ZÁKAZNÍKA: widget umí přiložit až 3 fotky (tlačítko 📷 u pole zprávy). Když si nejsi jistý, kterou kontrolku zákazník vidí nebo jak vypadá problém, AKTIVNĚ ho popros o fotku budíků / přístrojové desky. Došlou fotku vyhodnoť: popiš, co na ní vidíš, a význam kontrolek VŽDY ověř v návodu té motorky (get_motorcycle_manual) — nikdy jen „od oka".'
      : 'FOTKY OD ZÁKAZNÍKA: tato verze widgetu přílohy NEUMÍ — o fotku NEŽÁDEJ, doptávej se slovně. Když fotka přesto přijde, vyhodnoť ji.',
  })
  return blocks
}
