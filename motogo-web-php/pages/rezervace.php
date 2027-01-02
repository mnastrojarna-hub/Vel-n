<?php
// ===== MotoGo24 Web PHP — Rezervace =====
// PHP renderuje HTML shell + header/footer, JS zajišťuje interaktivitu
// (kalendář, ceník, mapa, OCR, Stripe platby)

require_once __DIR__ . '/../landing.php';
require_once __DIR__ . '/../crypto-pay.php'; // platba kryptoměnou (volba skrytá, dokud ji Velín nezapne)
require_once __DIR__ . '/../subscription.php'; // čerpání předplatného (bez SQL předplatného nic)
require_once __DIR__ . '/../pay-hold.php'; // lhůta na zaplacení převodem ze serveru (texty se značkou {deadline})

$bc = renderBreadcrumb([['label' => t('breadcrumb.home'), 'href' => '/'], t('breadcrumb.reservation')]);

// Předvyplnění z query stringu
$motoId = $_GET['moto'] ?? '';
$startDate = $_GET['start'] ?? '';
$endDate = $_GET['end'] ?? '';
// Termín z adresy (detail motorky / katalog: ?moto=&start=&end=) jen jako platné YYYY-MM-DD, konec ≥ začátek
// a konec jen se začátkem — jinak se zahodí oba (neplatné datum dřív rozbilo kalendář na NaN).
// Minulost a obsazenost ověří js/rezervace-dates.js (stejný „dnešek“ jako buňky kalendáře).
$rezIso = function ($v) { return is_string($v) && preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $v, $m) && checkdate((int)$m[2], (int)$m[3], (int)$m[1]) ? $v : ''; };
$startDate = $rezIso($startDate);
$endDate = $rezIso($endDate);
if ($endDate !== '' && ($startDate === '' || $endDate < $startDate)) { $startDate = ''; $endDate = ''; }
$delivery = $_GET['delivery'] ?? '';
// Kalkulačka ceny (js/landing-calc-delivery.js) předává i „vrácení jinde“ (?return_delivery=1) — adresy
// samotné jdou přes sessionStorage a do formuláře je doplní js/rezervace-delivery-carry.js.
$returnDelivery = (($_GET['return_delivery'] ?? '') === '1') ? '1' : '';
$resume = $_GET['resume'] ?? '';
// Předvybraná pobočka (CTA z /pobocky/<slug> → ?pobocka=<branches.id>, stejný parametr jako /katalog).
// Jen formát UUID; neznámou pobočku JS tiše ignoruje a ?moto= má přednost (js/pages-rezervace.js).
$rezBranch = $_GET['pobocka'] ?? '';
$rezBranch = (is_string($rezBranch) && preg_match('/^[0-9a-f-]{36}$/iD', $rezBranch)) ? strtolower($rezBranch) : '';
// Návrat ze zamítnuté / zrušené platby (Stripe cancel_url = /rezervace?resume=<id>&payfail=1).
// Zákazník se vrací na krok platby — banner mu nabídne opakování / jinou metodu.
// Renderujeme MIMO #rezervace-app (ten JS přepíše), aby hláška zůstala nahoře.
$payfail = ($_GET['payfail'] ?? '') === '1';
$payfailBanner = $payfail
    ? '<div class="rez-payfail-notice" role="alert" style="margin:0 0 16px;padding:14px 18px;border-radius:12px;background:#fff4e5;border:1px solid #f0b268;color:#8a4b00;font-weight:600;line-height:1.5">'
        . '⚠ ' . te('rez.payfail.notice') . '</div>'
    : '';

$content = '<main id="content"><div class="container">' . $bc .
    '<div class="ccontent pcontent pcontent-wide">' .
    '<h1>' . te('rez.h1') . '</h1>' .
    $payfailBanner .
    '<div id="rezervace-app"><div class="loading-overlay"><span class="spinner"></span> ' . te('rezervace.loading') . '</div></div>' .
    '</div></div></main>';

// i18n payload pro JS — všechny rez.* klíče v aktuálním jazyce. JS používá MG.t().
$rezKeys = [
    'h1','intro.title','intro.specific','intro.bike','intro.benefits',
    'loading.resume','notFound.title','notFound.text','notFound.create',
    'error.loading','error.tryAgain',
    'step.moto','step.date','step.contact','step.location','step.gear','step.agreements',
    'contact.name','contact.street','contact.zip','contact.city','contact.country',
    'contact.countryDefault','contact.email','contact.phone','contact.voucher','contact.apply','contact.required','contact.dob',
    'contact.companyToggle','contact.companyName','contact.companyIco','contact.companyDic','contact.companyAddress',
    'pickup.title','pickup.sub','pickup.recommended','pickup.orCustom',
    'pickup.atRental','pickup.atRentalSub','pickup.delivery','pickup.deliverySub','pickup.deliveryTip',
    'pickup.deliveryAddr','pickup.sameAsDel','pickup.returnOther','pickup.returnTip','pickup.returnAddr','pickup.map','pickup.gps',
    // Samoobslužná pobočka — přistavení/odvoz zablokované s vysvětlením (pages-rezervace-selfservice.js, flag self_service_delivery)
    'pickup.selfServiceNoDelivery','pickup.selfServiceNoDeliveryText',
    // Samoobsluha: vysvětlivka pod časem vyzvednutí (pages-rezervace.js _rezApplySelfServiceTimes)
    'pickup.selfServiceHint',
    // Geolokace + výpočet trasy přistavení/vrácení + mapový picker (pages-rezervace-pricing.js)
    'geo.failed','geo.denied','geo.unavailable','geo.timeout','geo.insecure','geo.unsupported','geo.found',
    'route.delivery','route.return','route.loading','route.error','route.priceLabel','route.fastestFrom','route.driveTime','route.calc',
    'map.title','map.confirm',
    'return.title','return.sub','return.expectedTitle','return.expectedSub','return.stateTitle','return.stateText',
    'gear.intro','gear.rider','gear.riderSub','gear.riderFree','gear.riderOwn',
    'gear.passenger','gear.passengerSub','gear.passengerTip',
    'gear.bootsRider','gear.bootsPassenger','gear.bootsRiderSub','gear.bootsPassengerSub',
    'gear.trailer','gear.trailerSub','gear.perDay',
    'gear.sizeHintGear','gear.sizeHintPassenger','gear.sizeHintBoots','gear.sizeChoose',
    'gear.label.helmet','gear.label.jacket','gear.label.gloves','gear.label.pants','gear.label.boots',
    'gear.item.passengerExtras','gear.item.bootsRider','gear.item.bootsPassenger','gear.item.trailer',
    'gear.item.delivery','gear.item.return',
    'note.toggle','note.placeholder',
    'agree.terms','agree.gdpr','agree.guardian','agree.marketing','agree.photo',
    'cta.continue','cta.continuePay','totalPrice','discount','latePickupDiscount',
    'motoSelect.label','motoSelect.any','branchSelect.label','branchSelect.any',
    'voucher.enter','voucher.duplicate','voucher.verifying','voucher.error',
    'voucher.invalid','voucher.percentOnce','voucher.discountApplied','voucher.voucherApplied',
    'alert.name','alert.dob','alert.street','alert.city','alert.zip','alert.email','alert.phone',
    'alert.terms','alert.gdpr','alert.guardian','alert.dates','alert.moto','alert.pickupTime',
    'alert.minTime','alert.minTimeDelivery','alert.minTimeSelfService','alert.returnTime',
    'alert.bookingOverlap','alert.bookingOverlapOwn','alert.trailerStaffedOnly','alert.trailerOccupied','alert.userDayOverlap','alert.error','alert.saveError',
    'alert.selectSize','alert.gearSize','alert.emailExists','alert.emailMismatch','alert.minRentalDays',
    // Přihlášení / obnova hesla v rezervaci (pages-rezervace-auth.js)
    'auth.returning.title','auth.returning.sub',
    'auth.login.title','auth.login.help','auth.login.submit','auth.login.submitting','auth.login.forgot',
    'auth.forgot.title','auth.forgot.help','auth.forgot.submit','auth.forgot.submitting','auth.forgot.back',
    'auth.otp.title','auth.otp.help','auth.otp.password','auth.otp.password2','auth.otp.submit','auth.otp.submitting',
    'auth.otp.errMissingEmail','auth.otp.errInvalid','auth.otp.errShort','auth.otp.errMismatch','auth.otp.errSave','auth.otp.errSame',
    'auth.email','auth.password','auth.edit','auth.logout',
    'auth.loggedin.title','auth.loggedin.docsOk','auth.loggedin.docsMissing',
    'auth.exists.title','auth.exists.body','auth.exists.btn',
    'auth.err.empty','auth.err.login','auth.err.forgot','auth.err.server',
    // Kalendář (pages-rezervace-calendar.js)
    'cal.month.0','cal.month.1','cal.month.2','cal.month.3','cal.month.4','cal.month.5',
    'cal.month.6','cal.month.7','cal.month.8','cal.month.9','cal.month.10','cal.month.11',
    'cal.dayShort.0','cal.dayShort.1','cal.dayShort.2','cal.dayShort.3','cal.dayShort.4','cal.dayShort.5','cal.dayShort.6',
    'cal.prev','cal.next','cal.legend.free','cal.legend.selected','cal.legend.occupied','cal.legend.unconfirmed',
    'cal.noMotoInRange','cal.freeInRange','cal.pickFromList','cal.selectMoto',
    'cal.rangeOccupied','cal.startSelected','cal.clearSelection','cal.selectedRange',
    // Výběr data platnosti ŘP (pages-rezervace-steps.js)
    'lic.day','lic.month','lic.year',
    // Kamera / scanner dokladů (pages-rezervace-camera.js)
    'cam.docs.id','cam.docs.license','cam.close','cam.hint','cam.shoot','cam.progress','cam.frame','cam.check','cam.use','cam.retake','cam.blurry',
    // Krok 2 — sken/ověření dokladů (pages-rezervace-scan.js)
    'scan.alert.idNumber','scan.alert.licGroup','scan.alert.licNumber','scan.alert.licExpiry','scan.alert.licValid',
    'scan.alert.licConfirm','scan.alert.pwdShort','scan.alert.pwdMismatch','scan.alert.licRequired','scan.alert.notCreated',
    'scan.alert.shopOrderFail','scan.alert.unknownError','scan.alert.shopOrderException','scan.alert.overlapOther','scan.alert.overlapOwn',
    'scan.alert.paymentError','scan.alert.freeConfirmed','scan.alert.paymentFail','scan.alert.genericError',
    'scan.noLicense','scan.processing','scan.skipRest','scan.skipPay','scan.back',
    'scan.introMobile','scan.introDesktop','scan.title','scan.passport','scan.idCard','scan.recommended',
    'scan.photoSide','scan.bothSides','scan.shoot','scan.uploadDevice','scan.front','scan.backSide',
    'scan.shootFront','scan.uploadFront','scan.shootBack','scan.uploadBack','scan.dl','scan.hint',
    'scan.recognizingFrames','scan.uploaded','scan.recognizing','scan.recognized','scan.docNo',
    'scan.allUploaded','scan.fileUploaded','scan.cantUpload','scan.uploadError','scan.mobileMirror',
    // Krok 1 — výbava, doklady, heslo, náhled faktury (pages-rezervace-steps.js)
    'steps.prev','steps.next','steps.photoAria','steps.inCart','steps.qty','steps.less','steps.more','steps.remove','steps.add','steps.noProducts',
    'steps.invReservation','steps.invRental','steps.invDays','steps.invDiscount','steps.invItem','steps.invPrice','steps.invTotal','steps.invRounding','steps.invWaive',
    'steps.verifyAndPay','steps.qrTitle','steps.qrScan','steps.qrBranch','steps.qrValid','steps.docsOkTitle','steps.docsOkText',
    'steps.idTitle','steps.idSub','steps.idDoc','steps.docNumberLabel','steps.docNumberPh','steps.licNumberLabel','steps.licNumberPh',
    'steps.licGroupLabel','steps.licExpiryLabel','steps.licConfirmText','steps.uploadTitle','steps.uploadSub','steps.frontShort','steps.backShort',
    'steps.pwdTitle','steps.pwdSet','steps.pwdSetSub','steps.pwdCreate','steps.pwdCreateSub','steps.pwdPh','steps.pwdConfirmPh',
    'steps.extrasTitle','steps.extrasSub','steps.loadingProducts','steps.invTitle','steps.metaCustomer','steps.metaMotoTerm',
    'steps.metaDelivery','steps.metaReturn','steps.newReservation',
    'steps.cancelBooking','steps.cancelConfirm','steps.cancelFailed','steps.cancelNotCancelable','steps.docsOptionalNote','steps.staffedBranchLabel','steps.staffedBranchNote','steps.docsSpeedupQuestion','steps.docsAlreadyUploaded',
    'steps.pwdChange','steps.pwdCurrentPh','steps.pwdNewPh','steps.pwdSave','steps.pwdChanged','steps.pwdTooShort','steps.pwdMismatch','steps.pwdWrongCurrent',
    'pay.chooseMethod','pay.online','pay.onlineNote','pay.qr','pay.qrNote',
    'qrpay.title','qrpay.sub','qrpay.amount','qrpay.account','qrpay.bank','qrpay.vs','qrpay.deadline','qrpay.note','qrpay.done',
];
$rezI18n = [];
// Věty se lhůtou na zaplacení převodem: značku {deadline} vyplní lhůta ze serveru (pay-hold.php);
// QR obrazovka ji pak upřesní podle odpovědi qr-payment (js/pay-hold.js).
$rezHoldKeys = ['pay.qrNote', 'qrpay.sub', 'qrpay.deadline', 'steps.qrValid'];
foreach ($rezKeys as $k) {
    $v = in_array($k, $rezHoldKeys, true) ? payHoldText('rez.' . $k, 'booking') : t('rez.' . $k);
    if (is_string($v)) $rezI18n['rez.' . $k] = $v;
}
// D1–D6 (2026-10-16): přeložené kódy odmítnutí process-payment u platby rezervace
// (sdílené s úpravou rezervace — editRez.pay.*; mapování v pages-rezervace-scan.js).
foreach (['validationUnavailable','amountMismatch','authRequired','forbidden','notFound','wrongStatus',
          'belowMinimum','roundingUnavailable','inProgress','duplicate','gatewayDown','serverError','cancelled',
          'voucherUnavailable','priceOutdated'] as $k) {
    $v = t('editRez.pay.' . $k);
    if (is_string($v)) $rezI18n['editRez.pay.' . $k] = $v;
}
// Texty pro NOVOU rezervaci, ne pro úpravu (scan.js mapuje kódy na editRez.pay.* — na této
// stránce je nahradí rez.pay.*: below_minimum do nasazení SQL 20261016p1, platba už běží,
// ověření, cena, přihlášení / účet, nenalezená / zrušená rezervace).
foreach (['belowMinimum','roundingUnavailable','inProgress','duplicate','validationUnavailable','amountMismatch',
          'authRequired','forbidden','notFound','wrongStatus','freeUnverified'] as $k) {
    $v = t('rez.pay.' . $k);
    if (is_string($v)) $rezI18n['editRez.pay.' . $k] = $v;
}
// Minimální platba kartou (odpověď majitele 2026-10-16, „i web") — js/card-rounding.js.
foreach (['pay.card.round', 'pay.card.roundNote', 'rez.card.waive'] as $k) {
    $v = t($k);
    if (is_string($v)) $rezI18n[$k] = $v;
}
// Krátké názvy dnů — použité v denním rozpisu ceny (calcPriceBreakdown v api.js).
foreach (['0','1','2','3','4','5','6'] as $dow) {
    $dk = 'dow.short.' . $dow;
    $dv = t($dk);
    if (is_string($dv)) $rezI18n[$dk] = $dv;
}

// Supabase SDK + konfigurace + JS moduly pro rezervaci
// 2026-10-23: js/gear-rental-redirect.js — /rezervace?resume=<výpůjčka výbavy> → stránka výbavy (DESIGN-GEAR §3.5)
$rezervaceJs = '<script>
window.MOTOGO_CONFIG = {
  SUPABASE_URL: ' . json_encode(SUPABASE_URL) . ',
  SUPABASE_ANON_KEY: ' . json_encode(SUPABASE_ANON_KEY) . ',
  LANG: ' . json_encode(function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs') . ',
  CURRENCY: ' . json_encode(function_exists('currencyJsConfig') ? currencyJsConfig() : ['current'=>'CZK','rates'=>[]], JSON_UNESCAPED_UNICODE) . '
};
window.MG_I18N = Object.assign(window.MG_I18N || {}, ' . json_encode($rezI18n, JSON_UNESCAPED_UNICODE) . ');
window.REZERVACE_PARAMS = {
  moto: ' . json_encode($motoId) . ',
  start: ' . json_encode($startDate) . ',
  end: ' . json_encode($endDate) . ',
  delivery: ' . json_encode($delivery) . ',
  returnDelivery: ' . json_encode($returnDelivery) . ',
  resume: ' . json_encode($resume) . ',
  branch: ' . json_encode($rezBranch) . '
};
// Pre-init MG namespace a _rez state PRED nacitanim JS modulu
var MG = window.MG || {};
window.MG = MG;
MG._rez = { startDate: null, endDate: null, motos: [], motoId: "", allBookings: {}, appliedCodes: [], discountAmt: 0 };
</script>
' . payHoldAssets(['rez.qrpay.sub', 'rez.qrpay.deadline']) . '
<script src="' . assetUrl('/js/supabase-sdk.js') . '"></script>
<script src="' . assetUrl('/js/supabase-init.js') . '"></script>
<script src="' . assetUrl('/js/auth-idle-logout.js') . '"></script>
<script src="' . assetUrl('/js/api.js') . '"></script>
<script src="' . assetUrl('/js/components.js') . '"></script>
<script src="' . assetUrl('/js/pages-rezervace.js') . '"></script>
<script src="' . assetUrl('/js/pages-rezervace-auth.js') . '"></script>
<script src="' . assetUrl('/js/pages-rezervace-calendar.js') . '"></script>
<script src="' . assetUrl('/js/pages-rezervace-pricing.js') . '"></script>
<script src="' . assetUrl('/js/pages-rezervace-steps.js') . '"></script>
<script src="' . assetUrl('/js/pages-rezervace-camera.js') . '"></script>
<script src="' . assetUrl('/js/pages-rezervace-scan.js') . '"></script>
<script src="' . assetUrl('/js/card-rounding.js') . '"></script>
<script src="' . assetUrl('/js/delivery-rules.js') . '"></script>
<script src="' . assetUrl('/js/pages-rezervace-selfservice.js') . '"></script>
<script src="' . assetUrl('/js/gear-ss-cap.js') . '"></script>
<script src="' . assetUrl('/js/rezervace-ux.js') . '"></script>
<script src="' . assetUrl('/js/gear-rental-redirect.js') . '" data-gear-url="' . htmlspecialchars(BASE_URL . (function_exists('i18nLocalizePath') ? i18nLocalizePath('/pujceni-obleceni') : '/pujceni-obleceni'), ENT_QUOTES) . '"></script>
<script src="' . assetUrl('/js/rezervace-dates.js') . '"></script>
<script src="' . assetUrl('/js/rezervace-delivery-carry.js') . '"></script>
<script src="' . assetUrl('/js/ai-prefill.js') . '"></script>
<script src="' . assetUrl('/js/rezervace-dayprice.js') . '"></script>
<script src="' . assetUrl('/js/booking-extras.js') . '"></script>
' . cryptoPayAssets(['/js/crypto-pay-rez.js']) . subHookAssets(['/js/subscription-booking-extra.js', '/js/subscription-booking.js']) . '
<script>
// Vynucení min_rental_days / max_rental_days z DB (per-motorka, nastavuje admin ve Velíně).
// Default je 1 den. Hookne se na _rezPickDate (po vyběru rozsahu v kalendáři),
// při překroceni minima zobrazi alert a vyresetuje výběr. Beží JEN když je
// min_rental_days > 1, jinak žádné omezeni.
(function(){
  function dayCount(s, e){ return Math.round((new Date(e) - new Date(s)) / 86400000) + 1; }
  function selectedMoto(){
    var r = MG._rez || {}; var id = r.motoId; if (!id) return null;
    var list = r.motos || []; for (var i=0;i<list.length;i++) if (list[i].id===id) return list[i];
    return null;
  }
  function validateMinDays(){
    var r = MG._rez || {}; if (!r.startDate || !r.endDate) return true;
    var m = selectedMoto(); if (!m) return true;
    var minDays = parseInt(m.min_rental_days, 10) || 1;
    var n = dayCount(r.startDate, r.endDate);
    // 2026-10-11: i maximální délka z Velína (max_rental_days), dřív šlo rezervovat libovolně dlouho
    var maxDays = parseInt(m.max_rental_days, 10) || 0;
    if (maxDays > 0 && n > maxDays) {
      var lg = ((window.MOTOGO_CONFIG || {}).LANG || document.documentElement.lang || "cs").slice(0, 2);
      var mx = { cs: "Maximální délka pronájmu této motorky je {n} dní. Zvolte prosím kratší termín.",
        en: "The maximum rental for this bike is {n} days. Please choose a shorter period.",
        de: "Dieses Motorrad vermieten wir für höchstens {n} Tage. Bitte wähle einen kürzeren Zeitraum.",
        es: "Esta moto se alquila como máximo {n} días. Elige un periodo más corto.",
        fr: "Cette moto se loue au maximum {n} jours. Choisis une période plus courte.",
        nl: "Deze motor verhuren we voor maximaal {n} dagen. Kies een kortere periode.",
        pl: "Ten motocykl wypożyczamy na maksymalnie {n} dni. Wybierz krótszy termin.",
        uk: "Цей мотоцикл здаємо щонайбільше на {n} дн. Обери коротший термін." };
      alert((mx[lg] || mx.cs).replace("{n}", maxDays));
      if (typeof MG._rezResetDates === "function") MG._rezResetDates();
      return false;
    }
    if (minDays <= 1) return true;
    if (n < minDays) {
      var msg = (MG.t && MG.t("rez.alert.minRentalDays", { count: minDays }))
        || ("Minimální délka pronájmu této motorky je " + minDays + " dní. Zvolte prosím delší termín.");
      alert(msg);
      if (typeof MG._rezResetDates === "function") MG._rezResetDates();
      return false;
    }
    return true;
  }
  function hookPickDate(){
    if (!MG._rezPickDate || MG._rezPickDate._minDaysHooked) return;
    var orig = MG._rezPickDate;
    MG._rezPickDate = function(e){
      orig.call(this, e);
      validateMinDays();
    };
    MG._rezPickDate._minDaysHooked = true;
  }
  function tryHook(){
    if (MG && MG._rezPickDate) { hookPickDate(); return; }
    setTimeout(tryHook, 100);
  }
  tryHook();
})();
// Spustit inicializaci po načtení všech JS souborů
(function(){
  function tryInit(){
    if(window.sb && MG._rezInit){ MG._rezInit(); }
    else { setTimeout(tryInit, 100); }
  }
  if(document.readyState === "loading"){
    document.addEventListener("DOMContentLoaded", function(){ setTimeout(tryInit, 100); });
  } else { setTimeout(tryInit, 100); }
})();
</script>';

// Landing v2 vzhled formuláře — JEN prezentace (css/rezervace-v2.css + js/rezervace-v2.js, logika beze změny);
// mimo v2 (?landing=v1) se meta nemění → stránka je stejná jako dřív.
// css/rezervace-dates.css = sbalený krok 2, ceny u dnů, zvýraznění „Pokračovat“ (js/rezervace-dates.js,
// -dayprice.js, -next.js); js/rezervace-next.js jen ve v2 (tlačítko souhrnu .rz-sum-go je jen tam).
$rezV2Meta = landingV2Enabled() ? ['styles' => ['/css/rezervace-v2.css', '/css/rezervace-ux.css', '/css/rezervace-dates.css'], 'scripts' => ['/js/rezervace-v2.js', '/js/rezervace-next.js'], 'body_class' => 'rez-v2'] : ['styles' => ['/css/rezervace-ux.css', '/css/rezervace-dates.css']];
renderPage(t('rezervace.title'), $content . $rezervaceJs, '/rezervace', $rezV2Meta + [
    'description' => t('rezervace.description'),
    'keywords' => t('rezervace.keywords'),
    'robots' => 'noindex,follow',
]);
