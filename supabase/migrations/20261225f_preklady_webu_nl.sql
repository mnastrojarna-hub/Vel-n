-- Překlady textů webu do jazyka „nl“ (texty, FAQ, blog, zboží) podle české verze z 25. 12. 2026.
-- Zapíše se jen tam, kde se český text od té doby nezměnil (md5) a překlad chybí, nebo je to starý překlad změněného textu.
-- Opakované spuštění nic nezmění.
CREATE TEMP TABLE _tr_nl (t text, k text, f text, src text, old text, txt text) ON COMMIT DROP;
INSERT INTO _tr_nl (t, k, f, src, old, txt) VALUES
('cms_variables','web.blog.outro.body1','value','261698cd8d1be2c90d33f35af9c28639',NULL,
'<p>We schrijven voor jou – motorrijders, toekomstige motorrijders en iedereen die van een huurmotor <strong>een beleving wil meenemen, geen stress</strong>.</p>
<p>Wat je hier vindt:</p><ul><li><strong>Tips voor motorrijders</strong> – van nieuwelingen met een gloednieuw rijbewijs tot de meest ervaren rijders;</li><li><strong>Praktisch advies</strong> – hoe je een huurmotor kiest, wat je met een cadeaubon doet, wat je een motorrijder cadeau geeft enz.;</li><li><strong>Alles over onze motorverhuur</strong> – waarom en hoe we zijn ontstaan, waarom je bij ons <strong>geen borg nodig hebt</strong>, wat er allemaal bij de huurprijs is inbegrepen en nog veel meer.</li></ul>'),
('cms_variables','web.home.hero.body','value','19f09d3baefaa7a8b34ea1936f2d8d40',NULL,
'Vestigingen in Mezná en bij Brno, bezorging door heel Tsjechië'),
('cms_variables','web.home.intro','value','b315bb02c8cdcc35926762a7f067d56a',NULL,
'<strong>Huur een motor zonder borg en zorgen – bij de vestiging in Mezná, via zelfbediening bij Brno of met bezorging overal in Tsjechië.</strong> Bij MotoGo24 hebben we <strong>geautomatiseerde interne processen</strong>. We geloven in duidelijke regels, snelheid en voorspelbaarheid voor de klant. De hele verhuur wordt aangestuurd door ons eigen informatiesysteem, dat zorgt voor een uniform verloop van elke reservering en elke onverwachte situatie. Het resultaat is een <strong>service</strong> die <strong>voldoet aan de standaard van grote professionele bedrijven</strong> – <strong>met het voordeel van de persoonlijke aanpak van een familiaal motorverhuurbedrijf</strong>.<div><br></div><div><strong>De belangrijkste voordelen van MotoGo24:</strong></div><div><ul><li>We zijn het enige motorverhuurbedrijf in Tsjechië met een <strong>eigen verzorgde app</strong> en een <strong>loyaliteitsprogramma</strong>.</li><li>We verhuren een motor aan <strong>iedereen ouder dan 18 met een geldig rijbewijs, zonder eisen aan ervaring</strong>.</li><li><strong>We werken met een vriendelijke bedrijfsfilosofie en 100% contractuele schadedekking.</strong></li><li>Bij ons regel je <strong>alles online, 24/7</strong>, comfortabel van thuis uit.</li><li><strong>We vragen geen enkele borg.</strong></li><li>We verhuren motoren <strong>inclusief uitrusting voor de bestuurder in de prijs</strong>.</li><li><strong>Heb je een eigen motor, dan kun je bij ons ook alleen uitrusting huren</strong> (vestiging Mezná).</li><li>We beperken niet het aantal gereden km, ritten naar het buitenland of buiten de EU (houd je gewoon aan de geldigheid van de groene kaart).</li><li>We zijn <strong>een van de modernste motorverhuurbedrijven van Tsjechië</strong>.</li><li>We bieden een <strong>ruime keuze aan modellen</strong> en <strong>merken</strong>.</li><li>De vestiging in Mezná ligt op een <strong>strategische plek tussen Praag en Brno</strong> – vanuit alle richtingen goed bereikbaar.</li><li>Comfortabele faciliteiten met <strong>omkleedcabine, toilet, wifi en gratis parkeren</strong> (vestiging Mezná).</li></ul></div>'),
('cms_variables','web.home.motos_section.intro','value','9ed5953744ef153f739b982c23e4be7c',NULL,
'Bekijk ons aanbod <strong>toermotoren</strong>, <strong>supermoto''s</strong>, <strong>naked bikes</strong> en <strong>kindermotoren</strong>, <strong>scooters</strong> en <strong>choppers</strong> van onze twee vestigingen. Kies een motor voor je avontuur in Tsjechië of in het buitenland en reserveer online.'),
('cms_variables','web.home.seo.description','value','cee966430c07a775cd99201b1bde06ce',NULL,
'Motorverhuur zonder borg, met onbeperkte km en rijderuitrusting inbegrepen. 24/7, online inchecken en betalen, 100% contractuele schadedekking.'),
('cms_variables','web.home.seo.title','value','ab46cdd8455c2d493bbc88ffb3b75616',NULL,
'Motorverhuur Tsjechië zonder borg, onbeperkte km'),
('cms_variables','web.jak_pujcit_cena.cta.text','value','4a6116bb6c692be4902fac18093b1818',NULL,
'De prijs van alle extra''s zie je in de reservering nog vóór je betaalt. Kies een motor en reserveer online.'),
('cms_variables','web.jak_pujcit_dokumenty.intro','value','62fd2c1eea15665e35880bf6d8ce27c4',NULL,
'Op deze pagina vind je een overzicht van de belangrijkste regels: wat je nodig hebt om het contract te sluiten, hoe je betaalt, wat annuleren kost en waarvoor je verantwoordelijk bent. Hieronder download je de <strong>algemene voorwaarden, het modelhuurcontract en de protocollen in PDF</strong>.'),
('cms_variables','web.jak_pujcit_postup.process.steps.8.text','value','92ddf61b3cf6ed9104ed3943acdf6003',NULL,
'Na betaling ontvang je per e-mail een betaalbewijs. Daarna upload je je documenten in de reservering (identiteitskaart of paspoort en rijbewijs) – zodra ze compleet zijn, krijg je de reserveringsbevestiging met het huurcontract en de ophaalinstructies. Bij de zelfbedieningsvestiging in Velké Němčice ontvang je na verificatie van de documenten ook de toegangscodes – in de app, per e-mail en per sms.'),
('cms_variables','web.jak_pujcit_vraceni_pujcovna.cta.text','value','b412e3cda9c5a6765901c5f9e85960e1',NULL,
'Bel of schrijf ons – we adviseren je graag.'),
('cms_variables','web.jak_pujcit_vraceni_pujcovna.process.steps.3.title','value','31398efb7e71e49da74bff53804a8e0c',NULL,
'De bevestiging en factuur ontvang je per e-mail (na de eerste drie verhuringen ook een kortingscode)'),
('cms_variables','web.jak_pujcit_vyzvednuti.intro','value','ae32ac9eff0fcd147dac224c97934a99',NULL,
'De motor ophalen duurt een paar minuten. In <strong>Mezná bij Pelhřimov</strong> overhandigen we hem persoonlijk op het tijdstip dat je in de reservering hebt gekozen – samen lopen we de motor, de uitrusting en het overdrachtsprotocol door. Bij de <strong>zelfbedieningsvestiging in Velké Němčice bij Brno</strong> haal je motor en uitrusting zonder personeel op met codes uit de app.'),
('cms_variables','web.jak_pujcit.intro','value','54021776bd0a066baa06a3c3eb6f0a48',NULL,
'Bij Motogo24 – motorverhuur van de nieuwe generatie&nbsp;

–&nbsp;&nbsp;&nbsp;is huren eenvoudig, snel en eerlijk.'),
('cms_variables','web.jak.intro','value','b196f25ddca37961d9e5ca3273160af0',NULL,
'Bij Motogo24 – motorverhuur van de nieuwe generatie&nbsp;

–&nbsp; is huren eenvoudig, snel en eerlijk.'),
('cms_variables','web.katalog.outro.body1','value','943b6fb47f9df4bcef54a5ca93d9039d',NULL,
'<p>In de catalogus van MotoGo24 vind je vijf hoofdcategorieën motoren en ook scooters – kies op basis van wat je van de rit verwacht:</p>
<h3>Toermotoren</h3>
<p><strong>Toermotoren zijn het hart van onze vloot.</strong> Comfortabel, krachtig en uitgerust voor lange motorreizen. Huur bij ons een toermotor als je een meerdaagse trip door Tsjechië of naar het buitenland plant, met z''n tweeën met volle bepakking rijdt, of gewoon een machine wilt waar je na acht uur onderweg niet met een zere rug vanaf stapt. In ons aanbod vind je klassiekers zoals de <strong>Suzuki DL650 V-Strom</strong>, de moderne Italiaanse middenklasser <strong>Benelli TRK 702 X</strong> en de goede oude <strong>Varadero XL 1000</strong>.</p>
<h3>Naked bikes</h3>
<p>Een naked is iets voor jou als je graag dynamisch rijdt, van wendbaarheid houdt en een motor zoekt die even goed is in de stad als op bochtige wegen. Plezier en puur rijgenot. De ideale keuze voor dagtochten in de omgeving, cruisen door de stad of weekendtrips in de wijde omtrek. In ons aanbod hebben we de scherpe <strong>Kawasaki Z900</strong> met viercilinder, waar je meteen bij de eerste draai aan het gas verliefd op wordt, of de vlotte <strong>MT-09</strong>.</p>
<h3>Supermoto</h3>
<p>Een supermoto is voor iedereen die flink door de bochten wil vliegen en zich niet veel aantrekt van comfort op lange ritten. Hoge zit, licht frame, sterke remmen en banden met wegprofiel – een supermoto is adrenaline, ook waar je die niet verwacht. Een geweldige machine voor gevorderde rijders die het maximum uit het seizoen willen halen, en voor liefhebbers van technisch rijden in de buurt. Bij ons probeer je bijvoorbeeld de <strong>Husqvarna 701 Supermoto</strong> (rijbewijs A) – een icoon van de hele categorie – of de <strong>Yamaha XT660 X</strong>, die je al met rijbewijs A2 rijdt.</p>
<h3>Choppers en cruisers</h3>
<p>Een chopper staat symbool voor rijden zonder haast. Laag zadel, voeten naar voren, handen aan een breed stuur. Huur bij ons een chopper als de weg je meer boeit dan de bestemming, als je met z''n tweeën van een zondagsritje wilt genieten, naar een motortreffen wilt, of gewoon eens wilt ervaren hoe het is als iedereen je nakijkt. Dankzij de lage zit kom je bovendien veilig met je voeten bij de grond – daarom zijn sommige choppers ook geschikt voor minder ervaren rijders. Kies de stijlvolle <strong>Royal Enfield Shotgun 650</strong>, die je ook met rijbewijs A2 aankunt, of de legendarische <strong>Honda VTX 1800</strong> met een motor van bijna twee liter voor wie een echte reus wil ervaren.</p>
<h3>Kindermotoren</h3>
<p>We zijn een motorverhuur van de nieuwe generatie die ook kindermotoren verhuurt. We hebben machines vanaf 3 jaar voor de handigste kleine ongeduldigen tot volwaardige motoren voor tieners. Of je kind nu drie, zeven of twaalf is — bij ons vind je altijd een motor die precies past bij leeftijd en ervaring. Bovendien breiden we de vloot voortdurend uit met nieuwe modellen.</p>
<h3>Scooters</h3>
<p>Een scooter is de eenvoudigste manier om een ritje te maken. Automaat, niet schakelen, opbergruimte onder het zadel en een laag verbruik – opstappen en wegrijden. Ideaal voor een uitstapje in de buurt, ritjes door de stad en voor wie gewoon een mooie dag wat leuker wil maken. En een uitstekende keuze voor beginners of houders van rijbewijs B.</p>'),
('cms_variables','web.kontakt.intro','value','575844ee3743b366f7b4cbf89541be2c',NULL,
'Heb je een vraag over <strong>het huren van een motor</strong> of wil je advies bij je keuze?&nbsp;Bel of schrijf ons. Telefonische vragen beantwoorden we dagelijks van 8:00 tot 19:00 uur; reserveren, motoren ophalen en de AI-assistent werken nonstop. Je kunt ons ook volgen op sociale media.'),
('cms_variables','web.kontakt.outro.body1','value','1016d4b2ed7f23331d717bc893b5188e',NULL,
'Zoek je een betrouwbare <strong>motorverhuur van de nieuwe generatie</strong>? Dan zit je hier goed. <span style="font-weight: bold;">We hebben vestigingen in Mezná tussen Praag en Brno en een zelfbedieningsvestiging bij Brno</span>, en bovendien bezorgen we de motor overal in Tsjechië.&nbsp;<div><strong>De hele reservering regel je bij ons comfortabel online</strong>, wanneer het je maar uitkomt, en daarin kun je ook <span style="font-weight: bold;">zelf de data en andere details aanpassen. </span>Reserveer een motor via het reserveringsformulier op de website of via onze mobiele app. Het is makkelijk en in een paar minuten gepiept.&nbsp;</div>'),
('cms_variables','web.kontakt.outro.body2','value','d6bc66e5d7c3c3e7bc6e77f519645a0a',NULL,
'<span style="font-weight: bold; font-size: medium;">De belangrijkste voordelen van onze motorverhuur:</span><div><div>- We zijn het enige motorverhuurbedrijf in Tsjechië met een <span style="font-weight: bold;">uitgekiend systeem met volledig geautomatiseerde reservering en betaling</span>. <span style="font-weight: bold;">Bij ons hoef je niet op een reserveringsbevestiging te wachten en betaal je niets bij ter plaatse. Je regelt alles meteen zelf.</span></div><div>- We zijn het enige motorverhuurbedrijf in Tsjechië met een verzorgde <span style="font-weight: bold;">app met loyaliteitsprogramma</span>. Spaar kortingen en beloningen met elke volgende reservering.&nbsp;</div><div><strong>- We verhuren aan iedereen, zonder eisen aan ervaring.</strong> Terwijl de meeste verhuurders 2–3 jaar rijbewijs en duizenden gereden kilometers eisen, stellen wij zulke voorwaarden niet. Een geldig rijbewijs van de juiste categorie, minimaal 18 jaar en zin om te vertrekken is genoeg.</div><div>-&nbsp;<strong>We verhuren zonder borg.</strong> Geen blokkering van tienduizenden kronen op je kaart, geen contant geld neerleggen.&nbsp;</div><div>-&nbsp;<strong>We zijn een motorverhuur van de nieuwe generatie</strong> en een van de grootste motorverhuurbedrijven van Tsjechië. Dankzij ons brede wagenpark vind je bij ons altijd een geschikte machine.</div><div>-&nbsp;<strong>Ruime keuze aan motoren voor elke rijder.</strong> In onze vloot vind je <strong>toermotoren, naked bikes, supermoto''s en kindermotoren, choppers en scooters</strong>&nbsp;– van machines voor absolute beginners en kinderen tot krachtige toermotoren voor meerdaagse trips in Tsjechië en het buitenland.</div><div>- In onze vloot vind je <span style="font-weight: bold;">motoren van 16 merken</span>.</div><div>- MotoGo24 werkt op basis van vaste en <span style="font-weight: bold;">eenduidige interne processen</span>.</div><div>- <span style="font-weight: bold;">We werken met een vriendelijke bedrijfsfilosofie en 100% contractuele schadedekking</span>&nbsp;- veroorzaak je een ongeval en beschadig je de motor? We brengen je niets in rekening, tenzij je de voorwaarden van het huurcontract grof schendt.</div><div>-&nbsp;<strong>Je reserveert en kunt binnen een uur rijden.</strong> Niet dagenlang wachten op bevestiging, geen onnodig papierwerk vooraf. We verwerken de reservering vrijwel direct en de motor staat al voor je klaar. Bij de zelfbedieningsvestiging in Velké Němčice sturen we je de toegangscodes na verificatie van je documenten.</div><div>-&nbsp;<strong>Ophalen en terugbrengen zonder tijdslimiet.</strong> Voor ophalen en terugbrengen gelden bij ons geen vaste openingstijden – je kunt de motor gerust <strong>om één uur ''s nachts</strong> of op zondagavond reserveren. Wij passen ons aan jouw programma aan.</div><div>-&nbsp;<strong>Je regelt alles online, 24/7.</strong> Je vult het reserveringsformulier in, kiest de machine, de datum en het ophaaltijdstip – en daarna pas je in de reservering op elk moment zelf aan wat je wilt wijzigen. Geen gedoe, geen rijen, geen taalbarrière – de website en het reserveringssysteem zijn er ook in andere talen.</div><div>-&nbsp;<strong>Rijderuitrusting in de prijs inbegrepen.</strong> Helm, bivakmuts, jas, broek en handschoenen leen je gratis van ons – zo bespaar je duizenden kronen op eigen uitrusting. Dat is vooral handig als je van ver komt en niet alles wilt meesjouwen.</div><div>-&nbsp;<strong>Comfortabele faciliteiten ter plaatse.</strong> We hebben een prettige ruimte ingericht die je bij de meeste kleinere verhuurders niet krijgt. Je kunt gratis parkeren en gebruikmaken van een omkleedcabine, wifi en toilet.</div><div>-&nbsp;<strong>Rustige locatie zonder stadsstress.</strong> We zitten in Mezná bij Pelhřimov – goed bereikbaar met de auto, strategisch tussen Praag en Brno, vlak bij de snelweg D1. Geen gedraai door eenrichtingsstraten, geen zoeken naar een parkeerplek en geen parkeerkosten in het centrum van een grote stad.</div><div>-&nbsp;<strong>We zijn een familiaal motorverhuurbedrijf.</strong> We doen dit met ons hart. We benaderen elke klant persoonlijk en onderhouden elke machine zorgvuldig.</div><div>-&nbsp;<strong>Onbeperkt naar het buitenland.</strong> Ritten met onze motor naar het buitenland beperken we op geen enkele manier – houd je alleen aan het geldigheidsgebied op de groene kaart.</div></div>'),
('cms_variables','web.kontakt.place.address_label','value','c94715f9bd3d7ace1d848fa302c6e4ff',NULL,
'Adres:'),
('cms_variables','web.kontakt.place.billing_title','value','07c947fa1bc8a6687090045f886c86f3',NULL,
'Factuurgegevens'),
('cms_variables','web.kontakt.place.hours_label','value','9df43fde208f5e18a9aeddbe2e4cf35c',NULL,
'Openingstijden:'),
('cms_variables','web.kontakt.place.title','value','dea1e913ccd1d7ef7d903b363df713e9',NULL,
'Vestiging'),
('cms_variables','web.kontakt.quick.1.label','value','174122dba2c6eb3d1ab52cc1ff4b285e',NULL,
'SCHRIJF ONS'),
('cms_variables','web.kontakt.quick.2.label','value','1cacfe9f66b47588d1e1d667f1401c54',NULL,
'DIGITALE BRIEVENBUS'),
('cms_variables','web.kontakt.seo','value','59d000a63b67525b52ba1e80973069e3',NULL,
'Motogo24 is een motorverhuur van de nieuwe generatie. We zitten in Mezná bij Pelhřimov, zijn nonstop open en verhuren zonder borg, met complete rijderuitrusting in de prijs.'),
('cms_variables','web.kontakt.seo_text.body','value','98cb35a49bb3bc7715d525700e8b6d24',NULL,
'MotoGo24 is gevestigd in <strong>Mezná bij Pelhřimov</strong>. Hier geven we motoren uit en nemen we ze terug <strong>volgens reservering, elke dag</strong>, ook in het weekend en op feestdagen; telefonische vragen beantwoorden we dagelijks van 8:00 tot 19:00. Onze tweede, zelfbedieningsvestiging ligt in <strong>Velké Němčice bij Brno</strong>.'),
('cms_variables','web.kontakt.seo.keywords','value','7d8bc960d6a8c80a92cca454ad190cdc',NULL,
'motorverhuur, motorverhuur Pelhřimov, motor huren, motorverhuur Tsjechië, contact MotoGo24, motor huren Pelhřimov'),
('cms_variables','web.layout.confirm.paydocs.continueDocs','value','5d199e753c4462f24b2c8c7ef28c3647',NULL,
'Verder naar stap 4 — documenten'),
('cms_variables','web.layout.confirm.paydocs.emailInfo','value','7c4b5ec9d60129dcd03311065689eecc',NULL,
'We hebben je zojuist het bewijs van de ontvangen betaling (voorschotfactuur en betaalbewijs) per e-mail gestuurd.'),
('cms_variables','web.layout.confirm.paydocs.later','value','4849e1e257c67ce64818acc205ab10ad',NULL,
'Ik vul de documenten later aan'),
('cms_variables','web.layout.confirm.paydocs.lead','value','6e77e639e82d7f84ac0bbdaa99bdfa5a',NULL,
'Bedankt, {name}. De betaling is geslaagd. Nog één laatste stap — je documenten invullen en uploaden, zodat we je reservering kunnen bevestigen en de toegangscodes kunnen sturen.'),
('cms_variables','web.layout.confirm.paydocs.leadAnon','value','bbc096792e3db4f6df8345ffc1f5a5f6',NULL,
'Bedankt. De betaling is geslaagd. Nog één laatste stap — je documenten invullen en uploaden, zodat we je reservering kunnen bevestigen en de toegangscodes kunnen sturen.'),
('cms_variables','web.layout.confirm.paydocs.step1','value','35fca8d5255b688eb7b70f9d1d09c84a',NULL,
'Vul de nummers in van je identiteitsbewijs (identiteitskaart/paspoort) en rijbewijs.'),
('cms_variables','web.layout.confirm.paydocs.step2','value','439ca6842dfe1dc5680d509da47087de',NULL,
'Upload foto''s van je documenten (identiteitskaart/paspoort + rijbewijs). Zonder verificatie sturen we geen toegangscodes — bij de zelfbedieningsvestiging is uploaden noodzakelijk, zonder codes kom je niet binnen. Bij de bemande vestiging kunnen we de documenten eventueel bij de overdracht ter plaatse controleren.'),
('cms_variables','web.layout.confirm.paydocs.step3','value','2877540d78f77e33fe16c8369b89ca84',NULL,
'Zodra je de documenten hebt ingevuld, bevestigen we de reservering en sturen we het contract. De toegangscode voor de motor (en, als je uitrusting huurt, ook de kleedkamercode) sturen we na het uploaden van de voor- en achterkant van je identiteitskaart (of paspoort) en rijbewijs en controle van de gegevens.'),
('cms_variables','web.layout.confirm.pending.voucher.nextStep3','value','e8e1443ac9633723ce27dd2ca27fe550',NULL,
'Zodra de betaling is bijgeschreven, kun je de cadeaubon in je mailbox verwachten.'),
('cms_variables','web.layout.confirm.qrdocs.codesInfo','value','fc69c51478ff4bb7c04007a420dc404a',NULL,
'Zodra de betaling is bijgeschreven, sturen we je het betaalbewijs per e-mail; de reserveringsbevestiging en het contract sturen we zodra de documenten zijn geüpload. De toegangscode voor de motor (en, als je uitrusting huurt, ook de kleedkamercode) sturen we zodra de documenten compleet en in orde zijn.'),
('cms_variables','web.layout.confirm.qrdocs.title','value','cc624a3a1920e5d649ae9b060500e4fa',NULL,
'Documenten geüpload, bedankt!'),
('cms_variables','web.layout.confirm.success.emailSentBooking','value','cc00b42e8f433d7d6a9278df4bc19630',NULL,
'We hebben het bewijs van de ontvangen betaling naar je e-mail gestuurd. De reserveringsbevestiging met het contract sturen we zodra de documenten zijn geüpload.'),
('cms_variables','web.layout.confirm.success.nextBookingDocsMissing','value','61cf517da911a65e2a2638f03cc1afb3',NULL,
'Je documenten zijn nog niet geverifieerd — doe dat alsnog via het aanpassen van de reservering (foto van identiteitskaart/paspoort + rijbewijs). Zonder verificatie sturen we geen toegangscodes: bij de zelfbedieningsvestiging kom je zonder codes niet binnen, bij de bemande vestiging controleren we de documenten bij de overdracht ter plaatse.'),
('cms_variables','web.layout.editRez.cancel.success','value','ad742a0caeb8022a9a1bee4a19f6f51f',NULL,
'De reservering is geannuleerd. We hebben de terugbetaling van {amount} ({percent}%) gestart — het geld komt terug via dezelfde weg waarlangs de reservering is betaald (op een kaart meestal binnen 5–10 werkdagen).'),
('cms_variables','web.layout.editRez.shorten.success','value','1aeb7414baa764b277ec8f6655f0346c',NULL,
'Reservering ingekort. We hebben de terugbetaling van {amount} ({percent}%) gestart — het geld komt terug via dezelfde weg waarlangs de reservering is betaald (op een kaart meestal binnen 5–10 werkdagen).'),
('cms_variables','web.layout.editRez.storno.note','value','37925ffeebe50aca2634d2b72d81a34c',NULL,
'De terugbetaling verloopt via dezelfde weg waarlangs de reservering is betaald (op een kaart meestal binnen 5–10 werkdagen).'),
('cms_variables','web.layout.rez.pickup.selfServiceNoDelivery','value','41a3e938c17ee0cceb2a943fb62cafa9',NULL,
'Nog niet beschikbaar bij de zelfbedieningsvestiging'),
('cms_variables','web.layout.rez.pickup.selfServiceNoDeliveryText','value','06aa490c120d99b88e4cd9b8ebc30724',NULL,
'Motoren van de zelfbedieningsvestiging worden alleen op de vestiging opgehaald en teruggebracht — nonstop (24/7) met een code die je ontvangt na betaling en verificatie van je documenten. Bezorging op of ophalen van een adres bieden we voor deze motoren nog niet aan; in de toekomst voegen we deze dienst toe.'),
('cms_variables','web.layout.rezervace.description','value','fbfd275fdc2f096fc9695921671bea9e',NULL,
'Reserveer online een motor bij MotoGo24, de motorverhuur van de nieuwe generatie. Zonder borg, uitrusting inbegrepen, nonstop. Kies, plan en betaal.'),
('cms_variables','web.layout.rezervace.keywords','value','ab41b8ed1cc5c559286d8bcb689e88a4',NULL,
'motor online reserveren, motor huren, motorverhuur, motorverhuurbedrijf, online boeken'),
('cms_variables','web.layout.voucher.fieldDic','value','6a21352a9cafd98178aed5d427fc4bcb',NULL,
'Btw-nummer (optioneel)'),
('cms_variables','web.layout.voucher.pageTitle','value','fffb57857b94a28ec8903e15688c6a78',NULL,
'Cadeaubon kopen | Motorverhuur MotoGo24'),
('cms_variables','web.mapa_stranek.outro.body2','value','064fd068fd50605730e4d87229f90d26',NULL,
'Kom je er nog niet uit? Neem contact met ons op via telefoon, e-mail of onze sociale media — je vindt ze bij <a href="/kontakt">Contact</a>. Telefonische vragen beantwoorden we dagelijks van 8 tot 19 uur, de AI-assistent op de website helpt je altijd — met de motorkeuze, de datum en het bestellen van een cadeaubon.'),
('cms_variables','web.oblasti.citiesLabel','value','290bf90b0240ad2c7d1b45d6cd130a6c',NULL,
'Motorverhuur in steden:'),
('cms_variables','web.oblasti.cta.buttons.0.label','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'MOTOR RESERVEREN'),
('cms_variables','web.oblasti.region.jihocesky_kraj.citiesTitle','value','6102306cf4915eb4896d437ba7048ca7',NULL,
'Waar we de motor bezorgen'),
('cms_variables','web.oblasti.region.jihocesky_kraj.h1','value','ea17b23b75c42c6543df46e98ffc65b8',NULL,
'Motorverhuur Zuid-Boheemse regio'),
('cms_variables','web.oblasti.region.jihocesky_kraj.heroCta','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'MOTOR RESERVEREN'),
('cms_variables','web.oblasti.region.jihomoravsky_kraj.citiesTitle','value','6102306cf4915eb4896d437ba7048ca7',NULL,
'Waar we de motor bezorgen'),
('cms_variables','web.oblasti.region.jihomoravsky_kraj.heroCta','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'MOTOR RESERVEREN'),
('cms_variables','web.oblasti.region.vysocina.citiesTitle','value','6102306cf4915eb4896d437ba7048ca7',NULL,
'Waar we de motor bezorgen'),
('cms_variables','web.oblasti.region.vysocina.h1','value','db9bf1dbb1261e2433197dfa71e076be',NULL,
'Motorverhuur Vysočina'),
('cms_variables','web.oblasti.region.vysocina.heroCta','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'MOTOR RESERVEREN'),
('cms_variables','web.oblasti.regionCta','value','81b4494e1aaf72a9f3ca9e2a4a4c7abf',NULL,
'Regio bekijken'),
('cms_variables','web.oblasti.seo.keywords','value','4ce1329f5deab799f09a8d96f50babf5',NULL,
'motorverhuur, motorverhuurbedrijf, motorverhuur per stad, motor huren, motor zonder borg, MotoGo24'),
('cms_variables','web.oblasti.seo.title','value','2ab436a75c71bf62a751dd6dbc4a806c',NULL,
'Motorverhuur Tsjechië per regio en stad | MotoGo24'),
('cms_variables','web.pobocky.back_link','value','1f9e0dfe6f3701c36affcf3c6a30598f',NULL,
'← Alle vestigingen'),
('cms_variables','web.pobocky.branches.0.gallery_title','value','d8e3037e6772bce54466c7d2e9420df2',NULL,
'Fotogalerij van de vestiging'),
('cms_variables','web.pobocky.branches.0.seo_title','value','cc5acd144371ac9c6b4a5be9d8b86339',NULL,
'Motorverhuur Pelhřimov – vestiging Mezná | MotoGo24'),
('cms_variables','web.pobocky.branches.1.gallery_title','value','d8e3037e6772bce54466c7d2e9420df2',NULL,
'Fotogalerij van de vestiging'),
('cms_variables','web.pobocky.branches.1.gear','value','28931e776231ffb8da3ada47fbfa7cc1',NULL,
'Beschikbaar zijn alleen <strong>helm, jas met rugprotector, broek, handschoenen, bivakmuts en laarzen</strong> – de rijderuitrusting zit in de prijs, motorlaarzen tegen meerprijs. Jassen en broeken tot maat <strong>4XL</strong> (grotere maten tot 6XL bieden we in Mezná). <strong>Regenkleding</strong> en andere aanvullende uitrusting verhuren we niet bij de zelfbedieningsvestiging – die zijn er alleen bij de bemande vestiging in Mezná. Je past de uitrusting in de kleedkamer, en als een maat niet zit, neem je een andere beschikbare en vink je die gewoon aan in het overdrachtsprotocol. Een reflectievest, verbandtrommel, ongevallenformulier, schijfremslot en het sleuteltje van de telefoonhouder vind je in de motor.'),
('cms_variables','web.pobocky.branches.1.seo_description','value','df9593afa93c47f52f47aa3e50009499',NULL,
'Zelfbediening bij Brno: codes uit de app, kleedkamer met uitrusting en box met de motor. Terugbrengen op de laatste dag tot 24:00, gratis parkeren.'),
('cms_variables','web.pobocky.branches.1.seo_title','value','74b5cdca73a156d69351b118f570b87d',NULL,
'Velké Němčice: motorverhuur met zelfbediening | MotoGo24'),
('cms_variables','web.pobocky.seo.description','value','ea11a35edcf4f5749da458111147dbf8',NULL,
'Kaart van MotoGo24-vestigingen: Mezná bij Pelhřimov met persoonlijke overdracht en Velké Němčice bij Brno 24/7 zelfbediening. Reviews en reserveren.'),
('cms_variables','web.pobocky.seo.keywords','value','d95dc2a4e3f73fea2230fc8f26c7da6c',NULL,
'vestigingen MotoGo24, motorverhuur Pelhřimov, motorverhuur Brno, motorverhuur zelfbediening, Velké Němčice, Mezná'),
('cms_variables','web.pobocky.seo.title','value','750db1645d79d4e5b4fff25a4d6d9a34',NULL,
'Vestigingen motorverhuur Tsjechië – kaart en reviews'),
('cms_variables','web.postup.intro','value','77b44e957cb067dc3a95856b76ecfd37',NULL,
'Bij <b>Motogo24</b> – <b>motorverhuur van de nieuwe generatie</b>&nbsp;

–&nbsp;&nbsp;&nbsp;is huren eenvoudig, snel en eerlijk. <b>Zonder borg</b>, <b>met rijderuitrusting in de prijs</b> en <b>nonstop service</b> voor het ophalen en terugbrengen van de motor. Ontdek zelf hoe makkelijk het werkt!'),
('cms_variables','web.poukazy.faq.items.0.a','value','0fcd51c95c3427932bab672be5010333',NULL,
'Alle bonnen zijn <strong>3 jaar</strong> geldig vanaf de datum van uitgifte. De ontvanger kiest zelf de huurdatum.'),
('cms_variables','web.poukazy.faq.items.0.q','value','646e80fbbd2609c812768bcd2ea243e1',NULL,
'Hoe lang is de cadeaubon geldig?'),
('cms_variables','web.poukazy.faq.items.1.q','value','8cd4433de0b9635707be678fd9497e15',NULL,
'Hoe bezorgen jullie de bon?'),
('cms_variables','web.poukazy.faq.items.2.a','value','a923926c2923b68ab3748635632d8e83',NULL,
'Nee. <strong>We verhuren zonder borg</strong>. De voorwaarden zijn duidelijk en eerlijk, de rijderuitrusting zit in de prijs.'),
('cms_variables','web.poukazy.faq.items.2.q','value','43ee2352d6941e738cc22658ff76a456',NULL,
'Moet de ontvanger een borg betalen?'),
('cms_variables','web.poukazy.faq.items.3.q','value','bf1651e01fd31a9d8b11602815e9221a',NULL,
'Kan de datum van verzilvering worden gewijzigd?'),
('cms_variables','web.poukazy.faq.items.4.q','value','3381812aab45298e9e6a1b5930f35bbb',NULL,
'Voor welke motoren is de bon te gebruiken?'),
('cms_variables','web.poukazy.how.items.0','value','81a3e324fb1dd2c09edad96149cef794',NULL,
'<span style="font-weight: bold;">Toermotoren</span>&nbsp;– een weekendroadtrip door heel Tsjechië en het buitenland.'),
('cms_variables','web.pujcovna.ben.bottom','value','81415de49d8987f2b769150bad5283bf',NULL,
'<b>Zoek je een motorverhuur van de nieuwe generatie?</b> Motogo24 biedt eerlijke voorwaarden, een duidelijke werkwijze en perfect onderhouden machines voor trips in Tsjechië en het buitenland.'),
('cms_variables','web.pujcovna.benefits.closing','value','81415de49d8987f2b769150bad5283bf',NULL,
'<b>Zoek je een motorverhuur van de nieuwe generatie?</b> Motogo24 biedt eerlijke voorwaarden, een duidelijke werkwijze en perfect onderhouden machines voor trips in Tsjechië en het buitenland.'),
('cms_variables','web.pujcovna.cta.text','value','8b2bbcdbaa0b80d52778cfbb8890a264',NULL,
'Onze <strong>motorverhuur van de nieuwe generatie</strong>&nbsp;is <strong>nonstop</strong> open. Een paar klikken en je rit kan beginnen.'),
('cms_variables','web.pujcovna.h1','value','4d2d9f118eb3e8ed0df039f6a72575c9',NULL,
'Motorverhuur van de nieuwe generatie MotoGo24'),
('cms_variables','web.pujcovna.intro','value','f98b74bc60393690dee0a26ea5605cd4',NULL,
'<b>MotoGo24 – motorverhuur van de nieuwe generatie</b> met vestigingen bij Pelhřimov en bij Brno – biedt <b>motorverhuur</b> zonder onnodige drempels – zonder borg, met online reserveren en rijderuitrusting in de prijs. Kies uit <b>toermotoren</b>, <b>supermoto''s</b>, <b>naked bikes</b> en <b>kindermotoren</b> en vertrek wanneer je wilt volgens je reservering.&nbsp;'),
('cms_variables','web.pujcovna.intro.body','value','f98b74bc60393690dee0a26ea5605cd4',NULL,
'<b>MotoGo24 – motorverhuur van de nieuwe generatie</b> met vestigingen bij Pelhřimov en bij Brno – biedt <b>motorverhuur</b> zonder onnodige drempels – zonder borg, met online reserveren en rijderuitrusting in de prijs. Kies uit <b>toermotoren</b>, <b>supermoto''s</b>, <b>naked bikes</b> en <b>kindermotoren</b> en vertrek wanneer je wilt volgens je reservering.&nbsp;'),
('cms_variables','web.pujcovna.intro.h1','value','4d2d9f118eb3e8ed0df039f6a72575c9',NULL,
'Motorverhuur van de nieuwe generatie MotoGo24'),
('cms_variables','web.pujcovna.process.title','value','6a96cf0b8dafe5c4c8e102f34e4413d7',NULL,
'Hoe het huren van een motor verloopt'),
('cms_variables','web.pujcovna.seo.description','value','022696e26c92ff0469ab7ed43a5a8f29',NULL,
'MotoGo24 – motorverhuur van de nieuwe generatie. Zonder borg, online reserveren, uitrusting inbegrepen. Toer, naked, supermoto, kids, scooters. Nonstop.'),
('cms_variables','web.pujcovna.seo.keywords','value','66b1433b9633bbf5dc48411f374d9a0b',NULL,
'motorverhuur, motorverhuur nieuwe generatie, motorverhuur Pelhřimov, motor huren, motorverhuur Tsjechië, motorfiets huren, motorverhuurbedrijf, motor zonder borg, nonstop motorverhuur, MotoGo24'),
('cms_variables','web.pujcovna.seo.title','value','ed639b46aadcb858dd2b994ebc833fee',NULL,
'Over onze motorverhuur van de nieuwe generatie | MotoGo24'),
('cms_variables','web.pujcovna.step.8','value','c6ab3ac43a73b0189716a0b7bae5f810',NULL,
'8. Korting op je volgende rit – Na elk van de eerste drie voltooide verhuringen sturen we je automatisch een kortingscode voor je volgende reservering.'),
('faq_items','bc998060-a598-433c-acc3-f0f03c32ca14','question','e7a097dacb5e093814b54a61217ce862',NULL,
'Heb ik iets speciaals nodig voor het buitenland?'),
('faq_items','bc998060-a598-433c-acc3-f0f03c32ca14','answer','a25c86dc0b83629b825436033939f128',NULL,
'Niets speciaals – het kentekenbewijs en de groene kaart horen bij de motor. We raden aan het <strong>huurcontract</strong> bij je te hebben, dat we je samen met de reserveringsbevestiging per e-mail sturen zodra er betaald is en je documenten zijn geüpload.&nbsp;<div>Het huurcontract dient als bewijs van rechtmatig gebruik van het voertuig bij een eventuele politiecontrole. We raden ook aan een reisverzekering af te sluiten.</div>'),
('faq_items','9d0038c0-0839-4485-a900-123c816b98af','question','df6e02788922dca81b31adbdea16ee6e',NULL,
'Hoe verloopt een reservering?'),
('faq_items','9d0038c0-0839-4485-a900-123c816b98af','answer','d94e13385811e62de3070ae92172ab10',NULL,
'Via het <span style="font-weight: bold;">reserveringsformulier</span>. Het <span style="font-weight: bold;">invullen </span>is <span style="font-weight: bold;">eenvoudig </span>en duurt 2 minuten. Je vult de basisgegevens in, controleert het overzicht en de prijs en betaalt online.&nbsp;<div>Je kunt ook rechtstreeks reserveren <span style="font-weight: bold;">in onze nieuwe app</span>, te downloaden in Google Play (Android) en in de App Store (iPhone).</div><div><span style="font-weight: bold;">Ben je geen fan van online reserveren, bel ons dan en maak een afspraak op een bepaald tijdstip bij de motorverhuur zelf, waar je de machines kunt bekijken en we de reservering samen kunnen maken.&nbsp;</span></div><div><div><br></div><div>Na betaling ontvang je per e-mail het bewijs van de ontvangen betaling. Daarna upload je je documenten in de reservering (identiteitskaart of paspoort en rijbewijs) – zodra ze compleet zijn, krijg je de reserveringsbevestiging met het huurcontract, bij de zelfbedieningsvestiging in Velké Němčice ook de toegangscodes. Het contract geldt vanaf de overname van de motor (bij de zelfbedieningsvestiging door het ondertekenen van het overdrachtsprotocol op het scherm).</div></div>'),
('faq_items','745b52dd-712d-4bb8-b1ca-65204ef49b90','question','4ec205274cb78a806631ca01738d9126',NULL,
'<strong>Ik heb een bon van MotoGo24 gekocht op Slevomat, hoe verzilver ik hem?</strong><br>'),
('faq_items','745b52dd-712d-4bb8-b1ca-65204ef49b90','answer','8694a78ce09444231d40c8729e2f7713',NULL,
'<blockquote><p>Heel eenvoudig — de datum, de motor en al het andere kies je rechtstreeks op onze website (klik op de knop RESERVEREN). In het reserveringsformulier vul je alle nodige gegevens in en verzilver je de bon in het veld <span style="font-weight: bold;">Kortingscode/cadeaubon.&nbsp;</span>Alleen de code invoeren is genoeg. Of nog eenvoudiger: verzilver hem in de app van MotoGo24. Een bon van Slevomat geldt voor de reservering van elke motor – niet voor losse uitrusting, een abonnement, de webshop of de aankoop van een cadeaubon.&nbsp;</p></blockquote>'),
('faq_items','57912624-b5dd-4412-bbcc-e20d9c7a5938','question','48da7232a60d779e51730ae85ea2803b',NULL,
'Hebben jullie een loyaliteitsprogramma?'),
('faq_items','57912624-b5dd-4412-bbcc-e20d9c7a5938','answer','2ba650c271501f89aa5619b125c72879',NULL,
'<p>Ja! Het loyaliteitsprogramma maakt deel uit van onze mobiele app. Voor elke voltooide motorhuur spaar je punten en stijg je naar een hoger niveau – elk niveau betekent een hogere korting (1 tot 20 %) op volgende motorreserveringen die je in de app maakt. Je niveau en hoeveel je nog nodig hebt voor het volgende zie je na het inloggen in de app. De app vind je in Google Play (Android) en in de App Store (iPhone).</p>
<p>En we denken ook buiten de app aan je — na elk van de eerste drie voltooide motorverhuringen sturen we je per e-mail een kortingscode van 200 Kč voor je volgende huur.</p>'),
('faq_items','1f0e38c0-35a8-4737-93ba-bde974234a9e','question','9d055e59a2e929d5de2fb69e105c489b',NULL,
'Mag ik ook buiten de EU reizen?'),
('faq_items','1f0e38c0-35a8-4737-93ba-bde974234a9e','answer','f89fa9e03915274194b3a7d2fef36fa3',NULL,
'Ja, <span style="font-weight: bold;">je kunt</span> <span style="font-weight: bold;">ook </span>naar <span style="font-weight: bold;">landen buiten de EU</span> vertrekken. Je moet alleen het geldigheidsgebied van de groene kaart aanhouden vanwege de verplichte WA-verzekering – de toegestane landen staan in het huurcontract. Naar landen waar de groene kaart niet geldt (bijvoorbeeld Afrikaanse staten) en naar Wit-Rusland, Iran, Rusland, Servië en Cyprus mag je niet met de motor rijden.&nbsp;'),
('faq_items','b0f644e0-643d-495f-b6db-7a752c02cbeb','question','8f132536deee1652123406590c02ea3b',NULL,
'Mag ik met de motor naar het buitenland?'),
('faq_items','b0f644e0-643d-495f-b6db-7a752c02cbeb','answer','526c3bab24125674bf53de37d6c23ead',NULL,
'Ja, je kunt met de motor zonder problemen naar het buitenland. Ritten buiten Tsjechië beperken we niet, je moet alleen het geldigheidsgebied van de verzekering (groene kaart) aanhouden.<br>De verzekering geldt niet voor Wit-Rusland, Iran, Rusland, Servië en Cyprus, noch voor landen waar de groene kaart helemaal niet geldt (bijvoorbeeld Afrikaanse staten) – rijden naar deze landen is daarom verboden. De toegestane landen staan in het huurcontract.'),
('faq_items','eb9da018-552b-4c67-a224-e7b116c0c55f','question','4da24a2846bb562689d7f416004c5baf',NULL,
'Kan ik pas betalen bij het ophalen van de motor?'),
('faq_items','eb9da018-552b-4c67-a224-e7b116c0c55f','answer','b88a6e00718674116db9c5af9bf04f93',NULL,
'Nee. Je betaalt altijd vooraf online – met kaart (ook via Apple Pay of Google Pay), of met een QR-code / bankoverschrijving. Bij een overschrijving wacht de reservering op de betaling gedurende de termijn die je bij de betaling en in de e-mail ziet; komt de betaling niet op tijd binnen, dan wordt de reservering geannuleerd en komt de datum weer vrij. Contant geld of betaling ter plaatse accepteren we niet.'),
('faq_items','77557a0b-8c40-431e-a966-34848e738b7b','question','76323002193b4244068ce2faf9ebd8f2',NULL,
'<span style="font-weight: bold;">Kan ik bij jullie alleen uitrusting huren als ik een eigen motor heb?</span>'),
('faq_items','77557a0b-8c40-431e-a966-34848e738b7b','answer','67b5e8c4e39ef880249c997a3762c578',NULL,
'Ja. Helm, jas, broek, handschoenen en laarzen kun je zonder motor online bestellen en betalen in het onderdeel <a href="/pujceni-obleceni">Kledingverhuur</a> – daar vind je de actuele prijslijst en de vestigingen waar de verhuur beschikbaar is.<div><br></div><div>We lenen je ook graag regenkleding, een schijfremslot, een bagagenet, een tanktas e.d. De prijs is 100 Kč voor de hele set per dag (of je nu alles wilt huren of maar een deel, maakt niet uit). Deze aanvullende uitrusting verhuren we alleen bij de bemande vestiging in Mezná bij Pelhřimov – laat het ons vooraf weten, dan spreken we af. Je betaalt altijd vooraf online – ter plaatse wordt niets betaald.</div>'),
('cms_pages','c3356f4a-e608-4bca-b16d-dcee9dc6c101','title','2491987ce0dbd08d382dea38dda79b25',NULL,
'100% contractuele schadedekking: eigen risico 0 Kč'),
('cms_pages','c3356f4a-e608-4bca-b16d-dcee9dc6c101','excerpt','63e66acc256ffa44408aa2653ef856a6',NULL,
'Beschadig je de motor door eigen schuld, dan betaal je bij MotoGo24 0 Kč eigen risico. Wanneer de dekking geldt en wat niet: diefstal, uitrusting, grove schending.'),
('cms_pages','c3356f4a-e608-4bca-b16d-dcee9dc6c101','content','cf99ac28a66dd0fa6fa6a69ef4e53200',NULL,
'<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Eerst het vervelende
deel, waar niemand graag over praat</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Een motorhuur plannen
is leuk. Het contract tekenen al een stuk minder. En de meeste mensen blijven daarbij precies op
één punt haken: „Wat als ik de motor kapot maak?“</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Dat is een volkomen terechte
vraag. Zelfs een banale omvaller op de parkeerplaats kan al krassen op de tank,
een afgebroken hendel en geschaafde koffers betekenen. Bij veel verhuurders hoor je dan dat het eigen risico
minstens 10 % van de waarde van de machine is, met een minimum van zo''n 20 of 30 duizend kronen. Plus
de borg die ze op je kaart blokkeren.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Precies dat
gevoel wilden we uit de verhuur halen. De borg hadden we al eerder afgeschaft. Nu gaan we
een stap verder.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Wat is 100% contractuele
schadedekking</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Eenvoudig
gezegd: <strong>als je tijdens de huur de motor beschadigt en jij de veroorzaker bent, hoef je de
schade niet te vergoeden. Je eigen risico is 0 Kč en de kosten draagt MotoGo24.</strong></p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Het gaat om
typische situaties die ook ervaren rijders overkomen:</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• een verkeersongeval dat jij hebt veroorzaakt,</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• een val bij lage snelheid of in het terrein,</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• de machine laten omvallen op de parkeerplaats of bij het manoeuvreren,</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• schade door onvoorzichtig hanteren.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><br></p><p style="margin-bottom: 8.0pt; line-height: 115%">Dit hoort nu eenmaal bij het leven met een motor en zo zien wij het ook.&nbsp;</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">En nog een
situatie die goed is om te weten: <strong>als niet jij het ongeval veroorzaakt</strong> – iemand anders rijdt
tegen je aan, iemand beschadigt de machine opzettelijk, er valt bij storm een boom
op – <span style="font-weight: bold;">ben je sowieso niet aansprakelijk voor de schade. Die wordt afgehandeld via de WA-verzekering van de
veroorzaker.</span></p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Onder welke voorwaarden geldt
de dekking</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Om dit te laten
werken, hebben we vier dingen van je nodig. Het zijn geen valstrikken, het zijn
vanzelfsprekendheden:</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">1. <strong>Geen grove schending van de voorwaarden. </strong>Dus:
je rijdt niet onder invloed van alcohol of verdovende middelen, je hebt een geldig rijbewijs van de juiste categorie, je geeft de motor niet aan iemand die niet in het contract staat, je rijdt geen races of wedstrijden en er is geen sprake van opzet of een andere grove schending van het contract of de algemene voorwaarden.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">2. <strong>Je meldt het onmiddellijk. </strong>Bel ons zodra de
omstandigheden het toelaten. We hebben een SOS-lijn en in de app van MotoGo24 regel je het met een paar
tikken.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">3. <strong>Bij een ongeval bel je de politie. </strong>De politie moet de gebeurtenis onderzoeken.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">4. <strong>Je werkt mee aan het onderzoek. </strong>Foto''s, ongevallenformulier,
beschrijving van de situatie. Meer niet.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Als je hieraan
voldoet, is het van jouw kant afgehandeld.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Wat de dekking niet omvat –
we zeggen het eerlijk</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">We willen niet dat
iemand een uitzondering pas ontdekt wanneer hij naast een beschadigde motor staat. Dus
ronduit:</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong>Diefstal
valt niet onder de dekking. </strong>Hier blijven de regels ongewijzigd: als je de machine
goed beveiligt (stuurslot, sleutel eruit, verlichte openbare plek, ''s nachts bij voorkeur een bewaakte parkeerplaats of garage, gebruik van het schijfremslot) en ze verdwijnt
toch, betaal je maximaal 30 000 Kč.&nbsp; Dat de machine goed beveiligd was, moet jij aantonen. Als je de beveiligingsregels schendt (sleutel in het contact, stuur niet op slot, zonder schijfremslot, parkeren op een onverlichte plek), ben je aansprakelijk tot de gangbare marktwaarde van de motor.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong>Gehuurde
uitrusting heeft eigen regels. </strong>Helm, jas, handschoenen, broek, bivakmuts, reflectievest,
verbandtrommel, kentekenbewijs – dit krijg je allemaal van ons en het staat in het overdrachtsprotocol
vermeld. Als uitrusting kwijtraakt of niet wordt teruggebracht, betaal je die volledig. Als
ze beschadigd terugkomt boven de normale slijtage, betaal je de reparatie of het herstel in
de oorspronkelijke staat. Gewone schaafplekken en slijtage door het rijden rekenen we natuurlijk niet aan – we
hebben het over een kapotte helm, een gescheurde jas of een ontbrekende broek.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong>De dekking
geldt voor de motor, niet voor jou en je spullen. </strong>Het is geen ziektekostenverzekering en ook geen
verzekering van je eigen uitrusting. Je eigen pak, helm, telefoon in je rugzak –
dat is voor jouw rekening.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Waarom we het geen
„cascoverzekering“ noemen</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Omdat het geen
verzekering is en het oneerlijk zou zijn het zo te noemen. <strong>MotoGo24 is geen verzekeraar</strong>
en de contractuele schadedekking is geen verzekering in de zin van de verzekeringswet.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><span style="font-weight: bold;">Het is een contractuele
afspraak tussen jou en ons, waarmee wij vrijwillig afzien van het recht om van
jou vergoeding van schade aan de motor te eisen.&nbsp;</span> Praktisch ziet het resultaat er voor jou <strong>beter</strong> uit. Bij een klassieke cascoverzekering staat tussen jou en de verhuurder nog een verzekeraar – en als die de uitkering verlaagt of afwijst, komt het verschil meestal bij jou terecht. Bij ons is er geen derde partij.&nbsp;</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Wat te doen als er iets
gebeurt</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Bewaar dit
ergens, bij voorkeur in je telefoon:</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">1. <strong>Zorg voor veiligheid. </strong>Voor jezelf, je passagier en andere
betrokkenen. De motor kan wachten!</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">2. <strong>Bel 155 of 112 als er iemand gewond is.</strong></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">3. <strong>Bel altijd de politie </strong>(158, in het buitenland de plaatselijke politie) – dat is een voorwaarde voor de contractuele schadedekking.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">4. <strong>Fotografeer alles. </strong>De schade, de positie van de voertuigen, de omgeving,
de kentekenplaten.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">5. <strong>Laat van je horen. </strong>Telefonisch of via
SOS in de app. Wij loodsen je door de rest.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Repareer niets
op eigen houtje en doe zonder overleg met ons niets meer met de machine.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Waarom we dit doen</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Omdat we
zelf motorrijders zijn en een idee hebben welke zorgen er door je hoofd spelen, wat je waarschijnlijk bezighoudt en welke diensten je graag zou willen:</p><p style="margin-bottom: 8.0pt; line-height: 115%">Bijvoorbeeld huren zonder
borg. Zonder een absurd streng contract. Zonder de kleine lettertjes ergens in de bijlagen te moeten lezen. Zonder dat er de hele huurperiode door je hoofd spookt: „laat ik hem alsjeblieft niet laten vallen, dat kost een fortuin“.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Een motor hoort te draaien
om het rijplezier, niet om bangmakerij. Het rekenwerk is vanaf nu onze zorg. Breek je er het hoofd niet over en plan liever een flinke trip – zodat het de moeite waard is!</p><p style="margin-bottom: 8.0pt; line-height: 115%">Dus een goede reis en hopelijk tot snel.</p><p style="margin-bottom: 8.0pt; line-height: 115%">Petra van MotoGo24</p>

<div style="border: none; border-bottom: solid #CCCCCC 1.0pt; padding: 0cm 0cm 6.0pt 0cm">

</div>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong><br></strong></p><p style="margin-bottom: 8.0pt; line-height: 115%"><strong>Wil je een
motor huren? </strong>De reservering regel je in een paar minuten online, zonder borg, met schadedekking
in de prijs. Kijk in de&nbsp;<a href="https://www.motogo24.cz/katalog" rel="noopener" target="_blank">motorcatalogus</a>&nbsp;of download de app
MotoGo24 (Google Play voor Android en de App Store voor iPhone).</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><em><span style="font-size: 9.5pt; line-height: 115%; color: #666666">De volledige en bindende tekst van de voorwaarden vind je in de algemene voorwaarden en in het huurcontract. Dit
artikel is een samenvatting voor een beter overzicht, geen juridisch document.</span></em></p>'),
('cms_pages','bd6dece7-5a8c-44fb-8221-31cee3aa7c76','title','f245073119a3f9130a756173da18c55f',NULL,
'Motorbruiloft: een verhaal en tips voor motoren'),
('cms_pages','bd6dece7-5a8c-44fb-8221-31cee3aa7c76','excerpt','ad700effc69c7e1b3f4722768661ea96',NULL,
'Trouwen op de motor? Het verhaal van Dáša en Lukáš, vijf redenen voor een motorbruiloft en hoe je bij MotoGo24 meerdere motoren regelt, met bruiloftskorting.'),
('cms_pages','bd6dece7-5a8c-44fb-8221-31cee3aa7c76','content','a67a9d121d8c8271c1b02c32f75bfe0a',NULL,
'<p style="margin-bottom: 5.0pt; text-align: justify"><span style="color: rgb(26, 26, 26);">Brullende machines voor de kerk. Opgewonden
bruiloftsgasten. Zonnestralen op de daken van de omliggende gebouwen. Een roodharige bruid
in een witte jurk wapperend in de wind. Een bruidegom met&nbsp;een licht nerveuze, maar warme
glimlach. Kindergelach en nieuwsgierige blikken van voorbijgangers.</span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Laat je niet misleiden. Dit is geen scène
uit&nbsp;een film, maar een onvervalste <b>motorbruiloft</b>.</span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Bij MotoGo24 zeggen we altijd dat je vrijheid
kunt huren — dat elke motor jouw toegangsticket is tot&nbsp;avontuur en
belevenissen die je niet vergeet. </span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Maar we hebben je nog niet verklapt dat je samen met&nbsp;ons
ook <b>de vrijheid</b> <b>kunt opgeven</b>. En dat letterlijk.</span> <b><span style="color: #1A1A1A">Als bruidegom en bruid op twee wielen JA zeggen,
eindigt de ene rit — en begint de gezamenlijke.</span></b><span style="color: #1A1A1A">
Sprookjesachtiger. Luider. Echter.<b> </b></span></p>

<h2 style="text-align: justify"><span style="font-size: 14.0pt">Dit artikel
is niet toevallig ontstaan</span></h2>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Erachter zitten <b>onze vrienden</b>. Dáša
en&nbsp;Lukáš. Een stel zo eigen, open, vriendelijk en energiek als je je maar
kunt voorstellen. </span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Ze wilden niet trouwen omdat „het zo hoort“.
Ze wachtten jaren, ook al kregen ze van hun omgeving vaak te horen: het wordt tijd.  <b>Ze besloten op hun eigen manier te trouwen — op
het moment dat niemand het nog verwachtte.</b></span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">En ook nog op&nbsp;een datum waarop niemand je wil
trouwen. 1 mei. Een nationale feestdag. Dat kan zogenaamd niet. Maar dit tweetal is het bewijs
dat alles kan en dat ook een langdurige liefde bergen kan verzetten.</span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Buiten de voorbeelden, buiten de tabellen, buiten het sjabloon.</span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Hoewel de ceremonie vanwege de ongewone datum
in&nbsp;de kerk moest plaatsvinden, gaven ze hun passie niet op: motoren. Nu denk je
misschien: „Hoe combineer je motoren met&nbsp;een kerk?“ Het antwoord is: „Verrassend
goed.“ De bruiloft was geweldig. Vol emoties, vreugde, onverwachte wendingen en geurend
naar seringen. </span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><b><span style="font-size: 14.0pt; line-height: 133%">Waarom een
motorbruiloft? 5 redenen die je overtuigen</span></b></p>

<h3 style="margin-top: 13.0pt; text-align: justify">1. Ze is authentiek. Het is geen
pose.</h3>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Een motorbruiloft gaat er niet om een
motor in de hoek te zetten en de bruid ernaast te fotograferen. <b>Het gaat erom dat motoren
deel uitmaken van je leven — en op die dag dus ook.</b> Je past je niet aan tradities aan.
<i>Je past de tradities aan jezelf aan.</i></span></p>

<h3 style="margin-top: 13.0pt; text-align: justify">2. Ze is voor iedereen
onvergetelijk</h3>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Een gewone bruiloft ben je na een maand vergeten. <b>Een
motorbruiloft herinner je je jarenlang.</b> De oorverdovende aankomst van de motorcolonne, de geur
van benzine en leer, de onverwachte looks van de gasten. Dat zijn momenten waarop zelfs de harten
sneller kloppen van mensen die motoren nooit iets vonden.</span></p>

<h3 style="margin-top: 13.0pt; text-align: justify">3. Ze doorbreekt de formaliteit — vanzelf</h3>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Niemand let erop of alles volgens het
protocol gaat. <b>De belevenissen</b> zijn belangrijker. Geen gedwongen dans, geen stress over de
tafelschikking. In plaats van bruiloftstheater krijg je echte momenten — degene die
er echt toe doen.</span></p>

<h3 style="margin-top: 13.0pt; text-align: justify">4. Perfecte beelden</h3>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Een open landschap bij zonsondergang. Motoren geparkeerd
in&nbsp;een kersenlaan. Helmen naast elkaar in het gras. <b>Foto''s van een motorbruiloft
zijn geen documentatie, ze zijn </b><i>een verhaal</i> — filmisch sterk, ongelooflijk
eigenzinnig.</span></p>

<h3 style="margin-top: 13.0pt; text-align: justify">5. Ze zendt een duidelijke boodschap uit:
Dit zijn wij.</h3>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><b><span style="color: #1A1A1A">Een motorbruiloft zegt: we doen niet alsof
we iets zijn wat we niet zijn.</span></b><span style="color: #1A1A1A"> Dit is onze passie,
onze vrijheid, onze liefde. En wie daar niet van onder de indruk is… die is waarschijnlijk niet ons soort
mens. </span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Het hoeft geen leren vest in plaats van een jasje en een ceremonie
op een motorcrossbaan te zijn. <b>Het kan subtiel, stijlvol, wild, romantisch of heel
minimalistisch zijn…</b></span></p>

<h2 style="text-align: justify"><span style="font-size: 14.0pt">Wat hebben we die
dag geleerd?</span></h2>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Dat <b>de perfecte bruiloft niet bestaat</b> —
want perfectie is saai.</span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Dat <b>een authentieke bruiloft die is</b> waarin
alles zit wat jouw verhaal vormt. <i>Ook al lijkt het van buitenaf niet
bij elkaar te passen.</i></span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Dat je <b>de sterkste momenten</b> niet kunt
plannen. Je moet er alleen ruimte voor maken.</span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Dat <b>mensen die van je houden overal mee naartoe gaan.</b>
Ook naar de kerk. Ook het veld in. Ook door de modder voor een kiekje onder een bloeiende kersenboom.</span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">En dat <b>een motor op de bruiloft</b> geen rebellie is —
het is gewoon een manier om te zeggen: <i>dit ben ik.</i></span></p>

<h2 style="text-align: justify"><span style="font-size: 14.0pt">Tot slot — van ons
bij MotoGo24</span></h2>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Weet je dat motoren deel uitmaken van jouw
grote dag — <b>dan loont het om op tijd te plannen.</b> Niet alleen om stress
te beperken, maar ook om genoeg motoren te regelen voor alle deelnemende
motorrijders. </span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Bij MotoGo24 hebben we ervaring met bruiloftsreserveringen.
<b>Meerdere motoren tegelijk. In het seizoen, buiten het seizoen, voor een dag, voor een weekend.</b>
Het ligt aan jou.</span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Schrijf gewoon naar </span><a href="mailto:info@motogo24.cz" rel="noopener" target="_blank">info@motogo24.cz</a><span style="color: #1A1A1A">
wat je in gedachten hebt. Of bel, we spreken alles af en toveren bij een
reservering van meerdere motoren graag een bruiloftskorting voor je tevoorschijn. </span><span style="font-family: &quot;Segoe UI Emoji&quot;,sans-serif; color: #1A1A1A">😉</span></p>

<p style="margin-top: 12.0pt; text-align: justify"><span style="color: #1A1A1A">Veel succes en we kijken naar je uit! </span></p>

<p style="margin-top: 12.0pt; text-align: justify"><span style="color: #1A1A1A">Petra van&nbsp;MotoGo24 🤘❤️</span></p>

<p style="margin-top: 12.0pt; margin-right: 0cm; margin-bottom: 6.0pt; margin-left: 0cm; text-align: justify"><a href="https://www.motogo24.cz/kontakt" rel="noopener" target="_blank"><b>Reserveer motoren voor de bruiloft →</b></a></p>'),
('cms_pages','8c5abd0b-e08c-4ec3-b8e9-312534d58bf7','title','d6f2dd65bb29c243f57fa8129bf6b8a8',NULL,
'7 last-minute kerstcadeautips voor motorrijders'),
('cms_pages','8c5abd0b-e08c-4ec3-b8e9-312534d58bf7','excerpt','a8d5fb15b366b7f4b027d8bd3c970614',NULL,
'Zoek je een origineel kerstcadeau voor een motorrijder of motorrijdster? Ik heb zeven praktische tips en belevenissen gekozen die liefhebbers van twee wielen van alle generaties blij maken. Het beste eraan? Zelfs op kerstavond krijg je ze nog op tijd onder de boom.'),
('cms_pages','8c5abd0b-e08c-4ec3-b8e9-312534d58bf7','content','8292b7cc87b6a1bc4f92de9ec4db526b',NULL,
'<h1><br></h1><p>Een kerstcadeau kiezen voor een motorrijder is volgens mij een vak apart. Een helm wil hij zelf passen, bij motorkleding heeft hij vaak heel specifieke wensen, en als je iets direct voor de motor wilt kopen, kun je makkelijk verdwalen in de wereld van technische specificaties, merken en modelreeksen.</p><p>Daarom heb ik zeven kerstcadeautips voor je gekozen die mij persoonlijk aanspraken, sommige heb ik zelfs zelf uitgeprobeerd, en voor de keuze heb je geen diepgaande motorkennis nodig.</p><p>Bij de keuze heb ik er bovendien op gelet dat de cadeaus zo universeel mogelijk zijn. Het maakt dus niet uit of je een cadeau zoekt voor een twintigjarige motorrijdster, een veertigjarige liefhebber van toermotoren of een opa die nog altijd liefdevol terugdenkt aan zijn eerste brommer.</p><p>Al mijn tips hebben nog een groot voordeel, dat je vooral zult waarderen als je kerstinkopen tot het laatste moment uitstelt. Of het nu een elektronisch ticket, een bon of een zelfgemaakt cadeaucertificaat is, je krijgt ze zelfs op kerstavond nog onder de boom. Zonder nerveus op de koerier te wachten en door overvolle winkels te rennen...</p><h2>1. Een abonnement op een motorblad</h2><p>Hoewel tegenwoordig bijna alles op internet te vinden is, hebben klassieke gedrukte tijdschriften nog altijd hun charme. Vooral tijdens lange winteravonden, wanneer de motor in de garage rust en het seizoen nog maanden op zich laat wachten.</p><p>Tests van nieuwe motoren, reisreportages, interviews, technische wetenswaardigheden of inspiratie voor de volgende motorvakantie. Wat kun je je tijdens de winterse motorvasten nog meer wensen?</p><p>Aan een abonnement vind ik vooral leuk dat de ontvanger er niet alleen op kerstavond plezier van heeft, maar het hele jaar door steeds opnieuw.</p><p>De moeite waard zijn bijvoorbeeld de bladen <span style="font-weight: bold;">Motorbike</span> of <span style="font-weight: bold;">MotoRoute</span>, dat zich vooral richt op reizen met de motor. Een jaarabonnement op MotoRoute, met zes nummers, koop je voor 499 Kč.</p><p>Beide bladen bieden ook de mogelijkheid om een cadeaubon of certificaat uit te geven. Red je de bezorging niet meer, dan kun je er eenvoudig zelf een maken.</p><p><strong>Waar te koop:</strong> <a href="https://www.motorbike-czech.cz/predplatne/" rel="noopener" target="_blank">Motorbike</a> of <a href="https://www.motoroute.cz/casopis/predplatne" rel="noopener" target="_blank">MotoRoute</a>.&nbsp;</p><h2>2. Motokeška, ofwel wanneer een ritje een avontuur wordt</h2><p>Toen ik op het Tsjechische project <span style="font-weight: bold;">Motokeška</span> stuitte, sprak vooral het idee me aan – de passie voor motoren combineren met het ontdekken van nieuwe plekken, avontuur en een beetje competitie.</p><p>Als je klassiek geocaching kent, dus het zoeken naar verstopte caches, stel je dan iets dergelijks voor, maar dan in motorversie.</p><p>Motokeška biedt meer dan 3.500 kilometer motorroutes door heel Tsjechië, waarop rijders QR-caches zoeken, allerlei opdrachten uitvoeren, quizvragen beantwoorden en punten verzamelen. Bij het project horen ook wedstrijden met interessante prijzen. Er zijn zowel weg- als offroadroutes.</p><p>Ik vind het vooral leuk dat je een extra reden krijgt om op de motor te stappen en plekken te ontdekken waar je anders misschien gewoon aan voorbij was gereden. Laten we eerlijk zijn, we hebben allemaal onze favoriete routes en vergeten soms een beetje nieuwe te ontdekken.</p><p>Spreekt het idee je net zo aan als mij, dan kun je kiezen uit twee soorten cadeaubonnen:</p><ul><li><p>Eén motorroute naar keuze – 500 Kč.</p></li><li><p>Toegang tot alle routes voor 12 maanden – 2 500 Kč.</p></li></ul><p>Je hoeft je nergens te registreren en binnen enkele minuten na betaling ontvang je per e-mail een mooi vormgegeven cadeaubon, waarop je alleen nog de naam van de ontvanger en eventueel een persoonlijke boodschap invult en die je afdrukt.</p><p>Voor mij is het echt een origineel cadeau, waarmee je niet slechts één ritje geeft, maar gerust een heel jaar motoravonturen. En wie weet leert de ontvanger er ook nieuwe vrienden door kennen.</p><p><strong>Waar te koop:</strong> <a href="https://motokeska.cz/darek" rel="noopener" target="_blank">motokeska.cz/darek</a></p><h2>3. Een cadeaubon voor het huren van een motor bij MotoGo24</h2><p>Dat een motorrijder thuis een eigen motor heeft, betekent nog lang niet dat hij er niet graag eens een andere wil proberen. Ik durf zelfs te zeggen dat hij een lijst in zijn hoofd heeft van misschien wel tientallen machines die hij ooit wil uitproberen.</p><p>Misschien lonkt een toerenduro, misschien een temperamentvolle naked, een relaxte cruiser, of wil hij gewoon eens iets heel anders proberen dan waar hij normaal op rijdt.</p><p>En juist daarom mocht bij de kersttips de cadeaubon van onze motorverhuur <span style="font-weight: bold;">MotoGo24</span> niet ontbreken.</p><p>De waarde van de bon bepaal je zelf naar je budget, al vanaf 100 Kč. De ontvanger kiest daarna motor en datum naar eigen wens en heeft drie hele jaren om de bon te gebruiken. Bovendien hoeft hij geen borg te betalen en zit de rijderuitrusting in de huurprijs.</p><p>Persoonlijk ben ik erg dol op belevenisgeschenken. Ze nemen geen plaats in de kast in, je kunt er lang naar uitkijken en de herinneringen blijven vaak veel langer dan het plezier van een of ander voorwerp.</p><p>En hoor je bij de echte kerstlaatkomers, dan ontvang je de elektronische bon meteen na betaling per e-mail. Gerust ook op kerstavond.</p><p>En hand op het hart: hoeveel motoren zou de gemiddelde motorrijder in zijn garage hebben als geld en ruimte geen beperking waren?</p><p><strong>Waar te koop:</strong> <a href="https://www.motogo24.cz/poukazy" rel="noopener" target="_blank">Cadeaubonnen van MotoGo24</a></p><h2>4. BikeAngel – een cadeau dat ook de naasten van de motorrijder waarderen</h2><p>Deze tip sprak me om een iets andere reden aan. Het gaat namelijk niet alleen om het plezier van het cadeau zelf, maar ook om veiligheid.</p><p><span style="font-weight: bold;">BikeAngel </span>biedt een slim gps-apparaat voor motoren, dat niet alleen helpt de motor zelf te beveiligen, maar ook bijdraagt aan de veiligheid van de rijder.</p><p>Het kan de positie van de motor volgen, de geschiedenis van ritten vastleggen, waarschuwen bij ongeoorloofd aanraken en een eventuele val of een ongeval herkennen.</p><p>Vooral die laatste functie vind ik bijzonder interessant. Heb je thuis een motorrijder die graag alleen lange tochten maakt, dan ken je misschien het gevoel wanneer hij lange tijd niets laat horen en de gekste scenario''s door je hoofd beginnen te spoken.</p><p>Wordt er een val of ongeval geregistreerd, dan kan het systeem een melding met gps-positie sturen naar een vooraf gekozen naaste.</p><p>Voor mij is het een van die cadeaus waarvan je hoopt dat je sommige functies nooit nodig zult hebben, maar waarvan je toch blij bent dat ze er zijn.</p><p>En red je de levering van het apparaat zelf niet meer, dan kun je het bestellen en een eigen cadeaucertificaat onder de boom leggen. Het apparaat komt later aan, maar het plezier kan al op kerstavond beginnen.</p><p><strong>Meer informatie:</strong> <a href="https://bikeangel.eu/gps-lokator-na-motorku/" rel="noopener" target="_blank">BikeAngel – gps-tracker voor de motor</a></p><h2>5. Een cadeaubon van MotoZem</h2><p>Ik geef toe dat ik zonder de specifieke wensen van de ontvanger te kennen niet snel motoruitrusting zou gaan uitkiezen.</p><p>De juiste maat, het materiaal, de pasvorm, het merk, de veiligheidskenmerken of gewoon de persoonlijke smaak. Dat alles speelt bij de keuze van motorkleding en accessoires een behoorlijk grote rol.</p><p>Daarom lijkt het me veel praktischer een bon te geven voor een winkel waar de motorrijder precies uitkiest wat hij nodig heeft of waar hij al een tijdje naar lonkt.</p><p><span style="font-weight: bold;">MotoZem</span> biedt bijvoorbeeld elektronische cadeaubonnen, ook in een speciale kerstuitvoering, met waarden van 500, 1.000, 2.000, 5.000 en 10.000 Kč. De bonnen zijn een jaar geldig vanaf aankoop en te gebruiken in de webshop en in de fysieke winkels.</p><p>De elektronische bon komt binnen enkele minuten na bestelling in je mailbox en wordt geactiveerd na ontvangst van de betaling.</p><p>Op het eerste gezicht is het misschien niet het origineelste cadeau ter wereld, maar ik vind het nog altijd beter om keuzevrijheid te geven dan iets wat uiteindelijk in de kast blijft liggen.</p><p>En wie weet draag je met je cadeau bij aan die droomhelm of aan uitrusting voor de volgende motorexpeditie.</p><p><strong>Waar te koop:</strong> <a href="https://www.motozem.cz/vanocni-elektronicky-darkovy-poukaz-motozem/" rel="noopener" target="_blank">Elektronische kerstcadeaubon van MotoZem</a></p><h2>6. Kaartjes voor de theatervoorstelling Fichtl</h2><p>Motoren en theater? Misschien een wat ongewone combinatie, maar juist deze tip kan ik je op basis van eigen ervaring aanraden.</p><p>Ikzelf kon de theatervoorstelling Fichtl met Pavel Liška en Michal Isteník namelijk niet weerstaan en ben er in juni van dit jaar voor naar Kamenice nad Lipou gegaan, waar ze in de openlucht op de binnenplaats van de plaatselijke brouwerij werd gespeeld.</p><p>De sfeer was geweldig, het acteerwerk uitstekend, maar wat ik het allerleukst vond, was hoe de acteurs het publiek op een natuurlijke manier betrokken, gevat reageerden op allerlei prikkels uit de omgeving en in onverwachte situaties improviseerden. Op dat moment wist je eigenlijk niet meer waar het script ophield en de improvisatie begon.&nbsp;</p><p>Het verhaal zelf neemt je mee naar de jaren tachtig, naar de tijd van opgroeien, eerste liefdes, brommers en het verlangen naar vrijheid in een tijd die daar weinig ruimte voor liet.</p><p>Ik denk overigens niet dat je motorrijder moet zijn of de tijd moet hebben meegemaakt waarin brommers heel gewoon waren om van de voorstelling te genieten.</p><p>Zoek je dus een wat ongewoon belevenisgeschenk, dan zijn <span style="font-weight: bold;">kaartjes voor Fichtl </span>voor mij absoluut een topkeuze. En ik zou er meteen twee nemen. Het zou zonde zijn zo''n belevenis te missen.</p><p>De voorstelling wordt ook in 2027 gespeeld. Ik raad alleen aan niet te lang te wachten met kopen, want sommige data zijn lang van tevoren uitverkocht.</p><p><strong>Meer informatie en actuele data:</strong> <a href="https://divadlobolkapolivky.cz/program/" rel="noopener" target="_blank">Divadlo Bolka Polívky</a></p><h2>7. Kaartjes voor de grootste motorbeurs van Tsjechië</h2><p>Als de meeste motorrijders het ergens over eens zijn, dan is het wel dat de winter veel te lang duurt. Waarom zou je het wachten op de lente niet een beetje verkorten?</p><p>Van 4 tot en met 7 maart 2027 vindt op het beursterrein PVA EXPO PRAHA in Letňany al de 25e editie van de beurs MOTOCYKL PRAHA plaats, volgens de organisator de grootste Tsjechische tentoonstelling van motoren, quads en accessoires.</p><p>Je kunt uitkijken naar nieuwe motormodellen, motoruitrusting, unieke motorbouwsels en ombouwprojecten, oldtimers, persoonlijkheden uit de motorsport, reizigers en een interessant randprogramma.</p><p>Aan dit cadeau vind ik vooral de timing leuk. Na een paar lange wintermaanden, wanneer de meeste motorrijders al ongeduldig uitkijken naar de eerste warmere dagen, is zo''n beurs een prettig voorproefje van het komende seizoen.</p><p>Bovendien hoeft dit cadeau je geen astronomisch bedrag te kosten. Een gewoon ticket koop je in de online voorverkoop voor 400 Kč en het wordt elektronisch naar je e-mail gestuurd.</p><p>Ik zou alleen rekening houden met één klein risico. Uit een aanvankelijk onopvallend kerstcadeau van vierhonderd kronen kan uiteindelijk een wat duurdere zaak voortkomen. Vooral als de ontvanger op de beurs een nieuwe motor uitkiest…</p><p><strong>Waar te koop:</strong> <a href="https://motocykl-praha.cz/vstupenky/" rel="noopener" target="_blank">MOTOCYKL PRAHA 2027 – tickets</a></p><h2>Ook een kleine envelop kan een groot avontuur bevatten</h2><p>Persoonlijk houd ik steeds meer van cadeaus die in de loop van de tijd herinneringen worden. Ze hoeven niet duur of groot te zijn. Het is genoeg als ze iemand blij maken en iets geven om naar uit te kijken.</p><p>Ik hoop dat ik je in elk geval een beetje heb geïnspireerd en geholpen met de kerstcadeaus van dit jaar.</p><p>En merk je bij het lezen van dit artikel dat een van deze cadeaus jou ook blij zou maken, stuur het dan gerust onopvallend door naar je eigen Kerstman. Die heeft af en toe een beetje sturing nodig.</p><p>Fijne en ontspannen feestdagen, een zo kort mogelijke winter en heel veel veilige kilometers in het komende motorseizoen wenst Petra van MotoGo24.</p><p><em>De prijzen en voorwaarden van de afzonderlijke aanbiedingen zijn actueel op 8 december 2026.</em></p>'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','name','8baff580d2d461cbab58c4649364e5cf',NULL,
'Premium hoodie'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','description','f7d937030e74b5063e4c46d6853588b4',NULL,
'Premium sweater met capuchon en rits. Fleecevoering voor maximaal comfort. Geborduurd MotoGo24-logo op de borst.'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','color','6dc27975e5c31e20ad64cfb7cee29019',NULL,
'Zwart'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','material','9d4a09af477faa57855aed2360990ac3',NULL,
'80% katoen · 20% polyester · Fleece'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','name','1569bd328c536de30a9821f950f5a9a7',NULL,
'T-shirt Ride Hard'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','description','a53c4f741fdc8015d81d3e4f27da661e',NULL,
'Premium T-shirt uit de gelimiteerde editie Ride Hard. Zacht materiaal, moderne pasvorm. Grote print MotoGo24 Ride Hard op de rug.'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','color','386359d9e910e211dab2e4d10ceacbd1',NULL,
'Groen'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','material','6cda2fd893962ba923eca2251ea6f591',NULL,
'100% katoen · Premium 200g/m²'),
('cms_variables','web.jak_pujcit_cena.outro.body1','value','1d7ad4fd18aa190534a07a58c314ede0','4360b713a4e9f315fc9b9ae2425d25c3',
'Wat bij de huurprijs is inbegrepen, <strong>krijg je echt</strong>: voor rijderuitrusting, ophalen ''s avonds of in het weekend en contractuele schadedekking betaal je niets bij. De prijs van extra''s (uitrusting voor de passagier, laarzen, bezorging) zie je <strong>vooraf</strong> in de reservering, zodat je bij het terugbrengen niet voor verrassingen komt te staan.'),
('cms_variables','web.jak_pujcit_cena.outro.body2','value','549a994fad256cfd2c7ffdc22cac1e34','ff0bd0d8813e0e48dc68a3119ec8f6d2',
'<strong>Geen borg – in plaats daarvan een eerlijk contract.</strong> Elders leg je voor een zware motor meestal een terugbetaalbare borg van 20 000–30 000 Kč neer. Bij ons blokkeren we niets op je kaart en willen we ook geen contant geld: we vertrouwen op een begrijpelijk huurcontract en de persoonlijke aanpak van een familiaal verhuurbedrijf. Gebeurt er onderweg iets, bel ons dan en we pakken het meteen op.'),
('cms_variables','web.jak_pujcit_cena.gear.basic.note2','value','cb294769c08a51b74b05e9f14d3f9b58','e67f2711e1c37ad4577fac1b04a88918',
'Geselecteerde motoren hebben koffers – je vindt ze in het motordetail in de catalogus – en je betaalt er niets voor. Bij elke huur krijg je ook een schijfremslot, reflectievest, verbandtrommel en telefoonhouder. In Mezná lenen we je bij een motor zonder koffer gratis een tanktas en, afhankelijk van de beschikbaarheid, regenkleding of een bagagenet; bij de zelfbedieningsvestiging in Velké Němčice verhuren we geen aanvullende uitrusting.'),
('cms_variables','web.jak_pujcit_dokumenty.midcta.text','value','f1afac5d53d0d42b88db9448786e5573','1f722da2a63edb6e0c938393ec9f75fc',
'Kies een motor en reserveer online.'),
('cms_variables','web.jak_pujcit_dokumenty.payments.rows.3.1','value','06fa7b57a0ee190d6463e5da0f539cfb','52e7aad0de381aa8bac06231b72dfa1d',
'Volgens de prijslijst voor bezorging.&nbsp;'),
('cms_variables','web.jak_pujcit_dokumenty.required_docs.items.1','value','0a2c3a4f689482ee21829568993d4d71','81df9c495f77598a0b8eacd7ed290778',
'<strong>- een rijbewijs</strong>&nbsp;van de juiste categorie (A, A2 of A1/B, afhankelijk van de motor),'),
('cms_variables','web.jak_pujcit_postup.process.steps.5.text','value','90e25d135ebe5415e07838b583230445','3b68cab3c5a5f7b74cc751721d922e97',
'Kies waar en wanneer je de motor terugbrengt – op de vestiging, of bij motoren uit Mezná ook op een ander adres in Tsjechië. In Velké Němčice kies je geen inlevertijd: je brengt de motor op de laatste dag terug wanneer je wilt, tot 24:00.'),
('cms_variables','web.jak_pujcit_vraceni_jinde.issues.items.1','value','9d74e50191ae64d965694574263e04cb','576f0d3a9cf2f7e671d2998452f64319',
'- de uitrusting is beschadigd boven de normale slijtage,'),
('cms_variables','web.jak_pujcit_vraceni_pujcovna.intro','value','9497b043b2a3a250a81aea863b6fb7e9','f5264d4cfebacfb9f43e07636c20fbd2',
'Je brengt de motor terug naar de vestiging waar je hem hebt gehuurd, op de laatste huurdag wanneer je wilt, tot 24:00. Tanken hoeft niet – zorg alleen dat het reservelampje niet brandt. In Mezná bij Pelhřimov hoef je hem ook niet te wassen; in Velké Němčice bij Brno zet je hem gewassen terug in de box en de uitrusting in de kleedkamer – met de codes uit de app.'),
('cms_variables','web.jak_pujcit_vyzvednuti.cta.text2','value','f1afac5d53d0d42b88db9448786e5573','d6701344f34818f8eee1a5c0e1e70812',
'Kies een motor en reserveer online.'),
('cms_variables','web.jak_pujcit_vyzvednuti.bring.items.2','value','0972bb8381f35e96b8591461322094b4','e635b01abb68914759c26587d852b6aa',
'- eigen uitrusting – helm, jas, broek, handschoenen (als je die niet bij ons hebt gereserveerd)'),
('cms_variables','web.katalog_detail.outro.body2','value','4d89b38b8aa347440e8af0c0aa4fd8ee','694f0a4cfb255942d4b2f8b881e755fa',
'<span style="font-weight: 700;">Met de wegmotoren kun je gerust naar het buitenland – ook buiten de EU! </span>Houd je alleen aan het geldigheidsgebied van de groene kaart. Kindermotoren zijn alleen bedoeld om te rijden op een afgesloten terrein buiten de openbare weg en onder toezicht van een volwassene.<span style="font-weight: 700;"> We beperken ook het aantal gereden kilometers niet, </span>dus je hoeft niet bang te zijn voor bijbetalingen voor overschreden limieten - die vind je bij ons niet.&nbsp;<div>Loop je onderweg tegen een probleem aan, neem dan gewoon contact met ons op. <span style="font-weight: 700;">Voor onze klanten zijn we 24/7 telefonisch bereikbaar.&nbsp;</span></div>'),
('cms_variables','web.katalog.outro.body2','value','c177163f50f701550d9b16ff697d303c','cfb6fec2825c11425c29b41bba6cb440',
'Van elke motor in onze vloot vind je in het detail de volledige technische gegevens, foto''s en de prijslijst per dag. Huren gaat <strong>zonder borg</strong>, de rijderuitrusting (helm, bivakmuts, jas, broek, handschoenen) is <strong>bij de huurprijs inbegrepen</strong> en ophalen kun je afspreken op elk tijdstip dat jou uitkomt dankzij&nbsp;<strong>nonstop service voor het ophalen en terugbrengen van de motor</strong>. Twijfel je over je keuze, neem dan contact met ons op — we adviseren je graag.'),
('cms_variables','web.katalog.intro','value','ddc90db2f68abf8f575599a482bee24a','f8cd8d3605875e9564534b6f9cc6289d',
'Kies uit ons aanbod <strong>toermotoren, naked bikes, supermoto''s en kindermotoren, choppers en scooters</strong>. Je kunt filteren op categorie, rijbewijs, vermogen, prijs en andere kenmerken.'),
('cms_variables','web.kontakt.seo.description','value','59d000a63b67525b52ba1e80973069e3','3a7fa46f89e7f58027aa331e998dd2f8',
'Motogo24 is een motorverhuur van de nieuwe generatie. We zitten in Mezná bij Pelhřimov, zijn nonstop open en verhuren zonder borg, met complete rijderuitrusting in de prijs.'),
('cms_variables','web.layout.footer.aboutText','value','5978a27ccc665629c8390e6ef6ee504e','894503b91158bb847c812606bd7f0e76',
'MotoGo24 – motorverhuur met twee vestigingen: een bemande in <strong>Mezná bij Pelhřimov</strong> en een zelfbedieningsvestiging in <strong>Velké Němčice bij Brno</strong>. We verhuren zonder borg, met rijderuitrusting in de prijs en met online reserveren.'),
('cms_variables','web.pujcovna.benefits.items.2.text','value','34cf385ba6386e146cb2e38b9f6e4cd8','07602bc0f3c2e98c7521612bcc6ce0a1',
'helm, jas, broek en handschoenen'),
('cms_variables','web.pujcovna.process.steps.3.text','value','ddbc439e1a96a6dea98b5a1f105c5f63','69fa0db0235c4928cd53ba5a3498676a',
'Betaal eenvoudig online via de betaalpagina.'),
('cms_variables','web.pujcovna.process.steps.4.title','value','37ebbf347c196efc17c30bfdd3e419e6','560444b6c4ce64c31ee50e1a7d671161',
'5. Neem de motor in ontvangst'),
('cms_variables','web.pujcovna.process.steps.7.text','value','f9e1cd5a69ec0304402b90e5397ae09c','7410f681b784e0a095bb47a5d3d4d86e',
'Na elk van de eerste drie voltooide verhuringen sturen we je automatisch een kortingscode voor je volgende reservering.'),
('cms_variables','web.eshop.outro.body1','value','e6cb2ab25a5f3009d16c63f924053189','0971929399d00725eb720c30deabe951',
'In de webshop van MotoGo24 bieden we <strong>merchandise en motoraccessoires</strong> – bijvoorbeeld T-shirts, petten, handschoenen of bivakmutsen. De actueel beschikbare artikelen zie je in het aanbod boven deze tekst.'),
('cms_variables','web.eshop.outro.body2','value','4b421733217171ff089a960c47121ab3','b8213045659fcca143269e9ea61985d1',
'We bezorgen <strong>in heel Tsjechië</strong> — je kunt kiezen voor <strong>persoonlijk afhalen</strong> bij ons of voor de <strong>Tsjechische Post</strong>. Betalen doe je <strong>online via de betaalpagina</strong>, met een <strong>QR-code </strong>of per <strong>bankoverschrijving </strong>snel en zonder papierwerk. Zoek je iets specifieks dat niet in het aanbod staat, <strong>stuur ons dan een&nbsp;</strong><strong>e-mail </strong>of<strong> bel</strong>&nbsp;— we adviseren je graag bij de keuze, raden een alternatief aan of bestellen het artikel voor je.&nbsp;'),
('cms_variables','web.home.motos_section.intro','value','9ed5953744ef153f739b982c23e4be7c',NULL,
'Bekijk ons aanbod <strong>toermotoren</strong>, <strong>supermoto''s</strong>, <strong>naked bikes</strong> en <strong>kindermotoren</strong>, <strong>scooters</strong> en <strong>choppers</strong> van onze twee vestigingen. Kies een motor voor je avontuur in Tsjechië of in het buitenland en reserveer online.'),
('cms_variables','web.home.process.steps.0.text','value','1db1f50f9cac84f5464f2551ac12dc8e','4f612138f0fdc7999a2278cfbf1d7048',
'Kies een motor uit ons aanbod <strong>toermotoren</strong>, <strong>supermoto''s</strong>, <strong>naked bikes</strong> en <strong>kindermotoren</strong>, <strong>scooters</strong> en <strong>choppers</strong>.');

UPDATE public.cms_variables x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{nl}', CASE WHEN jsonb_typeof(x.translations -> 'nl') = 'object' THEN x.translations -> 'nl' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_nl n JOIN public.cms_variables x ON x.key = n.k
  WHERE n.t = 'cms_variables' AND md5(x.value #>> '{}') = n.src
    AND (coalesce(x.translations -> 'nl' ->> n.f, '') = '' OR md5(x.translations -> 'nl' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.key = s.k;

UPDATE public.faq_items x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{nl}', CASE WHEN jsonb_typeof(x.translations -> 'nl') = 'object' THEN x.translations -> 'nl' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_nl n JOIN public.faq_items x ON x.id::text = n.k
  WHERE n.t = 'faq_items' AND md5(to_jsonb(x) ->> n.f) = n.src
    AND (coalesce(x.translations -> 'nl' ->> n.f, '') = '' OR md5(x.translations -> 'nl' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.id::text = s.k;

UPDATE public.cms_pages x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{nl}', CASE WHEN jsonb_typeof(x.translations -> 'nl') = 'object' THEN x.translations -> 'nl' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_nl n JOIN public.cms_pages x ON x.id::text = n.k
  WHERE n.t = 'cms_pages' AND md5(to_jsonb(x) ->> n.f) = n.src
    AND (coalesce(x.translations -> 'nl' ->> n.f, '') = '' OR md5(x.translations -> 'nl' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.id::text = s.k;

UPDATE public.products x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{nl}', CASE WHEN jsonb_typeof(x.translations -> 'nl') = 'object' THEN x.translations -> 'nl' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_nl n JOIN public.products x ON x.id::text = n.k
  WHERE n.t = 'products' AND md5(to_jsonb(x) ->> n.f) = n.src
    AND (coalesce(x.translations -> 'nl' ->> n.f, '') = '' OR md5(x.translations -> 'nl' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.id::text = s.k;
