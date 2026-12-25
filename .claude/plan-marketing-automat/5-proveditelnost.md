# 5 — Proveditelnost: jde to postavit?

Stav 2026-12-23. Úsudek z návrhu a z rychlých hledání, ne z postaveného systému.
Ceny jsou neověřené odhady.

## Závěr

**Ano, jde to.** Nic v návrhu nevyžaduje techniku, která neexistuje, a vše zapadá do
toho, co projekt už používá (Supabase, GitHub Actions, Velín, Claude API). Tři věci
ale rozhodne až zkouška a tři očekávání je potřeba upravit.

## Studio

| Část | Jde to? | Jistota | Na čem to stojí |
|---|---|---|---|
| Scénáře podle dlouhodobé linky a kánonu | ano | vysoká | běžná práce pro Claude; projekt už takové funkce má |
| Stejný Baba v desítkách dílů | ano, s kompromisy | **nízká do zkoušky** | reference v Klingu; čekat drobné odchylky a opakování části záběrů |
| Naložený moped s rodinou a stádem v pohybu | částečně | nízká | mnoho postav v jednom záběru je pro video nejtěžší |
| Český hlas s přízvukem | ano, možná s ruční pomocí | **nízká do zkoušky** | ElevenLabs; záloha je převod namluveného hlasu |
| Rty podle dabingu | nejisté | **nízká do zkoušky** | funkce Klingu na kreslené tváři; záloha je režie bez detailu úst |
| Střih a titulky | ano | vysoká pro prosté složení (ffmpeg); **nízká do zkoušky** pro střih přes GPT-6.3 Astra | jestli Astra odevzdá sestříhaný soubor přes API |
| Schvalování ve Velínu, předělání s komentářem | ano | vysoká | běžná stavba; nejvíc práce z celého Studia |
| Zveřejnění na Instagram, Facebook, YouTube | ano | vysoká technicky | čekací lhůty: audit YouTube, aplikace Meta, platnost tokenů |

## Správce kampaní a měření

| Část | Jde to? | Jistota | Na čem to stojí |
|---|---|---|---|
| Číst a měnit Google Ads přes API | ano | vysoká | projekt Google Cloud s úrovní Explorer |
| Sklik | ano | střední | API existuje; rozsah zápisu ověřit |
| Běh dvakrát týdně s mantinely a deníkem | ano | vysoká | pracovník v GitHub Actions + Claude API |
| Zdroj návštěvy u rezervace | ano | vysoká | web už návštěvy bez cookies zapisuje, chybí vazba |
| Vracení tržeb Googlu (jen se souhlasem) | ano | střední | správné nastavení konverzí v účtu |
| Očekávaná poptávka (sezóna, počasí) | ano | střední | přesnost závisí na tom, kolik sezón historie je ve Velínu |
| Pokusy (kraje, střídání) | ano, ale pomalu | střední | každý pokus trvá týdny |

## Tři zkoušky, které rozhodnou

Jdou udělat ručně za jedno odpoledne, bez programování a bez limitu Claude.

1. **Postava.** V ChatGPT stylový snímek a karta Baby; v Klingu tři záběry z dílu
   „Motorka za milion“ s kartou jako referencí. Drží Baba vzhled?
   Když ne: víc referencí, jednodušší kresba, nebo Google Flow.
2. **Hlas.** V ElevenLabs pět hlášek z bible česky s přízvukem.
   Když ne: hlas z nahrávky člověka, který tak mluví, nebo převod namluveného hlasu.
3. **Rty.** V Klingu sladit rty jednoho záběru s hlasem ze zkoušky 2.
   Když ne: repliky přes širší záběry, jízdu a reakce — seriál to unese.

4. **Střih.** Dát GPT-6.3 Astra tři záběry a hlas a nechat je sestříhat.
   Když ne: prosté složení programem, Astra jen radí, kde střihnout.

Žádná z nich projekt nezastaví; každá má náhradní cestu. Rozhodnou jen o tom, kolik
ruční práce zůstane.

## Co nepůjde tak, jak bylo řečeno

1. **„Plně automaticky a hned zlaté.“** Strojem psaný humor kolísá. Systém bude
   dodávat kandidáty a hotové díly ke schválení; výběr zůstane na člověku. Po rozjezdu
   realisticky 10–15 minut týdně, v prvních týdnech víc.
2. **„Poznat, která kampaň je nejlepší.“** Při desítkách rezervací měsíčně to jde jen
   po skupinách kampaní, s pásmem nejistoty a pomocí pokusů.
3. **„Nejlepší správce na světě.“** Výsledek slíbit nejde. Jde slíbit disciplínu,
   mantinely a data z Velína, která žádná agentura nemá.

## Stačí 10 000 Kč měsíčně na výrobu?

Hrubý odhad: díl 30–60 s je 6–12 záběrů po 5 s; se třemi pokusy na záběr 90–180 s
vygenerovaného videa. Při ceně v řádu 1–2,5 Kč za sekundu vychází díl na 100–450 Kč.
Čtyři díly a osm krátkých rad měsíčně: do 3 000 Kč. Hlas stovky až nízké tisíce Kč
podle tarifu, Claude stovky Kč. **S rezervou stačí**; rezerva padne na ladění prvních
dílů. Ceny před nákupem ověřit na webu Klingu a ElevenLabs.

## Největší rizika

| Riziko | Co s ním |
|---|---|
| vzhled postavy ujíždí | poznatelnost na silných znacích, snímek před pohybem, kontrola obrazu, opakování záběru |
| mnoho postav v záběru | naložený moped brát jako jeden předmět, rodinu ukazovat po jednom; měnící se počet ovcí je už teď běžící vtip |
| síť ostrý díl omezí nebo smaže | počítat s tím; díl bez reklamní podpory |
| vypršení tokenu, změna pravidel API | hlídač a upozornění předem |
| čekací lhůty (YouTube, Google, Meta) | požádat hned, ještě před stavbou |
| stavba spotřebuje hodně limitu Claude | stavět po fázích, běžné části levnějším modelem |

## Pořadí

1. Tři zkoušky (majitel, ručně).
2. Žádosti s čekací lhůtou: úroveň Explorer u Google Ads API, audit YouTube, propojení
   stránky a Instagramu.
3. Stavba: nejdřív měření (nejmenší, a potřebuje ho všechno ostatní), pak Studio
   (největší), pak správce kampaní nejdřív jen pro čtení.
