// ===== ai-public-agent/chat-create-sub.ts =====
// Koupě PŘEDPLATNÉHO přímo v chatu (`create_subscription_order`). Běží JEN se zapnutým vypínačem
// `ai_chat_booking_subscription` (Velín → CMS → Feature flags) a JEN pro zákazníka PŘIHLÁŠENÉHO na webu:
// koupi provádí edge `subscription-checkout` pod jeho vlastním přihlášením (stejná cesta jako stránka
// /predplatne/koupit — pravidla tarifu, slevy, smlouva i platba jsou na serveru). Bez přihlášení chat nic
// nezakládá a pošle předvyplněný formulář. Přihlašovací token se nikam neukládá ani neloguje.
import { normLang, siteUrl } from '../_shared/agent-knowledge/site-url.ts';
const yes = (v)=>v === true || v === 'true';
const FORM = 'Nabídni dokončení na stránce koupě předplatného (redirect_to_booking, kind "subscription" — tarif a způsob úhrady budou předvyplněné).';
const NOT_CREATED = 'Předplatné NEBYLO objednáno — netvrď opak a neposílej platební odkaz.';
export const SUB_LOGIN_REQUIRED = {
  error: 'login_required',
  message: `Koupit předplatné v chatu jde jen přihlášenému zákazníkovi a tenhle zákazník přihlášený není (nebo mu přihlášení vypršelo). Nic jsem neobjednal. ${FORM} Na té stránce se přihlásí nebo zaregistruje a koupi dokončí.`
};
/** Odmítnutí koupě (kód ze serveru) → srozumitelný pokyn pro model. */ export function subRefusal(code, d = {}) {
  const hints = {
    consents_required: 'Chybí výslovný souhlas se smlouvou o předplatném a s obchodními podmínkami — vyžádej si ho.',
    sales_closed: 'Prodej předplatného je teď zavřený — řekni to zákazníkovi, ceny ani termín spuštění neuváděj.',
    subscription_unavailable: 'Předplatné teď není dostupné — řekni to zákazníkovi, nic neslibuj.',
    plan_unavailable: 'Tento tarif se teď neprodává — nabídni tarif z get_subscription_info.',
    sold_out: 'Tarif je vyprodaný — nabídni jiný tarif z get_subscription_info.',
    already_subscribed: 'Zákazník už předplatné má (nebo má rozpracovanou koupi) — odkaž ho na stránku Moje předplatné, kde ho spravuje nebo doplatí.',
    monthly_card_only: 'Měsíční úhrada jde jen kartou — nabídni kartu, nebo roční úhradu (ta jde i převodem).',
    dob_required: `V účtu chybí datum narození — doplní ho na stránce koupě. ${FORM}`,
    underage: 'Předplatné je jen pro zákazníky od 18 let.',
    blocked: 'Účet zákazníka je pro předplatné zablokovaný — odkaž ho na obsluhu (info@motogo24.cz).',
    sub_payment_overdue: 'Zákazník má neuhrazenou platbu předplatného — nejdřív ji doplatí na stránce Moje předplatné.',
    bad_code: `Kód „${d.bad_code ?? ''}“ není platný nebo ho na předplatné nejde použít — zeptej se, jestli pokračovat bez něj.`,
    discount_unsupported: `Slevový kód u koupě v chatu teď uplatnit nejde. ${FORM}`,
    bank_not_allowed: 'Platba převodem teď není dostupná — nabídni kartu.',
    bank_unavailable: 'Platba převodem teď není dostupná — nabídni kartu.',
    stripe_customer_failed: `Platbu kartou se nepodařilo připravit. ${FORM}`,
    unauthenticated: SUB_LOGIN_REQUIRED.message
  };
  return {
    code,
    error: `${NOT_CREATED} ${hints[code] || `Důvod: ${code}. ${FORM}`}`
  };
}
export async function createSubscriptionOrder(args, lang, env, customerToken, fetchFn = fetch) {
  if (!customerToken) return SUB_LOGIN_REQUIRED;
  const plan = String(args.plan ?? '').trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,30}$/.test(plan)) return {
    error: 'Chybí kód tarifu (plan) z get_subscription_info. Nic jsem neobjednal.'
  };
  const billing = args.billing === 'annual' ? 'annual' : args.billing === 'monthly' ? 'monthly' : '';
  if (!billing) return {
    error: 'Chybí způsob úhrady (billing: monthly nebo annual). Doptej se a zavolej znovu.'
  };
  const method = String(args.payment_method || 'card').toLowerCase() === 'bank' ? 'bank' : 'card';
  if (billing === 'monthly' && method !== 'card') return subRefusal('monthly_card_only');
  if (!yes(args.consent_contract) || !yes(args.consent_terms)) return subRefusal('consents_required');
  if (billing === 'monthly' && !yes(args.consent_monthly_card)) {
    return {
      error: 'U měsíční úhrady chybí výslovný souhlas s opakovaným strháváním platby z karty každý měsíc. Vyžádej si ho a zavolej znovu s consent_monthly_card=true. Nic jsem neobjednal.'
    };
  }
  const bookLang = normLang(args.customer_language, normLang(lang));
  const codes = String(args.promo_code ?? '').split(/[,;\s]+/).map((c)=>c.trim()).filter(Boolean).slice(0, 5);
  let status = 0;
  let d = {};
  try {
    const res = await fetchFn(`${env.url}/functions/v1/subscription-checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerToken}`
      },
      body: JSON.stringify({
        action: 'buy',
        plan,
        billing,
        pay_method: method,
        source: 'web',
        locale: bookLang,
        consents: {
          contract: true,
          terms: true,
          early_start: yes(args.consent_early_start),
          monthly_card: billing === 'monthly'
        },
        ...codes.length ? {
          codes
        } : {}
      })
    });
    status = res.status;
    d = await res.json().catch(()=>({}));
  } catch (e) {
    return {
      error: `${NOT_CREATED} Koupi se nepodařilo spustit (${String(e.message || '').slice(0, 120)}). ${FORM}`
    };
  }
  if (status === 401) return SUB_LOGIN_REQUIRED;
  if (d.success !== true) return subRefusal(String(d.error || d.code || `http_${status}`), d);
  const base = {
    success: true,
    kind: 'subscription',
    number: d.number,
    plan_code: d.plan_code,
    billing,
    payment_method: method,
    first_amount_kc: d.first_amount,
    price_period_kc: d.price_period,
    ...d.discount != null ? {
      discount: d.discount,
      total_kc: d.total
    } : {}
  };
  const after = 'Co bude dál (smlouva, e-maily, kdy jde první motorka rezervovat) ber JEN z get_knowledge (téma subscription) a z get_subscription_info — nic nedomýšlej.';
  if (d.free === true || d.activated === true) {
    return {
      ...base,
      activated: true,
      payment_method: 'none',
      message: `Předplatné je aktivní — první období celé pokryla sleva, není co platit. Řekni to zákazníkovi a odkaž ho na stránku Moje předplatné (${siteUrl(bookLang, '/moje-predplatne')}). ${after}`
    };
  }
  const url = String(d.checkout_url || d.url || d.confirm_url || '');
  if (!url) return {
    error: `${NOT_CREATED.replace('NEBYLO objednáno', 'je založené, ale platbu se nepodařilo připravit')} Zákazník ji dokončí na stránce Moje předplatné (${siteUrl(bookLang, '/moje-predplatne')}).`
  };
  if (method === 'bank') {
    return {
      ...base,
      payment_url: url,
      bank_payment: {
        account: d.account ?? null,
        iban: d.iban ?? null,
        variable_symbol: d.vs ?? d.variable_symbol ?? null,
        amount_kc: d.amount ?? d.first_amount ?? null,
        deadline: d.deadline_text ?? null
      },
      message: `Objednávka předplatného je založená a čeká na úhradu převodem. NEPIŠ URL do textu — systém k odpovědi sám doplní tlačítko „Pokračovat k platbě“ (stránka s platebními údaji a QR kódem). Přehledně zopakuj údaje z pole bank_payment (číslo účtu, IBAN, variabilní symbol, částku a lhůtu) — jen ty, které tam opravdu jsou. Stejné údaje dostal e-mailem. Platbu se správným variabilním symbolem systém potvrdí sám. ${after}`
    };
  }
  return {
    ...base,
    payment_url: url,
    ...d.charge_now === false ? {
      charge_now: false,
      free_installments: d.free_installments
    } : {},
    message: `Objednávka předplatného je založená. NEPIŠ URL do textu — systém k odpovědi sám doplní tlačítko „Pokračovat k platbě“ (zabezpečená platba kartou). Tvoje odpověď: krátké shrnutí (tarif, ${billing === 'monthly' ? 'měsíční' : 'roční'} úhrada, částka první platby z first_amount_kc) a věta, že předplatné začne platit až zaplacením. ${after}`
  };
}
