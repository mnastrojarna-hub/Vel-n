// ===== qr-payment/handler.ts =====
// qr-payment — WEB (motogo24.cz): zvolení platby QR / bankovním převodem na kroku 2.
// Přidělí ČÍSELNÝ VS (RPC set_booking_qr_payment), vystaví ZF s číslem účtu provozovatele +
// VS + splatností 4 h, pošle zákazníkovi platební údaje (QR + účet + VS) i ZF v příloze
// a upozorní info@motogo24.cz ("zkontroluj účet, potvrď ve Velíně"). Rezervace zůstává
// pending/unpaid → admin ji ručně potvrdí (PaymentConfirmModal → confirm_payment),
// nezaplacené QR ruší cron auto_cancel_expired_pending() po 4 h. POUZE WEB, ne appka.
// verify_jwt=false (volá se anon apikey z prohlížeče); dovnitř běží service role.
//
// REŽIM SURCHARGE (2026-07-27, `{booking_id, surcharge:true}` — volá Velín po
// úpravě ZAPLACENÉ rezervace s doplatkem): částka = bookings.mod_surcharge_due
// (server-side, klient ji neposílá), VS přidělí RPC set_booking_mod_surcharge
// (stejná sekvence booking_vs_seq), NEgeneruje se ZF, neběží 4h auto-cancel a
// mail jde ze sesterské šablony `booking_qr_payment_surcharge` (stejný vzhled,
// text sedí na doplatek). Potvrzení pak ve Velíně přes „Potvrdit doplatek"
// (RPC confirm_booking_surcharge → teprve pak odejde booking_modified mail).
//
// OD 2026-11-30 (jen s nasazeným SQL 20261130c — pozná se podle `expires_at` v odpovědi RPC
// set_booking_qr_payment; bez něj se funkce chová přesně jako dřív):
//  • lhůta 4 h běží od PRVNÍ volby QR (odpověď nese `expires_at`), nezaplacená rezervace dostane storno mail,
//  • platbu potvrzuje automaticky fio-sync (do minuty po připsání) — mail obsluze to říká,
//  • výpůjčka JEN výbavy má vlastní znění mailu (šablona booking_qr_payment_gear, gear-texts.ts).
// AKCE {action:'request' | 'request_cancel'} — QR údaje / zrušení požadavku na platbu
// (bank_payment_requests: poukaz, doplatek úpravy z webu) — viz request-actions.ts.
//
// OD 2026-12-19 (sjednocení plateb web × appka; jen s nasazeným SQL 20261219a–b, jinak beze změny):
//  • lhůta jde ze serveru (RPC vrací `hold_minutes`; bez něj dnešní 4 h) — do ZF, mailů i odpovědi,
//  • odpověď nese navíc matici QR (`qr`, kreslí se lokálně), příjemce, zprávu, `hold_minutes`, `server_time`,
//  • `source: 'app' | 'app_ios'` + JWT vlastníka = QR i pro rezervaci z appky, když to kanál hlásí
//    (get_payment_capabilities → bank_transfer.booking); jinak dnešní odmítnutí not_web_booking.
import { isTrustedCaller, forbidden } from '../_shared/auth.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { QR_TEXTS, invoiceSuffix, loadBookingLanguage, normalizeQrLang, pickQrLang, spdMessage } from './texts.ts';
import { customerEmailHtml, fmtAmount, row, surchargeEmailHtml } from './fallback-html.ts';
import { loadCompany } from '../_shared/company.ts';
import { buildSpd, qrBankDetails } from './spd.ts';
import { bookingKindOf } from '../webhook-receiver/gear-docs.ts';
import { GEAR_QR, GEAR_QR_TEMPLATE, gearEmailHtml } from './gear-texts.ts';
import { handleRequestAction, isRequestAction } from './request-actions.ts';
import { bankAllowed, dueHours, dueNote, holdText, isAppSource, LEGACY_HOLD, loadPayCaps } from '../_shared/pay-hold.ts';
import { spdQr } from '../_shared/bank-request.ts';
import { authClassify } from '../_shared/auth.ts';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SERVICE_KEY = Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const OPS_EMAIL = 'info@motogo24.cz';
// Účet / IBAN / banka: app_settings.company_info.{bank_account,bank_iban,bank_name}; bez nastavení
// výchozí provozovatel (_shared/company.ts). Skládání QR řetězce (SPD) je ve spd.ts.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (o, status = 200)=>new Response(JSON.stringify(o), {
    status,
    headers: {
      ...CORS,
      'Content-Type': 'application/json'
    }
  });
export async function handle(req) {
  if (req.method === 'OPTIONS') return new Response('ok', {
    headers: CORS
  });
  try {
    const reqBody = await req.json().catch(()=>({}));
    if (isRequestAction(reqBody)) return await handleRequestAction(req, reqBody, createClient(SUPABASE_URL, SERVICE_KEY), json);
    const { booking_id, locale, surcharge } = reqBody;
    const appSource = isAppSource(reqBody.source) ? reqBody.source : null;
    if (!booking_id) return json({
      success: false,
      error: 'missing_booking_id'
    }, 400);
    // BEZPEČNOST 2026-10-11: surcharge (doplatek po úpravě ve Velíně) jen důvěryhodný
    // volající (aktivní admin / service klíč). Základní režim volá web anonymně —
    // proti spamu viz `quiet` níže (admin / service = vždy plné odeslání).
    const trusted = await isTrustedCaller(req);
    if (surcharge && !trusted) return forbidden(CORS, 'trusted_caller_only');
    const sb = createClient(SUPABASE_URL, SERVICE_KEY);
    // 1) Rezervace. Základní režim = jen web + nezaplacená (celá platba rezervace).
    //    Režim surcharge = doplatek za úpravu (rezervace je naopak už zaplacená;
    //    zdroj web i app — bankovní převod funguje pro oba). Sloupce doplatku se
    //    tu záměrně NEselectují (guard + částka jde z RPC) — select tak nespadne,
    //    dokud migrace 20260727 neproběhne, a základní web flow zůstane netknutý.
    const { data: bk } = await sb.from('bookings').select('id, user_id, booking_source, payment_status, total_price, payment_vs, pay_channel, profiles(full_name, email)').eq('id', booking_id).maybeSingle();
    if (!bk) return json({
      success: false,
      error: 'not_found'
    }, 404);
    let appBooking = false;
    if (!surcharge) {
      if (bk.booking_source !== 'web') {
        // Appka (2026-12-19): rezervace z appky jen pro přihlášeného vlastníka (nebo obsluhu) a jen když kanál
        // převod hlásí. Cokoli jiného = dnešní odmítnutí.
        if (bk.booking_source !== 'app' || !appSource) return json({
          success: false,
          error: 'not_web_booking'
        }, 400);
        if (!trusted) {
          const who = await authClassify(req);
          if (who.kind !== 'user' || !who.userId || who.userId !== bk.user_id) return forbidden(CORS, 'owner_only');
        }
        if (!bankAllowed(await loadPayCaps(sb, appSource), appSource, 'booking')) return json({
          success: false,
          error: 'bank_not_available'
        }, 400);
        appBooking = true;
      }
      if (bk.payment_status === 'paid') return json({
        success: false,
        error: 'already_paid'
      }, 400);
    }
    // Anti-spam (2026-10-11): QR už zvolené (VS přidělený, kanál qr) a volá anon /
    // zákazník → vrať stejné údaje (VS se nemění), ale BEZ nové ZF a bez mailů
    // zákazníkovi i na info@ (dřív každé volání = 2 maily). Velín „Znovu poslat“
    // (admin) a service volající posílají vždy.
    const quiet = !surcharge && !trusted && !!bk.payment_vs && bk.pay_channel === 'qr';
    // 2) Přiděl VS (idempotentní). Surcharge má vlastní VS (mod_surcharge_vs) a RPC
    //    hlídá i guard `no_surcharge_pending`; základní režim značí kanál
    //    (pay_channel='qr') + potlačí abandoned mail.
    const { data: rpc, error: rpcErr } = await sb.rpc(surcharge ? 'set_booking_mod_surcharge' : 'set_booking_qr_payment', appBooking ? {
      p_booking_id: booking_id,
      p_app: true
    } : {
      p_booking_id: booking_id
    });
    if (rpcErr || !rpc || rpc.success === false) {
      return json({
        success: false,
        error: rpc?.error || rpcErr?.message || 'rpc_failed'
      }, 400);
    }
    const vs = String(rpc.vs);
    const amount = Number(rpc.amount ?? (surcharge ? 0 : bk.total_price) ?? 0);
    // Nové SQL (20261130c) = RPC vrací konec lhůty; teprve s ním nové znění mailů (viz hlavička).
    const expiresAt = !surcharge && rpc.expires_at ? String(rpc.expires_at) : null;
    const gear = !!expiresAt && await bookingKindOf(sb, booking_id) === 'gear';
    // Lhůta v minutách: nové SQL (20261219b) ji vrací; starší jen `due_hours`; bez obojího dnešní 4 h.
    const rpcHold = Number(rpc.hold_minutes);
    const holdMin = !surcharge && Number.isFinite(rpcHold) && rpcHold > 0 ? Math.round(rpcHold) : !surcharge && Number(rpc.due_hours) > 0 ? Math.round(Number(rpc.due_hours) * 60) : LEGACY_HOLD.booking;
    // 3) Číslo účtu / IBAN / banka z company_info (bez nastavení výchozí provozovatel).
    //    Všechny tři údaje vždy z TÉHOŽ účtu — QR nikdy neplatí jinam, než co ukazuje text.
    const company = await loadCompany(sb);
    const { iban, account, bank } = qrBankDetails(company);
    // Jazyk zákazníka (texts.ts): platný `locale` z požadavku > bookings.language > 'cs'.
    const lang = pickQrLang(locale, normalizeQrLang(locale) ? null : await loadBookingLanguage(sb, booking_id));
    const T = QR_TEXTS[lang];
    const bookingNumber = String(booking_id).slice(-8).toUpperCase();
    const message = spdMessage(lang, !!surcharge, bookingNumber);
    const spd = buildSpd(iban, amount, vs, message);
    const qrUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=' + encodeURIComponent(spd);
    // 4) ZF (bank blok + VS + splatnost 4 h). Reuse existující advance ZF, ať se netvoří duplikáty.
    //    V režimu surcharge se ZF NEgeneruje (rozdílový DP vznikne až po potvrzení
    //    doplatku v odloženém booking_modified mailu — pravidlo 2026-06-11: u úprav
    //    se proforma neposílá).
    let invoiceNumber = null;
    let invoicePath = null;
    if (!surcharge) try {
      // generate-invoice ukládá ZF s type='proforma' (historicky i 'advance') —
      // samotné .eq('type','advance') existující ZF nikdy nenašlo a generovalo znovu.
      const { data: existing } = await sb.from('invoices').select('number, pdf_path').eq('booking_id', booking_id).in('type', [
        'advance',
        'proforma'
      ]).neq('status', 'cancelled').order('created_at', {
        ascending: false
      }).limit(1);
      if (existing?.[0]?.pdf_path) {
        invoiceNumber = existing[0].number;
        invoicePath = existing[0].pdf_path;
      } else if (!quiet) {
        const gi = await fetch(SUPABASE_URL + '/functions/v1/generate-invoice', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + SERVICE_KEY,
            apikey: SERVICE_KEY
          },
          body: JSON.stringify({
            type: 'advance',
            booking_id,
            source: 'booking',
            language: lang,
            variable_symbol: vs,
            due_note: dueNote(holdMin)
          })
        });
        const gj = await gi.json().catch(()=>({}));
        if (gj?.success) {
          invoiceNumber = gj.number;
          invoicePath = gj.pdf_path;
        } else console.warn('[qr-payment] generate-invoice:', JSON.stringify(gj));
      }
    } catch (e) {
      console.warn('[qr-payment] ZF gen failed:', e.message);
    }
    // 5) Mail zákazníkovi s platebními údaji + ZF v příloze.
    //    Text i předmět jsou editovatelné ve Velíně (email_templates slug
    //    'booking_qr_payment') a obsah je 1:1 s mailem, který dosud chodil.
    //    Fallback na inline HTML (stejné znění), aby mail odešel i kdyby šablona
    //    chyběla nebo byla deaktivovaná.
    const custEmail = bk.profiles?.email || null;
    const custName = bk.profiles?.full_name || '';
    if (custEmail && !quiet) {
      const attachment_paths = invoicePath ? [
        {
          filename: (invoiceNumber || 'zalohova-faktura') + '.pdf',
          path: invoicePath
        }
      ] : [];
      const subject = surcharge ? T.subjectSurcharge(bookingNumber) : gear ? GEAR_QR[lang].subject(bookingNumber) : T.subject(bookingNumber);
      // Placeholdery pro šablonu = 1:1 znění mailu, který dosud chodil (viz
      // customerEmailHtml). `lead` a `invoice_suffix` skládají podmíněné části
      // (jméno / číslo ZF), aby text šablony zůstal 1:1 a přitom editovatelný.
      // Surcharge šablona začíná "{{lead}} <strong>#X</strong> se váže doplatek."
      // → lead = "Jméno, k úpravě vaší rezervace" / "K úpravě vaší rezervace".
      // Lead / invoice_suffix v jazyce zákazníka (šablonu send-email přeloží) — texts.ts.
      const tvars = {
        lead: surcharge ? T.surchargeLead(custName) : T.thanks(custName),
        booking_number: bookingNumber,
        qr_url: qrUrl,
        amount: fmtAmount(amount) + ' Kč',
        account,
        iban: iban.replace(/(.{4})/g, '$1 ').trim(),
        bank,
        vs,
        invoice_suffix: invoiceSuffix(lang, invoiceNumber),
        // lhůta v jazyce zákazníka („4 hodin“ / „3 hodin“) — šablony ji použijí jako {{hold}} (SQL 20261219i)
        hold: holdText(lang, holdMin)
      };
      const postEmail = (payload)=>fetch(SUPABASE_URL + '/functions/v1/send-email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + SERVICE_KEY,
            apikey: SERVICE_KEY
          },
          body: JSON.stringify(payload)
        });
      let sentOk = false;
      // výbava: nejdřív vlastní šablona; když chybí / je vypnutá, běžná šablona jako dosud
      for (const slug of [
        ...gear ? [
          GEAR_QR_TEMPLATE
        ] : [],
        surcharge ? 'booking_qr_payment_surcharge' : 'booking_qr_payment'
      ]){
        if (sentOk) break;
        try {
          const r = await postEmail({
            to: custEmail,
            template_slug: slug,
            template_vars: tvars,
            language: lang,
            booking_id,
            attachment_paths
          });
          const rj = await r.json().catch(()=>({}));
          sentOk = !!rj?.success;
          if (!sentOk) console.warn('[qr-payment] template mail not sent:', JSON.stringify(rj));
        } catch (e) {
          console.warn('[qr-payment] template mail error:', e.message);
        }
      }
      if (!sentOk) {
        try {
          await postEmail({
            to: custEmail,
            subject,
            raw_html: surcharge ? surchargeEmailHtml({
              custName,
              amount,
              account,
              iban,
              bank,
              vs,
              qrUrl,
              bookingNumber
            }, lang) : gear ? gearEmailHtml({
              custName,
              amount,
              account,
              iban,
              bank,
              vs,
              qrUrl,
              bookingNumber,
              invoiceNumber
            }, lang, holdMin) : customerEmailHtml({
              custName,
              amount,
              account,
              iban,
              bank,
              vs,
              qrUrl,
              bookingNumber,
              invoiceNumber
            }, lang, holdMin),
            booking_id,
            attachment_paths
          });
        } catch (e) {
          console.warn('[qr-payment] fallback mail failed:', e.message);
        }
      }
    }
    // 6) Upozornění na info@motogo24.cz
    if (!quiet) try {
      await fetch(SUPABASE_URL + '/functions/v1/send-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + SERVICE_KEY,
          apikey: SERVICE_KEY
        },
        body: JSON.stringify({
          to: OPS_EMAIL,
          subject: '🔔 ' + (surcharge ? 'DOPLATEK (úprava rezervace)' : 'QR/převod platba') + ' — VS ' + vs + ' — ' + fmtAmount(amount) + ' Kč (rez. #' + bookingNumber + ')',
          raw_html: opsEmailHtml({
            custName,
            custEmail,
            amount,
            vs,
            bookingNumber,
            account,
            surcharge: !!surcharge,
            auto: !!expiresAt,
            hold: holdMin % 60 === 0 ? holdMin / 60 + ' h' : holdMin + ' min',
            app: appBooking
          })
        })
      });
    } catch (e) {
      console.warn('[qr-payment] ops mail failed:', e.message);
    }
    return json({
      success: true,
      vs,
      amount,
      account,
      iban,
      bank,
      spd,
      qr_url: qrUrl,
      booking_number: bookingNumber,
      invoice_number: invoiceNumber,
      due_hours: surcharge ? 4 : dueHours(holdMin),
      ...expiresAt ? {
        expires_at: expiresAt,
        booking_kind: gear ? 'gear' : 'moto'
      } : {},
      // 2026-12-19: matice QR (kreslí se lokálně), příjemce a zpráva pro ruční zadání, lhůta a čas serveru
      qr: spdQr(spd),
      recipient: company.name || '',
      message,
      currency: 'czk',
      status: 'pending',
      ...surcharge ? {} : {
        hold_minutes: holdMin
      },
      server_time: new Date().toISOString()
    });
  } catch (err) {
    console.error('[qr-payment] error:', err);
    return json({
      success: false,
      error: err.message
    }, 500);
  }
}
// row(), customerEmailHtml() a surchargeEmailHtml() (záložní mail zákazníkovi v 8 jazycích)
// jsou ve fallback-html.ts; provozní mail na info@ zůstává česky.
function opsEmailHtml(p) {
  const hold = p.hold || '4 h';
  return `
  <h2 style="margin:0 0 8px;font-size:18px;color:#0f1a14">🔔 ${p.surcharge ? 'Čeká na DOPLATEK za úpravu rezervace' : 'Čeká na bankovní převod'}</h2>
  <p style="margin:0 0 12px;color:#374151;font-size:14px">${p.surcharge ? 'Admin upravil zaplacenou rezervaci s doplatkem. Zkontrolujte prosím připsání na účtu a po přijetí doplatek potvrďte ve Velíně (detail rezervace → Potvrdit doplatek) — teprve pak zákazníkovi odejde potvrzení úpravy.' : p.auto ? 'Zákazník zvolil platbu QR / převodem. Po připsání na účet se platba potvrdí AUTOMATICKY (synchronizace s bankou každou minutu) — není potřeba nic dělat. Ručně potvrzujte jen tehdy, když platba prokazatelně dorazila a do hodiny se nepotvrdila (Velín → Finance → Banka).' : 'Zákazník zvolil platbu QR / převodem. Zkontrolujte prosím připsání na účtu a po přijetí platbu potvrďte ve Velíně (rezervace → Potvrdit platbu → Bankovní převod).'}</p>
  <table style="width:100%;border-collapse:collapse;margin:0 0 12px">
    ${row('Rezervace', '#' + p.bookingNumber + (p.app ? ' (z aplikace)' : ''))}
    ${row('Zákazník', (p.custName || '—') + (p.custEmail ? ' · ' + p.custEmail : ''))}
    ${row('Variabilní symbol', p.vs)}
    ${row('Částka', fmtAmount(p.amount) + ' Kč', true)}
    ${row('Účet', p.account)}
  </table>
  ${p.surcharge ? '<p style="margin:0;color:#374151;font-weight:700;font-size:13px">Rezervace je jinak zaplacená — nic se automaticky neruší.</p>' : p.auto ? '<p style="margin:0;color:#b91c1c;font-weight:700;font-size:13px">Splatnost ' + hold + ' od zvolení QR. Nezaplacená rezervace se pak automaticky zruší (zákazník dostane storno e-mail). Pozdní platba rezervaci sama obnoví, je-li termín volný; jinak a u duplicitní platby dostanete upozornění k vrácení.</p>' : '<p style="margin:0;color:#b91c1c;font-weight:700;font-size:13px">Splatnost ' + hold + '. Nezaplacená rezervace se pak automaticky zruší. Případnou pozdní/duplicitní platbu vraťte převodem zpět.</p>'}
  `;
}
