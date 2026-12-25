-- Překlady textů webu do jazyka „de“ (texty, FAQ, blog, zboží) podle české verze z 25. 12. 2026.
-- Zapíše se jen tam, kde se český text od té doby nezměnil (md5) a překlad chybí, nebo je to starý překlad změněného textu.
-- Opakované spuštění nic nezmění.
CREATE TEMP TABLE _tr_de (t text, k text, f text, src text, old text, txt text) ON COMMIT DROP;
INSERT INTO _tr_de (t, k, f, src, old, txt) VALUES
('cms_variables','web.blog.outro.body1','value','261698cd8d1be2c90d33f35af9c28639',NULL,
'<p>Wir schreiben für dich – für Biker, angehende Biker und alle, die vom geliehenen Motorrad <strong>ein Erlebnis mitnehmen wollen, keinen Stress</strong>.</p>
<p>Was du hier findest:</p><ul><li><strong>Tipps für Biker</strong> – vom Neuling mit frischem Führerschein bis zu den ganz Erfahrenen;</li><li><strong>Praktische Ratschläge</strong> – wie du das richtige Mietmotorrad auswählst, was du mit einem Geschenkgutschein machst, womit du Biker beschenken kannst usw.;</li><li><strong>Alles über unseren Verleih</strong> – warum und wie wir entstanden sind, warum du bei uns <strong>keine Kaution brauchst</strong>, was alles im Mietpreis enthalten ist und vieles mehr.</li></ul>'),
('cms_variables','web.home.hero.body','value','19f09d3baefaa7a8b34ea1936f2d8d40',NULL,
'Filialen in Mezná und bei Brno, Zustellung in ganz Tschechien'),
('cms_variables','web.home.intro','value','b315bb02c8cdcc35926762a7f067d56a',NULL,
'<strong>Miete ein Motorrad ohne Kaution und ohne Sorgen – in der Filiale in Mezná, per Selbstbedienung bei Brno oder mit Zustellung überallhin in Tschechien.</strong> Bei MotoGo24 haben wir <strong>automatisierte interne Abläufe</strong>. Wir setzen auf klare Regeln, Tempo und Berechenbarkeit für unsere Kunden. Die gesamte Miete steuert unser eigenes Informationssystem, das für einen einheitlichen Ablauf jeder Buchung und jeder außergewöhnlichen Situation sorgt. Das Ergebnis ist ein <strong>Service</strong>, der <strong>dem Standard großer professioneller Unternehmen entspricht</strong> – <strong>mit dem Vorteil der persönlichen Betreuung eines familiengeführten Motorradverleihs</strong>.<div><br></div><div><strong>Die wichtigsten Vorteile von MotoGo24:</strong></div><div><ul><li>Wir sind der einzige Motorradverleih in Tschechien mit <strong>eigener, ausgefeilter App</strong> und <strong>Treueprogramm</strong>.</li><li>Wir vermieten Motorräder an <strong>alle ab 18 Jahren mit gültigem Führerschein, ohne Anforderungen an die Fahrerfahrung</strong>.</li><li><strong>Wir arbeiten mit einer freundlichen Firmenphilosophie und 100% vertraglicher Schadensdeckung.</strong></li><li>Bei uns erledigst du <strong>alles online 24/7</strong> bequem von zu Hause.</li><li><strong>Wir verlangen keine Kaution.</strong></li><li>Unsere Motorräder kommen mit <strong>Fahrerausrüstung inklusive</strong>.</li><li><strong>Wenn du ein eigenes Motorrad hast, kannst du bei uns auch nur die Ausrüstung leihen</strong> (Filiale Mezná).</li><li>Keine Begrenzung der gefahrenen km, keine Einschränkung für Auslandsfahrten, auch nicht außerhalb der EU (du musst nur den Geltungsbereich der Grünen Karte beachten).</li><li>Wir sind <strong>einer der modernsten Motorradverleihe in Tschechien</strong>.</li><li>Wir bieten eine <strong>große Auswahl an Modellen</strong> und <strong>Marken</strong>.</li><li>Die Filiale in Mezná liegt an einem <strong>strategischen Ort zwischen Prag und Brno</strong> – aus allen Richtungen leicht erreichbar.</li><li>Komfortable Räumlichkeiten mit <strong>Umkleidekabine, Toilette, WLAN und kostenlosem Parken</strong> (Filiale Mezná).</li></ul></div>'),
('cms_variables','web.home.motos_section.intro','value','9ed5953744ef153f739b982c23e4be7c',NULL,
'Entdecke unser Angebot an <strong>Reise-</strong>, <strong>Supermoto-</strong>, <strong>Naked-</strong> und <strong>Kindermotorrädern</strong>, <strong>Rollern</strong> und <strong>Choppern</strong> aus unseren zwei Filialen. Wähle ein Motorrad für dein Abenteuer in Tschechien oder im Ausland und buche online.'),
('cms_variables','web.home.seo.description','value','cee966430c07a775cd99201b1bde06ce',NULL,
'Motorradverleih ohne Kaution, mit unbegrenzten km und Fahrerausrüstung inklusive. 24/7, Check-in und Zahlung online, 100% vertragliche Schadensdeckung.'),
('cms_variables','web.home.seo.title','value','ab46cdd8455c2d493bbc88ffb3b75616',NULL,
'Motorradverleih Tschechien ohne Kaution, unbegrenzte km'),
('cms_variables','web.jak_pujcit_cena.cta.text','value','4a6116bb6c692be4902fac18093b1818',NULL,
'Den Preis aller Extras siehst du in der Buchung noch vor dem Bezahlen. Wähle ein Motorrad und buche online.'),
('cms_variables','web.jak_pujcit_dokumenty.intro','value','62fd2c1eea15665e35880bf6d8ce27c4',NULL,
'Auf dieser Seite findest du die wichtigsten Regeln im Überblick: was du für den Vertragsabschluss brauchst, wie bezahlt wird, was die Stornierung kostet und wofür du haftest. Weiter unten kannst du die <strong>Geschäftsbedingungen, das Muster des Mietvertrags und die Protokolle als PDF</strong> herunterladen.'),
('cms_variables','web.jak_pujcit_postup.process.steps.8.text','value','92ddf61b3cf6ed9104ed3943acdf6003',NULL,
'Nach der Zahlung bekommst du eine E-Mail mit dem Zahlungsbeleg. Dann lädst du in der Buchung deine Dokumente hoch (Personalausweis oder Reisepass und Führerschein) – sobald sie vollständig sind, kommt die Buchungsbestätigung mit Mietvertrag und Abholanleitung. Bei der Selbstbedienungsfiliale in Velké Němčice erhältst du nach Prüfung der Dokumente auch die Zugangscodes – in der App, per E-Mail und SMS.'),
('cms_variables','web.jak_pujcit_vraceni_pujcovna.cta.text','value','b412e3cda9c5a6765901c5f9e85960e1',NULL,
'Ruf uns an oder schreib uns – wir beraten dich gern.'),
('cms_variables','web.jak_pujcit_vraceni_pujcovna.process.steps.3.title','value','31398efb7e71e49da74bff53804a8e0c',NULL,
'Bestätigung und Rechnung bekommst du per E-Mail (nach den ersten drei Mieten auch einen Rabattcode)'),
('cms_variables','web.jak_pujcit_vyzvednuti.intro','value','ae32ac9eff0fcd147dac224c97934a99',NULL,
'Die Übernahme des Motorrads dauert nur ein paar Minuten. In <strong>Mezná bei Pelhřimov</strong> übergeben wir es dir persönlich zu der Zeit, die du in der Buchung gewählt hast – gemeinsam gehen wir Motorrad, Ausrüstung und Übergabeprotokoll durch. An der <strong>Selbstbedienungsfiliale in Velké Němčice bei Brno</strong> holst du Motorrad und Ausrüstung ohne Personal mit den Codes aus der App ab.'),
('cms_variables','web.jak_pujcit.intro','value','54021776bd0a066baa06a3c3eb6f0a48',NULL,
'Bei Motogo24 – dem Motorradverleih der neuen Generation&nbsp;

–&nbsp;&nbsp;&nbsp;ist das Mieten einfach, schnell und fair.'),
('cms_variables','web.jak.intro','value','b196f25ddca37961d9e5ca3273160af0',NULL,
'Bei Motogo24 – dem Motorradverleih der neuen Generation&nbsp;

–&nbsp; ist das Mieten einfach, schnell und fair.'),
('cms_variables','web.katalog.outro.body1','value','943b6fb47f9df4bcef54a5ca93d9039d',NULL,
'<p>Im Katalog von MotoGo24 findest du fünf Hauptkategorien von Motorrädern und außerdem Roller – wähle danach, was du von der Fahrt erwartest:</p>
<h3>Reisemotorräder</h3>
<p><strong>Reisemaschinen sind das Herz unserer Flotte.</strong> Bequem, leistungsstark und für lange Motorradtouren ausgestattet. Miete dir bei uns eine Reisemaschine, wenn du einen mehrtägigen Ausflug durch Tschechien oder ins Ausland planst, zu zweit mit vollem Gepäck fahren willst oder einfach ein Bike möchtest, von dem du nach acht Stunden Fahrt nicht mit Rückenschmerzen absteigst. Im Angebot haben wir Klassiker wie die <strong>Suzuki DL650 V-Strom</strong>, die moderne italienische Mittelklasse <strong>Benelli TRK 702 X</strong> und die gute alte <strong>Varadero XL 1000</strong>.</p>
<h3>Naked Bikes</h3>
<p>Ein Naked Bike ist das Richtige für dich, wenn du gern dynamisch fährst, Wendigkeit liebst und ein Motorrad suchst, das in der Stadt genauso gut ist wie auf kurvigen Straßen. Spaß und pure Fahrfreude. Die ideale Wahl für Tagesausflüge in die Umgebung, Fahrten durch die Stadt oder Wochenendtouren in die weitere Region. Im Angebot haben wir die scharfe <strong>Kawasaki Z900</strong> mit Vierzylinder, in die du dich beim ersten Dreh am Gasgriff verliebst, und die flinke <strong>MT-09</strong>.</p>
<h3>Supermoto</h3>
<p>Supermoto ist für alle, die sich in Kurven richtig austoben wollen und nicht viel Wert auf Komfort auf langen Strecken legen. Hohe Sitzposition, leichter Rahmen, starke Bremsen und Reifen mit Straßenprofil – Supermoto bedeutet Adrenalin auch dort, wo du es nicht erwartest. Ein tolles Bike für fortgeschrittene Fahrer, die aus der Saison das Maximum herausholen wollen, und für Fans technischen Fahrens in der Umgebung. Bei uns kannst du zum Beispiel die <strong>Husqvarna 701 Supermoto</strong> (Führerschein A) ausprobieren – die Ikone der ganzen Kategorie – oder die <strong>Yamaha XT660 X</strong>, die du schon mit dem Führerschein A2 fährst.</p>
<h3>Chopper und Cruiser</h3>
<p>Der Chopper steht für das Fahren ohne Eile. Niedriger Sitz, Füße nach vorn, Hände am breiten Lenker. Miete dir bei uns einen Chopper, wenn dir der Weg wichtiger ist als das Ziel, du eine Sonntagsausfahrt zu zweit genießen, zu einem Bikertreffen fahren oder einfach einmal erleben willst, wie es ist, wenn sich alle nach dir umdrehen. Die niedrige Sitzposition bedeutet außerdem, dass du sicher mit den Füßen auf den Boden kommst – deshalb sind manche Chopper auch für weniger erfahrene Fahrer dankbar. Wähle die stylische <strong>Royal Enfield Shotgun 650</strong>, die du auch mit dem Führerschein A2 fahren kannst, oder die legendäre <strong>Honda VTX 1800</strong> mit fast zwei Litern Hubraum für alle, die einen echten Giganten erleben wollen.</p>
<h3>Kindermotorräder</h3>
<p>Wir sind ein Motorradverleih der neuen Generation, der auch Kindermotorräder vermietet. Wir haben Bikes schon ab 3 Jahren für die geschicktesten kleinen Ungeduldigen bis hin zu vollwertigen Motorrädern für jugendliche Fahrer. Ob dein Kind drei, sieben oder zwölf ist — bei uns findest du immer ein Motorrad genau passend zu Alter und Erfahrung. Die Flotte erweitern wir außerdem laufend um neue Modelle.</p>
<h3>Roller</h3>
<p>Ein Roller ist die einfachste Art, sich auf zwei Rädern zu bewegen. Automatikgetriebe, kein Schalten, Stauraum unter dem Sitz und niedriger Verbrauch – aufsteigen und losfahren. Ideal für einen Ausflug in die Umgebung, für Fahrten in der Stadt und für alle, die sich einfach einen schönen Tag versüßen wollen. Und eine tolle Wahl auch für Anfänger oder Inhaber eines Führerscheins der Klasse B.</p>'),
('cms_variables','web.kontakt.intro','value','575844ee3743b366f7b4cbf89541be2c',NULL,
'Du hast eine Frage zur <strong>Motorradmiete</strong> oder brauchst Beratung bei der Auswahl?&nbsp;Ruf an oder schreib uns. Telefonische Anfragen beantworten wir täglich von 8:00 bis 19:00 Uhr; Buchung, Motorradausgabe und der KI-Assistent funktionieren rund um die Uhr. Du kannst uns auch in den sozialen Netzwerken folgen.'),
('cms_variables','web.kontakt.outro.body1','value','1016d4b2ed7f23331d717bc893b5188e',NULL,
'Du suchst einen zuverlässigen <strong>Motorradverleih der neuen Generation</strong>? Dann bist du hier richtig. <span style="font-weight: bold;">Filialen haben wir in Mezná zwischen Prag und Brno und als Selbstbedienung bei Brno</span>, außerdem liefern wir dir das Motorrad überallhin in Tschechien.&nbsp;<div><strong>Die komplette Buchung erledigst du bei uns bequem online</strong>, wann immer dir danach ist, und genauso kannst du darin anschließend <span style="font-weight: bold;">selbst Termine und weitere Details ändern. </span>Buche dein Motorrad über das Buchungsformular auf der Website oder über unsere mobile App. Es ist ganz einfach und in ein paar Minuten erledigt.&nbsp;</div>'),
('cms_variables','web.kontakt.outro.body2','value','d6bc66e5d7c3c3e7bc6e77f519645a0a',NULL,
'<span style="font-weight: bold; font-size: medium;">Die wichtigsten Vorteile unseres Motorradverleihs:</span><div><div>- Wir sind der einzige Motorradverleih in Tschechien mit einem <span style="font-weight: bold;">durchdachten System mit vollautomatischer Buchung und Zahlung</span>. <span style="font-weight: bold;">Bei uns musst du weder auf eine Buchungsbestätigung warten noch vor Ort etwas nachzahlen. Alles erledigst du sofort selbst.</span></div><div>- Wir sind der einzige Motorradverleih in Tschechien mit einer ausgefeilten <span style="font-weight: bold;">App mit Treueprogramm</span>. Sammle mit jeder weiteren Buchung Rabatte und Prämien.&nbsp;</div><div><strong>- Wir vermieten an alle, ohne Anforderungen an die Fahrerfahrung.</strong> Während die meisten Verleihe 2–3 Jahre Führerschein und Tausende gefahrene Kilometer verlangen, gibt es bei uns keine solchen Bedingungen. Ein gültiger Führerschein der passenden Klasse, ein Mindestalter von 18 Jahren und Lust aufs Losfahren genügen.</div><div>-&nbsp;<strong>Wir vermieten ohne Kaution.</strong> Keine Blockierung von Zehntausenden Kronen auf der Karte, kein Bargeld hinterlegen.&nbsp;</div><div>-&nbsp;<strong>Wir sind ein Motorradverleih der neuen Generation</strong> und einer der größten Motorradverleihe in Tschechien. Dank unseres großen Fuhrparks findest du bei uns immer das passende Bike.</div><div>-&nbsp;<strong>Große Motorradauswahl für jeden Fahrer.</strong> In unserer Flotte findest du <strong>Reise-, Naked-, Supermoto- und Kindermotorräder, Chopper und Roller</strong>&nbsp;– von Bikes für absolute Anfänger und Kinder bis zu starken Reisemaschinen für mehrtägige Touren in Tschechien und im Ausland.</div><div>- In unserer Flotte findest du <span style="font-weight: bold;">Motorräder von 16 Marken</span>.</div><div>- MotoGo24 arbeitet auf Basis fester und <span style="font-weight: bold;">eindeutiger interner Abläufe</span>.</div><div>- <span style="font-weight: bold;">Wir arbeiten mit einer freundlichen Firmenphilosophie und 100% vertraglicher Schadensdeckung</span>&nbsp;- du verursachst einen Unfall und beschädigst das Motorrad? Wir berechnen dir nichts, sofern du nicht grob gegen die Bedingungen des Mietvertrags verstößt.</div><div>-&nbsp;<strong>Heute buchen und in einer Stunde losfahren.</strong> Kein tagelanges Warten auf die Bestätigung, kein unnötiger Papierkram im Voraus. Deine Buchung bearbeiten wir praktisch sofort und das Motorrad wartet schon auf dich. An der Selbstbedienungsfiliale in Velké Němčice schicken wir dir die Zugangscodes nach Prüfung der Dokumente.</div><div>-&nbsp;<strong>Abholung und Rückgabe ohne zeitliche Einschränkung.</strong> Für Abholung und Rückgabe gibt es bei uns keine festen Öffnungszeiten – du kannst das Motorrad ruhig <strong>für ein Uhr nachts</strong> oder für Sonntagabend buchen. Wir richten uns nach deinem Programm.</div><div>-&nbsp;<strong>Alles erledigst du online, 24/7.</strong> Du füllst das Buchungsformular aus, wählst Bike, Zeitraum und Abholzeit – und kannst jederzeit selbst in der Buchung ändern, was nötig ist. Kein Verhandeln, keine Warteschlangen, keine Sprachbarriere – Website und Buchungssystem gibt es auch in Fremdsprachen.</div><div>-&nbsp;<strong>Fahrerausrüstung inklusive.</strong> Helm, Sturmhaube, Jacke, Hose und Handschuhe leihst du bei uns kostenlos – du sparst Tausende für eigene Ausrüstung. Das schätzt du besonders, wenn du von weit her kommst und sie nicht mitschleppen willst.</div><div>-&nbsp;<strong>Komfort direkt vor Ort.</strong> Wir haben angenehme Räumlichkeiten geschaffen, die du bei den meisten kleineren Verleihen nicht bekommst. Du kannst kostenlos parken und Umkleidekabine, WLAN und WC nutzen.</div><div>-&nbsp;<strong>Ruhige Lage ohne Stadtstress.</strong> Wir sitzen in Mezná bei Pelhřimov – mit dem Auto gut erreichbar, strategisch zwischen Prag und Brno, nahe der Autobahn D1. Kein Herumirren in Einbahnstraßen, keine Parkplatzsuche und keine Parkgebühren im Zentrum einer Großstadt.</div><div>-&nbsp;<strong>Wir sind ein familiengeführter Motorradverleih.</strong> Wir machen das mit Herz. Wir gehen auf jeden Kunden individuell ein und pflegen jedes Bike sorgfältig.</div><div>-&nbsp;<strong>Auslandsfahrten ohne Einschränkung.</strong> Fahrten mit unserem Motorrad ins Ausland begrenzen wir nicht – du musst nur den auf der Grünen Karte angegebenen Geltungsbereich beachten.</div></div>'),
('cms_variables','web.kontakt.place.address_label','value','c94715f9bd3d7ace1d848fa302c6e4ff',NULL,
'Adresse:'),
('cms_variables','web.kontakt.place.billing_title','value','07c947fa1bc8a6687090045f886c86f3',NULL,
'Rechnungsdaten'),
('cms_variables','web.kontakt.place.hours_label','value','9df43fde208f5e18a9aeddbe2e4cf35c',NULL,
'Öffnungszeiten:'),
('cms_variables','web.kontakt.place.title','value','dea1e913ccd1d7ef7d903b363df713e9',NULL,
'Betriebsstätte'),
('cms_variables','web.kontakt.quick.1.label','value','174122dba2c6eb3d1ab52cc1ff4b285e',NULL,
'SCHREIB UNS'),
('cms_variables','web.kontakt.quick.2.label','value','1cacfe9f66b47588d1e1d667f1401c54',NULL,
'DATENBOX (DATOVÁ SCHRÁNKA)'),
('cms_variables','web.kontakt.seo','value','59d000a63b67525b52ba1e80973069e3',NULL,
'Motogo24 ist ein Motorradverleih der neuen Generation. Wir sitzen in Mezná bei Pelhřimov, haben rund um die Uhr geöffnet und vermieten ohne Kaution, mit kompletter Fahrerausrüstung inklusive.'),
('cms_variables','web.kontakt.seo_text.body','value','98cb35a49bb3bc7715d525700e8b6d24',NULL,
'MotoGo24 hat seinen Sitz in <strong>Mezná bei Pelhřimov</strong>. Hier geben wir Motorräder <strong>laut Buchung jeden Tag</strong> aus und nehmen sie zurück, auch am Wochenende und an Feiertagen; telefonische Anfragen beantworten wir täglich von 8:00 bis 19:00 Uhr. Die zweite Filiale, mit Selbstbedienung, haben wir in <strong>Velké Němčice bei Brno</strong>.'),
('cms_variables','web.kontakt.seo.keywords','value','7d8bc960d6a8c80a92cca454ad190cdc',NULL,
'Motorradverleih, Motorradverleih Pelhřimov, Motorrad mieten, Motorradverleih Tschechien, MotoGo24 Kontakt, Motorrad mieten Pelhřimov'),
('cms_variables','web.layout.confirm.paydocs.continueDocs','value','5d199e753c4462f24b2c8c7ef28c3647',NULL,
'Weiter zu Schritt 4 — Dokumente'),
('cms_variables','web.layout.confirm.paydocs.emailInfo','value','7c4b5ec9d60129dcd03311065689eecc',NULL,
'Den Beleg über die eingegangene Zahlung (Anzahlungsrechnung und Zahlungsbeleg) haben wir dir gerade per E-Mail geschickt.'),
('cms_variables','web.layout.confirm.paydocs.later','value','4849e1e257c67ce64818acc205ab10ad',NULL,
'Ich reiche die Dokumente später nach'),
('cms_variables','web.layout.confirm.paydocs.lead','value','6e77e639e82d7f84ac0bbdaa99bdfa5a',NULL,
'Danke, {name}. Die Zahlung war erfolgreich. Jetzt fehlt nur noch der letzte Schritt — Dokumente ausfüllen und hochladen, damit wir deine Buchung bestätigen und die Zugangscodes schicken können.'),
('cms_variables','web.layout.confirm.paydocs.leadAnon','value','bbc096792e3db4f6df8345ffc1f5a5f6',NULL,
'Danke. Die Zahlung war erfolgreich. Jetzt fehlt nur noch der letzte Schritt — Dokumente ausfüllen und hochladen, damit wir deine Buchung bestätigen und die Zugangscodes schicken können.'),
('cms_variables','web.layout.confirm.paydocs.step1','value','35fca8d5255b688eb7b70f9d1d09c84a',NULL,
'Gib die Nummern deines Ausweisdokuments (Personalausweis/Reisepass) und deines Führerscheins ein.'),
('cms_variables','web.layout.confirm.paydocs.step2','value','439ca6842dfe1dc5680d509da47087de',NULL,
'Lade Fotos der Dokumente hoch (Personalausweis/Reisepass + Führerschein). Ohne deren Prüfung schicken wir dir keine Zugangscodes — an der Selbstbedienungsfiliale ist das Hochladen zwingend, ohne Codes kommst du nicht hinein. An der Filiale mit Personal prüfen wir die Dokumente gegebenenfalls bei der Übernahme vor Ort.'),
('cms_variables','web.layout.confirm.paydocs.step3','value','2877540d78f77e33fe16c8369b89ca84',NULL,
'Sobald du die Dokumente ausgefüllt hast, bestätigen wir die Buchung und schicken den Vertrag. Den Zugangscode zum Motorrad (bei geliehener Ausrüstung auch den Code für die Garderobe) schicken wir, nachdem Vorder- und Rückseite von Personalausweis (oder Reisepass) und Führerschein hochgeladen und die Angaben geprüft sind.'),
('cms_variables','web.layout.confirm.pending.voucher.nextStep3','value','e8e1443ac9633723ce27dd2ca27fe550',NULL,
'Nach Zahlungseingang erhältst du den Geschenkgutschein in dein E-Mail-Postfach.'),
('cms_variables','web.layout.confirm.qrdocs.codesInfo','value','fc69c51478ff4bb7c04007a420dc404a',NULL,
'Nach Zahlungseingang schicken wir dir den Zahlungsbeleg per E-Mail; Buchungsbestätigung und Vertrag schicken wir, sobald die Dokumente hochgeladen sind. Den Zugangscode zum Motorrad (bei geliehener Ausrüstung auch den Code für die Garderobe) schicken wir, sobald die Dokumente vollständig und in Ordnung sind.'),
('cms_variables','web.layout.confirm.qrdocs.title','value','cc624a3a1920e5d649ae9b060500e4fa',NULL,
'Dokumente hochgeladen, danke!'),
('cms_variables','web.layout.confirm.success.emailSentBooking','value','cc00b42e8f433d7d6a9278df4bc19630',NULL,
'Wir haben den Beleg über die eingegangene Zahlung an deine E-Mail geschickt. Die Buchungsbestätigung mit Vertrag schicken wir, sobald die Dokumente hochgeladen sind.'),
('cms_variables','web.layout.confirm.success.nextBookingDocsMissing','value','61cf517da911a65e2a2638f03cc1afb3',NULL,
'Deine Dokumente sind noch nicht geprüft — lass sie nachträglich in der Buchungsänderung prüfen (Foto Personalausweis/Reisepass + Führerschein). Ohne Prüfung schicken wir dir keine Zugangscodes: An der Selbstbedienungsfiliale kommst du ohne sie nicht hinein, an der Filiale mit Personal prüfen wir die Dokumente bei der Übernahme vor Ort.'),
('cms_variables','web.layout.editRez.cancel.success','value','ad742a0caeb8022a9a1bee4a19f6f51f',NULL,
'Die Buchung wurde storniert. Die Erstattung von {amount} ({percent}%) haben wir veranlasst — das Geld kommt auf demselben Weg zurück, auf dem die Buchung bezahlt wurde (auf die Karte meist innerhalb von 5–10 Werktagen).'),
('cms_variables','web.layout.editRez.shorten.success','value','1aeb7414baa764b277ec8f6655f0346c',NULL,
'Buchung verkürzt. Die Erstattung von {amount} ({percent}%) haben wir veranlasst — das Geld kommt auf demselben Weg zurück, auf dem die Buchung bezahlt wurde (auf die Karte meist innerhalb von 5–10 Werktagen).'),
('cms_variables','web.layout.editRez.storno.note','value','37925ffeebe50aca2634d2b72d81a34c',NULL,
'Die Erstattung erfolgt auf demselben Weg, auf dem die Buchung bezahlt wurde (auf die Karte meist innerhalb von 5–10 Werktagen).'),
('cms_variables','web.layout.rez.pickup.selfServiceNoDelivery','value','41a3e938c17ee0cceb2a943fb62cafa9',NULL,
'An der Selbstbedienungsfiliale noch nicht verfügbar'),
('cms_variables','web.layout.rez.pickup.selfServiceNoDeliveryText','value','06aa490c120d99b88e4cd9b8ebc30724',NULL,
'Motorräder der Selbstbedienungsfiliale werden nur an der Filiale übernommen und zurückgegeben — rund um die Uhr (24/7) mit dem Code, den du nach Zahlung und Prüfung der Dokumente erhältst. Zustellung an eine Adresse oder Abholung von dort bieten wir bei ihnen noch nicht an; diesen Service schalten wir künftig frei.'),
('cms_variables','web.layout.rezervace.description','value','fbfd275fdc2f096fc9695921671bea9e',NULL,
'Online-Motorradbuchung beim Motorradverleih der neuen Generation MotoGo24. Ohne Kaution, Ausrüstung inklusive, rund um die Uhr. Motorrad und Termin wählen, online zahlen.'),
('cms_variables','web.layout.rezervace.keywords','value','ab41b8ed1cc5c559286d8bcb689e88a4',NULL,
'Motorrad online buchen, Motorrad mieten, Motorradmiete, Motorradverleih, Online-Buchung'),
('cms_variables','web.layout.voucher.fieldDic','value','6a21352a9cafd98178aed5d427fc4bcb',NULL,
'USt-IdNr. (optional)'),
('cms_variables','web.layout.voucher.pageTitle','value','fffb57857b94a28ec8903e15688c6a78',NULL,
'Geschenkgutschein kaufen | Motorradverleih MotoGo24'),
('cms_variables','web.mapa_stranek.outro.body2','value','064fd068fd50605730e4d87229f90d26',NULL,
'Findest du dich noch immer nicht zurecht? Melde dich per Telefon, E-Mail oder über unsere sozialen Netzwerke — du findest sie im Bereich <a href="/kontakt">Kontakt</a>. Telefonische Anfragen beantworten wir täglich 8–19 Uhr, der KI-Assistent auf der Website hilft dir jederzeit — bei der Motorradwahl, beim Termin und bei der Bestellung eines Geschenkgutscheins.'),
('cms_variables','web.oblasti.citiesLabel','value','290bf90b0240ad2c7d1b45d6cd130a6c',NULL,
'Motorradverleih in den Städten:'),
('cms_variables','web.oblasti.cta.buttons.0.label','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'MOTORRAD BUCHEN'),
('cms_variables','web.oblasti.region.jihocesky_kraj.citiesTitle','value','6102306cf4915eb4896d437ba7048ca7',NULL,
'Wohin wir das Motorrad liefern'),
('cms_variables','web.oblasti.region.jihocesky_kraj.h1','value','ea17b23b75c42c6543df46e98ffc65b8',NULL,
'Motorradverleih Region Südböhmen'),
('cms_variables','web.oblasti.region.jihocesky_kraj.heroCta','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'MOTORRAD BUCHEN'),
('cms_variables','web.oblasti.region.jihomoravsky_kraj.citiesTitle','value','6102306cf4915eb4896d437ba7048ca7',NULL,
'Wohin wir das Motorrad liefern'),
('cms_variables','web.oblasti.region.jihomoravsky_kraj.heroCta','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'MOTORRAD BUCHEN'),
('cms_variables','web.oblasti.region.vysocina.citiesTitle','value','6102306cf4915eb4896d437ba7048ca7',NULL,
'Wohin wir das Motorrad liefern'),
('cms_variables','web.oblasti.region.vysocina.h1','value','db9bf1dbb1261e2433197dfa71e076be',NULL,
'Motorradverleih Vysočina'),
('cms_variables','web.oblasti.region.vysocina.heroCta','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'MOTORRAD BUCHEN'),
('cms_variables','web.oblasti.regionCta','value','81b4494e1aaf72a9f3ca9e2a4a4c7abf',NULL,
'Region anzeigen'),
('cms_variables','web.oblasti.seo.keywords','value','4ce1329f5deab799f09a8d96f50babf5',NULL,
'Motorradverleih, Motorrad mieten, Motorradverleih nach Stadt, Motorradmiete, Motorrad ohne Kaution, MotoGo24'),
('cms_variables','web.oblasti.seo.title','value','2ab436a75c71bf62a751dd6dbc4a806c',NULL,
'Motorradverleih in Tschechiens Regionen und Städten | MotoGo24'),
('cms_variables','web.pobocky.back_link','value','1f9e0dfe6f3701c36affcf3c6a30598f',NULL,
'← Alle Filialen'),
('cms_variables','web.pobocky.branches.0.gallery_title','value','d8e3037e6772bce54466c7d2e9420df2',NULL,
'Fotogalerie der Filiale'),
('cms_variables','web.pobocky.branches.0.seo_title','value','cc5acd144371ac9c6b4a5be9d8b86339',NULL,
'Motorradverleih Pelhřimov – Filiale Mezná | MotoGo24'),
('cms_variables','web.pobocky.branches.1.gallery_title','value','d8e3037e6772bce54466c7d2e9420df2',NULL,
'Fotogalerie der Filiale'),
('cms_variables','web.pobocky.branches.1.gear','value','28931e776231ffb8da3ada47fbfa7cc1',NULL,
'Verfügbar sind nur <strong>Helm, Jacke mit Rückenprotektor, Hose, Handschuhe, Sturmhaube und Stiefel</strong> – die Fahrerausrüstung ist im Preis enthalten, Motorradstiefel kosten Aufpreis. Jacken und Hosen bis Größe <strong>4XL</strong> (größere Größen bis 6XL bieten wir in Mezná an). <strong>Regenkombis</strong> und weitere Zusatzausrüstung verleihen wir an der Selbstbedienungsfiliale nicht – die gibt es nur in der Filiale mit Personal in Mezná. Die Ausrüstung probierst du in der Garderobe an, und wenn dir die Größe nicht passt, nimmst du eine andere verfügbare und markierst sie einfach im Übergabeprotokoll. Warnweste, Verbandskasten, Unfallbericht, Bremsscheibenschloss und den Schlüssel zur Handyhalterung findest du im Motorrad.'),
('cms_variables','web.pobocky.branches.1.seo_description','value','df9593afa93c47f52f47aa3e50009499',NULL,
'So funktioniert die Selbstbedienungsfiliale bei Brno: Codes aus der App, Garderobe mit Ausrüstung, Motorradbox. Rückgabe am letzten Tag bis 24:00, Gratisparken.'),
('cms_variables','web.pobocky.branches.1.seo_title','value','74b5cdca73a156d69351b118f570b87d',NULL,
'Velké Němčice: Motorradverleih zur Selbstbedienung | MotoGo24'),
('cms_variables','web.pobocky.seo.description','value','ea11a35edcf4f5749da458111147dbf8',NULL,
'Karte der MotoGo24-Filialen: Mezná bei Pelhřimov mit persönlicher Übergabe, Velké Němčice bei Brno als Selbstbedienung 24/7. Bewertungen, Navigation und Buchung.'),
('cms_variables','web.pobocky.seo.keywords','value','d95dc2a4e3f73fea2230fc8f26c7da6c',NULL,
'Filialen MotoGo24, Motorradverleih Pelhřimov, Motorradverleih Brno, Motorradverleih Selbstbedienung, Velké Němčice, Mezná'),
('cms_variables','web.pobocky.seo.title','value','750db1645d79d4e5b4fff25a4d6d9a34',NULL,
'Motorradverleih Tschechien: Filialen, Karte, Bewertungen'),
('cms_variables','web.postup.intro','value','77b44e957cb067dc3a95856b76ecfd37',NULL,
'Bei <b>Motogo24</b> – dem <b>Motorradverleih der neuen Generation</b>&nbsp;

–&nbsp;&nbsp;&nbsp;ist das Mieten einfach, schnell und fair. <b>Ohne Kaution</b>, <b>mit Fahrerausrüstung inklusive</b> und <b>rund um die Uhr</b> für Abholung und Rückgabe des Motorrads. Überzeug dich, wie einfach es geht!'),
('cms_variables','web.poukazy.faq.items.0.a','value','0fcd51c95c3427932bab672be5010333',NULL,
'Alle Gutscheine sind <strong>3 Jahre</strong> ab Ausstellungsdatum gültig. Den Miettermin wählt der Beschenkte selbst.'),
('cms_variables','web.poukazy.faq.items.0.q','value','646e80fbbd2609c812768bcd2ea243e1',NULL,
'Wie lange ist der Geschenkgutschein gültig?'),
('cms_variables','web.poukazy.faq.items.1.q','value','8cd4433de0b9635707be678fd9497e15',NULL,
'Wie wird der Gutschein zugestellt?'),
('cms_variables','web.poukazy.faq.items.2.a','value','a923926c2923b68ab3748635632d8e83',NULL,
'Nein. <strong>Wir vermieten ohne Kaution</strong>. Die Bedingungen sind klar und fair, die Fahrerausrüstung ist im Preis enthalten.'),
('cms_variables','web.poukazy.faq.items.2.q','value','43ee2352d6941e738cc22658ff76a456',NULL,
'Muss der Beschenkte eine Kaution hinterlegen?'),
('cms_variables','web.poukazy.faq.items.3.q','value','bf1651e01fd31a9d8b11602815e9221a',NULL,
'Kann man den Einlösetermin ändern?'),
('cms_variables','web.poukazy.faq.items.4.q','value','3381812aab45298e9e6a1b5930f35bbb',NULL,
'Für welche Motorräder kann man den Gutschein einlösen?'),
('cms_variables','web.poukazy.how.items.0','value','81a3e324fb1dd2c09edad96149cef794',NULL,
'<span style="font-weight: bold;">Reisemotorräder</span>&nbsp;– Wochenend-Roadtrip durch ganz Tschechien und ins Ausland.'),
('cms_variables','web.pujcovna.ben.bottom','value','81415de49d8987f2b769150bad5283bf',NULL,
'<b>Du suchst einen Motorradverleih der neuen Generation?</b> Motogo24 bietet faire Bedingungen, einen klaren Ablauf und top gewartete Bikes für Touren in Tschechien und im Ausland.'),
('cms_variables','web.pujcovna.benefits.closing','value','81415de49d8987f2b769150bad5283bf',NULL,
'<b>Du suchst einen Motorradverleih der neuen Generation?</b> Motogo24 bietet faire Bedingungen, einen klaren Ablauf und top gewartete Bikes für Touren in Tschechien und im Ausland.'),
('cms_variables','web.pujcovna.h1','value','4d2d9f118eb3e8ed0df039f6a72575c9',NULL,
'Motorradverleih der neuen Generation MotoGo24'),
('cms_variables','web.pujcovna.intro','value','f98b74bc60393690dee0a26ea5605cd4',NULL,
'<b>MotoGo24 – der Motorradverleih der neuen Generation</b> mit Filialen bei Pelhřimov und bei Brno – bietet <b>Motorradmiete</b> ohne unnötige Hürden – ohne Kaution, mit Online-Buchung und Fahrerausrüstung inklusive. Wähle aus <b>Reise-</b>, <b>Supermoto-</b>, <b>Naked-</b> und <b>Kindermotorrädern</b> und fahr jederzeit laut deiner Buchung los.&nbsp;'),
('cms_variables','web.pujcovna.intro.body','value','f98b74bc60393690dee0a26ea5605cd4',NULL,
'<b>MotoGo24 – der Motorradverleih der neuen Generation</b> mit Filialen bei Pelhřimov und bei Brno – bietet <b>Motorradmiete</b> ohne unnötige Hürden – ohne Kaution, mit Online-Buchung und Fahrerausrüstung inklusive. Wähle aus <b>Reise-</b>, <b>Supermoto-</b>, <b>Naked-</b> und <b>Kindermotorrädern</b> und fahr jederzeit laut deiner Buchung los.&nbsp;'),
('cms_variables','web.pujcovna.intro.h1','value','4d2d9f118eb3e8ed0df039f6a72575c9',NULL,
'Motorradverleih der neuen Generation MotoGo24'),
('cms_variables','web.pujcovna.process.title','value','6a96cf0b8dafe5c4c8e102f34e4413d7',NULL,
'So läuft die Motorradmiete ab'),
('cms_variables','web.pujcovna.seo.description','value','022696e26c92ff0469ab7ed43a5a8f29',NULL,
'MotoGo24 – Motorradverleih der neuen Generation. Ohne Kaution, Online-Buchung, Ausrüstung inklusive. Reise, Naked, Supermoto, Kinderbikes, Roller, Chopper. 24/7.'),
('cms_variables','web.pujcovna.seo.keywords','value','66b1433b9633bbf5dc48411f374d9a0b',NULL,
'Motorradverleih, Motorradverleih der neuen Generation, Motorradverleih Pelhřimov, Motorrad mieten, Motorradverleih Tschechien, Motorradmiete, Motorradvermietung, Motorrad ohne Kaution, Motorradverleih 24/7, MotoGo24'),
('cms_variables','web.pujcovna.seo.title','value','ed639b46aadcb858dd2b994ebc833fee',NULL,
'Über unseren Motorradverleih der neuen Generation | MotoGo24'),
('cms_variables','web.pujcovna.step.8','value','c6ab3ac43a73b0189716a0b7bae5f810',NULL,
'8. Rabatt auf die nächste Fahrt – Nach jeder der ersten drei abgeschlossenen Mieten schicken wir dir automatisch einen Rabattcode für die nächste Buchung.'),
('faq_items','bc998060-a598-433c-acc3-f0f03c32ca14','question','e7a097dacb5e093814b54a61217ce862',NULL,
'Brauche ich etwas Besonderes für Auslandsfahrten?'),
('faq_items','bc998060-a598-433c-acc3-f0f03c32ca14','answer','a25c86dc0b83629b825436033939f128',NULL,
'Nichts Besonderes – der Fahrzeugschein und die Grüne Karte gehören zum Motorrad. Wir empfehlen, den <strong>Mietvertrag</strong> dabeizuhaben, den wir dir zusammen mit der Buchungsbestätigung per E-Mail schicken, sobald bezahlt ist und deine Dokumente hochgeladen sind.&nbsp;<div>Der Mietvertrag dient bei einer Polizeikontrolle als Nachweis der berechtigten Nutzung des Fahrzeugs. Außerdem empfehlen wir den Abschluss einer Reiseversicherung.</div>'),
('faq_items','9d0038c0-0839-4485-a900-123c816b98af','question','df6e02788922dca81b31adbdea16ee6e',NULL,
'Wie läuft die Buchung ab?'),
('faq_items','9d0038c0-0839-4485-a900-123c816b98af','answer','d94e13385811e62de3070ae92172ab10',NULL,
'Über das <span style="font-weight: bold;">Buchungsformular</span>. Das <span style="font-weight: bold;">Ausfüllen </span>ist <span style="font-weight: bold;">einfach </span>und dauert 2 Minuten. Du gibst die Grunddaten ein, prüfst Zusammenfassung und Preis und bezahlst online.&nbsp;<div>Du kannst auch direkt <span style="font-weight: bold;">in unserer neuen App</span> buchen, die es bei Google Play (Android) und im App Store (iPhone) zum Download gibt.</div><div><span style="font-weight: bold;">Wenn du Online-Buchungen nicht magst, ruf uns an und vereinbare einen Termin direkt beim Motorradverleih, wo du dir die einzelnen Bikes ansehen kannst und wir die Buchung gemeinsam machen.&nbsp;</span></div><div><div><br></div><div>Nach der Zahlung bekommst du per E-Mail den Beleg über die eingegangene Zahlung. Dann lädst du in der Buchung deine Dokumente hoch (Personalausweis oder Reisepass und Führerschein) – sobald sie vollständig sind, kommt die Buchungsbestätigung mit Mietvertrag, bei der Selbstbedienungsfiliale in Velké Němčice auch die Zugangscodes. Der Vertrag gilt ab Übernahme des Motorrads (an der Selbstbedienungsfiliale mit Unterschrift des Übergabeprotokolls auf dem Display).</div></div>'),
('faq_items','745b52dd-712d-4bb8-b1ca-65204ef49b90','question','4ec205274cb78a806631ca01738d9126',NULL,
'<strong>Ich habe auf Slevomat einen Gutschein von MotoGo24 gekauft, wie löse ich ihn ein?</strong><br>'),
('faq_items','745b52dd-712d-4bb8-b1ca-65204ef49b90','answer','8694a78ce09444231d40c8729e2f7713',NULL,
'<blockquote><p>Ganz einfach — Termin, Motorrad und alles Weitere wählst du direkt auf unserer Website (klick auf den Button BUCHEN). Im Buchungsformular füllst du alle nötigen Angaben aus und löst den Gutschein im Feld <span style="font-weight: bold;">Rabattcode/Geschenkgutschein ein.&nbsp;</span>Gib einfach seinen Code ein. Oder noch einfacher: Löse ihn in der MotoGo24-App ein. Ein Slevomat-Gutschein gilt für die Buchung eines beliebigen Motorrads – nicht für Ausrüstung allein, das Abonnement, den E-Shop oder den Kauf eines Geschenkgutscheins.&nbsp;</p></blockquote>'),
('faq_items','57912624-b5dd-4412-bbcc-e20d9c7a5938','question','48da7232a60d779e51730ae85ea2803b',NULL,
'Habt ihr ein Treueprogramm?'),
('faq_items','57912624-b5dd-4412-bbcc-e20d9c7a5938','answer','2ba650c271501f89aa5619b125c72879',NULL,
'<p>Ja! Das Treueprogramm ist Teil unserer mobilen App. Für jede abgeschlossene Motorradmiete sammelst du Punkte und steigst auf ein höheres Level auf – jedes Level bedeutet einen höheren Rabatt (1 bis 20 %) auf weitere in der App vorgenommene Motorradbuchungen. Dein Level und wie viel zum nächsten fehlt, siehst du in der App nach der Anmeldung. Die App findest du bei Google Play (Android) und im App Store (iPhone).</p>
<p>Und wir denken auch außerhalb der App an dich — nach jeder der ersten drei abgeschlossenen Motorradmieten schicken wir dir per E-Mail einen Rabattcode über 200 Kč für die nächste Miete.</p>'),
('faq_items','1f0e38c0-35a8-4737-93ba-bde974234a9e','question','9d055e59a2e929d5de2fb69e105c489b',NULL,
'Darf ich auch außerhalb der EU reisen?'),
('faq_items','1f0e38c0-35a8-4737-93ba-bde974234a9e','answer','f89fa9e03915274194b3a7d2fef36fa3',NULL,
'Ja, <span style="font-weight: bold;">du kannst</span> auch in <span style="font-weight: bold;">Länder außerhalb der EU</span> <span style="font-weight: bold;">losfahren</span>. Du musst nur den Geltungsbereich der Grünen Karte wegen der Haftpflichtversicherung beachten – die erlaubten Staaten sind im Mietvertrag aufgezählt. In Länder, in denen die Grüne Karte nicht gilt (zum Beispiel Staaten Afrikas), sowie nach Belarus, Iran, Russland, Serbien und Zypern darf mit dem Motorrad nicht gefahren werden.&nbsp;'),
('faq_items','b0f644e0-643d-495f-b6db-7a752c02cbeb','question','8f132536deee1652123406590c02ea3b',NULL,
'Darf ich mit dem Motorrad ins Ausland fahren?'),
('faq_items','b0f644e0-643d-495f-b6db-7a752c02cbeb','answer','526c3bab24125674bf53de37d6c23ead',NULL,
'Ja, mit dem Motorrad kannst du problemlos auch ins Ausland fahren. Fahrten außerhalb Tschechiens beschränken wir nicht, du musst nur den Geltungsbereich der Versicherung (Grüne Karte) beachten.<br>Die Versicherung gilt nicht für Belarus, Iran, Russland, Serbien und Zypern und auch nicht für Länder, in denen die Grüne Karte überhaupt nicht gilt (zum Beispiel Staaten Afrikas) – Fahrten in diese Länder sind daher verboten. Die erlaubten Staaten sind im Mietvertrag aufgezählt.'),
('faq_items','eb9da018-552b-4c67-a224-e7b116c0c55f','question','4da24a2846bb562689d7f416004c5baf',NULL,
'Kann ich erst bei der Übernahme des Motorrads bezahlen?'),
('faq_items','eb9da018-552b-4c67-a224-e7b116c0c55f','answer','b88a6e00718674116db9c5af9bf04f93',NULL,
'Nein. Bezahlt wird immer im Voraus online – per Karte (auch über Apple Pay oder Google Pay) oder per QR-Code / Banküberweisung. Bei Überweisung wartet die Buchung auf den Zahlungseingang innerhalb der Frist, die du bei der Zahlung und in der E-Mail siehst; geht die Zahlung bis dahin nicht ein, wird die Buchung storniert und der Termin wieder frei. Bargeld und Zahlung vor Ort nehmen wir nicht an.'),
('faq_items','77557a0b-8c40-431e-a966-34848e738b7b','question','76323002193b4244068ce2faf9ebd8f2',NULL,
'<span style="font-weight: bold;">Kann ich bei euch nur die Ausrüstung leihen, wenn ich ein eigenes Motorrad habe?</span>'),
('faq_items','77557a0b-8c40-431e-a966-34848e738b7b','answer','67b5e8c4e39ef880249c997a3762c578',NULL,
'Ja. Helm, Jacke, Hose, Handschuhe und Stiefel bestellst und bezahlst du auch ohne Motorrad online im Bereich <a href="/pujceni-obleceni">Bekleidungsverleih</a> – dort findest du die aktuelle Preisliste und die Filialen, an denen der Verleih verfügbar ist.<div><br></div><div>Gern leihen wir dir auch Regenkombi, Bremsscheibenschloss, Gepäcknetz, Tankrucksack usw. Der Preis beträgt 100 Kč für das ganze Set/Tag (egal, ob du alles oder nur etwas davon leihen willst). Diese Zusatzausrüstung verleihen wir nur in der Filiale mit Personal in Mezná bei Pelhřimov – melde dich vorher bei uns, dann vereinbaren wir das. Bezahlt wird immer im Voraus online – vor Ort wird nichts bezahlt.</div>'),
('cms_pages','48a316a8-08d3-4d8b-8006-fa8edaaf4215','title','a62ee5afc21f11cca6dfb44d1f6aefd6',NULL,
'12 Vorteile der Motorradmiete bei MotoGo24'),
('cms_pages','48a316a8-08d3-4d8b-8006-fa8edaaf4215','excerpt','1322246b45f915e842b836f5d059876a',NULL,
'Ohne Kaution, ohne Kilometerlimit, Fahrerausrüstung inklusive und Übernahme rund um die Uhr in Mezná bei Pelhřimov und bei Brno. Was du bei MotoGo24 bekommst – und zu welchen Bedingungen.'),
('cms_pages','48a316a8-08d3-4d8b-8006-fa8edaaf4215','content','f31713dca048ff530173b1d291f84701',NULL,
'<p style="margin-bottom: 8.0pt; line-height: 133%">Ein Motorrad zu mieten ist keine Wissenschaft — aber es ist eine Entscheidung. Viele Fragen, viele Angebote, und jeder Verleih verspricht etwas anderes. Deshalb haben wir aufgeschrieben, was du bei uns bekommst und warum wir glauben, dass es bei MotoGo24 besser ist als anderswo:</p>
<h2>1. Wir vermieten an alle — ohne Anforderungen an die Fahrerfahrung</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Die meisten Verleihe verlangen von dir 2–3 Jahre Führerschein, ein paar tausend gefahrene Kilometer und sagen dir manchmal sogar, in welche Richtung du fahren darfst. ;)</p>
<p style="margin-bottom: 8.0pt; line-height: 133%">Wir nicht. Es reicht, dass du einen gültigen Führerschein der passenden Klasse hast und Lust aufs Losfahren. Anfänger mit frischem Schein? Willkommen. Erfahrener Haudegen mit hunderttausend km auf dem Buckel? Auch willkommen.</p>
<h2>2. Ohne Kaution. Ohne Ausreden.</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Das unterscheidet uns von allen Verleihen in&nbsp;Tschechien. Wir sind der einzige Motorradverleih in Tschechien, der komplett ohne Kaution vermietet — und das schon bei der ersten Buchung.</p>
<p style="margin-bottom: 8.0pt; line-height: 133%">Wir müssen keine Zehntausende Kronen auf deiner Karte blockieren, wir verlangen keine Anzahlung, du musst kein Bargeld mitschleppen.</p>
<p style="margin-bottom: 8.0pt; line-height: 133%">Du mietest das Motorrad, fährst los, bringst es zurück. Fertig. Was du sparst, kannst du in Benzin oder Vignetten stecken.</p>
<h2>3. Morgens buchen, nachmittags fahren</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Kein langes Warten auf eine Bestätigung, keine zweiwöchige Buchungsodyssee. Du buchst das Bike online, bezahlst und kannst innerhalb einer Stunde mit dem Helm in der Hand bei uns stehen. Buchung, Vertrag und Übergabe erledigen wir praktisch sofort.</p>
<h2>4. Abholen und zurückgeben, wann du willst — auch um Mitternacht</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Ob du morgens um 5 losfahren oder das Motorrad am Sonntag spätabends zurückgeben willst, kein Problem. Wir richten uns nach deinem Programm, nicht du nach unserem.</p>
<h2>5. Alles erledigst du online, 24/7</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Kein Papier, keine Warteschlangen, kein Hin und Her am Telefon. Du füllst die Buchung aus, wählst Bike, Zeitraum, Abholzeit und Ausrüstung, bezahlst — und änderst die Buchung jederzeit selbst, wenn du es brauchst.</p>
<h2>6. Helm, Jacke, Hose, Handschuhe — alles inklusive</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Die komplette Fahrerausrüstung ist im Mietpreis enthalten. Helm, Jacke, Hose und Handschuhe leihst du bei uns kostenlos — du musst deine Sachen nicht durch die ganze Republik schleppen und dich um nichts weiter kümmern.</p>
<p style="margin-bottom: 8.0pt; line-height: 133%">Du kommst, ziehst dich um, fährst los. Und sparst Tausende Kronen, die du sonst für eigene Ausrüstung ausgegeben hättest.</p>
<h2>7. Fahr nach Italien. Oder auf den Balkan. Ohne Kilometerlimit, ohne Einschränkungen.</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Das ermöglichen nur wenige Verleihe — mit unserem Motorrad fährst du, wohin du willst, auch außerhalb der EU. Du musst nur den auf der Grünen Karte angegebenen Geltungsbereich beachten.</p>
<p style="margin-bottom: 8.0pt; line-height: 133%">Und wir zählen deine Kilometer nicht! Keine Limits, keine Aufpreise, kein Stress. Genieß die Tour, wie du willst — Alpen, Balkan, Norwegen, überall dort, wo die Grüne Karte gilt (sie gilt nicht für Belarus, Iran, Russland, Serbien und Zypern).</p>
<h2>8. Komfortable Räumlichkeiten statt Feldlager</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">In Mezná bei Pelhřimov haben wir eine Betriebsstätte aufgebaut, in der du dich wohlfühlst. Hier findest du:</p>
<p style="margin: 0cm 0cm 5pt 36pt; line-height: 133%;">• Umkleidekabine — in Ruhe umziehen</p>
<p style="margin: 0cm 0cm 5pt 36pt; line-height: 133%;">• Toilette — ganz bequem</p>
<p style="margin: 0cm 0cm 5pt 36pt; line-height: 133%;">• Sitzecke — Routenplan durchgehen</p>
<p style="margin: 0cm 0cm 5pt 36pt; line-height: 133%;">• WLAN — E-Mail senden oder Karten herunterladen</p>
<p style="margin-bottom: 8.0pt; line-height: 133%">Nach der langen Anreise kannst du bei uns durchatmen - bevor du dich in den Sattel schwingst.</p>
<h2>9. Ruhige Lage — ohne Stadtstress</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Wir sitzen bei Pelhřimov, strategisch zwischen Prag und Brno, nahe der Autobahn D1. Kein Herumirren in Einbahnstraßen, keine Parkplatzsuche, keine Parkgebühren im Zentrum einer Großstadt. Du kommst an, parkst neben uns, übernimmst das Motorrad und fährst los.</p>
<p style="margin-bottom: 8.0pt; line-height: 133%">Für viele ist genau das einer der Gründe, lieber zu uns zu kommen als nach Prag oder Brno.</p>
<p style="margin-bottom: 8.0pt; line-height: 133%">Und seit September 2026 kannst du dein Motorrad auch selbst abholen, rund um die Uhr, an unserer Selbstbedienungsfiliale in Velké Němčice bei Brno.</p>
<h2>10. Wir sind ein Familienverleih und machen das mit Herz</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Das lässt sich schwer messen, aber du merkst es sofort. Kein anonymes Callcenter, kein „Nummer ziehen und warten“, keine Schablonen aus dem Firmenhandbuch.</p>
<p style="margin-bottom: 8.0pt; line-height: 133%">Wir gehen auf jeden Kunden individuell ein und pflegen jedes Bike sorgfältig. Es sind wir, du und die Motorräder. Und das macht uns Spaß!</p>
<h2>11. Der größte Motorradverleih in der Vysočina</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Und einer der größten in ganz Tschechien. Deshalb findest du bei uns immer ein Motorrad, das zu dir passt — auch in der Hauptsaison, wenn man bei Verleihen oft das letzte freie Stück sucht. Und unsere Flotte erweitern wir laufend.</p>
<h2>12. Große Auswahl — Reise, Naked, Supermoto und Kinderbikes</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Die ganze Flotte für verschiedene Fahrer und Situationen:</p>
<p style="margin: 0cm 0cm 5pt 36pt; line-height: 133%;">• Du fängst gerade an und willst etwas leicht Beherrschbares? Haben wir.</p>
<p style="margin: 0cm 0cm 5pt 36pt; line-height: 133%;">• Du planst tausend km über die Alpen? Die Reisemaschine steht bereit.</p>
<p style="margin: 0cm 0cm 5pt 36pt; line-height: 133%;">• Du willst dich auf den Landstraßen der Vysočina austoben? Die Supermoto wartet auf dich.</p>
<p style="margin: 0cm 0cm 5pt 36pt; line-height: 133%;">• Sohn oder Tochter wollen sich austoben? Wir haben auch echte Kindermotorräder — wir sind der einzige Verleih in der Region mit einer kompletten Kinderflotte. Bei uns findest du ein Motorrad schon ab 3 Jahren.</p>
<h2 style="margin-top: 24.0pt">Na — fährst du los?</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Mach den <strong>kompletten Online-Check-in</strong> und das Motorrad wartet schon auf dich. Die Abholzeit bestimmst allein du – auch spätabends, am Wochenende oder am Feiertag. Und zurückgeben kannst du das Motorrad jederzeit am letzten Miettag – zum Beispiel erst um Mitternacht.</p>
<p style="margin-top: 12.0pt; margin-right: 0cm; margin-bottom: 6.0pt; margin-left: 0cm"><a href="https://www.motogo24.cz/rezervace" rel="noopener" target="_blank"><strong>Buche dein Motorrad →</strong></a></p>
<p style="margin-bottom: 6.0pt">Oder <a href="https://www.motogo24.cz/katalog" rel="noopener" target="_blank">sieh dir zuerst unsere Flotte an</a> und finde das richtige Bike.</p>
<p style="margin-top: 12.0pt">Wir freuen uns auf dich! 🏍️</p>'),
('cms_pages','58727864-0b5f-4dd6-b6c9-89830ea92095','title','8a66d2c2da7cf6d3e6b21716d2c157da',NULL,
'Wir haben MotoGo24 Crew gegründet – unseren Kanal auf Instagram 💚'),
('cms_pages','58727864-0b5f-4dd6-b6c9-89830ea92095','excerpt','ddd667f72751a44fca6bf63a2578a6d8',NULL,
'Wir haben Neuigkeiten! Auf Instagram haben wir unseren eigenen Kanal MotoGo24 Crew gestartet. Ein Ort für alle, die es wie uns auf die Straße zieht und wo du mehr über uns erfährst als irgendwo sonst. 🏍️'),
('cms_pages','58727864-0b5f-4dd6-b6c9-89830ea92095','content','2bdab370d165a699eadbd278418dede6',NULL,
'<strong>Was ist ein Kanal auf Instagram?</strong><br>
Der Kanal funktioniert wie unsere Nachrichten für Fans, direkt in Instagram. Die Neuigkeiten landen in deinen Nachrichten und gehen so nicht zwischen Hunderten Beiträgen im Feed unter. Auf Nachrichten kannst du mit Emojis reagieren und in Umfragen abstimmen, damit wir wissen, was dich interessiert.<div><p><strong>Was dich im Kanal erwartet</strong></p>
<ul>
<li>📣 <strong>Du erfährst Neuigkeiten als Erste(r).</strong> Was wir planen, erfährst du zuerst.</li>
<li>🔧 <strong>Blick hinter die Kulissen unserer Garage.</strong> Du siehst, wie die Motorräder auf die Saison vorbereitet werden, und vieles mehr, was es sonst nirgends gibt.</li>
<li>🗳️ <strong>Umfragen – entscheide mit.</strong> Wir fragen dich nach deiner Meinung, zum Beispiel was wir als Nächstes planen sollen.</li>
<li>✨ <strong>Und vieles mehr.</strong> Der Kanal startet gerade erst, lass dich überraschen.</li><li><strong>So trittst du bei</strong></li><li>
</li><ol>
<li>Öffne auf dem Handy den Link 👉&nbsp;<a href="https://www.instagram.com/channel/KlZAo54WGEfCebJv/" rel="noopener" target="_blank">https://www.instagram.com/channel/KlZAo54WGEfCebJv/</a>&nbsp;oder scanne den QR-Code aus dem Bild.</li>
<li>Tippe auf <strong>Kanal beitreten</strong>.</li>
<li>Fertig, die Neuigkeiten kommen jetzt in deine Instagram-Nachrichten.</li></ol><li><em>Der Kanal funktioniert nur in der mobilen Instagram-App, am Computer kannst du ihn nicht öffnen.</em> Falls du uns noch nicht folgst, füge auch unser Profil <strong>@moto.go24</strong> hinzu.</li><li><p><strong>Warum haben wir ihn gegründet?</strong><br>
Wir wollen auch im Winter, wenn die Motorräder ruhen, mit euch allen in Kontakt bleiben. Der Kanal ist für alle, ob ihr regelmäßig oder gelegentlich mit uns fahrt oder eure erste Fahrt erst plant.</p>
<p>Wir freuen uns auf dich in unserer Crew! 🤘<br>Petra von MotoGo24</p></li></ul></div>'),
('cms_pages','c3356f4a-e608-4bca-b16d-dcee9dc6c101','title','2491987ce0dbd08d382dea38dda79b25',NULL,
'100% vertragliche Schadensdeckung: 0 Kč Selbstbeteiligung'),
('cms_pages','c3356f4a-e608-4bca-b16d-dcee9dc6c101','excerpt','63e66acc256ffa44408aa2653ef856a6',NULL,
'Beschädigst du das Motorrad durch eigenes Verschulden, zahlst du bei MotoGo24 0 Kč Selbstbeteiligung. Wann die Deckung gilt und was sie nicht abdeckt – Diebstahl, Ausrüstung, grobe AGB-Verstöße.'),
('cms_pages','c3356f4a-e608-4bca-b16d-dcee9dc6c101','content','cf99ac28a66dd0fa6fa6a69ef4e53200',NULL,
'<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Zuerst der unangenehme
Teil, über den man nicht gern spricht</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Eine Motorradmiete zu planen
macht Spaß. Den Vertrag zu unterschreiben weniger. Und die meisten bleiben dabei genau
an einer Stelle hängen: „Was, wenn ich das Motorrad kaputt mache?“</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Das ist eine absolut berechtigte
Frage. Schon ein banales Umkippen auf dem Parkplatz kann Kratzer am Tank,
einen abgebrochenen Hebel und zerschrammte Koffer bedeuten. Bei vielen Verleihen erfährst du dann, dass die Selbstbeteiligung
mindestens 10 % vom Wert des Bikes beträgt, mindestens so etwa 20 oder 30 Tausend Kronen. Dazu
die Kaution, die sie auf deiner Karte blockieren.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Genau dieses
Gefühl wollten wir aus der Miete verbannen. Die Kaution haben wir schon früher abgeschafft. Jetzt gehen wir einen
Schritt weiter.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Was ist die 100% vertragliche Schadensdeckung</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Einfach
gesagt: <strong>Wenn du während der Miete das Motorrad beschädigst und du selbst der Verursacher bist, zahlst du
keinen Schadenersatz. Deine Selbstbeteiligung beträgt 0 Kč und die Kosten trägt MotoGo24.</strong></p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Das betrifft
typische Situationen, die auch erfahrenen Fahrern passieren:</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• ein Verkehrsunfall, den du verschuldet hast,</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• ein Sturz bei niedriger Geschwindigkeit oder im Gelände,</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• Umkippen des Bikes auf dem Parkplatz oder beim Rangieren,</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• Schäden durch unvorsichtige Handhabung.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><br></p><p style="margin-bottom: 8.0pt; line-height: 115%">So etwas gehört einfach zum Leben mit dem Motorrad, und so sehen wir es auch.&nbsp;</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Und noch eine
Situation, die du kennen solltest: <strong>Wenn nicht du den Unfall verursachst</strong> – jemand anderes fährt
in dich hinein, jemand beschädigt das Bike absichtlich, ein Baum fällt bei
Sturm darauf – <span style="font-weight: bold;">haftest du ohnehin nicht für den Schaden. Dieser wird über die Haftpflichtversicherung
des Verursachers reguliert.</span></p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Unter welchen Bedingungen die Deckung
gilt</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Damit das
funktioniert, brauchen wir von dir vier Dinge. Das sind keine Fallen, das sind
Selbstverständlichkeiten:</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">1. <strong>Kein grober Verstoß gegen die Bedingungen. </strong>Also:
du fährst nicht unter Einfluss von Alkohol oder Drogen, hast einen gültigen Führerschein der entsprechenden Klasse, überlässt das Motorrad niemandem, der nicht im Vertrag steht, fährst keine Rennen oder Wettbewerbe und es liegt weder Vorsatz noch ein anderer grober Verstoß gegen Vertrag oder AGB vor.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">2. <strong>Du meldest es unverzüglich. </strong>Ruf uns an, sobald
es die Umstände erlauben. Wir haben eine SOS-Hotline, und in der MotoGo24-App schaffst du das mit ein paar
Tipps.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">3. <strong>Bei einem Unfall rufst du die Polizei. </strong>Die Polizei muss den Vorfall prüfen.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">4. <strong>Du hilfst bei der Aufklärung mit. </strong>Fotos, Unfallbericht,
Beschreibung der Situation. Mehr nicht.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Wenn du das
erfüllst, ist die Sache für dich erledigt.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Was die Deckung nicht umfasst –
wir sagen es offen</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Wir wollen nicht, dass
jemand eine Ausnahme erst entdeckt, wenn er vor dem demolierten Motorrad steht. Also ganz
offen:</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong>Diebstahl
ist nicht Teil der Deckung. </strong>Hier bleiben die Regeln unverändert: Wenn du das Bike ordnungsgemäß
sicherst (Lenkschloss verriegelt, Schlüssel abgezogen, öffentlicher beleuchteter Ort, über Nacht idealerweise bewachter Parkplatz oder Garage, Bremsscheibenschloss verwendet) und es trotzdem
verschwindet, zahlst du höchstens 30 000 Kč.&nbsp; Dass das Bike ordnungsgemäß gesichert war, musst du nachweisen. Wenn du die Sicherungsregeln verletzt (Schlüssel im Zündschloss, Lenkschloss nicht verriegelt, ohne Bremsscheibenschloss, Parken an unbeleuchtetem Ort), haftest du bis zum üblichen Marktwert des Motorrads.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong>Für die geliehene
Ausrüstung gelten eigene Regeln. </strong>Helm, Jacke, Handschuhe, Hose, Sturmhaube, Warnweste,
Verbandskasten, Fahrzeugschein – all das bekommst du von uns und es steht im Übergabeprotokoll.
Geht Ausrüstung verloren oder wird nicht zurückgegeben, bezahlst du sie in voller Höhe. Wird
sie über die normale Abnutzung hinaus beschädigt zurückgegeben, zahlst du die Reparatur oder die Wiederherstellung des
ursprünglichen Zustands. Normale Kratzer und Gebrauchsspuren vom Fahren interessieren uns natürlich nicht – wir reden
von einem kaputten Helm, einer zerrissenen Jacke oder einer fehlenden Hose.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong>Die Deckung
betrifft das Motorrad, nicht dich und deine Sachen. </strong>Es ist weder eine Krankenversicherung noch eine
Versicherung deiner eigenen Ausrüstung. Eigene Kombi, Helm, Handy im Rucksack –
dafür bist du selbst verantwortlich.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Warum wir es nicht
„Vollkaskoversicherung“ nennen</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Weil es
keine Versicherung ist und es unfair wäre, es so zu nennen. <strong>MotoGo24 ist kein Versicherer</strong>
und die vertragliche Schadensdeckung ist keine Versicherung im Sinne des Versicherungsgesetzes.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><span style="font-weight: bold;">Es ist eine vertragliche
Vereinbarung zwischen uns und dir, mit der wir freiwillig auf das Recht verzichten, von
dir Ersatz für Schäden am Motorrad zu verlangen.&nbsp;</span> Praktisch sieht das Ergebnis für dich <strong>besser</strong> aus. Bei einer klassischen Vollkaskoversicherung steht zwischen dir und dem Verleih noch ein Versicherer – und wenn der die Leistung kürzt oder ablehnt, bleibt die Differenz meist an dir hängen. Bei uns gibt es keine dritte Partei.&nbsp;</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Was tun, wenn etwas
passiert</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Speichere dir das
irgendwo ab, am besten im Handy:</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">1. <strong>Sorge für Sicherheit. </strong>Für dich, deinen Sozius, andere
Beteiligte. Das Motorrad kann warten!</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">2. <strong>Ruf 155 oder 112, wenn jemand verletzt ist.</strong></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">3. <strong>Ruf immer die Polizei </strong>(158, im Ausland die örtliche Polizei) – das ist Bedingung der vertraglichen Schadensdeckung.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">4. <strong>Fotografiere alles. </strong>Schäden, Position der Fahrzeuge, Umgebung,
Kennzeichen.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">5. <strong>Melde dich bei uns. </strong>Telefonisch oder über
SOS in der App. Wir führen dich durch den Rest.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Repariere nichts
auf eigene Faust und bewege das Bike ohne Absprache mit uns nicht weiter.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Warum wir das tun</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Weil wir
selbst Biker sind und eine Vorstellung davon haben, welche Sorgen dir durch den Kopf gehen, was dich beschäftigt und welche Services du dir wünschen würdest:</p><p style="margin-bottom: 8.0pt; line-height: 115%">Zum Beispiel Mieten ohne
Kaution. Ohne absurd harten Vertrag. Ohne Kleingedrucktes irgendwo in Zusätzen lesen zu müssen. Ohne dass dir während der ganzen Miete im Kopf herumgeht: „Hoffentlich kippe ich es nicht um, das würde ein Vermögen kosten“.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Beim Motorrad soll es
um das Fahrerlebnis gehen, nicht um Einschüchterung. Das Kalkulieren ist ab jetzt unsere Sorge. Zerbrich dir nicht den Kopf und plane lieber eine ordentliche Tour - damit sie sich lohnt!</p><p style="margin-bottom: 8.0pt; line-height: 115%">Also gute Fahrt und hoffentlich bis bald.</p><p style="margin-bottom: 8.0pt; line-height: 115%">Petra von MotoGo24</p>

<div style="border: none; border-bottom: solid #CCCCCC 1.0pt; padding: 0cm 0cm 6.0pt 0cm">

</div>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong><br></strong></p><p style="margin-bottom: 8.0pt; line-height: 115%"><strong>Willst du ein
Motorrad mieten? </strong>Die Buchung erledigst du online in ein paar Minuten, ohne Kaution, mit Schadensdeckung
inklusive. Schau in den&nbsp;<a href="https://www.motogo24.cz/katalog" rel="noopener" target="_blank">Motorradkatalog</a>&nbsp;oder lade dir die App
MotoGo24 herunter (Google Play für Android und App Store für iPhone).</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><em><span style="font-size: 9.5pt; line-height: 115%; color: #666666">Den vollständigen und verbindlichen Wortlaut der Bedingungen findest du in den Allgemeinen Geschäftsbedingungen und im Mietvertrag. Dieser
Artikel ist eine Zusammenfassung zur besseren Orientierung, kein Rechtsdokument.</span></em></p>'),
('cms_pages','b54a6520-e56c-4991-ad5a-062342018e82','title','ca9abdb2e73c201a9e74aa99da5442fc',NULL,
'Motorrad ohne Kaution? Bei MotoGo24 ja!'),
('cms_pages','b54a6520-e56c-4991-ad5a-062342018e82','excerpt','53d500fe76d85629db6d0fe134fb64ce',NULL,
'Anderswo hinterlegst du für ein großes Motorrad meist 20–30 Tausend Kč Kaution. Bei MotoGo24 nicht einmal beim ersten Mal. Wie das geht und was passiert, wenn du das Motorrad beschädigst.'),
('cms_pages','b54a6520-e56c-4991-ad5a-062342018e82','content','69e829cb9bcc4f83905b56676d911001',NULL,
'<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">In&nbsp;gewöhnlichen Motorradverleihen triffst du auf den&nbsp;Satz:</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><em><span style="font-size: 13.0pt; line-height: 141%; color: #1A1A1A">„20 000 Kč Kaution
bitte. Bekommst du nach Rückgabe des Motorrads zurück.“</span></em></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">(und dann kannst du noch beten, dass das auch stimmt)</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Laut unserer Auswertung der Preislisten von 17 tschechischen Verleihen (Oktober 2026) wird für große Motorräder eine rückzahlbare Kaution von 10–50 Tausend Kč hinterlegt, meistens 20–30 Tausend. Und dann gibt es Verleihe, die dir sagen, dass sie keine Kaution
verlangen — aber dann erfährst du so nebenbei, dass das <strong>erst ab der dritten Miete</strong> gilt.
Bei den ersten zwei musst du sie einfach zahlen. Pech gehabt.</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Aber dann gibt es noch uns – einen Familienverleih im&nbsp;Herzen der Vysočina.
Bei uns hörst du:</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><em><span style="font-size: 13.0pt; line-height: 141%; color: #1A1A1A">„Der Schlüssel steckt
im&nbsp;Zündschloss. Viel Spaß.“</span></em></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Sofort. Bei der ersten Miete. Ohne Ausnahme.</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Vielleicht fragst du dich jetzt – wie ist das überhaupt möglich?
Ganz einfach.</span></p>

<h2>Warum verlangen wir bei MotoGo24 keine Kaution?</h2>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Verleihe verlangen eine Kaution aus einem einzigen Grund — <strong>Angst</strong>.
Angst, dass der Kunde das Motorrad zerstört, stiehlt, nicht zurückbringt. Die Kaution ist ihre Sicherheit.
So halten sie dich in&nbsp;Schach. </span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Wir haben diese Angst nicht. Und nicht, weil wir naiv
wären. Sondern weil:</span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <strong><span style="color: #1A1A1A">Wir mit jedem Kunden
eine Beziehung auf gegenseitigem Vertrauen und Respekt aufbauen.</span></strong><span style="color: #1A1A1A">
Wenn wir dir den Schlüssel ohne Kaution geben, vertrauen wir darauf, dass du das Motorrad im selben Zustand zurückbringst.
Und du weißt, dass bei uns nirgends versteckte Gebühren auftauchen.</span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <strong><span style="color: #1A1A1A">Wir auf jeden
individuell eingehen.</span></strong><span style="color: #1A1A1A"> Wir sind keine Kette, bei der ein
Formular für alle passt. Wir lesen deine Nachricht, besprechen deine Pläne mit dir,
empfehlen ein passendes Bike und berücksichtigen deine Bedürfnisse.</span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <strong><span style="color: #1A1A1A">Vertrag und AGB beide
Seiten schützen.</span></strong><span style="color: #1A1A1A"> Kein Kleingedrucktes, keine
Überraschungen nach der Rückgabe. Alle wichtigen Firmendokumente stehen auf
unserer Website. Wir sind vollständig transparent, du weißt also genau, was du unterschreibst.</span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <strong><span style="color: #1A1A1A">Wir den Zustand des Motorrads
detailliert dokumentieren.</span></strong><span style="color: #1A1A1A"> Vor der Miete und bei der Rückgabe
fotografieren wir das Bike von allen Seiten. Der Zustand ist schwarz auf weiß festgehalten — kein Streit darüber,
ob der Kratzer schon da war oder nicht. Vor allem aber – wegen kleiner
Kratzer schikanieren wir bei uns niemanden.</span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <strong>Statistik. </strong><em>„Die überwältigende Mehrheit der Biker
sind faire Menschen, die Respekt vor dem Motorrad haben. Alle wegen ein paar
Ausnahmen zu bestrafen, ergibt keinen Sinn.“</em></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Wenn du also zum ersten Mal zu uns kommst, bekommst du das Motorrad <strong>zu
denselben Bedingungen wie Stammkunden</strong>. Kein „Du musst erst zwei Fahrten als
Beweis absolvieren, dass du in Ordnung bist“. Kein „30 000 Kaution und wir vertrauen dir“.</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><strong><span style="color: #1A1A1A">Wir vertrauen dir sofort. Aber nicht blind — wir vertrauen dir auf Basis
offener Kommunikation, eines klaren Vertrags und gegenseitigen Respekts.</span></strong></p>

<h2>Was das in der Praxis bedeutet</h2>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Beispiel - du willst ein Motorrad fürs Wochenende mieten:</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><strong><span style="color: #1A1A1A">Bei einem anderen Verleih:</span></strong></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <span style="color: #1A1A1A">Miete: 5 500 Kč</span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <span style="color: #1A1A1A">Kaution: 20 000 Kč auf der Karte
blockiert</span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <span style="color: #1A1A1A">Insgesamt ausgegeben: <strong>25 500 Kč</strong></span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <span style="color: #1A1A1A">Nach der Rückgabe: Du wartest bis zu 14–30
Tage, bis die Bank die Kaution freigibt</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><strong><span style="color: #1A1A1A">Bei uns:</span></strong></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <span style="color: #1A1A1A">Miete: 5 500 Kč</span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <span style="color: #1A1A1A">Kaution: 0 Kč</span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <span style="color: #1A1A1A">Insgesamt investiert: <span style="font-weight: bold;">5</span><strong>&nbsp;500 Kč</strong></span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <span style="color: #1A1A1A">Nach der Rückgabe: erledigt</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Und gib zu - wenn du an diesem Wochenende alle
Kosten eines Motorradausflugs in die Alpen bezahlen musst (Benzin, Maut, Unterkunft,
Essen…), dann macht der finanzielle Unterschied, über 20&nbsp;000 Kč mehr auf der Karte zu haben,
verdammt viel aus. </span></p>

<h2>Und wenn doch etwas passiert?</h2>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Wir haben klare Regeln für jede Situation — vom zerkratzten
Kunststoff bis zum echten Unfall. Die Abläufe sind im Voraus im Vertrag und in den AGB festgelegt,
nichts wird ad hoc erfunden. Du sprichst immer mit einem konkreten Menschen, nicht mit einem
Callcenter.</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Wie die 100% vertragliche Schadensdeckung mit 0 Kč Selbstbeteiligung funktioniert und was sie nicht abdeckt (Diebstahl, geliehene Ausrüstung), findest du im <a href="https://www.motogo24.cz/blog/zavadime-100-smluvni-kryti-skod">Artikel über die 100% vertragliche Schadensdeckung</a>. </span></p>

<h2>Warum die anderen es nicht so machen wie wir</h2>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Weil es mehr Arbeit macht.</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><strong><span style="color: #1A1A1A">Für die meisten Motorradverleihe ist die Kaution die viel einfachere
Lösung.</span></strong> <span style="font-weight: bold;">Wir bei&nbsp;MotoGo24 setzen aber nicht auf Abkürzungen, der Kunde steht bei
uns an 1. Stelle. Wir glauben <span style="color: #1A1A1A">an&nbsp;dich und an&nbsp;uns.</span></span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Und es funktioniert: Die Leute kommen wieder und empfehlen uns weiter.</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><em><span style="color: #1A1A1A">„Ohne Kaution zu vermieten ist keine Schwäche, es ist eine Revolution im&nbsp;Motorradverleih.“</span></em></p>

<h2>Und jetzt du!</h2>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Wenn du ein Motorrad ohne Stress und ohne unnötig blockiertes
Geld mieten willst, schau in unseren Katalog und wähle ein Bike nach deinem Geschmack. </span></p>

<p style="margin-top: 12.0pt; margin-right: 0cm; margin-bottom: 6.0pt; margin-left: 0cm"><a href="https://www.motogo24.cz/katalog" rel="noopener" target="_blank"><strong>🏍
Motorrad auswählen →</strong></a></p>'),
('cms_pages','30595eae-9ca4-4161-aec1-43d53ff0d953','title','530de83d94f024ae6de380064e05dd36',NULL,
'Kindermotorrad mieten: ab welchem Alter und wie anfangen'),
('cms_pages','30595eae-9ca4-4161-aec1-43d53ff0d953','excerpt','1b86b3d694413b1a3619cdd6a231d100',NULL,
'Ab welchem Alter aufs Motorrad, woran du erkennst, dass dein Kind bereit ist, und wo es fahren darf. Kindermotorräder ab 3–4 Jahren zu mieten in Mezná bei Pelhřimov.'),
('cms_pages','30595eae-9ca4-4161-aec1-43d53ff0d953','content','c6eab38736196f85568650618a950068',NULL,
'<section aria-labelledby="blog-content"><p>Auch&nbsp;wenn du noch nicht weißt, wohin es dein Kind eines Tages führt...</p><p>Manche Träume hört man, noch bevor ein Kind sie selbst benennen kann. Du liest sie aus den&nbsp;Augen, die jedes Mal aufleuchten, wenn ein Motorrad vorbeifährt. Sie klingen in den&nbsp;Fragen mit, die sich immer wiederholen. Du findest sie in&nbsp;Zeichnungen, auf denen Räder und&nbsp;Lenker auftauchen.</p><p>Vielleicht hast du zu Hause einen Jungen oder ein Mädchen, die von morgens bis abends von&nbsp;Motorrädern reden. Und&nbsp;vielleicht gehen dir dieselben Fragen durch den Kopf wie vielen anderen Eltern:</p><p><ul><li>Ist das sicher?</li><li>Vergeht das nicht wieder?</li><li>Lohnt es sich, darin zu investieren?</li></ul></p><p>Das sind völlig verständliche Bedenken. Und&nbsp;genau deshalb gibt es einen einfachen ersten Schritt, mit dem du den Kindertraum unterstützen kannst&nbsp; - ohne unnötiges Risiko und&nbsp;ohne große Ausgaben.</p><p><span style="font-size: 1.2em; font-weight: 700;">Ein Kindertraum muss nicht gleich eine große Investition bedeuten</span></p><p>Der Kauf des ersten Motorrads ist keine billige Angelegenheit. Preis der Maschine, komplette Ausrüstung, Servicekosten, Lagerung…und dabei kann niemand sagen, ob das Interesse einen Monat, ein Jahr oder ein Leben lang anhält.</p></section><section aria-labelledby="blog-content2"><h2><span style="font-size: 14px; font-weight: normal; text-decoration-line: underline;">Ein Motorrad zu mieten gibt Eltern Freiheit:</span></h2><p><ul><li>Unverbindlich ausprobieren, ob das Kind wirklich Spaß am Fahren hat.</li><li>Das Familienbudget nicht mehr belasten als nötig.</li><li>Keine Maschine zu Hause lagern, die nach einem halben Jahr verstaubt.</li></ul></p><p>Das Kind kann das Motorrad anfassen, eine Runde fahren, die Freude am&nbsp;Fahren erleben – und&nbsp;erst dann entscheiden, wie es weitergeht.&nbsp;Wenn ein Kind ausprobieren darf, muss es keine Angst haben.&nbsp;Ein gemietetes Motorrad schafft einen sicheren Raum zum Entdecken.</p><p>Ohne Druck.</p><p>Ohne Erwartungen.</p><p>Ohne Zwang wie: „Wenn wir es schon gekauft haben, musst du doch fahren!“</p><p>Das Kind merkt selbst, ob es weitermachen will. Und du bekommst die Gewissheit, dass mögliche nächste Schritte sinnvoll sind.</p><h3>Beim ersten Motorrad geht es nicht nur ums&nbsp;Fahren</h3><p>Für viele Kinder ist die erste Fahrt viel mehr als Spaß.</p><p>Es ist Bewegung.</p><p>Es ist Sport.</p><p>Es ist ein Abenteuer.</p><p><span style="text-decoration-line: underline;">Beim Fahren lernen Kinder ganz natürlich:</span></p><p><ul><li><span style="font-weight: bold;">Konzentration;</span></li><li><span style="font-weight: bold;">Respekt vor&nbsp;Regeln und&nbsp;Anweisungen;</span></li><li><span style="font-weight: bold;">Verantwortung;</span></li><li><span style="font-weight: bold;">die eigenen Grenzen wahrzunehmen;</span></li><li><span style="font-weight: bold;">mit&nbsp;Gleichgewicht und&nbsp;Balance umzugehen.</span></li></ul></p><p>Außerdem <span style="font-weight: bold;">verbringen sie aktiv Zeit draußen, bewegen sich, setzen den ganzen Körper ein und&nbsp;entwickeln ein gesundes Verhältnis zur&nbsp;Bewegung.</span></p><p>Es geht nicht nur darum, „am Gas zu drehen“. Es geht um&nbsp;<span style="font-weight: bold;">die Koordination von Händen und&nbsp;Füßen, die Arbeit mit dem&nbsp;Schwerpunkt, die Reaktion auf das Gelände und&nbsp;die Fähigkeit, die Umgebung wahrzunehmen und&nbsp;richtig vorauszusehen.</span></p><p>Durch das Fahren <span style="font-weight: bold;">gewinnen sie außerdem Selbstvertrauen. Die Freude darüber, etwas geschafft zu haben</span>. Und&nbsp;das Gefühl, dass die Eltern ihnen vertrauen und&nbsp;sie unterstützen.</p><p><span style="font-weight: bold;">All das sind Erfahrungen, die Kindern nützen, egal ob sie bei den&nbsp;Motorrädern bleiben oder nicht.</span></p><p><span style="font-size: 1.2em; font-weight: 700;">Die Eltern müssen keine Biker sein</span></p><p>Vielleicht wirst du selbst nie Motorrad fahren. Vielleicht verstehst du gar nichts von Motorrädern. Das macht überhaupt nichts.</p><p>Einen Kindertraum zu unterstützen heißt nicht, dass du Motorentypen oder alle Marken kennen musst. Es reicht, dem Kind die Chance geben zu wollen, etwas Neues auszuprobieren. Um alles andere kümmern wir uns.</p><p><span style="font-size: 1.2em; font-weight: 700;">Bei&nbsp;uns können Kinder ihren Traum sicher ausprobieren</span></p><p>Im&nbsp;Motorradverleih MotoGo24 kannst du Kindermotorräder für erste Erfahrungen und&nbsp;die weitere Entwicklung mieten.&nbsp;<strong>Wir beraten dich bei der&nbsp;Auswahl, erklären die Bedienung, suchen die Schutzausrüstung aus und empfehlen geeignete Orte zum Fahren.</strong></p><p>Mit Kindermotorrädern darf nur in&nbsp;einem abgeschlossenen, sicheren Bereich abseits von Straßen, Wegen und&nbsp;Gehwegen gefahren werden, immer unter Aufsicht eines Erwachsenen und&nbsp;mit Schutzausrüstung (Helm, Handschuhe, Motorradhose und&nbsp;feste Schuhe); Mieter ist immer der gesetzliche Vertreter ab 18 Jahren. In&nbsp;Mezná bei&nbsp;Pelhřimov vermieten wir die Yamaha PW 50 (ab 3–4 Jahren), die KTM SX 50 Replica (ab 5–6 Jahren) und&nbsp;die Husqvarna TC 65 (9–12 Jahre).</p><p>Unser Ziel ist nicht, dass aus&nbsp;jedem Kind ein Rennfahrer wird. Unser Ziel ist, dass Kinder sicher ausprobieren können, was sie reizt.</p><p><span style="font-size: 1.2em; font-weight: 700;">Wann ist ein Kind bereit für das erste Motorrad? Gibt es ein ideales Alter?</span></p><p>Es gibt keine universelle Zahl, die für alle Kinder gilt. Im Allgemeinen beginnen die ersten Erfahrungen mit&nbsp;kleinen Kindermotorrädern aber ungefähr:</p><p><ul><li>frühestens ab 3–4 Jahren;</li><li>idealerweise ab 5–6 Jahren.&nbsp;</li></ul></p><p><span style="font-weight: bold;">Wichtiger als das Alter ist die gesamte Reife des Kindes – geistig wie körperlich.</span></p><p><span style="text-decoration-line: underline;">Idealerweise sollte das Kind:</span></p><ul><li>gut Fahrrad fahren können (Gleichgewicht halten und&nbsp;Bewegungen koordinieren);</li><li>einfache Anweisungen und&nbsp;Regeln verstehen;</li><li>den Erwachsenen respektieren, der es anleitet und&nbsp;beaufsichtigt;</li><li>sich eine Weile konzentrieren können;</li><li>verstehen, dass Schutzausrüstung für seine Sicherheit nötig ist.</li></ul><p><span style="font-size: 1.2em; font-weight: 700;">Zum Schluss</span></p><p>Große Dinge beginnen oft unscheinbar.</p><p>Mit einer Fahrt. Mit einem Versuch.</p><p><strong>Wenn du den Traum deines kleinen Bikers oder deiner kleinen Bikerin unterstützen möchtest, helfen wir dir gern dabei.</strong></p><p>Melde dich bei uns und&nbsp;gemeinsam wählen wir ein Motorrad, das zu den&nbsp;Fähigkeiten und&nbsp;Voraussetzungen des Kindes passt.</p><p>Wir freuen uns auf dich!</p><p>Petra von MotoGo24</p></section>'),
('cms_pages','8c5abd0b-e08c-4ec3-b8e9-312534d58bf7','title','d6f2dd65bb29c243f57fa8129bf6b8a8',NULL,
'7 Weihnachtsgeschenk-Tipps für Biker, die es auch noch in letzter Minute gibt'),
('cms_pages','8c5abd0b-e08c-4ec3-b8e9-312534d58bf7','excerpt','a8d5fb15b366b7f4b027d8bd3c970614',NULL,
'Suchst du ein originelles Weihnachtsgeschenk für einen Biker oder eine Bikerin? Ich habe sieben praktische und erlebnisreiche Tipps ausgewählt, die Zweiradfans aller Generationen Freude machen. Und das Beste daran? Du bekommst sie sogar noch am Heiligabend unter den Christbaum.'),
('cms_pages','8c5abd0b-e08c-4ec3-b8e9-312534d58bf7','content','8292b7cc87b6a1bc4f92de9ec4db526b',NULL,
'<h1><br></h1><p>Ein Weihnachtsgeschenk für Biker auszusuchen ist meiner Meinung nach eine eigene Disziplin. Den Helm will er selbst anprobieren, bei Motorradbekleidung hat er oft ganz konkrete Vorstellungen, und wenn du etwas direkt für das Motorrad kaufen willst, kannst du dich leicht in der Welt technischer Daten, Marken und Modellreihen verlieren.</p><p>Deshalb habe ich für dich sieben Weihnachtsgeschenk-Tipps ausgewählt, die mich persönlich angesprochen haben, einige habe ich sogar selbst ausprobiert, und für deren Auswahl du keine tiefen Motorradkenntnisse brauchst.</p><p>Außerdem habe ich darauf geachtet, dass die Geschenke möglichst universell sind. Es spielt also keine Rolle, ob du ein Geschenk für eine zwanzigjährige Bikerin, einen vierzigjährigen Fan von Reisemotorrädern oder den Opa suchst, der bis heute liebevoll an sein erstes Moped zurückdenkt.</p><p>Alle meine Tipps haben noch einen großen Vorteil, den du besonders schätzt, wenn du Weihnachtsgeschenke auf den letzten Drücker kaufst. Ob als E-Ticket, Gutschein oder selbst gebasteltes Geschenkzertifikat – du bekommst sie sogar noch am Heiligabend unter den Christbaum. Ohne nervöses Warten auf den Kurier und ohne Gerenne durch überfüllte Geschäfte...</p><h2>1. Abo einer Motorradzeitschrift</h2><p>Obwohl wir heute fast alles im Internet finden, haben klassische gedruckte Zeitschriften immer noch ihren Reiz. Besonders an langen Winterabenden, wenn das Motorrad in der Garage ruht und bis zum Saisonstart noch einige Monate fehlen.</p><p>Tests neuer Motorräder, Reisereportagen, Interviews, technische Details oder Inspiration für den nächsten Motorradurlaub. Was kann man sich während der winterlichen Motorradpause mehr wünschen?</p><p>Am Abo gefällt mir vor allem, dass es dem Beschenkten nicht nur am Heiligabend Freude macht, sondern immer wieder das ganze Jahr über.</p><p>Einen Blick wert sind zum Beispiel die Zeitschrift <span style="font-weight: bold;">Motorbike</span> oder <span style="font-weight: bold;">MotoRoute</span>, die sich vor allem dem Motorradreisen widmet. Ein Jahresabo von MotoRoute mit sechs Ausgaben bekommst du für 499 Kč.</p><p>Beide Zeitschriften bieten auch einen Geschenkgutschein oder ein Zertifikat an. Wenn die Zustellung nicht mehr rechtzeitig klappt, kannst du einfach selbst eines basteln.</p><p><strong>Wo erhältlich:</strong> <a href="https://www.motorbike-czech.cz/predplatne/" rel="noopener" target="_blank">Motorbike</a> oder <a href="https://www.motoroute.cz/casopis/predplatne" rel="noopener" target="_blank">MotoRoute</a>.&nbsp;</p><h2>2. Motokeška oder Wenn aus der Ausfahrt ein Abenteuer wird</h2><p>Als ich auf das tschechische Projekt <span style="font-weight: bold;">Motokeška</span> gestoßen bin, hat mich vor allem die Idee angesprochen – die Leidenschaft fürs Motorrad mit dem Entdecken neuer Orte, Abenteuer und ein bisschen Wettbewerb zu verbinden.</p><p>Wenn du das klassische Geocaching kennst, also die Suche nach versteckten Caches, stell dir etwas Ähnliches vor, nur in der Motorradversion.</p><p>Motokeška bietet mehr als 3 500 Kilometer Motorradrouten durch ganz Tschechien, auf denen die Fahrer QR-Caches suchen, verschiedene Aufgaben lösen, Quizfragen beantworten und Punkte sammeln. Zum Projekt gehören auch Gewinnspiele mit interessanten Preisen. Es gibt Straßen- und Offroad-Routen.</p><p>Mir gefällt daran vor allem, dass man einen weiteren Grund bekommt, aufs Motorrad zu steigen und Orte zu entdecken, an denen man sonst vielleicht achtlos vorbeigefahren wäre. Geben wir es zu, jeder hat seine Lieblingsstrecken und vergisst manchmal ein bisschen, neue zu entdecken.</p><p>Wenn dich die Idee genauso angesprochen hat wie mich, hast du die Wahl zwischen zwei Varianten von Geschenkgutscheinen:</p><ul><li><p>Eine Motorradroute nach eigener Wahl – 500 Kč.</p></li><li><p>Zugang zu allen Routen für 12 Monate – 2 500 Kč.</p></li></ul><p>Du musst dich nirgends registrieren, und wenige Minuten nach der Zahlung bekommst du per E-Mail einen schön gestalteten Geschenkgutschein, auf dem du nur noch den Namen des Beschenkten und eventuell eine persönliche Widmung ergänzt und ihn ausdruckst.</p><p>Für mich ist das wirklich ein originelles Geschenk, mit dem du nicht nur eine Ausfahrt verschenkst, sondern ruhig ein ganzes Jahr voller Motorradabenteuer. Und wer weiß, vielleicht lernt der Beschenkte dabei auch neue Freunde kennen.</p><p><strong>Wo erhältlich:</strong> <a href="https://motokeska.cz/darek" rel="noopener" target="_blank">motokeska.cz/darek</a></p><h2>3. Geschenkgutschein für eine Motorradmiete bei MotoGo24</h2><p>Dass ein Biker ein eigenes Motorrad zu Hause hat, heißt noch lange nicht, dass er nicht Lust auf ein anderes hätte. Ich wage sogar zu behaupten, dass er eine Liste mit vielleicht Dutzenden Maschinen im Kopf hat, die er irgendwann ausprobieren möchte.</p><p>Vielleicht reizt ihn eine Reiseenduro, vielleicht ein richtig temperamentvolles Naked Bike, ein gemütlicher Cruiser, oder er möchte einfach etwas ganz anderes ausprobieren als das, was er sonst fährt.</p><p>Und genau deshalb durfte unter den Weihnachtstipps der Geschenkgutschein unseres Motorradverleihs <span style="font-weight: bold;">MotoGo24 nicht fehlen.</span></p><p>Den Wert des Gutscheins bestimmst du nach deinem Budget, und zwar schon ab 100 Kč. Der Beschenkte wählt dann Motorrad und Termin nach seinen Wünschen und hat ganze drei Jahre Zeit, den Gutschein einzulösen. Außerdem muss er keine Kaution hinterlegen und die Fahrerausrüstung ist im Mietpreis enthalten.</p><p>Ich persönlich mag Erlebnisgeschenke sehr. Sie nehmen keinen Platz im Schrank weg, man kann sich lange darauf freuen und die Erinnerungen daran bleiben oft viel länger als die Freude an einem Gegenstand.</p><p>Und wenn du zu den echten Weihnachts-Spätzündern gehörst: Der elektronische Gutschein kommt sofort nach der Zahlung per E-Mail. Auch noch am Heiligabend.</p><p>Und Hand aufs Herz, wie viele Motorräder hätte der durchschnittliche Biker in der Garage, wenn ihn Geld und Platz nicht einschränken würden?</p><p><strong>Wo erhältlich:</strong> <a href="https://www.motogo24.cz/poukazy" rel="noopener" target="_blank">Geschenkgutscheine MotoGo24</a></p><h2>4. BikeAngel – ein Geschenk, das auch die Angehörigen des Bikers schätzen</h2><p>Dieser Tipp hat mich aus einem etwas anderen Grund angesprochen. Es geht nämlich nicht nur um die Freude am Geschenk, sondern auch um Sicherheit.</p><p><span style="font-weight: bold;">BikeAngel </span>bietet ein smartes GPS-Gerät für Motorräder an, das nicht nur beim Schutz des Motorrads selbst hilft, sondern auch bei der Sicherheit des Fahrers.</p><p>Es kann die Position des Motorrads verfolgen, Ausfahrten aufzeichnen, vor unbefugter Manipulation warnen und einen eventuellen Sturz oder Unfall erkennen.</p><p>Gerade die letzte Funktion finde ich besonders interessant. Wenn bei dir zu Hause ein Biker lebt, der gern allein lange Touren macht, kennst du vielleicht das Gefühl, wenn er sich länger nicht meldet und dir schon die verschiedensten Szenarien durch den Kopf gehen.</p><p>Wird ein Sturz oder Unfall erkannt, kann das System eine Benachrichtigung samt GPS-Position an eine vorab gewählte Vertrauensperson senden.</p><p>Für mich ist das eines jener Geschenke, bei denen man sich wünscht, manche Funktionen nie nutzen zu müssen, aber zugleich froh ist, sie zu haben.</p><p>Und wenn die Lieferung des Geräts nicht mehr rechtzeitig klappt, kannst du es bestellen und ein eigenes Geschenkzertifikat unter den Christbaum legen. Das Gerät kommt später, die Freude über das Geschenk kann aber schon am Heiligabend da sein.</p><p><strong>Mehr Informationen:</strong> <a href="https://bikeangel.eu/gps-lokator-na-motorku/" rel="noopener" target="_blank">BikeAngel – GPS-Tracker fürs Motorrad</a></p><h2>5. Geschenkgutschein von MotoZem</h2><p>Ich gebe zu, ohne die konkreten Wünsche des Beschenkten zu kennen, würde ich mich nicht so recht an die Auswahl von Motorradausrüstung wagen.</p><p>Die richtige Größe, Material, Schnitt, Marke, Sicherheitsmerkmale oder einfach der persönliche Geschmack. All das spielt bei Motorradbekleidung und Zubehör eine ziemlich wichtige Rolle.</p><p>Deshalb finde ich es viel praktischer, einen Gutschein für ein Geschäft zu verschenken, in dem sich der Biker genau das aussucht, was er braucht oder worauf er schon länger ein Auge geworfen hat.</p><p>So bietet zum Beispiel <span style="font-weight: bold;">MotoZem</span> elektronische Geschenkgutscheine auch in einer speziellen Weihnachtsausführung an, und zwar im Wert von 500, 1 000, 2 000, 5 000 und 10 000 Kč. Die Gutscheine sind ein Jahr ab Kauf gültig und können im E-Shop und in den Filialgeschäften eingelöst werden.</p><p>Der elektronische Gutschein kommt wenige Minuten nach der Bestellung per E-Mail und wird nach Zahlungseingang aktiviert.</p><p>Vielleicht ist das auf den ersten Blick nicht das originellste Geschenk der Welt, aber ich finde es immer noch besser, Auswahlmöglichkeit zu verschenken als etwas, das am Ende im Schrank liegen bleibt.</p><p>Und wer weiß, vielleicht trägst du mit deinem Geschenk zum Traumhelm oder zur Ausrüstung für die nächste Motorradexpedition bei.</p><p><strong>Wo erhältlich:</strong> <a href="https://www.motozem.cz/vanocni-elektronicky-darkovy-poukaz-motozem/" rel="noopener" target="_blank">Elektronischer Weihnachts-Geschenkgutschein von MotoZem</a></p><h2>6. Tickets für das Theaterstück Fichtl</h2><p>Motorräder und Theater? Vielleicht eine etwas ungewöhnliche Kombination, aber gerade diesen Tipp kann ich dir aus eigener Erfahrung empfehlen.</p><p>Ich konnte nämlich selbst dem Theaterstück Fichtl mit Pavel Liška und Michal Isteník nicht widerstehen und bin diesen Juni dafür nach Kamenice nad Lipou gefahren, wo es unter freiem Himmel im Hof der örtlichen Brauerei aufgeführt wurde.</p><p>Die Atmosphäre war großartig, die schauspielerische Leistung hervorragend, aber am meisten begeistert hat mich, wie selbstverständlich die Schauspieler das Publikum einbezogen, schlagfertig auf alle möglichen Reize aus der Umgebung reagierten und in unerwarteten Situationen improvisierten. In dem Moment wusste man eigentlich gar nicht, wo das Drehbuch endet und die Improvisation beginnt.&nbsp;</p><p>Die Geschichte selbst führt dich in die achtziger Jahre, in die Zeit des Erwachsenwerdens, der ersten Lieben, der Mopeds und der Sehnsucht nach Freiheit in einer Zeit, die ihr nicht gerade wohlgesonnen war.</p><p>Ich glaube übrigens nicht, dass man unbedingt Biker sein oder die Zeit erlebt haben muss, in der man ganz selbstverständlich Moped fuhr, um das Stück zu genießen.</p><p>Wenn du also ein etwas ungewöhnliches Erlebnisgeschenk suchst, sind <span style="font-weight: bold;">Tickets für Fichtl </span>für mich eindeutig eine tolle Wahl. Und ich würde gleich zwei besorgen. Es wäre nämlich schade, sich so ein Erlebnis entgehen zu lassen.</p><p>Das Stück wird auch 2027 gespielt. Ich empfehle nur, mit dem Kauf nicht zu lange zu warten, denn manche Termine sind lange im Voraus ausverkauft.</p><p><strong>Mehr Informationen und aktuelle Termine:</strong> <a href="https://divadlobolkapolivky.cz/program/" rel="noopener" target="_blank">Divadlo Bolka Polívky (Theater)</a></p><h2>7. Tickets für die größte Motorradmesse in Tschechien</h2><p>Wenn sich die meisten Biker in etwas einig sind, dann wohl darin, dass der Winter viel zu lang ist. Warum ihnen also das Warten auf den Frühling nicht ein wenig verkürzen?</p><p>Vom 4. bis 7. März 2027 findet auf dem Messegelände PVA EXPO PRAHA in Letňany bereits die 25. Ausgabe der Messe MOTOCYKL PRAHA statt, laut Veranstalter die größte tschechische Ausstellung von Motorrädern, Quads und Zubehör.</p><p>Freuen kannst du dich auf neue Motorradmodelle, Motorradausrüstung, einzigartige Bikes und Umbauten, Oldtimer, Persönlichkeiten aus dem Motorsport, Weltenbummler und ein interessantes Rahmenprogramm.</p><p>An diesem Geschenk gefällt mir vor allem das Timing. Nach einigen langen Wintermonaten, wenn die meisten Biker schon ungeduldig nach den ersten wärmeren Tagen Ausschau halten, ist so eine Messe ein angenehmer Vorgeschmack auf die kommende Saison.</p><p>Außerdem muss dich dieses Geschenk keine schwindelerregende Summe kosten. Ein normales Ticket bekommst du im Online-Vorverkauf für 400 Kč, und es kommt elektronisch per E-Mail.</p><p>Ich würde nur mit einem kleinen Risiko rechnen. Aus dem ursprünglich unscheinbaren Weihnachtsgeschenk für vierhundert Kronen kann am Ende eine etwas teurere Angelegenheit werden. Besonders, wenn sich der Beschenkte auf der Messe ein neues Motorrad ausguckt…</p><p><strong>Wo erhältlich:</strong> <a href="https://motocykl-praha.cz/vstupenky/" rel="noopener" target="_blank">MOTOCYKL PRAHA 2027 – Tickets</a></p><h2>Auch ein kleiner Umschlag kann ein großes Abenteuer enthalten</h2><p>Ich persönlich habe immer lieber Geschenke, die sich mit der Zeit in Erinnerungen verwandeln. Sie müssen nicht unbedingt teuer oder groß sein. Es reicht, wenn sie Freude machen und man sich dank ihnen auf etwas freuen kann.</p><p>Ich hoffe, ich habe dich wenigstens ein bisschen inspiriert und dir bei der diesjährigen Auswahl der Weihnachtsgeschenke geholfen.</p><p>Und wenn du beim Lesen dieses Artikels merkst, dass eines dieser Geschenke auch dir Freude machen würde, leite den Artikel ruhig unauffällig an deinen Weihnachtsmann weiter. Manchmal braucht er nämlich einen kleinen Wink.</p><p>Schöne und entspannte Weihnachten, einen möglichst kurzen Winter und viele glückliche Kilometer in der kommenden Motorradsaison wünscht dir Petra von MotoGo24.</p><p><em>Preise und Bedingungen der einzelnen Angebote sind auf dem Stand vom 8. Dezember 2026.</em></p>'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','name','8baff580d2d461cbab58c4649364e5cf',NULL,
'Hoodie Premium'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','description','f7d937030e74b5063e4c46d6853588b4',NULL,
'Premium-Kapuzenjacke mit Reißverschluss. Fleecefutter für maximalen Komfort. Gesticktes MotoGo24-Logo auf der Brust.'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','color','6dc27975e5c31e20ad64cfb7cee29019',NULL,
'Schwarz'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','material','9d4a09af477faa57855aed2360990ac3',NULL,
'80% Baumwolle · 20% Polyester · Fleece'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','name','1569bd328c536de30a9821f950f5a9a7',NULL,
'T-Shirt Ride Hard'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','description','a53c4f741fdc8015d81d3e4f27da661e',NULL,
'Premium-T-Shirt aus der limitierten Edition Ride Hard. Weiches Material, moderner Schnitt. Großer MotoGo24-Ride-Hard-Aufdruck auf dem Rücken.'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','color','386359d9e910e211dab2e4d10ceacbd1',NULL,
'Grün'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','material','6cda2fd893962ba923eca2251ea6f591',NULL,
'100% Baumwolle · Premium 200g/m²'),
('cms_variables','web.jak_pujcit_cena.outro.body1','value','1d7ad4fd18aa190534a07a58c314ede0','d9193899ffa6336e835a3a13bc38f955',
'Was im Mietpreis enthalten ist, <strong>bekommst du wirklich</strong>: Für die Fahrerausrüstung, die Übernahme am Abend oder am Wochenende und die vertragliche Schadensdeckung zahlst du nichts extra. Den Preis der Extras (Ausrüstung für den Sozius, Stiefel, Zustellung) siehst du in der Buchung <strong>im Voraus</strong>, sodass dich bei der Rückgabe nichts überrascht.'),
('cms_variables','web.jak_pujcit_cena.outro.body2','value','549a994fad256cfd2c7ffdc22cac1e34','f8d5920ceb212e1f0f56cc03f0dd6297',
'<strong>Keine Kaution – stattdessen ein fairer Vertrag.</strong> Anderswo hinterlegst du für ein großes Motorrad meist eine rückzahlbare Kaution von 20 000–30 000 Kč. Bei uns blockieren wir nichts auf deiner Karte und wollen auch kein Bargeld: Wir setzen auf einen verständlichen Mietvertrag und die persönliche Betreuung eines Familienverleihs. Wenn während der Fahrt etwas passiert, ruf uns an und wir kümmern uns sofort darum.'),
('cms_variables','web.jak_pujcit_cena.gear.basic.note2','value','cb294769c08a51b74b05e9f14d3f9b58','5efae12043dc8c9526cc0a24ca87ab51',
'Ausgewählte Motorräder haben Koffer – du findest sie in den Motorraddetails im Katalog – und du zahlst nichts dafür. Zu jeder Miete bekommst du außerdem Bremsscheibenschloss, Warnweste, Verbandskasten und Handyhalterung. In Mezná leihen wir dir zu einem Motorrad ohne Koffer kostenlos einen Tankrucksack und je nach Verfügbarkeit auch Regenkombis oder ein Gepäcknetz; an der Selbstbedienungsfiliale in Velké Němčice verleihen wir keine Zusatzausrüstung.'),
('cms_variables','web.jak_pujcit_dokumenty.midcta.text','value','f1afac5d53d0d42b88db9448786e5573','3119a855e885c056d992609c4dbf9104',
'Wähle ein Motorrad und buche online.'),
('cms_variables','web.jak_pujcit_dokumenty.payments.rows.3.1','value','06fa7b57a0ee190d6463e5da0f539cfb','7b1b020d59ffa51e4caa52c717f7055c',
'Laut Preisliste für die Zustellung.&nbsp;'),
('cms_variables','web.jak_pujcit_dokumenty.required_docs.items.1','value','0a2c3a4f689482ee21829568993d4d71','d86a5a57b1e456d7d17b5d45ba1e4ad6',
'<strong>- Führerschein</strong>&nbsp;der passenden Klasse (A, A2 oder A1/B je nach Motorrad),'),
('cms_variables','web.jak_pujcit_postup.process.steps.5.text','value','90e25d135ebe5415e07838b583230445','e05d0e7124c06dcc722103d35ee14c6b',
'Wähle, wo und wann du das Motorrad zurückgibst – in der Filiale oder, bei Motorrädern aus Mezná, auch an einer anderen Adresse in Tschechien. In Velké Němčice wählst du keine Rückgabezeit: Du gibst das Motorrad am letzten Tag jederzeit bis 24:00 zurück.'),
('cms_variables','web.jak_pujcit_vraceni_jinde.issues.items.1','value','9d74e50191ae64d965694574263e04cb','9b9fda014ad8b0efae44c6f311b73592',
'- die Ausrüstung ist über die normale Abnutzung hinaus beschädigt,'),
('cms_variables','web.jak_pujcit_vraceni_pujcovna.intro','value','9497b043b2a3a250a81aea863b6fb7e9','da89525f6bd79838a1ccab796f8fd325',
'Du gibst das Motorrad in der Filiale zurück, in der du es gemietet hast, jederzeit am letzten Miettag bis 24:00. Tanken musst du nicht – nur die Reserveleuchte sollte nicht leuchten. In Mezná bei Pelhřimov musst du es auch nicht waschen; in Velké Němčice bei Brno stellst du es gewaschen in die Box und die Ausrüstung in die Garderobe zurück – mithilfe der Codes aus der App.'),
('cms_variables','web.jak_pujcit_vyzvednuti.cta.text2','value','f1afac5d53d0d42b88db9448786e5573','0180a15220f8a91d3ecc68bb1551d47f',
'Wähle ein Motorrad und buche online.'),
('cms_variables','web.jak_pujcit_vyzvednuti.bring.items.2','value','0972bb8381f35e96b8591461322094b4','59c8531746398ade331390294fd01909',
'- eigene Ausrüstung – Helm, Jacke, Hose, Handschuhe (falls du sie nicht bei uns reserviert hast)'),
('cms_variables','web.katalog_detail.outro.body2','value','4d89b38b8aa347440e8af0c0aa4fd8ee','42b00176c8c16198ac60856bff689b2c',
'<span style="font-weight: 700;">Mit den Straßenmotorrädern kannst du bedenkenlos ins Ausland fahren – auch außerhalb der EU! </span>Du musst nur den Geltungsbereich der Grünen Karte beachten. Kindermotorräder sind nur für das Fahren auf abgeschlossenem Gelände abseits öffentlicher Straßen und unter Aufsicht eines Erwachsenen bestimmt.<span style="font-weight: 700;"> Auch die gefahrenen Kilometer begrenzen wir nicht, </span>du musst also keine Angst vor Aufpreisen für überschrittene Limits haben - bei uns gibt es keine.&nbsp;<div>Solltest du unterwegs auf irgendein Problem stoßen, kontaktiere uns einfach. <span style="font-weight: 700;">Für unsere Kunden sind wir telefonisch 24/7 erreichbar.&nbsp;</span></div>'),
('cms_variables','web.katalog.outro.body2','value','c177163f50f701550d9b16ff697d303c','4bf8be4ae55bda71e0bc81a08f0181f3',
'Bei jedem Motorrad unserer Flotte findest du im Detail die vollständigen technischen Daten, Fotos und die Preisliste nach Tagen. Gemietet wird <strong>ohne Kaution</strong>, die Fahrerausrüstung (Helm, Sturmhaube, Jacke, Hose, Handschuhe) ist <strong>im Mietpreis enthalten</strong> und die Abholung kannst du für jede Zeit vereinbaren, die dir gerade passt, dank&nbsp;<strong>Rund-um-die-Uhr-Betrieb für Abholung und Rückgabe</strong>. Wenn du bei der Auswahl unsicher bist, melde dich — wir beraten dich gern.'),
('cms_variables','web.katalog.intro','value','ddc90db2f68abf8f575599a482bee24a','41b380759ba7150a877ffb3c86854ab1',
'Wähle aus unserem Angebot an <strong>Reise-, Naked-, Supermoto- und Kindermotorrädern, Choppern und Rollern</strong>. Filtern kannst du nach Kategorie, Führerschein, Leistung, Preis und weiteren Merkmalen.'),
('cms_variables','web.kontakt.seo.description','value','59d000a63b67525b52ba1e80973069e3','eb08f471299426ab77f89e9683e3717e',
'Motogo24 ist ein Motorradverleih der neuen Generation. Wir sitzen in Mezná bei Pelhřimov, haben rund um die Uhr geöffnet und vermieten ohne Kaution, mit kompletter Fahrerausrüstung inklusive.'),
('cms_variables','web.layout.footer.aboutText','value','5978a27ccc665629c8390e6ef6ee504e','5c2fa6a0bf575a0cea398d693dc85cf5',
'MotoGo24 – Motorradverleih mit zwei Filialen: eine mit Personal in <strong>Mezná bei Pelhřimov</strong> und eine Selbstbedienungsfiliale in <strong>Velké Němčice bei Brno</strong>. Wir vermieten ohne Kaution, mit Fahrerausrüstung inklusive und Online-Buchung.'),
('cms_variables','web.pujcovna.benefits.items.2.text','value','34cf385ba6386e146cb2e38b9f6e4cd8','8ef99d72ce7f36e9c32b5ab53e9a9800',
'Helm, Jacke, Hose und Handschuhe'),
('cms_variables','web.pujcovna.process.steps.3.text','value','ddbc439e1a96a6dea98b5a1f105c5f63','2438a3b4d4b3e590a22e71a92282bae3',
'Bezahle einfach online über das Zahlungsportal.'),
('cms_variables','web.pujcovna.process.steps.4.title','value','37ebbf347c196efc17c30bfdd3e419e6','884d4416677a896fdc10d9f3c4019c9e',
'5. Übernimm das Motorrad'),
('cms_variables','web.pujcovna.process.steps.7.text','value','f9e1cd5a69ec0304402b90e5397ae09c','6840f9827564a80636b4e5edbc486eed',
'Nach jeder der ersten drei abgeschlossenen Mieten schicken wir dir automatisch einen Rabattcode für die nächste Buchung.'),
('cms_variables','web.eshop.outro.body1','value','e6cb2ab25a5f3009d16c63f924053189','6f9ca1ea64b09c0a94fd94bacac1ad08',
'Im MotoGo24 E-Shop bieten wir <strong>Merch und Biker-Accessoires</strong> an – zum Beispiel T-Shirts, Caps, Handschuhe oder Sturmhauben. Die aktuell verfügbare Ware siehst du im Angebot über diesem Text.'),
('cms_variables','web.eshop.outro.body2','value','4b421733217171ff089a960c47121ab3','772ad5f87b5a481e144c62eb01eedf4f',
'Wir liefern <strong>in ganz Tschechien</strong> — du kannst zwischen <strong>persönlicher Abholung</strong> direkt bei uns und der <strong>Tschechischen Post</strong> wählen. Bezahlen kannst du <strong>online über das Zahlungsportal</strong>, per <strong>QR-Code </strong>oder <strong>Banküberweisung </strong>schnell und ohne Papierkram. Wenn du etwas Bestimmtes suchst und es nicht im Angebot findest, <strong>schreib uns eine&nbsp;</strong><strong>E-Mail </strong>oder<strong> ruf an</strong>&nbsp;— wir beraten dich gern bei der Auswahl, empfehlen eine Alternative oder bestellen die Ware für dich.&nbsp;'),
('cms_variables','web.home.motos_section.intro','value','9ed5953744ef153f739b982c23e4be7c',NULL,
'Entdecke unser Angebot an <strong>Reise-</strong>, <strong>Supermoto-</strong>, <strong>Naked-</strong> und <strong>Kindermotorrädern</strong>, <strong>Rollern</strong> und <strong>Choppern</strong> aus unseren zwei Filialen. Wähle ein Motorrad für dein Abenteuer in Tschechien oder im Ausland und buche online.'),
('cms_variables','web.home.process.steps.0.text','value','1db1f50f9cac84f5464f2551ac12dc8e','2778667bd99f2828dc7a9c26b4cb8d87',
'Wähle ein Motorrad aus unserem Angebot an <strong>Reise-</strong>, <strong>Supermoto-</strong>, <strong>Naked-</strong> und <strong>Kindermotorrädern</strong>, <strong>Rollern</strong> und <strong>Choppern</strong>.');

UPDATE public.cms_variables x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{de}', CASE WHEN jsonb_typeof(x.translations -> 'de') = 'object' THEN x.translations -> 'de' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_de n JOIN public.cms_variables x ON x.key = n.k
  WHERE n.t = 'cms_variables' AND md5(x.value #>> '{}') = n.src
    AND (coalesce(x.translations -> 'de' ->> n.f, '') = '' OR md5(x.translations -> 'de' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.key = s.k;

UPDATE public.faq_items x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{de}', CASE WHEN jsonb_typeof(x.translations -> 'de') = 'object' THEN x.translations -> 'de' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_de n JOIN public.faq_items x ON x.id::text = n.k
  WHERE n.t = 'faq_items' AND md5(to_jsonb(x) ->> n.f) = n.src
    AND (coalesce(x.translations -> 'de' ->> n.f, '') = '' OR md5(x.translations -> 'de' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.id::text = s.k;

UPDATE public.cms_pages x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{de}', CASE WHEN jsonb_typeof(x.translations -> 'de') = 'object' THEN x.translations -> 'de' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_de n JOIN public.cms_pages x ON x.id::text = n.k
  WHERE n.t = 'cms_pages' AND md5(to_jsonb(x) ->> n.f) = n.src
    AND (coalesce(x.translations -> 'de' ->> n.f, '') = '' OR md5(x.translations -> 'de' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.id::text = s.k;

UPDATE public.products x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{de}', CASE WHEN jsonb_typeof(x.translations -> 'de') = 'object' THEN x.translations -> 'de' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_de n JOIN public.products x ON x.id::text = n.k
  WHERE n.t = 'products' AND md5(to_jsonb(x) ->> n.f) = n.src
    AND (coalesce(x.translations -> 'de' ->> n.f, '') = '' OR md5(x.translations -> 'de' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.id::text = s.k;
