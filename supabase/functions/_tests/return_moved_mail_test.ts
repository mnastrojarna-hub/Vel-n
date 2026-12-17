// ===== _tests/return_moved_mail_test.ts =====
// Mail „rezervace upravena“ u výměny motorky s přesunutým odvozem (SQL 20261215b4, send-booking-email/return-moved.ts).
import { isReturnMoved, RETURN_MOVED_LANGS, RETURN_MOVED_MARK, returnMovedNote, SWAP_MOVED_MARK, swapMovedNote } from '../send-booking-email/return-moved.ts'
import { renderEmail, type Lang } from '../send-booking-email/i18n.ts'

const LANGS: Lang[] = ['cs', 'en', 'de', 'nl', 'es', 'fr', 'pl', 'uk']
const base = {
  booking_number: 'AB12CD34', motorcycle: 'Stará', original_motorcycle: 'Stará', start_date: '20. 12. 2026', original_start_date: '20. 12. 2026',
  end_date: '22. 12. 2026', original_end_date: '25. 12. 2026', total_price: '3 000 Kč', original_total_price: '7 800 Kč',
  pickup_method: 'store', original_pickup_method: 'store', return_method: 'store', original_return_method: 'delivery',
  return_address: '', original_return_address: 'Brno, Testovací 7', price_difference: '0',
}
function ok(c: boolean, msg: string) { if (!c) throw new Error(msg) }

Deno.test('return moved: věta existuje ve všech 8 jazycích, nese adresu i novou motorku a značku', () => {
  ok(JSON.stringify([...RETURN_MOVED_LANGS].sort()) === JSON.stringify([...LANGS].sort()), 'jazyky')
  for (const l of LANGS) {
    const n = returnMovedNote(l, { return_moved: true, return_moved_address: 'Brno, Testovací 7', return_moved_motorcycle: 'Nová 900' })
    ok(n.startsWith(RETURN_MOVED_MARK) && n.includes('Brno, Testovací 7') && n.includes('Nová 900'), `věta ${l}`)
  }
  ok(returnMovedNote('xx', { return_moved: 'true' }).includes('Sjednaný odvoz'), 'neznámý jazyk → čeština')
})

Deno.test('return moved: bez příznaku nic; příznak true / "true"; adresa se escapuje; prázdná adresa a motorka věty nerozbijí', () => {
  ok(returnMovedNote('cs', {}) === '' && returnMovedNote('cs', { return_moved: '' }) === '' && returnMovedNote('cs', { return_moved: 'false' }) === '', 'bez příznaku')
  ok(isReturnMoved(true) && isReturnMoved('true') && isReturnMoved(' TRUE ') && !isReturnMoved(null) && !isReturnMoved('1'), 'příznak')
  const n = returnMovedNote('cs', { return_moved: true, return_moved_address: '<b>x</b> & "y"' })
  ok(!n.includes('<b>x</b>') && n.includes('&lt;b&gt;x&lt;/b&gt; &amp; &quot;y&quot;'), 'escape')
  for (const l of LANGS) {
    const e = returnMovedNote(l, { return_moved: true })
    ok(e.length > 40 && !e.includes('undefined') && !e.includes('<strong></strong>'), `prázdné ${l}`)
  }
})

Deno.test('return moved: vestavěný mail booking_modified větu obsahuje jen s příznakem (8 jazyků)', () => {
  for (const l of LANGS) {
    const plain = renderEmail('booking_modified', l, { ...base })
    ok(!!plain && !plain.body.includes(RETURN_MOVED_MARK), `bez příznaku ${l}`)
    const moved = renderEmail('booking_modified', l, { ...base, return_moved: 'true', return_moved_address: 'Brno, Testovací 7', return_moved_motorcycle: 'Nová 900' })
    ok(!!moved && moved.body.includes(RETURN_MOVED_MARK) && moved.body.includes('Nová 900'), `s příznakem ${l}`)
    ok(moved!.body.replace(/<p><!--mg-return-moved-->[\s\S]*?<\/p>/, '') === plain!.body, `zbytek mailu beze změny ${l}`)
  }
})

Deno.test('swap moved: věta „část ceny přešla, nejde o vratku“ v 8 jazycích, jen s příznakem a částkou; vestavěný mail ji nese', () => {
  for (const l of LANGS) {
    const n = swapMovedNote(l, { swap_split: 'true', swap_moved_amount: '4 800 Kč', swap_new_motorcycle: 'Nová 900' })
    ok(n.startsWith(SWAP_MOVED_MARK) && n.includes('4 800 Kč') && n.includes('Nová 900'), `věta ${l}`)
    ok(swapMovedNote(l, { swap_split: 'true', swap_moved_amount: '' }) === '' && swapMovedNote(l, { swap_moved_amount: '4 800 Kč' }) === '', `bez příznaku / částky ${l}`)
    const plain = renderEmail('booking_modified', l, { ...base })
    const both = renderEmail('booking_modified', l, { ...base, swap_split: 'true', swap_moved_amount: '4 800 Kč', swap_new_motorcycle: 'Nová 900',
      return_moved: 'true', return_moved_address: 'Brno, Testovací 7', return_moved_motorcycle: 'Nová 900' })
    ok(!!both && both.body.includes(SWAP_MOVED_MARK) && both.body.includes(RETURN_MOVED_MARK) && !plain!.body.includes(SWAP_MOVED_MARK), `mail ${l}`)
    ok(both!.body.replace(/<p><!--mg-(return|swap)-moved-->[\s\S]*?<\/p>/g, '') === plain!.body, `zbytek mailu beze změny ${l}`)
  }
  ok(swapMovedNote('cs', { swap_split: true, swap_moved_amount: '0 Kč' }) === '', 'nula')
})
