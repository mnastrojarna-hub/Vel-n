// ===== _tests/ai_agents_prompt_test.ts =====
// AI agenti (2026-12-17): systémový prompt webu i aplikace přes harness (preview.ts) — bez Anthropic a bez DB.
// Hlídá: společné jádro pravidel v OBOU agentech, jedinou kopii postupu samoobslužné pobočky, kanál z požadavku
// appky, vypnuté přepínače = neprodávat, údaje provozovatele z dat, cache bloky a zastaralé formulace.
import { assert, assertEquals, assertStringIncludes } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { previewAppAgent } from '../ai-moto-agent/preview.ts'
import { previewWebAgent } from '../ai-public-agent/preview.ts'
import { appChannel } from '../_shared/agent-knowledge/channel.ts'
import { CORE_RULE_IDS, CORE_RULES_CS, HARD_RULES_CS, WEB_RULE_IDS } from '../_shared/agent-knowledge/hard-rules.ts'
import { SELF_SERVICE_TITLE } from '../_shared/agent-knowledge/topic-self-service.ts'
import { COMPANY_DEFAULT } from '../_shared/company.ts'
import { staleHits } from './ai-agents-helpers.ts'

const count = (hay: string, needle: string) => hay.split(needle).length - 1

Deno.test('ai agenti: pravidla — každý bod právě jednou, jádro je podmnožina úplných pravidel', () => {
  assertEquals(new Set([...CORE_RULE_IDS, ...WEB_RULE_IDS]).size, CORE_RULE_IDS.length + WEB_RULE_IDS.length)
  assertEquals(CORE_RULE_IDS.length + WEB_RULE_IDS.length, 46)
  for (const marker of ['38. BEZPEČNOST — ANTI-INJECTION', '46. MAPA TÉMAT', '34. ', '36. ', SELF_SERVICE_TITLE]) {
    assertStringIncludes(CORE_RULES_CS, marker)
    assertStringIncludes(HARD_RULES_CS, marker)
  }
  // webová část (rezervační checklist) v jádru není
  assert(!CORE_RULES_CS.includes('6. REZERVACI V CHATU NEZAKLÁDÁŠ'), 'bod 6 (rezervační flow webu) nepatří do jádra')
  assertStringIncludes(HARD_RULES_CS, '6. REZERVACI V CHATU NEZAKLÁDÁŠ')
  assertEquals(count(HARD_RULES_CS, '\n' + SELF_SERVICE_TITLE), 1, 'postup samoobsluhy má být v pravidlech jednou')
})

Deno.test('ai agenti: aplikace dostává společné jádro, provozní znalosti a údaje provozovatele; bloky s cache', () => {
  const p = previewAppAgent({ request: { platform: 'android', app_version: '5.0.5' }, company: COMPANY_DEFAULT, kb: 'ZNALOSTNÍ BÁZE: test' })
  assertEquals(p.system.length, 3)
  assert(p.system[0].cache_control && p.system[1].cache_control && !p.system[2].cache_control, 'stabilní bloky napřed a s cache, proměnlivý bez')
  const stable = p.system[0].text
  assertStringIncludes(stable, CORE_RULES_CS.trim().slice(0, 200))
  assertStringIncludes(stable, '38. BEZPEČNOST — ANTI-INJECTION')
  assertStringIncludes(stable, '46. MAPA TÉMAT')
  assertStringIncludes(stable, 'SPOLEČNÁ PEVNÁ PRAVIDLA')
  assertStringIncludes(stable, COMPANY_DEFAULT.name)
  assertStringIncludes(stable, COMPANY_DEFAULT.ico)
  assertStringIncludes(stable, 'neplátce DPH')
  // stabilní blok nesmí záviset na zákazníkovi ani na dni
  assertEquals(stable, previewAppAgent({ request: { platform: 'ios' }, company: COMPANY_DEFAULT, bookingContext: 'X', flags: { crypto: true } }).system[0].text)
  // nástroje: původní + živé
  const names = p.tools.map((t) => t.name)
  for (const n of ['get_knowledge', 'get_subscription_info', 'get_my_subscription', 'check_subscription_booking', 'get_payment_options', 'get_branch_calendar', 'get_cancel_terms', 'get_booking_payment_state', 'get_gear_add_options']) {
    assert(names.includes(n), `chybí nástroj ${n}`)
  }
  assertEquals(new Set(names).size, names.length, 'duplicitní název nástroje')
})

Deno.test('ai agenti: údaje provozovatele se berou z dat (změna ve Velínu = změna textu)', () => {
  const other = { ...COMPANY_DEFAULT, name: 'Zkušební půjčovna a.s.', ico: '11223344', vatPayer: true, dic: 'CZ11223344' }
  const t = previewAppAgent({ company: other }).systemText
  assertStringIncludes(t, 'Zkušební půjčovna a.s.')
  assertStringIncludes(t, 'IČO 11223344')
  assertStringIncludes(t, 'ANO — plátce DPH')
  assert(!t.includes(`IČO ${COMPANY_DEFAULT.ico}`))
  const w = previewWebAgent({ company: { name: 'Zkušební půjčovna a.s.', ico: '11223344', vat_payer: true, phone: '+420 111 222 333' } }).systemText
  assertStringIncludes(w, 'Zkušební půjčovna a.s.')
  assertStringIncludes(w, '+420 111 222 333')
})

Deno.test('ai agenti: kanál z požadavku appky (platforma, verze, výbava) a bezpečné chování bez údajů', () => {
  assertEquals(appChannel({}).source, 'app')
  assertEquals(appChannel({}).platform, null)
  assertEquals(appChannel({}).supportsGear, null)
  assertEquals(appChannel({ platform: 'ios', app_version: '5.0.5+123' }).source, 'app_ios')
  assertEquals(appChannel({ platform: 'iOS' }).source, 'app_ios')
  assertEquals(appChannel({ platform: 'android', app_version: '5.0.1' }).supportsGear, false)
  assertEquals(appChannel({ platform: 'android', app_version: '5.0.2' }).supportsGear, true)
  assertEquals(appChannel({ platform: 'windows', app_version: 'x; DROP' }).platform, null)
  assertEquals(appChannel({ platform: 'windows', app_version: 'x; DROP' }).appVersion, null)
  const unknown = previewAppAgent().systemText
  assertStringIncludes(unknown, 'PLATFORMA NEZNÁMÁ')
  assertStringIncludes(unknown, 'výpůjčku výbavy zatím NEZOBRAZUJE')
  const ios = previewAppAgent({ request: { platform: 'ios', app_version: '5.0.5' } }).systemText
  assertStringIncludes(ios, 'Apple Pay')
  assert(!ios.includes('PLATFORMA NEZNÁMÁ'))
  assertStringIncludes(ios, 'výpůjčku výbavy UMÍ')
})

Deno.test('ai agenti: vypnuté přepínače = neprodávat; zapnuté = odkaz na nástroj (žádná čísla v promptu)', () => {
  for (const off of [previewAppAgent({ request: { platform: 'android' } }).systemText, previewWebAgent().systemText]) {
    assertStringIncludes(off, 'PRODEJ PŘEDPLATNÉHO JE V TOMTO KANÁLU TEĎ VYPNUTÝ')
    assertStringIncludes(off, 'Předplatné teď v nabídce nemáme.')
    assert(!off.includes('připravujeme ho') && !off.includes('zatím nenabízíme'), 'vypnuté = mlčet (majitel 2026-12-17)')
    assertStringIncludes(off, 'VYPNUTÁ — sám ji NIKDY nezmiňuj')
    assert(!/motogo24\.cz\/predplatne(?![a-z-])/.test(off) && !off.includes('/predplatne/koupit'), 'odkaz na koupi předplatného při vypnutém prodeji')
    assert(!/\d[\d\s]*Kč měsíčně/.test(off), 'cena předplatného v promptu při vypnutém prodeji')
  }
  const appOn = previewAppAgent({ request: { platform: 'android' }, flags: { subscription: true, crypto: true } }).systemText
  assertStringIncludes(appOn, 'prodej v tomto kanálu BĚŽÍ')
  assertStringIncludes(appOn, 'v tomto kanálu ZAPNUTÁ')
  assert(!appOn.includes('PRODEJ PŘEDPLATNÉHO JE V TOMTO KANÁLU TEĎ VYPNUTÝ'))
  assertStringIncludes(appOn, 'motogo24.cz/predplatne')
  const webOn = previewWebAgent({ subBlock: 'PŘEDPLATNÉ MotoGo24 — PRODEJ V TOMTO KANÁLU BĚŽÍ: TARIF_Z_DAT 1 234 Kč', flags: { crypto: true } }).systemText
  assertStringIncludes(webOn, 'TARIF_Z_DAT 1 234 Kč')
  assertStringIncludes(webOn, 'prodej na webu BĚŽÍ')
  assertStringIncludes(webOn, 'Kryptoměna: ZAPNUTÁ')
  // tester / vlastní předplatné: prodej z pohledu zákazníka má přednost před přepínačem
  const own = previewAppAgent({ subscriptionSalesOpen: false, ownSubscriptionNote: 'ZÁKAZNÍK PŘEDPLATNÉ MÁ (tarif TEST)' }).systemText
  assertStringIncludes(own, 'ZÁKAZNÍK PŘEDPLATNÉ MÁ (tarif TEST)')
  // výbava: vypnutá služba / samoobsluha
  assertStringIncludes(previewWebAgent({ flags: { gear: { enabled: false } } }).systemText, 'VÝPŮJČKA JEN VÝBAVY: služba je ve Velínu VYPNUTÁ')
  assertStringIncludes(previewWebAgent().systemText, 'Na samoobslužné pobočce se výbava bez motorky zatím nepůjčuje')
  assert(!previewWebAgent({ flags: { gear: { selfService: true } } }).systemText.includes('Na samoobslužné pobočce se výbava bez motorky zatím nepůjčuje'))
})

Deno.test('ai agenti: prompt webu i aplikace bez zastaralých formulací', () => {
  const variants: Array<[string, string]> = [
    ['web vypnuto', previewWebAgent({ company: { name: 'MotoGo24 s.r.o.' } }).systemText],
    ['web zapnuto', previewWebAgent({ flags: { subscription: true, crypto: true, gear: { selfService: true, appVisible: true } }, subBlock: 'PŘEDPLATNÉ: běží' }).systemText],
    ['appka bez údajů', previewAppAgent().systemText],
    ['appka iOS zapnuto', previewAppAgent({ request: { platform: 'ios', app_version: '5.0.5' }, company: COMPANY_DEFAULT, flags: { subscription: true, crypto: true, gear: { selfService: true, appVisible: true } } }).systemText],
  ]
  for (const [name, text] of variants) assertEquals(staleHits(text), [], `zastaralé formulace: ${name}`)
  // postup samoobsluhy: v promptu každého agenta právě jedna úplná kopie
  for (const [name, text] of variants) assertEquals(count(text, '\n' + SELF_SERVICE_TITLE), 1, `kopie postupu samoobsluhy: ${name}`)
})

Deno.test('ai agenti: odpovědi majitele 2026-12-17 jsou v promptu webu i aplikace (jedno znění)', () => {
  const web = previewWebAgent({}).systemText
  const app = previewAppAgent({ request: { platform: 'android', app_version: '5.0.5' } }).systemText
  const facts = ['VYPNUTÁ SLUŽBA = MLČET', 'zaškrtne „Firemní údaje“', 'PLATBA KARTOU JINÉ OSOBY: jde', 'PŘEVOD ZE ZAHRANIČÍ / V EURECH: přijímáme',
    'částka PŘIPSANÁ V KČ', 'vyzvednout může kdokoli, kdo má přístupový kód', 'ŘÍDIT motorku ale smí JEN nájemce', 'asistenční službu uvedenou na ZELENÉ KARTĚ',
    'v tankvaku nebo v kufru (topcase)', 'STORNO KVŮLI NEMOCI: výjimky se NEDĚLAJÍ', 'PŘISTAVENÍ SAMOTNÉ VÝBAVY (bez motorky): NENABÍZÍME',
    'bez platného řidičáku odpovídající skupiny zákazník motorku nepřevezme', 'FAKTURY POŠTOU NEPOSÍLÁME']
  for (const f of facts) { assertStringIncludes(web, f); assertStringIncludes(app, f) }
  for (const t of [web, app]) assert(!/fakturujeme JEN na fyzickou|připravujeme ho/.test(t))
})

Deno.test('ai agenti: druhé kolo odpovědí majitele 2026-12-17 + platby z nástrojů (web i aplikace)', () => {
  const web = previewWebAgent({}).systemText
  const app = previewAppAgent({ request: { platform: 'android', app_version: '5.0.5' } }).systemText
  const facts = ['systém počasí nehlídá', 'POČET ZMĚN REZERVACE: žádný limit není', 'NÁZEV NA VÝPISU Z KARTY: konkrétní název NETVRĎ', 'o změně provozovatele sám NEMLUV',
    'peníze se neztratí — obsluha se zákazníkovi ozve', 'PŘIRÁŽKA ZA PLATBU KRYPTOMĚNOU: není', 'hradí ji vždy MotoGo24 nebo pojišťovna', 'předplatitelé v žebříčku JSOU jako ostatní']
  for (const f of facts) { assertStringIncludes(web, f); assertStringIncludes(app, f) }
  // rozestavěné sjednocení se netvrdí; dostupnost převodu a lhůta jdou z nástroje
  assertStringIncludes(app, 'QR kód / bankovní převod tento kanál teď NENABÍZÍ')
  for (const t of [web, app]) {
    assert(!/QR \/ bankovní převod v aplikaci NENÍ|JEN NA WEBU \(rezervace motorky|po ~4 h|po cca 4 hodinách|lhůta 3 h|Kdo hradí odtah nebo opravu, NETVRĎ/.test(t))
    assertStringIncludes(t, 'bank_transfer_qr.available')
  }
})
