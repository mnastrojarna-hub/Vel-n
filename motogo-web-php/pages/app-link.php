<?php
// ===== MotoGo24 Web PHP — /app a /app/… (cíl odkazu, který má otevřít mobilní aplikaci) =====
// Odkaz z e-mailu „nedokončená rezervace“ u rezervace založené v aplikaci vede na /app/reservations?pay=<id>.
// Telefon s aplikací ho otevře rovnou v ní (Android App Links: .well-known/assetlinks.json, iOS Universal
// Links: .well-known/apple-app-site-association). Tahle stránka je záloha pro počítač, telefon bez aplikace
// nebo odkaz otevřený v prohlížeči: postup + odkazy do obchodů. Bez přihlášení a bez údajů o rezervaci —
// parametry adresy se nikam nevypisují. noindex, mimo sitemapu i mezipaměť stránek. Texty: applink.*.

$h = function ($s) { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); };
$steps = '';
foreach (['step1', 'step2', 'step3'] as $k) $steps .= '<li>' . $h(t('applink.' . $k)) . '</li>';

// „Otevřít v aplikaci“ jen na Androidu: odkaz se složí až v prohlížeči z adresy stránky (server ho nevypisuje).
$openJs = '<script>(function(){try{if(!/Android/i.test(navigator.userAgent))return;var a=document.getElementById("applink-open");if(!a)return;'
    . 'a.href="intent://"+location.host+location.pathname+location.search+"#Intent;scheme=https;package=com.motogo24.app;S.browser_fallback_url="+encodeURIComponent(a.getAttribute("data-store"))+";end";'
    . 'a.hidden=false}catch(e){}})();</script>';

$content = '<main id="content"><div class="container"><div class="ccontent"><div class="confirm-page">'
    . '<h1>' . $h(t('applink.title')) . '</h1>'
    . '<p class="confirm-lead">' . $h(t('applink.lead')) . '</p>'
    . '<p><a class="btn btngreen" id="applink-open" hidden rel="nofollow" data-store="' . $h(PLAY_STORE_LIVE_URL) . '" href="' . $h(PLAY_STORE_LIVE_URL) . '">' . $h(t('applink.pageTitle')) . '</a></p>'
    . '<div class="confirm-next"><ol>' . $steps . '</ol></div>'
    . '<p>' . $h(t('applink.hold')) . '</p>'
    . '<p>' . $h(t('applink.noApp')) . '</p>'
    . '<p style="display:flex;gap:.5rem;flex-wrap:wrap;justify-content:center">'
    . '<a class="btn btndark" rel="noopener" href="' . $h(PLAY_STORE_LIVE_URL) . '">' . $h(t('applink.play')) . '</a>'
    . '<a class="btn btndark" rel="noopener" href="' . $h(APP_STORE_LIVE_URL) . '">' . $h(t('applink.appstore')) . '</a>'
    . '</p>'
    . '<p>' . $h(t('applink.contact')) . ' <a href="' . $h(PHONE_LINK) . '">' . $h(PHONE) . '</a> · '
    . '<a href="mailto:' . $h(EMAIL_FULL) . '">' . $h(EMAIL_FULL) . '</a></p>'
    . '</div></div></div></main>' . $openJs;

header('Cache-Control: no-store');
renderPage(t('applink.pageTitle'), $content, '/app', [
    'description' => t('applink.title'),
    'robots' => 'noindex,nofollow',
]);
