// Platba kryptoměnou — zpevnění serveru 2026-12-14 (strop požadavků, souběh, převod viděný
// v síti, vypršelý odkaz vratky) — cs, en, de, es. Další jazyky: `translations_ext_70_crypto_f.dart`.

const Map<String, Map<String, String>> translationsExt70CryptoE = {
  'cs': {
    'cryptoTooManyBody': 'Platbu kryptoměnou jsi zkoušel(a) založit příliš mnohokrát za sebou. Počkej chvíli a zkus to znovu, nebo zaplať kartou.',
    'cryptoConflictBody': 'Jiný požadavek na tuhle platbu se právě zakládá. Počkej chvilku a zkus to znovu.',
    'cryptoStateSeen': 'Platbu vidíme v síti, čekáme na potvrzení',
    'cryptoSeenLine': 'Vidíme v síti (zatím nepotvrzeno): {amount}',
    'cryptoRefundLinkExpired': 'Odkaz pro zadání adresy vratky už vypršel. Nový ti pošleme e-mailem — adresu pak zadáš přes něj.',
    'subWhy_crypto_too_many': 'Platbu kryptoměnou jsi zkoušel(a) založit příliš mnohokrát za sebou.',
    'subHow_crypto_too_many': 'Počkej chvíli a zkus to znovu, zaplať kartou, nebo platbu dokonči na webu.',
    'subWhy_crypto_conflict': 'Jiný požadavek na tuhle platbu se právě zakládá.',
    'subHow_crypto_conflict': 'Počkej chvilku a zkus to znovu.',
  },
  'en': {
    'cryptoTooManyBody': 'You’ve tried to start a crypto payment too many times in a row. Wait a while and try again, or pay by card.',
    'cryptoConflictBody': 'Another request for this payment is being created right now. Wait a moment and try again.',
    'cryptoStateSeen': 'We can see the payment on the network, waiting for confirmation',
    'cryptoSeenLine': 'Seen on the network (not confirmed yet): {amount}',
    'cryptoRefundLinkExpired': 'The link for entering your refund address has expired. We’ll email you a new one — then enter the address through it.',
    'subWhy_crypto_too_many': 'You’ve tried to start a crypto payment too many times in a row.',
    'subHow_crypto_too_many': 'Wait a while and try again, pay by card, or complete the payment on the website.',
    'subWhy_crypto_conflict': 'Another request for this payment is being created right now.',
    'subHow_crypto_conflict': 'Wait a moment and try again.',
  },
  'de': {
    'cryptoTooManyBody': 'Du hast zu oft hintereinander versucht, eine Zahlung mit Kryptowährung zu starten. Warte einen Moment und versuch es noch einmal, oder zahle mit Karte.',
    'cryptoConflictBody': 'Eine andere Anfrage für diese Zahlung wird gerade angelegt. Warte einen Moment und versuch es noch einmal.',
    'cryptoStateSeen': 'Wir sehen die Zahlung im Netzwerk, warte auf Bestätigung',
    'cryptoSeenLine': 'Im Netzwerk gesehen (noch nicht bestätigt): {amount}',
    'cryptoRefundLinkExpired': 'Der Link zur Eingabe deiner Erstattungsadresse ist abgelaufen. Wir schicken dir per E-Mail einen neuen — darüber gibst du die Adresse dann ein.',
    'subWhy_crypto_too_many': 'Du hast zu oft hintereinander versucht, eine Zahlung mit Kryptowährung zu starten.',
    'subHow_crypto_too_many': 'Warte einen Moment und versuch es noch einmal, zahle per Karte oder schließe die Zahlung auf der Website ab.',
    'subWhy_crypto_conflict': 'Eine andere Anfrage für diese Zahlung wird gerade angelegt.',
    'subHow_crypto_conflict': 'Warte einen Moment und versuch es noch einmal.',
  },
  'es': {
    'cryptoTooManyBody': 'Has intentado iniciar el pago con criptomoneda demasiadas veces seguidas. Espera un rato e inténtalo de nuevo, o paga con tarjeta.',
    'cryptoConflictBody': 'Ahora mismo se está creando otra solicitud para este pago. Espera un momento e inténtalo de nuevo.',
    'cryptoStateSeen': 'Vemos el pago en la red, esperando la confirmación',
    'cryptoSeenLine': 'Visto en la red (aún sin confirmar): {amount}',
    'cryptoRefundLinkExpired': 'El enlace para indicar la dirección del reembolso ha caducado. Te enviaremos uno nuevo por e-mail; después indica la dirección a través de él.',
    'subWhy_crypto_too_many': 'Has intentado iniciar el pago con criptomoneda demasiadas veces seguidas.',
    'subHow_crypto_too_many': 'Espera un rato e inténtalo de nuevo, paga con tarjeta o completa el pago en la web.',
    'subWhy_crypto_conflict': 'Ahora mismo se está creando otra solicitud para este pago.',
    'subHow_crypto_conflict': 'Espera un momento e inténtalo de nuevo.',
  },
};
