// submit-handover-protocol — uloží předávací protokol pro samoobslužnou pobočku.
//
// mode='customer' : zákazník podepsal v appce (vlastní JWT; service_role/admin projde také).
// mode='kiosk'    : zákazník podepsal prstem na displeji pobočky — request nese jen anon
//                   apikey, auth = device_id + device_token (RPC kiosk_device_branch) a
//                   rezervace musí mít na téže pobočce VYDANÝ kód k motorce.
// mode='kiosk_prefill' / kiosk u přistavení ze samoobsluhy: jen předvyplnění (prefill.ts, P13 C7) → {success, prefilled:true}.
// mode='auto'     : ZRUŠENO 2026-09-25 (automatické vyplnění po 1 h) → 403.
// Výpůjčka JEN výbavy (booking_kind='gear', 2026-10-23): identita kiosku = vydaný kód ŠATNY, pobočka
// z bookings.branch_id, bez km/motorky, vlastní dokument a e-mail — gear-only.ts, html-gear.ts.
//
// Tok: auth → rezervace → idempotence (already_filled) → stav (wrong_status/too_early;
// too_early i před `release_at` — sleva za vyzvednutí od 12:00, odpověď nese release_at)
// → propis výbavy do bookings (změněná velikost; NEpřevzatá položka = odebrání z rezervace,
// sloupec → NULL; z kiosku i výbava převzatá NAVÍC — `gear_add`; ceny/booking_extras beze změny;
// jen velikost v rozsahu samoobsluhy — dospělá helma S–3XL, bunda/kalhoty/rukavice max. 4XL, gear.ts)
// → HTML → PDF přes render-pdf (fallback HTML)
// → bucket `documents` → ATOMICKÝ CLAIM handover_protocol_filled_at (UPDATE … WHERE
// filled_at IS NULL; 0 řádků = podepsáno souběžně jinde → already_filled + úklid souboru)
// → generated_documents (sync trigger → `documents`, appka) → stav km do bookings.mileage_start
// (km vyplňuje systém — _handover_pickup_km, u kiosku hodnota jednotky; form.mileage
// z appky se ignoruje) → e-mail (best-effort). Soubor se ukládá PŘED claimem: claim spouští
// trg_handover_signed_notify_kiosk (kiosk otevře kóji) — po něm zbývá jen INSERT řádku;
// když selže, claim se vrátí (jen ten náš), sirotek v bucketu se smaže a vrací se 500.
//
// Odpověď stabilně {success, already_filled?, doc_id?, email_sent?, error?}:
// 4xx = trvalá chyba (kiosk už neopakuje), 5xx/síť = dočasná (kiosk opakuje z fronty).
// Kiosk mapuje 404 jako dočasné („edge nenasazená“) → chybějící rezervace vrací 410.
import { prefillPayload, wantsPrefill, writePrefill } from './prefill.ts';
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { authClassify } from '../_shared/auth.ts';
import { loadCompany } from '../_shared/company.ts';
import { buildHtml, normalizeMotoEquipment } from './html.ts';
import { makeTr, resolveProtocolLang } from './i18n.ts';
import { bookingGearItems, normalizeAccessories, resolveGearUpdates } from './gear.ts';
import { buildGearHtml } from './html-gear.ts';
import { BASE_MAIL_SLUG, GEAR_MAIL_SLUG, gearKioskChecks, gearMailVars, isGearBooking, keepLastGearItem, kioskIdentityCodeType, loadGearAllowedSizes, loadGearBranch, sendProtocolMail, syncGearLines } from './gear-only.ts';
import { CORS, fail, fmtDate, json, parseSignedAt, positiveKm, pragueDay, removeDocument, resolvePickupKm, SIG_MAX_APP, SIG_MAX_KIOSK, SIG_RE, signatureBytes, storeDocument, UUID_RE } from './util.ts';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = (Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) ?? '';
// Stavy, ve kterých lze podepsat. Kiosk navíc `completed`: podpis pořízený na
// displeji během výpadku sítě dorazí z trvalé fronty třeba až po nočním
// auto_complete_expired_bookings (deaktivuje kódy) — 4xx by ho na jednotce trvale
// zahodil (§0: podpis se NIKDY neztratí). Dokument je datován kioskovým signed_at.
const OK_STATUS_APP = [
  'reserved',
  'active'
];
const OK_STATUS_KIOSK = [
  ...OK_STATUS_APP,
  'completed'
];
// Tolerance posunu hodin jednotky u hradla „výdej až od 12:00“ (kiosk ho vynucuje sám).
const KIOSK_CLOCK_SKEW_MS = 5 * 60_000;
serve(async (req)=>{
  if (req.method === 'OPTIONS') return new Response('ok', {
    headers: CORS
  });
  if (req.method !== 'POST') return fail('method_not_allowed', 405);
  const admin = createClient(SUPABASE_URL, SERVICE_KEY);
  try {
    const body = await req.json().catch(()=>null);
    if (!body || typeof body !== 'object') return fail('bad_request', 400);
    const bookingId = String(body.booking_id || '');
    const modeRaw = String(body.mode || 'customer');
    if (!bookingId) return fail('missing_booking_id', 400);
    if (modeRaw === 'auto') return fail('forbidden', 403, {
      reason: 'auto_mode_removed'
    });
    // `kiosk_prefill` (P13 C7) = kiosk; uloží se jen předvyplnění, když jde o přistavení ze samoobsluhy (prefill.ts)
    const mode = modeRaw === 'kiosk' || modeRaw === 'kiosk_prefill' ? 'kiosk' : 'customer';
    const now = new Date();
    // ── Auth ───────────────────────────────────────────────────────────────
    // Kiosk se vyhodnocuje PŘED kontrolou JWT — request nese jen anon apikey.
    let deviceId = '';
    let branchId = '';
    let who = {
      kind: 'none'
    };
    if (mode === 'kiosk') {
      deviceId = String(body.device_id || '');
      const token = String(body.device_token || '');
      if (!UUID_RE.test(deviceId) || !UUID_RE.test(token)) return fail('unauthorized', 401);
      const { data: br, error: aErr } = await admin.rpc('kiosk_device_branch', {
        p_device_id: deviceId,
        p_device_token: token,
        p_touch: false
      });
      if (aErr) return fail('auth_error', 500, {
        detail: aErr.message
      });
      if (!br) return fail('unauthorized', 401);
      branchId = String(br);
    } else {
      who = await authClassify(req);
      if (who.kind === 'none') return fail('unauthenticated', 401);
    }
    // ── Rezervace + vozidlo + pobočka (service role, obejde RLS) ───────────
    const { data: booking, error: bErr } = await admin.from('bookings').select('*, motorcycles!moto_id(model, spz, vin, mileage, tracking_unit, branch_id, license_required, branches(type))').eq('id', bookingId).maybeSingle();
    if (bErr) return fail('db_error', 500, {
      detail: bErr.message
    });
    // Kiosk: smazaná rezervace (úklid testů, Velín) = TRVALÁ chyba → 410; 404 by
    // jednotka brala jako dočasné a položku posílala z fronty každých 30 s navěky.
    if (!booking) return fail('not_found', mode === 'kiosk' ? 410 : 404);
    const moto = booking.motorcycles || {};
    if (mode === 'customer' && who.kind === 'user' && booking.user_id !== who.userId) return fail('forbidden', 403);
    // Idempotence — podepsáno (kdekoli) = hotovo. U kiosku PŘED kontrolou kódu: položka
    // z fronty po výpadku sítě nesmí skončit „forbidden" jen proto, že kód mezitím zanikl.
    if (booking.handover_protocol_filled_at) return json({
      success: true,
      already_filled: true
    });
    // Výpůjčka JEN výbavy (2026-10-23): pobočka z bookings.branch_id, identita kódem šatny, bez motorky (gear-only.ts).
    const gear = isGearBooking(booking);
    const gearBranch = gear ? await loadGearBranch(admin, booking.branch_id) : null;
    if (mode === 'kiosk') {
      // Kiosk smí podepsat jen rezervaci, které pobočka zařízení VYDALA kód k motorce (gear: kód šatny).
      // Bez `is_active`: kód mohl mezitím zaniknout (regenerace, completed) — podpis
      // z fronty musí projít; vydání (sent_to_customer) je identita, ne platnost.
      const { data: code, error: cErr } = await admin.from('branch_door_codes').select('id').eq('booking_id', bookingId).eq('code_type', kioskIdentityCodeType(gear)).eq('branch_id', branchId).eq('sent_to_customer', true).limit(1).maybeSingle();
      if (cErr) return fail('auth_error', 500, {
        detail: cErr.message
      });
      if (!code) return fail('forbidden', 403);
    }
    const okStatus = mode === 'kiosk' ? OK_STATUS_KIOSK : OK_STATUS_APP;
    if (!okStatus.includes(String(booking.status))) return fail('wrong_status', 400, {
      status: booking.status
    });
    const branchType = gear ? gearBranch?.type : (moto.branches || {}).type;
    if (branchType !== 'samoobslužná') return fail('not_self_service', 400);
    // Appka: ne dřív než v den převzetí (kiosk protokol ukáže jen s platným kódem).
    if (mode === 'customer' && !booking.handover_protocol_started_at && pragueDay(new Date(booking.start_date)) > pragueDay(now)) {
      return fail('too_early', 400);
    }
    // Sleva za vyzvednutí od 12:00 (2026-10-01h): kiosk takovou rezervaci vydá
    // až od 12:00 Prahy v den začátku → ani protokol nejde podepsat dřív
    // (zdroj pravdy `_kiosk_release_at`, stejně jako get_handover_protocol_state).
    // Kiosk se NEodmítá: hradlo vynucuje sám a podpis z jeho fronty dokládá
    // předání, které už proběhlo — 4xx by ho trvale zahodil (§0); jen log.
    // Chyba RPC (např. SQL ještě nenasazené) = bez hradla, jen log.
    const { data: relRaw, error: relErr } = await admin.rpc('_kiosk_release_at', {
      p_booking_id: bookingId
    });
    if (relErr) console.warn('[handover] _kiosk_release_at:', relErr.message);
    const releaseAt = !relErr && relRaw ? new Date(String(relRaw)) : null;
    if (releaseAt && !Number.isNaN(releaseAt.getTime())) {
      if (mode === 'kiosk') {
        if (parseSignedAt(body.signed_at, now).getTime() + KIOSK_CLOCK_SKEW_MS < releaseAt.getTime()) {
          console.warn('[handover] kiosk signature before release_at', bookingId, body.signed_at);
          try {
            await admin.from('debug_log').insert({
              source: 'submit-handover-protocol',
              action: 'handover_kiosk_before_release',
              status: 'warning',
              request_data: {
                booking_id: bookingId,
                signed_at: body.signed_at ?? null,
                release_at: releaseAt.toISOString()
              }
            });
          } catch  {}
        }
      } else if (now.getTime() < releaseAt.getTime()) {
        return fail('too_early', 400, {
          release_at: releaseAt.toISOString()
        });
      }
    }
    // ── Podpis (limit = dekódované bajty PNG, stejně jako kiosk) ───────────
    const signature = typeof body.signature === 'string' ? body.signature.trim() : '';
    const prefill = mode === 'kiosk' && await wantsPrefill(admin, booking, gear);
    if (prefill && booking.handover_prefilled_at) return json({
      success: true,
      already_filled: true,
      prefilled: true
    });
    if (!signature && !prefill) return fail('missing_signature', 400);
    if (signatureBytes(signature) > (mode === 'kiosk' ? SIG_MAX_KIOSK : SIG_MAX_APP)) return fail('signature_too_large', 413);
    if (signature && !SIG_RE.test(signature)) return fail('invalid_signature', 400);
    const signer = mode === 'kiosk' ? {
      by: 'kiosk',
      deviceId,
      signedAt: parseSignedAt(body.signed_at, now)
    } : {
      by: 'app',
      signedAt: now
    };
    // ── Formulář (kiosk: chybějící části doplní edge) ──────────────────────
    const form = body.form && typeof body.form === 'object' ? {
      ...body.form
    } : {};
    let accessories = normalizeAccessories(form.accessories, mode === 'kiosk');
    // Výbava motorky (2026-09-28): kiosk i appka (zrcadlo kiosku) ji posílají
    // (předem zaškrtnutá, zákazník odškrtne chybějící); starší build JEDNOTKY bez
    // pole → vše předáno, starší build APPKY bez pole → sekce v dokumentu není.
    // Při poslané skupině html.ts vynechá kotoučový zámek a reflexní prvky ze
    // „Doplňkového vybavení" (jsou ve skupině — dokument se nezdvojí ani neodporuje).
    const motoEquipment = gear ? null : normalizeMotoEquipment(form.moto_equipment, mode === 'kiosk' ? true : null);
    if (motoEquipment) form.moto_equipment = motoEquipment;
    else delete form.moto_equipment;
    if (mode === 'kiosk') {
      if (!Array.isArray(form.accessories)) accessories = bookingGearItems(booking);
      form.checks = gear ? gearKioskChecks(form.checks) : {
        clean: true,
        docs: true,
        keys: true,
        instructed: true,
        gear: accessories.some((a)=>a.checked),
        ...form.checks && typeof form.checks === 'object' ? form.checks : {}
      };
      if (!form.damage || typeof form.damage !== 'object') form.damage = {
        checked: false,
        desc: ''
      };
      if (typeof form.notes !== 'string') form.notes = '';
    }
    form.accessories = accessories // stejná reference: resolveGearUpdates níže položky mutuje (`removed`) → buildHtml je vidí
    ;
    // Odebrání nepřevzaté položky z rezervace jen od klienta, který sémantiku zná (opt-in):
    // kiosk ≥ 1.2.4 (starší jednotky posílají vždy checked:true), appka s `form.gear_remove: true`
    // (starší buildy appky mají checkbox bez vysvětlení → jejich ☐ zůstává jen v dokumentu jako dřív).
    const allowRemove = mode === 'kiosk' || form.gear_remove === true;
    // Výbava převzatá NAVÍC (2026-10-05): jen kiosk ≥ 1.2.5 (`form.gear_add`) a jen rezervace s přístupem do šatny
    // (výbava už vyzvednutá, nebo vydaný kód šatny) — u rezervace bez šatny by přidání velikosti vydalo nový kód
    // šatny uprostřed převzetí (trg_sync_locker_code). Chyba dotazu = bez přidání (dokument ji ukáže jako „navíc“).
    let allowAdd = false;
    // gear: kus navíc se nepřidává (každý kus výpůjčky je placený) — v dokumentu jen „(navíc)“
    if (!gear && mode === 'kiosk' && form.gear_add === true && accessories.some((a)=>a.checked && a.field && !String(booking[a.field] ?? '').trim())) {
      if (booking.gear_collected_at) allowAdd = true;
      else {
        try {
          // jen AKTIVNÍ kód šatny této pobočky — zadržený/deaktivovaný kód by přidáním velikosti znovu ožil
          // (trg_sync_locker_code: kód + zpráva + e-mail uprostřed převzetí)
          const { data: acc } = await admin.from('branch_door_codes').select('id').eq('booking_id', bookingId).eq('code_type', 'accessories').eq('sent_to_customer', true).eq('is_active', true).eq('branch_id', branchId).limit(1).maybeSingle();
          allowAdd = !!acc;
        } catch (_) {
          allowAdd = false;
        }
      }
    }
    // ── Stav km při předání = VŽDY systém (zadání majitele 2026-09-29) ─────
    // Zákazník km nezadává: platí poslední stav z vrácení předchozím zákazníkem
    // (kiosk), z přesunu ve Velínu nebo z korekce. Appka: form.mileage se IGNORUJE
    // (4.0.7/4.0.8 mají ještě volné pole) → vždy DB _handover_pickup_km. Kiosk:
    // hodnota jednotky, je-li to kladné celé číslo — v její offline frontě může
    // ještě čekat neodeslaný stav vrácení předchozího zákazníka (a vrácení téže
    // rezervace může dorazit dřív než podpis převzetí); jinak totéž RPC.
    // gear: bez motorky → bez km (RPC se nevolá, mileage_start se nemění)
    let pickupKm = !gear && mode === 'kiosk' ? positiveKm(form.mileage) : null;
    if (pickupKm == null && !gear) pickupKm = await resolvePickupKm(admin, bookingId, moto.mileage);
    const mileageUnit = moto.tracking_unit === 'mh' ? 'mh' : 'km';
    form.mileage = pickupKm != null ? String(pickupKm) : '';
    form.mileage_unit = mileageUnit;
    // ── Jazyk dokumentu (audit EDGE-DOC-10): cs = jen česky, jinak dvojjazyčně (i18n.ts) ──
    const docLang = await resolveProtocolLang(admin, body.lang ?? form.lang, booking.user_id, bookingId);
    delete form.lang;
    // ── Zákazník ───────────────────────────────────────────────────────────
    let customer = {};
    if (booking.user_id) {
      const { data: prof } = await admin.from('profiles').select('id, full_name, email').eq('id', booking.user_id).maybeSingle();
      if (prof) customer = prof;
    }
    const bn = String(bookingId).slice(-8).toUpperCase();
    const vars = {
      booking_number: bn,
      today: now.toLocaleDateString('cs-CZ', {
        timeZone: 'Europe/Prague'
      }),
      company_name: (await loadCompany(admin)).name,
      customer_name: customer.full_name || customer.email || '—',
      moto_model: moto.model || '—',
      moto_spz: moto.spz || '',
      moto_vin: moto.vin || '',
      rental_period: `${fmtDate(booking.start_date)} — ${fmtDate(booking.end_date)}`,
      // 00:01 = stará samoobsluha „bez času“ → řádek se nevypíše
      pickup_time: booking.pickup_time && !String(booking.pickup_time).startsWith('00:01') ? `${fmtDate(booking.start_date)} ${String(booking.pickup_time).slice(0, 5)}` : ''
    };
    // ── Výbava → bookings (PŘED claimem; vlastní záznam historie, trigger
    // track_booking_content_changes pak vlastní „system“ záznam nepřidá): změněná
    // velikost převzaté položky; NEpřevzatá položka = odebrání z rezervace (NULL,
    // `removed` pro dokument). Ceny / booking_extras se NEMĚNÍ (rozhodnutí majitele
    // čeká — vratku řeší Velín ručně).
    try {
      const res = await resolveGearUpdates(admin, booking, accessories, allowRemove, allowAdd, mode === 'kiosk' && form.gear_add === true, gear ? await loadGearAllowedSizes(admin) : undefined);
      // gear: poslední kus se neodebírá; změněná velikost i do gear_lines (doklady)
      const keptAll = gear ? keepLastGearItem(booking, res, accessories) : [];
      if (keptAll.length) console.warn('[handover] gear: last item kept', bookingId, keptAll);
      const { updates, changes } = res;
      const gearLines = gear ? syncGearLines(booking.gear_lines, updates) : null;
      if (Object.keys(updates).length) {
        const entry = {
          at: now.toISOString(),
          auto: true,
          source: 'protocol',
          signed_by: signer.by,
          ...deviceId ? {
            device_id: deviceId
          } : {},
          gear_changes: changes
        };
        const hist = Array.isArray(booking.modification_history) ? booking.modification_history : [];
        const { error: uErr } = await admin.from('bookings').update({
          ...updates,
          ...gearLines ? {
            gear_lines: gearLines
          } : {},
          modification_history: [
            ...hist,
            entry
          ]
        }).eq('id', bookingId).is('handover_protocol_filled_at', null);
        if (uErr) throw uErr;
      }
    } catch (e) {
      for (const a of accessories)delete a.removed;
      const msg = e?.message ?? String(e);
      console.warn('[handover] gear update failed', bookingId, msg);
      try {
        await admin.from('debug_log').insert({
          source: 'submit-handover-protocol',
          action: 'handover_gear_update_failed',
          status: 'error',
          error_message: msg,
          request_data: {
            booking_id: bookingId,
            signed_by: signer.by,
            allow_remove: allowRemove,
            allow_add: allowAdd,
            accessories: accessories.map(({ field, checked, size })=>({
                field,
                checked,
                size
              }))
          }
        });
      } catch  {}
    }
    // ── Předvyplnění (přistavení ze samoobsluhy): jen bookings.handover_prefill, podpis proběhne ve Velínu ──
    if (prefill) {
      const w = await writePrefill(admin, bookingId, prefillPayload(form, pickupKm, signer.signedAt, deviceId), now.toISOString());
      if ('error' in w) return fail('prefill_failed', 500, {
        detail: w.error
      });
      return json(w.state === 'prefilled' ? {
        success: true,
        prefilled: true
      } : {
        success: true,
        already_filled: true
      });
    }
    // ── Dokument do bucketu PŘED claimem (viz hlavička) ────────────────────
    const html = gear ? buildGearHtml(vars, form, signature, signer, docLang, {
      branch: [
        gearBranch?.name,
        gearBranch?.address,
        gearBranch?.city
      ].filter(Boolean).join(', ')
    }) : buildHtml(vars, form, signature, signer, docLang);
    const docId = crypto.randomUUID();
    let pdfPath = '';
    try {
      pdfPath = await storeDocument(admin, bookingId, docId, html);
    } catch (e) {
      return fail('storage_failed', 500, {
        detail: e.message
      });
    }
    // ── ATOMICKÝ CLAIM ─────────────────────────────────────────────────────
    const claimedAt = now.toISOString();
    const { data: claimed, error: clErr } = await admin.from('bookings').update({
      handover_protocol_filled_at: claimedAt,
      handover_protocol_autofilled: false
    }).eq('id', bookingId).is('handover_protocol_filled_at', null).select('id');
    if (clErr) {
      await removeDocument(admin, pdfPath);
      return fail('claim_failed', 500, {
        detail: clErr.message
      });
    }
    if (!claimed?.length) {
      await removeDocument(admin, pdfPath);
      return json({
        success: true,
        already_filled: true
      });
    }
    // ── Řádek dokumentu (sync trigger → `documents`, appka) ────────────────
    const filled = {
      ...vars,
      _signed_html: html,
      _doc_name: 'Předávací protokol (elektronický)',
      _doc_type: 'handover_protocol',
      _lang: docLang,
      _electronic: true,
      _autofilled: false,
      _self_service: true,
      _signed_at: signer.signedAt.toISOString(),
      _signed_by: signer.by,
      ...deviceId ? {
        _device_id: deviceId
      } : {},
      _mileage: pickupKm,
      _mileage_unit: mileageUnit,
      ...gear ? {
        _gear_only: true
      } : {}
    };
    const { error: gErr } = await admin.from('generated_documents').insert({
      id: docId,
      template_id: null,
      booking_id: bookingId,
      customer_id: booking.user_id,
      filled_data: filled,
      pdf_path: pdfPath
    });
    if (gErr) {
      await removeDocument(admin, pdfPath);
      // Pojistka generated_documents_handover_once: protokol už existuje (jiný podpis) → claim platí, hotovo.
      if (gErr.code === '23505') return json({
        success: true,
        already_filled: true
      });
      // Vrátit JEN náš claim (podpis se neztratí — klient zopakuje).
      try {
        await admin.from('bookings').update({
          handover_protocol_filled_at: null
        }).eq('id', bookingId).eq('handover_protocol_filled_at', claimedAt);
      } catch (_) {}
      return fail('insert_failed', 500, {
        detail: gErr.message
      });
    }
    // Systémový stav km z protokolu (pickupKm výše) → bookings.mileage_start (trigger
    // trg_booking_mileage_to_moto bumpne motorcycles.mileage = GREATEST). Jen když
    // roste; best-effort.
    try {
      if (pickupKm != null && (!booking.mileage_start || pickupKm > Number(booking.mileage_start))) {
        await admin.from('bookings').update({
          mileage_start: pickupKm
        }).eq('id', bookingId);
      }
    } catch (_) {}
    // Protokol zákazníkovi e-mailem (best-effort; v appce ho má přes sync do `documents`).
    let emailSent = false;
    const custEmail = customer.email || '';
    if (custEmail && gear) {
      // Výpůjčka výbavy: vlastní šablona, chybí-li (404) → základní šablona protokolu (gear-only.ts).
      try {
        const gearDoc = docLang === 'cs' ? 'Předávací protokol — výbava' : `${makeTr(docLang).plain('gr_title')} / Předávací protokol — výbava`;
        emailSent = await sendProtocolMail(`${SUPABASE_URL}/functions/v1/send-email`, SERVICE_KEY, {
          to: custEmail,
          template_slug: GEAR_MAIL_SLUG,
          template_vars: gearMailVars(booking, accessories, gearBranch, docLang, {
            customer_name: vars.customer_name,
            booking_number: bn,
            doc_name: gearDoc
          }),
          language: docLang,
          customer_id: booking.user_id || null,
          booking_id: bookingId,
          attachment_paths: [
            {
              filename: `Predavaci_protokol_${bn}.${pdfPath.endsWith('.html') ? 'html' : 'pdf'}`,
              path: pdfPath
            }
          ]
        }, BASE_MAIL_SLUG);
      } catch (_) {}
    } else if (custEmail) {
      try {
        const filename = `Predavaci_protokol_${bn}.${pdfPath.endsWith('.html') ? 'html' : 'pdf'}`;
        const er = await fetch(`${SUPABASE_URL}/functions/v1/send-email`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${SERVICE_KEY}`
          },
          body: JSON.stringify({
            to: custEmail,
            template_slug: 'handover_protocol_sent',
            template_vars: {
              customer_name: vars.customer_name,
              moto: `${vars.moto_model}${vars.moto_spz ? ` (${vars.moto_spz})` : ''}`,
              moto_model: vars.moto_model,
              rental_period: vars.rental_period,
              booking_number: bn,
              doc_name: docLang === 'cs' ? 'Předávací protokol' : `${makeTr(docLang).plain('title')} / Předávací protokol`
            },
            language: docLang,
            customer_id: booking.user_id || null,
            booking_id: bookingId,
            attachment_paths: [
              {
                filename,
                path: pdfPath
              }
            ]
          })
        });
        const ej = await er.json().catch(()=>null);
        emailSent = !!(er.ok && ej && ej.success !== false);
      } catch (_) {}
    }
    return json({
      success: true,
      already_filled: false,
      doc_id: docId,
      email_sent: emailSent
    });
  } catch (e) {
    return fail('internal', 500, {
      detail: e.message
    });
  }
});
