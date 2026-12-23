// ===== _shared/crypto/net.ts =====
// Společné typy a síťové pomůcky poskytovatelů dat (veřejné prohlížeče blockchainu, kurzy).
// Každé volání má časový limit; chyba jednoho zdroje nesmí shodit běh ostatních mincí (crypto-sync).
/** Jeden příchozí převod na naši adresu (→ RPC crypto_record_transfer). */ export const TIMEOUT_MS = 8000;
export class HttpError extends Error {
  status;
  constructor(status, msg){
    super(msg);
    this.status = status;
  }
}
/** GET/POST s časovým limitem; ne-2xx → HttpError. */ export async function http(url, init = {}, timeoutMs = TIMEOUT_MS) {
  const ctl = new AbortController();
  const t = setTimeout(()=>ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      ...init,
      signal: ctl.signal
    });
    if (!r.ok) {
      try {
        await r.body?.cancel();
      } catch  {}
      throw new HttpError(r.status, `HTTP ${r.status} ${hostOf(url)}`);
    }
    return r;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(0, `${e.name === 'AbortError' ? 'timeout' : 'network'} ${hostOf(url)}`);
  } finally{
    clearTimeout(t);
  }
}
export async function getJson(url, init = {}, timeoutMs = TIMEOUT_MS) {
  const r = await http(url, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...init.headers || {}
    }
  }, timeoutMs);
  return await r.json();
}
/** Jen hostitel (do chyb a logů nikdy celá adresa s parametry — mohla by nést adresu peněženky). */ export const hostOf = (url)=>{
  try {
    return new URL(url).host;
  } catch  {
    return '?';
  }
};
/** Číslo v nejmenších jednotkách (celé číslo / hex / řetězec) → desetinný řetězec. */ export function unitsToDecimal(units, dec) {
  let u;
  if (typeof units === 'bigint') u = units;
  else if (typeof units === 'number') u = BigInt(Math.round(units));
  else u = BigInt(units.startsWith('0x') ? units : units.replace(/^\+/, ''));
  const neg = u < 0n;
  const a = (neg ? -u : u).toString().padStart(dec + 1, '0');
  const s = a.slice(0, a.length - dec) + '.' + a.slice(a.length - dec);
  return (neg ? '-' : '') + s.replace(/0+$/, '').replace(/\.$/, '');
}
