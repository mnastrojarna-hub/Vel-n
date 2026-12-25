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

/** Text zadání + popisy podoby + poznámka k obrázkovým vzorům (společné pro obrázek i video). */
function describe(shot, assets, raw) {
  const used = shotAssets(shot, assets)
  const refs = new Set(shotRefs(shot, assets).map((r) => r.id))
  // odkaz @klíč smí mířit jen na přiložený obrázek; jinde zůstane klíč, který vysvětlí popis níže
  const text = String(raw || '').replace(/@([a-z0-9_]+)/gi, (m, k) => (refs.has(k) ? m : k))
  const looks = used.filter((a) => a.prompt?.trim()).map((a) => `${refs.has(a.key) ? '@' : ''}${a.key}: ${a.prompt.trim()}`)
  return { text, notes: [
    looks.length ? `Fixed appearance (must match in every shot):\n${looks.join('\n')}` : '',
    refs.size ? 'Reference images may be model sheets showing one subject from several angles; show each subject only once. Take identity, outfit and proportions from them, not the facial expression.' : '',
  ] }
}
const styleOf = (series) => `${series.style_prompt || ''}${series.negative_prompt ? ` Avoid: ${series.negative_prompt}` : ''}`.trim()

/** Obrázek = první okamžik záběru. withScene = přiložen je i hotový obrázek ze stejného místa (@scene). */
export function buildImagePrompt(shot, assets, series, withScene = false) {
  const d = describe(shot, assets, shot.image_prompt || shot.prompt)
  return [
    'One single still picture: the opening frame of a vertical 9:16 film shot. No collage, no split screen, no model sheet, no text, letters or captions anywhere.',
    d.text,
    ...d.notes,
    withScene ? '@scene is another frame of the same episode at the same place: match its location, light, weather, time of day and colours. Do not copy its composition, poses or camera angle.' : '',
    'Keep faces and the important action in the upper three quarters of the frame; subtitles will cover the lower part.',
    styleOf(series),
  ].filter(Boolean).join('\n\n')
}

/** Video. fromImage = přiložen je schválený obrázek jako první snímek (@start). */
export function buildShotPrompt(shot, assets, series, fromImage = false) {
  const d = describe(shot, assets, shot.prompt)
  return [
    fromImage ? '@start is the approved opening frame. Begin exactly from it and keep its characters, outfits, place, light and framing; only add the motion described here.' : '',
    d.text,
    ...d.notes,
    // hlas dodává ElevenLabs, z videa se berou jen ruchy
    'Soundtrack: only natural ambient sounds and effects of the scene (engine, animals, wind, footsteps). Speech is dubbed later: no audible voices, no narration, no music.',
    styleOf(series),
  ].filter(Boolean).join('\n\n')
}
