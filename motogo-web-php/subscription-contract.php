<?php
// MotoGo24 Předplatné — proměnné smlouvy o předplatném pro náhled na webu (/podminky-predplatneho).
// Lhůty a počty z Velína (Předplatné → Nastavení = app_settings.subscription, veřejně čitelné; nabídka get_subscription_offer)
// a základ dopravy tarifu — STEJNÉ hodnoty jako edge _shared/subscription/contract-terms.ts (smlouva zákazníka).
// Při změně upravit OBĚ místa. Výchozí hodnoty = _sub_cfg_defaults() (20261215a02). PHP 7.4+.

/** Nastavení předplatného (chybějící klíče → výchozí). Nabídka má přednost (je čerstvější přes RPC). */
function subContractCfg($offer) {
    $def = [
        'period_months' => 12, 'pending_days' => 7, 'withdrawal_days' => 14, 'late_cancel_hours' => 48,
        'self_service_delivery' => false, 'renewal_notice_days' => [30, 7], 'switch_grace_days' => 3,
        'renewal_charge_days_before' => 3,
        'dunning' => ['reminder_days' => [0, 10, 30], 'suspend_day' => 30, 'accelerate_day' => 60,
                      'accelerated_due_days' => 15, 'cancel_booking_hours_before' => 24],
    ];
    $s = null;
    try { $s = (new SupabaseClient())->fetchSetting('subscription'); } catch (\Throwable $e) { $s = null; }
    $c = is_array($s) ? array_merge($def, $s) : $def;
    foreach (['period_months', 'withdrawal_days', 'late_cancel_hours', 'self_service_delivery', 'renewal_notice_days', 'switch_grace_days', 'renewal_charge_days_before'] as $k) {
        if (is_array($offer) && array_key_exists($k, $offer) && $offer[$k] !== null) $c[$k] = $offer[$k];
    }
    $c['dunning'] = array_merge($def['dunning'], (is_array($s) && is_array($s['dunning'] ?? null)) ? $s['dunning'] : []);
    return $c;
}

function subContractInt($v, $def, $min = 0) {
    if (!is_numeric($v)) return $def;
    $n = (int)round((float)$v);
    return $n >= $min ? $n : $def;
}

/** „1 den“ / „3 dny“ / „30 dnů“. */
function subContractDays($n) {
    return $n . ' ' . ($n === 1 ? 'den' : (($n >= 2 && $n <= 4) ? 'dny' : 'dnů'));
}

/** Proměnné řízené Velínem (shodné s termVars v edge). $plan = tarif z nabídky (delivery_base_fee). */
function subContractTermVars($offer, $plan) {
    $c = subContractCfg($offer);
    $dn = $c['dunning'];
    $suspend = subContractInt($dn['suspend_day'] ?? null, 30);
    $rem = 0;
    foreach ((array)($dn['reminder_days'] ?? []) as $d) {
        if (is_numeric($d) && (int)$d >= 0 && (int)$d <= $suspend) $rem++;
    }
    $times = ['jednou', 'jednou', 'dvakrát', 'třikrát', 'čtyřikrát', 'pětkrát', 'šestkrát', 'sedmkrát', 'osmkrát', 'devětkrát', 'desetkrát'];
    $notice = [];
    foreach ((array)($c['renewal_notice_days'] ?? []) as $d) {
        if (is_numeric($d) && (int)round((float)$d) > 0) $notice[(int)round((float)$d)] = true;
    }
    $notice = array_keys($notice);
    rsort($notice);
    if (!$notice) $notice = [30, 7];
    $labels = array_map('subContractDays', $notice);
    $first = array_shift($labels);
    $noticeLabel = $first;
    if ($labels) {
        $last = array_pop($labels);
        $noticeLabel .= ' a znovu ' . ($labels ? implode(', ', $labels) . ' a ' : '') . $last;
    }
    $wd = subContractInt($c['withdrawal_days'] ?? null, 14, 1);
    $base = $plan['delivery_base_fee'] ?? null;
    $self = ($c['self_service_delivery'] ?? false) === true;
    return [
        'period_months' => (string)subContractInt($c['period_months'] ?? null, 12, 1),
        'pending_days' => (string)subContractInt($c['pending_days'] ?? null, 7, 1),
        'withdrawal_days' => (string)$wd,
        'first_use_day' => (string)($wd + 1),
        'late_cancel_hours' => (string)subContractInt($c['late_cancel_hours'] ?? null, 48),
        'switch_grace_days' => (string)subContractInt($c['switch_grace_days'] ?? null, 3),
        'switch_grace_days_label' => subContractDays(subContractInt($c['switch_grace_days'] ?? null, 3)),
        'renewal_charge_days_label' => subContractDays(subContractInt($c['renewal_charge_days_before'] ?? null, 3)),
        'renewal_notice_days_label' => $noticeLabel,
        'booking_cancel_hours' => (string)subContractInt($dn['cancel_booking_hours_before'] ?? null, 24),
        'dunning_suspend_day' => (string)$suspend,
        'dunning_reminders_label' => $times[max(1, $rem)] ?? ($rem . 'krát'),
        'dunning_accelerate_after_days' => (string)max(0, subContractInt($dn['accelerate_day'] ?? null, 60) - $suspend),
        'dunning_accelerated_due_days' => (string)subContractInt($dn['accelerated_due_days'] ?? null, 15),
        'delivery_base_fee_label' => ($base === null || $base === '') ? 'základní poplatek podle ceníku'
            : 'základní poplatek ' . number_format((float)$base, 0, ',', "\u{00A0}") . "\u{00A0}Kč",
        'self_service_delivery_text' => $self ? '; i ze samoobslužných poboček' : '',
        'self_service_delivery_clause' => $self
            ? ' a může si přistavení a odvoz objednat i z poboček samoobslužných, ze kterých je jinak Poskytovatel nenabízí' : '',
    ];
}

/** Údaje zákazníka v náhledu: zástupný text, který po přihlášení nahradí js/subscription-contract-me.js údaji z účtu. */
/** Totožnost a ŘP = stejné proměnné jako nájemní smlouva (generate-document/vars.ts). */
const SUB_CONTRACT_ME = ['customer_name', 'customer_birth_date', 'customer_address', 'customer_email', 'customer_phone',
    'customer_dob', 'customer_id_number', 'customer_id_expiry', 'customer_license', 'customer_license_expiry', 'customer_license_group'];
