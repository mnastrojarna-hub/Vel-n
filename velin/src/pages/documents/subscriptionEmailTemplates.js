// MotoGo24 — Velín → Dokumenty → E-mailové šablony: šablony PŘEDPLATNÉHO (P6). Šablony jsou v email_templates
// (seed SQL předplatného / edge send-subscription-email), tady jen metadata karet (kategorie, spouštěč, přílohy, popis)
// a ukázkové hodnoty pro náhled. Dokud šablony v DB nejsou, karta se neobjeví (seznam se bere z DB).

export const SUBSCRIPTION_CATEGORY = { value: 'subscription', label: 'Předplatné', color: '#5b21b6', bg: '#ede9fe' }

const MANAGE = ' Každý e-mail má tlačítko „Spravovat předplatné“ ({{manage_url}}). Vykání, bez DPH.'
const meta = (trigger, attachments, info) => ({ category: SUBSCRIPTION_CATEGORY.value, categoryLabel: SUBSCRIPTION_CATEGORY.label, trigger, attachments, info: info + MANAGE })

const META = {
  subscription_confirmed: meta('Aktivace předplatného (připsána první splátka / roční platba)', 'Doklad o platbě, smlouva o předplatném (povinná)',
    'Hlavní potvrzení: tarif, číslo smlouvy, platnost, úhrada, co je v ceně, pauza, pobočky, doprava, od kdy lze čerpat ({{usable_from}}, {{start_note}}). Bez smlouvy se neodešle.'),
  subscription_payment_receipt: meta('Každá další zaplacená splátka', 'Doklad', 'Splátka {{seq}}/12 zaplacena.'),
  subscription_payment_failed: meta('Den 0 — splátka neprošla (1. upomínka)', 'Žádné', 'Výzva zkontrolovat / aktualizovat kartu nebo uhradit hned. Předplatné zatím běží.'),
  subscription_reminder_2: meta('Den 10 po splatnosti', 'Žádné', 'Připomínka + datum pozastavení {{suspend_date}}.'),
  subscription_suspended: meta('Den 30 — pozastavení (3. upomínka)', 'Žádné', 'Pozastaveno, budoucí výpůjčky se ruší 24 h před začátkem, datum zesplatnění {{accelerate_date}}, zbytek {{remaining_total}}.'),
  subscription_final_notice: meta('Den 53 — poslední výzva', 'Žádné', 'Krátké zopakování, datum a částky.'),
  subscription_accelerated: meta('Den 60 — zesplatnění zbytku období', 'Žádné (platební údaje a QR ze serveru)', 'Výzva k úhradě zbývající ceny {{remaining_total}}, splatnost {{due_date}}.'),
  subscription_resumed: meta('Po úhradě dluhu', 'Doklad', 'Předplatné zase běží.'),
  subscription_renewal_notice: meta('30 a 7 dní před koncem období', 'Žádné', 'Obnovení na další rok: tarif {{next_plan_name}}, cena {{next_price_line}}; u karty datum stržení {{charge_date}}, u převodu / krypta výzva zaplatit.'),
  subscription_renewal_failed: meta('Stržení první platby nového období neprošlo', 'Žádné', 'Do {{grace_until}} zkusíme znovu; když neprojde, předplatné skončí bez dluhu.'),
  subscription_renewed: meta('Po zaplacení první platby nového období', 'Doklad', 'Obnoveno do {{ends_at}}.'),
  subscription_ended: meta('Konec bez obnovení', 'Žádné', 'Poděkování, pozvánka zpět.'),
  subscription_upgraded: meta('Po zaplacení doplatku za vyšší tarif', 'Dodatek ke smlouvě, doklad', 'Nové parametry tarifu {{plan_name}} a doplatek.'),
  subscription_withdrawn: meta('Odstoupení do 14 dnů', 'Opravný doklad', 'Poměrná část {{used_amount}}, vracíme {{refund_amount}} {{refund_how}} do 14 dnů.'),
  subscription_conflict: meta('Pozdní vrácení rozbilo další výpůjčku z předplatného', 'Žádné', 'Volby: přesunout zdarma · zrušit zdarma · ponechat za běžnou cenu {{commercial_price}}; bez volby se 24 h před začátkem zruší.'),
  subscription_booking_cancelled_due: meta('Zrušení výpůjčky kvůli pozastavení', 'Žádné', 'Důvod a jak obnovit.'),
  subscription_auto_renew_off: meta('Zákazník vypnul automatické obnovení', 'Žádné', 'Platí do {{ends_at}}, lze zapnout zpět.'),
  subscription_admin_notice: meta('Obsluze na info@: nové předplatné, zesplatnění, odstoupení', 'Žádné', 'Krátká tabulka + odkaz do Velínu (Předplatné).'),
}

export const isSubscriptionSlug = (slug) => /^(web_)?subscription_/.test(String(slug || ''))

// Český název karty tam, kde šablona v databázi nese jako název jen svůj kód (subscription_reminder_2).
const NAMES = { subscription_reminder_2: 'Předplatné — 2. upomínka (neuhrazená splátka)' }
/** Název šablony pro Velín: název z databáze; když chybí nebo je to jen kód šablony, český název. */
export function templateDisplayName(t) {
  const name = String(t?.name || '').trim()
  const slug = String(t?.slug || '')
  if (name && name !== slug && name !== slug.replace(/^web_/, '')) return name
  const label = NAMES[slug.replace(/^web_/, '')]
  return label ? (slug.startsWith('web_') ? `${label} (web)` : label) : (name || slug)
}

export function subscriptionTemplateMeta(slug) {
  if (!isSubscriptionSlug(slug)) return null
  const base = String(slug).replace(/^web_/, '')
  return META[base] || meta('—', '—', 'Šablona předplatného.')
}

const SAMPLE = {
  plan_name: 'STANDARD', subscription_number: 'PP-2026-0001', starts_at: '1. 3. 2027', ends_at: '28. 2. 2028', billing_label: 'měsíčně kartou',
  next_payment_line: 'Další splátka 7 790 Kč bude stržena 1. 4. 2027.', price_monthly: '7 790', max_rental_days: '4', pause_days: '9',
  max_future_bookings: '3', branches_label: 'samoobslužné pobočky', delivery_km_rate: '20', standard_km_rate: '40', usable_from: '15. 3. 2027',
  start_note: 'První jízdu můžete zahájit od 15. 3. 2027.', next_payment_date: '1. 4. 2027', seq: '2', amount: '7 790', suspend_date: '31. 3. 2027',
  due_total: '7 790', accelerate_date: '30. 4. 2027', remaining_total: '62 320', due_date: '15. 5. 2027', next_plan_name: 'STANDARD',
  next_price_line: '7 790 Kč měsíčně', charge_date: '25. 2. 2028', next_price: '86 004', grace_until: '28. 2. 2028', used_amount: '1 039',
  refund_amount: '6 751', refund_how: 'na kartu', commercial_price: '6 200', booking_number: 'A1B2C3D4', pause_until: '20. 6. 2027',
  manage_url: 'https://www.motogo24.cz/moje-predplatne',
}

export function subscriptionSampleVars(slug, base) {
  return isSubscriptionSlug(slug) ? { ...base, ...SAMPLE } : base
}
