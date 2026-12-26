// ===== ai-public-agent/prefill-link.ts =====
// Odkaz na PŘEDVYPLNĚNÝ formulář (rozhodnutí majitele 2026-12-18): chat rezervace sám
// NEZAKLÁDÁ — posbírá údaje, spočítá cenu a pošle zákazníka do formuláře na webu, kde
// si vše zkontroluje, zaškrtne souhlasy, zvolí heslo a zaplatí. Platí pro motorku
// (/rezervace), výpůjčku jen výbavy (/pujceni-obleceni) i předplatné (/predplatne/koupit).
// Do ADRESY jdou jen neosobní údaje (motorka, pobočka, termín, tarif). Osobní údaje a
// volby vrací pole `prefill` — widget je uloží v prohlížeči zákazníka a formulář si je
// načte (js/ai-prefill.js); nikam jinam se neposílají. Souhlasy, heslo ani doklady se
// NIKDY nepředvyplňují — ty zadává zákazník sám.
import { normLang, siteUrl } from '../_shared/agent-knowledge/site-url.ts';
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const GEAR_KEYS = [
  'helmet',
  'jacket',
  'pants',
  'gloves',
  'boots'
];
const LANGS = [
  'cs',
  'en',
  'de',
  'es',
  'fr',
  'nl',
  'pl',
  'uk'
];
const str = (max)=>({
    type: 'string',
    maxLength: max
  });
const sizes = (desc)=>({
    type: 'object',
    description: desc,
    properties: {
      helmet: str(8),
      jacket: str(8),
      pants: str(8),
      gloves: str(8),
      boots: str(8)
    }
  });
export const PREFILL_TOOL = {
  name: 'redirect_to_booking',
  description: 'Připraví odkaz na PŘEDVYPLNĚNÝ formulář na webu — jediná cesta, jak z chatu dojít k rezervaci (chat sám rezervaci ani objednávku NEZAKLÁDÁ a platbu nespouští). `kind`: "moto" = rezervace motorky, "gear" = výpůjčka jen výbavy bez motorky, "subscription" = koupě předplatného. Předej VŠE, co ti zákazník v konverzaci řekl (motorka / pobočka, termín, časy, přistavení, výbava a velikosti, kontakt, adresa, datum narození, slevový kód, firma, poznámka) — formulář se tím vyplní a zákazník jen zkontroluje, zaškrtne souhlasy, zvolí heslo a zaplatí. Nic neodhaduj: co zákazník neřekl, nevyplňuj (doplní si ve formuláři). Heslo, souhlasy, čísla ani fotky dokladů sem NEPATŘÍ a v chatu je nesbírej. URL do textu NEPIŠ — systém k odpovědi sám přidá tlačítko. Při každé změně údajů zavolej znovu (platí poslední odkaz).',
  input_schema: {
    type: 'object',
    properties: {
      kind: {
        type: 'string',
        enum: [
          'moto',
          'gear',
          'subscription'
        ],
        description: 'Výchozí "moto".'
      },
      moto_id: {
        type: 'string',
        description: 'moto: UUID motorky (ze search_motorcycles).'
      },
      branch_id: {
        type: 'string',
        description: 'gear: UUID pobočky z get_gear_rental_offer (povinné). moto: jen když zákazník ještě nemá vybranou motorku.'
      },
      start_date: {
        type: 'string',
        description: 'První den YYYY-MM-DD.'
      },
      end_date: {
        type: 'string',
        description: 'Poslední den YYYY-MM-DD (včetně).'
      },
      pickup_time: {
        type: 'string',
        description: 'Čas vyzvednutí / přistavení HH:MM (gear: jen obslužná pobočka, celá hodina 07:00–20:00).'
      },
      return_time: {
        type: 'string',
        description: 'moto: čas vrácení HH:MM (u samoobslužné pobočky neposílej).'
      },
      delivery_address: {
        type: 'string',
        description: 'moto: adresa přistavení (ulice, město, PSČ) — jen když zákazník chce přistavení. Cenu spočítá formulář.'
      },
      return_address: {
        type: 'string',
        description: 'moto: adresa vrácení, když ji chce JINOU než pobočku / adresu přistavení.'
      },
      return_same_as_delivery: {
        type: 'boolean',
        description: 'moto: při přistavení — true = vrátí na stejné adrese (výchozí), false = vrátí na pobočce.'
      },
      own_gear: {
        type: 'boolean',
        description: 'moto: zákazník má vlastní výbavu.'
      },
      passenger_gear: {
        type: 'boolean',
        description: 'moto: chce výbavu spolujezdce (příplatek).'
      },
      boots_rider: {
        type: 'boolean',
        description: 'moto: chce boty pro řidiče (příplatek).'
      },
      boots_passenger: {
        type: 'boolean',
        description: 'moto: chce boty pro spolujezdce (příplatek).'
      },
      trailer: {
        type: 'boolean',
        description: 'moto: chce vozík (jen obslužná pobočka).'
      },
      rider_sizes: sizes('moto: velikosti výbavy řidiče (přesně ze seznamu get_extras_catalog → gear_pricing.sizes).'),
      passenger_sizes: sizes('moto: velikosti výbavy spolujezdce.'),
      items: {
        type: 'array',
        description: 'gear: kusy výbavy s velikostí (každý druh nejvýš jednou; velikosti z get_gear_rental_offer).',
        items: {
          type: 'object',
          properties: {
            key: {
              type: 'string',
              enum: GEAR_KEYS
            },
            size: str(8)
          },
          required: [
            'key'
          ]
        }
      },
      plan: {
        type: 'string',
        description: 'subscription: kód tarifu z get_subscription_info (např. start, standard, premium).'
      },
      billing: {
        type: 'string',
        enum: [
          'monthly',
          'annual'
        ],
        description: 'subscription: měsíční nebo roční úhrada.'
      },
      name: str(120),
      email: str(160),
      phone: str(40),
      street: str(160),
      city: str(120),
      zip: str(20),
      country: {
        type: 'string',
        description: 'Dvoupísmenný kód státu (CZ, SK, DE…), jen když ho zákazník řekl.'
      },
      date_of_birth: {
        type: 'string',
        description: 'moto, subscription: datum narození YYYY-MM-DD.'
      },
      promo_code: {
        type: 'string',
        description: 'Slevový kód nebo kód dárkového poukazu (ověř předem).'
      },
      note: str(500),
      company: {
        type: 'object',
        description: 'Fakturace na firmu, jen když ji zákazník chce.',
        properties: {
          name: str(160),
          ico: str(20),
          dic: str(20),
          address: str(200)
        }
      },
      customer_language: {
        type: 'string',
        enum: LANGS,
        description: 'Jazyk, kterým zákazník píše — formulář se otevře v něm.'
      }
    },
    required: []
  }
};
const txt = (v, max)=>{
  const s = typeof v === 'string' ? v.trim() : '';
  return s ? s.slice(0, max) : undefined;
};
const flag = (v)=>v === true || v === 'true' ? true : v === false || v === 'false' ? false : undefined;
const date = (v)=>typeof v === 'string' && ISO.test(v) && !isNaN(Date.parse(v)) ? v : undefined;
const time = (v)=>typeof v === 'string' && TIME.test(v) ? v : undefined;
function sizeMap(v) {
  if (!v || typeof v !== 'object') return undefined;
  const out = {};
  for (const k of GEAR_KEYS){
    const s = txt(v[k], 8);
    if (s) out[k] = s;
  }
  return Object.keys(out).length ? out : undefined;
}
function clean(o) {
  const out = {};
  for (const [k, v] of Object.entries(o))if (v !== undefined && v !== null && v !== '') out[k] = v;
  return out;
}
function contact(a) {
  const c = a.company && typeof a.company === 'object' ? a.company : {};
  const company = clean({
    name: txt(c.name, 160),
    ico: txt(c.ico, 20),
    dic: txt(c.dic, 20),
    address: txt(c.address, 200)
  });
  return clean({
    name: txt(a.name, 120),
    email: txt(a.email, 160)?.toLowerCase(),
    phone: txt(a.phone, 40),
    street: txt(a.street, 160),
    city: txt(a.city, 120),
    zip: txt(a.zip, 20),
    country: /^[A-Za-z]{2}$/.test(String(a.country || '')) ? String(a.country).toUpperCase() : undefined,
    note: txt(a.note, 500),
    code: txt(a.promo_code, 60),
    company: Object.keys(company).length ? company : undefined
  });
}
const CHECK = 'Zákazník ve formuláři vše zkontroluje, doplní, co chybí, zaškrtne souhlasy a pokračuje k platbě — rezervace vzniká až tam, ne v chatu.';
/** Výsledek nástroje: `url` (bez osobních údajů) + `prefill` (jen pro prohlížeč zákazníka). */ export function buildPrefillLink(a, lang) {
  const L = normLang(a.customer_language, normLang(lang));
  const kind = a.kind === 'gear' || a.kind === 'subscription' ? String(a.kind) : 'moto';
  const start = date(a.start_date);
  const end = start ? date(a.end_date) && String(a.end_date) >= start ? String(a.end_date) : start : undefined;
  const q = new URLSearchParams();
  if (kind === 'subscription') {
    const plan = txt(a.plan, 30)?.toLowerCase();
    if (!plan || !/^[a-z0-9_-]+$/.test(plan)) return {
      error: 'Chybí kód tarifu (plan) z get_subscription_info. Odkaz jsem NEPŘIPRAVIL.'
    };
    q.set('tarif', plan);
    q.set('platba', a.billing === 'annual' ? 'annual' : 'monthly');
    q.set('ai', '1');
    return {
      url: siteUrl(L, `/predplatne/koupit?${q}`),
      kind,
      prefill: clean({
        kind,
        dob: date(a.date_of_birth),
        ...contact(a)
      }),
      instruction: 'NEPIŠ URL — systém přidá tlačítko. Řekni, že se otevře stránka koupě předplatného s vybraným tarifem, úhradou a údaji, které zákazník v chatu uvedl. Tam se přihlásí nebo založí účet (bez účtu předplatné nejde), zkontroluje a doplní své údaje jako smluvní strana, odsouhlasí smlouvu a zvolí způsob platby. V chatu se předplatné nekupuje.'
    };
  }
  if (kind === 'gear') {
    const bid = typeof a.branch_id === 'string' && UUID.test(a.branch_id) ? a.branch_id.toLowerCase() : undefined;
    if (bid) q.set('pobocka', bid);
    if (start) {
      q.set('start', start);
      q.set('end', end);
    }
    const seen = new Set();
    const items = (Array.isArray(a.items) ? a.items : []).filter((i)=>i && GEAR_KEYS.includes(String(i.key)) && !seen.has(String(i.key)) && seen.add(String(i.key))).map((i)=>clean({
        key: String(i.key),
        size: txt(i.size, 8)
      }));
    const pick = time(a.pickup_time);
    const prefill = clean({
      kind,
      branch: bid,
      start,
      end,
      items: items.length ? items : undefined,
      pickup_time: pick && /:00$/.test(pick) ? pick : undefined,
      ...contact(a)
    });
    q.set('ai', '1');
    return {
      url: siteUrl(L, `/pujceni-obleceni?${q}`),
      kind,
      prefill,
      instruction: `NEPIŠ URL — systém přidá tlačítko. Řekni, že se otevře stránka Půjčení oblečení s předvyplněnou objednávkou. ${CHECK} Doklad totožnosti nahraje až po platbě (řidičák není potřeba).`
    };
  }
  const moto = typeof a.moto_id === 'string' && UUID.test(a.moto_id) ? a.moto_id.toLowerCase() : undefined;
  const bid = typeof a.branch_id === 'string' && UUID.test(a.branch_id) ? a.branch_id.toLowerCase() : undefined;
  if (moto) q.set('moto', moto);
  else if (bid) q.set('pobocka', bid);
  if (start) {
    q.set('start', start);
    q.set('end', end);
  }
  const delivery = txt(a.delivery_address, 300);
  const retAddr = txt(a.return_address, 300);
  if (delivery) q.set('delivery', '1');
  const dob = date(a.date_of_birth);
  const prefill = clean({
    kind,
    moto,
    start,
    end,
    pickup_time: time(a.pickup_time),
    return_time: time(a.return_time),
    delivery,
    return_address: retAddr,
    return_same: delivery && !retAddr ? flag(a.return_same_as_delivery) : undefined,
    own_gear: flag(a.own_gear),
    passenger_gear: flag(a.passenger_gear),
    boots_rider: flag(a.boots_rider),
    boots_passenger: flag(a.boots_passenger),
    trailer: flag(a.trailer),
    rider_sizes: sizeMap(a.rider_sizes),
    passenger_sizes: sizeMap(a.passenger_sizes),
    dob,
    ...contact(a)
  });
  q.set('ai', '1');
  return {
    url: siteUrl(L, `/rezervace?${q}`),
    kind,
    prefill,
    instruction: `NEPIŠ URL — systém přidá tlačítko. Řekni, že se otevře rezervační formulář s předvyplněnými údaji. ${CHECK} Cenu přistavení formulář spočítá podle adresy. Heslo si zvolí ve formuláři; doklady nahraje až po platbě.`
  };
}
