import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import Card from '../../components/ui/Card'
import { CRYPTO_FLAGS } from './featureFlagsCrypto'
import { PAYMENT_FLAGS } from './featureFlagsPayments'
import { SUBSCRIPTION_FLAGS } from './featureFlagsSubscription'
import { purgeWebCache } from '../../lib/webCache'
import { Loading, LoadError } from '../../components/ui/States'
import { Note } from '../finance/financeUi'
import { ask } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'

// Známé přepínače — co reálně řídí + co znamená zapnuto/vypnuto.
// Klíč = `feature_flags.key` v DB. Pokud flag v DB tento metadata nemá,
// zobrazí se jako „neznámý" (řídí ho vývojář v kódu).
const KNOWN_FLAGS = {
  inventory_v2: {
    title: 'Sklad výbavy v2 (živá dostupnost)',
    controls: 'Rezervační formulář na webu (motogo24.cz), krok 5 — výběr výbavy.',
    on: 'Web při výběru helmy/bundy/bot/rukavic kontroluje SKUTEČNÝ počet kusů na pobočce a souběžné rezervace (RPC get_accessory_availability) — vyprodané velikosti zešednou.',
    off: 'Web nabízí všechny velikosti bez kontroly skladu (jako dřív). Bezpečné vypnout, pokud sklad ještě není naplněný.',
  },
  reservation_upsell: {
    title: 'Doprodej v rezervaci (doplňky z e-shopu)',
    controls: 'Rezervační flow — web (PC i mobil) i mobilní aplikace: sekce „Doplňky na cestu" / doporučené produkty z e-shopu.',
    on: 'Zákazníkovi se v rezervaci nabízí doprodej zboží z e-shopu (přidá k objednávce, samostatná faktura).',
    off: 'Doprodej je skrytý — rezervace nenabízí žádné e-shopové doplňky. Doporučený stav, dokud doprodej nedoplníme.',
  },
  loyalty_leaderboard: {
    title: 'Žebříček jezdců v aplikaci',
    controls: 'Mobilní aplikace — stránka Věrnostní ranky, sekce „Žebříček jezdců".',
    on: 'Zákazník vidí anonymní měsíční žebříček (přezdívka nebo křestní jméno s číslem, postup ranků, km bez nehody) a může se z něj odhlásit.',
    off: 'Žebříček se v appce NEZOBRAZUJE. Backend data dál sbírá a vyhodnocuje (ranky, km z protokolů, měsíční vítěz) — jen se neukazují. Doporučený stav.',
  },
  self_service_delivery: {
    title: 'Přistavení a vyzvednutí na adrese u samoobslužných poboček',
    controls: 'Mobilní aplikace (rezervační formulář + úprava rezervace), web motogo24.cz (rezervace /rezervace + úprava /upravit-rezervaci) a DB trigger nad rezervacemi — u motorek z pobočky typu „samoobslužná".',
    on: 'Zákazník si u motorek ze samoobslužné pobočky může zvolit přistavení na adresu i odvoz (vyzvednutí) z adresy — stejně jako u obslužné pobočky.',
    off: 'Výchozí stav (rozhodnutí majitele 2026-09-28): motorky ze samoobslužné pobočky se přebírají i vracejí JEN na pobočce. Volby přistavení/odvozu jsou v appce i na webu vidět, ale zabalené a zablokované s vysvětlením; DB trigger takovou rezervaci odmítne.',
  },
  eshop_visible_web: {
    title: 'E-shop na webu',
    controls: 'Web motogo24.cz — položka „E-shop" v hlavním menu a patičce a košík v hlavičce. Dokud není založený, řídí web přepínač „E-shop v aplikaci".',
    on: 'Položka „E-shop" a košík jsou na webu vidět.',
    off: 'E-shop se na webu v menu NEZOBRAZUJE (stránky e-shopu dál fungují na přímý odkaz). Web změnu ukáže hned (Velín vyčistí cache webu). Appky se to netýká.',
  },
  eshop_visible: {
    title: 'E-shop v aplikaci',
    controls: 'Mobilní aplikace — položka „E-shop" v menu Profilu (všechny verze appky). Web má vlastní přepínač „E-shop na webu".',
    on: 'Položka „E-shop" je v menu appky vidět.',
    off: 'E-shop se v menu appky NEZOBRAZUJE. Appka změnu převezme po znovuotevření menu. Webu se to netýká.',
  },
  app_v2_ui: {
    title: 'Nový vzhled mobilní aplikace (v2) — nouzový vypínač',
    controls: 'Mobilní aplikace pro Android i iOS od verze 5.0.0. Mění JEN vzhled — rezervace, platby, doklady i všechna data fungují v obou vzhledech stejně.',
    on: 'Výchozí stav (i když řádek chybí): zákazníci vidí nový vzhled appky (v2).',
    off: 'Okamžitý návrat ke STARÉMU vzhledu bez vydání nové verze. Appka změnu převezme na kořeni záložky (Domů, Motorky, Rezervace, Trasy, Profil), po návratu do appky nebo po dalším spuštění — nikdy uprostřed rezervace, úpravy nebo platby.',
  },
  debug_mode: {
    title: 'Diagnostika Velínu',
    controls: 'Tento administrační panel (Velín).',
    on: 'Zapne diagnostiku — debug panel, podrobné logování akcí do debug_log. Pro vývoj a hledání chyb.',
    off: 'Normální provoz bez diagnostiky. Doporučený stav pro běžné používání.',
  },
  ...CRYPTO_FLAGS,
  ...PAYMENT_FLAGS,
  ...SUBSCRIPTION_FLAGS,
}

// Hlavní přepínače (prodej, platby, vzhled appky) se přepínají až po potvrzení — platí hned pro všechny zákazníky.
const isMain = (key) => key === 'app_v2_ui' || key in CRYPTO_FLAGS || key in PAYMENT_FLAGS || key in SUBSCRIPTION_FLAGS

export default function FeatureFlagsTab() {
  const [flags, setFlags] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null) // načtení
  const [msg, setMsg] = useState(null) // přepnutí

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    const { data, error: err } = await supabase
      .from('feature_flags')
      .select('*')
      .order('key')
    if (err) setError(err)
    else { setFlags(data || []); setError(null) }
    setLoading(false)
  }

  async function toggle(flag) {
    const on = !flag.enabled
    const meta = KNOWN_FLAGS[flag.key]
    if (isMain(flag.key)) {
      const ok = await ask(`${on ? meta.on : meta.off}\nZměna platí hned a pro všechny zákazníky.`,
        { title: `${on ? 'Zapnout' : 'Vypnout'}: ${meta.title}?`, confirmLabel: on ? 'Zapnout' : 'Vypnout', danger: !on })
      if (!ok) return
    }
    setMsg(null)
    const { data, error: err } = await debugAction('featureFlag.toggle', 'FeatureFlagsTab', () =>
      supabase.from('feature_flags').update({ enabled: on }).eq('id', flag.id).select('id')
    , { flag_id: flag.id, flag_name: flag.name, enabled: on })
    if (err || !data?.length) {
      setMsg(staffErr(err, 'Přepínač se nezměnil — váš účet to nejspíš nesmí. Obnovte stránku a zkuste to znovu.'))
      return
    }
    setFlags(f => f.map(fl => fl.id === flag.id ? { ...fl, enabled: on } : fl))
    purgeWebCache() // web drží přepínače v mezipaměti až 30 minut
    try {
      const { data: { user } } = await supabase.auth.getUser()
      await supabase.from('admin_audit_log').insert({
        admin_id: user?.id,
        action: 'feature_flag_toggled',
        entity_type: 'feature_flags',
        entity_id: flag.id,
        old_data: { enabled: flag.enabled },
        new_data: { key: flag.key, name: flag.name, enabled: on },
      })
    } catch { /* záznam do historie nesmí shodit hotové přepnutí */ }
  }

  if (loading) return <Loading />
  if (error) return <LoadError error={error} what="přepínače" onRetry={load} />

  return (
    <div className="space-y-3">
      <div style={{ background: '#f1faf7', borderLeft: '4px solid #74FB71', borderRadius: 8, padding: 14 }}>
        <div className="font-extrabold text-sm" style={{ color: '#0f1a14', marginBottom: 4 }}>Přepínače celých funkcí webu, aplikace a Velínu</div>
        <div className="text-sm" style={{ color: '#1a2e22', lineHeight: 1.55 }}>
          Zapínají a vypínají prodej předplatného, způsoby plateb, e-shop, doprodej v rezervaci nebo vzhled aplikace.
          Změna <strong>platí hned a pro všechny zákazníky</strong> — český web se přepne ihned, cizojazyčné weby do 30 minut,
          aplikace při dalším načtení. U každého přepínače je napsáno, co řídí a co se stane po zapnutí a vypnutí;
          prodej, platby a vzhled aplikace se přepnou až po potvrzení.
        </div>
      </div>
      {msg && <Note onClose={() => setMsg(null)}>{msg}</Note>}

      {flags.length === 0 && <Card><p style={{ color: '#1a2e22', fontSize: 13 }}>Žádné přepínače v databázi.</p></Card>}

      {flags.map(f => {
        const meta = KNOWN_FLAGS[f.key]
        return (
          <Card key={f.id}>
            <div className="flex items-start gap-4">
              <div className="flex-1 max-lg:min-w-0 max-lg:[overflow-wrap:anywhere]">
                <div className="flex items-center gap-2 max-lg:flex-wrap">
                  <div className="font-extrabold text-sm" style={{ color: '#0f1a14' }}>{meta?.title || f.key || f.name || 'Bez názvu'}</div>
                  <code className="max-lg:[overflow-wrap:anywhere]" style={{ fontSize: 11, background: '#eef5f1', color: '#1a8c1a', padding: '1px 6px', borderRadius: 4 }}>{f.key || f.name}</code>
                  <span style={{ fontSize: 11, fontWeight: 700, color: f.enabled ? '#16a34a' : '#9ca3af' }}>
                    {f.enabled ? '● ZAPNUTO' : '○ VYPNUTO'}
                  </span>
                </div>
                {meta ? (
                  <div className="text-sm mt-2" style={{ color: '#1a2e22', lineHeight: 1.5 }}>
                    <div style={{ marginBottom: 4 }}><strong>Řídí:</strong> {meta.controls}</div>
                    <div style={{ color: f.enabled ? '#166534' : '#6b7a72' }}>
                      <strong>{f.enabled ? 'Teď (zapnuto):' : 'Po zapnutí:'}</strong> {meta.on}
                    </div>
                    <div style={{ color: !f.enabled ? '#166534' : '#6b7a72', marginTop: 2 }}>
                      <strong>{!f.enabled ? 'Teď (vypnuto):' : 'Po vypnutí:'}</strong> {meta.off}
                    </div>
                  </div>
                ) : (
                  <div className="text-sm mt-1" style={{ color: '#6b7a72' }}>
                    {f.description || 'Přepínač bez popisu. Neměňte ho, pokud nevíte, co dělá.'}
                  </div>
                )}
              </div>
              <ToggleSwitch enabled={f.enabled} label={meta?.title || f.key || f.name} onToggle={() => toggle(f)} />
            </div>
          </Card>
        )
      })}
    </div>
  )
}

function ToggleSwitch({ enabled, onToggle, label }) {
  return (
    <button
      type="button" role="switch" aria-checked={!!enabled} aria-label={label}
      onClick={onToggle}
      className="relative cursor-pointer transition-colors shrink-0 max-lg:before:content-[''] max-lg:before:absolute max-lg:before:-inset-2"
      style={{
        width: 48,
        height: 26,
        borderRadius: 13,
        background: enabled ? '#74FB71' : '#d4e8e0',
        border: 'none',
        padding: 0,
      }}
    >
      <span
        className="absolute top-1 transition-all rounded-full"
        style={{
          width: 18,
          height: 18,
          background: '#fff',
          left: enabled ? 26 : 4,
          boxShadow: '0 2px 4px rgba(0,0,0,.15)',
        }}
      />
    </button>
  )
}
