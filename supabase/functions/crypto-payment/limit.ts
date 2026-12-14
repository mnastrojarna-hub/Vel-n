// ===== crypto-payment/limit.ts =====
// Jednoduché počítadlo volání v paměti isolate (repo nemá sdílený vzor; K3 §2). Proti spamu stačí:
// unikátní „jeden otevřený požadavek na cíl“ drží DB, tohle jen brzdí opakované zakládání / hádání tokenů.
const hits = new Map<string, number[]>()

/** true = volání povoleno (a započítáno); false = překročen limit `max` za `windowMs`. */
export function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  const list = (hits.get(key) || []).filter((t) => now - t < windowMs)
  if (list.length >= max) { hits.set(key, list); return false }
  list.push(now)
  hits.set(key, list)
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k)
  }
  return true
}

export function clientIp(req: Request): string {
  const f = req.headers.get('x-forwarded-for') || ''
  return (f.split(',')[0] || req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || 'unknown').trim()
}

/** jen pro testy */
export function resetLimits() { hits.clear() }
