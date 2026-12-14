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

// proměnná → [co znamená, vzorová hodnota pro náhled]
export const SUB_VAR_INFO = {
  subscription_number: ['Číslo předplatného (řada PP-RRRR-NNNN)', 'PP-2026-0042'],
  customer_name: ['Jméno a příjmení zákazníka (profil)', 'Jan Novák'],
  customer_birth_date: ['Datum narození zákazníka', '12. 3. 1988'],
  customer_address: ['Adresa zákazníka (ulice, město, PSČ, stát)', 'Dlouhá 12, Brno, 602 00, Česká republika'],
  customer_email: ['E-mail zákazníka', 'jan.novak@example.com'],
  customer_phone: ['Telefon zákazníka', '+420 777 123 456'],
  plan_name: ['Název tarifu (kopie při uzavření)', 'STANDARD'],
  max_rental_days: ['Nejdelší výpůjčka v tarifu (dny)', '4'],
  pause_days: ['Pauza mezi výpůjčkami (dny)', '9'],
  max_future_bookings: ['Nejvyšší počet budoucích rezervací', '3'],
  price_monthly: ['Cena za měsíc (včetně „Kč“)', '7 790 Kč'],
  price_period: ['Cena za celé období — u roční platby už po slevě (včetně „Kč“)', '84 132 Kč'],
  annual_discount_pct: ['Sleva při roční platbě v procentech (jen číslo)', '10'],
  billing_label: ['Způsob úhrady celou větou: „jednorázově — …“ / „ve 12 měsíčních splátkách po …“', 'jednorázově — 84 132 Kč'],
  branches_label: ['Kde lze půjčovat: „samoobslužné pobočky“ / „všechny pobočky — samoobslužné i s obsluhou“', 'samoobslužné pobočky'],
  delivery_km_rate: ['Cena přistavení za kilometr pro předplatitele (včetně „Kč“)', '20 Kč'],
  contract_date: ['Datum uzavření smlouvy', '14. 12. 2026'],
  consent_at: ['Datum udělení souhlasu zákazníka (smlouva, podmínky)', '14. 12. 2026'],
  contract_place: ['Místo uzavření smlouvy', 'Mezné'],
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

/** HTML se vzorovými hodnotami místo {{proměnných}} (jen náhled — neukládá se). Neznámé proměnné zůstanou viditelné. */
export function fillSampleVars(html, vars) {
  const ok = new Set(vars || Object.keys(SUB_VAR_INFO))
  return String(html || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => (ok.has(k) && SUB_VAR_INFO[k] ? SUB_VAR_INFO[k][1] : m))
}

/** Přepínač náhledu „vzorové údaje / proměnné“. */
export function SampleToggle({ on, onChange }) {
  return (
    <label className="flex items-center gap-2 text-sm font-bold cursor-pointer mb-2" style={{ color: '#1a2e22' }}>
      <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} /> Náhled se vzorovými údaji (jak smlouvu uvidí zákazník)
    </label>
  )
}

/** Seznam proměnných šablony s popisem + upozornění na neznámé (server je nedosadí) a nepoužité. */
export function TemplateVarsHelp({ vars, content }) {
  const [open, setOpen] = useState(false)
  const inText = used(content)
  const unknown = inText.filter(v => !vars.includes(v))
  const unusedKey = ['subscription_number', 'customer_name', 'plan_name', 'contract_date'].filter(v => vars.includes(v) && !inText.includes(v))
  return (
    <div data-sub-template-vars>
      {unknown.length > 0 && (
        <div className="p-2 rounded-card mb-2" style={{ background: '#fee2e2', border: '1px solid #fca5a5', color: '#b91c1c', fontSize: 13 }}>
          <strong>Neznámé proměnné:</strong> {unknown.map(v => `{{${v}}}`).join(', ')} — server je nedosadí a ve smlouvě zůstanou doslova. Opravte název podle seznamu níže.
        </div>
      )}
      {content && unusedKey.length > 0 && (
        <div className="p-2 rounded-card mb-2" style={{ background: '#fef3c7', border: '1px solid #fcd34d', color: '#92400e', fontSize: 13 }}>
          V textu chybí {unusedKey.map(v => `{{${v}}}`).join(', ')} — smlouva by neobsahovala {unusedKey.length === 1 ? 'tento údaj' : 'tyto údaje'}.
        </div>
      )}
      <button type="button" onClick={() => setOpen(o => !o)} className="text-sm font-extrabold cursor-pointer underline" style={{ background: 'none', border: 'none', padding: 0, color: '#1a2e22' }}>
        {open ? '▾' : '▸'} Proměnné smlouvy ({vars.length}) — co která znamená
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
            Lhůty uvedené v textu musí souhlasit s nastavením předplatného (Předplatné → Tarify a nastavení).
          </div>
        </div>
      )}
    </div>
  )
}
