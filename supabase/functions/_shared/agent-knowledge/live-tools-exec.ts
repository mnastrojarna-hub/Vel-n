// ===== _shared/agent-knowledge/live-tools-exec.ts =====
// Provedení živých nástrojů (2026-12-17): get_knowledge, get_subscription_info, get_my_subscription,
// check_subscription_booking, get_payment_options, get_branch_calendar. Nástroje nad konkrétní rezervací
// jsou v live-tools-booking.ts. Nic nezapisuje. Každé čtení toleruje chybějící RPC / tabulku / sloupec.
import { loadCompany } from '../company.ts';
import { explain } from '../reasons/index.ts';
import { loadChannelFlags } from './channel.ts';
import { GEAR_RENTAL_RULES_CS } from './gear-rental.ts';
import { KNOWLEDGE_TOPICS, LIVE_TOOL_NAMES } from './live-tools.ts';
import { execBookingLiveTool } from './live-tools-booking.ts';
import { siteUrl } from './site-url.ts';
import { EMAILS_TOPIC_CS } from './topic-emails.ts';
import { operatorTopicCs } from './topic-operator.ts';
import { paymentsTopicCs } from './topic-payments.ts';
import { bankKindsOf, codesOf, companyKindsOf, deadlinesOf, loadBankTransfer } from './payment-facts.ts';
import { selfServiceTopicCs } from './topic-self-service.ts';
import { SUB_MAX_FUTURE_TERM, SUB_SALES_CLOSED_CS, subscriptionTopicCs } from './topic-subscription.ts';
import { subPurchaseCodes } from './topic-subscription-codes.ts';
import { SUB_COMPANY_OFF_NOTE, SUB_COMPANY_ON_NOTE, subCompanyInvoice } from './topic-subscription-company.ts';
import { cryptoOffCs } from './off-wording.ts';
import { swapSosTopicCs, WINTER_ADVICE_CS } from './topic-swap-sos.ts';
import { loyaltyTopicCs } from './topic-loyalty.ts';
import { GUIDE_APP_CS, GUIDE_WEB_CS } from './topic-guide.ts';
export { WINTER_ADVICE_CS };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function rpc(sb, name, args) {
  try {
    const { data, error } = await sb.rpc(name, args);
    return error || data == null || typeof data !== 'object' ? null : data;
  } catch  {
    return null;
  }
}
/** Nabídka předplatného pro kanál; null = SQL chybí / chyba. Tester se pozná jen s JWT zákazníka. */ export async function loadSubscriptionOffer(ctx) {
  return await rpc(ctx.userSb || ctx.sb, 'get_subscription_offer', {
    p_source: ctx.ch.source
  });
}
export const offerOpen = (o)=>!!o && o.sales_open === true && Array.isArray(o.plans) && o.plans.length > 0;
/** Krypto pro kanál: RPC + přepínač (service role nesmí obejít přepínač tichým režimem administrátora). */ export async function loadCryptoOptions(ctx) {
  const o = await rpc(ctx.userSb || ctx.sb, 'get_crypto_payment_options', {
    p_source: ctx.ch.source
  });
  if (!o || o.enabled !== true || !Array.isArray(o.assets) || !o.assets.length) return {
    enabled: false,
    data: null
  };
  if (!ctx.userSb && !(await loadChannelFlags(ctx.sb, ctx.ch.source)).crypto) return {
    enabled: false,
    data: null
  };
  return {
    enabled: true,
    data: o
  };
}
function subLinks(ch, lang, open) {
  const l = {
    my_subscription: siteUrl(lang, '/moje-predplatne'),
    terms: siteUrl(lang, '/podminky-predplatneho')
  };
  if (open) {
    l.offer = siteUrl(lang, '/predplatne');
  }
  if (ch.kind === 'app') l.note = 'V aplikaci naveď na „Pořídit předplatné“ / „Spravovat předplatné“; odkazy na web jen jako doplněk.';
  return l;
}
async function subscriptionInfo(ctx) {
  const o = await loadSubscriptionOffer(ctx);
  if (!offerOpen(o)) {
    return {
      sales_open: false,
      instruction: SUB_SALES_CLOSED_CS,
      links: subLinks(ctx.ch, ctx.lang, false),
      note: ctx.ch.kind === 'app' ? 'Zda zákazník předplatné už má, zjistíš přes get_my_subscription.' : 'Zákazník, který předplatné už má: pošli ho na Moje předplatné (po přihlášení) nebo do aplikace.'
    };
  }
  const offer = o;
  const cfg = await rpc(ctx.sb, '_sub_cfg', {});
  const out = {
    sales_open: true,
    currency: offer.currency ?? 'CZK',
    period_months: offer.period_months,
    annual_discount_pct: offer.annual_discount_pct,
    withdrawal_days: offer.withdrawal_days,
    delivery_only_in_czech_republic: offer.cz_only !== false,
    plans: offer.plans.map((p)=>({
        code: p.code,
        name: p.name,
        sold_out: p.sold_out === true,
        monthly_price: p.monthly_price,
        monthly_total: p.monthly_total,
        annual_price: p.annual_price,
        annual_saving: p.annual_saving,
        max_rental_days: p.max_rental_days,
        pause_days: p.pause_days,
        max_upcoming_bookings_at_once: p.max_future_bookings,
        staffed_branches: p.staffed_branches === true,
        branches: Array.isArray(p.branches) ? p.branches : undefined,
        delivery_km_rate: p.delivery_km_rate,
        delivery_base_fee: p.delivery_base_fee
      })),
    terminology: `max_upcoming_bookings_at_once = „${SUB_MAX_FUTURE_TERM}“ — nikdy neříkej „rezervace dopředu“.`,
    links: subLinks(ctx.ch, ctx.lang, true),
    rules: 'Mechanika (co je v ceně, čerpání, platby, obnovení, odstoupení): get_knowledge("subscription"). Neprodáváš, nezakládáš, neplatíš — jen vysvětlíš a navedeš.'
  };
  // Pole od 20261217a — když je server ještě nevrací, prostě chybí (agent je pak neuvádí).
  for (const k of [
    'late_cancel_hours',
    'self_service_delivery',
    'renewal_notice_days',
    'renewal_charge_days_before',
    'overdue_grace_days',
    'switch_grace_days',
    'free_cancel'
  ]){
    if (offer[k] !== undefined && offer[k] !== null) out[k] = offer[k];
  }
  // Kódy při koupi: jen když je server v nabídce ohlásí (adaptér na jednom místě); jinak „teď nelze“.
  const codes = subPurchaseCodes(offer);
  out.purchase_discount_codes = codes.supported ? {
    supported: true,
    gift_vouchers: codes.vouchers,
    note: 'Všechny slevové kódy kromě Slevomatu; jen první období. Mechanika: get_knowledge("subscription"). Částku po slevě nepočítej — ukáže ji koupě.'
  } : {
    supported: false,
    note: 'U koupě předplatného teď slevový kód ani dárkový poukaz uplatnit nejde.'
  };
  // Faktura na firmu při koupi: stejně — jen když ji server ohlásí (adaptér topic-subscription-company.ts).
  const comp = subCompanyInvoice(offer);
  out.company_invoice = {
    supported: comp,
    note: comp ? SUB_COMPANY_ON_NOTE : SUB_COMPANY_OFF_NOTE
  };
  const dun = cfg && typeof cfg.dunning === 'object' && cfg.dunning ? cfg.dunning : null;
  if (dun) out.dunning = {
    reminder_days: dun.reminder_days,
    suspend_day: dun.suspend_day,
    final_notice_day: dun.final_notice_day,
    accelerate_day: dun.accelerate_day,
    accelerated_due_days: dun.accelerated_due_days,
    cancel_booking_hours_before: dun.cancel_booking_hours_before,
    note: 'Dny od splatnosti neuhrazené měsíční platby.'
  };
  return out;
}
async function mySubscription(ctx) {
  if (ctx.userSb) {
    const d = await rpc(ctx.userSb, 'get_my_subscription', {
      p_source: ctx.ch.source
    });
    if (!d || d.error) return {
      available: false,
      note: 'Stav předplatného se nepodařilo načíst — nic o něm netvrď; naveď zákazníka do správy předplatného v aplikaci / na webu.'
    };
    return {
      ...d,
      hint: d.has_subscription === false ? 'Zákazník předplatné nemá. Zda se v tomto kanálu prodává, řekne get_subscription_info (sales_open).' : 'Částky, data a limity čti z těchto polí; mechanika v get_knowledge("subscription").'
    };
  }
  // Agent zpráv ve Velínu: bez JWT zákazníka — jen základní řádek předplatného (service role).
  if (!ctx.userId) return {
    available: false
  };
  try {
    const { data, error } = await ctx.sb.from('subscriptions').select('number, plan_code, plan_name, billing, pay_channel, status, paid_until, ends_at, overdue_since, usable_from, auto_renew').eq('user_id', ctx.userId).in('status', [
      'pending',
      'active',
      'suspended',
      'defaulted'
    ]).limit(1);
    if (error) return {
      available: false
    };
    return (data || []).length ? {
      has_subscription: true,
      ...data[0]
    } : {
      has_subscription: false
    };
  } catch  {
    return {
      available: false
    };
  }
}
async function checkSubBooking(ctx, a) {
  if (!ctx.userSb) return {
    available: false,
    note: 'Ověření termínu proti předplatnému jde jen pro přihlášeného zákazníka v aplikaci.'
  };
  const moto = String(a.moto_id || ''), s = String(a.start_date || ''), e = String(a.end_date || '');
  if (!UUID.test(moto) || !ISO.test(s) || !ISO.test(e) || e < s) return {
    error: 'bad_input'
  };
  const ex = typeof a.exclude_booking_id === 'string' && UUID.test(a.exclude_booking_id) ? a.exclude_booking_id : null;
  const d = await rpc(ctx.userSb, 'subscription_check_booking', {
    p_moto_id: moto,
    p_start: s,
    p_end: e,
    p_exclude_booking_id: ex
  });
  if (!d) return {
    available: false,
    note: 'Kontrolu se nepodařilo provést — neslibuj, že termín předplatné pokryje; zákazník to uvidí v rezervaci v aplikaci.'
  };
  const code = typeof d.code === 'string' ? d.code : null;
  const out = {
    ...d
  };
  if (d.ok !== true && code) {
    try {
      out.message = explain(code, 'cs', {
        ...d.params || {},
        ...d
      }).message;
    } catch  {}
    out.hint = 'Zákazníkovi řekni větu z `message` (ne kód) a nabídni další krok: jiný termín (next_possible_date), doplatit dny navíc, nebo pokračovat za běžnou cenu.';
  }
  return out;
}
async function paymentOptions(ctx) {
  const ch = ctx.ch;
  const crypto = await loadCryptoOptions(ctx);
  const methods = [
    {
      method: 'card',
      available: true,
      note: 'Platební karta online (Stripe), potvrzení hned.'
    }
  ];
  if (ch.kind === 'web') methods.push({
    method: 'apple_pay_google_pay',
    available: true
  });
  else if (ch.platform === 'ios') methods.push({
    method: 'apple_pay',
    available: true
  });
  else if (ch.platform === 'android') methods.push({
    method: 'google_pay',
    available: true
  });
  else methods.push({
    method: 'apple_pay_google_pay',
    available: true,
    note: 'Apple Pay na iPhonu, Google Pay na Androidu.'
  });
  // dostupnost převodu a lhůty: server (get_payment_capabilities) přes payment-facts.ts; bez SQL dnešní hodnoty
  const bank = await loadBankTransfer(ctx.sb, ch);
  const deadlines = deadlinesOf(bank);
  methods.push(bank.available ? {
    method: 'bank_transfer_qr',
    available: true,
    deadlines,
    note: 'QR kód / bankovní převod: potvrzení automaticky po připsání platby se správným variabilním symbolem (obvykle minuty od připsání). Platební údaje vždy z e-mailu / kroku platby. Lhůtu konkrétní platby říkej z nástroje nad rezervací (expires_at).'
  } : {
    method: 'bank_transfer_qr',
    available: false,
    available_on_web: true,
    deadlines_on_web: deadlines,
    note: 'Tento kanál převod teď nenabízí — převodem jde zaplatit tutéž rezervaci na webu (krok platby). Neslibuj, odkdy to půjde tady.'
  });
  const c = crypto.enabled ? {
    enabled: true,
    assets: crypto.data.assets.map((x)=>({
        asset: x.asset,
        min_confirmations: x.min_confirmations
      })),
    min_czk: crypto.data.min_czk,
    quote_minutes_booking: crypto.data.quote_minutes_booking,
    quote_minutes_other: crypto.data.quote_minutes_other,
    note: 'Jmenuj jen tyto mince / sítě. Kurz platí po dobu nabídky (quote_minutes_*: rezervace a doplatky × e-shop, poukaz, předplatné). Adresu peněženky nikdy nepiš.'
  } : {
    enabled: false,
    note: `Kryptoměnou teď v tomto kanálu platit NEJDE — ${cryptoOffCs(bank.available)}`
  };
  const codes = codesOf(bank);
  return {
    channel: ch.source,
    methods,
    crypto: c,
    cash_or_pay_on_site: false,
    // co v TOMTO kanálu jde: druhy nákupu (booking = motorka, gear = výbava, change = doplatek úpravy, gear_add = přidat kus,
    // shop = e-shop, voucher = dárkový poukaz, subscription_annual = roční předplatné, subscription_payment = úhrady předplatného)
    bank_transfer_for: bankKindsOf(bank, ch),
    company_invoice_for: companyKindsOf(bank, ch),
    ...codes ? {
      code_fields: codes,
      code_fields_note: 'Pro každý druh nákupu: promo = slevový kód, voucher = dárkový poukaz, slevomat = kód ze Slevomatu. Co je false, v tom poli nejde.'
    } : {},
    details: 'Mechanika plateb a vratek: get_knowledge("payments").'
  };
}
async function branchCalendar(ctx, a) {
  const today = new Date().toISOString().slice(0, 10);
  const out = {
    today,
    winter_advice: WINTER_ADVICE_CS
  };
  try {
    const [cl, br] = await Promise.all([
      ctx.sb.from('branch_closures').select('branch_id, closed_from, closed_to').gte('closed_to', today).order('closed_from', {
        ascending: true
      }).limit(60),
      ctx.sb.from('branches').select('id, name, type')
    ]);
    if (cl.error) return {
      ...out,
      available: false,
      note: 'Zavírací období se nepodařilo načíst — netvrď, že je otevřeno ani zavřeno; termín ověř dostupností motorky (get_availability) nebo odkaž na kontakt.'
    };
    const names = new Map((br.data || []).map((b)=>[
        String(b.id),
        b
      ]));
    out.closures = (cl.data || []).map((c)=>({
        branch_id: c.branch_id,
        branch: names.get(String(c.branch_id))?.name ?? null,
        closed_from: c.closed_from,
        closed_to: c.closed_to
      }));
    out.note = out.closures.length ? 'Zavřeno je JEN v uvedených obdobích (oba krajní dny včetně); v nich nejde vyzvednout ani rezervovat. Mimo ně je pobočka otevřená. Důvod uzavření zákazníkovi nesděluj (neznáš ho).' : 'Žádné nadcházející zavřené období — pobočky jsou otevřené celoročně, i v zimě. Dostupnost konkrétní motorky ověř přes get_availability.';
  } catch  {
    return {
      ...out,
      available: false
    };
  }
  const bid = String(a.branch_id || ''), s = String(a.start_date || ''), e = String(a.end_date || a.start_date || '');
  if (UUID.test(bid) && ISO.test(s) && ISO.test(e)) {
    try {
      const { data, error } = await ctx.sb.rpc('branch_is_closed', {
        p_branch_id: bid,
        p_start: s,
        p_end: e
      });
      if (!error) out.term = {
        branch_id: bid,
        start_date: s,
        end_date: e,
        closed: data === true
      };
    } catch  {}
  }
  return out;
}
/** Text tématu get_knowledge s živým stavem přepínačů pro kanál. */ export async function getKnowledge(ctx, topicRaw) {
  const topic = String(topicRaw || '').trim().toLowerCase();
  if (!KNOWLEDGE_TOPICS.includes(topic)) return {
    error: 'unknown_topic',
    topics: KNOWLEDGE_TOPICS
  };
  const text = async ()=>{
    switch(topic){
      case 'payments':
        return paymentsTopicCs(ctx.ch, (await loadCryptoOptions(ctx)).enabled, await loadBankTransfer(ctx.sb, ctx.ch));
      case 'subscription':
        {
          const o = await loadSubscriptionOffer(ctx);
          return subscriptionTopicCs(ctx.ch, offerOpen(o), subPurchaseCodes(o), subCompanyInvoice(o));
        }
      case 'operator':
        {
          let c = null;
          try {
            c = await loadCompany(ctx.sb);
          } catch  {}
          return operatorTopicCs(c);
        }
      case 'swap_sos':
        return swapSosTopicCs(ctx.ch, (await loadCryptoOptions(ctx)).enabled);
      case 'self_service':
        {
          const [flags, offer] = await Promise.all([
            loadChannelFlags(ctx.sb, ctx.ch.source),
            loadSubscriptionOffer(ctx)
          ]);
          return selfServiceTopicCs(flags.gear.selfService, offer && typeof offer.self_service_delivery === 'boolean' ? offer.self_service_delivery : null);
        }
      case 'gear_rental':
        {
          const f = (await loadChannelFlags(ctx.sb, ctx.ch.source)).gear;
          return `${GEAR_RENTAL_RULES_CS}\n\nŽIVÝ STAV (Velín): služba ${f.enabled ? 'ZAPNUTÁ' : 'VYPNUTÁ — nenabízej ji'}; objednání v aplikaci ${f.appVisible ? 'ZAPNUTÉ' : 'VYPNUTÉ (jen web)'}; samoobslužná pobočka ${f.selfService ? 'ZAPNUTÁ' : 'VYPNUTÁ (jen obslužná pobočka)'}.`;
        }
      case 'loyalty':
        return await loyaltyTopicCs(ctx);
      case 'guide_web':
        return GUIDE_WEB_CS;
      case 'guide_app':
        return GUIDE_APP_CS;
      default:
        return EMAILS_TOPIC_CS;
    }
  };
  return {
    topic,
    channel: ctx.ch.source,
    text: await text()
  };
}
/** Rozcestník živých nástrojů. `undefined` = nástroj sem nepatří (volající pokračuje svým switchem). */ export async function execLiveTool(name, args, ctx) {
  if (!LIVE_TOOL_NAMES.has(name)) return undefined;
  try {
    switch(name){
      case 'get_knowledge':
        return await getKnowledge(ctx, args.topic);
      case 'get_subscription_info':
        return await subscriptionInfo(ctx);
      case 'get_my_subscription':
        return await mySubscription(ctx);
      case 'check_subscription_booking':
        return await checkSubBooking(ctx, args);
      case 'get_payment_options':
        return await paymentOptions(ctx);
      case 'get_branch_calendar':
        return await branchCalendar(ctx, args);
      default:
        return await execBookingLiveTool(name, args, ctx);
    }
  } catch (e) {
    console.warn(`[live-tool ${name}]`, e.message);
    return {
      available: false,
      note: 'Nástroj teď selhal — nic z jeho tématu netvrď z hlavy; odkaž na web / aplikaci nebo kontakt firmy.'
    };
  }
}
