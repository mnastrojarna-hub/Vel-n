// ===== _shared/crypto/qr.ts =====
// Matice QR kódu (úroveň M) jako pole řetězců „0/1“ — web i appka ji kreslí LOKÁLNĚ (žádná cizí služba
// typu api.qrserver.com, která by mohla adresu zaměnit; K1 §8). Obsah: odkaz pro peněženku u BTC/LTC/DGB
// (`bitcoin:<adresa>?amount=<částka>`), u tokenů jen adresa (síť určuje peněženka, částku zadá zákazník).
import qrcode from 'https://esm.sh/qrcode-generator@1.4.4'
import { type AssetCode, payUri } from './assets.ts'

export function qrMatrix(text: string): string[] {
  const q = qrcode(0, 'M')
  q.addData(text)
  q.make()
  const n = q.getModuleCount()
  const rows: string[] = []
  for (let r = 0; r < n; r++) {
    let s = ''
    for (let c = 0; c < n; c++) s += q.isDark(r, c) ? '1' : '0'
    rows.push(s)
  }
  return rows
}

/** Obsah QR + odkaz pro peněženku pro požadavek. */
export function qrFor(asset: AssetCode, address: string, amount: string): { pay_uri: string | null; qr_text: string; qr: string[] } {
  const uri = payUri(asset, address, amount)
  const text = uri ?? address
  return { pay_uri: uri, qr_text: text, qr: qrMatrix(text) }
}
