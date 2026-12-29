import { useState, useEffect, useCallback } from 'react'
import { Table, TRow, TH, TD } from '../../../components/ui/Table'
import Button from '../../../components/ui/Button'
import { TAB_ROW } from '../FinanceAStack'
import { enableWallet } from './cryptoApi'
import { enableAfterOf, loadWalletsAny } from './cryptoHardening'
import { assetOf, errorText, fmtDateTime } from './cryptoFormat'
import { Notice, Pill, Spinner } from './cryptoUi'
import CryptoWalletModal from './CryptoWalletModal'

// Peněženky (jen superadmin — RPC to hlídá i na serveru). Klíč / adresa se ukazuje jen zkráceně.
// Minci jde zapnout až po ověření adres proti peněžence majitele.
export default function CryptoWallets({ notify, onChanged }) {
  const [rows, setRows] = useState(null)
  const [state, setState] = useState('loading')
  const [edit, setEdit] = useState(null)
  const [busy, setBusy] = useState(null)

  const load = useCallback(async () => {
    const r = await loadWalletsAny()
    // chyba obnovy po akci nesmí schovat už zobrazenou tabulku (jen první načtení ukáže hlášku)
    if (r.ok) { setRows(r.rows); setState('ready') } else setState(s => (s === 'ready' ? s : r.missing ? 'missing' : r.code === 'forbidden' ? 'forbidden' : 'error'))
  }, [])
  useEffect(() => { load() }, [load])

  async function toggle(w) {
    if (busy) return
    setBusy(w.asset)
    const r = await enableWallet(w.asset, !w.enabled)
    setBusy(null)
    if (!r.ok) notify('bad', r.code === 'cooldown' && r.data?.enable_after ? `Peněženka byla nedávno změněná — minci půjde zapnout nejdřív ${fmtDateTime(r.data.enable_after)}.` : errorText(r.code))
    else notify('ok', `${assetOf(w.asset).name}: platba ${w.enabled ? 'vypnuta' : 'zapnuta'}.`)
    load(); onChanged()
  }

  if (state === 'loading') return <Spinner />
  if (state === 'error') return <Notice tone="bad">Peněženky se nepodařilo načíst. <button onClick={() => { setState('loading'); load() }} className="underline font-bold cursor-pointer" style={{ background: 'none', border: 'none', color: 'inherit' }}>Zkusit znovu</button></Notice>
  if (state !== 'ready') return <Notice>{state === 'missing' ? 'Peněženky půjde nastavit po nasazení databázové části.' : 'Peněženky nastavuje jen superadmin.'}</Notice>
  return (
    <div className="mb-6">
      <p className="mb-3" style={{ fontSize: 13, color: '#1a2e22', lineHeight: 1.55 }}>
        Zadávejte jen <b>veřejný klíč účtu</b> (xpub / zpub…) nebo <b>adresu</b> firemní peněženky — nikdy obnovovací slova ani soukromý klíč.
        Každá změna minci vypne; zapnout jde až po kontrole adres ve vaší peněžence (po změně už dříve nastavené peněženky nejdřív za 24 hodin — o změně chodí e-mail na adresu firmy). Zákazníci minci uvidí, až bude zapnutá i platba kryptoměnou v Texty webu → Přepínače funkcí.
      </p>
      <Table stack="tablet">
        <thead><TRow header><TH>Mince</TH><TH>Režim</TH><TH>Klíč / adresa</TH><TH>Potvrzení</TH><TH>Ověřeno</TH><TH>Stav</TH><TH>Akce</TH></TRow></thead>
        <tbody>
          {rows.map(w => {
            const a = assetOf(w.asset)
            const wait = !w.enabled ? enableAfterOf(w) : null
            return (
              <tr key={w.asset} className={TAB_ROW} style={{ borderBottom: '1px solid #d4e8e0' }}>
                <TD bold>{a.name}<div style={{ fontSize: 11, color: '#4a6357', fontWeight: 500 }}>{a.net}</div></TD>
                <TD>{w.mode === 'xpub' ? `Vlastní adresa pro každou platbu (${w.addr_type === 'p2pkh' ? 'P2PKH' : 'SegWit'})` : 'Jedna adresa + jedinečná částka'}</TD>
                <TD mono>{w.has_key ? w.key_masked : <span style={{ color: '#4a6357', fontFamily: 'inherit' }}>nenastaveno</span>}</TD>
                <TD>{w.min_confirmations}</TD>
                <TD>{w.verified_at ? fmtDateTime(w.verified_at) : <span style={{ color: '#b45309', fontWeight: 700 }}>{w.has_key ? 'čeká na ověření' : '—'}</span>}</TD>
                <TD><Pill s={w.enabled ? { label: 'Zapnuto', color: '#1a8a18', bg: '#dcfce7' } : { label: 'Vypnuto', color: '#1a2e22', bg: '#f3f4f6' }} /></TD>
                <TD>
                  <div className="flex flex-wrap gap-1.5">
                    <Button small onClick={() => setEdit(w)}>{w.has_key ? (w.verified_at ? 'Změnit' : 'Ověřit / změnit') : 'Nastavit'}</Button>
                    {w.verified_at && <Button small green={!w.enabled} disabled={busy === w.asset || !!wait} onClick={() => toggle(w)}>{w.enabled ? 'Vypnout' : 'Zapnout'}</Button>}
                  </div>
                  {wait && <div style={{ fontSize: 11, color: '#b45309', fontWeight: 700 }} data-wallet-cooldown={w.asset}>Po změně peněženky jde zapnout nejdřív {fmtDateTime(wait)}.</div>}
                </TD>
              </tr>
            )
          })}
        </tbody>
      </Table>
      {edit && <CryptoWalletModal wallet={edit} onClose={() => { setEdit(null); load(); onChanged() }} notify={notify} />}
    </div>
  )
}
