const running = new Set()

/** Jedna akce najednou: druhé kliknutí, dokud první neskončila (i když čeká na potvrzení v okně), nic neudělá. */
export async function once(key, fn) {
  if (running.has(key)) return undefined
  running.add(key)
  try { return await fn() } finally { running.delete(key) }
}
