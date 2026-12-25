import test from 'node:test'
import assert from 'node:assert/strict'
import { pronounce, spokenText, subtitleWords } from '../src/studio/tts.js'
import { hardIssues, lengthRule } from '../src/studio/context.js'
import { isBusy } from '../src/studio/kling.js'
import { scoreVoice, similarity } from '../src/studio/voice.js'

test('hlas dostane výslovnost, delší výraz má přednost a uvnitř slova se nemění', () => {
  const dict = 'MotoGo = motogou\nMotoGo24 = motogou dvacet čtyři'
  assert.equal(pronounce('Já jet motogo24, ne MotoGo.', dict), 'Já jet motogou dvacet čtyři, ne motogou.')
  assert.equal(pronounce('MotoGoška', dict), 'MotoGoška')
  assert.equal(spokenText({ text: 'MotoGo dobrý.', say: '' }, {}), 'motogou dobrý.')
  assert.equal(spokenText({ text: 'Harley dobrý.', say: 'Hárly dobrý.' }, {}), 'Hárly dobrý.')
})

test('titulek ukazuje původní slova a drží se času hlasu', () => {
  const w = (text, start, end) => ({ text, start, end })
  const spoken = [w('motogou', 0, 0.6), w('dvacet', 0.6, 1), w('čtyři', 1, 1.4), w('dobrý.', 1.5, 2)]
  const r = subtitleWords('MotoGo24 dobrý.', spoken)
  assert.deepEqual(r.map((x) => x.text), ['MotoGo24', 'dobrý.'])
  assert.equal(r[0].start, 0)
  assert.ok(r[1].start > 0.6 && r[1].start < 1.6 && Math.abs(r[1].end - 2) < 0.01)
  assert.deepEqual(subtitleWords('Bháj!', [w('Bháj!', 0.1, 0.5)]), [w('Bháj!', 0.1, 0.5)])
  assert.deepEqual(subtitleWords('Ahoj', []), [])
})

test('scénář: délka dílu a zápis pro hlas se hlídají počítáním', () => {
  const shot = (o = {}) => ({ duration_s: 5, line: 'Já opravit.', say: 'Já opravit.', ...o })
  const six = Array.from({ length: 6 }, () => shot())
  assert.deepEqual(hardIssues({ shots: six }, 30), [])
  assert.equal(hardIssues({ shots: [...six, ...six] }, 30)[0].severity, 'block')
  assert.match(hardIssues({ shots: [...six.slice(1), shot({ line: 'MotoGo24', say: 'MotoGo24' })] }, 30)[0].problem, /foneticky/)
  assert.match(hardIssues({ shots: [...six.slice(1), shot({ say: '' })] }, 30)[0].problem, /Chybí/)
  assert.deepEqual(hardIssues({ shots: [...six.slice(1), shot({ line: '', say: '' })] }, 30), [])
  assert.match(lengthRule(30), /asi 6 záběrů/)
})

test('hlas: bližší přízvuk vyhrává nad oblíbeností; podobnost textu nehledí na diakritiku', () => {
  const role = { ages: ['old'] }
  assert.ok(scoreVoice({ usage_character_count_1y: 10 }, 0, role) > scoreVoice({ usage_character_count_1y: 1e9, age: 'old' }, 5, role))
  assert.equal(similarity('Já opravit!', 'ja opravit'), 1)
  assert.ok(similarity('Já opravit motor', 'hello my friend') < 0.4)
})

test('Kling: na došlý kredit ani zamítnutý obsah se nečeká, na plnou frontu ano', () => {
  for (const [st, code] of [[429, 1102], [429, 1101], [400, 1301], [401, 1002], [429, 1304]]) assert.equal(isBusy(st, code), false)
  for (const [st, code] of [[429, 1303], [429, 1302], [429, 0], [503, 5001], [0, 0]]) assert.equal(isBusy(st, code), true)
})
