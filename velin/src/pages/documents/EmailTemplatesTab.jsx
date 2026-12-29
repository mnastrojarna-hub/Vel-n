import { useState, useEffect, useRef, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Modal from '../../components/ui/Modal'
import Badge from '../../components/ui/Badge'
import RichTextEditor from '../../components/ui/RichTextEditor'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import { GOOGLE_REVIEW_URL_DEFAULT, googleOnlyReviewLinks } from '../../lib/reviewLinks'
// Výpůjčka výbavy (rezervace bez motorky): metadata + ukázkové proměnné gear šablon
import { GEAR_CATEGORY, gearTemplateMeta, sampleVarsFor } from './gearEmailTemplates'
// Předplatné (P6): metadata + ukázkové proměnné šablon subscription_*
import { SUBSCRIPTION_CATEGORY, subscriptionTemplateMeta, subscriptionSampleVars, templateDisplayName } from './subscriptionEmailTemplates'
import { loadCompanyInfo, currentIssuer, companyDocVars, formatIban, registerFooterLine } from '../../lib/company'
import { staffErr } from '../../lib/staffError'
import { Loading, LoadError } from '../../components/ui/States'
import { must } from '../finance/financeUi'
import { askText } from '../../lib/ask'

const SAMPLE_VARS = {
  // Booking email vars
  booking_number: 'A1B2C3D4', customer_name: ' Jan Novák', moto_model: 'BMW R 1200 GS Adventure',
  motorcycle: 'BMW R 1200 GS Adventure', start_date: '15. 6. 2026', end_date: '18. 6. 2026',
  total_price: '7 800',
  resume_link: 'https://www.motogo24.cz/#/rezervace?resume=abc123',
  voucher_code: 'MGABC123 (3 000 Kč)', voucher_amount: '3 000', voucher_value: '3 000',
  voucher_expiry: '15. 6. 2029', order_number: 'OBJ-2026-01001', discount_code: 'DIKY200',
  // Recenze jen na Googlu — edge send-booking-email posílá i FB/IG proměnné jako Google odkaz.
  google_review_url: GOOGLE_REVIEW_URL_DEFAULT, facebook_review_url: GOOGLE_REVIEW_URL_DEFAULT, instagram_review_url: GOOGLE_REVIEW_URL_DEFAULT,
  google_review_link: GOOGLE_REVIEW_URL_DEFAULT, facebook_review_link: GOOGLE_REVIEW_URL_DEFAULT,
  site_url: 'https://www.motogo24.cz', price_difference: '-1 200',
  // Invoice email vars
  invoice_number: 'ZF-2026-0001', invoice_type: 'Zálohová faktura',
  issue_date: '15. 6. 2026', due_date: '29. 6. 2026', variable_symbol: 'ZF-2026-0001',
  // Document template vars (smlouva, VOP)
  customer_email: 'jan.novak@email.cz', customer_phone: '+420 777 123 456',
  customer_address: 'Hlavní 123, 110 00 Praha 1', customer_street: 'Hlavní 123',
  customer_city: 'Praha 1', customer_zip: '110 00', customer_country: 'Česká republika',
  customer_ico: '12345678', customer_dic: 'CZ12345678',
  customer_license: 'EA123456', customer_license_expiry: '15. 6. 2030',
  customer_license_group: 'A2', customer_dob: '15. 3. 1990', customer_id_number: '123456789',
  moto_brand: 'BMW', moto_spz: '1A2 3456', moto_vin: 'WB10408C07ZE12345', moto_year: '2024',
  moto_category: 'Cestovní', moto_engine: '1170 ccm', moto_power: '92 kW', moto_color: 'Černá',
  days: '3', daily_rate: '2 600,00', rental_price: '7 800,00',
  extras_price: '500,00', extras_list: 'Helma L ×1 — 200,00 Kč, Rukavice M ×1 — 100,00 Kč',
  delivery_fee: '1 500,00', discount_amount: '200,00', deposit: '10 000,00',
  insurance: '500,00', insurance_type: 'Základní', pickup_time: '10:00',
  pickup_method: 'Přistavení', pickup_address: 'Hlavní 123, Praha 1',
  return_method: 'Na pobočce', return_address: 'Mezná 9, 393 01 Pelhřimov',
  branch_name: 'Pobočka Mezná', branch_address: 'Mezná 9, 393 01 Pelhřimov',
  today: '30. 3. 2026',
  // company_* a platební údaje (účet, IBAN, banka, QR) doplňuje companySampleVars() níže
  // Time & period
  start_time: '10:00', end_time: '10:00', rental_period: '3 dny',
  total_price_words: 'sedm tisíc osm set korun českých',
  pickup_location: 'Mezná 9, 393 01 Pelhřimov', return_location: 'Mezná 9, 393 01 Pelhřimov',
  // Cancellation vars
  cancellation_reason: 'Změna plánů', refund_amount: '7 800', refund_percent: '100',
  // Odkazy na tlačítka v mailech (nahrazuje je send-booking-email živě; tady mock pro náhled)
  docs_url: 'https://www.motogo24.cz/rezervace?resume=abc123',
  pay_url: 'https://www.motogo24.cz/rezervace?resume=abc123',
  // QR / bankovní převod (booking_qr_payment) — účet, IBAN, banka a QR viz companySampleVars()
  amount: '7 800 Kč',
  vs: '20260001', lead: 'Děkujeme za rezervaci! Níže najdete platební údaje pro QR platbu nebo bankovní převod.',
  invoice_suffix: '2026-0001',
  // Door codes blok (renderuje send-booking-email dynamicky; mock pro náhled). Pořadí jako u pobočky s bránou:
  // brána → šatna → motorka (řádek brány jen u pobočky s bránou; ukázkové číslice, NE skutečný kód)
  door_codes_block: '<div style="background:#eaf7ea;border:1px solid #74FB71;border-radius:12px;padding:16px;margin:16px 0"><strong>Přístupové kódy</strong><br>Brána (horní schránka, jen pobočka s bránou): <strong>135</strong> · Šatna: <strong>5678</strong> · Motorka: <strong>1234</strong></div>',
}

// Firemní a platební údaje v náhledech = aktuální provozovatel (app_settings.company_info,
// jinak OPERATOR) — jediný zdroj lib/company.js, žádné natvrdo psané údaje.
function companySampleVars() {
  const c = currentIssuer()
  return {
    ...companyDocVars(c), company_web: 'www.motogo24.cz',
    qr_url: `https://api.qrgenerator.cz/spd?size=180&data=SPD*1.0*ACC:${c.iban}*AM:7800.00*CC:CZK*X-VS:20260001`,
    account: c.account, iban: formatIban(c.iban), bank: c.bank,
  }
}

const EMAIL_STATUS = {
  sent: { label: 'Odesláno', color: '#1a8a18', bg: '#dcfce7' },
  failed: { label: 'Chyba', color: '#dc2626', bg: '#fee2e2' },
  queued: { label: 'Ve frontě', color: '#b45309', bg: '#fef3c7' },
  bounced: { label: 'Nedoručeno', color: '#1a2e22', bg: '#f3f4f6' },
}

/** Metadata pro každý slug — kategorie, trigger, přílohy, popis */
const TEMPLATE_META = {
  booking_reserved: {
    category: 'reservation', categoryLabel: 'Rezervace',
    trigger: 'Stripe webhook po platbě',
    attachments: 'ZF, DP, Smlouva, VOP',
    info: 'Odesílá se automaticky zákazníkovi po úspěšné platbě rezervace (web i app). Obsahuje informace k převzetí motorky.',
  },
  booking_abandoned: {
    category: 'reservation', categoryLabel: 'Rezervace',
    trigger: 'Auto-cancel po 4h (web)',
    attachments: 'ZF',
    info: 'Odesílá se automaticky když zákazník na webu nedokončí platbu do 4 hodin. Obsahuje CTA tlačítko pro dokončení.',
  },
  booking_cancelled: {
    category: 'storno', categoryLabel: 'Storno',
    trigger: 'Změna stavu na cancelled (app/web/velín)',
    attachments: 'Dobropis',
    info: 'Odesílá se automaticky při stornování rezervace z jakéhokoliv zdroje. Auto Stripe refund dle storno podmínek (7+ dní=100%, 2-7=50%, <2=0%).',
  },
  booking_completed: {
    category: 'reservation', categoryLabel: 'Rezervace',
    trigger: 'Změna stavu active → completed',
    attachments: 'KF (konečná faktura)',
    info: 'Odesílá se automaticky po dokončení pronájmu (vrácení motorky). Obsahuje žádost o recenzi a slevový kód na příští rezervaci.',
  },
  booking_modified: {
    category: 'reservation', categoryLabel: 'Rezervace',
    trigger: 'Úprava termínu/motorky/místa/času (Velín, web, app)',
    attachments: 'ZF, DP, Smlouva, VOP, Dobropis (při zkrácení)',
    info: 'Odesílá se při jakékoliv změně rezervace — zkrácení, prodloužení, změna motorky, změna místa přistavení nebo času. DB trigger trg_booking_modified_email detekuje UPDATE bookings ze všech kanálů (Velín, web apply_booking_changes RPC, Flutter app) a pošle mail s diff tabulkou Původní vs Nové. Při doplatku se přiloží DP rozdílu, při vratce dobropis.',
  },
  voucher_purchased: {
    category: 'shop', categoryLabel: 'E-shop',
    trigger: 'Stripe webhook po platbě objednávky',
    attachments: 'ZF, DP, Voucher HTML, FV (elektronický)',
    info: 'Odesílá se po zakoupení dárkového poukazu nebo e-shop objednávky. Pro elektronické poukazy obsahuje i konečnou fakturu.',
  },
  sos_incident: {
    category: 'other', categoryLabel: 'Ostatní',
    trigger: 'Vytvoření SOS incidentu (app)',
    attachments: 'Žádné',
    info: 'Odesílá se automaticky zákazníkovi při nahlášení SOS incidentu. Obsahuje omluvu a kontakt na linku pomoci.',
  },
  door_codes: {
    category: 'other', categoryLabel: 'Ostatní',
    trigger: 'Vydání/uvolnění přístupových kódů (DB fn send_door_codes_email → edge send-booking-email)',
    attachments: 'Žádné',
    info: 'Mail s přístupovými kódy. Posílá DB fn send_door_codes_email přes edge send-booking-email (type=door_codes) při vydání kódů (potvrzení s doklady, uvolnění po nahrání dokladů, přesun motorky rezervace na jinou pobočku, ruční uvolnění/dopo­slání z Velína). Kódy jsou stabilní: změna kóje / motorky na téže pobočce kódy nemění (kiosk otevře novou kóji, mail se neposílá); přesun na jinou pobočku přenese stejná čísla (nová jen při kolizi) a zákazník dostane mail s novou pobočkou. Dedup: nový mail jen po vydání / přenesení kódů od posledního mailu. Kódy vkládejte VÝHRADNĚ proměnnou {{door_codes_block}} — u pobočky s bránou (Velké Němčice) vykreslí brána → šatna (dveře č. 8) → motorka + postup, jinak motorka + šatna; bez placeholderu edge blok připojí na konec mailu. Text musí být univerzální pro obslužnou i samoobslužnou pobočku.',
  },
  invoice_advance: {
    category: 'invoice', categoryLabel: 'Faktura',
    trigger: 'Ruční odeslání z Velínu / automaticky',
    attachments: 'Faktura HTML v příloze',
    info: 'E-mail se zálohovou fakturou (ZF/proforma). Odesílá se s fakturou v příloze.',
  },
  invoice_payment_receipt: {
    category: 'invoice', categoryLabel: 'Faktura',
    trigger: 'Ruční odeslání z Velínu / automaticky',
    attachments: 'Doklad HTML v příloze',
    info: 'E-mail s dokladem o přijaté platbě (DP). Odesílá se s dokladem v příloze.',
  },
  invoice_final: {
    category: 'invoice', categoryLabel: 'Faktura',
    trigger: 'Dokončení pronájmu / ruční odeslání',
    attachments: 'Faktura HTML v příloze',
    info: 'E-mail s konečnou fakturou (FV/KF). Odesílá se po dokončení pronájmu nebo ručně z Velínu.',
  },
  invoice_shop_final: {
    category: 'invoice', categoryLabel: 'Faktura',
    trigger: 'Odeslání zboží z Velínu (shipped/delivered)',
    attachments: 'Faktura HTML v příloze',
    info: 'E-mail s konečnou fakturou za e-shop objednávku. Odesílá se při expedici fyzického zboží nebo poukazu z Velínu.',
  },
  // Předávací / škodní protokoly — ručně z detailu rezervace
  handover_protocol_sent: {
    category: 'other', categoryLabel: 'Ostatní',
    trigger: 'Ručně po uložení el. předávacího protokolu (Velín → Rezervace → Dokumenty)',
    attachments: 'Předávací protokol (PDF/HTML v příloze)',
    info: 'Odešle se zákazníkovi po uložení elektronického předávacího protokolu, když operátor potvrdí odeslání. Samotný podepsaný protokol jde v příloze.',
  },
  damage_protocol_sent: {
    category: 'other', categoryLabel: 'Ostatní',
    trigger: 'Ručně po uložení el. protokolu o poškození (Velín → Rezervace → Dokumenty)',
    attachments: 'Protokol o poškození (PDF/HTML v příloze)',
    info: 'Odešle se zákazníkovi po uložení elektronického protokolu o poškození, když operátor potvrdí odeslání. Samotný podepsaný protokol jde v příloze.',
  },
  // Web varianty
  web_booking_reserved: { category: 'reservation', categoryLabel: 'Rezervace', trigger: 'Web platba', attachments: 'ZF, DP, Smlouva, VOP', info: 'Web varianta potvrzení rezervace. Pokud neexistuje, použije se booking_reserved.' },
  web_booking_modified: { category: 'reservation', categoryLabel: 'Rezervace', trigger: 'Úprava rezervace na webu (apply_booking_changes RPC)', attachments: 'ZF, DP, Smlouva, VOP, Dobropis', info: 'Web varianta úpravy rezervace. Posílá se po UPDATE bookings z webu (apply_booking_changes / shorten_booking_with_refund). Pokud neexistuje, použije se booking_modified. DB trigger pokrývá všechny kanály (Velín, web, app, AI agent) jednotně.' },
  web_booking_abandoned: { category: 'reservation', categoryLabel: 'Rezervace', trigger: 'Auto-cancel web 4h', attachments: 'ZF', info: 'Web varianta nedokončené rezervace. Pokud neexistuje, použije se booking_abandoned.' },
  web_booking_cancelled: { category: 'storno', categoryLabel: 'Storno', trigger: 'Storno web rezervace', attachments: 'Dobropis', info: 'Web varianta storna. Pokud neexistuje, použije se booking_cancelled.' },
  web_booking_completed: { category: 'reservation', categoryLabel: 'Rezervace', trigger: 'Dokončení web pronájmu', attachments: 'KF', info: 'Web varianta dokončení. Pokud neexistuje, použije se booking_completed.' },
  web_voucher_purchased: { category: 'shop', categoryLabel: 'E-shop', trigger: 'Web nákup poukazu', attachments: 'ZF, DP, Voucher, FV', info: 'Web varianta nákupu poukazu. Pokud neexistuje, použije se voucher_purchased.' },
  // Nový flow „platba PŘED doklady" (web)
  web_invoice_payment_receipt: { category: 'reservation', categoryLabel: 'Rezervace', trigger: 'Web platba (Stripe webhook / potvrzení QR ve Velíně) — když ještě chybí doklady', attachments: 'ZF, DP', info: 'Web „Platba přijata" — pošle se po zaplacení, dokud chybí doklady. V příloze ZF + DP, zelené tlačítko „Nahrát doklady" ({{docs_url}} → /rezervace?resume). Po doplnění dokladů následuje web_booking_reserved (smlouva + VOP + kódy). Pokud neexistuje, použije se invoice_payment_receipt.' },
  booking_missing_docs: { category: 'reservation', categoryLabel: 'Rezervace', trigger: 'Cron ~30 min po platbě, když chybí doklady', attachments: 'Žádné', info: 'Připomínka „zaplaceno, doplňte doklady". Cron send_abandoned_booking_emails (Path C) ~30 min po potvrzení platby, pokud zákazník nevyplnil doklady. Tlačítko „Nahrát doklady" ({{docs_url}} → /rezervace?resume). Přeskakuje delivery / obslužnou pobočku / dětskou motorku.' },
  web_booking_missing_docs: { category: 'reservation', categoryLabel: 'Rezervace', trigger: 'Cron ~30 min po platbě (web), když chybí doklady', attachments: 'Žádné', info: 'Web varianta připomínky doplnění dokladů. Pokud neexistuje, použije se booking_missing_docs.' },
  booking_qr_payment: { category: 'invoice', categoryLabel: 'Faktura', trigger: 'Volba QR / bankovního převodu (web, krok 2)', attachments: 'ZF (přikládá edge fn qr-payment)', info: 'Platební údaje pro QR platbu / bankovní převod — QR kód ({{qr_url}}), číslo účtu, IBAN, VS, částka. Posílá se hned při volbě QR. ZF přikládá napevno edge funkce qr-payment (ne přes sloupec attachments).' },
}

const CATEGORIES = [
  { value: 'reservation', label: 'Rezervace', color: '#2563eb', bg: '#dbeafe' },
  { value: 'storno', label: 'Storno', color: '#dc2626', bg: '#fee2e2' },
  { value: 'invoice', label: 'Faktura', color: '#b45309', bg: '#fef3c7' },
  { value: 'shop', label: 'E-shop', color: '#7c3aed', bg: '#ede9fe' },
  GEAR_CATEGORY,
  SUBSCRIPTION_CATEGORY,
  { value: 'other', label: 'Ostatní', color: '#1a2e22', bg: '#f3f4f6' },
]
const OTHER_CATEGORY = CATEGORIES.find(c => c.value === 'other')

const CHANNELS = [
  { value: 'app', label: 'App', color: '#0369a1', bg: '#e0f2fe' },
  { value: 'web', label: 'Web', color: '#7c2d12', bg: '#fed7aa' },
  { value: 'shared', label: 'Společné', color: '#374151', bg: '#e5e7eb' },
]

// TRIGGER_CATALOG odstraněn 2026-05-08 — UI checkboxy triggerů byly mrtvé:
// jen 3 DB triggery (trg_send_booking_completed_email / _modified / shop_order_confirmed)
// volaly dispatch_email_event(), zbylých ~34 event slugů v UI nikdo nečetl.
// Spouštěč šablony je dnes pevně dán slug ↔ type mapping v send-booking-email
// a popsaný v TEMPLATE_META[slug].trigger jako informativní text.

/** Povolené přílohy (multi-select v editaci šablony, sloupec attachments jsonb) */
const ATTACHMENT_OPTIONS = [
  { value: 'ZF',       label: 'ZF — Zálohová faktura' },
  { value: 'DP',       label: 'DP — Doklad o platbě' },
  { value: 'KF',       label: 'KF — Konečná faktura' },
  { value: 'Smlouva',  label: 'Smlouva — Nájemní smlouva' },
  { value: 'VOP',      label: 'VOP — Všeobecné obchodní podmínky' },
  { value: 'Dobropis', label: 'Dobropis — vrácení peněz (storno, zkrácení)' },
  { value: 'Voucher',  label: 'Dárkový poukaz' },
  { value: 'eshop_DP', label: 'eshop DP — Doklad o platbě (e-shop)' },
  { value: 'eshop_KF', label: 'eshop KF — Konečná faktura (e-shop)' },
]

/** Zdroj rozliší podle slug prefixu */
function getChannel(slug) {
  if (!slug) return 'shared'
  if (slug.startsWith('web_')) return 'web'
  // Slugy které jsou výhradně pro app/Velin — ostatní jsou shared (faktury, sos, e-shop)
  const appSlugs = ['booking_reserved','booking_abandoned','booking_completed','booking_modified','booking_cancelled','voucher_purchased']
  if (appSlugs.includes(slug)) return 'app'
  return 'shared'
}

function getTemplateMeta(slug) {
  return TEMPLATE_META[slug] || gearTemplateMeta(slug) || subscriptionTemplateMeta(slug) || { category: 'other', categoryLabel: 'Ostatní', trigger: '—', attachments: '—', info: '' }
}

/** Zabalí body šablony do zjednodušeného (přesto autentického) MotoGo24 brand layoutu
 *  shodného s send-booking-email/wrapInBrandedLayout. Použito v náhledu modálu. */
function wrapPreview(bodyHtml) {
  // 1:1 layout s edge fn wrapInBrandedLayout (vertikální logo nahoře,
  // text pod ním, vše centrované). Reálné logo z motogo24.cz/gfx/logo-icon.png.
  const co = currentIssuer()
  const regLine = registerFooterLine(co)
  return `<!DOCTYPE html><html lang="cs"><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#d9dee2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f1a14;-webkit-font-smoothing:antialiased">
  <div style="max-width:780px;margin:0 auto;background:#ffffff">
    <div style="background:#000000;padding:36px 24px;text-align:center">
      <img src="https://www.motogo24.cz/gfx/logo-icon.png" alt="MotoGo24" width="110" height="110" style="display:inline-block;border:0;margin-bottom:16px"/>
      <div style="color:#ffffff;font-size:32px;font-weight:900;letter-spacing:3px;line-height:1">MOTO GO 24</div>
      <div style="color:#ffffff;font-size:11px;font-weight:400;letter-spacing:6px;margin-top:8px">PŮJČOVNA MOTOREK</div>
    </div>
    <div style="padding:32px;color:#0f1a14;font-size:14px;line-height:1.7">${bodyHtml}</div>
    <div style="margin:24px 32px 0;background:#000000;border:2px solid #74FB71;border-radius:8px;padding:24px">
      <div style="color:#74FB71;font-size:18px;font-weight:800;margin:0 0 8px">Máte dotaz?</div>
      <div style="color:#ffffff;font-size:13px;margin:0 0 16px">Pokud budete mít jakýkoliv dotaz, jsme vám k dispozici.</div>
      <a href="mailto:info@motogo24.cz" style="display:inline-block;background:#74FB71;color:#000000;font-size:13px;font-weight:700;text-decoration:none;padding:12px 28px;border-radius:24px">info@motogo24.cz</a>
    </div>
    <div style="background:#000000;padding:24px 32px;margin-top:24px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>
        <td style="vertical-align:top;padding-right:16px">
          <div style="border:1px solid #74FB71;border-radius:6px;padding:16px;color:#ffffff;font-size:12px;line-height:1.7">
            <div style="font-size:14px;font-weight:800;color:#ffffff">Motogo24</div>
            <div style="font-size:14px;font-weight:800;color:#ffffff;margin-bottom:6px">${co.name}</div>
            <div style="color:#9ca3af">${co.address}</div>
            <div style="color:#9ca3af">IČO: ${co.ico}</div>
            ${regLine ? `<div style="color:#9ca3af">${regLine}</div>` : ''}
            <div><span style="color:#9ca3af">Telefon:</span> <span style="color:#74FB71">${co.phone}</span></div>
            <div><span style="color:#9ca3af">E-mail:</span> <span style="color:#74FB71">${co.email}</span></div>
            <div><span style="color:#9ca3af">Web:</span> <span style="color:#74FB71">motogo24.cz</span></div>
          </div>
        </td>
        <td style="vertical-align:top;width:130px;text-align:center">
          <a href="https://www.motogo24.cz" style="text-decoration:none"><img src="https://api.qrserver.com/v1/create-qr-code/?size=220x220&amp;margin=8&amp;data=https%3A%2F%2Fmotogo24.cz" alt="motogo24.cz" width="120" height="120" style="display:block;background:#ffffff;padding:6px;border-radius:4px"/></a>
          <div style="color:#9ca3af;font-size:10px;margin-top:6px">motogo24.cz</div>
        </td>
      </tr></table>
    </div>
  </div>
</body></html>`
}

export default function EmailTemplatesTab() {
  const [templates, setTemplates] = useState([])
  const [sentEmails, setSentEmails] = useState([])
  const [sentErr, setSentErr] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [editing, setEditing] = useState(null)
  const [creating, setCreating] = useState(false)
  const defaultFilters = { search: '', statuses: [], categories: [], channels: [] }
  const [filters, setFilters] = useState(() => {
    try {
      const saved = localStorage.getItem('velin_emailtemplates_filters')
      if (saved) return { ...defaultFilters, ...JSON.parse(saved) }
    } catch {}
    return defaultFilters
  })
  useEffect(() => { try { localStorage.setItem('velin_emailtemplates_filters', JSON.stringify(filters)) } catch { /* plné/blokované úložiště nesmí shodit stránku */ } }, [filters])

  useEffect(() => { load(); loadSent(); loadCompanyInfo() }, [])

  async function load() {
    setLoading(true); setError(null)
    try {
      const { data, error: err } = await supabase.from('email_templates').select('*').order('name')
      if (err) throw err
      setTemplates(data || [])
    } catch (e) { setError(e) }
    setLoading(false)
  }

  async function loadSent() {
    try {
      setSentErr(null)
      setSentEmails(await must(supabase.from('sent_emails').select('*').order('created_at', { ascending: false }).limit(30)) || [])
    } catch (e) { setSentErr(e) }
  }

  if (loading) return <Loading />
  if (error) return <LoadError error={error} what="e-mailové šablony" onRetry={load} />

  const filteredTemplates = templates.filter(t => {
    const meta = getTemplateMeta(t.slug)
    const chan = getChannel(t.slug)
    if (filters.categories?.length > 0 && !filters.categories.includes(meta.category)) return false
    if (filters.channels?.length > 0 && !filters.channels.includes(chan)) return false
    if (filters.search) {
      const s = filters.search.toLowerCase()
      if (!templateDisplayName(t).toLowerCase().includes(s) && !(t.name || '').toLowerCase().includes(s) && !(t.slug || '').toLowerCase().includes(s) && !(t.description || '').toLowerCase().includes(s) && !(meta.info || '').toLowerCase().includes(s)) return false
    }
    return true
  })

  const filteredEmails = sentEmails.filter(e => {
    if (filters.statuses?.length > 0 && !filters.statuses.includes(e.status)) return false
    if (filters.search) {
      const s = filters.search.toLowerCase()
      if (!(e.recipient_email || '').toLowerCase().includes(s) && !(e.subject || '').toLowerCase().includes(s) && !(e.template_slug || '').toLowerCase().includes(s)) return false
    }
    return true
  })

  // Group templates by category
  const grouped = {}
  filteredTemplates.forEach(t => {
    const meta = getTemplateMeta(t.slug)
    if (!grouped[meta.category]) grouped[meta.category] = []
    grouped[meta.category].push(t)
  })

  return (
    <div>
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-extrabold" style={{ color: '#1a2e22' }}>E-mailové šablony</h2>
          <p className="text-sm mt-1" style={{ color: '#6b7280', maxWidth: 720 }}>
            Texty e-mailů, které systém posílá sám (potvrzení, doklady, kódy, storno). Krátké zprávy, SMS a WhatsApp mají šablony ve{' '}
            <Link to="/zpravy?tab=sablony" className="font-bold" style={{ color: '#2563eb' }}>Zprávy → Šablony</Link>.
          </p>
        </div>
        <button onClick={() => setCreating(true)}
          className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer"
          style={{ padding: '10px 18px', background: '#74FB71', border: '1px solid #1a8a18', color: '#0a1f15' }}>
          + Nová šablona
        </button>
      </div>
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <input type="text" value={filters.search} onChange={e => setFilters(f => ({ ...f, search: e.target.value }))}
          placeholder="Hledat šablonu, e-mail…"
          className="rounded-btn text-sm outline-none"
          style={{ padding: '8px 14px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22', minWidth: 200 }} />
        <CheckboxFilterGroup label="Kategorie" values={filters.categories || []}
          onChange={v => setFilters(f => ({ ...f, categories: v }))}
          options={CATEGORIES.map(c => ({ value: c.value, label: c.label }))} />
        <CheckboxFilterGroup label="Zdroj" values={filters.channels || []}
          onChange={v => setFilters(f => ({ ...f, channels: v }))}
          options={CHANNELS.map(c => ({ value: c.value, label: c.label }))} />
        <CheckboxFilterGroup label="Stav" values={filters.statuses || []}
          onChange={v => setFilters(f => ({ ...f, statuses: v }))}
          options={[{ value: 'sent', label: 'Odesláno' }, { value: 'failed', label: 'Chyba' }, { value: 'queued', label: 'Ve frontě' }]} />
        {(filters.search || filters.statuses?.length > 0 || filters.categories?.length > 0 || filters.channels?.length > 0) && (
          <button onClick={() => { setFilters({ ...defaultFilters }); localStorage.removeItem('velin_emailtemplates_filters') }}
            className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer"
            style={{ padding: '8px 14px', background: '#fee2e2', border: '1px solid #fca5a5', color: '#dc2626' }}>
            Zrušit filtry
          </button>
        )}
      </div>

      {filteredTemplates.length === 0 ? (
        <Card><p style={{ color: '#1a2e22', fontSize: 13 }}>Žádné e-mailové šablony odpovídající filtru</p></Card>
      ) : (
        CATEGORIES.filter(c => grouped[c.value]?.length > 0).map(cat => (
          <div key={cat.value} className="mb-6">
            <div className="flex items-center gap-2 mb-3">
              <span className="inline-block rounded-btn text-xs font-extrabold uppercase tracking-wide"
                style={{ padding: '4px 10px', background: cat.bg, color: cat.color }}>{cat.label}</span>
              <span className="text-sm" style={{ color: '#6b7280' }}>{grouped[cat.value].length} {grouped[cat.value].length === 1 ? 'šablona' : grouped[cat.value].length < 5 ? 'šablony' : 'šablon'}</span>
            </div>
            {/* telefon 1 sloupec, tablet i desktop 2 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {grouped[cat.value].map(t => (
                <TemplateCard key={t.id} template={t} onEdit={() => setEditing(t)} />
              ))}
            </div>
          </div>
        ))
      )}

      <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3 mt-8" style={{ color: '#1a2e22' }}>Poslední odeslané e-maily</h3>
      {sentErr ? <LoadError error={sentErr} what="poslední odeslané e-maily" onRetry={loadSent} /> : <SentEmailsTable emails={filteredEmails} />}

      {editing && (
        <EditEmailTemplateModal
          template={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load() }}
        />
      )}

      {creating && (
        <EditEmailTemplateModal
          template={{
            id: null,
            name: '',
            slug: '',
            subject: '',
            body_html: '',
            active: true,
            attachments: [],
          }}
          isNew
          onClose={() => setCreating(false)}
          onSaved={() => { setCreating(false); load() }}
        />
      )}
    </div>
  )
}

function TemplateCard({ template, onEdit }) {
  const vars = [...new Set(template.variables || extractVars(template.body_html))]
  const meta = getTemplateMeta(template.slug)
  const catDef = CATEGORIES.find(c => c.value === meta.category) || OTHER_CATEGORY
  const chanDef = CHANNELS.find(c => c.value === getChannel(template.slug)) || CHANNELS[2]
  const attachmentsList = Array.isArray(template.attachments) ? template.attachments : []
  const isEmptyBody = !template.body_html || template.body_html.trim() === ''
  // Počítej jen reálné jazykové klíče — interní `__src_<lang>` hash klíče
  // (cache invalidace dynamického překladu v send-* edge fn) ignoruj.
  const bodyLangCount = template.body_translations && typeof template.body_translations === 'object'
    ? Object.keys(template.body_translations).filter(k => !k.startsWith('__')).length : 0

  return (
    <Card>
      {/* < 1024 px: název nad štítky (vedle sebe by se název smáčkl do úzkého sloupce) */}
      <div className="flex flex-col items-start gap-1 lg:flex-row lg:items-center lg:justify-between lg:gap-0 mb-1">
        <h4 className="font-extrabold text-sm" style={{ color: '#0f1a14' }}>{templateDisplayName(template)}</h4>
        <div className="flex items-center gap-1 flex-wrap">
          <Badge label={chanDef.label} color={chanDef.color} bg={chanDef.bg} />
          <Badge label={catDef.label} color={catDef.color} bg={catDef.bg} />
          <Badge label={template.active ? 'Aktivní' : 'Neaktivní'} color={template.active ? '#1a8a18' : '#6b7280'} bg={template.active ? '#dcfce7' : '#f3f4f6'} />
          {isEmptyBody && <Badge label="CHYBÍ TEXT" color="#ffffff" bg="#dc2626" />}
          {!isEmptyBody && bodyLangCount === 0 && <Badge label="Bez překladů" color="#92400e" bg="#fef3c7" />}
        </div>
      </div>
      <div className="text-xs font-mono mb-2" style={{ color: '#6b7280' }}>{template.slug}</div>

      {isEmptyBody && (
        <div className="rounded-btn max-lg:rounded-2xl text-xs mb-2" style={{ padding: '6px 10px', background: '#fee2e2', border: '1px solid #fca5a5', color: '#991b1b' }}>
          ⚠️ Šablona nemá text — při odeslání se použije náhradní text, který tady ve Velíně nevidíte. Doplňte prosím obsah.
        </div>
      )}

      {/* Info box (< 1024 px víceřádkový → max-lg:rounded-2xl místo „pilulky“, text nenaráží do oblých rohů) */}
      <div className="rounded-btn max-lg:rounded-2xl text-xs mb-2" style={{ padding: '8px 10px', background: '#f8faf9', border: '1px solid #e5e7eb', lineHeight: 1.6, color: '#374151' }}>
        {meta.info && <div className="mb-1">{meta.info}</div>}
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1" style={{ fontSize: 11 }}>
          <span><strong style={{ color: '#1a2e22' }}>Spouštěč:</strong> {meta.trigger || '—'}</span>
          <span><strong style={{ color: '#1a2e22' }}>Přílohy:</strong> {attachmentsList.length > 0 ? attachmentsList.join(', ') : '—'}</span>
        </div>
      </div>

      {vars.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2">
          {vars.map(v => (
            <span key={v} className="inline-block rounded-btn text-[9px] max-lg:text-[11px] font-mono font-bold"
              style={{ padding: '2px 6px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
              {`{{${v}}}`}
            </span>
          ))}
        </div>
      )}
      <Button onClick={onEdit} className="max-lg:min-h-[40px]" style={{ padding: '4px 14px', fontSize: 13 }}>Upravit</Button>
    </Card>
  )
}

function extractVars(content) {
  if (!content) return []
  const matches = content.match(/\{\{(\w+)\}\}/g)
  return matches ? [...new Set(matches.map(m => m.replace(/[{}]/g, '')))] : []
}

function SentEmailsTable({ emails }) {
  if (emails.length === 0) return <Card><p style={{ color: '#1a2e22', fontSize: 13 }}>Žádné odeslané e-maily</p></Card>
  return (
    <Table stack="tablet">
      <thead><TRow header><TH>Příjemce</TH><TH>Šablona</TH><TH>Předmět</TH><TH>Stav</TH><TH>Datum</TH></TRow></thead>
      <tbody>
        {emails.map(e => {
          const st = EMAIL_STATUS[e.status] || EMAIL_STATUS.queued
          return (
            <TRow key={e.id}>
              <TD>{e.recipient_email || '—'}</TD>
              <TD><span className="font-mono text-xs">{e.template_slug || '—'}</span></TD>
              <TD>{e.subject || '—'}</TD>
              <TD><Badge label={st.label} color={st.color} bg={st.bg} /></TD>
              <TD>{e.created_at ? new Date(e.created_at).toLocaleString('cs-CZ') : '—'}</TD>
            </TRow>
          )
        })}
      </tbody>
    </Table>
  )
}

function EditEmailTemplateModal({ template, onClose, onSaved, isNew = false }) {
  const [name, setName] = useState(isNew ? (template.name || '') : templateDisplayName(template))
  const [slug, setSlug] = useState(template.slug || '')
  const [subject, setSubject] = useState(template.subject || '')
  const [bodyHtml, setBodyHtml] = useState(template.body_html || '')
  const [active, setActive] = useState(template.active ?? true)
  const [category, setCategory] = useState(getTemplateMeta(template.slug || '').category || 'other')
  const [channel, setChannel] = useState(getChannel(template.slug || ''))
  const [attachmentsSel, setAttachmentsSel] = useState(
    Array.isArray(template.attachments) ? template.attachments : []
  )
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testOk, setTestOk] = useState(null)
  const [err, setErr] = useState(null)
  const [showPreview, setShowPreview] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const fileInputRef = useRef(null)
  const meta = getTemplateMeta(template.slug)

  function toggleAttachment(val) {
    setAttachmentsSel(prev =>
      prev.includes(val) ? prev.filter(v => v !== val) : [...prev, val]
    )
  }

  const vars = [...new Set(template.variables || extractVars(bodyHtml))]
  const variableOptions = vars.map(v => ({ label: `{{${v}}}`, value: `{{${v}}}` }))

  const handleFileDrop = useCallback((e) => {
    e.preventDefault(); setDragOver(false)
    const file = e.dataTransfer?.files?.[0] || e.target?.files?.[0]
    if (!file) return
    if (file.name.endsWith('.html') || file.name.endsWith('.htm') || file.type === 'text/html') {
      const reader = new FileReader()
      reader.onload = (ev) => setBodyHtml(ev.target.result)
      reader.readAsText(file)
    } else { setErr('Podporované formáty: .html, .htm') }
  }, [])

  // Gear šablony (výpůjčka výbavy) dostanou v náhledu gear ukázkové hodnoty (odkazy /pujceni-obleceni, kódy jen brána + šatna…)
  const sampleVars = subscriptionSampleVars(template.slug || slug, sampleVarsFor(template.slug || slug, { ...SAMPLE_VARS, ...companySampleVars() }))

  function getPreviewHtml() {
    let html = bodyHtml
    if (/^(web_)?(gear_)?booking_completed$/.test(template.slug || '')) {
      html = googleOnlyReviewLinks(html, sampleVars.google_review_url)
    }
    for (const [k, v] of Object.entries(sampleVars)) html = html.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), v)
    return html
  }

  async function handleSave() {
    setSaving(true); setErr(null)
    try {
      if (isNew) {
        if (!slug || !slug.trim()) throw new Error('Vyplňte kód šablony, např. booking_reminder.')
        if (!/^[a-z0-9_]+$/.test(slug.trim())) throw new Error('Kód šablony může obsahovat jen malá písmena, číslice a podtržítka.')
      }
      const { data: { user } } = await supabase.auth.getUser()
      const payload = {
        name,
        slug: slug.trim() || template.slug,
        subject,
        body_html: bodyHtml,
        active,
        attachments: attachmentsSel,
        updated_by: user?.id,
      }
      if (isNew) {
        const result = await debugAction('emailTemplate.insert', 'EditEmailTemplateModal', () =>
          supabase.from('email_templates').insert(payload).select().single()
        , payload)
        if (result?.error) throw result.error
        await supabase.from('admin_audit_log').insert({ admin_id: user?.id, action: 'email_template_created', new_data: { template_id: result.data?.id, slug: payload.slug } })
      } else {
        const result = await debugAction('emailTemplate.update', 'EditEmailTemplateModal', () =>
          supabase.from('email_templates').update(payload).eq('id', template.id)
        , payload)
        if (result?.error) throw result.error
        await supabase.from('admin_audit_log').insert({ admin_id: user?.id, action: 'email_template_updated', new_data: { template_id: template.id } })
      }
      onSaved()
    } catch (e) { setErr(staffErr(e, 'Šablona se neuložila. Zkuste to znovu.')) } finally { setSaving(false) }
  }

  async function handleTestSend() {
    setTesting(true); setErr(null); setTestOk(null)
    try {
      // Komu poslat: nejdřív admin_users.email pro přihlášeného admina, fallback na auth.user.email
      const { data: { user } } = await supabase.auth.getUser()
      let to = user?.email || ''
      if (user?.id) {
        try {
          const { data: au } = await supabase.from('admin_users').select('email').eq('id', user.id).maybeSingle()
          if (au?.email) to = au.email
        } catch { /* fallback na auth.user.email */ }
      }
      if (!to) {
        const typed = await askText('Váš účet nemá uložený e-mail. Kam zkušební e-mail poslat?', { title: 'Zkušební e-mail', placeholder: 'jmeno@example.cz', required: true, confirmLabel: 'Odeslat test' })
        if (!typed?.trim()) { setTesting(false); return }
        to = typed.trim()
      }

      // Renderuj subject + body s ukázkovými proměnnými (jako náhled, aby test
      // vypadal stejně, jako co reálně dorazí zákazníkovi).
      const renderedSubject = (subject || '').replace(/\{\{(\w+)\}\}/g, (_, k) => sampleVars[k] || `{{${k}}}`)
      const renderedBody = getPreviewHtml()

      const result = await debugAction('emailTemplate.testSend', 'EditEmailTemplateModal', () =>
        supabase.functions.invoke('send-email', { body: {
          to,
          subject: `[TEST] ${renderedSubject || template.name || template.slug}`,
          raw_html: renderedBody,
          template_slug: template.slug,
        } })
      , { template_slug: template.slug, to })
      if (result?.error) throw result.error
      const payload = result?.data || result
      if (payload && payload.success === false) throw new Error(staffErr(payload, 'Zkušební e-mail se nepodařilo odeslat — zkuste to znovu.'))
      setTestOk(`Test odeslán na ${to}.`)
    } catch (e) {
      setErr(staffErr(e, 'Zkušební e-mail se nepodařilo odeslat. Zkuste to znovu.'))
    }
    setTesting(false)
  }

  return (
    <Modal open title={isNew ? 'Nová e-mailová šablona' : `Upravit: ${templateDisplayName(template)}`} onClose={onClose} wide>
      {/* Info panel */}
      <div className="rounded-btn max-lg:rounded-2xl mb-4" style={{ padding: '12px 14px', background: '#f8faf9', border: '1px solid #d4e8e0' }}>
        <div className="text-sm mb-1" style={{ color: '#374151', lineHeight: 1.6 }}>{meta.info}</div>
        <div className="flex flex-wrap gap-x-4 gap-y-1" style={{ fontSize: 12 }}>
          <span><strong style={{ color: '#1a2e22' }}>Spouštěč:</strong> {meta.trigger || '—'}</span>
          <span><strong style={{ color: '#1a2e22' }}>Přílohy (reálně):</strong> {attachmentsSel.length > 0 ? attachmentsSel.join(', ') : '—'}</span>
          <span><strong style={{ color: '#1a2e22' }}>Kód:</strong> <code style={{ background: '#e5e7eb', padding: '1px 4px', borderRadius: 4 }}>{template.slug}</code></span>
        </div>
      </div>

      <div className="space-y-3">
        <div><Label>Název</Label><input type="text" value={name} onChange={e => setName(e.target.value)} className="w-full rounded-btn text-sm outline-none" style={inputStyle} placeholder="např. Připomínka 24h před převzetím" /></div>
        {isNew && (
          <div>
            <Label>Kód šablony</Label>
            <input type="text" value={slug} onChange={e => setSlug(e.target.value.toLowerCase().replace(/\s+/g, '_'))}
              className="w-full rounded-btn text-sm outline-none font-mono"
              style={inputStyle} placeholder="např. booking_reminder_24h" />
            <div className="text-xs mt-1" style={{ color: '#6b7280' }}>
              Malá písmena, čísla, podtržítka. Kód je trvalý — později ho nejde změnit.
            </div>
          </div>
        )}
        <div><Label>Předmět</Label><input type="text" value={subject} onChange={e => setSubject(e.target.value)} className="w-full rounded-btn text-sm outline-none" style={inputStyle} placeholder="Použijte {{booking_number}} apod. pro proměnné" /></div>

        <div className="rounded-lg text-center cursor-pointer transition-colors"
          style={{ padding: '16px', border: `2px dashed ${dragOver ? '#74FB71' : '#d4e8e0'}`, background: dragOver ? '#f0fff4' : '#f9fdfb' }}
          onDragOver={e => { e.preventDefault(); setDragOver(true) }} onDragLeave={() => setDragOver(false)}
          onDrop={handleFileDrop} onClick={() => fileInputRef.current?.click()}>
          <div className="text-sm font-bold" style={{ color: '#1a2e22' }}>Přetáhněte HTML soubor sem nebo klikněte pro výběr</div>
          <div className="text-xs mt-1" style={{ color: '#6b7280' }}>Podporované formáty: .html, .htm</div>
          <input ref={fileInputRef} type="file" accept=".html,.htm" onChange={handleFileDrop} className="hidden" />
        </div>

        <div><Label>Tělo e-mailu</Label>
          <RichTextEditor
            value={bodyHtml}
            onChange={setBodyHtml}
            placeholder="Začněte psát obsah e-mailu… Pomocí lišty můžete formátovat text, vkládat nadpisy, seznamy, odkazy, obrázky a proměnné."
            minHeight={320}
            variables={variableOptions}
          />
        </div>

        <div>
          <Label>Přílohy</Label>
          <div className="text-xs mb-2" style={{ color: '#6b7280' }}>
            Vyberte, které dokumenty se k tomuto e-mailu automaticky přiloží. Server je při odeslání dohledá u rezervace nebo objednávky, případně vygeneruje.
          </div>
          <div className="flex flex-wrap gap-2">
            {ATTACHMENT_OPTIONS.map(opt => {
              const checked = attachmentsSel.includes(opt.value)
              return (
                <label key={opt.value}
                  className="flex items-center gap-2 cursor-pointer rounded-btn"
                  style={{
                    padding: '6px 10px',
                    background: checked ? '#dcfce7' : '#f9fafb',
                    border: `1px solid ${checked ? '#86efac' : '#e5e7eb'}`,
                    color: checked ? '#166534' : '#374151',
                    fontSize: 12,
                  }}>
                  <input type="checkbox" checked={checked} onChange={() => toggleAttachment(opt.value)}
                    className="accent-[#1a8a18]" style={{ width: 14, height: 14 }} />
                  <span style={{ fontWeight: checked ? 700 : 500 }}>{opt.label}</span>
                </label>
              )
            })}
          </div>
        </div>

        <div className="rounded-btn max-lg:rounded-2xl" style={{ padding: '10px 14px', background: '#f8faf9', border: '1px solid #d4e8e0' }}>
          <div className="text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Kdy se šablona odešle</div>
          <div className="text-xs" style={{ color: '#374151', lineHeight: 1.6 }}>{meta.trigger || '—'}</div>
          <div className="text-[11px] mt-2" style={{ color: '#6b7280' }}>
            Spouštěč šablony je pevně dán její sluggem (<code style={{ background: '#e5e7eb', padding: '0 4px', borderRadius: 3 }}>{template.slug}</code>) a odpovídajícím typem mailu, který vysílají edge funkce / DB triggery / cron. Zde jen zobrazujeme co která šablona dělá — měnit to v UI nelze (a nemělo to nikdy efekt).
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} id="tpl-active" />
          <label htmlFor="tpl-active" className="text-sm font-bold" style={{ color: '#1a2e22' }}>Aktivní</label>
        </div>
      </div>
      {err && <p className="mt-3 text-sm" style={{ color: '#dc2626' }}>{err}</p>}
      {testOk && <p className="mt-3 text-sm font-bold" style={{ color: '#1a8a18' }}>{testOk}</p>}
      <div className="flex flex-wrap lg:flex-nowrap justify-between gap-3 mt-5">
        <div className="flex gap-2">
          <Button onClick={() => setShowPreview(true)}>Náhled</Button>
          <Button onClick={handleTestSend} disabled={testing}>{testing ? 'Odesílám…' : 'Odeslat test'}</Button>
        </div>
        <div className="flex gap-2">
          <Button onClick={onClose}>Zrušit</Button>
          <Button green onClick={handleSave} disabled={saving}>{saving ? 'Ukládám…' : 'Uložit'}</Button>
        </div>
      </div>

      {showPreview && (
        <FullEmailPreviewModal
          subject={subject.replace(/\{\{(\w+)\}\}/g, (_, k) => sampleVars[k] || `{{${k}}}`)}
          bodyHtml={getPreviewHtml()}
          attachments={attachmentsSel}
          fromEmail="noreply@motogo24.cz"
          toEmail="zakaznik@example.cz"
          replyTo="info@motogo24.cz"
          onClose={() => setShowPreview(false)}
        />
      )}
    </Modal>
  )
}

/** Plný náhled e-mailu — branded wrap (hlavička + footer + helpcard) v iframe
 *  + seznam příloh, klik → otevře iframe s ukázkovou přílohou (HTML preview).
 *  Účel: admin uvidí přesně to, co dorazí zákazníkovi (UI + obrázky + přílohy). */
function FullEmailPreviewModal({ subject, bodyHtml, attachments, fromEmail, toEmail, replyTo, onClose }) {
  const [openAtt, setOpenAtt] = useState(null)
  const fullHtml = wrapPreview(bodyHtml)

  // Mapping příloh na ikony + popisek pro UI
  const attMeta = {
    ZF:       { icon: '📄', label: 'Zálohová faktura',    file: 'Zalohova-faktura-ZF-2026-0001.pdf' },
    DP:       { icon: '🧾', label: 'Doklad o platbě',     file: 'Doklad-platby-DP-2026-0001.pdf' },
    KF:       { icon: '🧮', label: 'Konečná faktura',     file: 'Konecna-faktura-KF-2026-0001.pdf' },
    Smlouva:  { icon: '📑', label: 'Nájemní smlouva',     file: 'Najemni-smlouva.pdf' },
    VOP:      { icon: '📋', label: 'VOP',                  file: 'VOP.pdf' },
    Dobropis: { icon: '↩️', label: 'Dobropis',             file: 'Dobropis-DB-2026-0001.pdf' },
    Voucher:  { icon: '🎁', label: 'Dárkový poukaz',      file: 'Voucher.pdf' },
    eshop_DP: { icon: '🛒', label: 'DP — e-shop',         file: 'Eshop-DP-2026-0001.pdf' },
    eshop_KF: { icon: '🛍️', label: 'KF — e-shop',         file: 'Eshop-KF-2026-0001.pdf' },
  }

  return (
    <Modal open title="Náhled e-mailu — jak ho uvidí zákazník" onClose={onClose} wide>
      {/* Resend-like meta panel */}
      <div className="rounded-btn max-lg:rounded-2xl mb-3" style={{ padding: 12, background: '#f8faf9', border: '1px solid #d4e8e0', fontSize: 12, lineHeight: 1.7 }}>
        <div><strong style={{ color: '#1a2e22' }}>Od:</strong> <span className="font-mono" style={{ color: '#374151' }}>{fromEmail}</span></div>
        <div><strong style={{ color: '#1a2e22' }}>Komu:</strong> <span className="font-mono" style={{ color: '#374151' }}>{toEmail}</span></div>
        <div><strong style={{ color: '#1a2e22' }}>Reply-To:</strong> <span className="font-mono" style={{ color: '#374151' }}>{replyTo}</span></div>
        <div><strong style={{ color: '#1a2e22' }}>Předmět:</strong> <span style={{ color: '#0f1a14', fontWeight: 600 }}>{subject || '—'}</span></div>
      </div>

      {/* Branded HTML preview v iframe (autentický rendering — žádné style úniky) */}
      <div className="rounded-card mb-3" style={{ background: '#d9dee2', border: '1px solid #d4e8e0', overflow: 'hidden' }}>
        <iframe
          title="Email preview"
          srcDoc={fullHtml}
          style={{ width: '100%', height: 600, border: 0, background: '#d9dee2', display: 'block' }}
          sandbox=""
        />
      </div>

      {/* Přílohy — seznam s klik-na-otevři */}
      {attachments && attachments.length > 0 ? (
        <div className="rounded-btn max-lg:rounded-2xl mb-3" style={{ padding: 12, background: '#f1faf7', border: '1px solid #d4e8e0' }}>
          <div className="text-xs font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>
            Přílohy ({attachments.length})
          </div>
          <div className="flex flex-wrap gap-2">
            {attachments.map(att => {
              const m = attMeta[att] || { icon: '📎', label: att, file: `${att}.pdf` }
              return (
                <button key={att}
                  onClick={() => setOpenAtt(att)}
                  className="rounded-btn text-xs cursor-pointer flex items-center gap-2"
                  style={{
                    padding: '8px 12px', background: '#fff', border: '1px solid #d4e8e0',
                    color: '#1a2e22', fontWeight: 600,
                  }}>
                  <span style={{ fontSize: 14 }}>{m.icon}</span>
                  <span>{m.label}</span>
                  <span className="text-[10px] max-lg:text-[11px]" style={{ color: '#9ca3af', fontFamily: 'monospace' }}>{m.file}</span>
                </button>
              )
            })}
          </div>
          <div className="text-[10px] max-lg:text-xs mt-2" style={{ color: '#6b7280' }}>
            Klikni na přílohu pro náhled. V reálném e-mailu jsou tyto soubory generovány v okamžiku odeslání podle booking/order ID — zde zobrazujeme ukázkový obsah.
          </div>
        </div>
      ) : (
        <div className="rounded-btn max-lg:rounded-2xl mb-3 text-xs" style={{ padding: 8, background: '#fef3c7', border: '1px solid #fde68a', color: '#78350f' }}>
          ℹ️ Tato šablona neobsahuje žádné přílohy.
        </div>
      )}

      <div className="flex justify-end mt-2"><Button onClick={onClose}>Zavřít</Button></div>

      {openAtt && (
        <Modal open title={`Náhled přílohy: ${attMeta[openAtt]?.label || openAtt}`} onClose={() => setOpenAtt(null)} wide>
          <div className="text-xs mb-2" style={{ color: '#6b7280' }}>
            Toto je ukázkový obsah přílohy. V reálném e-mailu se generuje per-rezervace podle aktuálních dat z DB.
          </div>
          <div className="rounded-card" style={{ background: '#fff', border: '1px solid #d4e8e0', overflow: 'hidden', height: 500 }}>
            <iframe
              title="Attachment preview"
              srcDoc={renderAttachmentSample(openAtt)}
              style={{ width: '100%', height: '100%', border: 0, display: 'block' }}
              sandbox=""
            />
          </div>
          <div className="flex justify-end mt-4"><Button onClick={() => setOpenAtt(null)}>Zavřít</Button></div>
        </Modal>
      )}
    </Modal>
  )
}

/** Ukázkový HTML obsah přílohy pro náhled v EmailTemplatesTab.
 *  V reálu se generuje přes generate-invoice / generate-document edge funkce. */
function renderAttachmentSample(att) {
  const labels = {
    ZF: 'ZÁLOHOVÁ FAKTURA',
    DP: 'DOKLAD O PŘIJATÉ PLATBĚ',
    KF: 'KONEČNÁ FAKTURA',
    Dobropis: 'DOBROPIS',
    Smlouva: 'NÁJEMNÍ SMLOUVA',
    VOP: 'VŠEOBECNÉ OBCHODNÍ PODMÍNKY',
    Voucher: 'DÁRKOVÝ POUKAZ',
    eshop_DP: 'DOKLAD O PŘIJATÉ PLATBĚ — E-SHOP',
    eshop_KF: 'KONEČNÁ FAKTURA — E-SHOP',
  }
  const title = labels[att] || att
  const co = currentIssuer()
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#d9dee2;font-family:-apple-system,'Segoe UI',Arial,sans-serif">
  <div style="max-width:780px;margin:0 auto;background:#fff;min-height:100vh">
    <div style="background:#000;padding:28px 32px">
      <table width="100%" cellpadding="0" cellspacing="0"><tr>
        <td style="vertical-align:middle">
          <div style="color:#fff;font-size:24px;font-weight:900;letter-spacing:2px">MOTO GO 24</div>
          <div style="color:#fff;font-size:10px;letter-spacing:4px;margin-top:6px">PŮJČOVNA MOTOREK</div>
        </td>
        <td style="vertical-align:middle;text-align:right">
          <div style="display:inline-block;background:#74FB71;color:#000;font-size:10px;font-weight:800;letter-spacing:1px;padding:5px 9px;border-radius:3px">${title}</div>
          <div style="color:#fff;font-size:18px;font-weight:600;margin-top:8px">${title === 'NÁJEMNÍ SMLOUVA' || title === 'VŠEOBECNÉ OBCHODNÍ PODMÍNKY' ? 'Smlouva' : 'č. 2026-0001'}</div>
        </td>
      </tr></table>
    </div>
    <div style="padding:24px 32px;color:#0f1a14;font-size:13px;line-height:1.7">
      <p><strong>Dodavatel:</strong> ${co.name} · ${co.address} · IČO: ${co.ico}</p>
      <p><strong>Odběratel:</strong> Jan Novák · Hlavní 123, 110 00 Praha 1</p>
      <hr style="border:0;border-top:1px solid #e5e7eb;margin:16px 0">
      <p style="color:#6b7280;font-size:12px">Toto je ukázkový obsah. Reálný dokument generuje edge funkce <code>generate-invoice</code> nebo <code>generate-document</code> v okamžiku vytvoření rezervace / objednávky a obsahuje konkrétní data zákazníka.</p>
      <table style="width:100%;border-collapse:collapse;margin:16px 0;border:1px solid #e5e7eb;font-size:13px">
        <tr style="background:#000;color:#fff"><th style="padding:10px 12px;text-align:left">Položka</th><th style="padding:10px 12px;text-align:right">Částka</th></tr>
        <tr><td style="padding:10px 12px;border-top:1px solid #e5e7eb">Pronájem motorky BMW R 1200 GS Adventure (3 dny)</td><td style="padding:10px 12px;border-top:1px solid #e5e7eb;text-align:right">7 800 Kč</td></tr>
        <tr style="background:#dcfce7"><td style="padding:14px 12px;font-weight:800">Celkem</td><td style="padding:14px 12px;text-align:right;font-weight:800">7 800 Kč</td></tr>
      </table>
    </div>
    <div style="background:#000;padding:14px 32px;color:#fff;font-size:11px">
      ${co.name} · IČO: ${co.ico} · ${co.address}${co.registerShort ? ` · ${co.registerShort}` : ''} · <span style="color:#74FB71">${co.phone}</span> · <span style="color:#74FB71">${co.email}</span> · <span style="color:#74FB71">motogo24.cz</span>
    </div>
  </div>
</body></html>`
}

const inputStyle = { padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }
function Label({ children }) {
  return <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{children}</label>
}

function CheckboxFilterGroup({ label, values, onChange, options }) {
  const toggle = val => {
    if (values.includes(val)) onChange(values.filter(v => v !== val))
    else onChange([...values, val])
  }
  return (
    // telefon: skupina se zalamuje do více řádků → menší zaoblení; < 1024 px vyšší klepací plocha voleb
    <div className="flex items-center gap-1 flex-wrap rounded-btn max-sm:rounded-2xl"
      style={{ padding: '4px 10px', background: values.length > 0 ? '#e8fde8' : '#f1faf7', border: '1px solid #d4e8e0' }}>
      <span className="text-sm font-extrabold uppercase tracking-wide mr-1" style={{ color: '#1a2e22' }}>{label}:</span>
      {options.map(o => (
        <label key={o.value} className="flex items-center gap-1 cursor-pointer max-lg:min-h-[34px]"
          style={{ padding: '3px 6px', borderRadius: 6, background: values.includes(o.value) ? '#74FB71' : 'transparent' }}>
          <input type="checkbox" checked={values.includes(o.value)} onChange={() => toggle(o.value)}
            className="accent-[#1a8a18]" style={{ width: 14, height: 14 }} />
          <span className="text-sm font-bold" style={{ color: '#1a2e22', whiteSpace: 'nowrap' }}>{o.label}</span>
        </label>
      ))}
    </div>
  )
}
