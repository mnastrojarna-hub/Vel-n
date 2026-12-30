import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { isTrustedCaller } from '../_shared/auth.ts';
import { googleReviewBlock, loadGoogleReviewUrl } from '../_shared/review-links.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { normalizeLang, helpCardLabels, invoiceEmailSnippets } from './i18n.ts';
import { creditNoteMail } from './credit-note.ts';
import { BRAND_TAGLINE, FOLLOW_US_LABELS, pickLang, resolveTemplateForLang as resolveTemplateShared } from '../_shared/email-translate.ts';
// Patička e-mailu: provozovatel z app_settings.company_info (_shared/company.ts), nic natvrdo.
import { emailFooterCompanyHtml, issuerOf, loadCompany } from '../_shared/company.ts';
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') || '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_SERVICE_KEY = Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const FROM_EMAIL = Deno.env.get('FROM_EMAIL') || 'noreply@motogo24.cz';
const REPLY_TO = 'info@motogo24.cz';
const SITE_URL = Deno.env.get('SITE_URL') || 'https://www.motogo24.cz';
const FB_URL = 'https://www.facebook.com/profile.php?id=61581614672839';
const IG_URL = 'https://www.instagram.com/moto.go24/';
// ── i18n: doména zákazníka dle jazyka (cs → .cz, ostatní → .com) ────────────
const DOMAIN_INTL = 'https://motogo24.com';
function siteForLang(lang) {
  return lang === 'cs' ? SITE_URL : DOMAIN_INTL;
}
function webLabelForLang(lang) {
  return lang === 'cs' ? 'www.motogo24.cz' : 'motogo24.com';
}
/** URL odkazy motogo24.cz → zákazníkova doména (jen non-cs; e-mail se nemění). */ function localizeBodyLinks(html, lang) {
  if (lang === 'cs' || !html) return html;
  return html.replace(/https?:\/\/(?:www\.)?motogo24\.cz/gi, DOMAIN_INTL);
}
// ── i18n: dynamický překlad CZ mailové šablony — sdílený modul _shared/email-translate.ts
// deno-lint-ignore no-explicit-any
function resolveTemplateForLang(supabase, tpl, lang) {
  return resolveTemplateShared(supabase, tpl, lang, 'send-invoice-email');
}
// Google review CTA (googleReviewBlock) — sdílené v _shared/review-links.ts; odkaz vždy Google
// z app_settings.google_review_url (stejný zdroj jako appka a poděkovací mail).
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};
function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS,
      'Content-Type': 'application/json'
    }
  });
}
/** Jazyk zákazníka: explicitní `language` z volajícího > detect_customer_language
 *  (rezervace → objednávka e-shopu → profil) > 'cs'. Velín (Faktury, Nová faktura,
 *  náhled dokladu) jazyk neposílá — dřív proto šly faktury cizincům vždy česky. */ // deno-lint-ignore no-explicit-any
async function resolveCustomerLang(supabase, explicit, inv) {
  if (explicit) return normalizeLang(String(explicit));
  if (!inv || !(inv.customer_id || inv.booking_id || inv.order_id)) return 'cs';
  try {
    const { data } = await supabase.rpc('detect_customer_language', {
      p_user_id: inv.customer_id || null,
      p_booking_id: inv.booking_id || null,
      p_order_id: inv.order_id || null
    });
    return normalizeLang(typeof data === 'string' ? data : null);
  } catch  {
    return 'cs';
  }
}
const fmtDate = (d)=>d ? new Date(d).toLocaleDateString('cs-CZ') : '—';
const fmtMoney = (n)=>n.toLocaleString('cs-CZ', {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2
  });
const fmtPrice = (n)=>(n || 0).toLocaleString('cs-CZ', {
    minimumFractionDigits: 0
  });
/** Replace {{var}} placeholders */ function renderTemplate(template, vars) {
  if (!template) return '';
  let result = template;
  for (const [key, val] of Object.entries(vars)){
    result = result.replaceAll(`{{${key}}}`, val || '');
  }
  return result.replace(/\{\{[^}]+\}\}/g, '');
}
/** Wrap body HTML in unified MotoGo24 email layout (1:1 with invoice design + screen reference) */ function wrapInBrandedLayout(bodyHtml, lang = 'cs') {
  const hc = helpCardLabels(lang);
  const custSite = siteForLang(lang);
  const webLabel = webLabelForLang(lang);
  // Vertikální hlavička 1:1 s brand logem (sjednoceno se send-booking-email)
  const headerNew = `<div style="background:#000000;padding:36px 24px;text-align:center">
    <img src="${SITE_URL}/gfx/logo-icon.png" alt="MotoGo24" width="110" height="110" style="display:inline-block;border:0;margin-bottom:16px"/>
    <div style="color:#ffffff;font-size:32px;font-weight:900;letter-spacing:3px;line-height:1">MOTO GO 24</div>
    <div style="color:#ffffff;font-size:11px;font-weight:400;letter-spacing:6px;margin-top:8px">${pickLang(BRAND_TAGLINE, lang)}</div>
  </div>`;
  const header = headerNew;
  const helpCard = `<div style="margin:24px 32px 0;background:#000000;border:2px solid #74FB71;border-radius:8px;padding:24px">
    <div style="color:#74FB71;font-size:18px;font-weight:800;margin:0 0 8px">${hc.title}</div>
    <div style="color:#ffffff;font-size:13px;margin:0 0 16px">${hc.body}</div>
    <a href="mailto:info@motogo24.cz" style="display:inline-block;background:#74FB71;color:#000000;font-size:13px;font-weight:700;text-decoration:none;padding:12px 28px;border-radius:24px">${hc.cta}</a>
  </div>`;
  const footer = `<div style="background:#000000;padding:24px 32px;margin-top:24px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>
      <td style="vertical-align:top;padding-right:16px">
        <div style="border:1px solid #74FB71;border-radius:6px;padding:16px;color:#ffffff;font-size:12px;line-height:1.7">
          <div style="font-size:14px;font-weight:800;color:#ffffff">Motogo24</div>
          ${emailFooterCompanyHtml()}
          <div><span style="color:#9ca3af">Telefon:</span> <span style="color:#74FB71">+420 774 256 271</span></div>
          <div><span style="color:#9ca3af">E-mail:</span> <span style="color:#74FB71">info@motogo24.cz</span></div>
          <div><span style="color:#9ca3af">Web:</span> <span style="color:#74FB71">${webLabel}</span></div>
        </div>
      </td>
      <td style="vertical-align:top;width:130px;text-align:center">
        <a href="${custSite}" style="text-decoration:none"><img src="https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data=${encodeURIComponent(custSite)}" alt="${webLabel}" width="120" height="120" style="display:block;background:#ffffff;padding:6px;border-radius:4px"/></a>
        <div style="color:#9ca3af;font-size:10px;margin-top:6px">${webLabel}</div>
      </td>
    </tr></table>
    <div style="text-align:center;margin-top:18px;padding-top:16px;border-top:1px solid #1f3a2c">
      <div style="color:#9ca3af;font-size:11px;letter-spacing:2px;margin-bottom:10px">${pickLang(FOLLOW_US_LABELS, lang)}</div>
      <a href="${FB_URL}" style="display:inline-block;margin:0 6px;text-decoration:none" target="_blank" rel="noopener"><img src="${SITE_URL}/gfx/facebook-footer.svg" alt="Facebook" width="32" height="32" style="display:inline-block;border:0"/></a>
      <a href="${IG_URL}" style="display:inline-block;margin:0 6px;text-decoration:none" target="_blank" rel="noopener"><img src="${SITE_URL}/gfx/instagram-footer.svg" alt="Instagram" width="32" height="32" style="display:inline-block;border:0"/></a>
    </div>
  </div>`;
  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#d9dee2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f1a14;-webkit-font-smoothing:antialiased">
  <div style="max-width:780px;margin:0 auto;background:#ffffff">
    ${header}
    <div style="padding:32px;color:#0f1a14;font-size:14px;line-height:1.7">${bodyHtml}</div>
    ${helpCard}
    ${footer}
  </div>
</body></html>`;
}
async function sendWithRetry(emailData) {
  for(let attempt = 1; attempt <= 2; attempt++){
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + RESEND_API_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(emailData)
      });
      if (res.ok) {
        const data = await res.json();
        return {
          success: true,
          provider_id: data.id
        };
      }
      const errBody = await res.text();
      if (attempt === 2) return {
        success: false,
        error: `Resend ${res.status}: ${errBody}`
      };
    } catch (e) {
      if (attempt === 2) return {
        success: false,
        error: e.message
      };
    }
    await new Promise((r)=>setTimeout(r, 1000 * attempt));
  }
  return {
    success: false,
    error: 'Resend retry exhausted'
  };
}
/** Map invoice type to email_templates slug */ const TYPE_TO_SLUG = {
  advance: 'invoice_advance',
  proforma: 'invoice_advance',
  payment_receipt: 'invoice_payment_receipt',
  final: 'invoice_final',
  issued: 'invoice_final',
  shop_final: 'invoice_shop_final',
  shop_proforma: 'invoice_advance',
  credit_note: 'invoice_credit_note'
};
const TYPE_LABELS = {
  advance: 'Z\u00e1lohov\u00e1 faktura',
  final: 'Kone\u010dn\u00e1 faktura',
  proforma: 'Proforma faktura',
  issued: 'Faktura vydan\u00e1',
  payment_receipt: 'Doklad o platb\u011b',
  shop_final: 'Faktura \u2014 e-shop',
  shop_proforma: 'Proforma \u2014 e-shop',
  credit_note: 'Dobropis'
};
serve(async (req)=>{
  if (req.method === 'OPTIONS') return new Response('ok', {
    headers: CORS
  });
  // 2026-10-11 (audit edge-auth): jen service klíč (env / app_settings) nebo AKTIVNÍ
  // admin (Velín). Dřív bez kontroly = otevřený relay HTML mailů z noreply@ a doklady
  // na libovolnou adresu. Volá ji výhradně Velín (admin JWT).
  if (!await isTrustedCaller(req)) return jsonResponse({
    success: false,
    error: 'forbidden'
  }, 403);
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
  const company = await loadCompany(supabase) // patička mailu = aktuální provozovatel (nikdy nevyhodí)
  ;
  try {
    const { invoice_id, html_content, customer_email, customer_name, invoice_number, language } = await req.json();
    if (!invoice_id) return jsonResponse({
      success: false,
      error: 'Missing invoice_id'
    }, 400);
    // If InvoicePreviewModal passed html_content directly, use it as-is when it's a full invoice document
    if (html_content && customer_email) {
      let langRef = null;
      if (!language) {
        try {
          langRef = (await supabase.from('invoices').select('customer_id, booking_id, order_id').eq('id', invoice_id).maybeSingle()).data;
        } catch  {}
      }
      const custLang = await resolveCustomerLang(supabase, language, langRef);
      const snip = invoiceEmailSnippets('issued', custLang, {
        invoice_number: invoice_number || '\u2014'
      });
      const subject = snip.subject;
      const isFullDoc = /^\s*<!DOCTYPE/i.test(html_content) || /<html[\s>]/i.test(html_content);
      // Pojistka vystavitele: celý doklad vyrenderovaný v prohlížeči musí nést vystavitele uloženého
      // u dokladu (invoices.issuer_snapshot, jinak aktuální provozovatel). Záložka Velínu otevřená
      // z doby před změnou provozovatele by jinak zákazníkovi poslala doklad s jiným dodavatelem.
      if (isFullDoc) {
        let row = null;
        try {
          row = (await supabase.from('invoices').select('*').eq('id', invoice_id).limit(1)).data?.[0] ?? null;
        } catch  {}
        const issuerIco = row ? issuerOf(row, company).ico : '';
        if (issuerIco && !String(html_content).includes(issuerIco)) {
          try {
            await supabase.from('debug_log').insert({
              source: 'send-invoice-email',
              action: 'issuer_mismatch',
              status: 'error',
              request_data: {
                invoice_id,
                invoice_number: invoice_number || null,
                expected_ico: issuerIco
              }
            });
          } catch  {}
          return jsonResponse({
            success: false,
            code: 'issuer_mismatch',
            error: 'Náhled dokladu nenese vystavitele uloženého u dokladu – obnovte stránku Velínu (Ctrl+F5) a odešlete doklad znovu.'
          }, 409);
        }
      }
      const html = isFullDoc ? html_content : wrapInBrandedLayout(html_content, custLang);
      if (!RESEND_API_KEY) return jsonResponse({
        success: false,
        error: 'RESEND_API_KEY not configured'
      }, 500);
      const result = await sendWithRetry({
        from: FROM_EMAIL,
        reply_to: REPLY_TO,
        to: customer_email,
        subject,
        html
      });
      try {
        await supabase.from('sent_emails').insert({
          template_slug: 'invoice',
          recipient_email: customer_email,
          subject,
          body_html: html,
          status: result.success ? 'sent' : 'failed',
          error_message: result.error || null,
          provider_id: result.provider_id || null
        });
      } catch  {}
      try {
        await supabase.from('message_log').insert({
          channel: 'email',
          direction: 'outbound',
          recipient_email: customer_email,
          template_slug: 'invoice',
          content_preview: subject.slice(0, 160),
          body: html,
          external_id: result.provider_id || null,
          status: result.success ? 'sent' : 'failed',
          error_message: result.error || null,
          is_marketing: false
        });
      } catch  {}
      if (!result.success) return jsonResponse({
        success: false,
        error: result.error
      }, 502);
      return jsonResponse({
        success: true,
        provider_id: result.provider_id
      });
    }
    // Load invoice from DB
    const { data: invoice, error: invErr } = await supabase.from('invoices').select('id, number, type, total, issue_date, due_date, status, variable_symbol, customer_id, booking_id, order_id, pdf_path, stripe_refund_id, profiles(full_name, email)').eq('id', invoice_id).maybeSingle();
    if (invErr || !invoice) return jsonResponse({
      success: false,
      error: 'Invoice not found'
    }, 404);
    const custLang = await resolveCustomerLang(supabase, language, invoice);
    const profile = invoice.profiles;
    // Objednávka z webu bez účtu nemá profil → e-mail a jméno z objednávky
    let order = null;
    if (invoice.order_id) {
      try {
        order = (await supabase.from('shop_orders').select('order_number, customer_email, customer_name').eq('id', invoice.order_id).maybeSingle()).data;
      } catch  {}
    }
    const recipientEmail = customer_email || profile?.email || order?.customer_email;
    const recipientName = customer_name || profile?.full_name || order?.customer_name;
    if (!recipientEmail) return jsonResponse({
      success: false,
      error: 'No customer email available'
    }, 400);
    // DEDUP: faktura jen JEDNOU. Brání dvojímu odeslání téhož dokladu (StrictMode
    // re-mount / dvojklik / retry). Shoda = `sent` e-mail s tímto číslem na stejnou
    // adresu za posledních 10 min.
    try {
      const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const { data: dup } = await supabase.from('message_log').select('id').eq('channel', 'email').eq('recipient_email', recipientEmail).eq('status', 'sent').ilike('content_preview', `%${invoice.number}%`).gte('created_at', since).limit(1);
      if (dup && dup.length > 0) return jsonResponse({
        success: true,
        deduped: true
      });
    } catch (e) {}
    const invoiceLabel = TYPE_LABELS[invoice.type] || 'Faktura';
    const templateSlug = TYPE_TO_SLUG[invoice.type] || 'invoice_final';
    // Template variables
    const vars = {
      customer_name: recipientName || '',
      invoice_number: invoice.number || '',
      invoice_type: invoiceLabel,
      total: fmtPrice(invoice.total),
      issue_date: fmtDate(invoice.issue_date),
      due_date: fmtDate(invoice.due_date),
      variable_symbol: invoice.variable_symbol || invoice.number || ''
    };
    // Try to load template from DB
    let templateHtml = '';
    let subject = '';
    const { data: tpl } = await supabase.from('email_templates').select('slug, subject, body_html, active, subject_translations, body_translations').eq('slug', templateSlug).eq('active', true).maybeSingle();
    if (tpl?.body_html) {
      // Velín = jen CZ. Non-cz → dynamický překlad přes API (cache + hash).
      const resolved = await resolveTemplateForLang(supabase, tpl, custLang);
      templateHtml = renderTemplate(resolved.body, vars);
      subject = renderTemplate(resolved.subject, vars);
    }
    // Dobropis: vlastní dopis o vrácených penězích (doklad jde v příloze). Šablona ve Velínu má přednost, pokud existuje.
    const cnMail = invoice.type !== 'credit_note' ? null : (l)=>creditNoteMail(l, {
        number: invoice.number || '',
        amount: fmtMoney(Math.abs(Number(invoice.total) || 0)),
        order: order?.order_number,
        card: !!invoice.stripe_refund_id
      });
    if (cnMail && !templateHtml) ({ subject, body: templateHtml } = cnMail(custLang));
    // i18n snippets pro subject + intro/closing/labels
    const snip = invoiceEmailSnippets(invoice.type || 'issued', custLang, {
      invoice_number: invoice.number || ''
    });
    // Fallback subject (i18n)
    if (!subject) {
      subject = snip.subject;
    }
    // Fallback body (i18n) \u2014 tabulka popisk\u016f v jazyce z\u00e1kazn\u00edka, \u010d\u00edsla/data neutral
    if (!templateHtml) {
      templateHtml = `<p>${snip.intro}</p>
<div style="background:#f1faf7;border:1px solid #d4e8e0;border-radius:12px;padding:16px;margin:20px 0">
  <table style="width:100%;border-collapse:collapse;font-size:14px;color:#374151">
    <tr><td style="padding:4px 0;font-weight:700">${snip.tableLabels.num}</td><td>${invoice.number}</td></tr>
    <tr><td style="padding:4px 0;font-weight:700">${snip.tableLabels.issue}</td><td>${fmtDate(invoice.issue_date)}</td></tr>
    <tr><td style="padding:4px 0;font-weight:700">${snip.tableLabels.due}</td><td>${fmtDate(invoice.due_date)}</td></tr>
    ${invoice.variable_symbol ? `<tr><td style="padding:4px 0;font-weight:700">${snip.tableLabels.vs}</td><td>${invoice.variable_symbol}</td></tr>` : ''}
    <tr><td style="padding:4px 0;font-weight:700">${snip.tableLabels.total}</td><td style="font-weight:700;color:#1a8a18">${fmtPrice(invoice.total)} K\u010d</td></tr>
  </table>
</div>
<p>${snip.outro}</p>
<p>${snip.closing}</p>`;
    }
    if (!RESEND_API_KEY) return jsonResponse({
      success: false,
      error: 'RESEND_API_KEY not configured'
    }, 500);
    // Prefer the full unified-design invoice HTML from Storage as the email body (1:1 with PDF/screen).
    // Fallback to DB email_template + branded wrapper when the file is missing.
    let html = '';
    const attachments = [];
    const attachmentsMeta = [];
    // Proč se to hlídá: dřív se `attachmentsMeta` zapisovalo JEŠTĚ PŘED stažením
    // souboru a chyba se spolkla prázdným catch. Mail pak odešel bez dokladu,
    // ale v `sent_emails` stálo, že přílohu vezl — reklamace „nepřišla mi
    // faktura" se tak nedala dohledat.
    let attachmentFailed = null;
    if (invoice.pdf_path) {
      const isPdfPath = /\.pdf$/i.test(invoice.pdf_path);
      const metaFilename = `${invoiceLabel.replace(/ /g, '-')}-${invoice.number}.${isPdfPath ? 'pdf' : 'html'}`;
      try {
        const { data: blob } = await supabase.storage.from('documents').download(invoice.pdf_path);
        if (!blob) attachmentFailed = 'soubor ve storage nenalezen';
        if (blob) {
          attachmentsMeta.push({
            filename: metaFilename,
            storage_path: invoice.pdf_path
          });
          const bytes = new Uint8Array(await blob.arrayBuffer());
          // Detekuj formát podle přípony (přechodné období: může být .pdf nebo .html)
          const isPdf = /\.pdf$/i.test(invoice.pdf_path);
          if (!isPdf) {
            const text = new TextDecoder('utf-8').decode(bytes);
            if (!cnMail && text && /<html[\s>]/i.test(text)) html = text // dobropis: tělo = dopis, doklad jen v příloze
            ;
          }
          const b64 = btoa(Array.from(bytes, (b)=>String.fromCharCode(b)).join(''));
          const ext = isPdf ? 'pdf' : 'html';
          attachments.push({
            content: b64,
            filename: `${invoiceLabel.replace(/ /g, '-')}-${invoice.number}.${ext}`
          });
        }
      } catch (e) {
        attachmentFailed = e.message;
      }
    } else {
      attachmentFailed = 'faktura nemá pdf_path (generování PDF neproběhlo)';
    }
    if (attachmentFailed) {
      console.error(`[send-invoice-email] ${invoice.number}: příloha nepřipojena — ${attachmentFailed}`);
      try {
        await supabase.from('debug_log').insert({
          source: 'send-invoice-email',
          action: 'attachment_missing',
          status: 'error',
          request_data: {
            invoice_number: invoice.number,
            invoice_id: invoice.id,
            reason: attachmentFailed
          }
        });
      } catch  {}
    }
    // Pro KF z e-shopu (shop_final) přidej Google review CTA tlačítko
    const reviewUrl = invoice.type === 'shop_final' ? await loadGoogleReviewUrl(supabase) : '';
    if (invoice.type === 'shop_final') {
      templateHtml = templateHtml + googleReviewBlock(custLang, reviewUrl);
    }
    if (!html) html = wrapInBrandedLayout(localizeBodyLinks(templateHtml, custLang), custLang);
    // Admin kopie do info@motogo24.cz vždy v CZ — rerendrujeme CZ verzi
    let adminHtml = html;
    let adminSubject = subject;
    if (custLang !== 'cs') {
      const csSnip = invoiceEmailSnippets(invoice.type || 'issued', 'cs', {
        invoice_number: invoice.number || ''
      });
      const csBody = `<p>${csSnip.intro}</p>
<div style="background:#f1faf7;border:1px solid #d4e8e0;border-radius:12px;padding:16px;margin:20px 0">
  <table style="width:100%;border-collapse:collapse;font-size:14px;color:#374151">
    <tr><td style="padding:4px 0;font-weight:700">${csSnip.tableLabels.num}</td><td>${invoice.number}</td></tr>
    <tr><td style="padding:4px 0;font-weight:700">${csSnip.tableLabels.issue}</td><td>${fmtDate(invoice.issue_date)}</td></tr>
    <tr><td style="padding:4px 0;font-weight:700">${csSnip.tableLabels.due}</td><td>${fmtDate(invoice.due_date)}</td></tr>
    ${invoice.variable_symbol ? `<tr><td style="padding:4px 0;font-weight:700">${csSnip.tableLabels.vs}</td><td>${invoice.variable_symbol}</td></tr>` : ''}
    <tr><td style="padding:4px 0;font-weight:700">${csSnip.tableLabels.total}</td><td style="font-weight:700;color:#1a8a18">${fmtPrice(invoice.total)} Kč</td></tr>
  </table>
</div>
<p>${csSnip.outro}</p>
<p>${csSnip.closing}</p>`;
      const csBodyWithReview = invoice.type === 'shop_final' ? csBody + googleReviewBlock('cs', reviewUrl) : csBody;
      adminHtml = wrapInBrandedLayout(cnMail ? cnMail('cs').body : csBodyWithReview, 'cs');
      adminSubject = cnMail ? cnMail('cs').subject : csSnip.subject;
    }
    const emailPayload = {
      from: FROM_EMAIL,
      reply_to: REPLY_TO,
      to: recipientEmail,
      subject,
      html
    };
    if (attachments.length > 0) emailPayload.attachments = attachments;
    const result = await sendWithRetry(emailPayload);
    // Send copy to info@
    if (result.success) {
      try {
        await sendWithRetry({
          from: FROM_EMAIL,
          to: REPLY_TO,
          subject: `[Kopie${custLang !== 'cs' ? ` — zákazník ${custLang.toUpperCase()}` : ''}] ${adminSubject}`,
          html: adminHtml
        });
      } catch  {}
    }
    // Log
    try {
      await supabase.from('message_log').insert({
        channel: 'email',
        direction: 'outbound',
        recipient_email: recipientEmail,
        customer_id: invoice.customer_id || null,
        booking_id: invoice.booking_id || null,
        template_slug: templateSlug,
        content_preview: subject.slice(0, 160),
        body: html,
        external_id: result.provider_id || null,
        status: result.success ? 'sent' : 'failed',
        error_message: result.error || null,
        is_marketing: false
      });
    } catch  {}
    // `recipient_id` neuvádět — v živé sent_emails neexistuje, jinak tichý catch zahodí celý insert (mail se neuloží do „Zaslané maily").
    try {
      await supabase.from('sent_emails').insert({
        template_slug: templateSlug,
        recipient_email: recipientEmail,
        booking_id: invoice.booking_id || null,
        subject,
        body_html: html,
        status: result.success ? 'sent' : 'failed',
        error_message: result.error || null,
        provider_id: result.provider_id || null,
        attachments_meta: attachmentsMeta.length ? attachmentsMeta : null
      });
    } catch  {}
    if (!result.success) {
      try {
        await supabase.from('debug_log').insert({
          source: 'send-invoice-email',
          action: 'invoice_email_failed',
          component: 'edge-function',
          status: 'error',
          error_message: result.error,
          request_data: {
            invoice_id
          }
        });
      } catch  {}
      return jsonResponse({
        success: false,
        error: result.error
      }, 502);
    }
    // Update invoice status
    if ([
      'issued',
      'draft'
    ].includes(invoice.status)) {
      try {
        await supabase.from('invoices').update({
          status: 'sent'
        }).eq('id', invoice_id);
      } catch  {}
    }
    return jsonResponse({
      success: true,
      provider_id: result.provider_id
    });
  } catch (err) {
    console.error('send-invoice-email error:', err);
    try {
      await supabase.from('debug_log').insert({
        source: 'send-invoice-email',
        action: 'unhandled_error',
        component: 'edge-function',
        status: 'error',
        error_message: err.message
      });
    } catch  {}
    return jsonResponse({
      error: err.message
    }, 500);
  }
});
