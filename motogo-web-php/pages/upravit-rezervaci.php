<?php
require_once __DIR__ . '/../bank-qr.php'; // doplatek úpravy QR kódem / převodem
require_once __DIR__ . '/../crypto-pay.php'; // doplatek úpravy kryptoměnou (skrytý, dokud ho Velín nezapne)
require_once __DIR__ . '/../subscription.php'; // výpůjčky z předplatného (bez SQL předplatného nic)

// ===== MotoGo24 Web PHP — Upravit rezervaci =====
// PHP renderuje shell + i18n payload, JS řeší login + edit/cancel/extend/shorten flow.

require_once __DIR__ . '/../landing.php'; // landingV2Enabled() — vzhled v2 (css/upravit-rezervaci-v2.css)

$bc = renderBreadcrumb([['label' => t('breadcrumb.home'), 'href' => '/'], t('breadcrumb.editReservation')]);

// Předvyplnění z query stringu (např. po kliku z e-mailu).
$bookingId = $_GET['booking'] ?? '';
$resetToken = $_GET['reset'] ?? '';

$content = '<main id="content"><div class="container">' . $bc .
    '<div class="ccontent pcontent">' .
    // Lokalizovaný <h1> už v shellu (JS ho po načtení nahradí stejným nadpisem) — jinak by components.php
    // doplnil český záložní „MotoGo24 — půjčovna motorek" nad drobečkovou navigaci ve všech jazycích.
    '<div id="edit-rez-app"><h1>' . tc('editRez.h1') . '</h1><div class="loading-overlay"><span class="spinner"></span> ' . te('editRez.loading') . '</div></div>' .
    '</div></div></main>';

// i18n payload pro JS — všechny editRez.* + rez.alert.* + storno klíče.
$keys = [
    'editRez.h1','editRez.intro','editRez.loading',
    'editRez.login.title','editRez.login.help','editRez.login.email','editRez.login.password',
    'editRez.login.submit','editRez.login.submitting','editRez.login.error',
    'editRez.login.forgot','editRez.login.tip',
    'editRez.forgot.title','editRez.forgot.help','editRez.forgot.bookingId','editRez.forgot.email',
    'editRez.forgot.submit','editRez.forgot.submitting','editRez.forgot.success','editRez.forgot.error','editRez.forgot.back',
    'editRez.reset.title','editRez.reset.help','editRez.reset.otpHelp','editRez.reset.otpCode','editRez.reset.otpInvalid',
    'editRez.reset.password','editRez.reset.password2',
    'editRez.reset.submit','editRez.reset.submitting','editRez.reset.success','editRez.reset.error',
    'editRez.reset.tooShort','editRez.reset.mismatch',
    'editRez.list.title','editRez.list.shopTitle','editRez.list.vouchersTitle',
    'editRez.list.empty','editRez.list.openNew','editRez.list.choose','editRez.logout',
    'editRez.status.pending','editRez.status.reserved','editRez.status.upcoming','editRez.status.active','editRez.status.completed','editRez.status.cancelled',
    'editRez.filter.all','editRez.filter.active','editRez.filter.upcoming','editRez.filter.completed','editRez.filter.cancelled',
    'editRez.shopStatus.new','editRez.shopStatus.confirmed','editRez.shopStatus.processing','editRez.shopStatus.shipped',
    'editRez.shopStatus.delivered','editRez.shopStatus.cancelled','editRez.shopStatus.returned','editRez.shopStatus.refunded',
    'editRez.voucherStatus.active','editRez.voucherStatus.redeemed','editRez.voucherStatus.expired','editRez.voucherStatus.cancelled',
    'editRez.doc.title','editRez.doc.empty','editRez.doc.download','editRez.doc.notAvailable','editRez.doc.close',
    'editRez.doc.type.proforma','editRez.doc.type.advance','editRez.doc.type.final','editRez.doc.type.issued',
    'editRez.doc.type.payment_receipt','editRez.doc.type.shop_proforma','editRez.doc.type.shop_final',
    'editRez.doc.type.credit_note','editRez.doc.type.contract','editRez.doc.type.vop','editRez.doc.type.protocol',
    'editRez.doc.type.invoice_advance','editRez.doc.type.invoice_final','editRez.doc.type.invoice_shop',
    'editRez.doc.type.unknown','editRez.doc.type.rental_contract','editRez.doc.type.handover_protocol',
    'editRez.doc.uploadTitle','editRez.doc.uploadHelp','editRez.doc.idLabel','editRez.doc.licenseLabel',
    'editRez.doc.uploadBtn','editRez.doc.updateBtn','editRez.doc.scanBtn','editRez.doc.galleryBtn','editRez.doc.archiveTitle','editRez.doc.passportAlt',
    'editRez.doc.finishBtn','editRez.doc.finishHelp','editRez.doc.finishSaving','editRez.doc.finishDone',
    'editRez.doc.finishCodesSent','editRez.doc.finishMissing','editRez.doc.finishError','editRez.doc.savedOk',
    'editRez.doc.uploadingMsg','editRez.doc.scanOk','editRez.doc.scanFail',
    'editRez.doc.gateIntro','editRez.doc.gateIdentity','editRez.doc.gateLicense','editRez.doc.gateDob','editRez.doc.gateAge',
    'editRez.doc.gateExpiry','editRez.doc.gateExpired','editRez.doc.gateGroupMissing','editRez.doc.gateGroup','editRez.doc.gateSwap',
    // Skupina ŘP + platnost při dodatečném nahrání dokladů
    'editRez.doc.licTitle','editRez.doc.licHelp','editRez.doc.licGroupLabel','editRez.doc.licExpiryLabel',
    'editRez.doc.licNone','editRez.doc.licSaved','editRez.doc.licSaveErr','editRez.doc.licExpiryInvalid',
    // Generický potvrzovací dialog (Ano/Ne) + GPS fallback
    'editRez.confirm.yes','editRez.confirm.no','rez.geo.failed',
    'editRez.detail.title','editRez.detail.bookingId','editRez.detail.moto','editRez.detail.dates',
    'editRez.detail.pickup','editRez.detail.return','editRez.detail.totalPaid','editRez.detail.daysCount',
    'editRez.tab.detail','editRez.tab.extend','editRez.tab.shorten','editRez.tab.cancel',
    'editRez.tab.moto','editRez.tab.location','editRez.tab.docs','editRez.tab.move',

    // Posun termínu (zdarma)
    'editRez.move.title','editRez.move.help','editRez.move.cta','editRez.move.confirming',
    'editRez.move.success','editRez.move.occupiedRange','editRez.move.legendNew',
    'editRez.move.errLength','editRez.move.errNoChange','editRez.move.errCustomerOverlap',

    // Výměna motorky (uprostřed rezervace)
    'editRez.swap.tab','editRez.swap.title','editRez.swap.help','editRez.swap.pickDate',
    'editRez.swap.pickTime','editRez.swap.pickMoto','editRez.swap.confirm','editRez.swap.confirming',
    'editRez.swap.success','editRez.swap.priceNote','editRez.swap.noOptions',
    'editRez.swap.err.unavailable','editRez.swap.err.dateRange','editRez.swap.err.paymentRequired',
    'editRez.doc.help','editRez.moto.title','editRez.moto.help','editRez.loc.title','editRez.loc.help',
    'editRez.moto.licReq','editRez.moto.licenseInsufficient','editRez.moto.notAvailable',
    'editRez.moto.noOptions','editRez.moto.confirm','editRez.moto.branchLabel','editRez.moto.branchAll',
    'editRez.change.success','editRez.change.successWithRefund','editRez.err.activeMotoLocked',
    'editRez.postStripe.applying','editRez.postStripe.error','editRez.postStripe.finishing',
    // odpověď majitele 2026-10-16: výsledek zaplacené změny ze serveru + minimální platba kartou
    'editRez.paid.takenTitle','editRez.paid.takenBody','editRez.paid.takenBodyStaff','editRez.paid.pickOther',
    'editRez.paid.keepCurrent','editRez.paid.close','editRez.paid.failedTitle','editRez.paid.failedBody',
    'editRez.paid.failedBodyStaff','editRez.paid.notPaid','editRez.paid.waived','editRez.paid.why.date',
    'editRez.paid.why.license','editRez.paid.why.closed','editRez.paid.refundAuto','editRez.paid.refundStaff',
    'editRez.card.round','editRez.card.waive','editRez.card.roundShort','editRez.card.waiveShort',
    'editRez.loc.pickup','editRez.loc.return','editRez.loc.atRental','editRez.loc.delivery','editRez.loc.deliveryReturn',
    'editRez.loc.addrPlaceholder','editRez.loc.mapBtn','editRez.loc.routing','editRez.loc.geocodeFail',
    'editRez.loc.noPriceChange','editRez.loc.cta','editRez.loc.confirm','editRez.loc.pickOnMap','editRez.loc.pickConfirm',
    'editRez.loc.helpActive','editRez.loc.refundNote','editRez.loc.pickupLockedTitle','editRez.loc.pickupLockedHelp',
    'editRez.loc.pickupTime','editRez.loc.returnTime','editRez.loc.timeOnly',
    'editRez.loc.ctaPay','editRez.loc.ctaRefund','editRez.loc.ctaSave',
    'rez.pickup.gps',
    // Samoobslužná pobočka — přistavení/odvoz zablokované s vysvětlením (pages-rezervace-selfservice.js, flag self_service_delivery)
    'rez.pickup.selfServiceNoDelivery','rez.pickup.selfServiceNoDeliveryText',
    // Samoobsluha: vysvětlivka pod časem vyzvednutí (záložka Místo, prodloužení/zkrácení)
    'rez.pickup.selfServiceHint',
    'editRez.extend.title','editRez.extend.help','editRez.extend.helpUpcoming','editRez.extend.helpActive',
    'editRez.extend.newStart','editRez.extend.newEnd','editRez.extend.priceDiff','editRez.extend.cta',
    'editRez.extend.unavailable','editRez.extend.noChange','editRez.extend.creating',
    'editRez.shorten.title','editRez.shorten.help','editRez.shorten.helpUpcoming','editRez.shorten.helpActive',
    'editRez.shorten.refund','editRez.shorten.refundZero','editRez.shorten.cta','editRez.shorten.ctaNoRefund','editRez.shorten.confirming',
    'editRez.shorten.success','editRez.shorten.successNoRefund','editRez.shorten.reasonLabel',
    'editRez.cancel.title','editRez.cancel.warn','editRez.cancel.refundLabel','editRez.cancel.reasonLabel',
    'editRez.cancel.reasonPlaceholder','editRez.cancel.cta','editRez.cancel.confirming','editRez.cancel.success',
    'editRez.cancel.confirmTitle','editRez.cancel.confirmYes','editRez.cancel.confirmNo',
    'editRez.storno.title','editRez.storno.tier1','editRez.storno.tier2','editRez.storno.tier3','editRez.storno.note',
    'editRez.err.generic','editRez.err.notFound','editRez.err.wrongStatus','editRez.err.notPaid',
    'editRez.err.activeStartLocked','editRez.err.activePickupTimeLocked','editRez.err.invalidRange','editRez.err.notShortening',
    'editRez.err.notExtending','editRez.err.cantEdit','editRez.err.serverDown','editRez.err.emailNotConfirmed',

    // Kalendář
    'editRez.cal.month.1','editRez.cal.month.2','editRez.cal.month.3','editRez.cal.month.4',
    'editRez.cal.month.5','editRez.cal.month.6','editRez.cal.month.7','editRez.cal.month.8',
    'editRez.cal.month.9','editRez.cal.month.10','editRez.cal.month.11','editRez.cal.month.12',
    'editRez.cal.dow.1','editRez.cal.dow.2','editRez.cal.dow.3','editRez.cal.dow.4',
    'editRez.cal.dow.5','editRez.cal.dow.6','editRez.cal.dow.7',
    'editRez.cal.prev','editRez.cal.next','editRez.cal.locked','editRez.cal.newRange','editRez.cal.clear',
    'editRez.cal.legend.kept','editRez.cal.legend.removed','editRez.cal.legend.outOfBooking',
    'editRez.cal.legend.free','editRez.cal.legend.thisBooking',
    'editRez.cal.legend.extension','editRez.cal.legend.occupied',

    // Validace
    'editRez.validate.pastDate','editRez.validate.dayOccupied','editRez.validate.activeStartLocked','editRez.validate.gapBeforeStart',
    'editRez.validate.extendBefore','editRez.validate.extendAfter','editRez.validate.extendEither',
    'editRez.validate.gapAfterEnd','editRez.validate.shortenInside','editRez.validate.shortenBefore',
    'editRez.validate.shortenPast','editRez.validate.shortenPickSide',
    'editRez.validate.startAfterEnd','editRez.validate.endBeforeStart',

    // Den/dny
    'editRez.dayWord.1','editRez.dayWord.few','editRez.dayWord.many',

    // Detail
    'editRez.detail.bookingNum','editRez.detail.dateLabel','editRez.detail.timeLabel','editRez.detail.timeAtRental',
    'editRez.detail.pickupPlace','editRez.detail.returnPlace','editRez.detail.priceBreakdown',
    'editRez.detail.gearTitle','editRez.detail.historyTitle','editRez.detail.gearRider','editRez.detail.gearPassenger',
    'editRez.detail.priceRental','editRez.detail.priceExtras','editRez.detail.priceDelivery',
    'editRez.detail.priceLatePickup','editRez.timeHint12',
    // Hradlo kiosku (sleva za vyzvednutí od 12:00 → kiosk vydá až od 12:00) — detail rezervace
    'editRez.detail.latePickupGate','editRez.detail.latePickupGateCta',
    'editRez.detail.deliveryAddr','editRez.detail.pickupAtRental','editRez.pickup.title','editRez.pickup.openMap','rez.alert.minTimeDelivery','editRez.detail.returnAtAddr','editRez.detail.returnAtRental',
    // Pobočka s bránou (Velké Němčice) — postup příjezdu bez kódu (pages-upravit-rezervaci-gate.js)
    'editRez.pickup.gateNoticeTitle','editRez.pickup.gateNotice',
    'editRez.detail.licenseRequired','editRez.detail.licenseNone',
    'editRez.detail.deliveryShort','editRez.detail.pickupShort',

    // Pending / list
    'editRez.status.unpaid','editRez.pending.title','editRez.pending.text','editRez.pending.payNow','editRez.pending.cancelNow',
    'editRez.pending.confirmCancel','editRez.pending.confirmYes','editRez.pending.confirmNo','editRez.pending.cancelReason',
    'editRez.list.payCta','editRez.list.payAria','editRez.list.shopRowTitle','editRez.list.voucherRowTitle',

    // Moto tab
    'editRez.moto.intro','editRez.moto.loading','editRez.moto.licPill','editRez.moto.noLicPill',
    'editRez.moto.samePrice','editRez.moto.diffRefund','editRez.moto.reasonLicense','editRez.moto.reasonOccupied','editRez.moto.reasonTrailerBranch','editRez.moto.trailerOccupied',
    'editRez.pay.trailerStaffedOnly','editRez.pay.trailerOccupied','editRez.pay.checkUnavailable','editRez.pay.validationUnavailable',
    'editRez.pay.notFound','editRez.pay.forbidden','editRez.pay.stale','editRez.pay.amountMismatch','editRez.pay.motoUnavailable','editRez.pay.wrongStatus','editRez.pay.authRequired',
    // D1–D6 (2026-10-16): další kódy odmítnutí process-payment
    'editRez.pay.belowMinimum','editRez.pay.roundingUnavailable','editRez.pay.inProgress','editRez.pay.previousChange','editRez.pay.duplicate','editRez.pay.gatewayDown','editRez.pay.serverError','editRez.pay.cancelled','editRez.pay.voucherUnavailable','editRez.pay.notApplicable','editRez.pay.tooLarge','editRez.pay.deliveryFee','editRez.pay.pickupLocked','editRez.pay.needsRoute','editRez.pay.notPaid','editRez.pay.invalidMoto','editRez.pay.swapDate','editRez.pay.alreadySplit','editRez.pay.license','editRez.pay.motoTaken',
    // Cenový rozdíl v potvrzovacím dialogu výměny + poznámka o ruční vratce
    // (pages-upravit-rezervaci-swap.js je používá, ve whitelistu chyběly →
    // MG.t() vypisovalo syrový název klíče).
    'editRez.swap.net.surcharge','editRez.swap.net.refund','editRez.swap.net.same',
    'editRez.refund.manualNote','editRez.reset.same',
    'editRez.moto.unavailable','editRez.moto.selectThis','editRez.moto.diffUp',
    'editRez.moto.priceTotal','editRez.moto.priceVs','editRez.moto.backToDetail',
    'editRez.moto.confirmTitle','editRez.moto.confirmYes','editRez.moto.confirmNo',

    // Loc tab
    'editRez.loc.headPickup','editRez.loc.headReturn','editRez.loc.atRentalTitle',
    'editRez.loc.atRentalDescPickup','editRez.loc.atRentalDescReturn',
    'editRez.loc.deliveryTitle','editRez.loc.deliveryReturnTitle',
    'editRez.loc.deliveryDescPickup','editRez.loc.deliveryDescReturn','editRez.loc.pickOnMapBtn',
    'editRez.loc.routeSummary',
    'editRez.loc.calc.pickupOrig','editRez.loc.calc.pickupNew','editRez.loc.calc.returnOrig','editRez.loc.calc.returnNew',
    'editRez.loc.calc.atRentalShort','editRez.loc.calc.kmFormula',
    'editRez.loc.calc.surcharge','editRez.loc.calc.surchargeStripe','editRez.loc.calc.refund','editRez.loc.calc.noChange','editRez.loc.calc.verifying',

    // Historie
    'editRez.history.empty','editRez.history.startChanged','editRez.history.endChanged',
    'editRez.history.motoChanged','editRez.history.locationChanged','editRez.history.generic',
    'editRez.history.sourceWeb','editRez.history.sourceApp','editRez.history.sourceAdmin','editRez.history.sourceSystem',
    'editRez.history.pickupTimeChanged','editRez.history.returnTimeChanged','editRez.history.gearChanged',
    'editRez.history.extrasChanged','editRez.history.sourceCustomer','editRez.history.gearItem','editRez.history.passengerShort',
    'editRez.gear.none','editRez.change.successWithRefund',
    'editRez.detail.priceDiscount','editRez.detail.priceTotal',

    // Souhlasy
    'editRez.consents.cardTitle','editRez.consents.toggleYes','editRez.consents.toggleNo',
    'editRez.consents.required','editRez.consents.optional','editRez.consents.sectionRequired','editRez.consents.sectionOptional',
    'editRez.consents.help','editRez.consents.grantAll','editRez.consents.revokeAll',
    'editRez.consents.confirmRevoke','editRez.consents.confirmYes','editRez.consents.confirmNo',
    'editRez.consents.saveError','editRez.consents.saveErrorPlural',
    'editRez.consents.granted','editRez.consents.revoked','editRez.consents.allGranted','editRez.consents.allRevoked',
    'editRez.consents.lockedBadge','editRez.consents.lockedHint','editRez.consents.lockedRevokeBlocked',
    'editRez.consents.activeBookingNote','editRez.consents.marketingRevoked',
    'editRez.consents.label.gdpr','editRez.consents.desc.gdpr',
    'editRez.consents.label.vop','editRez.consents.desc.vop',
    'editRez.consents.label.contract','editRez.consents.desc.contract',
    'editRez.consents.label.dataProcessing','editRez.consents.desc.dataProcessing',
    'editRez.consents.label.marketing','editRez.consents.desc.marketing',
    'editRez.consents.label.email','editRez.consents.desc.email',
    'editRez.consents.label.sms','editRez.consents.desc.sms',
    'editRez.consents.label.whatsapp','editRez.consents.desc.whatsapp',
    'editRez.consents.label.push','editRez.consents.desc.push',
    'editRez.consents.label.photo','editRez.consents.desc.photo',

    // Extend / shorten long help + range
    'editRez.extend.addedDays',
    'dow.short.0','dow.short.1','dow.short.2','dow.short.3','dow.short.4','dow.short.5','dow.short.6',
    'editRez.extend.helpActiveLong','editRez.extend.helpUpcomingLong',
    'editRez.shorten.helpActiveLong','editRez.shorten.helpUpcomingLong',
    'editRez.shorten.dirStart','editRez.shorten.dirEnd',
    'editRez.range.newStart','editRez.range.newEnd','editRez.range.startBetween','editRez.range.endBetween',

    // Výbava (gear) tab — vlastní klíče + znovupoužité rez.gear.* z rezervace
    'editRez.tab.gear','editRez.gear.title','editRez.gear.intro','editRez.gear.surcharge',
    'editRez.gear.refund','editRez.gear.noCharge','editRez.gear.save','editRez.gear.saved',
    'rez.gear.rider','rez.gear.riderSub','rez.gear.riderFree','rez.gear.passenger','rez.gear.passengerSub',
    'rez.gear.bootsRider','rez.gear.bootsRiderSub','rez.gear.bootsPassenger','rez.gear.bootsPassengerSub',
    'rez.gear.sizeChoose','rez.gear.label.helmet','rez.gear.label.jacket','rez.gear.label.gloves',
    'rez.gear.label.pants','rez.gear.label.boots',

    // Doklady — focení/nahrávání (sdílený flow s rezervací: pages-rezervace-scan.js + pages-rezervace-camera.js)
    'rez.scan.front','rez.scan.backSide','rez.scan.shootFront','rez.scan.shootBack','rez.scan.uploadFront','rez.scan.uploadBack',
    'rez.scan.recognizing','rez.scan.recognizingFrames','rez.scan.recognized','rez.scan.uploaded','rez.scan.docNo',
    'rez.scan.fileUploaded','rez.scan.cantUpload','rez.scan.uploadError',
    'rez.cam.docs.id','rez.cam.docs.license','rez.cam.close','rez.cam.hint','rez.cam.shoot','rez.cam.progress','rez.cam.frame','rez.cam.check','rez.cam.use','rez.cam.retake','rez.cam.blurry',

    // Jednotné pravidlo vratky (2026-10-22: čas do začátku rezervace) — js/pages-upravit-rezervaci-refund.js
    'editRez.refund.whyLate','editRez.refund.whyStarted','editRez.refund.whyCap','editRez.refund.shortenAnyway',
    'editRez.refund.capNote50','editRez.refund.capNote0','editRez.refund.ruleUpcoming','editRez.refund.ruleActive',
    'editRez.refund.boxNote','editRez.refund.moveCapNote','editRez.move.errStarted','editRez.doc.type.gear_rental_contract',

    // Výpůjčka jen výbavy (bookings.booking_kind='gear') — js/pages-upravit-rezervaci-gearbk*.js
    'editRez.gearbk.title','editRez.gearbk.chip','editRez.gearbk.tabSizes','editRez.gearbk.tabRemove',
    'editRez.gearbk.placeLabel','editRez.gearbk.docsLabel','editRez.gearbk.docsOk','editRez.gearbk.docsMissing',
    'editRez.gearbk.docsCta','editRez.gearbk.docsHelp','editRez.gearbk.howLabel','editRez.gearbk.howSelf','editRez.gearbk.howSelfNoGate',
    'editRez.gearbk.howStaffed','editRez.gearbk.gateNotice','editRez.gearbk.addItemNote',
    'editRez.gearbk.closedRange','editRez.gearbk.dayClosed','editRez.gearbk.gapClosed','editRez.gearbk.unavailable',
    'editRez.gearbk.legendClosed','editRez.gearbk.pendingText','editRez.gearbk.shortenHelpActive',
    'editRez.gearbk.errStock','editRez.gearbk.errClosed','editRez.gearbk.errSize','editRez.gearbk.errLastItem',
    'editRez.gearbk.errStarted','editRez.gearbk.errTooLong',
    'editRez.gearbk.sizesTitle','editRez.gearbk.sizesIntro','editRez.gearbk.ssLimits','editRez.gearbk.sizesFree',
    'editRez.gearbk.sizesPick','editRez.gearbk.sizesSave','editRez.gearbk.sizesSaved','editRez.gearbk.soldOut',
    'editRez.gearbk.removeTitle','editRez.gearbk.removeIntro','editRez.gearbk.removePick','editRez.gearbk.removeServerCalc',
    'editRez.gearbk.newPerDay','editRez.gearbk.removeCta','editRez.gearbk.removeConfirm','editRez.gearbk.removeYes',
    'editRez.gearbk.removeLastNote','editRez.gearbk.removeSuccess','editRez.gearbk.removeSuccessNoRefund',
    'editRez.gearbk.removeNoSaving','editRez.gearbk.ssTimeHint',
];
// „Přidat kus“ k výpůjčce výbavy (js/pages-upravit-rezervaci-gearbk-add*.js) — klíče editRez.gearbk.<název>
foreach (['tabAdd','addTitle','addIntro','addPickKind','addPickSize','addSizeLabel','addPerDay','addNoCharge',
    'addWhyStock','addWhySs','addWhyOther','addNoSize','addRowPerDay','addRowSurcharge','addRowIncrease','addRowTotal',
    'addSetNote','addFreeNote','addRunningNote','addUnpaidNote','addPaidNote','addCta','addCtaPay',
    'addDone','addDoneMail','addDoneUnpaid','addPayBooking','addQrChanged','addQrFail','addQrPaid','addNoteOn',
    'addPaidDoneTitle','addPaidDone','addPaidDup','addPaidFinishing','addPaidNotPaid','addPaidFailTitle',
    'addWhyPaidStock','addWhyPaidPrice','addWhyPaidOther','addRefundAuto','addRefundStaff','addShowBooking','addTryOther',
    'addErrAuth','addErrNotFound','addErrNotEditable','addErrDisabled','addErrItem','addErrHas','addErrSize','addErrSizeSs',
    'addErrStock','addErrFailed','addErrStale','addErrAmount','addErrBusy','addErrVerify','addErrUnavailable'] as $k) {
    $keys[] = 'editRez.gearbk.' . $k;
}
$i18n = [];
foreach ($keys as $k) {
    $v = t($k);
    if (is_string($v)) $i18n[$k] = $v;
}

$js = '<script>
window.MOTOGO_CONFIG = {
  SUPABASE_URL: ' . json_encode(SUPABASE_URL) . ',
  SUPABASE_ANON_KEY: ' . json_encode(SUPABASE_ANON_KEY) . ',
  LANG: ' . json_encode(function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs') . ',
  CURRENCY: ' . json_encode(function_exists('currencyJsConfig') ? currencyJsConfig() : ['current'=>'CZK','rates'=>[]], JSON_UNESCAPED_UNICODE) . '
};
window.MG_I18N = Object.assign(window.MG_I18N || {}, ' . json_encode($i18n, JSON_UNESCAPED_UNICODE) . ');
window.EDIT_REZ_PARAMS = {
  bookingId: ' . json_encode($bookingId) . ',
  resetToken: ' . json_encode($resetToken) . '
};
// Pre-init MG._rez prázdného placeholderu — pages-rezervace-pricing.js
// (který reusneme pro Mapy.cz helpery) sahá na MG._rez.appliedCodes
// během top-level inicializace. Bez tohoto placeholderu se cely JS rozbije.
var MG = window.MG || {};
window.MG = MG;
if (!MG._rez) MG._rez = { appliedCodes: [], discountAmt: 0, motos: [], allBookings: {}, sizes: { rider:{}, passenger:{} } };
if (typeof MG.t !== "function") {
  MG.t = function(k, p){
    var dict = window.MG_I18N || {};
    var s = (typeof dict[k] === "string") ? dict[k] : k;
    if (p && typeof s === "string") Object.keys(p).forEach(function(x){ s = s.split("{"+x+"}").join(String(p[x])); });
    return s;
  };
}
</script>
<script src="' . assetUrl('/js/supabase-sdk.js') . '"></script>
<script src="' . assetUrl('/js/supabase-init.js') . '"></script>
<script src="' . assetUrl('/js/auth-idle-logout.js') . '"></script>
<script src="' . assetUrl('/js/api.js') . '"></script>
<script src="' . assetUrl('/js/components.js') . '"></script>
<script src="' . assetUrl('/js/pages-rezervace-calendar.js') . '"></script>
<script src="' . assetUrl('/js/pages-rezervace-pricing.js') . '"></script>
<script src="' . assetUrl('/js/pages-rezervace-steps.js') . '"></script>
<script src="' . assetUrl('/js/pages-rezervace-camera.js') . '"></script>
<script src="' . assetUrl('/js/pages-rezervace-scan.js') . '"></script>
<script src="' . assetUrl('/js/pages-upravit-rezervaci.js') . '"></script>
<script src="' . assetUrl('/js/card-rounding.js') . '"></script>
<script src="' . assetUrl('/js/pages-upravit-rezervaci-move.js') . '"></script>
<script src="' . assetUrl('/js/pages-upravit-rezervaci-swap.js') . '"></script>
<script src="' . assetUrl('/js/gear-ss-cap.js') . '"></script>
<script src="' . assetUrl('/js/pages-upravit-rezervaci-gear.js') . '"></script>
<script src="' . assetUrl('/js/pages-upravit-rezervaci-paid.js') . '"></script>
<script src="' . assetUrl('/js/pages-upravit-rezervaci-resume.js') . '"></script>
<script src="' . assetUrl('/js/pages-upravit-rezervaci-refund.js') . '"></script>
<script src="' . assetUrl('/js/pages-upravit-rezervaci-guard.js') . '"></script>
<script src="' . assetUrl('/js/gear-tier.js') . '"></script>
<script src="' . assetUrl('/js/pages-upravit-rezervaci-gearbk.js') . '"></script>
<script src="' . assetUrl('/js/pages-upravit-rezervaci-gearbk-view.js') . '"></script>
<script src="' . assetUrl('/js/pages-upravit-rezervaci-gearbk-tabs.js') . '"></script>
<script src="' . assetUrl('/js/pages-upravit-rezervaci-gearbk-add.js') . '"></script>
<script src="' . assetUrl('/js/pages-upravit-rezervaci-gearbk-addpay.js') . '"></script>
<script src="' . assetUrl('/js/pages-upravit-rezervaci-fixes.js') . '"></script>
<script src="' . assetUrl('/js/pages-upravit-rezervaci-gate.js') . '"></script>
<script src="' . assetUrl('/js/pages-upravit-rezervaci-status.js') . '"></script>
<script src="' . assetUrl('/js/delivery-rules.js') . '"></script>
<script src="' . assetUrl('/js/pages-rezervace-selfservice.js') . '"></script>
<script src="' . assetUrl('/js/booking-extras.js') . '"></script>
' . bankQrAssets() . '
<script src="' . assetUrl('/js/pages-upravit-rezervaci-bank.js') . '"></script>
' . cryptoPayAssets(['/js/pages-upravit-rezervaci-crypto.js'], isset($_GET['crypto_pay'])) . subHookAssets(['/js/subscription-edit.js', '/js/subscription-edit-term.js', '/js/subscription-cancel-terms.js']) . '
<script>
(function(){
  function tryInit(){
    if(window.sb && window.MG && MG._editRezInit){ MG._editRezInit(); }
    else { setTimeout(tryInit, 100); }
  }
  if(document.readyState === "loading"){
    document.addEventListener("DOMContentLoaded", function(){ setTimeout(tryInit, 100); });
  } else { setTimeout(tryInit, 100); }
})();
</script>';

renderPage(t('editRez.title'), $content . $js, '/upravit-rezervaci', [
    'description' => t('editRez.description'),
    'robots' => 'noindex,nofollow',
    // opravy kalendáře z auditu 2026-10-22 + výpůjčka výbavy (vratky, velikosti, odebrání kusu);
    // vzhled v2 (jako /rezervace) jen při landingV2Enabled() — ?landing=v1 zůstává beze změny
    'styles' => landingV2Enabled()
        ? ['/css/upravit-rezervaci-fix.css', '/css/upravit-rezervaci-v2.css'] : ['/css/upravit-rezervaci-fix.css'],
    'body_class' => landingV2Enabled() ? 'erez-v2' : '',
]);
