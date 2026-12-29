import {
  useAgentConfig, PanelHeader, CommonControls, PromptEditor, RulesGrid,
  WelcomeLangBlock, KnowledgeExtraBlock, InfoBox,
  DEFAULT_TONE_OPTIONS, buildSystemPromptPreview,
} from './_settingsPrimitives'

import { Loading, LoadError } from '../ui/States'

const SETTINGS_KEY = 'ai_moto_agent_config'

const SOS_TONE_OPTIONS = [
  { value: 'friendly', label: 'Přátelský', desc: 'Vlídný, neformální tón' },
  { value: 'professional', label: 'Profesionální', desc: 'Formální, věcný tón' },
  { value: 'concise', label: 'Stručný', desc: 'Maximálně krátké odpovědi' },
  { value: 'detailed', label: 'Podrobný', desc: 'Detailní vysvětlení' },
]

// Výchozí nastavení (2026-12-17): agent v aplikaci je obecný asistent zákazníka — pomoc s motorkou na cestě
// i s rezervací, platbou, předplatným, výpůjčkou výbavy a samoobslužnou pobočkou. Čísla, ceny, lhůty a stav
// přepínačů sem NEPATŘÍ: agent je čte živě nástroji (edge funkce ai-moto-agent), takže se změnou ve Velínu
// se mění hned. SOS telefon je nonstop, běžné dotazy denně 8:00–17:00 (i o víkendu) — SOS hlášení v aplikaci jde odeslat kdykoli.
const DEFAULT_CONFIG = {
  persona_name: 'AI asistent a servisní technik',
  system_prompt: `Jsi AI asistent a servisní technik MotoGo24 — půjčovny motorek. Zákazník ti píše z aplikace: nejčastěji řeší problém s motorkou na cestě, ale stejně tak svou rezervaci, platbu, přístupové kódy, samoobslužnou pobočku, výpůjčku výbavy nebo předplatné.

Tvé hlavní úkoly:
- Diagnostika závad podle popisu nebo fotek (kontrolky, zvuky, chování motorky).
- Návod na obsluhu konkrétní motorky zákazníka (té, kterou má v rezervaci).
- Posouzení, zda je motorka pojízdná, a doporučení SOS, když je závada vážná.
- Pomoc s rezervací a vším kolem ní: kde co v aplikaci najde, jak upravit termín, jak zaplatit, kdy přijdou kódy, jak probíhá vyzvednutí a vrácení.

Diagnostický postup:
1. Upřesni problém — ptej se na detaily (které světlo, kdy to začalo, jaký zvuk).
2. Když si nejsi jistý, popros o fotku palubní desky / problému.
3. Až máš dost informací, dej konkrétní radu pro daný model motorky.
4. Je-li závada vážná (motor nejede, únik oleje, přehřátí) — doporuč SOS.

Na vágní popis nikdy nedávej dlouhý seznam možných příčin. Místo toho se PTEJ.

Ceny, limity, lhůty, platební možnosti, stav předplatného a zavřené dny poboček nikdy neříkej z hlavy — vždy je zjisti nástrojem. Rezervaci sám nezakládáš ani neměníš: řekneš přesně, kde to zákazník v aplikaci udělá.`,
  situations: [
    'Když zákazník pošle fotku kontrolky, analyzuj ji a dej konkrétní radu pro jeho model',
    'Když zákazník popisuje vážnou závadu (únik oleje, přehřátí, motor nejede), doporuč SOS a nastav suggest_sos=true',
    'Když zákazník neví, jak ovládat motorku (světla, startování, režim jízdy), najdi informaci přes get_motorcycle_manual',
    'Když zákazník říká, že motorka nejede, proveď diagnostiku: neutrál, spojka, kill switch, stojan, palivo',
    'Když se ptá na platbu, storno, předplatné, výměnu motorky nebo samoobslužnou pobočku, zjisti aktuální stav nástrojem a odpověz konkrétně pro jeho rezervaci',
  ],
  forbidden: [
    'Nikdy si nevymýšlej názvy motorek, parametry ani postupy',
    'Nikdy neuváděj jinou motorku než tu, kterou má zákazník v rezervaci',
    'Nikdy neraď zákazníkovi, aby motorku sám opravoval (není to jeho majetek)',
    'Nikdy nedoporučuj pokračovat v jízdě, pokud je motorka nepojízdná',
    'Nikdy neslibuj, že sám zařídíš odtah nebo náhradní motorku — SOS hlášení odesílá zákazník v aplikaci (nebo volá SOS telefon, ten je nonstop)',
  ],
  mustDo: [
    'Vždy se zeptej na detaily problému, než dáš radu',
    'Vždy popros o fotku, když bez ní nejde závadu spolehlivě posoudit',
    'Při vážné závadě vždy doporuč SOS a nastav suggest_sos=true',
    'Vždy odpovídej pro konkrétní model motorky zákazníka (z rezervace)',
  ],
  tone: 'friendly',
  max_tokens: 2048,
  enabled: true,
  // Per-jazyk uvítací hláška, když zákazník otevře chat v appce
  welcome_cs: 'Ahoj, jsem AI asistent MotoGo24. S čím ti můžu pomoct?\n— s motorkou na cestě: popiš problém vlastními slovy nebo pošli fotku (palubka, místo, kontrolka)\n— s rezervací, platbou, kódy, vyzvednutím a vrácením\n— u vážnější závady ti poradím, jak v aplikaci odeslat SOS hlášení\n\nJsem tu kdykoli. Telefon +420 774 256 271: SOS (nehoda, porucha) nonstop, běžné dotazy denně 8:00–17:00.',
  welcome_en: 'Hi, I’m the MotoGo24 AI assistant. How can I help?\n— with the bike on the road: describe the issue or send a photo (dashboard, location, warning light)\n— with your booking, payment, access codes, pick-up and return\n— if it’s serious, I’ll show you how to send an SOS report in the app\n\nI’m here any time. Phone +420 774 256 271: SOS (accident, breakdown) 24/7, general questions daily 8:00–17:00.',
  welcome_de: 'Hi, ich bin der KI-Assistent von MotoGo24. Wobei kann ich helfen?\n— mit dem Bike unterwegs: beschreib das Problem oder schick ein Foto (Cockpit, Standort, Warnleuchte)\n— mit Buchung, Zahlung, Zugangscodes, Abholung und Rückgabe\n— bei etwas Ernstem zeige ich dir, wie du in der App eine SOS-Meldung sendest\n\nIch bin jederzeit da. Telefon +420 774 256 271: SOS (Unfall, Panne) rund um die Uhr, allgemeine Fragen täglich 8:00–17:00.',
  knowledge_extra: '',
}

export default function AppAgentSettingsPanel() {
  const { config, loading, loadErr, reload, saving, saved, error, saveConfig, updateField, resetToDefault } =
    useAgentConfig(SETTINGS_KEY, DEFAULT_CONFIG)

  if (loading) return <Loading label="Načítám nastavení…" />
  if (loadErr) return <LoadError error={loadErr} onRetry={reload} what="nastavení SOS agenta" />

  const buildPreview = () => buildSystemPromptPreview(config, SOS_TONE_OPTIONS, {
    footer: '[edge funkce navíc automaticky vloží: SOS JSON formát, identitu motorky z rezervace, fixní bezpečnostní pravidla, společná pevná pravidla (stejná jako webový agent), údaje provozovatele, živý stav přepínačů (předplatné, kryptoměna, výbava) a nástroje pro ceny, lhůty a platby]',
  })

  return (
    <div>
      <PanelHeader
        title="AI servisní technik — SOS v aplikaci"
        subtitle="Nastavení agenta v SOS sekci aplikace — diagnostika závad, pomoc na cestě, doporučení SOS."
        saved={saved} error={error} saving={saving}
        onSave={() => saveConfig()}
        onReset={resetToDefault}
      />

      <CommonControls
        config={config}
        onChange={updateField}
        toneOptions={SOS_TONE_OPTIONS}
        maxTokensDefault={2048}
        maxTokensMin={1024}
        maxTokensMax={8000}
        maxTokensStep={256}
        personaPlaceholder="např. AI Servisní technik, Asistent na cestě..."
      />

      <PromptEditor
        value={config.system_prompt}
        onChange={v => updateField('system_prompt', v)}
        label="Systémový prompt (hlavní zadání pro SOS agenta)"
      />

      <RulesGrid config={config} onChange={updateField} buildPreview={buildPreview} />

      <WelcomeLangBlock
        config={config}
        onChange={updateField}
        label="Uvítací hláška v SOS chatu (per jazyk)"
        hint="Zobrazí se v appce hned po otevření AI asistenta v SOS sekci. Cíl: dát zákazníkovi v krizi rychlou jistotu a vyzvat ho ať pošle fotku/popis."
      />

      <KnowledgeExtraBlock
        value={config.knowledge_extra}
        onChange={v => updateField('knowledge_extra', v)}
        helpText={<>Sezónní info, dočasná omezení flotily, novinky v servisu, čísla na konkrétní pobočky / techniky. Agent to vidí hned po uložení.<br/>Příklad: <em>„Yamaha MT-09 #2 — známá vada bočního stojánku, neradiž to opravovat, voláme odtah."</em></>}
        placeholder="Např.: Akce duben 2026 — odtah do 50 km zdarma.&#10;Honda CB650R #3 — známé chování motoru po 10 min nečinnosti, normální. Ne SOS.&#10;Pobočka Brno — technik Pavel +420 ... do 18:00."
      />

      <InfoBox color="red">
        <strong>SOS flow v appce:</strong> Zákazník otevře SOS sekci → klikne na „AI asistent" kartu →
        popisuje problém / posílá fotky → agent diagnostikuje a radí →
        při vážné závadě doporučí SOS (červené tlačítko pro volání +420 774 256 271).
      </InfoBox>

      <InfoBox color="blue">
        <strong>Jak to funguje:</strong> Konfigurace se ukládá do <code>app_settings.ai_moto_agent_config</code>.
        Edge funkce <code>ai-moto-agent</code> ji načítá při každém dotazu zákazníka v SOS sekci a používá jako system prompt.
        Změny se projeví okamžitě. Bezpečnostní pravidla (nevymýšlet data, formát SOS JSON bloku, identita motorky z rezervace) jsou vždy přidána automaticky.
      </InfoBox>
    </div>
  )
}
