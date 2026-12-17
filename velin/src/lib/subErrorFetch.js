// Jediné místo, kterým jdou všechny dotazy Velína na databázi: syrovou výjimku předplatného z PostgREST
// (např. „subscription_change_only_via_rpc“ při přímém zápisu rezervace z předplatného) přepíše na českou větu
// pro obsluhu — na KTERÉKOLI obrazovce, která ukazuje `error.message`. Jiné chyby a úspěšné odpovědi se nemění.
import { humanizeSubError, markHumanized } from '../pages/subscriptions/subscriptionErrors'

export async function subErrorFetch(input, init) {
  const res = await fetch(input, init)
  try {
    if (res.ok || res.status < 400) return res
    const url = typeof input === 'string' ? input : input?.url || ''
    if (!url.includes('/rest/v1/') || !/json/i.test(res.headers.get('content-type') || '')) return res
    const body = await res.clone().json()
    if (!body || typeof body.message !== 'string') return res
    const text = humanizeSubError(body.message)
    if (!text || text === body.message) return res
    const headers = new Headers(res.headers)
    headers.delete('content-length')
    headers.delete('content-encoding')
    return new Response(JSON.stringify({ ...body, message: markHumanized(text), details: body.details || body.message }), { status: res.status, statusText: res.statusText, headers })
  } catch { return res }
}
