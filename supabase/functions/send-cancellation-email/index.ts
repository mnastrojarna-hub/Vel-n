import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { trustedCallerKind, forbidden } from '../_shared/auth.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { renderEmail, normalizeLang, helpCardLabels, refundDeferredNote } from './i18n.ts';
import { BRAND_TAGLINE, FOLLOW_US_LABELS, pickLang, resolveTemplateForLang as resolveTemplateShared } from '../_shared/email-translate.ts';
import { buildGearVars, GEAR_DEFAULT_ATTACHMENTS, gearCancellationReason, gearSubjectVars, loadGearBooking } from '../_shared/email-gear.ts';
import { gearFallbackLang, gearFallbackTemplate, gearFallbackVars, logGearTemplateFallback } from '../_shared/email-gear-fallback.ts';
import { gearTexts } from '../_shared/email-gear-blocks.ts';
import { refundTierPercent } from './refund-tier.ts';
import { loadSubCancel, withSubCancelNote } from './subscription-note.ts';
import { isTriggerDispatch, resolveTriggerDispatch } from './trigger-dispatch.ts';
// Oprava i3 (2026-11-07): vratka storna rozdělená na kartu a převod — odstavec z živých dobropisů storna (refund-split.ts).
import { loadRefundSplit, refundSplitNote, stornoCnSinceIso } from './refund-split.ts';
// Patička e-mailu: provozovatel z app_settings.company_info (_shared/company.ts), nic natvrdo.
import { emailFooterCompanyHtml, loadCompany } from '../_shared/company.ts';
import { cryptoCancelNote } from './crypto-note.ts';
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
  return resolveTemplateShared(supabase, tpl, lang, 'send-cancellation-email');
}
/** Send email with exponential backoff retry (max 3 attempts) */ async function sendWithRetry(emailData, maxRetries = 3) {
  for(let attempt = 1; attempt <= maxRetries; attempt++){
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
      if (attempt === maxRetries) {
        const errBody = await res.text();
        return {
          success: false,
          error: `Resend ${res.status}: ${errBody}`
        };
      }
    } catch (e) {
      if (attempt === maxRetries) return {
        success: false,
        error: e.message
      };
    }
    await new Promise((r)=>setTimeout(r, 1000 * Math.pow(2, attempt)));
  }
  return {
    success: false,
    error: 'Resend retry exhausted'
  };
}
/** Oprava i1 (2026-11-05): odstavec DB šablony s {{refund_amount}} („byl zpracován a vrácen“) pryč, když vratka
 *  nebyla potvrzena — místo něj jde dovětek o dokončení obsluhou. */ export function stripRefundParagraph(raw) {
  return (raw || '').replace(/<p\b[^>]*>(?:(?!<\/p>)[\s\S])*?\{\{refund_amount\}\}[\s\S]*?<\/p>/gi, '');
}
/** Replace {{var}} placeholders; unknown vars -> empty string */ function renderTemplate(template, vars) {
  if (!template) return '';
  let result = template;
  for (const [key, val] of Object.entries(vars)){
    result = result.replaceAll(`{{${key}}}`, val || '');
  }
  result = result.replace(/\{\{[^}]+\}\}/g, '');
  return result;
}
/** Wrap body HTML in unified MotoGo24 email layout (1:1 with invoice design + screen reference) */ function wrapInBrandedLayout(bodyHtml, lang = 'cs') {
  const hc = helpCardLabels(lang);
  const custSite = siteForLang(lang);
  const webLabel = webLabelForLang(lang);
  // Vertik\u00e1ln\u00ed hlavi\u010dka 1:1 s brand logem
  const header = `<div style="background:#000000;padding:36px 24px;text-align:center">
    <img src="${SITE_URL}/gfx/logo-icon.png" alt="MotoGo24" width="110" height="110" style="display:inline-block;border:0;margin-bottom:16px"/>
    <div style="color:#ffffff;font-size:32px;font-weight:900;letter-spacing:3px;line-height:1">MOTO GO 24</div>
    <div style="color:#ffffff;font-size:11px;font-weight:400;letter-spacing:6px;margin-top:8px">${pickLang(BRAND_TAGLINE, lang)}</div>
  </div>`;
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
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};
/** Download file from Supabase Storage and return as base64 */ async function downloadAsBase64(supabase, path) {
  try {
    const { data } = await supabase.storage.from('documents').download(path);
    if (!data) return null;
    const bytes = new Uint8Array(await data.arrayBuffer());
    return btoa(Array.from(bytes, (b)=>String.fromCharCode(b)).join(''));
  } catch  {
    return null;
  }
}
serve(async (req)=>{
  if (req.method === 'OPTIONS') return new Response('ok', {
    headers: CORS
  });
  // BEZPEČNOST 2026-10-11: jen důvěryhodný volající — service klíč (env: webhook /
  // process-refund…, app_settings: DB cancel_booking_tracked / auto_cancel_expired_pending)
  // nebo aktivní admin (Velín). Dřív kdokoli bez přihlášení spustil reálný Stripe
  // refund libovolné zaplacené rezervace a poslal storno mail (s dobropisem) kamkoli.
  const callerKind = await trustedCallerKind(req);
  if (!callerKind) return forbidden(CORS, 'trusted_caller_only');
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
  await loadCompany(supabase) // patička mailu = aktuální provozovatel (nikdy nevyhodí)
  ;
  try {
    const reqBody = await req.json();
    let { booking_id, customer_email, customer_name, motorcycle, start_date, end_date, cancellation_reason, cancelled_by_source, refund_amount, refund_percent, source = 'app', language } = reqBody;
    // HOTFIX storno 2026-10-29 (trigger-dispatch.ts): volání z DB triggeru (bez e-mailu a bez
    // vratky v těle) si vratku NIKDY nepočítá — převezme rozhodnutí cancel_booking_tracked
    // z téže transakce, u zaplacené rezervace jinak nedělá nic, u nezaplacené jen mail.
    let triggerMailOnly = false;
    if (booking_id && isTriggerDispatch(reqBody)) {
      const td = await resolveTriggerDispatch(supabase, booking_id);
      // Zaplacené storno bez vratky i mailu (hromadné storno / AI copilot) → 'warning': obsluha ho uvidí
      // ve Velínu → Debug log a vratku/mail vyřídí ručně (dřív je trigger poslal sám — i chybně).
      const warn = td.action === 'skip' && td.staff === true;
      await supabase.from('debug_log').insert({
        source: 'send-cancellation-email',
        action: warn ? 'trigger_paid_cancel_needs_staff' : 'trigger_dispatch',
        status: warn ? 'warning' : 'info',
        request_data: {
          booking_id,
          decision: td
        },
        ...warn ? {
          error_message: 'Zaplacená rezervace zrušena bez vratky a bez storno mailu (hromadné storno / AI copilot) — vyřiď ručně ve Velínu.'
        } : {}
      }).then(()=>{}, ()=>{});
      if (td.action === 'skip') {
        return new Response(JSON.stringify({
          success: true,
          skipped: 'trigger_dispatch',
          why: td.why
        }), {
          status: 200,
          headers: {
            ...CORS,
            'Content-Type': 'application/json'
          }
        });
      }
      if (td.action === 'adopt') {
        refund_amount = td.refund_amount;
        refund_percent = td.refund_percent;
      } else triggerMailOnly = true;
    }
    // Oprava i3 (2026-11-07, V3): Velín (admin) bez refund_amount / refund_percent = obsluha o vratce NEROZHODLA (starší
    // Velín u rezervace 'partial_refund' / 'refund_pending' volbu vratky nenabízel) → jen mail, NIKDY dopočet z tabulky
    // storna (dřív vrátil % × total_price přes process-refund, i když obsluha nic nezvolila; < 48 h tiše 0). O penězích
    // rozhoduje Velín, ne tabulka (hotfix #2221); vratku obsluha dořeší „Potvrdit vrácení“.
    let staffMailOnly = false;
    if (booking_id && callerKind === 'admin' && refund_amount == null && refund_percent == null && reqBody.skip_refund !== true) {
      staffMailOnly = true;
      await supabase.from('debug_log').insert({
        source: 'send-cancellation-email',
        action: 'admin_without_refund_choice_mail_only',
        status: 'warning',
        request_data: {
          booking_id
        },
        error_message: 'Velín storno bez volby vratky — jen mail, vratku vyřiď „Potvrdit vrácení“.'
      }).then(()=>{}, ()=>{});
    }
    // If no email provided but booking_id exists, look up from profile
    if (!customer_email && booking_id) {
      try {
        const { data: bk } = await supabase.from('bookings').select('user_id, profiles(full_name, email), motorcycles!moto_id(model)').eq('id', booking_id).single();
        if (bk?.profiles) {
          customer_email = bk.profiles.email;
          if (!customer_name) customer_name = bk.profiles.full_name;
          if (!motorcycle) motorcycle = bk.motorcycles?.model;
        }
      } catch  {}
    }
    if (!customer_email) {
      return new Response(JSON.stringify({
        error: 'No customer email'
      }), {
        status: 400,
        headers: {
          ...CORS,
          'Content-Type': 'application/json'
        }
      });
    }
    // Idempotency — webhook charge.refunded může spustit retry safety-net pro
    // booking, který už storno mail dostal (cancel_booking_tracked nebo Stripe portal).
    // Pokud se mail za posledních 30 min úspěšně odeslal, druhý nepošleme.
    // Force=true v body request přepíše idempotency (admin manuální dotaz "pošli znovu").
    const force = reqBody.force === true;
    // ATOMICKÝ claim (incident #DDC5A69D 2026-08-12: 4 souběžné invokace prošly
    // read-then-write kontrolou sent_emails dřív, než první stihla zapsat →
    // 4 duplicitní storno maily). RPC claim_email_send drží zámek v
    // email_send_locks (INSERT ON CONFLICT — vyhrává právě jedna invokace,
    // další dostanou false po dobu okna 30 min). Když RPC v DB ještě není
    // (SQL nenasazena), spadne do stávající sent_emails kontroly níže.
    if (booking_id && !force) {
      try {
        const { data: claimed, error: claimErr } = await supabase.rpc('claim_email_send', {
          p_booking_id: booking_id,
          p_slug: 'booking_cancelled',
          p_window_minutes: 30
        });
        if (!claimErr && claimed === false) {
          await supabase.from('debug_log').insert({
            source: 'send-cancellation-email',
            action: 'idempotent_skip_claim',
            status: 'info',
            request_data: {
              booking_id
            }
          }).then(()=>{}, ()=>{});
          return new Response(JSON.stringify({
            success: true,
            skipped: 'claim_held'
          }), {
            status: 200,
            headers: {
              ...CORS,
              'Content-Type': 'application/json'
            }
          });
        }
      } catch  {}
    }
    if (booking_id && !force) {
      try {
        const { data: existing } = await supabase.from('sent_emails').select('id, sent_at, status').eq('booking_id', booking_id).eq('template_slug', 'booking_cancelled').eq('status', 'sent').gte('sent_at', new Date(Date.now() - 30 * 60 * 1000).toISOString()).limit(1);
        if (existing?.length) {
          await supabase.from('debug_log').insert({
            source: 'send-cancellation-email',
            action: 'idempotent_skip',
            status: 'info',
            request_data: {
              booking_id,
              existing_email_id: existing[0].id,
              existing_sent_at: existing[0].sent_at
            }
          }).then(()=>{}, ()=>{});
          return new Response(JSON.stringify({
            success: true,
            skipped: 'already_sent',
            existing_id: existing[0].id
          }), {
            status: 200,
            headers: {
              ...CORS,
              'Content-Type': 'application/json'
            }
          });
        }
      } catch  {}
    }
    // ── Auto Stripe refund + dobropis ──
    // storage_path je interní pro Velín log (sent_emails.attachments_meta) — do Resendu se neposílá
    const attachments = [];
    // skip_refund: volající (Velín „Potvrdit vrácení" u zrušené rezervace) už
    // refund/dobropis vyřídil sám přes process-refund — mail má JEN přiložit
    // existující dobropis a odeslat šablonu, ne spouštět další vratku (recovery
    // attach loop níže používá reason 'cancellation_retry', který nový refund
    // nikdy nevytvoří). manual_refund: true = volající ví, že jde o vratku
    // převodem na účet → dovětek do mailu i bez interního volání process-refund.
    const skipRefund = reqBody.skip_refund === true || triggerMailOnly || staffMailOnly;
    // Oprava i1 (2026-11-05): process-refund vratku NEpotvrdil (chyba / výjimka / jen část / no_op) → mail nesmí
    // tvrdit „vráceno“ (věta o dokončení obsluhou — refund_state 'deferred'). skip_refund (Velín „Potvrdit vrácení“,
    // pojistný mail webhooku) beze změny — částka přichází z už provedené vratky.
    let refundUnsure = false;
    let docsCheck = false // i2: po „už vráceno“ ověřit, že Σ živých dobropisů kryje částku (po attach smyčce)
    ;
    let refundSplit = null // i3: vratka storna část na kartu + část převodem (dobropisy storna)
    ;
    // Oprava i2 (2026-11-05): pojistný mail webhooku (skip_refund) může říct, že zbytek storna ještě chybí
    // (refund_deferred — process-refund/cancel-once.ts) → mail neslibuje vrácení celé částky.
    if (reqBody.refund_deferred === true) refundUnsure = true;
    // Oprava i6r1 (verify:refunds W2b): Velín „Potvrdit vrácení“ (skip_refund + force) — částka z volby obsluhy, vratku
    // Velín mohl přeskočit (dobropis na stejnou částku) → i tady ověřit, že ji kryjí dobropisy TOHOTO storna (jinak mail
    // neslibuje „vráceno“). Dřív tvrdil „500 Kč vráceno“ s přiloženým dobropisem dřívějšího zkrácení, ačkoli nic neodešlo.
    if (reqBody.skip_refund === true && force && callerKind === 'admin' && Number(refund_amount) > 0) docsCheck = true;
    let stornoCnSince = null // i6r1: přikládat jen dobropisy tohoto storna (od cancelled_at − 2 min)
    ;
    if (booking_id) {
      // Vratka bez Stripe platby (QR/převod/hotově) = manuální — mail dostane
      // dovětek „převodem na účet do 14 dnů" místo karty (nastavuje se z odpovědi
      // process-refund níže, čte se při skládání templateHtml).
      var manualRefund = reqBody.manual_refund === true;
      try {
        // Load booking data for refund calculation
        const { data: booking } = await supabase.from('bookings').select('start_date, end_date, pickup_time, total_price, payment_status, stripe_payment_intent_id, booking_source, cancelled_at, motorcycles!moto_id(model)').eq('id', booking_id).single();
        stornoCnSince = stornoCnSinceIso(booking?.cancelled_at);
        if (booking) {
          if (!start_date) start_date = booking.start_date;
          if (!end_date) end_date = booking.end_date;
          if (!motorcycle) motorcycle = booking.motorcycles?.model || '';
          if (!source && booking.booking_source) source = booking.booking_source;
          // 'refund_pending' (Čeká na vrácení) = storno zaplacené rezervace, kde Stripe
          // refund ještě nedoběhl → bereme stejně jako 'paid', ať se refund + dobropis
          // dotáhne (process-refund je idempotentní a bránu na 'refund_pending' propustí).
          const wasPaid = booking.payment_status === 'paid' || booking.payment_status === 'refund_pending';
          const alreadyRefunded = booking.payment_status === 'refunded' || booking.payment_status === 'partial_refund';
          // Vstupní diagnostika — admin vidí přesně co edge fn dostala a co je v DB.
          // Klíč k debugu storno mailu bez přílohy: payment_status + stripe_payment_intent_id + refund_amount.
          await supabase.from('debug_log').insert({
            source: 'send-cancellation-email',
            action: 'cancel_started',
            status: 'info',
            request_data: {
              booking_id,
              payment_status: booking.payment_status,
              has_stripe_pi: !!booking.stripe_payment_intent_id,
              total_price: booking.total_price,
              body_refund_amount: refund_amount,
              body_refund_percent: refund_percent,
              wasPaid,
              alreadyRefunded
            }
          }).then(()=>{}, ()=>{});
          // Calculate refund based on storno policy if not provided
          // Pásmo = DB _refund_tier_pct (DESIGN-GEAR §1.11): do pražského času vyzvednutí, ≥168 h / ≥48 h.
          if ((wasPaid || alreadyRefunded) && booking.total_price > 0 && refund_percent == null && !triggerMailOnly && !staffMailOnly) {
            refund_percent = refundTierPercent(booking.start_date, booking.pickup_time);
            refund_amount = Math.round(booking.total_price * (refund_percent || 0) / 100);
          }
          // Process-refund je idempotentní: pro paid+nepoužitý refund udělá Stripe refund + dobropis,
          // pro already_refunded (předchozí pokus padl po Stripe kroku) jen dohraje PDF dobropis.
          // Voláme tedy bez guardu na alreadyRefunded — díky tomu se i recovery scenario doplní příloha.
          const hdrs = {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
            'apikey': SUPABASE_SERVICE_KEY
          };
          // process-refund si chybějící stripe_payment_intent_id umí dohledat ze
          // stripe_session_id (viz process-refund), proto ho zde už NEvyžadujeme jako
          // tvrdou podmínku — jinak by paid rezervace bez naplněného PI sloupce (web
          // rezervace, race s webhookem) refund tiše přeskočila a Stripe by o vrácení
          // vůbec nevěděl. Když PI ani session neexistují, process-refund vrátí
          // `no_stripe_payment` a níže to zalogujeme.
          const willCallRefund = !skipRefund && (wasPaid || alreadyRefunded) && (refund_amount > 0 || alreadyRefunded);
          if (willCallRefund) {
            try {
              const refundRes = await fetch(`${SUPABASE_URL}/functions/v1/process-refund`, {
                method: 'POST',
                headers: hdrs,
                body: JSON.stringify({
                  booking_id,
                  amount: refund_amount,
                  reason: 'cancellation'
                })
              });
              const refundData = await refundRes.json().catch(()=>({}));
              if (refundData.success) {
                // manual:true = bez Stripe platby → dobropis vystaven, peníze jdou
                // PŘEVODEM NA ÚČET do 14 dnů — mail dostane dovětek (viz níže).
                if (refundData.manual === true) manualRefund = true;
                // Oprava i1 (2026-11-05): mail uvádí SKUTEČNĚ vrácenou částku (strop zákazníka, zbytek z dalších plateb
                // nižší než požadavek, mg_target snížen), ne požadavek z těla volání. already_refunded / manual = částka
                // z odpovědi chybí → požadavek jako dosud.
                const got = Number(refundData.amount_refunded);
                const requested = Number(refund_amount) || 0;
                // i2: jen část (zbytek dokončuje obsluha) → mail nese POŽADOVANOU částku s větou o dokončení (ne vrácený díl)
                if (!refundData.already_refunded && refundData.manual !== true && refundData.status !== 'no_op' && refundData.partial !== true && Number.isFinite(got) && got > 0 && got !== requested) {
                  refund_amount = got;
                  refund_percent = Number(booking.total_price) > 0 ? Math.round(got / Number(booking.total_price) * 100) : refund_percent;
                  await supabase.from('debug_log').insert({
                    source: 'send-cancellation-email',
                    action: 'refund_amount_from_result',
                    status: 'info',
                    request_data: {
                      booking_id,
                      requested,
                      refunded: got,
                      partial: refundData.partial === true
                    }
                  }).then(()=>{}, ()=>{});
                }
                if (refundData.partial === true || refundData.status === 'no_op' && requested > 0) refundUnsure = true;
                // Oprava i2 (2026-11-05): „už vráceno“ (idempotentní větev / existující storno vratka) → doklady musí
                // vratku v této výši krýt — kontrola až PO attach smyčce (ta dobropis k vratce po pádu teprve dohraje).
                if ((refundData.already_refunded === true || refundData.cancellation_refund_exists === true) && requested > 0 && refundData.manual !== true) docsCheck = true;
                console.log(`Refund OK (already=${refundData.already_refunded ? 'yes' : 'no'}, manual=${refundData.manual === true}, amount=${refund_amount}, unsure=${refundUnsure})`);
              } else {
                refundUnsure = true;
                console.warn('process-refund returned error:', refundData.code || refundData.error);
                await supabase.from('debug_log').insert({
                  source: 'send-cancellation-email',
                  action: 'refund_call_failed',
                  status: 'error',
                  error_message: String(refundData.code || refundData.error || 'unknown'),
                  request_data: {
                    booking_id,
                    refund_amount
                  },
                  response_data: refundData
                }).then(()=>{}, ()=>{});
              }
            } catch (e) {
              refundUnsure = true;
              console.warn('Auto Stripe refund failed:', e);
              await supabase.from('debug_log').insert({
                source: 'send-cancellation-email',
                action: 'refund_call_exception',
                status: 'error',
                error_message: e.message,
                request_data: {
                  booking_id,
                  refund_amount
                }
              }).then(()=>{}, ()=>{});
            }
          }
          // Fetch the credit_note created by process-refund (source='refund') and attach it.
          // Storno podmínky:
          //   ≥ 7 dní před startem  → 100 % refund → credit_note 100 %
          //   2–7 dní před startem  → 50 % refund  → credit_note 50 %
          //   < 2 dny před startem  → 0 % refund   → ŽÁDNÝ credit_note (nic se nevrací)
          // Velín admin storno posílá `refund_percent: 100` natvrdo (ignoruje storno podmínky).
          //
          // RECOVERY: Pokud lookup najde credit_note bez pdf_path (PDFShift fail / silent error),
          // nebo soubor v Storage nestáhne, zavoláme process-refund znovu (idempotentní recovery
          // přes ensureCreditNotePdf — viz STATE_6 2026-05-08). Max 3 pokusy.
          if (refund_amount > 0) {
            let attached = false;
            for(let attempt = 0; attempt < 3 && !attached; attempt++){
              try {
                let cnQ = supabase.from('invoices').select('id, number, pdf_path').eq('booking_id', booking_id).or('type.eq.credit_note,and(type.eq.payment_receipt,source.eq.cancellation)').neq('status', 'cancelled');
                if (stornoCnSince) cnQ = cnQ.gte('created_at', stornoCnSince) // i6r1: ne dobropis dřívějšího zkrácení / storna
                ;
                const { data: cnRows } = await cnQ.order('created_at', {
                  ascending: false
                }).limit(1);
                const cn = cnRows?.[0];
                if (cn?.pdf_path) {
                  const path = cn.pdf_path;
                  const b64 = await downloadAsBase64(supabase, path);
                  if (b64) {
                    const ext = path.toLowerCase().endsWith('.pdf') ? 'pdf' : 'html';
                    attachments.push({
                      content: b64,
                      filename: `Dobropis-${cn.number || 'DB'}.${ext}`,
                      storage_path: path
                    });
                    attached = true;
                    await supabase.from('debug_log').insert({
                      source: 'send-cancellation-email',
                      action: 'credit_note_attached',
                      status: 'ok',
                      request_data: {
                        booking_id,
                        attempt,
                        invoice_id: cn.id,
                        ext
                      }
                    }).then(()=>{}, ()=>{});
                    break;
                  }
                }
                // Recovery — credit_note row chybí, nebo má pdf_path null, nebo download null.
                // Zavolej process-refund znovu (idempotentní, dovystaví PDF), pak retry lookup.
                if (attempt < 2) {
                  await supabase.from('debug_log').insert({
                    source: 'send-cancellation-email',
                    action: 'credit_note_recovery_attempt',
                    status: 'warning',
                    request_data: {
                      booking_id,
                      attempt,
                      has_row: !!cn,
                      has_pdf_path: !!cn?.pdf_path
                    }
                  }).then(()=>{}, ()=>{});
                  try {
                    await fetch(`${SUPABASE_URL}/functions/v1/process-refund`, {
                      method: 'POST',
                      headers: hdrs,
                      body: JSON.stringify({
                        booking_id,
                        amount: refund_amount,
                        reason: 'cancellation_retry'
                      })
                    });
                  } catch  {}
                  await new Promise((r)=>setTimeout(r, 2500)) // PDFShift má cca 2-5s
                  ;
                }
              } catch (e) {
                console.warn('Credit note lookup attempt', attempt, 'failed:', e.message);
              }
            }
            // Oprava i3 (2026-11-07): storno může mít víc dobropisů (karta + ruční část převodem, vratka z více plateb
            // s ručním zbytkem) → přiložit VŠECHNY živé dobropisy tohoto storna, ne jen nejnovější.
            if (attached) {
              try {
                const sp = await loadRefundSplit(supabase, booking_id);
                if (sp && sp.cnIds.length > 1) {
                  const { data: more } = await supabase.from('invoices').select('id, number, pdf_path').in('id', sp.cnIds).neq('status', 'cancelled');
                  for (const c of more || []){
                    if (!c.pdf_path || attachments.some((a)=>a.storage_path === c.pdf_path)) continue;
                    const b64 = await downloadAsBase64(supabase, c.pdf_path);
                    if (b64) attachments.push({
                      content: b64,
                      filename: `Dobropis-${c.number || 'DB'}.${c.pdf_path.toLowerCase().endsWith('.pdf') ? 'pdf' : 'html'}`,
                      storage_path: c.pdf_path
                    });
                  }
                }
              } catch  {}
            }
            if (!attached) {
              await supabase.from('debug_log').insert({
                source: 'send-cancellation-email',
                action: 'credit_note_attach_failed',
                status: 'error',
                error_message: 'Credit note attachment missing after 3 retries — mail goes without PDF',
                request_data: {
                  booking_id,
                  refund_amount,
                  refund_percent
                }
              }).then(()=>{}, ()=>{});
            }
          }
          // Oprava i2 (2026-11-05): „už vráceno“ → Σ živých dobropisů < částka (část ceny zaplacená převodem bez dobropisu,
          // vratka jen z části plateb…) → mail neslibuje vrácení; totéž když obsluha teprve posílá ruční část převodem
          // ('refund_pending' + živý ruční dobropis).
          if (docsCheck && Number(refund_amount) > 0) {
            try {
              const requested = Number(refund_amount) || 0;
              const { data: invs } = await supabase.from('invoices').select('type, total, stripe_refund_id, created_at').eq('booking_id', booking_id).in('type', [
                'credit_note',
                'payment_receipt'
              ]).neq('status', 'cancelled');
              const { data: cur } = await supabase.from('bookings').select('payment_status, cancelled_at').eq('id', booking_id).maybeSingle();
              const allCns = (invs || []).filter((c)=>c.type === 'credit_note');
              // Oprava i5r2 (verify:refunds R2): storno kryjí jen dobropisy TOHOTO storna (od cancelled_at − 2 min jako
              // refund-split.ts) — dobropisy dřívějších zkrácení / úprav vracely jinou částku (dřív 1000 + 600 ≥ 1400 →
              // mail „1400 Kč vráceno“, ačkoli storno nevrátilo nic). Bez cancelled_at jako dřív (všechny).
              const since = Date.parse(String(cur?.cancelled_at || ''));
              const cns = Number.isFinite(since) ? allCns.filter((c)=>!(Date.parse(String(c.created_at || '')) < since - 120_000)) : allCns;
              const docs = cns.reduce((t, c)=>t + Math.abs(Number(c.total) || 0), 0);
              const docsAll = allCns.reduce((t, c)=>t + Math.abs(Number(c.total) || 0), 0);
              const paidDocs = (invs || []).filter((c)=>c.type === 'payment_receipt').reduce((t, c)=>t + (Number(c.total) || 0), 0);
              const manualLive = cns.some((c)=>c.stripe_refund_id == null);
              const manualPending = manualLive && cur?.payment_status === 'refund_pending';
              if (!manualPending && docs + 1 < requested && paidDocs > 0 && docsAll + 1 >= paidDocs && requested > paidDocs + 1) {
                // Oprava i4 (2026-11-07, S3b): částka nad doklady o platbě (nezaplacený doplatek úpravy je v total_price →
                // Velín / tabulka storna) a vše zaplacené je vrácené (dobropisy ≥ DP) → mail nese skutečně vrácenou částku.
                refund_amount = Math.round(docs * 100) / 100;
                refund_percent = Number(booking.total_price) > 0 ? Math.round(docs / Number(booking.total_price) * 100) : refund_percent;
                await supabase.from('debug_log').insert({
                  source: 'send-cancellation-email',
                  action: 'refund_amount_capped_to_paid',
                  status: 'info',
                  request_data: {
                    booking_id,
                    requested,
                    credit_notes_total: docs,
                    paid_docs: paidDocs
                  }
                }).then(()=>{}, ()=>{});
              } else if (docs + 1 < requested || manualPending) {
                refundUnsure = true;
                await supabase.from('debug_log').insert({
                  source: 'send-cancellation-email',
                  action: 'refund_docs_below_amount',
                  status: 'warning',
                  request_data: {
                    booking_id,
                    requested,
                    credit_notes_total: docs,
                    manual_pending: manualPending,
                    payment_status: cur?.payment_status ?? null
                  }
                }).then(()=>{}, ()=>{});
              }
            } catch  {}
          }
          // Oprava i3 (2026-11-07): dobropisy tohoto storna jsou zčásti kartové a zčásti ruční (převodem) a kryjí částku →
          // mail řekne přesně, co šlo na kartu a co převodem (místo „dokončuje obsluha“ / „vše na kartu“).
          if (Number(refund_amount) > 0) {
            const sp = await loadRefundSplit(supabase, booking_id);
            if (sp && sp.cardCzk > 0 && sp.bankCzk > 0 && sp.cardCzk + sp.bankCzk + 1 >= Number(refund_amount)) {
              refundSplit = sp;
              refundUnsure = false;
              await supabase.from('debug_log').insert({
                source: 'send-cancellation-email',
                action: 'refund_split_card_bank',
                status: 'info',
                request_data: {
                  booking_id,
                  refund_amount,
                  card_czk: sp.cardCzk,
                  bank_czk: sp.bankCzk,
                  bank_sent: sp.bankSent
                }
              }).then(()=>{}, ()=>{});
            }
          }
        }
      } catch (e) {
        console.warn('Auto-refund lookup failed:', e);
      }
    }
    const vars = {
      customer_name: customer_name || '',
      booking_number: (booking_id || '').slice(-8).toUpperCase(),
      motorcycle: motorcycle || '',
      start_date: start_date || '',
      end_date: end_date || '',
      cancellation_reason: cancellation_reason || 'Neuvedeno',
      site_url: SITE_URL,
      refund_amount: refund_amount ? Number(refund_amount).toLocaleString('cs-CZ') : '',
      refund_percent: refund_percent ? String(refund_percent) : ''
    };
    // Oprava i1 (2026-11-05): vratka nepotvrzená → i18n šablona booking_cancelled větví na refund_state; DB šablona
    // přijde o odstavec s {{refund_amount}} (stripRefundParagraph) a dostane dovětek o dokončení obsluhou.
    const refundDeferred = refundUnsure && Number(refund_amount) > 0;
    if (refundDeferred) vars.refund_state = 'deferred';
    else if (refundSplit) vars.refund_state = 'split';
    // i18n \u2014 detekce jazyka z\u00e1kazn\u00edka
    let custLang = normalizeLang(language);
    if (!language && booking_id) {
      try {
        const { data: langData } = await supabase.rpc('detect_customer_language', {
          p_user_id: null,
          p_booking_id: booking_id,
          p_order_id: null
        });
        custLang = normalizeLang(langData);
      } catch  {}
    }
    // {{site_url}} → doména zákazníka (.cz pro cs, .com jinak). Vars se sestavily
    // před detekcí jazyka, takže přepíšeme až teď.
    vars.site_url = siteForLang(custLang);
    // i3: odstavec vratky karta + převod pro i18n šablonu (booking_cancelled refund_state 'split') v jazyce zákazníka
    if (refundSplit) vars.refund_split = refundSplitNote(custLang, refundSplit);
    // Výpůjčka JEN výbavy (bookings.booking_kind='gear', 2026-10-23): šablona gear_booking_cancelled
    // (Velín) s proměnnými výbavy v jazyce zákazníka, nikdy motorkový text. Logovaný slug zůstává
    // booking_cancelled (claim/idempotence výše). Bez gear šablony → gear fallback + debug_log.
    const gear = booking_id ? await loadGearBooking(supabase, booking_id, reqBody.booking_kind) : null;
    // Jazyk textu mailu (gear fallback má jen cs/en) — dovětek o vratce převodem jde ve stejném jazyce.
    let bodyLang = custLang;
    const gearVarsFor = gear ? (l)=>({
        ...buildGearVars(gear, l, {
          site: siteForLang(custLang),
          customerName: customer_name
        }),
        cancellation_reason: gearCancellationReason(cancellation_reason, l)
      }) : null;
    if (gearVarsFor) Object.assign(vars, gearVarsFor(custLang));
    const subjVars = (v)=>gear ? gearSubjectVars(v, gear, customer_name) : v;
    // Try web-specific template first if source=web
    const slugsToTry = gear ? source === 'web' ? [
      'web_gear_booking_cancelled',
      'gear_booking_cancelled'
    ] : [
      'gear_booking_cancelled'
    ] : source === 'web' ? [
      'web_booking_cancelled',
      'booking_cancelled'
    ] : [
      'booking_cancelled'
    ];
    // Předplatné (P11b 4.2, P13 A1): výpůjčka z předplatného bez platby → bez věty o vratce; jinak vysvětlení 100 % (subscription-note.ts)
    const subCancel = booking_id && !gear ? await loadSubCancel(supabase, booking_id, Number(refund_amount) || 0) : null;
    const subZero = subCancel?.kind === 'zero';
    let templateHtml = '';
    let subject = '';
    let dbAttachmentsList = [];
    for (const trySlug of slugsToTry){
      const { data: tpl } = await supabase.from('email_templates').select('slug, name, subject, body_html, active, attachments, subject_translations, body_translations').eq('slug', trySlug).eq('active', true).maybeSingle();
      if (tpl?.body_html) {
        // Velín = jen CZ. Non-cz → dynamický překlad přes API (cache + hash).
        const resolved = await resolveTemplateForLang(supabase, tpl, custLang);
        templateHtml = renderTemplate(refundDeferred || refundSplit || subZero ? stripRefundParagraph(resolved.body) : resolved.body, vars);
        subject = renderTemplate(resolved.subject, subjVars(vars));
        if (Array.isArray(tpl.attachments)) {
          dbAttachmentsList = tpl.attachments;
        }
        break;
      }
    }
    // Výpůjčka výbavy bez gear šablony: minimální gear text (CZ/EN) + výchozí přílohy seedu.
    if (!templateHtml && gear) {
      // de/es/fr/… → anglický text i s proměnnými výbavy v angličtině (odkazy v jazyce zákazníka).
      bodyLang = gearFallbackLang(custLang);
      Object.assign(vars, gearFallbackVars(custLang, vars, gearVarsFor));
      const fb = gearFallbackTemplate('gear_booking_cancelled', bodyLang, vars);
      templateHtml = renderTemplate(refundDeferred || refundSplit ? stripRefundParagraph(fb.body) : fb.body, vars);
      subject = renderTemplate(fb.subject, subjVars(vars));
      dbAttachmentsList = [
        ...GEAR_DEFAULT_ATTACHMENTS.gear_booking_cancelled
      ];
      await logGearTemplateFallback(supabase, 'send-cancellation-email', {
        slug: 'gear_booking_cancelled',
        booking_id,
        source,
        language: custLang
      });
    }
    // Velín admin-configured attachments z email_templates.attachments — etalon ve Velíně.
    // Hardcoded refund flow výše už zkusil přiložit dobropis za určitých podmínek (wasPaid + refund_amount > 0
    // nebo 0%). Pokud admin v UI zaškrtl "Dobropis" a v mailu ještě není, dohledej cokoliv co se kvalifikuje.
    if (dbAttachmentsList.includes('Dobropis') && booking_id && !attachments.some((a)=>/dobropis|credit/i.test(a.filename))) {
      try {
        let cnQ = supabase.from('invoices').select('id, number, pdf_path, type').eq('booking_id', booking_id).or('type.eq.credit_note,and(type.eq.payment_receipt,source.eq.cancellation)').neq('status', 'cancelled');
        if (stornoCnSince) cnQ = cnQ.gte('created_at', stornoCnSince) // i6r1: jen dobropis tohoto storna
        ;
        const { data: cn } = await cnQ.order('created_at', {
          ascending: false
        }).limit(1);
        if (cn?.length && cn[0].pdf_path) {
          const b64 = await downloadAsBase64(supabase, cn[0].pdf_path);
          if (b64) {
            const ext = /\.pdf$/i.test(cn[0].pdf_path) ? 'pdf' : 'html';
            attachments.push({
              content: b64,
              filename: `Dobropis-${cn[0].number || 'DB'}.${ext}`,
              storage_path: cn[0].pdf_path
            });
          }
        }
      } catch  {}
    }
    // i18n hardcoded p\u0159eklady (priorita 2 \u2014 booking_cancelled je v _shared/i18n.ts)
    if (!templateHtml) {
      const i18nResult = renderEmail('booking_cancelled', custLang, vars);
      if (i18nResult) {
        subject = i18nResult.subject;
        templateHtml = i18nResult.body;
      }
    }
    // Legacy fallback (priorita 3 \u2014 cs only)
    if (!subject) {
      subject = `Va\u0161e rezervace \u010d. ${vars.booking_number} motocyklu u MotoGo24 byla \u00fasp\u011b\u0161n\u011b stornov\u00e1na`;
    }
    if (!templateHtml) {
      templateHtml = `
        <p>Dobr\u00fd den,</p>
        <p>potvrzujeme, \u017ee va\u0161e rezervace \u010d. <strong>${vars.booking_number}</strong> motocyklu u MotoGo24 byla \u00fasp\u011b\u0161n\u011b stornov\u00e1na.</p>
        <p>Pokud jste storno nahl\u00e1sili alespo\u0148 7 dn\u00ed p\u0159ed za\u010d\u00e1tkem n\u00e1jemn\u00ed doby, vr\u00e1tili jsme v\u00e1m platbu na p\u016fvodn\u00ed kartu \u2014 pen\u00edze obvykle doraz\u00ed do 5\u201310 pracovn\u00edch dn\u016f.</p>
        <p>V p\u0159\u00edpad\u011b dotaz\u016f n\u00e1s nev\u00e1hejte kontaktovat.</p>
        <p>D\u011bkujeme a t\u011b\u0161\u00edme se, \u017ee v\u00e1s p\u0159iv\u00edt\u00e1me p\u0159i dal\u0161\u00ed p\u0159\u00edle\u017eitosti.</p>
        <p>T\u00fdm MotoGo24</p>`;
    }
    // Oprava i1 (2026-11-05): vratka nepotvrzená → dovětek o dokončení obsluhou (i18n šablona už větu má v těle;
    // DB šablona / gear fallback / legacy text ho dostanou tady). Výbava: tykání.
    if (refundDeferred && templateHtml && !/dokončuje obsluha|completed by our staff|Team abgeschlossen|team afgerond|completando el reembolso|finalisé par notre équipe|finalizuje nasza|завершує наша/.test(templateHtml)) {
      templateHtml += `<p><strong>${refundDeferredNote(gear ? bodyLang : custLang, vars.refund_amount, {
        informal: !!gear
      })}</strong></p>`;
    }
    // i3: vratka rozdělená na kartu a převod → odstavec z dobropisů storna (i18n šablona ho má v těle — refund_split;
    // DB šablona / gear fallback / legacy text ho dostanou tady, odstavec s {{refund_amount}} je pryč).
    if (refundSplit && templateHtml) {
      const note = refundSplitNote(gear ? bodyLang : custLang, refundSplit, {
        informal: !!gear
      });
      if (!templateHtml.includes(note)) templateHtml += `<p>${note}</p>`;
    }
    // Manuální vratka: dovětek o převodu na účet (DB šablony i fallbacky mluví
    // o vrácení na kartu do 5–10 dnů — u rezervace bez Stripe platby to neplatí).
    if (manualRefund && !refundDeferred && !refundSplit && Number(refund_amount) > 0 && templateHtml) {
      const manualNotes = {
        cs: 'Částku vrátíme převodem na váš bankovní účet do 14 dnů (rezervace nebyla hrazena kartou).',
        en: 'The amount will be returned by bank transfer to your account within 14 days (the booking was not paid by card).',
        de: 'Der Betrag wird innerhalb von 14 Tagen per Überweisung auf Ihr Konto zurückerstattet (die Buchung wurde nicht per Karte bezahlt).',
        nl: 'Het bedrag wordt binnen 14 dagen per bankoverschrijving teruggestort (de boeking is niet met kaart betaald).',
        es: 'El importe se devolverá mediante transferencia bancaria a tu cuenta en un plazo de 14 días (la reserva no se pagó con tarjeta).',
        fr: 'La somme sera remboursée par virement sur votre compte sous 14 jours (la réservation n\'a pas été payée par carte).',
        pl: 'Kwotę zwrócimy przelewem na Twoje konto w ciągu 14 dni (rezerwacja nie została opłacona kartą).',
        uk: 'Суму повернемо банківським переказом на ваш рахунок протягом 14 днів (бронювання не було оплачено карткою).'
      };
      // Výpůjčka výbavy: tykání (styl gear šablon), v jazyce skutečně odeslaného textu.
      // Krypto (K-2): zaplaceno kryptoměnou → vratka v kryptoměně (bez SQL krypta null = dnešní text)
      const cryptoNote = await cryptoCancelNote(supabase, booking_id, gear ? bodyLang : custLang);
      const note = cryptoNote ?? (gear ? gearTexts(bodyLang).manualRefund : manualNotes[custLang] || manualNotes.cs);
      templateHtml += `<p><strong>${note}</strong></p>`;
    }
    templateHtml = withSubCancelNote(templateHtml, subCancel, custLang, vars.booking_number);
    templateHtml = localizeBodyLinks(templateHtml, custLang);
    const html = wrapInBrandedLayout(templateHtml, custLang);
    // Admin kopie do info@motogo24.cz v\u017edy v CZ \u2014 rerendrujeme pokud z\u00e1kazn\u00edk m\u00e1 jin\u00fd jazyk
    let adminHtml = html;
    let adminSubject = subject;
    if (custLang !== 'cs') {
      let csTemplateHtml = '';
      let csSubject = '';
      if (gear && gearVarsFor) {
        // Výpůjčka výbavy: CZ originál gear šablony s českými proměnnými, jinak gear fallback.
        const varsCs = {
          ...vars,
          ...gearVarsFor('cs')
        };
        let src = null;
        for (const trySlug of slugsToTry){
          const { data: tpl } = await supabase.from('email_templates').select('subject, body_html').eq('slug', trySlug).eq('active', true).maybeSingle();
          if (tpl?.body_html) {
            src = {
              subject: tpl.subject || '',
              body: tpl.body_html
            };
            break;
          }
        }
        src = src || gearFallbackTemplate('gear_booking_cancelled', 'cs', varsCs);
        csTemplateHtml = renderTemplate(src.body, varsCs);
        csSubject = renderTemplate(src.subject, subjVars(varsCs));
      } else {
        const csI18n = renderEmail('booking_cancelled', 'cs', refundSplit ? {
          ...vars,
          refund_split: refundSplitNote('cs', refundSplit)
        } : vars);
        if (csI18n) {
          csSubject = csI18n.subject;
          csTemplateHtml = csI18n.body;
        }
      }
      if (csTemplateHtml) {
        adminHtml = wrapInBrandedLayout(csTemplateHtml, 'cs');
        adminSubject = csSubject;
      }
    }
    if (!RESEND_API_KEY) {
      return new Response(JSON.stringify({
        error: 'RESEND_API_KEY not configured'
      }), {
        status: 500,
        headers: {
          ...CORS,
          'Content-Type': 'application/json'
        }
      });
    }
    // Send via Resend with Reply-To + dobropis attachment
    const emailPayload = {
      from: FROM_EMAIL,
      reply_to: REPLY_TO,
      to: customer_email,
      subject,
      html
    };
    if (attachments.length > 0) {
      // Resend přijímá pouze content+filename — storage_path je interní pro Velín log
      emailPayload.attachments = attachments.map((a)=>({
          content: a.content,
          filename: a.filename
        }));
    }
    const result = await sendWithRetry(emailPayload);
    // Admin kopie do info@motogo24.cz — vždy v CZ (rerendrováno výše),
    // bez příloh. Pokud zákazník má jiný jazyk, prefix "[Kopie — zákazník XX]".
    if (result.success) {
      try {
        await sendWithRetry({
          from: FROM_EMAIL,
          to: REPLY_TO,
          subject: `[Kopie${custLang !== 'cs' ? ` — zákazník ${custLang.toUpperCase()}` : ''}] ${adminSubject}`,
          html: adminHtml
        });
      } catch (e) {}
    }
    // Mark booking as notified
    if (booking_id) {
      await supabase.from('bookings').update({
        cancellation_notified: true
      }).eq('id', booking_id);
    }
    // Log to message_log
    try {
      await supabase.from('message_log').insert({
        channel: 'email',
        direction: 'outbound',
        recipient_email: customer_email,
        booking_id: booking_id || null,
        template_slug: 'booking_cancelled',
        content_preview: subject.slice(0, 160),
        body: html,
        external_id: result.provider_id || null,
        status: result.success ? 'sent' : 'failed',
        metadata: {
          attachments: attachments.map((a)=>({
              filename: a.filename,
              storage_path: a.storage_path || null
            }))
        },
        error_message: result.error || null
      });
    } catch (e) {}
    // Log to sent_emails
    try {
      await supabase.from('sent_emails').insert({
        template_slug: 'booking_cancelled',
        recipient_email: customer_email,
        booking_id: booking_id || null,
        subject,
        body_html: html,
        status: result.success ? 'sent' : 'failed',
        error_message: result.error || null,
        provider_id: result.provider_id || null,
        // Velín → Dokumenty → Zaslané maily z toho zobrazí přílohy (dřív se
        // nezapisovalo → u storno mailů nešlo poznat, zda dobropis reálně odešel)
        attachments_meta: attachments.length ? attachments.map((a)=>({
            filename: a.filename,
            storage_path: a.storage_path || null
          })) : null
      });
    } catch (e) {}
    if (!result.success) {
      try {
        await supabase.from('debug_log').insert({
          source: 'send-cancellation-email',
          action: 'email_send_failed',
          component: 'resend',
          status: 'error',
          error_message: result.error,
          request_data: {
            booking_id,
            customer_email
          }
        });
      } catch (e) {}
      return new Response(JSON.stringify({
        error: 'Email send failed',
        details: result.error
      }), {
        status: 502,
        headers: {
          ...CORS,
          'Content-Type': 'application/json'
        }
      });
    }
    return new Response(JSON.stringify({
      success: true
    }), {
      headers: {
        ...CORS,
        'Content-Type': 'application/json'
      }
    });
  } catch (err) {
    console.error('Error:', err);
    return new Response(JSON.stringify({
      error: err.message
    }), {
      status: 500,
      headers: {
        ...CORS,
        'Content-Type': 'application/json'
      }
    });
  }
});
