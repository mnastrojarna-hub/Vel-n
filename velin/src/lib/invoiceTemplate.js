/**
 * Czech invoice HTML template generator (Velín client-side)
 * Unified design — used for ZF (advance/proforma/shop_proforma),
 * DP (payment_receipt), KF (final/shop_final), credit_note.
 * Dodavatel (vystavitel) se NIKDY nepíše natvrdo: bere se z `data.supplier`, jinak
 * z `issuer_snapshot` řádku dokladu (doklad vystavený dřív si nese původního
 * provozovatele), jinak z aktuálního `app_settings.company_info`, jinak z OPERATOR
 * (lib/company.js → resolveIssuer). Neplátce DPH.
 *
 * 1:1 design se supabase/functions/generate-invoice/template.ts — stejný vzhled
 * jako e-shop/maily. PDF se ve Velínu generuje serverově přes edge `render-pdf`
 * (PDFShift, viz lib/htmlToPdf.js), takže výstup je identický. `print-color-adjust`
 * zajišťuje barvy pozadí i při tisku z prohlížeče (printInvoiceHtml).
 */

import { resolveIssuer, hasRegister, registerInvoiceLine, registerFooterLine, formatIban, VAT_NOTE } from './company.js'
import { escDeep } from './htmlEscape.js'

const SITE_URL = 'https://www.motogo24.cz'
const SITE_LABEL = 'motogo24.cz'
const LOGO_URL = `${SITE_URL}/gfx/logo-icon.png`
const QR_URL = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data=${encodeURIComponent(SITE_URL)}`

const fmtDate = (d) => {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('cs-CZ')
}

const fmtPrice = (n) => `${(n || 0).toLocaleString('cs-CZ', { maximumFractionDigits: 0 })} Kč`

function splitItem(desc) {
  if (!desc) return { name: '—', detail: '' }
  const m = desc.split(/\s+—\s+/)
  if (m.length >= 2) return { name: m[0].trim(), detail: m.slice(1).join(' — ').trim() }
  return { name: desc.trim(), detail: '' }
}

function buildItemsRows(items) {
  if (!items || items.length === 0) return ''
  return items.map((it) => {
    if (it.description && it.description.startsWith('──') && (it.unit_price || 0) === 0) {
      const label = it.description.replace(/──/g, '').trim()
      return `<tr><td colspan="4" style="padding:9px 12px 4px;font-weight:700;font-size:11px;color:#16a34a;text-transform:uppercase;letter-spacing:.5px">${label}</td></tr>`
    }
    const { name, detail } = splitItem(it.description || '')
    const lineTotal = (it.unit_price || 0) * (it.qty || 1)
    const neg = lineTotal < 0 ? 'color:#b91c1c;' : 'color:#0f1a14;'
    return `<tr>
      <td style="padding:9px 12px;border-top:1px solid #e5e7eb;font-size:13px;font-weight:700;color:#0f1a14;vertical-align:top;width:30%">${name}</td>
      <td style="padding:9px 12px;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280;vertical-align:top">${detail}</td>
      <td style="padding:9px 12px;border-top:1px solid #e5e7eb;font-size:13px;color:#0f1a14;text-align:right;vertical-align:top;white-space:nowrap;width:60px">${it.qty || 1}</td>
      <td style="padding:9px 12px;border-top:1px solid #e5e7eb;font-size:13px;text-align:right;vertical-align:top;white-space:nowrap;width:110px;font-variant-numeric:tabular-nums;${neg}">${fmtPrice(lineTotal)}</td>
    </tr>`
  }).join('')
}

export function generateInvoiceHtml(rawData) {
  // Vše, co přišlo z databáze (jméno, firma, adresa, položky, poznámky…), jde do HTML
  // jen escapované — zákazník si údaje mění sám a doklad se otevírá ve Velínu.
  // Vystavitel se escapuje až po resolveIssuer (níže), proto je tu vynechaný.
  const data = escDeep(rawData || {}, ['supplier', 'issuer_snapshot'])
  const isProforma = data.type === 'proforma' || data.type === 'shop_proforma' || data.type === 'advance'
  const isPaymentReceipt = data.type === 'payment_receipt'
  const isCreditNote = data.type === 'credit_note'
  const isShopFinal = data.type === 'shop_final'
  // Čísla přístupových kódů jen když jsou VŠECHNY aktivní kódy zákazníkovi vydané
  // (sent_to_customer, bez withheld_reason) — jinak jen poznámka „budou zaslány po ověření dokladů"
  const codesReleased = (data.door_codes || []).length > 0
    && data.door_codes.every(c => c.sent_to_customer === true && !c.withheld_reason && c.door_code)

  const titleBase = isCreditNote ? 'Dobropis'
    : isPaymentReceipt ? 'Doklad k přijaté platbě'
    : isProforma ? 'Zálohová faktura'
    : isShopFinal ? 'Konečná faktura'
    : 'Faktura'

  // Hlavička i <title> = VERZÁLKY (1:1 se serverem generate-invoice → baseTitle uppercase)
  const titleUpper = titleBase.toUpperCase()

  const tcode = isCreditNote ? 'DOBROPIS'
    : isPaymentReceipt ? 'DOKLAD K PŘIJATÉ PLATBĚ'
    : isProforma ? 'ZF'
    : 'FAKTURA'

  // Uhrazená ZF (status 'paid' / paid_date) nesmí svítit „K ÚHRADĚ" — badge se
  // řídí reálným stavem řádku, ne jen typem dokladu.
  const zfPaid = isProforma && (data.status === 'paid' || !!data.paid_date)

  const badge = isCreditNote ? { label: 'VRÁCENO', tone: 'refund' }
    : (isProforma && !zfPaid) ? { label: 'K ÚHRADĚ', tone: 'pending' }
    : { label: 'UHRAZENO', tone: 'paid' }

  const status = (isProforma && !zfPaid) ? 'K úhradě' : isCreditNote ? 'Vráceno' : 'Uhrazena'

  const supplier = escDeep(resolveIssuer(data))
  // Společnost zapsaná v OR → „Sídlo", řádek „Zápis", poznámka o DPH a IBAN (1:1 s edge
  // generate-invoice/template.ts). Doklad dřívějšího provozovatele (snapshot bez zápisu v OR)
  // se tiskne v původní podobě — jako při vystavení.
  const inRegister = hasRegister(supplier)
  const regFoot = supplier.registerFile || supplier.registerShort ? registerFooterLine(supplier) : ''
  const supLabel = 'color:#16a34a;padding-right:14px;vertical-align:top'
  const supValue = 'color:#0f1a14;font-weight:700'
  const customer = data.customer || {}
  const items = data.items || []
  const subtotal = data.subtotal != null
    ? data.subtotal
    : items.reduce((s, it) => s + (it.unit_price || 0) * (it.qty || 1), 0)
  const total = data.total != null ? data.total : subtotal
  const number = data.number || '—'
  const bookingNumber = data.booking_number
    || (data.bookings ? (data.bookings.id || data.booking_id || '').slice(-8).toUpperCase() : '')

  const customerAddr = customer.address
    || [customer.street, customer.city, customer.zip].filter(Boolean).join(', ')
    || '—'

  const cardInfo = data.cardInfo || data.card_info || null
  const stripePaymentIntentId = data.stripe_payment_intent_id || (cardInfo && cardInfo.payment_intent_id) || ''
  const paymentMethodLabel = data.paymentMethodLabel || (cardInfo ? 'Platba kartou (Stripe)' : '')

  // Ruční (ne-Stripe) způsob platby — převod, QR, hotově, krypto, karta na místě, poukaz.
  const MANUAL_METHOD_LABELS = {
    bank_transfer: 'Bankovní převod', wire: 'Bankovní převod', qr: 'QR platba',
    cash: 'Hotově', crypto: 'Kryptoměna', card: 'Platební karta', voucher: 'Dárkový poukaz', subscription: 'Hrazeno předplatným',
  }
  const manualMethod = !cardInfo && data.payment_method ? String(data.payment_method).toLowerCase().trim() : ''
  const manualLabel = manualMethod ? (MANUAL_METHOD_LABELS[manualMethod] || data.payment_method) : ''
  // Bankovní účet ukaž jen u převodu / QR (kde ho zákazník potřebuje); u hotovosti/krypta ne.
  const showBankAccount = manualMethod === 'bank_transfer' || manualMethod === 'wire' || manualMethod === 'qr'

  const rowState = `
    <div style="display:flex;justify-content:space-between;font-size:13px;padding:6px 0">
      <span style="color:#16a34a;font-weight:600">Stav</span>
      <span style="color:#0f1a14;font-weight:700">${status}</span>
    </div>`
  const rowBank = `
    <div style="display:flex;justify-content:space-between;font-size:13px;padding:6px 0">
      <span style="color:#16a34a;font-weight:600">Bankovní účet</span>
      <span style="color:#0f1a14;font-weight:700">${supplier.account || ''}</span>
    </div>
    ${supplier.bank ? `<div style="display:flex;justify-content:space-between;font-size:13px;padding:6px 0">
      <span style="color:#16a34a;font-weight:600">Banka</span>
      <span style="color:#0f1a14;font-weight:700">${supplier.bank}</span>
    </div>` : ''}
    ${inRegister && supplier.iban ? `<div style="display:flex;justify-content:space-between;font-size:13px;padding:6px 0">
      <span style="color:#16a34a;font-weight:600">IBAN</span>
      <span style="color:#0f1a14;font-weight:700">${formatIban(supplier.iban)}</span>
    </div>` : ''}`

  const paymentBlock = cardInfo ? `
    ${rowState}
    <div style="display:flex;justify-content:space-between;font-size:13px;padding:6px 0">
      <span style="color:#16a34a;font-weight:600">Způsob platby</span>
      <span style="color:#0f1a14;font-weight:700">${paymentMethodLabel}</span>
    </div>
    <div style="display:flex;justify-content:space-between;font-size:13px;padding:6px 0">
      <span style="color:#16a34a;font-weight:600">Uhrazeno online</span>
      <span style="color:#0f1a14;font-weight:700;font-variant-numeric:tabular-nums">${fmtPrice(total)}</span>
    </div>
    ${stripePaymentIntentId ? `<div style="display:flex;justify-content:space-between;font-size:11px;padding:4px 0"><span style="color:#16a34a;font-weight:600">ID platby</span><span style="color:#6b7280;font-weight:700;font-family:'Courier New',monospace">${stripePaymentIntentId}</span></div>` : ''}
  ` : manualMethod ? `
    ${rowState}
    <div style="display:flex;justify-content:space-between;font-size:13px;padding:6px 0">
      <span style="color:#16a34a;font-weight:600">Způsob platby</span>
      <span style="color:#0f1a14;font-weight:700">${manualLabel}</span>
    </div>
    ${showBankAccount ? rowBank : ''}
    ${data.transaction_ref ? `<div style="display:flex;justify-content:space-between;font-size:12px;padding:4px 0"><span style="color:#16a34a;font-weight:600">Č. transakce</span><span style="color:#6b7280;font-weight:700;font-family:'Courier New',monospace">${data.transaction_ref}</span></div>` : ''}
  ` : `
    ${rowState}
    ${rowBank}
  `

  const badgeBg = badge.tone === 'paid' ? '#74FB71'
    : badge.tone === 'refund' ? '#fca5a5'
    : '#fbbf24'
  const badgeText = '#000000'

  return `<!DOCTYPE html>
<html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${titleUpper} ${number}</title>
<style>
  /* Zhuštěná verze pro 1-stránkové PDF (PDFShift A4, margin 8mm).
     print-color-adjust:exact → barvy pozadí i při tisku z prohlížeče. */
  @page{size:A4;margin:8mm}
  *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  html,body{margin:0;padding:0}
  body{background:#d9dee2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f1a14;-webkit-font-smoothing:antialiased}
  .inv-wrap{max-width:780px;margin:0 auto;background:#ffffff}
  .inv-2col{width:100%;border-collapse:separate;border-spacing:18px 0}
  .inv-2col > tbody > tr > td{vertical-align:top;width:50%}
  .inv-header-grid > tbody > tr > td{vertical-align:middle}
  .inv-pad-32{padding:14px 32px 4px}
  @media only screen and (max-width:600px){
    .inv-pad-32{padding:14px 16px}
    .inv-2col{border-spacing:0 10px !important}
    .inv-2col > tbody > tr > td,
    .inv-2col > tbody > tr{display:block !important;width:100% !important;box-sizing:border-box}
    .inv-header-grid > tbody > tr > td,
    .inv-header-grid > tbody > tr{display:block !important;width:100% !important;text-align:left !important}
    .inv-header-grid td[style*="text-align:right"]{text-align:left !important;margin-top:10px}
    .inv-summary-row > tbody > tr > td:first-child{display:none !important}
    .inv-summary-row > tbody > tr > td{display:block !important;width:100% !important}
    .inv-items-table th,.inv-items-table td{font-size:11px !important;padding:8px 8px !important}
    .inv-footer-grid > tbody > tr > td,
    .inv-footer-grid > tbody > tr{display:block !important;width:100% !important;padding:0 0 10px !important}
  }
</style>
</head>
<body>
<div class="inv-wrap" style="max-width:780px;margin:0 auto;background:#ffffff">

  <!-- HEADER -->
  <div style="background:#000000;padding:18px 32px">
    <table role="presentation" class="inv-header-grid" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
      <tr>
        <td style="vertical-align:middle;width:50%">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td style="vertical-align:middle;padding-right:14px"><img src="${LOGO_URL}" alt="MotoGo24" width="52" height="52" style="display:block;border:0"/></td>
            <td style="vertical-align:middle">
              <div style="color:#ffffff;font-size:22px;font-weight:900;letter-spacing:2px;line-height:1">MOTO GO 24</div>
              <div style="color:#ffffff;font-size:10px;font-weight:400;letter-spacing:4px;margin-top:4px">PŮJČOVNA MOTOREK</div>
            </td>
          </tr></table>
        </td>
        <td style="vertical-align:middle;text-align:right">
          <div style="display:inline-block;border-radius:3px;overflow:hidden;font-size:0;margin-bottom:8px">
            <span style="display:inline-block;background:#1a1a1a;color:#74FB71;font-size:10px;font-weight:800;letter-spacing:1px;padding:4px 8px">${tcode}</span><span style="display:inline-block;background:${badgeBg};color:${badgeText};font-size:10px;font-weight:800;letter-spacing:1px;padding:4px 8px">${badge.label}</span>
          </div>
          <div style="color:#ffffff;font-size:18px;font-weight:600;line-height:1.2">${titleUpper} č. ${number}</div>
          ${bookingNumber ? `<div style="color:#9ca3af;font-size:11px;margin-top:3px">Rezervace č. ${bookingNumber}</div>` : ''}
        </td>
      </tr>
    </table>
  </div>

  <!-- DODAVATEL / ODBĚRATEL -->
  <div class="inv-pad-32" style="padding:14px 32px 4px">
    <table role="presentation" class="inv-2col" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:18px 0">
      <tr>
        <td style="vertical-align:top;width:50%">
          <div style="font-size:11px;font-weight:800;color:#16a34a;letter-spacing:1.5px;margin-bottom:6px">DODAVATEL</div>
          <table role="presentation" cellpadding="0" cellspacing="0" style="font-size:11.5px;line-height:1.5">
            <tr><td style="${supLabel}">Název</td><td style="${supValue}">${supplier.name}</td></tr>
            <tr><td style="${supLabel}">${inRegister ? 'Sídlo' : 'Adresa'}</td><td style="${supValue}">${supplier.address}</td></tr>
            <tr><td style="${supLabel}">IČO</td><td style="${supValue}">${supplier.ico}</td></tr>
            ${inRegister ? `<tr><td style="${supLabel}">Zápis</td><td style="${supValue}">${registerInvoiceLine(supplier)}</td></tr>` : ''}
            ${supplier.vatPayer && supplier.dic ? `<tr><td style="${supLabel}">DIČ</td><td style="${supValue}">${supplier.dic}</td></tr>` : ''}
            ${inRegister && !supplier.vatPayer ? `<tr><td colspan="2" style="${supValue}">${VAT_NOTE}</td></tr>` : ''}
            <tr><td style="${supLabel}">E-mail</td><td style="${supValue}">${supplier.email}</td></tr>
            <tr><td style="${supLabel}">Telefon</td><td style="${supValue}">${supplier.phone}</td></tr>
          </table>
        </td>
        <td style="vertical-align:top;width:50%">
          <div style="font-size:11px;font-weight:800;color:#16a34a;letter-spacing:1.5px;margin-bottom:6px">ODBĚRATEL</div>
          <table role="presentation" cellpadding="0" cellspacing="0" style="font-size:11.5px;line-height:1.5">
            <tr><td style="color:#16a34a;padding-right:14px;vertical-align:top">Jméno</td><td style="color:#0f1a14;font-weight:700">${customer.full_name || customer.name || '—'}</td></tr>
            ${customer.company ? `<tr><td style="color:#16a34a;padding-right:14px;vertical-align:top">Firma</td><td style="color:#0f1a14;font-weight:700">${customer.company}</td></tr>` : ''}
            ${customer.company_address ? `<tr><td style="color:#16a34a;padding-right:14px;vertical-align:top">Sídlo</td><td style="color:#0f1a14;font-weight:700">${customer.company_address}</td></tr>` : ''}
            <tr><td style="color:#16a34a;padding-right:14px;vertical-align:top">Adresa</td><td style="color:#0f1a14;font-weight:700">${customerAddr}</td></tr>
            ${customer.ico ? `<tr><td style="color:#16a34a;padding-right:14px;vertical-align:top">IČO</td><td style="color:#0f1a14;font-weight:700">${customer.ico}${customer.dic ? ` / DIČ ${customer.dic}` : ''}</td></tr>` : ''}
            <tr><td style="color:#16a34a;padding-right:14px;vertical-align:top">E-mail</td><td style="color:#0f1a14;font-weight:700">${customer.email || '—'}</td></tr>
            <tr><td style="color:#16a34a;padding-right:14px;vertical-align:top">Telefon</td><td style="color:#0f1a14;font-weight:700">${customer.phone || '—'}</td></tr>
          </table>
        </td>
      </tr>
    </table>
  </div>

  <!-- FAKTURAČNÍ ÚDAJE / PLATBA -->
  <div class="inv-pad-32" style="padding:8px 32px 4px">
    <table role="presentation" class="inv-2col" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:18px 0">
      <tr>
        <td style="vertical-align:top;width:50%">
          <div style="font-size:11px;font-weight:800;color:#16a34a;letter-spacing:1.5px;margin-bottom:6px">FAKTURAČNÍ ÚDAJE</div>
          <table role="presentation" cellpadding="0" cellspacing="0" style="font-size:11.5px;line-height:1.5">
            <tr><td style="color:#16a34a;padding-right:14px;vertical-align:top">Číslo faktury</td><td style="color:#0f1a14;font-weight:700">${number}</td></tr>
            <tr><td style="color:#16a34a;padding-right:14px;vertical-align:top">Variabilní symbol</td><td style="color:#0f1a14;font-weight:700">${String(rawData?.variable_symbol || rawData?.number || '').replace(/\D/g, '') || number}</td></tr>
            ${bookingNumber ? `<tr><td style="color:#16a34a;padding-right:14px;vertical-align:top">Číslo rezervace</td><td style="color:#0f1a14;font-weight:700">${bookingNumber}</td></tr>` : ''}
            <tr><td style="color:#16a34a;padding-right:14px;vertical-align:top">Datum vystavení</td><td style="color:#0f1a14;font-weight:700">${fmtDate(data.issue_date)}</td></tr>
            <tr><td style="color:#16a34a;padding-right:14px;vertical-align:top">Datum splatnosti</td><td style="color:#0f1a14;font-weight:700">${fmtDate(data.due_date)}</td></tr>
            ${badge.tone === 'paid' ? `<tr><td style="color:#16a34a;padding-right:14px;vertical-align:top">Datum úhrady</td><td style="color:#0f1a14;font-weight:700">${fmtDate(data.paid_date || data.issue_date)}</td></tr>` : ''}
          </table>
        </td>
        <td style="vertical-align:top;width:50%">
          <div style="font-size:11px;font-weight:800;color:#16a34a;letter-spacing:1.5px;margin-bottom:6px">PLATBA</div>
          ${paymentBlock}
        </td>
      </tr>
    </table>
  </div>

  <!-- POLOŽKY -->
  <div class="inv-pad-32" style="padding:8px 32px 0">
    <div style="font-size:11px;font-weight:800;color:#16a34a;letter-spacing:1.5px;margin-bottom:6px">POLOŽKY</div>
    <table role="presentation" class="inv-items-table" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #e5e7eb">
      <thead>
        <tr style="background:#000000">
          <th style="padding:8px 12px;color:#ffffff;font-size:11px;font-weight:700;text-align:left;letter-spacing:.5px">Položka</th>
          <th style="padding:8px 12px;color:#ffffff;font-size:11px;font-weight:700;text-align:left;letter-spacing:.5px">Popis</th>
          <th style="padding:8px 12px;color:#ffffff;font-size:11px;font-weight:700;text-align:right;letter-spacing:.5px">Ks</th>
          <th style="padding:8px 12px;color:#ffffff;font-size:11px;font-weight:700;text-align:right;letter-spacing:.5px">Cena</th>
        </tr>
      </thead>
      <tbody>${buildItemsRows(items)}</tbody>
    </table>
  </div>

  <!-- SOUHRN -->
  <div class="inv-pad-32" style="padding:8px 32px 12px">
    <table role="presentation" class="inv-summary-row" width="100%" cellpadding="0" cellspacing="0">
      <tr>
        <td style="width:55%">&nbsp;</td>
        <td style="width:45%">
          <!-- Neplátce DPH — bez řádku DPH/Mezisoučet, jen výsledná částka. -->
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #86efac">
            <tr style="background:#dcfce7">
              <td style="padding:10px 12px;font-size:14px;color:#0f1a14;font-weight:800">Celkem</td>
              <td style="padding:10px 12px;font-size:14px;color:#0f1a14;font-weight:800;text-align:right;font-variant-numeric:tabular-nums">${fmtPrice(Math.abs(total))}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </div>

  ${!isProforma && !isCreditNote && data.voucher_codes && data.voucher_codes.length > 0 ? `<div style="margin:0 32px 8px;padding:10px;background:#dcfce7;border-radius:6px;border:1px solid #86efac">
    <div style="font-size:11px;font-weight:800;color:#166534;letter-spacing:1.5px;margin-bottom:4px">DÁRKOVÉ POUKAZY</div>
    ${data.voucher_codes.map(c => `<div style="font-size:13px;font-weight:700;font-family:'Courier New',monospace;color:#166534;padding:1px 0">${c}</div>`).join('')}
    ${data.voucherValidUntil ? `<div style="font-size:11px;color:#166534;margin-top:4px">Platnost: 3 roky (do ${fmtDate(data.voucherValidUntil)})</div>` : ''}
    <div style="font-size:10px;color:#4a6357;margin-top:3px">Kód uplatníte při rezervaci na ${SITE_LABEL} nebo v aplikaci MotoGo24.</div>
  </div>` : ''}

  ${data.door_codes && data.door_codes.length > 0 ? `<div style="margin:0 32px 8px;padding:10px;background:#e0f2fe;border-radius:6px;border:1px solid #0284c7">
    <div style="font-size:11px;font-weight:800;color:#0c4a6e;letter-spacing:1.5px;margin-bottom:4px">PŘÍSTUPOVÉ KÓDY K POBOČCE</div>
    ${codesReleased ? data.door_codes.map(dc => `<div style="font-size:12px;font-weight:700;color:#0c4a6e;padding:2px 0">${dc.code_type === 'motorcycle' ? 'Kód k motorce' : 'Kód šatny'}: <span style="font-size:16px;letter-spacing:3px;color:#0369a1;font-family:'Courier New',monospace">${dc.door_code}</span></div>`).join('') : ''}
    ${!codesReleased ? '<div style="font-size:11px;font-weight:600;color:#b45309;margin-top:4px">Kódy budou zaslány po ověření dokladů (OP/pas/ŘP).</div>' : '<div style="font-size:10px;color:#164e63;margin-top:4px">Kódy jsou platné pouze po dobu trvání pronájmu.</div>'}
  </div>` : ''}

  ${data.notes ? `<div style="margin:0 32px 8px;padding:7px 12px;background:#fffbeb;border-left:3px solid #f59e0b;font-size:11px;color:#78350f"><strong>Poznámka:</strong> ${data.notes}</div>` : ''}

  ${isProforma ? `<div style="margin:0 32px 8px;padding:7px 12px;background:#fef3c7;border-left:3px solid #f59e0b;font-size:11px;color:#78350f">Tento doklad není dokladem o přijaté platbě. Po přijetí platby Vám bude vystaven doklad k přijaté platbě.</div>` : ''}
  ${isPaymentReceipt ? `<div style="margin:0 32px 8px;padding:7px 12px;background:#ecfdf5;border-left:3px solid #16a34a;font-size:11px;color:#065f46">Tento doklad potvrzuje přijetí platby.</div>` : ''}
  ${isCreditNote ? `<div style="margin:0 32px 8px;padding:7px 12px;background:#fef2f2;border-left:3px solid #dc2626;font-size:11px;color:#991b1b"><strong>DOBROPIS</strong> — Tento doklad je dokladem o vrácení platby. Částka byla vrácena na platební kartu zákazníka prostřednictvím Stripe.</div>` : ''}
  ${isShopFinal ? `<div style="margin:0 32px 8px;padding:7px 12px;background:#ecfdf5;border-left:3px solid #16a34a;font-size:11px;color:#065f46">Konečná faktura — platba byla již provedena. K úhradě: 0 Kč.</div>` : ''}

  <!-- KONTAKT + QR -->
  <div style="background:#000000;padding:14px 32px;margin-top:6px">
    <table role="presentation" class="inv-footer-grid" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>
      <td style="vertical-align:top;padding-right:14px">
        <div style="border:1px solid #74FB71;border-radius:6px;padding:10px 12px;color:#ffffff;font-size:11.5px;line-height:1.5">
          <div style="font-size:13px;font-weight:800;color:#ffffff">Motogo24</div>
          <div style="font-size:13px;font-weight:800;color:#ffffff;margin-bottom:4px">${supplier.name}</div>
          <div style="color:#9ca3af">${supplier.address}</div>
          <div style="color:#9ca3af">IČO: ${supplier.ico}</div>
          ${regFoot ? `<div style="color:#9ca3af">${regFoot}</div>` : ''}
          <div><span style="color:#9ca3af">Telefon:</span> <span style="color:#74FB71">${supplier.phone}</span></div>
          <div><span style="color:#9ca3af">E-mail:</span> <span style="color:#74FB71">${supplier.email}</span></div>
          <div><span style="color:#9ca3af">Web:</span> <span style="color:#74FB71">${SITE_LABEL}</span></div>
        </div>
      </td>
      <td style="vertical-align:top;width:110px;text-align:center">
        <a href="${SITE_URL}" style="text-decoration:none"><img src="${QR_URL}" alt="${SITE_LABEL}" width="100" height="100" style="display:block;background:#ffffff;padding:5px;border-radius:4px"/></a>
        <div style="color:#9ca3af;font-size:10px;margin-top:4px">${SITE_LABEL}</div>
      </td>
    </tr></table>
  </div>

  <!-- FOOTER -->
  <div style="background:#000000;padding:8px 32px;color:#ffffff;font-size:10.5px;line-height:1.5;border-top:1px solid #1a1a1a">
    <strong style="color:#ffffff">${supplier.name}</strong>
    <span style="color:#9ca3af"> &nbsp;|&nbsp; </span>${supplier.address}
    <span style="color:#9ca3af"> &nbsp;|&nbsp; </span>IČO: ${supplier.ico}
    <span style="color:#9ca3af"> &nbsp;|&nbsp; </span><span style="color:#74FB71">${supplier.phone}</span>
    <span style="color:#9ca3af"> &nbsp;|&nbsp; </span><span style="color:#74FB71">${supplier.email}</span>
    <span style="color:#9ca3af"> &nbsp;|&nbsp; </span><span style="color:#74FB71">${SITE_LABEL}</span>
  </div>

</div>
</body>
</html>`
}

export { fmtDate, fmtPrice }
