<?php
// ===== MotoGo24 Web PHP — sdílené ikony motorky a výbavy =====
// Jediný zdroj kresby pro všechny sady ikon webu (lpIcon, lpIco2, pbIcon…): motorka, helma, bunda,
// kalhoty, rukavice, boty, kukla. Mřížka 24×24, obrys currentColor (tloušťku a zaoblení dává <svg>
// volající funkce), plochy vyplněné currentColor s průhledností — ikona je čitelná ve 20 px i jako
// velký motiv dlaždice. Majitel 2026-12-02: původní čárové kresby („dva kroužky a čárka“) nahradit.
function mgGearIcons() {
    $f = ' fill="currentColor" fill-opacity=".22"';
    $s = ' fill="currentColor" stroke="none"';
    return [
        // Motorka z boku (jede doprava): kola s náboji, nádrž + sedlo + motor, vidlice, řídítka, světlo, výfuk
        'moto' => '<circle cx="4.8" cy="16.9" r="3.3"' . $f . '/><circle cx="19.2" cy="16.9" r="3.3"' . $f . '/>'
            . '<circle cx="4.8" cy="16.9" r=".9"' . $s . '/><circle cx="19.2" cy="16.9" r=".9"' . $s . '/>'
            . '<path fill="currentColor" fill-opacity=".5" d="M3.4 9.4l5.8.7 2-2.6h3.5l2.1 1.9-1.5 3.3-1.6 3H9.4l-1.2-3.1-2.9-.8z"/>'
            . '<circle cx="11.6" cy="13.3" r="1.2"/>'
            . '<path d="M16.4 9.2l2.8 7.7M16 8.6l-.6-2.5h-2.1M9.5 15.5l-4.7 1.4M17.6 8.7h1.2"/>',
        // Integrální helma (dívá se doprava): skořepina, hledí s odleskem, větrání brady a temene
        'helmet' => '<path' . $f . ' d="M3.6 13.6c0-5.1 3.8-9.1 8.6-9.1 4.5 0 8.2 3.5 8.2 7.9v4.2a2.9 2.9 0 0 1-2.9 2.9H9c-3 0-5.4-2.4-5.4-5.4z"/>'
            . '<path fill="currentColor" fill-opacity=".5" d="M20.4 10.4h-6.9a2 2 0 0 0-2 2v.4a2 2 0 0 0 2 2h6.9z"/>'
            . '<path d="M14.4 17.3h3.2M8.6 7.6l1.9-1.1M13.9 12h2.3"/>',
        // Moto bunda: límec, rukávy, zip, chrániče ramen, kapsy
        'jacket' => '<path' . $f . ' d="M9.2 3.4 12 5.2l2.8-1.8 4.4 2.2 2.2 8.6-2.8.6-1.1-4v9.8h-11v-9.8l-1.1 4-2.8-.6 2.2-8.6z"/>'
            . '<path d="M12 5.2v15.4M6.5 7.4l2.2 1.4M17.5 7.4l-2.2 1.4M8.4 15.6h1.9M13.7 15.6h1.9"/>',
        // Moto kalhoty: pas, nohavice, chrániče kolen
        'pants' => '<path' . $f . ' d="M7.6 3.4h8.8l1.5 17.2h-4.1L12 8.4l-1.8 12.2H6.1z"/>'
            . '<path d="M7.4 6.2h9.2M7.1 13.6h3.3M13.6 13.6h3.3"/>',
        // Rukavice: prsty, palec, chránič kloubů, manžeta
        'gloves' => '<path' . $f . ' d="M8.2 20.6v-4.9l-2.6-3.6a1.5 1.5 0 0 1 2.4-1.8l1.8 2.1V5.6a1.3 1.3 0 0 1 2.6 0V4.7a1.3 1.3 0 0 1 2.6 0v1a1.3 1.3 0 0 1 2.6 0v8.9c0 2.2-.7 3.6-1.7 4.7v1.3z"/>'
            . '<path d="M12.4 5.6v4M15 5.7v3.9M10.2 10.6h7.2M8.2 18h7.7"/>',
        // Moto bota: holeň, nárt, přezky, podrážka
        'boots' => '<path' . $f . ' d="M8 3.4h6.2v9.2l5.3 2.6a2.4 2.4 0 0 1 1.3 2.1v3.3H4.6v-2.9L8 15.2z"/>'
            . '<path d="M8 7h6.2M8 10.6h6.2M4.6 18.4h16.2M14.2 12.6l-2.6 2"/>',
        // Kukla: hlava s průzorem, krk
        'balaclava' => '<path' . $f . ' d="M5.6 20.6v-3.2c0-.9.3-1.7.8-2.4-.9-1.3-1.4-2.8-1.4-4.5a7 7 0 0 1 14 0c0 1.7-.5 3.2-1.4 4.5.5.7.8 1.5.8 2.4v3.2z"/>'
            . '<path fill="currentColor" fill-opacity=".5" d="M8 9.4h8a1.6 1.6 0 0 1 0 3.2H8a1.6 1.6 0 0 1 0-3.2z"/>'
            . '<path d="M9 17.4c2 .8 4 .8 6 0"/>',
    ];
}
