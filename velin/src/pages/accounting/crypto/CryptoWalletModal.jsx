import { useState, useEffect, useCallback } from 'react'
import Modal from '../../../components/ui/Modal'
import Button from '../../../components/ui/Button'
import { supabase } from '../../../lib/supabase'
import { currentIssuer, loadCompanyInfo } from '../../../lib/company'
import { enableWallet, fillAddresses, loadFirstAddresses, loadStaticAddress, saveWallet, verifyWallet } from './cryptoWalletApi'
import { assetOf, errorText, fmtDateTime } from './cryptoFormat'
import { enableAfterOf } from './cryptoHardening'
import { Spinner, inputCls, inputStyle } from './cryptoUi'

const Label = ({ children }) => <label className="block text-xs font-extrabold uppercase tracking-wide mb-1 mt-3" style={{ color: '#1a2e22' }}>{children}</label>

/** Ochrana proti podvržení adresy: majitel dostane e-mail o každé změně peněženky (bez klíče / adresy).
 *  Jen pro starší server — novější ho posílá sám přímo z databáze (odpověď uložení nese key_changed). */
async function mailOwner(asset) {
  try {
    await loadCompanyInfo()
    const to = currentIssuer().email
    const a = assetOf(asset)
    await supabase.functions.invoke('send-email', { body: { to, subject: `Velín: změněna peněženka pro příjem ${a.name}`,
      raw_html: `<p>Ve Velínu (Finance → Krypto → Peněženky) byla právě změněna peněženka pro příjem <b>${a.name}</b> (${a.net}). Mince je do ověření vypnutá.</p><p>Pokud jste změnu neprovedli vy, okamžitě zkontrolujte peněženky ve Velínu a účty správců.</p>` } })
  } catch { /* e-mail změnu neblokuje */ }
}

// Nastavení peněženky jedné mince: uložení klíče / adresy → odvození adres (edge) → kontrola v peněžence → ověření → zapnutí.
export default function CryptoWalletModal({ wallet: w, onClose, notify }) {
  const a = assetOf(w.asset)
  const [step, setStep] = useState(w.has_key && !w.verified_at ? 'verify' : 'form')
  const [mode, setMode] = useState(a.xpub ? w.mode : 'static')
  const [key, setKey] = useState('')
  const [addrType, setAddrType] = useState(w.addr_type || 'p2wpkh')
  const [minConf, setMinConf] = useState(String(w.min_confirmations || ''))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [preview, setPreview] = useState(null)
  const [seen, setSeen] = useState(false)
  const [verified, setVerified] = useState(false)
  // čekací doba po změně už dříve nastavené peněženky (novější server; jinak null)
  const [waitSrc, setWaitSrc] = useState(w.enable_after || null)
  // adresa 0x… bez kontroly velikosti písmen: server ji uložil, ale překlep v ní nejde poznat
  const [noChecksum, setNoChecksum] = useState(false)
  const wait = enableAfterOf({ enable_after: waitSrc })

  const loadPreview = useCallback(async (curMode) => {
    setPreview(null); setErr(null)
    if (curMode === 'static') { const s = await loadStaticAddress(w.asset); setPreview(s ? [{ idx: 0, address: s }] : []); return }
    let r = await loadFirstAddresses(w.asset)
    if (r.ok && r.rows.length === 0) {
      const f = await fillAddresses(w.asset)
      if (!f.ok) { setErr(f.missing ? 'Odvození adres z klíče bude dostupné po nasazení serverové části (crypto-sync).' : `Adresy se nepodařilo odvodit (${errorText(f.code)}). Zkontrolujte klíč.`); setPreview([]); return }
      r = await loadFirstAddresses(w.asset)
    }
    setPreview(r.ok ? r.rows : [])
  }, [w.asset])
  useEffect(() => { if (step === 'verify') loadPreview(mode) }, [step]) // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    if (busy) return
    const k = key.trim()
    if (!k) { setErr(mode === 'xpub' ? 'Vložte veřejný klíč účtu.' : 'Vložte adresu peněženky.'); return }
    const mc = minConf === '' ? null : Number(minConf)
    if (mc !== null && !(Number.isInteger(mc) && mc >= 1 && mc <= 200)) { setErr('Počet potvrzení musí být 1–200.'); return }
    setBusy(true); setErr(null)
    const r = await saveWallet({ asset: w.asset, mode, xpub: mode === 'xpub' ? k : null, address: mode === 'static' ? k : null, addrType, minConf: mc })
    setBusy(false)
    if (!r.ok) { setErr(r.lost ? 'Spojení se serverem selhalo. Uložení možná proběhlo — zavřete okno, zkontrolujte peněženku v seznamu (zkrácený klíč / adresu) a případně ji uložte znovu.' : errorText(r.code)); return }
    setKey('')
    setNoChecksum(r.data?.warning === 'no_checksum')
    // novější server posílá e-mail o změně sám (pozná se podle key_changed v odpovědi) — Velín ho pak neposílá podruhé
    if (!(r.data && typeof r.data === 'object' && 'key_changed' in r.data)) mailOwner(w.asset)
    else setWaitSrc(r.data.enable_after || null)
    setStep('verify')
  }
  async function verify() {
    if (busy) return
    setBusy(true); setErr(null)
    const r = await verifyWallet(w.asset)
    setBusy(false)
    if (!r.ok) { setErr(errorText(r.code)); return }
    setVerified(true)
  }
  async function enable() {
    if (busy) return
    setBusy(true); setErr(null)
    const r = await enableWallet(w.asset, true)
    setBusy(false)
    if (!r.ok && r.code === 'cooldown' && r.data?.enable_after) { setWaitSrc(r.data.enable_after); setErr(`Peněženka byla nedávno změněná — minci půjde zapnout nejdřív ${fmtDateTime(r.data.enable_after)}.`); return }
    if (!r.ok) { setErr(errorText(r.code)); return }
    notify('ok', `${a.name}: platba zapnuta.`); onClose()
  }

  return (
    <Modal open onClose={busy ? () => {} : onClose} title={`Peněženka — ${a.name} (${a.net})`} wide>
      {step === 'form' ? (
        <div>
          {a.xpub && (
            <>
              <Label>Režim</Label>
              {[['xpub', 'Vlastní adresa pro každou platbu (veřejný klíč účtu) — doporučeno'], ['static', 'Jedna pevná adresa + jedinečná částka']].map(([k, l]) => (
                <label key={k} className="flex items-center gap-2 mb-1" style={{ fontSize: 13 }}><input type="radio" checked={mode === k} onChange={() => setMode(k)} className="accent-[#1a8a18]" />{l}</label>
              ))}
            </>
          )}
          <Label>{mode === 'xpub' ? 'Veřejný klíč účtu (xpub / zpub / Ltub…)' : 'Adresa peněženky'}</Label>
          <textarea value={key} onChange={e => setKey(e.target.value)} rows={mode === 'xpub' ? 3 : 2} autoComplete="off" spellCheck={false} className={`${inputCls} font-mono`} style={inputStyle}
            placeholder={w.has_key ? `Uloženo: ${w.key_masked} — pro změnu i úpravu nastavení vložte znovu` : ''} />
          {mode === 'xpub' && (
            <>
              <Label>Typ adres</Label>
              <select value={addrType} onChange={e => setAddrType(e.target.value)} className={inputCls} style={inputStyle}>
                <option value="p2wpkh">SegWit (bc1… / ltc1… / dgb1…) — výchozí</option>
                <option value="p2pkh">Starší (1… / L… / D…)</option>
              </select>
            </>
          )}
          <Label>Potřebný počet potvrzení sítě</Label>
          <input type="number" min={1} max={200} value={minConf} onChange={e => setMinConf(e.target.value)} className={inputCls} style={{ ...inputStyle, maxWidth: 140 }} />
          <p className="mt-3" style={{ fontSize: 12, color: '#b45309', fontWeight: 700 }}>Nikdy nevkládejte obnovovací slova ani soukromý klíč. Uložení minci vypne a majitel dostane e-mail o změně.</p>
          {err && <div className="mt-2" style={{ color: '#dc2626', fontSize: 13, fontWeight: 700 }}>{err}</div>}
          <div className="flex justify-end gap-2 mt-4">
            {w.has_key && !w.verified_at && <Button onClick={() => setStep('verify')} disabled={busy}>Jen ověřit uložené</Button>}
            <Button onClick={onClose} disabled={busy}>Zavřít</Button>
            <Button green onClick={save} disabled={busy}>{busy ? 'Ukládám…' : 'Uložit a pokračovat'}</Button>
          </div>
        </div>
      ) : (
        <div>
          <p style={{ fontSize: 13, lineHeight: 1.55 }}>
            {mode === 'xpub' ? 'Otevřete svou peněženku a zkontrolujte, že těchto prvních 5 přijímacích adres v ní vidíte (ve stejném pořadí). Jinak by platby šly na adresy, které vaše peněženka nezná.'
              : 'Zkontrolujte, že tato adresa je přesně adresa vaší peněženky v síti ' + a.net + '.'}
          </p>
          {noChecksum && (
            <div className="p-2 my-2 rounded-btn" data-wallet-warning="no_checksum" style={{ background: '#fef3c7', border: '1px solid #fcd34d', color: '#92400e', fontSize: 13, lineHeight: 1.5 }}>
              <b>Pozor — u této adresy nejde poznat překlep.</b> Byla vložená jen malými (nebo jen velkými) písmeny, takže neobsahuje kontrolu správnosti.
              Porovnejte ji s adresou ve své peněžence <b>znak po znaku</b>; platby poslané na špatnou adresu nejdou vrátit.
            </div>
          )}
          {!preview ? <Spinner /> : (
            <ol className="my-3" style={{ fontSize: 13 }}>
              {preview.map(p => <li key={p.idx} className="font-mono py-0.5" style={{ overflowWrap: 'anywhere' }}>{mode === 'xpub' ? `${p.idx}: ` : ''}{p.address}</li>)}
            </ol>
          )}
          {preview && preview.length > 0 && !verified && (
            <label className="flex items-center gap-2 mb-2" style={{ fontSize: 13, fontWeight: 700 }}>
              <input type="checkbox" checked={seen} onChange={e => setSeen(e.target.checked)} className="accent-[#1a8a18]" />
              {mode === 'xpub' ? 'Tyto adresy vidím ve své peněžence' : 'Adresa je správná'}
            </label>
          )}
          {verified && !wait && <p style={{ color: '#1a8a18', fontWeight: 700, fontSize: 13 }}>✓ Ověřeno. Minci teď můžete zapnout (zákazníci ji uvidí, až bude zapnutý i přepínač platby kryptoměnou).</p>}
          {verified && wait && <p style={{ color: '#b45309', fontWeight: 700, fontSize: 13 }} data-wallet-cooldown={w.asset}>✓ Ověřeno. Protože se peněženka změnila, půjde minci zapnout nejdřív {fmtDateTime(wait)} (24 hodin po změně; o změně odešel e-mail na adresu firmy). Zapnete ji pak v seznamu peněženek.</p>}
          {err && <div className="mt-2" style={{ color: '#dc2626', fontSize: 13, fontWeight: 700 }}>{err}</div>}
          <div className="flex flex-wrap justify-end gap-2 mt-4">
            <Button onClick={() => { setStep('form'); setSeen(false); setVerified(false); setNoChecksum(false) }} disabled={busy}>Změnit klíč / adresu</Button>
            <Button onClick={onClose} disabled={busy}>Zavřít</Button>
            {!verified ? <Button green onClick={verify} disabled={busy || !seen}>{busy ? 'Ověřuji…' : 'Potvrdit ověření'}</Button>
              : <Button green onClick={enable} disabled={busy || !!wait}>Zapnout minci</Button>}
          </div>
        </div>
      )}
    </Modal>
  )
}
