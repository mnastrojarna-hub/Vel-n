import { useState, useEffect } from 'react'
import Button from '../../components/ui/Button'
import { Notice, L, Muted, inputCls, inputStyle } from './mktUi'
import { Fold, openFold } from './mktFold'
import { askText } from '../../lib/ask'

// Připojení Google Ads přihlášením Google účtem (OAuth) — pro účty, kde nejde vytvořit klíč servisního účtu.
// Vše se děje jen v prohlížeči majitele: Velín nic neukládá ani neposílá na server. Výsledkem jsou tři hodnoty,
// které majitel uloží do GitHub Secrets (zpracování na pozadí je čte jako GOOGLE_ADS_CLIENT_ID / _SECRET / _REFRESH_TOKEN).
const KEY = 'mkt_gads_oauth'
const SCOPE = 'https://www.googleapis.com/auth/adwords'
const SECRETS_URL = 'https://github.com/mnastrojarna-hub/Vel-n/settings/secrets/actions/new'
const redirectUri = () => `${window.location.origin}/marketing`
const ERR = {
  invalid_client: 'Client ID a tajný klíč k sobě nepatří — zkopírujte oba znovu ze stejného řádku v Google Cloud.',
  invalid_grant: 'Přihlášení vypršelo nebo už bylo použité — začněte znovu tlačítkem „Přihlásit se u Googlu“.',
  redirect_uri_mismatch: 'Adresa pro návrat v Google Cloud nesouhlasí s adresou Velínu — zkopírujte ji odsud přesně.',
  access_denied: 'Přihlášení u Googlu bylo zrušeno nebo účet nemá povolení (u aplikace v režimu „Testing“ musí být účet mezi testery).',
}
const read = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null') } catch { return null } }

function CopyRow({ name, value }) {
  const [done, setDone] = useState(false)
  const copy = async () => { try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 2500) } catch { await askText('Prohlížeč kopírování nepovolil. Označte hodnotu a zkopírujte ji ručně.', { title: name, value, confirmLabel: 'Hotovo' }) } }
  return (
    <div className="flex items-center justify-between gap-3 py-2 text-sm" style={{ borderBottom: '1px solid #eef5f1' }}>
      <div className="min-w-0"><b style={{ fontFamily: 'monospace' }}>{name}</b><div className="text-xs" style={{ color: '#6b7280', overflowWrap: 'anywhere' }}>{value.slice(0, 8)}… ({value.length} znaků)</div></div>
      <Button small onClick={copy}>{done ? '✓ Zkopírováno' : 'Zkopírovat hodnotu'}</Button>
    </div>
  )
}

export default function MktGoogleAdsLogin({ saved }) {
  const [open, setOpen] = useState(false)
  const [clientId, setClientId] = useState('')
  const [secret, setSecret] = useState('')
  const [code, setCode] = useState(null)
  const [out, setOut] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  // návrat z přihlášení u Googlu: ?state=gads-…&code=… (nebo &error=…)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search), state = q.get('state') || ''
    if (!state.startsWith('gads-')) return
    const mem = read()
    window.history.replaceState(null, '', '/marketing?tab=nastaveni&pohled=pripojeni')   // kód nenechávat v adrese
    setOpen(true); openFold('set.gads_login')
    if (!mem || mem.state !== state) { setMsg({ bad: true, t: 'Návrat z Googlu nepatří k přihlášení zahájenému v tomto okně — začněte znovu.' }); return }
    setClientId(mem.client_id)
    if (q.get('error')) { setMsg({ bad: true, t: ERR[q.get('error')] || `Google přihlášení odmítl (${q.get('error')}).` }); return }
    if (q.get('code')) setCode(q.get('code'))
  }, [])

  function start() {
    const id = clientId.trim()
    if (!/^[0-9a-z-]+\.apps\.googleusercontent\.com$/i.test(id)) { setMsg({ bad: true, t: 'Client ID má končit na „.apps.googleusercontent.com“.' }); return }
    const state = `gads-${crypto.randomUUID()}`
    sessionStorage.setItem(KEY, JSON.stringify({ state, client_id: id }))
    window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: id, redirect_uri: redirectUri(), response_type: 'code', scope: SCOPE, access_type: 'offline', prompt: 'consent', state })}`)
  }

  async function finish() {
    if (busy || !secret.trim()) return
    setBusy(true); setMsg(null)
    let d = {}
    try {
      const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: clientId.trim(), client_secret: secret.trim(), redirect_uri: redirectUri() }) })
      d = await r.json().catch(() => ({}))
    } catch { d = { error: 'network' } }
    setBusy(false)
    if (d.refresh_token) { sessionStorage.removeItem(KEY); setCode(null); setOut({ id: clientId.trim(), secret: secret.trim(), refresh: d.refresh_token }); setSecret(''); return }
    if (d.error === 'invalid_grant') { setCode(null); sessionStorage.removeItem(KEY) }
    setMsg({ bad: true, t: d.error ? (ERR[d.error] || `Google odpověděl chybou: ${d.error_description || d.error}.`) : 'Google nevrátil trvalé přihlášení — začněte znovu tlačítkem „Přihlásit se u Googlu“.' })
  }

  const field = (value, set, extra) => <input className={inputCls} style={inputStyle} value={value} onChange={e => set(e.target.value)} autoComplete="off" spellCheck={false} {...extra} />
  return (
    <Fold id="set.gads_login" title="Google Ads — přihlášení Google účtem" summary={saved ? 'Přístup ke Google Ads je uložený — tento krok není potřeba' : 'Náhradní cesta, když v Google Cloud nejde vytvořit klíč servisního účtu'}>
      <Muted>Pro případ, že v Google Cloud nejde vytvořit klíč servisního účtu. Jednou se přihlásíte svým Google účtem a Velín vám vydá tři hodnoty pro GitHub. Nic se neukládá ve Velínu ani na serveru.{saved ? ' Přístup ke Google Ads je teď na GitHubu uložený.' : ''}</Muted>
      {msg && <div className="mt-2"><Notice tone={msg.bad ? 'bad' : undefined}>{msg.t}</Notice></div>}
      {!open && !out && <div className="mt-3"><Button small onClick={() => setOpen(true)}>Připojit Google Ads přihlášením</Button></div>}

      {open && !out && !code && (
        <div className="mt-3 grid grid-cols-1 gap-3">
          <div className="text-sm">
            <b>1.</b> V Google Cloud (projekt se schváleným Google Ads API) vytvořte „OAuth client ID“ typu <b>Web application</b> a do „Authorized redirect URIs“ vložte přesně tuto adresu:
            <div className="mt-1 flex items-center gap-2 flex-wrap"><code style={{ overflowWrap: 'anywhere' }}>{redirectUri()}</code><Button small onClick={() => navigator.clipboard?.writeText(redirectUri())}>Zkopírovat adresu</Button></div>
          </div>
          <div className="text-sm"><b>2.</b> Na stránce „OAuth consent screen“ (Audience) dejte <b>Publish app</b> — v režimu „Testing“ přihlášení po 7 dnech vyprší. Nabízí-li Google typ „Internal“ a do Google Ads chodíte stejným firemním účtem, zvolte ho a nic zveřejňovat nemusíte.</div>
          <div><L hint="z Google Cloud, končí na .apps.googleusercontent.com">3. Client ID</L>{field(clientId, setClientId, { placeholder: '1234567890-abc….apps.googleusercontent.com' })}</div>
          <div><Button green onClick={start}>Přihlásit se u Googlu</Button></div>
          <Muted>Přihlaste se účtem, který má přístup do Google Ads. Google ukáže varování „aplikace není ověřená“ — pokračujte přes „Advanced“ / „Rozšířené“ a povolte přístup.</Muted>
        </div>
      )}

      {open && !out && code && (
        <div className="mt-3 grid grid-cols-1 gap-3">
          <Notice>Přihlášení u Googlu proběhlo. Zbývá tajný klíč klienta.</Notice>
          <div><L hint="„Client secret“ ze stejného řádku v Google Cloud; Velín ho neukládá">4. Client secret</L>{field(secret, setSecret, { type: 'password' })}</div>
          <div><Button green disabled={busy || !secret.trim()} onClick={finish}>{busy ? 'Dokončuji…' : 'Dokončit přihlášení'}</Button></div>
        </div>
      )}

      {out && (
        <div className="mt-3">
          <Notice>Hotovo. Uložte tyto tři hodnoty do GitHubu — každou jako samostatný secret se jménem přesně podle řádku.</Notice>
          <CopyRow name="GOOGLE_ADS_CLIENT_ID" value={out.id} />
          <CopyRow name="GOOGLE_ADS_CLIENT_SECRET" value={out.secret} />
          <CopyRow name="GOOGLE_ADS_REFRESH_TOKEN" value={out.refresh} />
          <div className="mt-3 flex gap-2 flex-wrap items-center">
            <a href={SECRETS_URL} target="_blank" rel="noreferrer" className="text-sm font-extrabold" style={{ color: '#1a8a18' }}>Otevřít GitHub — nový secret ↗</a>
            <Button small onClick={() => { setOut(null); setOpen(false); setMsg({ t: 'Hodnoty jsou z Velínu pryč. Po uložení na GitHubu klepněte v bloku Přístupy na GitHubu na „Zjistit přístupy“.' }) }}>Mám uloženo — zapomenout</Button>
          </div>
          <div className="mt-2"><Muted>Hodnoty jsou jen v tomto okně — po jeho zavření zmizí a přihlášení by se muselo zopakovat.</Muted></div>
        </div>
      )}
    </Fold>
  )
}
