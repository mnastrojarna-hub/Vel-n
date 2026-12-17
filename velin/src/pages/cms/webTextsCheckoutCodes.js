// Pokladna e-shopu — slevový kód / dárkový poukaz a firemní údaje (sjednocení plateb 2026-12-18; na webu jen se
// zapnutým přepínačem checkout_parity_web). Klíče = motogo-web-php/lang/cs.php checkout.codes.* / checkout.company.*.
export const OBJEDNAVKA_CODES_SECTIONS = [
    {
      id: 'codes', label: 'Slevový kód a dárkový poukaz',
      fields: [
        { key: "web.layout.checkout.codes.discount", label: "codes.discount", default: "Sleva" },
        { key: "web.layout.checkout.codes.voucherNote", label: "codes.voucherNote", type: 'textarea', default: "Dárkový poukaz se uplatní celý — pokud je jeho hodnota vyšší než cena objednávky, zbytek propadá." },
        { key: "web.layout.checkout.codes.voucherRest", label: "codes.voucherRest", type: 'textarea', default: "Z poukazu {code} propadne {rest}: poukaz se uplatní celý a zbytek jeho hodnoty už nepůjde použít." },
        { key: "web.layout.checkout.codes.inUse", label: "codes.inUse", type: 'textarea', default: "Tento poukaz už čeká v jiné nezaplacené objednávce nebo rezervaci." },
        { key: "web.layout.checkout.codes.slevomat", label: "codes.slevomat", default: "Kód ze Slevomatu platí jen na půjčení motorky." },
        { key: "web.layout.checkout.codes.off", label: "codes.off", type: 'textarea', default: "Slevový kód ani poukaz teď v pokladně uplatnit nejde. Objednávku můžete dokončit bez něj." },
        { key: "web.layout.checkout.codes.free", label: "codes.free", default: "Objednávku pokrývá sleva celou — nic neplatíte." },
        { key: "web.layout.checkout.codes.freeBtn", label: "codes.freeBtn", default: "Dokončit objednávku" },
        { key: "web.layout.checkout.codes.wait", label: "codes.wait", default: "Ještě ověřujeme kód — zkuste to prosím za okamžik." },
      ]
    },
    {
      id: 'company', label: 'Firemní údaje na dokladu',
      fields: [
        { key: "web.layout.checkout.company.err", label: "company.err", default: "Vyplňte prosím název firmy nebo IČO." },
        { key: "web.layout.checkout.company.errIco", label: "company.errIco", default: "IČO nemá platný tvar." },
        { key: "web.layout.checkout.company.errDic", label: "company.errDic", default: "DIČ nemá platný tvar." },
        { key: "web.layout.checkout.company.errSave", label: "company.errSave", default: "Firemní údaje se nepodařilo uložit. Zkuste to prosím znovu." },
      ]
    },
]
