// ===== ai-public-agent/chat-create-moto.ts =====
// Založení rezervace MOTORKY přímo v chatu (`create_booking_request`). Běží JEN se zapnutým vypínačem
// `ai_chat_booking_moto` (Velín → CMS → Feature flags; chybí / vypnuto = chat rezervaci nezakládá a posílá
// předvyplněný formulář). Stejná cesta jako webový formulář: RPC `create_web_booking`, pojistky booking-guard.ts.
// deno-lint-ignore-file no-explicit-any
import { normLang, siteUrl } from '../_shared/agent-knowledge/site-url.ts'
import { subscriberDeliveryAfterCreate } from '../_shared/subscription/public-info.ts'
import { bookingRefusal, buildDiscounts, DELIVERY_NOT_IN_CHAT, normalizeExtras, pickupLeadError } from './booking-guard.ts'

type Sb = any
export type CreateEnv = { url: string; key: string }

export async function createMotoBooking(sb: Sb, args: Record<string, unknown>, lang: string, env: CreateEnv): Promise<unknown> {
  const a = args as Record<string, string>
  // Sanity: dnešní datum nebo budoucnost
  const today = new Date(); today.setHours(0,0,0,0)
  const start = new Date(a.start_date)
  if (isNaN(start.getTime()) || start < today) {
    return { error: 'Neplatné datum začátku — musí být dnes nebo později.' }
  }
  const startMs = start.getTime()
  const endMs = new Date(a.end_date).getTime()
  if (isNaN(endMs) || endMs < startMs) {
    return { error: 'Neplatné datum konce — musí být stejné nebo pozdější než začátek (YYYY-MM-DD).' }
  }
  // Min/max délka pronájmu z dat motorky — stejné vynucení jako v calculate_price.
  const rentalDays = Math.round((endMs - startMs) / 86_400_000) + 1
  const { data: motoLimits } = await sb.from('motorcycles')
    .select('min_rental_days, max_rental_days, branches!branch_id(type)').eq('id', a.moto_id).maybeSingle()
  // Parita s webem/appkou (zadání 2026-10-01 večer): čas vyzvednutí se volí
  // u všech poboček (řídí slevu za vyzvednutí od 12:00; samoobsluha ji vydá
  // až od 12:00), výchozí 10:00. Vrácení na samoobslužné pobočce bez času → 23:59.
  const ssBranch = ((motoLimits as Record<string, unknown> | null)?.branches as Record<string, unknown> | null)?.type === 'samoobslužná'
  const limMin = Number((motoLimits as Record<string, unknown>)?.min_rental_days || 0)
  const limMax = Number((motoLimits as Record<string, unknown>)?.max_rental_days || 0)
  if (limMin > 0 && rentalDays < limMin) {
    return { error: `Tato motorka má minimální délku pronájmu ${limMin} dní (požadováno ${rentalDays}). Rezervaci nevytvářím — nabídni delší termín nebo jinou motorku.` }
  }
  if (limMax > 0 && rentalDays > limMax) {
    return { error: `Tato motorka má maximální délku pronájmu ${limMax} dní (požadováno ${rentalDays}). Rezervaci nevytvářím — nabídni kratší termín nebo jinou motorku.` }
  }
  // Validate availability
  const { data: booked } = await sb.rpc('get_moto_booked_dates', { p_moto_id: a.moto_id })
  const bookedArr = Array.isArray(booked) ? booked : []
  for (const b of bookedArr as Array<Record<string, unknown>>) {
    if (b.status === 'cancelled' || b.status === 'completed' || b.status === 'rejected') continue
    const bs = new Date(String(b.start_date)).getTime()
    const be = new Date(String(b.end_date)).getTime()
    if (startMs <= be && endMs >= bs) {
      return { error: b.status === 'branch_closed' ? 'V tomto termínu má pobočka zavřeno. Vyber termín mimo zavírací období (get_branch_calendar).' : 'Termín je obsazený. Vyber jiný termín.' }
    }
  }
  const ax = args as Record<string, unknown>
  // Pojistky (booking-guard.ts): přistavení/vozík jen formulářem, cena výbavy ze serveru,
  // ověřený kód → p_discounts, předstih vyzvednutí jako web.
  if (a.delivery_address || a.return_address) return DELIVERY_NOT_IN_CHAT
  if (!a.pickup_time) return { error: 'Chybí čas vyzvednutí (HH:MM). Doptej se zákazníka — u obslužné pobočky nejdřív za 1 hodinu od teď.' }
  const branchType = String(((motoLimits as Record<string, unknown> | null)?.branches as Record<string, unknown> | null)?.type || '') || null
  const leadErr = pickupLeadError(a.start_date, a.pickup_time, branchType)
  if (leadErr) return { error: leadErr }
  const ex = await normalizeExtras(sb, ax.extras, rentalDays)
  if ('error' in ex) return { error: ex.error }
  const extrasArr = ex.extras
  const disc = await buildDiscounts(sb, a.promo_code)
  if ('error' in disc) return { error: disc.error }
  // Jazyk rezervace = jazyk, kterým zákazník PÍŠE (model ho předá v customer_language; jinak
  // serverový odhad z jeho zpráv). Řídí smlouvu, VOP, e-maily, SMS i platební stránku.
  const bookLang = normLang(ax.customer_language, normLang(lang))
  // Parita s webovým formulářem: VOP + GDPR jsou na webu povinné checkboxy. Tady je nahrazuje
  // výslovný souhlas zákazníka v chatu — bez obou rezervaci nevytvoříme (jinak by se do profilu
  // uložil defaultní „true" bez reálného souhlasu, viz mig. 20260523_create_web_booking_consents).
  const consentVop = ax.consent_vop === true || ax.consent_vop === 'true'
  const consentGdpr = ax.consent_gdpr === true || ax.consent_gdpr === 'true'
  if (!consentVop || !consentGdpr) {
    return { error: 'Chybí povinný souhlas. Nejdřív si od zákazníka vyžádej VÝSLOVNÝ souhlas s VOP (obchodní podmínky + smlouva) a se zpracováním osobních údajů (GDPR), pak zavolej znovu s consent_vop=true a consent_gdpr=true.' }
  }
  // Datum narození — na webu povinné pole. Vyžadujeme platný formát YYYY-MM-DD.
  const dob = String(a.date_of_birth || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || isNaN(new Date(dob).getTime())) {
    return { error: 'Chybí nebo je neplatné datum narození (očekávám YYYY-MM-DD). Doptej se zákazníka a zavolej znovu.' }
  }
  // consent_photo default true (potřebné k ověření dokladů), false jen při výslovném odmítnutí.
  const consentPhoto = !(ax.consent_photo === false || ax.consent_photo === 'false')
  const marketingConsent = ax.marketing_consent === true || ax.marketing_consent === 'true'
  const { data, error } = await sb.rpc('create_web_booking', {
    p_moto_id: a.moto_id,
    p_start_date: a.start_date,
    p_end_date: a.end_date,
    p_name: a.name,
    p_email: a.email,
    p_phone: a.phone,
    p_street: a.street || null,
    p_city: a.city || null,
    p_zip: a.zip || null,
    p_country: a.country || 'CZ',
    p_note: a.note || 'Rezervace z AI asistenta',
    p_pickup_time: a.pickup_time,
    p_delivery_address: a.delivery_address || null,
    p_return_address: a.return_address || null,
    p_extras: extrasArr,
    p_discount_amount: 0,
    p_discount_code: null,
    p_promo_code: null,
    p_voucher_id: null,
    p_discounts: disc.discounts,
    p_license_group: a.license_group || null,
    p_password: null,
    p_helmet_size: a.helmet_size || null,
    p_jacket_size: a.jacket_size || null,
    p_pants_size: a.pants_size || null,
    p_boots_size: a.boots_size || null,
    p_gloves_size: a.gloves_size || null,
    p_passenger_helmet_size: a.passenger_helmet_size || null,
    p_passenger_jacket_size: a.passenger_jacket_size || null,
    p_passenger_gloves_size: a.passenger_gloves_size || null,
    p_passenger_boots_size: a.passenger_boots_size || null,
    p_passenger_pants_size: a.passenger_pants_size || null,
    // Stejně jako web: přistavení + vrácení na stejné adrese = vrácení mimo pobočku.
    p_return_time: (ssBranch && !a.return_address && !a.delivery_address) ? '23:59' : (a.return_time || null),
    p_date_of_birth: dob,
    p_consent_vop: true,
    p_consent_gdpr: true,
    p_marketing_consent: marketingConsent,
    p_consent_photo: consentPhoto,
  })
  if (error) {
    return { error: `Rezervaci se nepodařilo vytvořit: ${error.message}` }
  }
  const result = data as Record<string, unknown>
  const refused = bookingRefusal(result)
  if (refused) return refused
  const bookingId = String(result?.booking_id || '')
  const userId = String(result?.user_id || '')
  let amount = Number(result?.amount || 0)
  // Předplatné (P11a 2.9): zákazník s aktivním předplatným → přistavení sazbou tarifu hned (cena v odpovědi = cena platby)
  const subDlv = await subscriberDeliveryAfterCreate(sb, bookingId)
  if (subDlv.applied && subDlv.total != null) amount = subDlv.total

  // Označ rezervaci jako vytvořenou přes AI agenta — Velín tak zobrazí
  // 🤖 AI badge vedle WEB. Sloupec `created_via_ai` přibyl 2026-05-02
  // (booking-source granularity per request od admina).
  try {
    if (bookingId) {
      await sb.from('bookings').update({ created_via_ai: true }).eq('id', bookingId)
      // i18n: ulož jazyk zákazníka do bookings.language → smlouva, VOP, maily/SMS/push
      // půjdou v jazyce, kterým s agentem mluvil (vč. 'uk'). RPC set_booking_language
      // obnovuje migrace 20261011_i18n_customer_language — do jejího nasazení vrací
      // PGRST202; chyba se loguje (dřív tiše polknutá → rezervace zůstávaly 'cs').
      try {
        const { error: langErr } = await sb.rpc('set_booking_language', { p_booking_id: bookingId, p_language: bookLang })
        if (langErr) console.warn('[create_booking_request] set_booking_language failed:', langErr.message)
        // Nový účet: jazyk i do profilu (zprávy mimo rezervaci). CHECK s 'uk' přidává táž migrace.
        if (result?.is_new_user && userId) {
          const { error: pErr } = await sb.from('profiles').update({ language: bookLang }).eq('id', userId)
          if (pErr) console.warn('[create_booking_request] profile language failed:', pErr.message)
        }
      } catch (e) { console.warn('[create_booking_request] language error:', (e as Error).message) }
    }
  } catch { /* non-blocking — feature degraduje gracefully na obyč WEB badge */ }

  // Skupina ŘP do profilu, pokud ji agent z konverzace zná (nepovinné — čísla
  // dokladů se v NOVÉM flow nesbírají v chatu, zákazník je doplní až po platbě).
  try {
    // jen NOVÝ účet — existujícímu zákazníkovi (přiřazení k účtu podle
    // e-mailu) chat skupinu ŘP nepřepisuje (2026-10-01)
    if (userId && a.license_group && result?.is_new_user) {
      await sb.from('profiles').update({ license_group: [a.license_group] }).eq('id', userId)
    }
  } catch { /* non-blocking */ }

  // Nastavit heslo zákazníka (pro správu rezervace a přihlášení do appky).
  // Selhání NEshazuje rezervaci, ale musí se propsat do odpovědi — dřív bylo tiché
  // a agent zákazníkovi tvrdil „heslo nastaveno", i když se neuložilo.
  let passwordSet = false
  try {
    if (a.password && bookingId) {
      const { data: pwData, error: pwErr } = await sb.rpc('set_web_booking_password', { p_booking_id: bookingId, p_password: a.password })
      // RPC vrací odmítnutí v datech ({error}) — např. account_exists: heslo
      // existujícího účtu jde změnit jen po přihlášení (2026-10-01)
      const pwRefused = (pwData as { error?: string } | null)?.error
      passwordSet = !pwErr && !pwRefused
      if (pwErr || pwRefused) console.warn('[create_booking_request] set_web_booking_password failed:', pwErr?.message || pwRefused)
    }
  } catch (e) { console.warn('[create_booking_request] set_web_booking_password error:', (e as Error).message) }
  const passwordNotice = passwordSet
    ? null
    : 'POZOR: heslo se NEPODAŘILO uložit. Zákazníkovi řekni, že pro přihlášení do správy rezervace / appky použije „Zapomenuté heslo" (obnovu přes e-mail) — netvrď mu, že heslo je nastavené.'

  // Platební metoda: "qr" = QR / bankovní převod (spustí edge fn qr-payment,
  // která přidělí VS, vystaví ZF a pošle zákazníkovi platební údaje + QR mailem),
  // jinak "card" = online kartou (resume URL → krok platby na webu). Doklady se
  // v OBOU případech doplňují až PO platbě přímo v rezervaci (žádný skener v chatu).
  const paymentMethod = String((a.payment_method || 'card')).toLowerCase() === 'qr' ? 'qr' : 'card'
  const langShort = bookLang

  if (paymentMethod === 'qr') {
    try {
      const qrRes = await fetch(`${env.url}/functions/v1/qr-payment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.key}`,
          apikey: env.key,
        },
        body: JSON.stringify({ booking_id: bookingId, locale: langShort }),
      })
      const qr = (await qrRes.json().catch(() => ({}))) as Record<string, unknown>
      if (qr?.success) {
        return {
          success: true,
          booking_id: bookingId,
          amount_kc: amount,
          is_new_user: !!result?.is_new_user,
          password_set: passwordSet,
          password_notice: passwordNotice,
          payment_method: 'qr',
          qr_payment: {
            account: qr.account,
            iban: qr.iban,
            bank: qr.bank,
            variable_symbol: qr.vs,
            amount_kc: qr.amount,
            due_hours: qr.due_hours || 4,
            invoice_number: qr.invoice_number || null,
            booking_number: qr.booking_number,
          },
          message: 'Rezervace vytvořena, platba QR / převodem je připravena. NEPIŠ žádnou URL. Tvoje odpověď: krátké shrnutí (motorka, termín, celková cena) + přehledně zopakuj platební údaje z pole qr_payment — číslo účtu, IBAN, variabilní symbol a částku. Řekni, že stejné údaje i QR kód dostal právě e-mailem (v příloze zálohová faktura) a že platbu je potřeba provést do lhůty z pole qr_payment.due_hours (hodin od volby QR / převodu), jinak se rezervace automaticky zruší a termín uvolní. Dodej, že platbu se SPRÁVNÝM variabilním symbolem systém spáruje a rezervaci potvrdí SÁM, obvykle do několika minut od připsání na náš účet (běžný mezibankovní převod podle banky déle), a potvrzení přijde e-mailem; ČÍSLA dokladů (OP/ŘP) a případný sken doplní až potom přímo v rezervaci na webu (Upravit rezervaci) nebo v appce — teď je řešit nemusí.',
        }
      }
      // QR selhalo → spadni na kartu (nechceme zákazníka nechat bez cesty k platbě)
      console.warn('[create_booking_request] qr-payment failed:', JSON.stringify(qr))
    } catch (e) {
      console.warn('[create_booking_request] qr-payment error:', (e as Error).message)
    }
  }

  // Karta (default nebo QR fallback): resume URL → krok platby na webu.
  // V NOVÉM flow zákazník nejdřív zaplatí a AŽ POTOM (samostatný krok) doplní
  // doklady (fotky OP/pas + ŘP líc i rub — bez nich kódy nepřijdou) — proto v chatu žádné doklady neřešíme.
  // Platební stránka v jazyce zákazníka (motogo24.cz je vždy česky → Stripe/QR/e-mail by šly česky).
  const paymentUrl = siteUrl(bookLang, `/rezervace?resume=${bookingId}`)
  return {
    success: true,
    booking_id: bookingId,
    amount_kc: amount,
    is_new_user: !!result?.is_new_user,
    password_set: passwordSet,
    password_notice: passwordNotice,
    payment_method: 'card',
    payment_url: paymentUrl,
    message: 'Rezervace vytvořena. NEPIŠ URL do textu — systém k tvé odpovědi automaticky doplní tlačítko "Pokračovat k platbě". Tvoje odpověď: krátké shrnutí (motorka, termín, celková cena) + věta "Rezervaci jsem vytvořil — klikni na tlačítko níže a otevře se zabezpečená platba kartou (Stripe). Po zaplacení tě systém navede na nahrání dokladů (fotky OP líc + rub nebo pasu a ŘP líc + rub — bez nich přístupové kódy nepřijdou); teď v chatu je řešit nemusíš. Potvrzení a přístupové údaje ti dorazí e-mailem."',
  }
}
