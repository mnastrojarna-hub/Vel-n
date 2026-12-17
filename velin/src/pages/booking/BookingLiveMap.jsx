import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import TrasyJizdaMapa from '../TrasyJizdaMapa'
import { trackQuality, fmtGap } from '../../lib/rideTrack'
import { rideRecState, rideCoreStats, rideAutoCloseHint, rentalHoldsRide, fmtSince } from '../../lib/rideStats'
import { RideStatTiles, RideAwaitBox, confirmRideEnd } from '../TrasyJizdaStav'
import { useMediaQuery } from '../../hooks/useIsMobile'
import { staffErr } from '../../lib/staffError'

// Detail rezervace → „Mapa a poloha": kde zákazník právě je a kudy dosud jel.
//
// Zdroj dat je RPC `admin_booking_live_ride` (SECURITY DEFINER, is_admin()):
// vrací poslední známou polohu z PRÁVĚ NAHRÁVANÉ jízdy k téhle rezervaci
// plus dosavadní stopu (prořídnutou na 1200 bodů, ať se netahá celý jsonb).
//
// Poloha chodí z appky po dávkách (nejpozději po ~90 s), takže „živá" =
// poslední fix mladší 15 minut. Když je starší, ukážeme kdy naposledy —
// nikdy netvrdíme, že zákazník je tam, kde byl před hodinou. Nová appka
// při stání (oběd, noc) nic neposílá — to je „Stojí od …" (poloha = kde
// motorka zastavila), ne „Záznam visí"; ten až podle pravidel rideRecState.
// Výpůjčku nové appky server tichem neuzavírá (jen jejím koncem), takže
// dokud rezervace běží, stojící motorka nikdy „nevisí" (ani po týdnu).
// Vrácená výpůjčka s jízdou pod 1 km „čeká na data z telefonu" (server ji
// drží 7 dní po vrácení kvůli bodům z telefonu bez internetu) — ukončení by
// ji smazalo, proto ne „visí" a „Ukončit" jen po varování (`confirmRideEnd`).
//
// user_rides NENÍ v supabase_realtime publikaci (a tahat celý `track`
// realtimem by ani nedávalo smysl), takže se dotazujeme pollingem.

const POLL_LIVE_MS = 20000 // nahrává se → obnovuj svižně
const POLL_IDLE_MS = 90000 // dojeté / nic neběží → jen občas

const fmtTime = (v) => v
  ? new Date(v).toLocaleString('cs-CZ', { dateStyle: 'medium', timeStyle: 'short' })
  : '—'

const REASONS = {
  no_app: {
    title: 'Zákazník nemá appku',
    hint: 'Trasa i poloha vznikají jen v mobilní aplikaci MotoGo24. Tenhle zákazník ji zatím nepoužil.',
  },
  app_idle: {
    title: 'Appku dlouho neotevřel',
    hint: 'Aplikace se neozvala přes dva týdny — buď ji smazal, nebo ji na téhle výpůjčce nepoužívá.',
  },
  no_location: {
    title: 'Poloha není zapnutá',
    hint: 'Appku má, ale záznam trasy neběží — buď nemá povolenou polohu, nebo si záznam v „Mých zážitcích" vypnul. Je to jeho volba, Velín ji nepřepíná.',
  },
}

export default function BookingLiveMap({ bookingId, booking }) {
  const [data, setData] = useState(null)
  const [err, setErr] = useState(null)
  const [loading, setLoading] = useState(true)
  const [closing, setClosing] = useState(false)
  // Operátor právě ukončil záznam a server jízdu zahodil (< 1 km). Bez tohohle
  // by se hned po jeho kliknutí ukázalo „Poloha není zapnutá — je to jeho
  // volba", což není pravda.
  const [justDiscarded, setJustDiscarded] = useState(false)
  const timerRef = useRef(null)
  // Telefon na šířku (nízký displej): mapa 420 px by byla vyšší než obrazovka a dotyk na ní stránku neposune
  const lowScreen = useMediaQuery('(max-width: 1023px) and (max-height: 520px)')

  const load = useCallback(async (silent) => {
    if (!silent) setLoading(true)
    try {
      const { data: res, error } = await supabase
        .rpc('admin_booking_live_ride', { p_booking_id: bookingId })
      if (error) throw error
      if (res && res.ok === false) throw new Error(
        res.error === 'forbidden'
          ? 'Na živou polohu nemáte oprávnění.'
          : `Načtení polohy selhalo: ${staffErr(res)}`)
      setData(res)
      setErr(null)
    } catch (e) {
      setErr(e.message || String(e))
    } finally {
      setLoading(false)
    }
  }, [bookingId])

  // Přepnutí na jinou rezervaci: nejdřív zahodit data té předchozí, jinak
  // operátor chvíli vidí polohu JINÉHO zákazníka pod novou hlavičkou.
  useEffect(() => { setData(null); setErr(null); setJustDiscarded(false); load(false) }, [load])

  // Polling — rychleji jen dokud se opravdu nahrává.
  useEffect(() => {
    const ms = data?.is_recording ? POLL_LIVE_MS : POLL_IDLE_MS
    clearInterval(timerRef.current)
    timerRef.current = setInterval(() => {
      // Skrytá záložka prohlížeče nepotřebuje obnovovat nic.
      if (document.visibilityState === 'hidden') return
      load(true)
    }, ms)
    return () => clearInterval(timerRef.current)
  }, [data?.is_recording, load])

  async function closeStuck() {
    if (!data?.ride_id) return
    setClosing(true)
    try {
      const { data: res, error } = await supabase
        .rpc('admin_finish_user_ride', { p_ride_id: data.ride_id })
      if (error) throw error
      if (res?.success === false) throw new Error(staffErr(res))
      // Jízda pod 1 km se uzavřením SMAŽE — operátor to musí vidět, jinak
      // klikne, dostane zelenou a záznam beze slova zmizí.
      if (res?.discarded) {
        setJustDiscarded(true)
        window.alert('Záznam ukončen. Jízda měla méně než 1 km ověřené trasy, '
          + 'takže byla podle pravidel smazána (parkování se do deníku neukládá).')
      }
      await load(true)
    } catch (e) {
      setErr(e.message || String(e))
    } finally {
      setClosing(false)
    }
  }

  const card = {
    background: '#fff', border: '1px solid #d4e8e0', padding: '14px 16px',
  }

  if (loading && !data) {
    return (
      <div className="rounded-card flex justify-center py-12" style={card}>
        <div className="animate-spin rounded-full h-7 w-7 border-t-2 border-brand-gd" />
      </div>
    )
  }

  if (err) {
    return (
      <div className="rounded-card" style={{ ...card, background: '#fef2f2', border: '1px solid #fecaca' }}>
        <p className="text-sm font-bold" style={{ color: '#dc2626' }}>{err}</p>
        <button onClick={() => load(false)} className="rounded-btn text-xs font-extrabold cursor-pointer mt-2 max-lg:min-h-[40px]"
          style={{ padding: '6px 12px', border: 'none', background: '#f1faf7', color: '#1a2e22' }}>
          Zkusit znovu
        </button>
      </div>
    )
  }

  // ── Zákazník polohu nesdílí ───────────────────────────────────────────
  if (!data?.has_ride) {
    const r = justDiscarded
      ? {
        title: 'Záznam ukončen a smazán',
        hint: 'Jízda měla méně než 1 km ověřené trasy, takže byla podle pravidel smazána. '
          + 'Jakmile zákazník znovu vyjede, záznam se rozjede sám a objeví se tady.',
      }
      : (REASONS[data?.reason] || REASONS.no_location)
    return (
      <div className="rounded-card" style={card}>
        <h3 className="font-extrabold text-base mb-1" style={{ color: '#0f1a14' }}>📍 {r.title}</h3>
        <p className="text-sm mb-3" style={{ color: '#4a6357' }}>{r.hint}</p>
        <p className="text-xs" style={{ color: '#6b8f7b' }}>
          Appka naposledy online: {fmtTime(data?.app_last_seen)}
          {' · '}stav rezervace: {data?.booking_status || booking?.status || '—'}
        </p>
        <button onClick={() => load(false)} className="rounded-btn text-xs font-extrabold cursor-pointer mt-3 max-lg:min-h-[40px]"
          style={{ padding: '6px 12px', border: 'none', background: '#f1faf7', color: '#1a2e22' }}>
          Obnovit
        </button>
      </div>
    )
  }

  const q = trackQuality(data, data.track, Number(data.points || 0))
  // Stáří fixu počítá server při každém dotazu — nepřepočítáváme ho v UI,
  // ať nehlásíme „před 2 s" pro bod, který je ve skutečnosti hodinu starý.
  const ageSec = Number(data.age_sec || 0)
  const isLive = !!data.is_live
  const recording = !!data.is_recording
  // Jízda k rezervaci = výpůjčka (RPC booking_id nevrací, pravidla „visí" ho potřebují).
  // RPC km zaokrouhluje na 0,1 → „1.0" může být 0,95 km (uzavření = smazání): radši opatrně.
  const ride = { ...data, booking_id: bookingId, distance_lt1: Number(data.distance_km || 0) < 1.05 }
  // Stav rezervace: RPC (čerstvý při každém dotazu) + vrácení/konec z detailu rezervace.
  const bk = {
    status: data.booking_status || booking?.status, booking_kind: booking?.booking_kind,
    returned_at: booking?.returned_at, end_date: booking?.end_date,
  }
  const rental = rentalHoldsRide(bk)
  const recState = rideRecState(ride, Date.now(), rental, bk)
  // „Visí" = pořád se tváří jako nahrávané, ale bez bodu déle, než dává smysl.
  const stuck = recState === 'stuck'
  // „Čeká na data" = vrácená výpůjčka pod 1 km, server čeká na body z telefonu bez internetu.
  const awaiting = recState === 'awaiting'
  // „Stojí" = nahrává se, ale motorka stojí (server `is_standing`, jinak 15+ min bez bodu).
  const standing = recording && !isLive && !stuck && !awaiting && (data.is_standing === true || recState === 'standing')
  const since = fmtSince(data.last_fix_at)

  const badge = (bg, color, text) => (
    <span className="text-[10px] max-lg:text-[11px] font-extrabold uppercase rounded-btn"
      style={{ padding: '3px 8px', background: bg, color }}>{text}</span>
  )

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-card" style={card}>
        <div className="flex items-center gap-2 flex-wrap mb-2">
          <h3 className="font-extrabold text-base" style={{ color: '#0f1a14' }}>
            📍 Poloha zákazníka
          </h3>
          {isLive && badge('#dcfce7', '#15803d', '● Živě')}
          {standing && badge('#e2e8f0', '#334155', `⏸ Stojí od ${since}`)}
          {stuck && badge('#fef3c7', '#b45309', `Poslední signál před ${fmtGap(ageSec)}`)}
          {awaiting && badge('#fef3c7', '#92400e', '⏳ Čeká na data z telefonu')}
          {!recording && badge('#f1f5f9', '#475569', 'Jízda dojetá')}
          {stuck && badge('#fee2e2', '#dc2626', 'Záznam visí')}
          <span className="ml-auto text-xs" style={{ color: '#6b8f7b' }}>
            aktualizace {recording ? 'každých 20 s' : 'každých 90 s'}
          </span>
        </div>

        <p className="text-sm mb-3" style={{ color: '#4a6357' }}>
          {isLive
            ? `Poslední GPS bod dorazil před ${fmtGap(ageSec)} (${fmtTime(data.last_fix_at)}). Appka posílá polohu po dávkách, takže menší zpoždění je normální.`
            : standing && data.pause_aware
              ? `Motorka stojí od ${since} — appka nahrává jen při jízdě; poloha je místo, kde zastavila. Při rozjezdu záznam pokračuje sám.`
              : awaiting
                ? `Motorka je vrácená. Záznam má na serveru zatím jen ${Number(data.distance_km || 0).toFixed(1)} km — telefon byl nejspíš bez internetu a zbytek jízdy pošle, až se připojí; server na něj čeká (viz níže). Značka ukazuje poslední známou polohu (${fmtTime(data.last_fix_at)}).`
              : standing
                ? `Záznam běží, poslední GPS bod je z ${fmtTime(data.last_fix_at)}. Motorka nejspíš stojí (starší appka při stání body neposílá), případně je telefon vypnutý nebo bez signálu — značka ukazuje, kde byl naposledy.`
                : recording
                  ? `Záznam pořád běží, ale poslední GPS bod je z ${fmtTime(data.last_fix_at)}. Zákazník má nejspíš vypnutý telefon nebo je bez signálu — značka na mapě ukazuje, kde byl naposledy.`
                  : `Jízda je ukončená (${fmtTime(data.ended_at)}). Na mapě je celá projetá trasa.`}
        </p>

        <TrasyJizdaMapa
          track={data.track || []}
          points={[]}
          live={{
            lat: data.lat, lng: data.lng, isLive, paused: standing,
            label: isLive
              ? 'Aktuální poloha zákazníka'
              : standing
                ? `Motorka stojí od ${since}`
                : `Naposledy viděn ${fmtTime(data.last_fix_at)}`,
          }}
          fitKey={data.ride_id}
          height={lowScreen ? 260 : 420}
        />
      </div>

      <div className="rounded-card" style={card}>
        {/* Telefon (< 640 px): dlaždice po dvou (při min. 150 px vycházel jen 1 sloupec) */}
        <RideStatTiles className="max-sm:!grid-cols-[repeat(auto-fit,minmax(130px,1fr))]" cells={[
          ...rideCoreStats(ride, { pauseCount: q.pauses }),
          ['🛰️', 'Bodů stopy', String(q.points)],
          ['🚦', 'Start jízdy', fmtTime(data.started_at)],
          ['🛵', 'Motorka', data.moto_name || '—'],
        ]} />

        {q.sparse && (
          <p className="text-xs mt-3 rounded-card" style={{
            background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', padding: '8px 10px',
          }}>
            ⚠️ Stopa je řídká ({q.points} bodů na {Number(data.distance_km || 0).toFixed(1)} km
            {q.gaps > 0 ? `, ${q.gaps}× výpadek signálu` : ''}). Úseky, kde appka
            polohu neposílala, jsou na mapě šedě přerušovaně — tudy zákazník
            nemusel jet. Nejčastější příčina: starší verze appky bez záznamu
            na pozadí, nebo vypnutá poloha během jízdy.
          </p>
        )}

        {stuck && (
          <div className="mt-3 rounded-card" style={{
            background: '#fef2f2', border: '1px solid #fecaca', padding: '8px 10px',
          }}>
            <p className="text-xs mb-2" style={{ color: '#991b1b' }}>
              Záznam se pořád tváří jako běžící, ale {fmtGap(ageSec)} nepřišel
              žádný GPS bod. Dokud visí, nemůže zákazníkovi vzniknout další
              jízda. (Server ho uklidí sám {rideAutoCloseHint(ride, rental, bk)} — tímhle to jde hned.)
            </p>
            <button onClick={() => { if (confirmRideEnd(ride, 'stuck')) closeStuck() }} disabled={closing}
              className="rounded-btn text-xs font-extrabold cursor-pointer max-lg:min-h-[40px]"
              style={{
                padding: '6px 12px', border: 'none', background: '#dc2626',
                color: '#fff', opacity: closing ? .6 : 1,
              }}>
              {closing ? 'Ukončuji…' : 'Ukončit záznam'}
            </button>
          </div>
        )}

        {awaiting && (
          <div className="mt-3">
            <RideAwaitBox ride={ride} booking={bk} closing={closing} onEnd={closeStuck} />
          </div>
        )}

        <p className="text-xs mt-3" style={{ color: '#6b8f7b' }}>
          Trasa je zákazníkův soukromý zápisník — ve Velíně ji vidíte kvůli
          provozu výpůjčky. Detail a moderace: <a href="/trasy?tab=rides"
            style={{ color: '#1a8a18', fontWeight: 700 }}>Trasy → Jízdy zákazníků</a>.
        </p>
      </div>
    </div>
  )
}
