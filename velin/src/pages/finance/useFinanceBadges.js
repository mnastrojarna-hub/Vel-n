import { useEffect, useState } from 'react'
import { subscribeBankBadge } from '../accounting/bank/bankBadgeStore'
import { subscribeCryptoBadge } from '../accounting/crypto/cryptoBadgeStore'

const text = (b) => b.count || (b.alert ? '!' : null)
/** Odznaky záložek Banka a Krypto: počet věcí k vyřešení, „!“ = něco nefunguje, null = nic. */
export function useFinanceBadges() {
  const [bank, setBank] = useState({ count: 0, alert: false })
  const [crypto, setCrypto] = useState({ count: 0, alert: false })
  useEffect(() => subscribeBankBadge(setBank), [])
  useEffect(() => subscribeCryptoBadge(setCrypto), [])
  return { Banka: text(bank), Krypto: text(crypto) }
}
