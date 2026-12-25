// Zadání jednoho záběru pro video: text scenáristy + popisy podoby z Předloh + styl seriálu.
// Popis podoby hlídá to, co se z obrázku samo neudrží (Baba nikdy nemá brýle, v kapse jen šroubovák).

/** Předlohy, které záběr používá (postavy, rekvizity, místo), v pevném pořadí a bez opakování. */
export function shotAssets(shot, assets) {
  return [...new Set([...(shot.characters || []), shot.location_key].filter(Boolean))].map((k) => assets[k]).filter(Boolean)
}

/** Obrázky k záběru: hlavní obrázek každé předlohy, nejvýš 6. */
export function shotRefs(shot, assets) {
  return shotAssets(shot, assets).filter((a) => a.images?.length).slice(0, 6)
    .map((a) => ({ id: a.key, path: (a.images.find((i) => i.primary) || a.images[0]).path }))
}

export function buildShotPrompt(shot, assets, series) {
  const used = shotAssets(shot, assets)
  const refs = new Set(shotRefs(shot, assets).map((r) => r.id))
  // odkaz @klíč smí mířit jen na přiložený obrázek; jinde zůstane klíč, který vysvětlí popis níže
  const text = String(shot.prompt || '').replace(/@([a-z0-9_]+)/gi, (m, k) => (refs.has(k) ? m : k))
  const looks = used.filter((a) => a.prompt?.trim()).map((a) => `${refs.has(a.key) ? '@' : ''}${a.key}: ${a.prompt.trim()}`)
  return [
    text,
    looks.length ? `Fixed appearance (must match in every shot):\n${looks.join('\n')}` : '',
    refs.size ? 'Reference images may be model sheets showing one subject from several angles; show each subject only once. Take identity, outfit and proportions from them, not the facial expression.' : '',
    // hlas dodává ElevenLabs, z videa se berou jen ruchy
    'Soundtrack: only natural ambient sounds and effects of the scene (engine, animals, wind, footsteps). Speech is dubbed later: no audible voices, no narration, no music.',
    `${series.style_prompt || ''}${series.negative_prompt ? ` Avoid: ${series.negative_prompt}` : ''}`.trim(),
  ].filter(Boolean).join('\n\n')
}
