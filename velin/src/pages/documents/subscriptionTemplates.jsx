import { useState } from 'react'

// Smluvní šablony předplatného (P5a / P5b §B) — popis proměnných, kontrola a náhled se vzorovými údaji.
// Text smlouvy se upravuje ve Velínu (Dokumenty → Smluvní texty); hodnoty dosazuje server při uzavření smlouvy
// (edge _shared/subscription/docs.ts) z KOPIE parametrů na řádku předplatného a z profilu zákazníka.

/** Server hledá nejdřív znění podle platby (…_annual / …_monthly), teprve pak společné — karty jen když v DB existují. */
export const SUB_VARIANT_TYPES = [
  { type: 'subscription_contract_annual', label: 'Smlouva o předplatném — roční platba', icon: '🎫', description: 'Znění smlouvy pro předplatné placené jednorázově na rok. Má PŘEDNOST před společnou smlouvou o předplatném.' },
  { type: 'subscription_contract_monthly', label: 'Smlouva o předplatném — měsíční splátky', icon: '🎫', description: 'Znění smlouvy pro předplatné placené v měsíčních splátkách. Má PŘEDNOST před společnou smlouvou o předplatném.' },
]
export const isSubTemplate = (type) => String(type || '').startsWith('subscription_') || type === 'rental_contract_subscription_note'

// Proměnné, které server do šablon SKUTEČNĚ dosazuje — opsáno z edge (jediný zdroj pravdy):
//  • smlouva: _shared/subscription/contract.ts `contractVars`
//  • dodatek: tytéž + `amendmentFor` (previous_plan_name, upgrade_amount, effective_date, amendment_date, period_end)
//  • rámeček v nájemní smlouvě / protokolu: generate-document/subscription-note.ts `subNoteVars`
// Částky dosazuje server BEZ měny („Kč“ je v textu šablony); nevyplněná proměnná se nevytiskne vůbec.
const TERM_VARS = [
  'period_months', 'pending_days', 'withdrawal_days', 'first_use_day', 'late_cancel_hours', 'booking_cancel_hours', 'switch_grace_days',
  'switch_grace_days_label', 'renewal_charge_days_label',
  'renewal_notice_days_label', 'dunning_suspend_day', 'dunning_reminders_label', 'dunning_accelerate_after_days', 'dunning_accelerated_due_days',
  'delivery_base_fee_label', 'self_service_delivery_text', 'self_service_delivery_clause',
]
const CONTRACT_VARS = [
  'subscription_number', 'customer_name', 'customer_birth_date', 'customer_address', 'customer_email', 'customer_phone',
  // totožnost a řidičský průkaz — stejné proměnné jako nájemní smlouva (generate-document/vars.ts)
  'customer_dob', 'customer_id_number', 'customer_id_expiry', 'customer_license', 'customer_license_group', 'customer_license_expiry',
  'plan_name', 'max_rental_days', 'pause_days', 'max_future_bookings', 'price_monthly', 'price_period', 'annual_discount_pct',
  'billing_label', 'branches_label', 'delivery_km_rate', 'contract_date', 'consent_at', 'contract_place',
  // lhůty a počty z Předplatné → Nastavení + základ dopravy tarifu (edge _shared/subscription/contract-terms.ts, 2026-12-17)
  ...TERM_VARS,
]
export const SUB_TEMPLATE_VARS = {
  subscription_contract: CONTRACT_VARS,
  subscription_amendment: ['amendment_date', 'effective_date', 'previous_plan_name', 'upgrade_amount', 'period_end', ...CONTRACT_VARS],
  rental_contract_subscription_note: ['sub_plan_name', 'sub_number', 'sub_covered_days', 'sub_extra_days', 'sub_extra_price', 'delivery_fee', 'extras_price', 'total_price'],
}
for (const v of SUB_VARIANT_TYPES) SUB_TEMPLATE_VARS[v.type] = CONTRACT_VARS
// údaje, bez kterých dokument nedává smysl (upozornění „v textu chybí“)
const KEY_VARS = {
  subscription_amendment: ['subscription_number', 'customer_name', 'plan_name', 'previous_plan_name', 'upgrade_amount', 'effective_date'],
  rental_contract_subscription_note: ['sub_plan_name', 'sub_number', 'total_price'],
}
const KEY_DEFAULT = ['subscription_number', 'customer_name', 'customer_id_number', 'customer_license', 'plan_name', 'contract_date']

// proměnná → [co znamená, vzorová hodnota pro náhled]
export const SUB_VAR_INFO = {
  subscription_number: ['Číslo předplatného (řada PP-RRRR-NNNN)', 'PP-2026-0042'],
  customer_name: ['Jméno a příjmení zákazníka (profil)', 'Jan Novák'],
  customer_birth_date: ['Datum narození zákazníka', '12. 3. 1988'],
  customer_address: ['Adresa zákazníka (ulice, město, PSČ, stát)', 'Dlouhá 12, Brno, 602 00, Česká republika'],
  customer_email: ['E-mail zákazníka', 'jan.novak@example.com'],
  customer_phone: ['Telefon zákazníka', '+420 777 123 456'],
  customer_dob: ['Datum narození zákazníka (jako v nájemní smlouvě; chybí → „—“)', '12. 3. 1988'],
  customer_id_number: ['Číslo OP / pasu (profil; chybí → „—“)', '123456789'],
  customer_id_expiry: ['Platnost OP / pasu — jen z ověření dokladu, jako v nájemní smlouvě (jinak „—“)', '3. 2. 2031'],
  customer_license: ['Číslo řidičského průkazu (profil; chybí → „—“)', 'EK123456'],
  customer_license_group: ['Skupiny řidičského oprávnění (profil)', 'A2, B'],
  customer_license_expiry: ['Platnost řidičského průkazu (profil)', '5. 4. 2033'],
  plan_name: ['Název tarifu (kopie při uzavření; v dodatku NOVÝ tarif)', 'STANDARD'],
  max_rental_days: ['Nejdelší výpůjčka v tarifu (dny)', '4'],
  pause_days: ['Pauza mezi výpůjčkami (dny)', '9'],
  max_future_bookings: ['Nadcházejících rezervací najednou (nejvýše)', '3'],
  price_monthly: ['Cena za měsíc — jen číslo, „Kč“ pište do textu', '7 790'],
  price_period: ['Cena za celé období, u roční platby už po slevě — jen číslo', '84 132'],
  annual_discount_pct: ['Sleva při roční platbě v procentech (jen číslo)', '10'],
  billing_label: ['Způsob úhrady celou větou včetně částky a „Kč“: „jednorázově — …“ / „ve 12 měsíčních splátkách po …“', 'jednorázově — 84 132 Kč'],
  branches_label: ['Kde lze půjčovat: „samoobslužné pobočky“ / „všechny pobočky — samoobslužné i s obsluhou“', 'samoobslužné pobočky'],
  delivery_km_rate: ['Cena přistavení za kilometr pro předplatitele — jen číslo', '20'],
  contract_date: ['Datum uzavření smlouvy o předplatném', '14. 12. 2026'],
  consent_at: ['Datum udělení souhlasu zákazníka (smlouva, podmínky)', '14. 12. 2026'],
  contract_place: ['Místo uzavření smlouvy', 'Mezné'],
  // Předplatné → Nastavení (hodnota v okamžiku vystavení smlouvy) a základ dopravy tarifu
  period_months: ['Délka období v měsících (Nastavení: Délka období)', '12'],
  pending_days: ['Za kolik dní propadne nezaplacená objednávka (Nastavení)', '7'],
  withdrawal_days: ['Lhůta pro odstoupení ve dnech (Nastavení)', '14'],
  first_use_day: ['Kolikátým dnem od uzavření lze začít čerpat bez žádosti (= lhůta pro odstoupení + 1) — pište „{{first_use_day}}. dnem“', '15'],
  late_cancel_hours: ['Pozdní storno — kolik hodin před začátkem už pauza běží (Nastavení)', '48'],
  booking_cancel_hours: ['Kolik hodin před začátkem se ruší výpůjčka při dluhu / nevyřešené kolizi (Nastavení: Zrušení výpůjčky při dluhu)', '24'],
  switch_grace_days: ['Obnovení kartou — kolik dní po konci období se čeká na platbu (Nastavení)', '3'],
  switch_grace_days_label: ['Totéž s jednotkou — „3 dny“ (Nastavení: Obnovení kartou — čekání na první platbu)', '3 dny'],
  renewal_charge_days_label: ['Kolik dní před koncem období se strhává / posílá výzva k obnovení — „3 dny“ (Nastavení: Stržení obnovení)', '3 dny'],
  renewal_notice_days_label: ['Upozornění na obnovení celou frází (Nastavení: Upozornění na obnovení)', '30 dnů a znovu 7 dnů'],
  dunning_suspend_day: ['Den prodlení, kdy se čerpání pozastaví (Nastavení: Pozastavení)', '30'],
  dunning_reminders_label: ['Kolikrát je zákazník upomenut před pozastavením (počet upomínek do dne pozastavení)', 'třikrát'],
  dunning_accelerate_after_days: ['Za kolik dní od pozastavení nastane zesplatnění (Zesplatnění − Pozastavení)', '30'],
  dunning_accelerated_due_days: ['Splatnost zesplatněné částky ve dnech (Nastavení)', '15'],
  delivery_base_fee_label: ['Základní poplatek za přistavení: „základní poplatek podle ceníku“ / „základní poplatek 300 Kč“ (tarif: Základ dopravy)', 'základní poplatek podle ceníku'],
  self_service_delivery_text: ['Doplněk do tabulky tarifu, když je zapnuté přistavení ze samoobslužných poboček („; i ze samoobslužných poboček“), jinak prázdné', '; i ze samoobslužných poboček'],
  self_service_delivery_clause: ['Věta čl. 4.6 o přistavení ze samoobslužných poboček (začíná mezerou, jinak prázdné) — pište „podle čl. 4.1{{self_service_delivery_clause}}.“', ' a může si přistavení a odvoz objednat i z poboček samoobslužných, ze kterých je jinak Poskytovatel nenabízí'],
  // dodatek při přechodu na vyšší tarif
  amendment_date: ['Datum dodatku (= den přijetí doplatku)', '2. 3. 2027'],
  effective_date: ['Den účinnosti změny tarifu (= den přijetí doplatku)', '2. 3. 2027'],
  previous_plan_name: ['Dosavadní (nižší) tarif', 'BASIC'],
  upgrade_amount: ['Doplatek za zbytek období — jen číslo', '12 450'],
  period_end: ['Konec běžícího období předplatného', '13. 12. 2027'],
  // rámeček v nájemní smlouvě / předávacím protokolu u výpůjčky z předplatného
  sub_plan_name: ['Název tarifu předplatného', 'STANDARD'],
  sub_number: ['Číslo předplatného', 'PP-2026-0042'],
  sub_covered_days: ['Počet dní výpůjčky krytých tarifem', '4'],
  sub_extra_days: ['Počet dní nad rámec tarifu', '1'],
  sub_extra_price: ['Cena za dny navíc (jen číslo, „Kč“ je v textu)', '2 490'],
  delivery_fee: ['Cena přistavení a odvozu (jen číslo)', '600'],
  extras_price: ['Další placené služby (jen číslo)', '0'],
  total_price: ['Celkem k úhradě za výpůjčku (jen číslo)', '3 090'],
}

const used = (html) => [...new Set((String(html || '').match(/\{\{\s*(\w+)\s*\}\}/g) || []).map(m => m.replace(/[{}\s]/g, '')))]

/**
 * HTML se vzorovými hodnotami místo {{proměnných}} (jen náhled — neukládá se). Neznámé proměnné zůstanou viditelné.
 * Vzor = roční platba: odstavce `data-only="monthly"` se vypustí stejně, jako to dělá server (fillContract).
 */
export function fillSampleVars(html, vars) {
  const ok = new Set(vars || Object.keys(SUB_VAR_INFO))
  return String(html || '').replace(/<(p|div|li|tr)\b[^>]*\bdata-only="monthly"[^>]*>[\s\S]*?<\/\1>\s*/g, '').replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => (ok.has(k) && SUB_VAR_INFO[k] ? SUB_VAR_INFO[k][1] : m))
}

/** Přepínač náhledu „vzorové údaje / proměnné“. */
export function SampleToggle({ on, onChange }) {
  return (
    <label className="flex items-center gap-2 text-sm font-bold cursor-pointer mb-2" style={{ color: '#1a2e22' }}>
      <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} /> Náhled se vzorovými údaji (jak dokument uvidí zákazník; vzor = roční platba)
    </label>
  )
}

/** Seznam proměnných šablony s popisem + upozornění na neznámé (server je nedosadí) a nepoužité. */
export function TemplateVarsHelp({ vars, content, type = '' }) {
  const [open, setOpen] = useState(false)
  const inText = used(content)
  const unknown = inText.filter(v => !vars.includes(v))
  const unusedKey = (KEY_VARS[type] || KEY_DEFAULT).filter(v => vars.includes(v) && !inText.includes(v))
  return (
    <div data-sub-template-vars>
      {unknown.length > 0 && (
        <div className="p-2 rounded-card mb-2" style={{ background: '#fee2e2', border: '1px solid #fca5a5', color: '#b91c1c', fontSize: 13 }}>
          <strong>Neznámé proměnné:</strong> {unknown.map(v => `{{${v}}}`).join(', ')} — server je nedosadí a ve smlouvě zůstanou doslova. Opravte název podle seznamu níže.
        </div>
      )}
      {content && unusedKey.length > 0 && (
        <div className="p-2 rounded-card mb-2" style={{ background: '#fef3c7', border: '1px solid #fcd34d', color: '#92400e', fontSize: 13 }}>
          V textu chybí {unusedKey.map(v => `{{${v}}}`).join(', ')} — dokument by neobsahoval {unusedKey.length === 1 ? 'tento údaj' : 'tyto údaje'}.
        </div>
      )}
      <button type="button" onClick={() => setOpen(o => !o)} className="text-sm font-extrabold cursor-pointer underline" style={{ background: 'none', border: 'none', padding: 0, color: '#1a2e22' }}>
        {open ? '▾' : '▸'} Proměnné dokumentu ({vars.length}) — co která znamená
      </button>
      {open && (
        <div className="mt-2 rounded-card" style={{ border: '1px solid #d4e8e0', maxHeight: 260, overflowY: 'auto' }}>
          {vars.map(v => (
            <div key={v} className="flex flex-wrap gap-x-3 gap-y-0.5 items-baseline" style={{ padding: '5px 10px', borderBottom: '1px solid #eef5f1', fontSize: 13 }}>
              <code style={{ color: inText.includes(v) ? '#166534' : '#475569', fontWeight: 700 }}>{`{{${v}}}`}</code>
              <span style={{ color: '#1a2e22', flex: '1 1 240px' }}>{SUB_VAR_INFO[v]?.[0] || '—'}</span>
              <span style={{ color: '#6b8c7a' }}>např. {SUB_VAR_INFO[v]?.[1] || '—'}</span>
            </div>
          ))}
          <div style={{ padding: '6px 10px', fontSize: 12, color: '#6b8c7a' }}>
            Zeleně = proměnná je v textu použitá. Vkládají se z menu „+ Proměnná…“ v liště editoru. Provozovatel se ve smlouvě píše doslova (ne proměnnou).
            Lhůty a počty z nastavení předplatného nepište číslem — vložte jejich proměnnou, server dosadí hodnotu platnou při vystavení. Částky server dosazuje bez měny —
            „Kč“ pište do textu za proměnnou. Odstavec s atributem <code>data-only="annual"</code> / <code>data-only="monthly"</code> se tiskne jen u dané úhrady.
          </div>
        </div>
      )}
    </div>
  )
}
