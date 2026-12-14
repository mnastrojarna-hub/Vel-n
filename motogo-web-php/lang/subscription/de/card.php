<?php
// MotoGo24 Předplatné — ztracená vazba platební karty u měsíčního předplatného (P13 F-K, FK1, 2026-12-14).
// {date} dosazuje JS. Žádná hláška neposílá zákazníka „zavolat / napsat“ (P10 §5).
return [
    'sub.ui.nc_title' => 'Ihre Zahlungskarte ist nicht mehr verbunden',
    'sub.ui.nc_text' => 'Ihr Abo läuft bis zum {date} weiter. Ohne verbundene Karte können wir die nächste Monatsrate aber nicht abbuchen — bitte geben Sie Ihre Karte erneut ein, damit das Abo ohne Unterbrechung weiterläuft.',
    'sub.ui.nc_text0' => 'Ihr Abo läuft bis zum bezahlten Datum weiter. Ohne verbundene Karte können wir die nächste Monatsrate aber nicht abbuchen — bitte geben Sie Ihre Karte erneut ein, damit das Abo ohne Unterbrechung weiterläuft.',
    'sub.ui.b_rebind_card' => 'Karte erneut eingeben',
    'sub.ui.rt_card_ok' => 'Danke, wir prüfen die Karte. Sobald die Bank sie bestätigt, aktualisiert sich diese Seite von selbst.',
    'sub.ui.rt_card_done' => 'Erledigt — die Karte ist verbunden, die nächsten Raten buchen wir von ihr ab.',
    'sub.ui.rt_card_cancel' => 'Sie haben die Karteneingabe nicht abgeschlossen. Es hat sich nichts geändert — Sie können die Karte jederzeit über die Schaltfläche unten eingeben.',
    'sub.ui.rt_card_slow' => 'Die Bestätigung der Karte ist noch nicht eingetroffen. Wenn Sie die Eingabe abgeschlossen haben, laden Sie diese Seite in Kürze neu; andernfalls geben Sie die Karte über die Schaltfläche unten noch einmal ein.',
    'sub.ui.e_not_monthly' => 'Dieses Abo wird nicht monatlich per Karte bezahlt, eine Karte muss daher nicht eingegeben werden. Bitte laden Sie den aktuellen Stand.',
    'sub.ui.e_rebind_wrong_status' => 'Die Karte kann gerade nicht eingegeben werden, weil sich der Status Ihres Abos inzwischen geändert hat. Bitte laden Sie den aktuellen Stand — dort sehen Sie den nächsten Schritt.',
    'sub.ui.e_rebind_unavailable' => 'Die Karteneingabe ist gerade nicht verfügbar. Bitte versuchen Sie es später erneut — Ihr Abo läuft in der Zwischenzeit bis zum bezahlten Datum weiter.',
];
