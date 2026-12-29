// Stav a platba rezervace motorky založené ve Velínu (NewBookingModal, NewBookingFromCalendar).
// Nezaplacená = stejně jako výpůjčka jen výbavy (RPC admin_create_gear_booking): „Čeká na platbu“ a zdroj 'velin'
// → server ji po lhůtě sám neruší a kódy ke kóji vydá až po potvrzení platby v detailu.
// (Dřív se posílalo payment_status 'pending', které databáze nezná — uložení vždy skončilo chybou.)
export const newBookingState = (paid) => (paid
  ? { status: 'reserved', payment_status: 'paid' }
  : { status: 'pending', payment_status: 'unpaid', booking_source: 'velin', source: 'velin' })

export const PAID_HINT = 'Rezervace bude označena jako zaplacená'
export const UNPAID_HINT = 'Rezervace bude čekat na platbu — termín drží, dokud ji v detailu nepotvrdíte nebo nezrušíte'
