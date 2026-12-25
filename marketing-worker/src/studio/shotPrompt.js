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

/** Prázdné místo bez postav — vzor prostředí pro všechny záběry, které se na něm odehrávají. */
export function buildPlatePrompt(description, series) {
  return [
    'One single still picture of an empty location: a wide establishing view, vertical 9:16. No people, no animals, no vehicles. No collage, no split screen, no text, letters or captions anywhere.',
    description,
    styleOf(series),
  ].filter(Boolean).join('\n\n')
}

/** Karta hosta dílu (postava nebo věc bez stálé předlohy) — vzor jeho podoby pro všechny záběry dílu. */
export function buildGuestPrompt(look, kind, series) {
  return [
    kind === 'prop'
      ? 'Model sheet of ONE single object or vehicle on a plain light grey background, vertical 9:16: the same object shown twice, one above the other — upper half: full side view, lower half: three-quarter front view. Nothing else in the picture: no people, no ground details, no text, letters or labels.'
      : 'Character model sheet of ONE single character on a plain light grey background, vertical 9:16: the same character shown twice, one above the other — upper half: whole body from the front, lower half: whole body in three-quarter view from behind the shoulder. Standing relaxed, arms loose, calm serious face. Nothing else in the picture: no other people, no vehicles, no props that are not part of the outfit, no text, letters or labels.',
    look,
    'The two views must show exactly the same subject: same face, hair, build, clothes, colours and details. Anatomy and construction are correct and complete.',
    styleOf(series),
  ].filter(Boolean).join('\n\n')
}

/** Obrázek = první okamžik záběru. withScene = přiložen je obrázek prázdného místa (@scene). */
export function buildImagePrompt(shot, assets, series, withScene = false) {
  const d = describe(shot, assets, shot.image_prompt || shot.prompt)
  return [
    'One single still picture: the opening frame of a vertical 9:16 film shot. No collage, no split screen, no model sheet, no text, letters or captions anywhere.',
    d.text,
    ...d.notes,
    withScene ? '@scene shows the empty location of this shot. Use it only for what the place looks like: terrain, buildings, vegetation, mountains, colours, light and weather. Compose a new picture with the camera position, framing and subjects described above; do not copy the framing of @scene.' : '',
    'Everything must be physically plausible: people and objects rest on what supports them, nothing floats or passes through anything, every vehicle is complete and its parts connect correctly, hands and limbs are anatomically correct.',
    'Keep faces and the important action in the upper three quarters of the frame; subtitles will cover the lower part.',
    styleOf(series),
  ].filter(Boolean).join('\n\n')
}

/** Oprava hotového obrázku: přiložen je jako @prev, mění se jen to, co je v „change“. */
export function buildEditPrompt(shot, assets, series, change) {
  const d = describe(shot, assets, shot.image_prompt || shot.prompt)
  return [
    'Corrected version of one existing picture, vertical 9:16. @prev is the current picture. Keep its camera position, framing, place, light, colours, characters, outfits and everything else exactly as it is, and change only this:',
    change,
    `For orientation, the picture is meant to show: ${d.text}`,
    ...d.notes,
    PLAUSIBLE,
    styleOf(series),
  ].filter(Boolean).join('\n\n')
}

const PLAUSIBLE = 'The result must be physically plausible: people and objects rest on what supports them, nothing floats or passes through anything, every vehicle is complete. One single picture, no collage, no text.'

/** Další okamžik téhož záběru (prostředek / konec): přiložen je první obrázek záběru (@prev), mění se jen „change“. */
export function buildFramePrompt(shot, assets, series, change, at = 'end') {
  const d = describe(shot, assets, shot.image_prompt || shot.prompt)
  return [
    `A later moment of the same film shot, vertical 9:16. @prev is the opening frame of this shot. Draw the ${at === 'mid' ? 'middle' : 'final'} moment of the shot: the same camera position and framing, the same place, light and colours, the same characters in the same outfits with the same props as in @prev. Everything in the background — animals, trees, buildings, stones, mountains — stays exactly where it is in @prev, the same number in the same positions. Only this is different from @prev:`,
    change,
    `For orientation, the opening frame shows: ${d.text}`,
    ...d.notes,
    PLAUSIBLE,
    styleOf(series),
  ].filter(Boolean).join('\n\n')
}

/**
 * Video z klíčových snímků (Kling „image to video“): @start, případně @mid a @end jsou závazné snímky,
 * zadání popisuje jen pohyb mezi nimi. Vzory postav se nepřikládají — postavy jsou na snímcích.
 * speak = { name, seconds } když v záběru někdo mluví (rty se mají hýbat; hlas se dodá zvlášť).
 */
export function buildMotionPrompt(shot, assets, series, { mid = false, end = false, speak = null } = {}) {
  const names = (t) => String(t || '').replace(/@([a-z0-9_]+)/gi, '$1')
  const looks = shotAssets(shot, assets).filter((a) => a.prompt?.trim()).map((a) => `${a.key}: ${a.prompt.trim()}`)
  const path = end ? (mid ? 'Start exactly with @start, pass through the moment shown in @mid about halfway and finish exactly with @end.' : 'Start exactly with @start and finish exactly with @end.') : 'Start exactly with @start.'
  return [
    `${path} These pictures are keyframes of one continuous film shot: keep their characters, outfits, props, place, light and framing, and add only the natural motion between them. One continuous take: no cut, no fade, no morphing, no new people or objects, nothing appears or disappears without a cause.`,
    names(shot.meta?.motion || shot.prompt),
    speak ? `${speak.name} says one short sentence during the first ${Math.max(1, Math.ceil(speak.seconds))} seconds: the lips move as in calm speech, then the mouth stays closed. Nobody else moves their lips.` : 'Nobody speaks: all mouths stay closed.',
    'Faces stay calm and serious for the whole shot, as in the keyframes: nobody smiles, laughs, screams or looks frightened.',
    'Wheels: whenever a vehicle moves, both of its wheels roll — spokes, rims and tyre tread visibly rotate in the direction of travel at a speed that matches the motion. A moving vehicle never slides on frozen wheels. When the vehicle stands still, its wheels do not turn.',
    looks.length ? `Who is who in the keyframes:\n${looks.join('\n')}` : '',
    'Soundtrack: only natural ambient sounds and effects of the scene (engine, animals, wind, footsteps). Speech is dubbed later: no audible voices, no narration, no music.',
    styleOf(series),
  ].filter(Boolean).join('\n\n')
}

/** Video (starší režim „omni“). fromImage = přiložen je schválený obrázek jako první snímek (@start). */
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
