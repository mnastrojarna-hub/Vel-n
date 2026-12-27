// Vlastní značka vyloučená v celém účtu: co chybí a jaké zápisové operace vzniknou (bez sítě).
import test from 'node:test'
import assert from 'node:assert/strict'
import { BRAND_WORDS, ACCOUNT_WORDS, missingWords, listOperations } from '../src/ads/brandList.js'
import { FAR_CITY_WORDS } from '../src/ads/farCities.js'

test('missingWords: porovnává bez ohledu na velikost písmen a mezery, cizí slova nevadí', () => {
  assert.deepEqual(missingWords(ACCOUNT_WORDS), [])
  assert.deepEqual(missingWords(['MotoGo', ' moto  go ', 'bazar'], ['motogo', 'moto go', 'motogo24']), ['motogo24'])
  assert.equal(missingWords([]).length, BRAND_WORDS.length + FAR_CITY_WORDS.length)
})

test('seznam ještě není: založí ho, naplní a připojí k účtu jedním zápisem', () => {
  const { ops, missing } = listOperations('123-456-7890', { set: null, attached: false, words: [] })
  assert.equal(missing.length, ACCOUNT_WORDS.length)
  assert.equal(ops.length, ACCOUNT_WORDS.length + 2)
  const set = 'customers/1234567890/sharedSets/-1'
  assert.deepEqual(ops[0].sharedSetOperation.create, { resourceName: set, name: 'Vlastní značka (celý účet)', type: 'ACCOUNT_LEVEL_NEGATIVE_KEYWORDS' })
  assert.deepEqual(ops[1].sharedCriterionOperation.create, { sharedSet: set, keyword: { text: BRAND_WORDS[0], matchType: 'PHRASE' } })
  assert.deepEqual(ops.at(-1).customerNegativeCriterionOperation.create, { negativeKeywordList: { sharedSet: set } })
})

test('seznam existuje a je připojený: jen doplní chybějící slova, nic nemaže', () => {
  const set = 'customers/1/sharedSets/77'
  const { ops, missing } = listOperations('1', { set, attached: true, words: ['motogo', 'moto go', 'motogo24', 'motogo24.cz', 'motogou', 'cizí slovo'] })
  assert.deepEqual(missing, ['moto go24', 'moto gou', 'moto.go', 'motogo.cz', 'motogo24.com', ...FAR_CITY_WORDS])
  assert.equal(ops.length, missing.length)
  assert.ok(ops.every((o) => o.sharedCriterionOperation?.create?.sharedSet === set))
  assert.ok(!JSON.stringify(ops).includes('remove'))
})

test('vše na místě: žádný zápis; seznam bez připojení se jen připojí', () => {
  assert.equal(listOperations('1', { set: 'customers/1/sharedSets/7', attached: true, words: ACCOUNT_WORDS }).ops.length, 0)
  const { ops } = listOperations('1', { set: 'customers/1/sharedSets/7', attached: false, words: ACCOUNT_WORDS })
  assert.deepEqual(ops, [{ customerNegativeCriterionOperation: { create: { negativeKeywordList: { sharedSet: 'customers/1/sharedSets/7' } } } }])
})

test('tvary značky projdou pojistkou návrhů jako vlastní značka (necílí se na ně)', () => {
  for (const w of BRAND_WORDS) assert.match(w, /moto\s*\.?\s*go/i)
})
