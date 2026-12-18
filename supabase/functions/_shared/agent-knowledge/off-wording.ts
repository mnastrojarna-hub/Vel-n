// ===== _shared/agent-knowledge/off-wording.ts =====
// Vypnutá služba = MLČET (majitel 2026-12-17: „radši když je to vypnutý, tak mlčet“). Jediné místo s formulací pro
// web, aplikaci i agenta zpráv: agent o vypnuté věci sám nemluví, neříká „chystáme / připravujeme / zatím“, neuvádí
// ceny ani odkazy; na přímý dotaz řekne jen, že to teď v nabídce není, a nabídne, co nabídnout jde.

/** Zakázaná slova u vypnuté služby (do pokynů). */
export const OFF_NO_PROMISE_CS = 'Neříkej „chystáme“, „připravujeme“, „brzy“, „zatím“ ani žádný termín spuštění.'

/** Věta zákazníkovi na přímý dotaz na předplatné při vypnutém prodeji. */
export const SUB_OFF_REPLY_CS = 'Předplatné teď v nabídce nemáme.'

/** Pokyn ke kryptoměně při vypnutém přepínači kanálu. */
export function cryptoOffCs(bankHere: boolean): string {
  return `sám ji NIKDY nezmiňuj. Na přímý dotaz řekni jen, že kryptoměnou teď platit nejde, a nabídni, čím platit jde: kartou${bankHere ? ' nebo QR kódem / převodem' : ' (na webu i QR kódem / převodem)'}. ${OFF_NO_PROMISE_CS}`
}

/** Pokyn k výpůjčce samotné výbavy, když je služba ve Velínu vypnutá. */
export const GEAR_OFF_CS = `služba je ve Velínu VYPNUTÁ — sám ji nezmiňuj a nenabízej; na přímý dotaz řekni jen, že výpůjčku samotné výbavy teď v nabídce nemáme (k rezervaci motorky je výbava řidiče v ceně). ${OFF_NO_PROMISE_CS}`
