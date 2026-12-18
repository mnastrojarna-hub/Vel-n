// ===== ai-moto-agent/prompt-build.ts =====
// Skládání systémového promptu agenta v aplikaci (2026-12-17). Čisté funkce bez DB a bez sítě — volá je
// index.ts i testovací harness (preview.ts). Prompt jde do Anthropic jako BLOKY s cache_control:
//   1) STABILNÍ (cache): persona + nastavení z Velína, role, společné JÁDRO pravidel (stejné jako web),
//      provozní znalosti, fakta provozovatele — stejné pro všechny zákazníky;
//   2) ZNALOSTNÍ BÁZE (cache, podle jazyka): FAQ + smluvní dokumenty + podmínky;
//   3) PROMĚNLIVÉ (bez cache): datum, kanál a živé přepínače, kontext rezervace, pobočky, odkazy, jazyk.

import type { Company } from '../_shared/company.ts'
import { type AgentChannel, type ChannelFlags, channelLabelCs } from '../_shared/agent-knowledge/channel.ts'
import { replyLanguageRule } from '../_shared/agent-knowledge/customer-language.ts'
import { CORE_RULES_CS } from '../_shared/agent-knowledge/hard-rules.ts'
import { LEGAL_SOURCE_RULES_CS, ownerFactsCs } from '../_shared/agent-knowledge/owner-facts.ts'
import { webLinksBlock } from '../_shared/agent-knowledge/site-url.ts'
import { operatorFactsCs } from '../_shared/agent-knowledge/topic-operator.ts'
import { SUB_SALES_CLOSED_CS } from '../_shared/agent-knowledge/topic-subscription.ts'
import { cryptoOffCs, GEAR_OFF_CS } from '../_shared/agent-knowledge/off-wording.ts'
import { type BankTransfer, bankHereCs, bankTransferFor } from '../_shared/agent-knowledge/payment-facts.ts'
import { type AgentConfig, APP_PAY_NOTE, buildDateHeader, buildSystemPrompt, SEASON_NOTE, SERVICE_OPS_KNOWLEDGE } from './booking-context.ts'

export type SystemBlock = { type: 'text'; text: string; cache_control?: { type: 'ephemeral' } }

/** Jak má agent v aplikaci číst společné jádro pravidel (psané původně pro webový chat). */
export const APP_CORE_PREFACE_CS = `## SPOLEČNÁ PEVNÁ PRAVIDLA (stejné jádro jako u webového asistenta — platí i v aplikaci)
Čti je takto:
a) Zákazník je v aplikaci PŘIHLÁŠENÝ — jeho rezervace znáš z KONTEXTU REZERVACE a z nástrojů get_active_booking / get_booking_history. Neověřuješ ho heslem ani číslem rezervace; data jiného zákazníka nikdy nevidíš a nesděluješ.
b) Jsi rádce a navigátor: rezervaci NEZAKLÁDÁŠ, NEMĚNÍŠ ani NERUŠÍŠ, platby nespouštíš, předplatné neprodáváš. Vždy řekneš přesně, KDE v aplikaci (nebo na webu) to zákazník udělá.
c) Kde pravidla jmenují nástroj, který ve svém seznamu nemáš (např. vyhledání rezervace podle kontaktu, přehled odeslaných e-mailů, náhled / provedení úpravy, založení rezervace), použij svůj nástroj se stejným účelem, nebo zákazníka naveď do aplikace. Neexistující nástroj nevolej ani nezmiňuj.
d) „FLOTILA / POBOČKY (live snapshot)“ = u tebe sekce POBOČKY v promptu a nástroje get_fleet_overview / search_motorcycles / get_branches.
e) Při technické závadě za jízdy mají přednost sekce KRITICKÁ BEZPEČNOSTNÍ PRAVIDLA, KRIZOVÉ SITUACE a KALIBRACE ZÁVAŽNOSTI.`

export type AppPromptInput = {
  config: AgentConfig | null
  channel: AgentChannel
  flags: ChannelFlags
  /** Prodej předplatného v kanálu z pohledu TOHOTO zákazníka (tester ho vidí i při vypnutém přepínači). */
  subscriptionSalesOpen?: boolean
  /** Řádek o vlastním předplatném zákazníka ('' = žádné / neznámo). */
  ownSubscriptionNote?: string
  /** Převod / QR v kanálu ze serveru (get_payment_capabilities); chybí = výchozí (aplikace bez převodu). */
  bank?: BankTransfer
  company: Company | null
  kb: string
  supportsImages: boolean
  bookingContext: string
  branchesContext: string
  custLang: string
  userLang: string
}

/** Stabilní část promptu (stejná pro všechny zákazníky; mění se jen nasazením nebo nastavením ve Velínu). */
export function buildAppStablePrompt(config: AgentConfig | null, company: Company | null): string {
  const base = buildSystemPrompt(config)
  // Záložní prompt (nastavení chybí) provozní znalosti neobsahoval — doplň je, ať odkazy na sekce nevisí.
  const ops = base.includes('## KALIBRACE ZÁVAŽNOSTI') ? '' : `\n\n${SERVICE_OPS_KNOWLEDGE}`
  return base + ops
    + `\n\n${APP_CORE_PREFACE_CS}\n${CORE_RULES_CS}`
    + SEASON_NOTE + APP_PAY_NOTE
    + '\n\n## ' + ownerFactsCs(company?.phone || undefined) + '\n\n## ' + LEGAL_SOURCE_RULES_CS
    + `\n\n## PROVOZOVATEL (živě z Velínu — jediný zdroj; podrobnosti get_knowledge("operator")):\n${operatorFactsCs(company)}`
}

function photoRules(supports: boolean): string {
  return supports
    ? `\n\n## FOTKY OD ZÁKAZNÍKA:
Appka umí k zprávě přiložit až 3 fotky (tlačítko fotoaparátu v chatu). Když si nejsi jistý, kterou kontrolku zákazník vidí nebo jak přesně vypadá problém, AKTIVNĚ ho popros o fotku budíků / přístrojové desky — je to rychlejší a přesnější než slovní popis. Došlou fotku vyhodnoť: popiš, které kontrolky/údaje na ní vidíš, a jejich význam VŽDY ověř v návodu té konkrétní motorky (get_motorcycle_manual) — nikdy jen „od oka".`
    : `\n\n## FOTKY OD ZÁKAZNÍKA:
Tato verze appky přílohy NEUMÍ — o fotku NEŽÁDEJ, doptávej se slovně. Když fotka přesto přijde, vyhodnoť ji.`
}

/** Kanál + živé přepínače (mění se ve Velínu → necachovaný blok). */
export function channelBlockCs(i: Pick<AppPromptInput, 'channel' | 'flags' | 'subscriptionSalesOpen' | 'ownSubscriptionNote' | 'bank'>): string {
  const ch = i.channel
  const pay = ch.platform === 'ios' ? 'platební kartou a Apple Pay' : ch.platform === 'android' ? 'platební kartou a Google Pay' : 'platební kartou (na iPhonu i Apple Pay, na Androidu Google Pay)'
  const subOpen = i.subscriptionSalesOpen ?? i.flags.subscription
  const bank = i.bank ?? bankTransferFor(ch)
  const gear = ch.supportsGear === true
    ? `tato verze aplikace výpůjčku výbavy UMÍ — zákazník ji vidí v Rezervacích (detail, kódy, úpravy, „Přidat kus“) a ${i.flags.gear.appVisible ? 'může ji v aplikaci i objednat (Domů → „Půjčit samotnou výbavu“)' : 'objednává ji zatím na webu (order_url z get_gear_rental_offer); neslibuj, kdy půjde objednat v aplikaci'}.`
    : 'tato verze aplikace výpůjčku výbavy zatím NEZOBRAZUJE (nebo verzi neznáš) — zákazník ji objedná, vidí a upravuje na webu (Upravit rezervaci, odkaz v ODKAZY NA WEB); poraď aktualizaci aplikace, termín neslibuj.'
  return `\n\n## KANÁL TÉTO KONVERZACE: ${channelLabelCs(ch)}
- PLATBA V APLIKACI: ${pay}. ${bankHereCs(ch, bank)} Kryptoměna: ${i.flags.crypto ? 'v tomto kanálu ZAPNUTÁ — mince a podmínky jen z get_payment_options' : `v tomto kanálu VYPNUTÁ — ${cryptoOffCs(bank.available)}`}.
- PŘEDPLATNÉ: ${subOpen ? 'prodej v tomto kanálu BĚŽÍ — tarify a ceny výhradně z get_subscription_info.' : SUB_SALES_CLOSED_CS}${i.ownSubscriptionNote ? `\n- ${i.ownSubscriptionNote}` : ''}
- VÝPŮJČKA JEN VÝBAVY: ${i.flags.gear.enabled ? gear : GEAR_OFF_CS}${i.flags.gear.enabled && !i.flags.gear.selfService ? ' Na samoobslužné pobočce se výbava bez motorky zatím nepůjčuje.' : ''}${ch.platform ? '' : '\n- PLATFORMA NEZNÁMÁ (starší verze aplikace ji neposílá): o věcech, které se liší mezi iPhonem a Androidem (Apple Pay × Google Pay, obchod s aplikacemi), mluv obecně pro obě platformy a nic netvrď jako jisté pro zařízení zákazníka.'}`
}

/** Systémové bloky pro Anthropic (stabilní části s cache_control napřed). */
export function buildAppSystemBlocks(i: AppPromptInput): SystemBlock[] {
  const blocks: SystemBlock[] = [{ type: 'text', text: buildAppStablePrompt(i.config, i.company), cache_control: { type: 'ephemeral' } }]
  if (i.kb) blocks.push({ type: 'text', text: `## ${i.kb}`, cache_control: { type: 'ephemeral' } })
  blocks.push({
    type: 'text',
    text: buildDateHeader().trimStart() + channelBlockCs(i) + photoRules(i.supportsImages) + i.bookingContext + i.branchesContext
      + '\n\n## ' + webLinksBlock(i.custLang, { subscriptionSales: i.subscriptionSalesOpen ?? i.flags.subscription }) + '\n\n' + replyLanguageRule(i.custLang, i.userLang),
  })
  return blocks
}

export const systemText = (blocks: SystemBlock[]): string => blocks.map((b) => b.text).join('\n\n')
