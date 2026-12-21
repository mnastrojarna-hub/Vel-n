<?php
// ===== MotoGo24 — texty sekce „Rosteme po celém Česku“ (data/fleet-growth.php), 8 jazyků =====
// Zástupné značky: {n} motorky dnes ({nw} = tvar slova „motorka“ k číslu, cs/pl/uk), {b} značky, {y} sezóna, {pb} motorky v plánu, {pbr} pobočky, {ps} samoobslužné, {pst} obslužné.

function lpGrowthTexts($lang) {
    $T = [
        'cs' => ['h' => 'Motopůjčovna, která roste po celém Česku',
            'now' => 'Dnes u nás půjčíš {n} {nw} od {b} značek – cestovní, naked, supermoto, choppery, skútry i dětské motorky. Na pobočce v Mezné u Pelhřimova ti motorku předáme osobně, ve Velkých Němčicích u Brna si ji vyzvedneš samoobslužně 24/7, nebo ti ji přistavíme kamkoli v Česku.',
            'plan' => 'Na sezónu {y} rozšiřujeme flotilu na {pb} motorek a síť na {pbr} poboček po celém Česku: {ps} samoobslužných, kde si motorku vyzvedneš kdykoli kódem z aplikace, a {pst} obslužnou s osobním předáním. Všude bez kauce, s neomezenými kilometry a výbavou v ceně.',
            't1' => 'motorek k půjčení dnes', 't2' => 'značek motorek', 't3' => 'motorek v sezóně {y}', 't4' => 'poboček v sezóně {y}', 't4s' => '{ps} samoobslužných + {pst} obslužná', 'cta' => 'Prohlédnout motorky'],
        'en' => ['h' => 'A motorcycle rental growing across Czechia',
            'now' => 'Today you can rent {n} motorcycles from {b} brands – touring, naked, supermoto, choppers, scooters and kids’ bikes. In Mezná near Pelhřimov we hand the bike over in person, in Velké Němčice near Brno you pick it up self-service 24/7, or we deliver it anywhere in Czechia.',
            'plan' => 'For the {y} season we are growing the fleet to {pb} motorcycles and the network to {pbr} branches across Czechia: {ps} self-service branches where you pick up the bike any time with a code from the app, and {pst} staffed branch with personal handover. Everywhere with no deposit, unlimited kilometres and riding gear included.',
            't1' => 'motorcycles to rent today', 't2' => 'motorcycle brands', 't3' => 'motorcycles in the {y} season', 't4' => 'branches in the {y} season', 't4s' => '{ps} self-service + {pst} staffed', 'cta' => 'Browse motorcycles'],
        'de' => ['h' => 'Eine Motorradvermietung, die in ganz Tschechien wächst',
            'now' => 'Heute mietest du bei uns {n} Motorräder von {b} Marken – Tourer, Naked Bikes, Supermoto, Chopper, Roller und Kindermotorräder. In Mezná bei Pelhřimov übergeben wir das Motorrad persönlich, in Velké Němčice bei Brno holst du es rund um die Uhr selbst ab, oder wir liefern es überallhin in Tschechien.',
            'plan' => 'Für die Saison {y} erweitern wir die Flotte auf {pb} Motorräder und das Netz auf {pbr} Standorte in ganz Tschechien: {ps} Self-Service-Standorte, an denen du das Motorrad jederzeit mit einem Code aus der App abholst, und {pst} Standort mit persönlicher Übergabe. Überall ohne Kaution, mit unbegrenzten Kilometern und Ausrüstung inklusive.',
            't1' => 'Motorräder heute verfügbar', 't2' => 'Motorradmarken', 't3' => 'Motorräder in der Saison {y}', 't4' => 'Standorte in der Saison {y}', 't4s' => '{ps} Self-Service + {pst} mit Personal', 'cta' => 'Motorräder ansehen'],
        'pl' => ['h' => 'Wypożyczalnia motocykli, która rośnie w całych Czechach',
            'now' => 'Już dziś wypożyczysz u nas {n} {nw} {b} marek – turystyczne, naked, supermoto, choppery, skutery i motocykle dla dzieci. W Mezná koło Pelhřimova przekażemy motocykl osobiście, w Velké Němčice koło Brna odbierzesz go samodzielnie 24/7, albo dowieziemy go w dowolne miejsce w Czechach.',
            'plan' => 'Na sezon {y} powiększamy flotę do {pb} motocykli, a sieć do {pbr} oddziałów w całych Czechach: {ps} samoobsługowych, gdzie odbierzesz motocykl o każdej porze kodem z aplikacji, i {pst} z obsługą i osobistym przekazaniem. Wszędzie bez kaucji, z nielimitowanym przebiegiem i wyposażeniem w cenie.',
            't1' => 'motocykli do wypożyczenia dziś', 't2' => 'marek motocykli', 't3' => 'motocykli w sezonie {y}', 't4' => 'oddziałów w sezonie {y}', 't4s' => '{ps} samoobsługowych + {pst} z obsługą', 'cta' => 'Zobacz motocykle'],
        'es' => ['h' => 'Un alquiler de motos que crece por toda Chequia',
            'now' => 'Hoy puedes alquilar {n} motos de {b} marcas: turismo, naked, supermoto, choppers, scooters y motos infantiles. En Mezná, cerca de Pelhřimov, te entregamos la moto en persona; en Velké Němčice, cerca de Brno, la recoges tú mismo 24/7, o te la llevamos a cualquier punto de Chequia.',
            'plan' => 'Para la temporada {y} ampliamos la flota a {pb} motos y la red a {pbr} sucursales por toda Chequia: {ps} de autoservicio, donde recoges la moto cuando quieras con un código de la app, y {pst} con personal y entrega en persona. En todas, sin fianza, con kilómetros ilimitados y equipo incluido.',
            't1' => 'motos para alquilar hoy', 't2' => 'marcas de motos', 't3' => 'motos en la temporada {y}', 't4' => 'sucursales en la temporada {y}', 't4s' => '{ps} de autoservicio + {pst} con personal', 'cta' => 'Ver las motos'],
        'fr' => ['h' => 'Une location de motos qui grandit partout en Tchéquie',
            'now' => 'Aujourd’hui, vous pouvez louer {n} motos de {b} marques : routières, roadsters, supermotards, customs, scooters et motos pour enfants. À Mezná, près de Pelhřimov, nous vous remettons la moto en main propre ; à Velké Němčice, près de Brno, vous la récupérez en libre-service 24h/24, ou nous la livrons partout en Tchéquie.',
            'plan' => 'Pour la saison {y}, nous portons la flotte à {pb} motos et le réseau à {pbr} agences partout en Tchéquie : {ps} en libre-service, où vous récupérez la moto à toute heure avec un code de l’application, et {pst} avec personnel et remise en main propre. Partout sans caution, kilométrage illimité et équipement inclus.',
            't1' => 'motos à louer aujourd’hui', 't2' => 'marques de motos', 't3' => 'motos pour la saison {y}', 't4' => 'agences pour la saison {y}', 't4s' => '{ps} en libre-service + {pst} avec personnel', 'cta' => 'Voir les motos'],
        'nl' => ['h' => 'Een motorverhuur die groeit in heel Tsjechië',
            'now' => 'Vandaag huur je bij ons {n} motoren van {b} merken – toer-, naked-, supermotomotoren, choppers, scooters en kindermotoren. In Mezná bij Pelhřimov geven we de motor persoonlijk mee, in Velké Němčice bij Brno haal je hem 24/7 zelf op, of we bezorgen hem overal in Tsjechië.',
            'plan' => 'Voor het seizoen {y} breiden we de vloot uit naar {pb} motoren en het netwerk naar {pbr} vestigingen in heel Tsjechië: {ps} selfservicevestigingen waar je de motor altijd ophaalt met een code uit de app, en {pst} vestiging met persoonlijke overdracht. Overal zonder borg, onbeperkt kilometers en uitrusting inbegrepen.',
            't1' => 'motoren vandaag te huur', 't2' => 'motormerken', 't3' => 'motoren in seizoen {y}', 't4' => 'vestigingen in seizoen {y}', 't4s' => '{ps} selfservice + {pst} met personeel', 'cta' => 'Bekijk de motoren'],
        'uk' => ['h' => 'Прокат мотоциклів, що росте по всій Чехії',
            'now' => 'Сьогодні в нас можна орендувати {n} {nw} {b} марок – туристичні, нейкеди, супермото, чоппери, скутери й дитячі мотоцикли. У Мезні біля Пельгржимова ми передамо мотоцикл особисто, у Велких Немчицях біля Брна ти забереш його сам цілодобово, або ми доставимо його будь-куди в Чехії.',
            'plan' => 'На сезон {y} ми розширюємо флот до {pb} мотоциклів, а мережу – до {pbr} філій по всій Чехії: {ps} філій самообслуговування, де мотоцикл можна забрати будь-коли кодом із застосунку, і {pst} з персоналом та особистою передачею. Скрізь без застави, з необмеженим пробігом і спорядженням у ціні.',
            't1' => 'мотоциклів для оренди сьогодні', 't2' => 'марок мотоциклів', 't3' => 'мотоциклів у сезоні {y}', 't4' => 'філій у сезоні {y}', 't4s' => '{ps} самообслуговування + {pst} з персоналом', 'cta' => 'Переглянути мотоцикли'],
    ];
    return $T[$lang] ?? $T['en'];
}
