-- Překlady textů webu do jazyka „pl“ (texty, FAQ, blog, zboží) podle české verze z 25. 12. 2026.
-- Zapíše se jen tam, kde se český text od té doby nezměnil (md5) a překlad chybí, nebo je to starý překlad změněného textu.
-- Opakované spuštění nic nezmění.
CREATE TEMP TABLE _tr_pl (t text, k text, f text, src text, old text, txt text) ON COMMIT DROP;
INSERT INTO _tr_pl (t, k, f, src, old, txt) VALUES
('cms_variables','web.blog.outro.body1','value','261698cd8d1be2c90d33f35af9c28639',NULL,
'<p>Piszemy dla Ciebie – motocyklistów, przyszłych motocyklistów i wszystkich, którzy z jazdy wypożyczonym motocyklem chcą <strong>przywieźć wrażenia, a nie stres</strong>.</p>
<p>Co tu znajdziesz:</p><ul><li><strong>Porady dla motocyklistów</strong> – od nowicjuszy ze świeżym prawem jazdy po tych najbardziej doświadczonych;</li><li><strong>Praktyczne wskazówki</strong> – jak wybrać motocykl do wynajęcia, co zrobić z voucherem prezentowym, czym obdarować motocyklistę itp.;</li><li><strong>Wszystko o naszej wypożyczalni</strong> – dlaczego i jak powstaliśmy, dlaczego u nas <strong>nie potrzebujesz kaucji</strong>, co dokładnie obejmuje cena wynajmu i wiele więcej.</li></ul>'),
('cms_variables','web.home.hero.body','value','19f09d3baefaa7a8b34ea1936f2d8d40',NULL,
'Oddziały w Mezná i pod Brnem, podstawienie w całych Czechach'),
('cms_variables','web.home.intro','value','b315bb02c8cdcc35926762a7f067d56a',NULL,
'<strong>Wypożycz motocykl bez kaucji i bez zmartwień – w oddziale w Mezná, samoobsługowo pod Brnem lub z podstawieniem w dowolne miejsce w Czechach.</strong> W MotoGo24 mamy <strong>zautomatyzowane procesy wewnętrzne</strong>. Wierzymy w jasne zasady, szybkość i przewidywalność dla klienta. Całym wynajmem zarządza nasz własny system informatyczny, który zapewnia jednolity przebieg każdej rezerwacji i każdej nietypowej sytuacji. Efektem jest <strong>usługa</strong>, która <strong>odpowiada standardom dużych profesjonalnych firm</strong> – <strong>z atutem osobistego podejścia rodzinnej wypożyczalni motocykli</strong>.<div><br></div><div><strong>Główne zalety MotoGo24:</strong></div><div><ul><li>Jesteśmy jedyną wypożyczalnią motocykli w Czechach z <strong>własną dopracowaną aplikacją</strong> i <strong>programem lojalnościowym</strong>.</li><li>Motocykl wypożyczymy <strong>każdemu powyżej 18 lat z ważnym prawem jazdy i bez wymogów co do doświadczenia</strong>.</li><li><strong>Kierujemy się przyjazną filozofią firmy i oferujemy 100% umowne pokrycie szkód.</strong></li><li>U nas załatwisz <strong>wszystko online 24/7</strong>, nie wychodząc z domu.</li><li><strong>Nie pobieramy żadnej kaucji.</strong></li><li>Wypożyczamy motocykle z <strong>wyposażeniem dla kierowcy w cenie</strong>.</li><li><strong>Jeśli masz własny motocykl, możesz wypożyczyć u nas samo wyposażenie</strong> (oddział Mezná).</li><li>Nie ograniczamy przejechanych kilometrów ani wyjazdów za granicę, także poza UE (wystarczy przestrzegać zakresu terytorialnego zielonej karty).</li><li>Jesteśmy <strong>jedną z najnowocześniejszych wypożyczalni motocykli w Czechach</strong>.</li><li>Oferujemy <strong>szeroki wybór modeli</strong> i <strong>marek</strong>.</li><li>Oddział w Mezná leży w <strong>strategicznym miejscu między Pragą a Brnem</strong> – łatwo dostępnym z każdej strony.</li><li>Wygodne zaplecze wypożyczalni z <strong>przebieralnią, toaletą, wifi i darmowym parkingiem</strong> (oddział Mezná).</li></ul></div>'),
('cms_variables','web.home.motos_section.intro','value','9ed5953744ef153f739b982c23e4be7c',NULL,
'Zobacz ofertę motocykli <strong>turystycznych</strong>, <strong>supermoto</strong>, <strong>naked</strong> i <strong>dziecięcych</strong>, a także <strong>skuterów</strong> i <strong>chopperów</strong> z naszych dwóch oddziałów. Wybierz motocykl na swoją przygodę po Czechach i za granicą i zarezerwuj online.'),
('cms_variables','web.home.seo.description','value','cee966430c07a775cd99201b1bde06ce',NULL,
'Wypożyczalnia motocykli bez kaucji, z nielimitowanymi kilometrami i wyposażeniem dla kierowcy w cenie. Działamy 24/7, obsługa i płatność online, 100% umowne pokrycie szkód.'),
('cms_variables','web.home.seo.title','value','ab46cdd8455c2d493bbc88ffb3b75616',NULL,
'Wypożyczalnia motocykli bez kaucji, bez limitu km'),
('cms_variables','web.jak_pujcit_cena.cta.text','value','4a6116bb6c692be4902fac18093b1818',NULL,
'Ceny wszystkich dodatków zobaczysz w rezerwacji jeszcze przed płatnością. Wybierz motocykl i zarezerwuj online.'),
('cms_variables','web.jak_pujcit_dokumenty.intro','value','62fd2c1eea15665e35880bf6d8ce27c4',NULL,
'Na tej stronie znajdziesz przegląd najważniejszych zasad: czego potrzebujesz do zawarcia umowy, jak się płaci, ile kosztuje anulowanie i za co odpowiadasz. Poniżej pobierzesz <strong>regulamin, wzór umowy najmu i protokoły w PDF</strong>.'),
('cms_variables','web.jak_pujcit_postup.process.steps.8.text','value','92ddf61b3cf6ed9104ed3943acdf6003',NULL,
'Po opłaceniu otrzymasz e-mail z potwierdzeniem płatności. Następnie dodasz w rezerwacji dokumenty (dowód osobisty lub paszport oraz prawo jazdy) – gdy będą kompletne, otrzymasz potwierdzenie rezerwacji wraz z umową najmu i instrukcją odbioru. W oddziale samoobsługowym we Velké Němčice po weryfikacji dokumentów otrzymasz także kody dostępu – w aplikacji, e-mailem i SMS-em.'),
('cms_variables','web.jak_pujcit_vraceni_pujcovna.cta.text','value','b412e3cda9c5a6765901c5f9e85960e1',NULL,
'Zadzwoń lub napisz do nas – chętnie doradzimy.'),
('cms_variables','web.jak_pujcit_vraceni_pujcovna.process.steps.3.title','value','31398efb7e71e49da74bff53804a8e0c',NULL,
'Potwierdzenie i fakturę otrzymasz e-mailem (po pierwszych trzech wypożyczeniach także kod rabatowy)'),
('cms_variables','web.jak_pujcit_vyzvednuti.intro','value','ae32ac9eff0fcd147dac224c97934a99',NULL,
'Odbiór motocykla trwa kilka minut. W <strong>Mezná koło Pelhřimova</strong> wydamy Ci go osobiście o godzinie wybranej w rezerwacji – razem obejrzymy motocykl, wyposażenie i protokół przekazania. W <strong>oddziale samoobsługowym we Velké Němčice pod Brnem</strong> odbierzesz motocykl i wyposażenie bez obsługi, za pomocą kodów z aplikacji.'),
('cms_variables','web.jak_pujcit.intro','value','54021776bd0a066baa06a3c3eb6f0a48',NULL,
'W Motogo24 – wypożyczalni motocykli nowej generacji&nbsp;

–&nbsp;&nbsp;&nbsp;wypożyczenie jest proste, szybkie i uczciwe.'),
('cms_variables','web.jak.intro','value','b196f25ddca37961d9e5ca3273160af0',NULL,
'W Motogo24 – wypożyczalni motocykli nowej generacji&nbsp;

–&nbsp; wypożyczenie jest proste, szybkie i uczciwe.'),
('cms_variables','web.katalog.outro.body1','value','943b6fb47f9df4bcef54a5ca93d9039d',NULL,
'<p>W katalogu MotoGo24 znajdziesz pięć głównych kategorii motocykli oraz skutery – wybierz w zależności od tego, czego oczekujesz od jazdy:</p>
<h3>Motocykle turystyczne</h3>
<p><strong>Turystyki to serce naszej floty.</strong> Wygodne, mocne i przygotowane na długie wyprawy. Wypożycz u nas motocykl turystyczny, jeśli planujesz kilkudniową wycieczkę po Czechach lub za granicę, jazdę we dwoje z pełnym bagażem albo po prostu chcesz maszynę, z której po ośmiu godzinach w trasie nie zsiądziesz z obolałymi plecami. W ofercie mamy klasykę, jak <strong>Suzuki DL650 V-Strom</strong>, nowoczesną włoską klasę średnią <strong>Benelli TRK 702 X</strong> oraz stare dobre <strong>Varadero XL 1000</strong>.</p>
<h3>Motocykle naked</h3>
<p>Naked jest dla Ciebie, jeśli lubisz dynamiczną jazdę, kochasz zwinność i szukasz motocykla równie dobrego w mieście, jak i na krętych drogach. Zabawa i czysta radość z jazdy. Idealny wybór na jednodniowe przejażdżki po okolicy, śmiganie po mieście lub weekendowe wypady po dalszej okolicy. W ofercie mamy drapieżne <strong>Kawasaki Z900</strong> z czterocylindrowym silnikiem, które pokochasz od pierwszego odkręcenia gazu, oraz żwawą <strong>MT-09</strong>.</p>
<h3>Supermoto</h3>
<p>Supermoto jest dla każdego, kto chce porządnie poszaleć w zakrętach i nie przejmuje się zbytnio wygodą w długich trasach. Wysoka pozycja, lekka rama, mocne hamulce i opony z drogowym bieżnikiem – supermoto to adrenalina nawet tam, gdzie się jej nie spodziewasz. Świetna maszyna dla bardziej zaawansowanych kierowców, którzy chcą wycisnąć z sezonu maksimum, i dla fanów technicznej jazdy po okolicy. U nas wypróbujesz na przykład <strong>Husqvarnę 701 Supermoto</strong> (prawo jazdy A) – ikonę całej kategorii – albo <strong>Yamahę XT660 X</strong>, którą możesz prowadzić już z prawem jazdy A2.</p>
<h3>Choppery i cruisery</h3>
<p>Chopper to symbol jazdy, podczas której nigdzie się nie spieszysz. Niskie siedzenie, nogi do przodu, ręce na szerokiej kierownicy. Wypożycz u nas choppera, jeśli droga cieszy Cię bardziej niż cel, chcesz delektować się niedzielną przejażdżką we dwoje, wybrać się na zlot albo po prostu raz poczuć, jak to jest, gdy wszyscy się za Tobą oglądają. Niska pozycja oznacza też, że pewnie sięgniesz stopami do ziemi – dlatego niektóre choppery są przyjazne także dla mniej doświadczonych kierowców. Wybierz stylowego <strong>Royal Enfield Shotgun 650</strong>, którego opanujesz nawet z prawem jazdy A2, albo legendarną <strong>Hondę VTX 1800</strong> z niemal dwulitrowym silnikiem dla tych, którzy chcą poznać prawdziwego olbrzyma.</p>
<h3>Motocykle dziecięce</h3>
<p>Jesteśmy wypożyczalnią motocykli nowej generacji, która wypożycza także motocykle dziecięce. Mamy maszyny już od 3 lat dla najsprytniejszych małych niecierpliwców aż po pełnowartościowe motocykle dla nastoletnich kierowców. Czy Twoje dziecko ma trzy, siedem czy dwanaście lat — zawsze znajdziesz u nas motocykl dokładnie dopasowany do jego wieku i doświadczenia. Flotę stale powiększamy o nowe modele.</p>
<h3>Skutery</h3>
<p>Skuter to najprostszy sposób na przejażdżkę. Automatyczna skrzynia biegów, żadnej zmiany biegów, schowek pod siedzeniem i niskie spalanie – wsiadasz i jedziesz. Idealny na wycieczkę po okolicy, przemieszczanie się po mieście i dla tych, którzy po prostu chcą umilić sobie ładny dzień. To także świetny wybór dla początkujących lub posiadaczy prawa jazdy kategorii B.</p>'),
('cms_variables','web.kontakt.intro','value','575844ee3743b366f7b4cbf89541be2c',NULL,
'Masz pytanie o <strong>wypożyczenie motocykla</strong>, potrzebujesz pomocy w wyborze?&nbsp;Zadzwoń lub napisz. Na telefony odpowiadamy codziennie od 8:00 do 19:00; rezerwacje, wydawanie motocykli i asystent AI działają całodobowo. Możesz też śledzić nas w mediach społecznościowych.'),
('cms_variables','web.kontakt.outro.body1','value','1016d4b2ed7f23331d717bc893b5188e',NULL,
'Szukasz niezawodnej <strong>wypożyczalni motocykli nowej generacji</strong>? Dobrze trafiłeś. <span style="font-weight: bold;">Oddziały mamy w Mezná między Pragą a Brnem oraz samoobsługowy pod Brnem</span>, a motocykl możemy też podstawić w dowolne miejsce w Czechach.&nbsp;<div><strong>Całą rezerwację wygodnie załatwisz u nas online</strong>, kiedy tylko przyjdzie Ci to do głowy, a potem możesz w niej <span style="font-weight: bold;">samodzielnie zmieniać terminy i inne szczegóły. </span>Zarezerwuj motocykl przez formularz rezerwacyjny na stronie lub przez naszą aplikację mobilną. To proste i zajmuje kilka minut.&nbsp;</div>'),
('cms_variables','web.kontakt.outro.body2','value','d6bc66e5d7c3c3e7bc6e77f519645a0a',NULL,
'<span style="font-weight: bold; font-size: medium;">Główne zalety naszej wypożyczalni motocykli:</span><div><div>- Jesteśmy jedyną wypożyczalnią motocykli w Czechach, która ma <span style="font-weight: bold;">dopracowany system z w pełni zautomatyzowaną rezerwacją i płatnością</span>. <span style="font-weight: bold;">U nas nie musisz czekać na potwierdzenie rezerwacji ani niczego dopłacać na miejscu. Wszystko załatwisz od razu sam.</span></div><div>- Jesteśmy jedyną wypożyczalnią motocykli w Czechach, która ma dopracowaną <span style="font-weight: bold;">aplikację z programem lojalnościowym</span>. Zbieraj rabaty i nagrody z każdą kolejną rezerwacją.&nbsp;</div><div><strong>- Wypożyczamy każdemu, bez wymogów co do doświadczenia.</strong> Podczas gdy większość wypożyczalni wymaga 2–3 lat posiadania prawa jazdy i tysięcy przejechanych kilometrów, u nas nie ma takich warunków. Wystarczy ważne prawo jazdy odpowiedniej kategorii, wiek co najmniej 18 lat i chęć do jazdy.</div><div>-&nbsp;<strong>Wypożyczamy bez kaucji.</strong> Żadnego blokowania dziesiątek tysięcy koron na karcie, żadnego składania gotówki.&nbsp;</div><div>-&nbsp;<strong>Jesteśmy wypożyczalnią motocykli nowej generacji</strong> i jedną z największych wypożyczalni motocykli w Czechach. Dzięki szerokiej flocie zawsze znajdziesz u nas odpowiednią maszynę.</div><div>-&nbsp;<strong>Szeroki wybór motocykli dla każdego kierowcy.</strong> W naszej flocie znajdziesz <strong>motocykle turystyczne, naked, supermoto i dziecięce, choppery oraz skutery</strong>&nbsp;– od maszyn dla zupełnie początkujących i dzieci po mocne turystyki na kilkudniowe wyprawy po Czechach i za granicę.</div><div>- W naszej flocie znajdziesz <span style="font-weight: bold;">motocykle 16 marek</span>.</div><div>- MotoGo24 działa w oparciu o stałe i <span style="font-weight: bold;">jednoznaczne procesy wewnętrzne</span>.</div><div>- <span style="font-weight: bold;">Kierujemy się przyjazną filozofią firmy i oferujemy 100% umowne pokrycie szkód</span>&nbsp;- spowodujesz wypadek i uszkodzisz motocykl? Niczego Ci nie naliczymy, o ile nie naruszysz rażąco warunków umowy najmu.</div><div>-&nbsp;<strong>Rezerwujesz i za godzinę możesz jechać.</strong> Żadnego wielodniowego czekania na potwierdzenie, żadnej zbędnej papierologii z wyprzedzeniem. Rezerwację przetwarzamy praktycznie od ręki, a motocykl już na Ciebie czeka. W oddziale samoobsługowym we Velké Němčice kody dostępu wyślemy po weryfikacji dokumentów.</div><div>-&nbsp;<strong>Bez ograniczeń godzin odbioru i zwrotu.</strong> Ani odbiór, ani zwrot motocykla nie ma u nas sztywnych godzin otwarcia – możesz zarezerwować motocykl nawet <strong>na pierwszą w nocy</strong> lub na niedzielny wieczór. Dopasujemy się do Twojego planu.</div><div>-&nbsp;<strong>Wszystko załatwisz online, 24/7.</strong> Wypełniasz formularz rezerwacyjny, wybierasz maszynę, termin i godzinę odbioru – a potem w każdej chwili sam zmienisz w rezerwacji to, co trzeba. Żadnych ustaleń, żadnych kolejek, żadnej bariery językowej – stronę i system rezerwacji mamy także w wersjach obcojęzycznych.</div><div>-&nbsp;<strong>Wyposażenie dla kierowcy w cenie.</strong> Kask, kominiarkę, kurtkę, spodnie i rękawice wypożyczysz u nas za darmo – zaoszczędzisz tysiące na zakupie własnego sprzętu. Docenisz to zwłaszcza, jeśli przyjeżdżasz z daleka i nie chcesz go wozić ze sobą.</div><div>-&nbsp;<strong>Wygodne zaplecze na miejscu.</strong> Stworzyliśmy przyjemne zaplecze, jakiego w większości mniejszych wypożyczalni nie znajdziesz. U nas skorzystasz z darmowego parkingu, przebieralni, wifi i WC.</div><div>-&nbsp;<strong>Spokojna lokalizacja bez miejskiego stresu.</strong> Mieścimy się w Mezná koło Pelhřimova – łatwy dojazd samochodem, strategicznie między Pragą a Brnem, blisko autostrady D1. Żadnego kluczenia po jednokierunkowych uliczkach, szukania parkingu ani płacenia za niego w centrum dużego miasta.</div><div>-&nbsp;<strong>Jesteśmy rodzinną wypożyczalnią motocykli.</strong> Robimy to z sercem. Do każdego klienta podchodzimy indywidualnie i starannie dbamy o każdą maszynę.</div><div>-&nbsp;<strong>Wyjazdy za granicę bez ograniczeń.</strong> Nie limitujemy wyjazdów naszym motocyklem za granicę – wystarczy przestrzegać zakresu terytorialnego podanego na zielonej karcie.</div></div>'),
('cms_variables','web.kontakt.place.address_label','value','c94715f9bd3d7ace1d848fa302c6e4ff',NULL,
'Adres:'),
('cms_variables','web.kontakt.place.billing_title','value','07c947fa1bc8a6687090045f886c86f3',NULL,
'Dane do faktury'),
('cms_variables','web.kontakt.place.hours_label','value','9df43fde208f5e18a9aeddbe2e4cf35c',NULL,
'Godziny otwarcia:'),
('cms_variables','web.kontakt.place.title','value','dea1e913ccd1d7ef7d903b363df713e9',NULL,
'Siedziba wypożyczalni'),
('cms_variables','web.kontakt.quick.1.label','value','174122dba2c6eb3d1ab52cc1ff4b285e',NULL,
'NAPISZ DO NAS'),
('cms_variables','web.kontakt.quick.2.label','value','1cacfe9f66b47588d1e1d667f1401c54',NULL,
'SKRZYNKA DANYCH (DATOVÁ SCHRÁNKA)'),
('cms_variables','web.kontakt.seo','value','59d000a63b67525b52ba1e80973069e3',NULL,
'Motogo24 to wypożyczalnia motocykli nowej generacji. Mieścimy się w Mezná koło Pelhřimova, działamy całodobowo i wypożyczamy bez kaucji, z kompletnym wyposażeniem dla kierowcy w cenie.'),
('cms_variables','web.kontakt.seo_text.body','value','98cb35a49bb3bc7715d525700e8b6d24',NULL,
'MotoGo24 mieści się w <strong>Mezná koło Pelhřimova</strong>. Motocykle wydajemy tu i przyjmujemy <strong>zgodnie z rezerwacją codziennie</strong>, także w weekendy i święta; na telefony odpowiadamy codziennie od 8:00 do 19:00. Drugi, samoobsługowy oddział mamy we <strong>Velké Němčice pod Brnem</strong>.'),
('cms_variables','web.kontakt.seo.keywords','value','7d8bc960d6a8c80a92cca454ad190cdc',NULL,
'wypożyczalnia motocykli, wypożyczalnia motocykli Pelhřimov, wynajem motocykli, wypożyczalnia motocykli Czechy, kontakt MotoGo24, wynajem motocykla Pelhřimov'),
('cms_variables','web.layout.confirm.paydocs.continueDocs','value','5d199e753c4462f24b2c8c7ef28c3647',NULL,
'Przejdź do kroku 4 — dokumenty'),
('cms_variables','web.layout.confirm.paydocs.emailInfo','value','7c4b5ec9d60129dcd03311065689eecc',NULL,
'Potwierdzenie otrzymanej płatności (fakturę zaliczkową i potwierdzenie płatności) właśnie wysłaliśmy Ci e-mailem.'),
('cms_variables','web.layout.confirm.paydocs.later','value','4849e1e257c67ce64818acc205ab10ad',NULL,
'Uzupełnię dokumenty później'),
('cms_variables','web.layout.confirm.paydocs.lead','value','6e77e639e82d7f84ac0bbdaa99bdfa5a',NULL,
'Dziękujemy, {name}. Płatność przebiegła pomyślnie. Pozostaje ostatni krok — wypełnić i przesłać dokumenty, abyśmy mogli potwierdzić rezerwację i wysłać kody dostępu.'),
('cms_variables','web.layout.confirm.paydocs.leadAnon','value','bbc096792e3db4f6df8345ffc1f5a5f6',NULL,
'Dziękujemy. Płatność przebiegła pomyślnie. Pozostaje ostatni krok — wypełnić i przesłać dokumenty, abyśmy mogli potwierdzić rezerwację i wysłać kody dostępu.'),
('cms_variables','web.layout.confirm.paydocs.step1','value','35fca8d5255b688eb7b70f9d1d09c84a',NULL,
'Wpisz numery dokumentu tożsamości (dowód/paszport) i prawa jazdy.'),
('cms_variables','web.layout.confirm.paydocs.step2','value','439ca6842dfe1dc5680d509da47087de',NULL,
'Prześlij zdjęcia dokumentów (dowód/paszport + prawo jazdy). Bez ich weryfikacji nie wyślemy Ci kodów dostępu — w oddziale samoobsługowym przesłanie jest niezbędne, bez kodów nie wejdziesz do środka. W oddziale z obsługą dokumenty w razie potrzeby sprawdzimy przy odbiorze na miejscu.'),
('cms_variables','web.layout.confirm.paydocs.step3','value','2877540d78f77e33fe16c8369b89ca84',NULL,
'Gdy tylko uzupełnisz dokumenty, potwierdzimy rezerwację i wyślemy umowę. Kod dostępu do motocykla (jeśli wypożyczasz wyposażenie, także kod do szatni) wyślemy po przesłaniu obu stron dowodu (lub paszportu) i prawa jazdy oraz sprawdzeniu danych.'),
('cms_variables','web.layout.confirm.pending.booking.nextTitle','value','1b7a27d9f17d062169429f5edca7de04',NULL,
'Co z tym zrobić'),
('cms_variables','web.layout.confirm.pending.voucher.nextStep3','value','e8e1443ac9633723ce27dd2ca27fe550',NULL,
'Po zaksięgowaniu płatności możesz spodziewać się vouchera prezentowego w swojej skrzynce e-mail.'),
('cms_variables','web.layout.confirm.qrdocs.codesInfo','value','fc69c51478ff4bb7c04007a420dc404a',NULL,
'Po zaksięgowaniu płatności wyślemy Ci e-mailem potwierdzenie płatności; potwierdzenie rezerwacji i umowę wyślemy, gdy tylko prześlesz dokumenty. Kod dostępu do motocykla (jeśli wypożyczasz wyposażenie, także kod do szatni) wyślemy, gdy dokumenty będą kompletne i poprawne.'),
('cms_variables','web.layout.confirm.qrdocs.title','value','cc624a3a1920e5d649ae9b060500e4fa',NULL,
'Dokumenty przesłane, dziękujemy!'),
('cms_variables','web.layout.confirm.success.emailSentBooking','value','cc00b42e8f433d7d6a9278df4bc19630',NULL,
'Na Twój e-mail wysłaliśmy potwierdzenie otrzymanej płatności. Potwierdzenie rezerwacji z umową wyślemy, gdy tylko prześlesz dokumenty.'),
('cms_variables','web.layout.confirm.success.nextBookingDocsMissing','value','61cf517da911a65e2a2638f03cc1afb3',NULL,
'Dokumenty nie zostały jeszcze zweryfikowane — zweryfikuj je później w edycji rezerwacji (zdjęcie dowodu/paszportu + prawa jazdy). Bez weryfikacji nie wyślemy Ci kodów dostępu: w oddziale samoobsługowym bez nich nie wejdziesz do środka, w oddziale z obsługą dokumenty sprawdzimy przy odbiorze na miejscu.'),
('cms_variables','web.layout.editRez.cancel.success','value','ad742a0caeb8022a9a1bee4a19f6f51f',NULL,
'Rezerwacja została anulowana. Zwrot {amount} ({percent}%) został zlecony — pieniądze wrócą tą samą drogą, którą opłacono rezerwację (na kartę zwykle w ciągu 5–10 dni roboczych).'),
('cms_variables','web.layout.editRez.shorten.success','value','1aeb7414baa764b277ec8f6655f0346c',NULL,
'Rezerwacja skrócona. Zwrot {amount} ({percent}%) został zlecony — pieniądze wrócą tą samą drogą, którą opłacono rezerwację (na kartę zwykle w ciągu 5–10 dni roboczych).'),
('cms_variables','web.layout.editRez.storno.note','value','37925ffeebe50aca2634d2b72d81a34c',NULL,
'Zwrot nastąpi tą samą drogą, którą opłacono rezerwację (na kartę zwykle w ciągu 5–10 dni roboczych).'),
('cms_variables','web.layout.rez.pickup.selfServiceNoDelivery','value','41a3e938c17ee0cceb2a943fb62cafa9',NULL,
'W oddziale samoobsługowym na razie niedostępne'),
('cms_variables','web.layout.rez.pickup.selfServiceNoDeliveryText','value','06aa490c120d99b88e4cd9b8ebc30724',NULL,
'Motocykle z oddziału samoobsługowego odbiera się i zwraca wyłącznie w oddziale — całodobowo (24/7) za pomocą kodu, który otrzymasz po opłaceniu i weryfikacji dokumentów. Podstawienia pod adres ani odbioru spod adresu na razie dla nich nie oferujemy; w przyszłości uruchomimy tę usługę.'),
('cms_variables','web.layout.rezervace.description','value','fbfd275fdc2f096fc9695921671bea9e',NULL,
'Rezerwacja motocykla online w wypożyczalni motocykli nowej generacji MotoGo24. Bez kaucji, z wyposażeniem w cenie, 24/7. Wybierz motocykl i termin, zapłać online.'),
('cms_variables','web.layout.rezervace.keywords','value','ab41b8ed1cc5c559286d8bcb689e88a4',NULL,
'rezerwacja motocykla online, wypożyczyć motocykl, wynajem motocykla, wypożyczalnia motocykli, online booking'),
('cms_variables','web.layout.voucher.fieldDic','value','6a21352a9cafd98178aed5d427fc4bcb',NULL,
'NIP (opcjonalnie)'),
('cms_variables','web.layout.voucher.pageTitle','value','fffb57857b94a28ec8903e15688c6a78',NULL,
'Kup voucher prezentowy | Wypożyczalnia MotoGo24'),
('cms_variables','web.mapa_stranek.outro.body2','value','064fd068fd50605730e4d87229f90d26',NULL,
'Nadal się nie orientujesz? Skontaktuj się z nami telefonicznie, e-mailem lub przez nasze media społecznościowe — znajdziesz je w sekcji <a href="/kontakt">Kontakt</a>. Na telefony odpowiadamy codziennie 8–19, a asystent AI na stronie doradzi Ci o każdej porze — w wyborze motocykla, terminu i przy zamówieniu vouchera prezentowego.'),
('cms_variables','web.oblasti.citiesLabel','value','290bf90b0240ad2c7d1b45d6cd130a6c',NULL,
'Wypożyczalnia motocykli w miastach:'),
('cms_variables','web.oblasti.cta.buttons.0.label','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'ZAREZERWUJ MOTOCYKL'),
('cms_variables','web.oblasti.region.jihocesky_kraj.citiesTitle','value','6102306cf4915eb4896d437ba7048ca7',NULL,
'Dokąd przywieziemy motocykl'),
('cms_variables','web.oblasti.region.jihocesky_kraj.h1','value','ea17b23b75c42c6543df46e98ffc65b8',NULL,
'Wypożyczalnia motocykli – kraj południowoczeski'),
('cms_variables','web.oblasti.region.jihocesky_kraj.heroCta','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'ZAREZERWUJ MOTOCYKL'),
('cms_variables','web.oblasti.region.jihomoravsky_kraj.citiesTitle','value','6102306cf4915eb4896d437ba7048ca7',NULL,
'Dokąd przywieziemy motocykl'),
('cms_variables','web.oblasti.region.jihomoravsky_kraj.heroCta','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'ZAREZERWUJ MOTOCYKL'),
('cms_variables','web.oblasti.region.vysocina.citiesTitle','value','6102306cf4915eb4896d437ba7048ca7',NULL,
'Dokąd przywieziemy motocykl'),
('cms_variables','web.oblasti.region.vysocina.h1','value','db9bf1dbb1261e2433197dfa71e076be',NULL,
'Wypożyczalnia motocykli Vysočina'),
('cms_variables','web.oblasti.region.vysocina.heroCta','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'ZAREZERWUJ MOTOCYKL'),
('cms_variables','web.oblasti.regionCta','value','81b4494e1aaf72a9f3ca9e2a4a4c7abf',NULL,
'Zobacz kraj'),
('cms_variables','web.oblasti.seo.keywords','value','4ce1329f5deab799f09a8d96f50babf5',NULL,
'wypożyczalnia motocykli, wynajem motocykli, wypożyczalnia motocykli według miasta, motocykl bez kaucji, MotoGo24'),
('cms_variables','web.oblasti.seo.title','value','2ab436a75c71bf62a751dd6dbc4a806c',NULL,
'Obszary – wypożyczalnia motocykli w Czechach | MotoGo24'),
('cms_variables','web.pobocky.back_link','value','1f9e0dfe6f3701c36affcf3c6a30598f',NULL,
'← Wszystkie oddziały'),
('cms_variables','web.pobocky.branches.0.gallery_title','value','d8e3037e6772bce54466c7d2e9420df2',NULL,
'Galeria zdjęć oddziału'),
('cms_variables','web.pobocky.branches.0.seo_title','value','cc5acd144371ac9c6b4a5be9d8b86339',NULL,
'Wypożyczalnia motocykli Pelhřimov – Mezná | MotoGo24'),
('cms_variables','web.pobocky.branches.1.gallery_title','value','d8e3037e6772bce54466c7d2e9420df2',NULL,
'Galeria zdjęć oddziału'),
('cms_variables','web.pobocky.branches.1.gear','value','28931e776231ffb8da3ada47fbfa7cc1',NULL,
'Dostępne są tylko <strong>kask, kurtka z ochraniaczem kręgosłupa, spodnie, rękawice, kominiarka i buty</strong> – wyposażenie dla kierowcy jest w cenie, buty motocyklowe za dopłatą. Kurtki i spodnie do rozmiaru <strong>4XL</strong> (większe rozmiary aż do 6XL oferujemy w Mezná). <strong>Odzieży przeciwdeszczowej</strong> ani innego wyposażenia dodatkowego w oddziale samoobsługowym nie wypożyczamy – są dostępne tylko w oddziale z obsługą w Mezná. Wyposażenie przymierzysz w szatni, a jeśli rozmiar nie pasuje, weźmiesz inny dostępny i tylko zaznaczysz go w protokole przekazania. Kamizelkę odblaskową, apteczkę, oświadczenie o zdarzeniu drogowym, blokadę tarczy i kluczyk do uchwytu na telefon znajdziesz przy motocyklu.'),
('cms_variables','web.pobocky.branches.1.seo_description','value','df9593afa93c47f52f47aa3e50009499',NULL,
'Jak działa oddział samoobsługowy pod Brnem: kody z aplikacji, szatnia z wyposażeniem i boks z motocyklem. Zwrot ostatniego dnia do 24:00, parking gratis.'),
('cms_variables','web.pobocky.branches.1.seo_title','value','74b5cdca73a156d69351b118f570b87d',NULL,
'Velké Němčice: wypożyczalnia samoobsługowa | MotoGo24'),
('cms_variables','web.pobocky.seo.description','value','ea11a35edcf4f5749da458111147dbf8',NULL,
'Mapa oddziałów MotoGo24: Mezná koło Pelhřimova z osobistym wydaniem i Velké Němčice pod Brnem samoobsługowo 24/7. Oceny, nawigacja i rezerwacja w jednym miejscu.'),
('cms_variables','web.pobocky.seo.keywords','value','d95dc2a4e3f73fea2230fc8f26c7da6c',NULL,
'oddziały MotoGo24, wypożyczalnia motocykli Pelhřimov, wypożyczalnia motocykli Brno, samoobsługowa wypożyczalnia motocykli, Velké Němčice, Mezná'),
('cms_variables','web.pobocky.seo.title','value','750db1645d79d4e5b4fff25a4d6d9a34',NULL,
'Oddziały wypożyczalni motocykli w Czechach – mapa'),
('cms_variables','web.postup.intro','value','77b44e957cb067dc3a95856b76ecfd37',NULL,
'W <b>Motogo24</b> – <b>wypożyczalni motocykli nowej generacji</b>&nbsp;

–&nbsp;&nbsp;&nbsp;wypożyczenie jest proste, szybkie i uczciwe. <b>Bez kaucji</b>, <b>z wyposażeniem dla kierowcy w cenie</b> i <b>całodobowym</b> wypożyczaniem i zwrotem motocykla. Przekonaj się, jak łatwo to działa!'),
('cms_variables','web.poukazy.faq.items.0.a','value','0fcd51c95c3427932bab672be5010333',NULL,
'Wszystkie vouchery są ważne <strong>3 lata</strong> od daty wystawienia. Termin wypożyczenia obdarowany wybiera sam.'),
('cms_variables','web.poukazy.faq.items.0.q','value','646e80fbbd2609c812768bcd2ea243e1',NULL,
'Jak długo ważny jest voucher prezentowy?'),
('cms_variables','web.poukazy.faq.items.1.q','value','8cd4433de0b9635707be678fd9497e15',NULL,
'Jak dostarczacie voucher?'),
('cms_variables','web.poukazy.faq.items.2.a','value','a923926c2923b68ab3748635632d8e83',NULL,
'Nie. <strong>Wypożyczamy bez kaucji</strong>. Warunki są jasne i uczciwe, wyposażenie dla kierowcy jest w cenie.'),
('cms_variables','web.poukazy.faq.items.2.q','value','43ee2352d6941e738cc22658ff76a456',NULL,
'Czy obdarowany musi wpłacać kaucję?'),
('cms_variables','web.poukazy.faq.items.3.q','value','bf1651e01fd31a9d8b11602815e9221a',NULL,
'Czy można zmienić termin realizacji?'),
('cms_variables','web.poukazy.faq.items.4.q','value','3381812aab45298e9e6a1b5930f35bbb',NULL,
'Na jakie motocykle można wykorzystać voucher?'),
('cms_variables','web.poukazy.how.items.0','value','81a3e324fb1dd2c09edad96149cef794',NULL,
'<span style="font-weight: bold;">Motocykle turystyczne</span>&nbsp;– weekendowy roadtrip po całych Czechach i za granicą.'),
('cms_variables','web.pujcovna.ben.bottom','value','81415de49d8987f2b769150bad5283bf',NULL,
'<b>Szukasz wypożyczalni motocykli nowej generacji?</b> Motogo24 oferuje uczciwe warunki, jasną procedurę i doskonale utrzymane maszyny na wycieczki po Czechach i za granicę.'),
('cms_variables','web.pujcovna.benefits.closing','value','81415de49d8987f2b769150bad5283bf',NULL,
'<b>Szukasz wypożyczalni motocykli nowej generacji?</b> Motogo24 oferuje uczciwe warunki, jasną procedurę i doskonale utrzymane maszyny na wycieczki po Czechach i za granicę.'),
('cms_variables','web.pujcovna.cta.text','value','8b2bbcdbaa0b80d52778cfbb8890a264',NULL,
'Nasza <strong>wypożyczalnia motocykli nowej generacji</strong>&nbsp;jest otwarta <strong>całodobowo</strong>. Wystarczy kilka kliknięć i Twoja jazda może się zacząć.'),
('cms_variables','web.pujcovna.h1','value','4d2d9f118eb3e8ed0df039f6a72575c9',NULL,
'Wypożyczalnia motocykli nowej generacji MotoGo24'),
('cms_variables','web.pujcovna.intro','value','f98b74bc60393690dee0a26ea5605cd4',NULL,
'<b>MotoGo24 – wypożyczalnia motocykli nowej generacji</b> z oddziałami koło Pelhřimova i pod Brnem – oferuje <b>wynajem motocykli</b> bez zbędnych przeszkód – bez kaucji, z rezerwacją online i wyposażeniem dla kierowcy w cenie. Wybieraj spośród motocykli <b>turystycznych</b>, <b>supermoto</b>, <b>naked</b> i <b>dziecięcych</b> i ruszaj w drogę zgodnie z rezerwacją, kiedy chcesz.&nbsp;'),
('cms_variables','web.pujcovna.intro.body','value','f98b74bc60393690dee0a26ea5605cd4',NULL,
'<b>MotoGo24 – wypożyczalnia motocykli nowej generacji</b> z oddziałami koło Pelhřimova i pod Brnem – oferuje <b>wynajem motocykli</b> bez zbędnych przeszkód – bez kaucji, z rezerwacją online i wyposażeniem dla kierowcy w cenie. Wybieraj spośród motocykli <b>turystycznych</b>, <b>supermoto</b>, <b>naked</b> i <b>dziecięcych</b> i ruszaj w drogę zgodnie z rezerwacją, kiedy chcesz.&nbsp;'),
('cms_variables','web.pujcovna.intro.h1','value','4d2d9f118eb3e8ed0df039f6a72575c9',NULL,
'Wypożyczalnia motocykli nowej generacji MotoGo24'),
('cms_variables','web.pujcovna.process.title','value','6a96cf0b8dafe5c4c8e102f34e4413d7',NULL,
'Jak przebiega wypożyczenie motocykla'),
('cms_variables','web.pujcovna.seo.description','value','022696e26c92ff0469ab7ed43a5a8f29',NULL,
'MotoGo24 – wypożyczalnia motocykli nowej generacji. Bez kaucji, rezerwacja online, wyposażenie w cenie. Turystyki, naked, supermoto, dziecięce, skutery. 24/7.'),
('cms_variables','web.pujcovna.seo.keywords','value','66b1433b9633bbf5dc48411f374d9a0b',NULL,
'wypożyczalnia motocykli, wypożyczalnia motocykli nowej generacji, wypożyczalnia motocykli Pelhřimov, wynajem motocykli, wypożyczalnia motocykli Czechy, wynajem motocykla, wypożyczalnia jednośladów, motocykl bez kaucji, całodobowa wypożyczalnia motocykli, MotoGo24'),
('cms_variables','web.pujcovna.seo.title','value','ed639b46aadcb858dd2b994ebc833fee',NULL,
'O wypożyczalni motocykli nowej generacji | MotoGo24'),
('cms_variables','web.pujcovna.step.8','value','c6ab3ac43a73b0189716a0b7bae5f810',NULL,
'8. Rabat na kolejną jazdę – po każdym z pierwszych trzech zakończonych wypożyczeń automatycznie wyślemy Ci kod rabatowy na następną rezerwację.'),
('faq_items','bc998060-a598-433c-acc3-f0f03c32ca14','question','e7a097dacb5e093814b54a61217ce862',NULL,
'Czy potrzebuję czegoś specjalnego za granicą?'),
('faq_items','bc998060-a598-433c-acc3-f0f03c32ca14','answer','a25c86dc0b83629b825436033939f128',NULL,
'Nic specjalnego – dowód rejestracyjny i zielona karta są częścią wyposażenia motocykla. Zalecamy mieć przy sobie <strong>umowę najmu</strong>, którą wyślemy Ci e-mailem wraz z potwierdzeniem rezerwacji, gdy tylko będzie opłacona i prześlesz dokumenty.&nbsp;<div>Umowa najmu jest dowodem uprawnionego korzystania z pojazdu w razie kontroli policji. Zalecamy też wykupienie ubezpieczenia podróżnego.</div>'),
('faq_items','9d0038c0-0839-4485-a900-123c816b98af','question','df6e02788922dca81b31adbdea16ee6e',NULL,
'Jak przebiega rezerwacja?'),
('faq_items','9d0038c0-0839-4485-a900-123c816b98af','answer','d94e13385811e62de3070ae92172ab10',NULL,
'Przez <span style="font-weight: bold;">formularz rezerwacyjny</span>. Jego <span style="font-weight: bold;">wypełnienie </span>jest <span style="font-weight: bold;">łatwe </span>i zajmuje 2 minuty. Wpisujesz podstawowe dane, sprawdzasz podsumowanie i cenę i płacisz online.&nbsp;<div>Rezerwację możesz też zrobić bezpośrednio <span style="font-weight: bold;">w naszej nowej aplikacji</span>, dostępnej do pobrania w Google Play (Android) oraz w App Store (iPhone).</div><div><span style="font-weight: bold;">Jeśli nie przepadasz za rezerwacjami online, zadzwoń do nas i umów się na konkretną godzinę bezpośrednio w wypożyczalni, gdzie obejrzysz poszczególne maszyny, a rezerwację możemy zrobić razem.&nbsp;</span></div><div><div><br></div><div>Po opłaceniu otrzymasz e-mailem potwierdzenie płatności. Następnie dodasz w rezerwacji dokumenty (dowód osobisty lub paszport oraz prawo jazdy) – gdy będą kompletne, otrzymasz potwierdzenie rezerwacji z umową najmu, a w oddziale samoobsługowym we Velké Němčice także kody dostępu. Umowa obowiązuje od przejęcia motocykla (w oddziale samoobsługowym od podpisania protokołu przekazania na wyświetlaczu).</div></div>'),
('faq_items','745b52dd-712d-4bb8-b1ca-65204ef49b90','question','4ec205274cb78a806631ca01738d9126',NULL,
'<strong>Kupiłem/kupiłam voucher MotoGo24 na Slevomacie – jak go zrealizować?</strong><br>'),
('faq_items','745b52dd-712d-4bb8-b1ca-65204ef49b90','answer','8694a78ce09444231d40c8729e2f7713',NULL,
'<blockquote><p>To proste — termin, motocykl i całą resztę wybierasz bezpośrednio na naszej stronie (klikasz przycisk ZAREZERWUJ). W formularzu rezerwacyjnym wypełniasz wszystkie potrzebne dane, a voucher realizujesz w polu <span style="font-weight: bold;">Kod rabatowy/voucher prezentowy.&nbsp;</span>Wystarczy wpisać jego kod. Albo jeszcze prościej: zrealizuj go w aplikacji MotoGo24. Voucher ze Slevomatu można wykorzystać na rezerwację dowolnego motocykla – nie da się go użyć na samo wyposażenie, subskrypcję, e-sklep ani zakup vouchera prezentowego.&nbsp;</p></blockquote>'),
('faq_items','57912624-b5dd-4412-bbcc-e20d9c7a5938','question','48da7232a60d779e51730ae85ea2803b',NULL,
'Czy macie program lojalnościowy?'),
('faq_items','57912624-b5dd-4412-bbcc-e20d9c7a5938','answer','2ba650c271501f89aa5619b125c72879',NULL,
'<p>Tak! Program lojalnościowy jest częścią naszej aplikacji mobilnej. Za każde zakończone wypożyczenie motocykla zbierasz punkty i awansujesz na wyższy poziom – każdy poziom to wyższy rabat (od 1 do 20 %) na kolejne rezerwacje motocykla zrobione w aplikacji. Swój poziom i to, ile brakuje do następnego, zobaczysz w aplikacji po zalogowaniu. Aplikację znajdziesz w Google Play (Android) oraz w App Store (iPhone).</p>
<p>Pamiętamy o Tobie także poza aplikacją — po każdym z pierwszych trzech zakończonych wypożyczeń motocykla wyślemy Ci e-mailem kod rabatowy 200 Kč na kolejny wynajem.</p>'),
('faq_items','1f0e38c0-35a8-4737-93ba-bde974234a9e','question','9d055e59a2e929d5de2fb69e105c489b',NULL,
'Czy mogę wyjechać także poza UE?'),
('faq_items','1f0e38c0-35a8-4737-93ba-bde974234a9e','answer','f89fa9e03915274194b3a7d2fef36fa3',NULL,
'Tak, <span style="font-weight: bold;">możesz</span> <span style="font-weight: bold;">pojechać </span>również do <span style="font-weight: bold;">krajów spoza UE</span>. Trzeba tylko przestrzegać zakresu terytorialnego zielonej karty ze względu na obowiązkowe ubezpieczenie OC – dozwolone państwa są wymienione w umowie najmu. Do krajów, w których zielona karta nie obowiązuje (na przykład państwa Afryki), oraz na Białoruś, do Iranu, Rosji, Serbii i na Cypr motocyklem jechać nie wolno.&nbsp;'),
('faq_items','b0f644e0-643d-495f-b6db-7a752c02cbeb','question','8f132536deee1652123406590c02ea3b',NULL,
'Czy mogę wyjechać motocyklem za granicę?'),
('faq_items','b0f644e0-643d-495f-b6db-7a752c02cbeb','answer','526c3bab24125674bf53de37d6c23ead',NULL,
'Tak, motocyklem możesz bez problemu pojechać także za granicę. Wyjazdów poza Czechy nie ograniczamy, trzeba tylko przestrzegać zakresu terytorialnego ubezpieczenia (zielona karta).<br>Ubezpieczenie nie obejmuje Białorusi, Iranu, Rosji, Serbii i Cypru ani krajów, w których zielona karta w ogóle nie obowiązuje (na przykład państwa Afryki) – dlatego jazda do tych krajów jest zabroniona. Dozwolone państwa są wymienione w umowie najmu.'),
('faq_items','eb9da018-552b-4c67-a224-e7b116c0c55f','question','4da24a2846bb562689d7f416004c5baf',NULL,
'Czy mogę zapłacić dopiero przy odbiorze motocykla?'),
('faq_items','eb9da018-552b-4c67-a224-e7b116c0c55f','answer','b88a6e00718674116db9c5af9bf04f93',NULL,
'Nie. Zawsze płaci się z góry online – kartą (także przez Apple Pay lub Google Pay) albo kodem QR / przelewem bankowym. Przy przelewie rezerwacja czeka na płatność w terminie, który zobaczysz przy płatności i w e-mailu; jeśli płatność do tego czasu nie dotrze, rezerwacja zostanie anulowana, a termin zwolniony. Gotówki ani płatności na miejscu nie przyjmujemy.'),
('faq_items','77557a0b-8c40-431e-a966-34848e738b7b','question','76323002193b4244068ce2faf9ebd8f2',NULL,
'<span style="font-weight: bold;">Czy mogę wypożyczyć u was samo wyposażenie, jeśli mam własny motocykl?</span>'),
('faq_items','77557a0b-8c40-431e-a966-34848e738b7b','answer','67b5e8c4e39ef880249c997a3762c578',NULL,
'Tak. Kask, kurtkę, spodnie, rękawice i buty zamówisz i opłacisz online bez motocykla w sekcji <a href="/pujceni-obleceni">Wypożyczenie odzieży</a> – znajdziesz tam aktualny cennik i oddziały, w których wypożyczenie jest dostępne.<div><br></div><div>Chętnie wypożyczymy Ci również odzież przeciwdeszczową, blokadę tarczy, siatkę, tankbag itp. Cena to 100 Kč za cały zestaw/dzień (bez znaczenia, czy chcesz wypożyczyć wszystko, czy tylko coś z tego). To wyposażenie dodatkowe wypożyczamy tylko w oddziale z obsługą w Mezná koło Pelhřimova – odezwij się wcześniej, umówimy się. Zawsze płaci się z góry online – na miejscu nic się nie płaci.</div>'),
('cms_pages','48a316a8-08d3-4d8b-8006-fa8edaaf4215','title','a62ee5afc21f11cca6dfb44d1f6aefd6',NULL,
'12 zalet wypożyczenia motocykla w MotoGo24'),
('cms_pages','48a316a8-08d3-4d8b-8006-fa8edaaf4215','excerpt','1322246b45f915e842b836f5d059876a',NULL,
'Bez kaucji, bez limitu kilometrów, wyposażenie dla kierowcy w cenie i odbiór całodobowo w Mezná koło Pelhřimova i pod Brnem. Co dostaniesz w MotoGo24.'),
('cms_pages','48a316a8-08d3-4d8b-8006-fa8edaaf4215','content','f31713dca048ff530173b1d291f84701',NULL,
'<p style="margin-bottom: 8.0pt; line-height: 133%">Wypożyczenie motocykla to nie filozofia — ale to decyzja. Mnóstwo pytań, mnóstwo ofert, a każda wypożyczalnia obiecuje coś trochę innego. Spisaliśmy więc, co u nas dostaniesz i dlaczego uważamy, że w MotoGo24 jest lepiej niż gdziekolwiek indziej:</p>
<h2>1. Wypożyczamy każdemu — bez wymogów co do doświadczenia</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Większość wypożyczalni wymaga od Ciebie 2–3 lat posiadania prawa jazdy, kilku tysięcy przejechanych kilometrów, a czasem nawet powie Ci, w którą stronę możesz jechać. ;)</p>
<p style="margin-bottom: 8.0pt; line-height: 133%">My nie. Wystarczy, że masz ważne prawo jazdy odpowiedniej kategorii i chęć do jazdy. Początkujący ze świeżym dokumentem? Witaj. Doświadczony wyjadacz ze stu tysiącami km na liczniku? Też witaj.</p>
<h2>2. Bez kaucji. Bez wymówek.</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">To nas odróżnia od wszystkich wypożyczalni w&nbsp;Czechach. Jesteśmy jedyną wypożyczalnią motocykli w Czechach, która wypożycza całkowicie bez kaucji — i to już przy pierwszej rezerwacji.</p>
<p style="margin-bottom: 8.0pt; line-height: 133%">Nie musimy blokować dziesiątek tysięcy koron na Twojej karcie, nie pobieramy zaliczki, nie musisz nosić ze sobą gotówki.</p>
<p style="margin-bottom: 8.0pt; line-height: 133%">Wypożyczasz motocykl, ruszasz, zwracasz. Koniec. To, co zaoszczędzisz, możesz przeznaczyć na benzynę albo winiety.</p>
<h2>3. Rezerwujesz rano, po południu jedziesz</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Żadnego długiego czekania na potwierdzenie, żadnej dwutygodniowej rezerwacyjnej odysei. Rezerwujesz maszynę online, płacisz i w ciągu godziny możesz stać u nas z kaskiem w ręku. Rezerwację, umowę i wydanie załatwiamy praktycznie od ręki.</p>
<h2>4. Odbierasz i zwracasz kiedy chcesz — nawet o północy</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Jeśli chcesz ruszyć rano o 5 albo oddać motocykl w niedzielę późnym wieczorem, nie ma sprawy. To my dopasujemy się do Twojego planu, nie Ty do naszego.</p>
<h2>5. Wszystko załatwisz online, 24/7</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Żadnych papierów, żadnych kolejek, żadnego ustalania przez telefon. Wypełniasz rezerwację, wybierasz maszynę, termin i godzinę odbioru, wyposażenie, płacisz — a potem w każdej chwili sam/sama zmienisz rezerwację, kiedy tylko będziesz potrzebować.</p>
<h2>6. Kask, kurtka, spodnie, rękawice — wszystko w cenie</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Kompletne wyposażenie dla kierowcy jest w cenie wynajmu. Kask, kurtkę, spodnie i rękawice wypożyczysz u nas za darmo — nie musisz wieźć swoich rzeczy przez cały kraj ani niczym się przejmować.</p>
<p style="margin-bottom: 8.0pt; line-height: 133%">Przychodzisz, przebierasz się, jedziesz. I oszczędzasz tysiące koron, które inaczej wydałbyś/wydałabyś na własny sprzęt.</p>
<h2>7. Jedź do Włoch. Albo na Bałkany. Bez limitu kilometrów i ograniczeń.</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Na to pozwala mało która wypożyczalnia — naszym motocyklem jeździsz, gdzie chcesz, nawet poza UE. Wystarczy przestrzegać zakresu terytorialnego podanego na zielonej karcie.</p>
<p style="margin-bottom: 8.0pt; line-height: 133%">I nie pilnujemy Twoich kilometrów! Żadnych limitów, żadnych dopłat, żadnego stresu. Ciesz się wycieczką po swojemu — Alpy, Bałkany, Norwegia, wszędzie, gdzie obowiązuje zielona karta (nie obejmuje Białorusi, Iranu, Rosji, Serbii i Cypru).</p>
<h2>8. Wygodne zaplecze, nie polowe warunki</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">W Mezná koło Pelhřimova urządziliśmy siedzibę, w której będzie Ci przyjemnie. Znajdziesz tu:</p>
<p style="margin: 0cm 0cm 5pt 36pt; line-height: 133%;">• Przebieralnię — przebierzesz się w spokoju</p>
<p style="margin: 0cm 0cm 5pt 36pt; line-height: 133%;">• Toaletę — wygodnie</p>
<p style="margin: 0cm 0cm 5pt 36pt; line-height: 133%;">• Miejsce do siedzenia — przejrzysz plan trasy</p>
<p style="margin: 0cm 0cm 5pt 36pt; line-height: 133%;">• Wi-Fi — wyślesz e-mail lub pobierzesz mapy</p>
<p style="margin-bottom: 8.0pt; line-height: 133%">Po długiej drodze do nas możesz odsapnąć, zanim wskoczysz na siodło.</p>
<h2>9. Spokojna lokalizacja — bez miejskiego stresu</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Mieścimy się koło Pelhřimova, strategicznie między Pragą a Brnem, blisko autostrady D1. Żadnego kluczenia po jednokierunkowych uliczkach, żadnego szukania parkingu, żadnych opłat w centrum dużego miasta. Przyjeżdżasz, parkujesz obok nas, przejmujesz motocykl i jedziesz.</p>
<p style="margin-bottom: 8.0pt; line-height: 133%">Dla wielu osób to właśnie jeden z powodów, dla których wolą przyjechać do nas niż do Pragi czy Brna.</p>
<p style="margin-bottom: 8.0pt; line-height: 133%">A od września 2026 możesz też odebrać motocykl samodzielnie, całodobowo, w naszym oddziale samoobsługowym we Velké Němčice pod Brnem.</p>
<h2>10. Jesteśmy rodzinną wypożyczalnią i robimy to z sercem</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">To trudno zmierzyć, ale poznasz to od razu. Żadnego anonimowego call center, żadnego „proszę pobrać numerek i czekać”, żadnych formułek z firmowego podręcznika.</p>
<p style="margin-bottom: 8.0pt; line-height: 133%">Do każdego klienta podchodzimy indywidualnie i starannie dbamy o każdą maszynę. Jesteśmy my, Ty i motocykle. I to nas cieszy!</p>
<h2>11. Największa wypożyczalnia motocykli w regionie Vysočina</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">I jedna z największych w całych Czechach. Dzięki temu zawsze znajdziesz u nas motocykl, który Ci pasuje — także w szczycie sezonu, kiedy w wypożyczalniach często szuka się ostatniej wolnej sztuki. A naszą flotę stale powiększamy.</p>
<h2>12. Szeroki wybór — turystyczne, naked, supermoto i dziecięce</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Cała flota dla różnych kierowców i na różne okazje:</p>
<p style="margin: 0cm 0cm 5pt 36pt; line-height: 133%;">• Zaczynasz i chcesz czegoś łatwego w prowadzeniu? Mamy.</p>
<p style="margin: 0cm 0cm 5pt 36pt; line-height: 133%;">• Planujesz tysiąc km przez Alpy? Turystyk czeka.</p>
<p style="margin: 0cm 0cm 5pt 36pt; line-height: 133%;">• Chcesz poszaleć po bocznych drogach regionu Vysočina? Supermoto czeka na Ciebie.</p>
<p style="margin: 0cm 0cm 5pt 36pt; line-height: 133%;">• Syn albo córka muszą się wyszaleć? Mamy też prawdziwe motocykle dziecięce — jesteśmy jedyną wypożyczalnią w regionie z pełną flotą dziecięcą. U nas znajdziesz motocykl już od 3 lat.</p>
<h2 style="margin-top: 24.0pt">To jak — ruszasz?</h2>
<p style="margin-bottom: 8.0pt; line-height: 133%">Zrób <strong>pełny check-in online</strong>, a motocykl będzie już na Ciebie czekał. Godzina odbioru zależy tylko od Ciebie – nawet późnym wieczorem, w weekend czy w święto. A motocykl możesz zwrócić w dowolnym momencie ostatniego dnia wypożyczenia – choćby o północy.</p>
<p style="margin-top: 12.0pt; margin-right: 0cm; margin-bottom: 6.0pt; margin-left: 0cm"><a href="https://www.motogo24.cz/rezervace" rel="noopener" target="_blank"><strong>Zarezerwuj swój motocykl →</strong></a></p>
<p style="margin-bottom: 6.0pt">Albo najpierw <a href="https://www.motogo24.cz/katalog" rel="noopener" target="_blank">obejrzyj naszą flotę</a> i znajdź ten właściwy.</p>
<p style="margin-top: 12.0pt">Czekamy na Ciebie! 🏍️</p>'),
('cms_pages','c3356f4a-e608-4bca-b16d-dcee9dc6c101','title','2491987ce0dbd08d382dea38dda79b25',NULL,
'100% umowne pokrycie szkód: udział własny 0 Kč'),
('cms_pages','c3356f4a-e608-4bca-b16d-dcee9dc6c101','excerpt','63e66acc256ffa44408aa2653ef856a6',NULL,
'Jeśli uszkodzisz motocykl z własnej winy, w MotoGo24 Twój udział własny to 0 Kč. Kiedy pokrycie działa i czego nie obejmuje – kradzież, sprzęt, regulamin.'),
('cms_pages','c3356f4a-e608-4bca-b16d-dcee9dc6c101','content','cf99ac28a66dd0fa6fa6a69ef4e53200',NULL,
'<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Najpierw ta nieprzyjemna
część, o której niechętnie się mówi</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Planowanie wypożyczenia motocykla
to frajda. Podpisywanie umowy już nie bardzo. A większość ludzi zacina się właśnie
w jednym miejscu: „A co, jeśli rozbiję motocykl?”</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">To całkowicie uzasadnione
pytanie. Nawet banalna parkingowa wywrotka potrafi oznaczać rysy na baku,
ułamaną klamkę i otarte kufry. W wielu wypożyczalniach dowiesz się potem, że udział
własny to co najmniej 10 % wartości maszyny, minimum jakieś 20 albo 30 tysięcy koron. Do tego
kaucja, którą blokują Ci na karcie.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Właśnie to
uczucie chcieliśmy usunąć z wynajmu. Już wcześniej znieśliśmy kaucję. Teraz idziemy
o krok dalej.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Czym jest 100% umowne pokrycie
szkód</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Mówiąc
prosto: <strong>jeśli w czasie wynajmu uszkodzisz motocykl i będzie to Twoja wina, nie płacisz
odszkodowania. Twój udział własny to 0 Kč, a koszty ponosi MotoGo24.</strong></p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Dotyczy to
typowych sytuacji, które zdarzają się nawet doświadczonym kierowcom:</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• wypadek drogowy, który spowodowałeś,</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• upadek przy małej prędkości lub w terenie,</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• przewrócenie maszyny na parkingu lub podczas manewrowania,</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• uszkodzenie przy nieostrożnej obsłudze.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><br></p><p style="margin-bottom: 8.0pt; line-height: 115%">To po prostu należy do życia z motocyklem i my też tak to traktujemy.&nbsp;</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">I jeszcze jedna
sytuacja, o której warto wiedzieć: <strong>jeśli wypadek nie jest z Twojej winy</strong> – uderzy
w Ciebie ktoś inny, ktoś celowo uszkodzi maszynę, podczas wichury spadnie na nią
drzewo – <span style="font-weight: bold;">i tak nie odpowiadasz za szkodę. Rozlicza się ją z obowiązkowego ubezpieczenia OC
sprawcy.</span></p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Na jakich warunkach działa
pokrycie</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Żeby to
działało, potrzebujemy od Ciebie czterech rzeczy. To żadne pułapki, to
oczywistości:</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">1. <strong>Nie dochodzi do rażącego naruszenia warunków. </strong>Czyli:
nie jeździsz pod wpływem alkoholu ani środków odurzających, masz ważne prawo jazdy odpowiedniej kategorii, nie oddajesz motocykla nikomu, kto nie jest wpisany w umowie, nie bierzesz udziału w wyścigach ani zawodach i nie chodzi o umyślne działanie ani inne rażące naruszenie umowy lub regulaminu.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">2. <strong>Zgłaszasz to niezwłocznie. </strong>Zadzwoń do nas, gdy tylko
okoliczności na to pozwolą. Mamy linię SOS, a w aplikacji MotoGo24 zrobisz to kilkoma
dotknięciami.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">3. <strong>W razie wypadku wzywasz policję. </strong>Policja musi zbadać zdarzenie.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">4. <strong>Współpracujesz przy wyjaśnianiu. </strong>Zdjęcia, oświadczenie o
zdarzeniu drogowym, opis sytuacji. Nic więcej.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Jeśli to
spełnisz, z Twojej strony sprawa jest załatwiona.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Czego pokrycie nie obejmuje –
mówimy to otwarcie</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Nie chcemy, żeby
ktoś odkrył wyjątek dopiero, gdy stoi przy rozbitym motocyklu. Więc
otwarcie:</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong>Kradzież
nie jest objęta pokryciem. </strong>Tu zasady pozostają bez zmian: jeśli prawidłowo
zabezpieczysz maszynę (zablokowana kierownica, wyjęty kluczyk, publiczne oświetlone miejsce, na noc najlepiej strzeżony parking lub garaż, użycie blokady tarczy), a mimo to
zniknie, płacisz maksymalnie 30 000 Kč.&nbsp; To Ty musisz udowodnić, że maszyna była prawidłowo zabezpieczona. Jeśli naruszysz zasady zabezpieczenia (kluczyk w stacyjce, niezablokowana kierownica, brak blokady tarczy, parkowanie w nieoświetlonym miejscu), odpowiadasz do pełnej wartości rynkowej motocykla.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong>Wypożyczone
wyposażenie ma własne zasady. </strong>Kask, kurtka, rękawice, spodnie, kominiarka, kamizelka odblaskowa,
apteczka, dowód rejestracyjny – to wszystko dostajesz od nas i masz wypisane w protokole
przekazania. Jeśli wyposażenie zaginie lub nie zostanie zwrócone, płacisz za nie w pełnej wysokości. Jeśli
wróci uszkodzone ponad normalne zużycie, płacisz za naprawę lub przywrócenie
do pierwotnego stanu. Zwykłymi otarciami i zużyciem z jazdy oczywiście się nie zajmujemy – mówimy
o rozbitym kasku, rozerwanej kurtce czy brakujących spodniach.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong>Pokrycie
dotyczy motocykla, nie Ciebie i Twoich rzeczy. </strong>To nie jest ubezpieczenie zdrowia ani
ubezpieczenie Twojego własnego sprzętu. Własny kombinezon, kask, telefon w plecaku –
to już Twoja sprawa.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Dlaczego nie nazywamy tego
„autocasco”</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Dlatego, że to
nie jest ubezpieczenie i nieuczciwie byłoby tak to nazywać. <strong>MotoGo24 nie jest ubezpieczycielem</strong>,
a umowne pokrycie szkód nie jest ubezpieczeniem w rozumieniu ustawy o działalności ubezpieczeniowej.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><span style="font-weight: bold;">To umowne
porozumienie między nami a Tobą, którym dobrowolnie zrzekamy się prawa żądania od
Ciebie naprawienia szkody w motocyklu.&nbsp;</span> W praktyce wynik jest dla Ciebie <strong>lepszy</strong>. Przy klasycznym autocasco między Tobą a wypożyczalnią stoi jeszcze ubezpieczyciel – a gdy obniży świadczenie lub go odmówi, różnica zwykle zostaje po Twojej stronie. U nas nie ma żadnej trzeciej strony.&nbsp;</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Co robić, gdy coś się
stanie</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Zapisz to
sobie gdzieś, najlepiej w telefonie:</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">1. <strong>Zadbaj o bezpieczeństwo. </strong>Swoje, pasażera, innych
uczestników. Motocykl poczeka!</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">2. <strong>Dzwoń pod 155 lub 112, jeśli ktoś jest ranny.</strong></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">3. <strong>Zawsze wezwij policję </strong>(158, za granicą lokalna policja) – to warunek umownego pokrycia szkód.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">4. <strong>Sfotografuj wszystko. </strong>Uszkodzenia, położenie pojazdów, otoczenie,
tablice rejestracyjne.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">5. <strong>Odezwij się do nas. </strong>Telefonicznie lub przez
SOS w aplikacji. Przeprowadzimy Cię przez resztę.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Niczego nie naprawiaj
na własną rękę i bez uzgodnienia z nami nie używaj dalej maszyny.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Dlaczego to robimy</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Bo sami jesteśmy
motocyklistami i domyślamy się, jakie obawy chodzą Ci po głowie, nad czym się pewnie zastanawiasz i jakich usług byś oczekiwał/a:</p><p style="margin-bottom: 8.0pt; line-height: 115%">Na przykład wypożyczenia bez
kaucji. Bez absurdalnie surowej umowy. Bez czytania drobnego druku gdzieś w załącznikach. Bez tego, żeby przez cały czas wypożyczenia siedziało Ci w głowie „oby tylko go nie położyć, to by kosztowało majątek”.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Motocykl ma być
o wrażeniach z jazdy, a nie o straszeniu. Kalkulacje to od teraz nasze zmartwienie. Ty nie zawracaj sobie głowy i lepiej zaplanuj porządną wyprawę – niech będzie tego warta!</p><p style="margin-bottom: 8.0pt; line-height: 115%">To szerokiej drogi i mam nadzieję do zobaczenia wkrótce.</p><p style="margin-bottom: 8.0pt; line-height: 115%">Petra z MotoGo24</p>

<div style="border: none; border-bottom: solid #CCCCCC 1.0pt; padding: 0cm 0cm 6.0pt 0cm">

</div>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong><br></strong></p><p style="margin-bottom: 8.0pt; line-height: 115%"><strong>Chcesz
wypożyczyć motocykl? </strong>Rezerwację załatwisz online w kilka minut, bez kaucji, z pokryciem
szkód w cenie. Zajrzyj do&nbsp;<a href="https://www.motogo24.cz/katalog" rel="noopener" target="_blank">katalogu motocykli</a>&nbsp;lub pobierz aplikację
MotoGo24 (Google Play dla Androida i App Store dla iPhone’a).</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><em><span style="font-size: 9.5pt; line-height: 115%; color: #666666">Pełne i wiążące brzmienie warunków znajdziesz w regulaminie (Ogólnych Warunkach Handlowych) i w umowie najmu. Ten
artykuł jest streszczeniem dla lepszej orientacji, a nie dokumentem prawnym.</span></em></p>'),
('cms_pages','b54a6520-e56c-4991-ad5a-062342018e82','title','ca9abdb2e73c201a9e74aa99da5442fc',NULL,
'Motocykl bez kaucji? W MotoGo24 tak!'),
('cms_pages','b54a6520-e56c-4991-ad5a-062342018e82','excerpt','53d500fe76d85629db6d0fe134fb64ce',NULL,
'Gdzie indziej za duży motocykl wpłacasz zwykle 20–30 tys. Kč kaucji. W MotoGo24 nie płacisz jej nawet za pierwszym razem. Jak to działa i co przy szkodzie.'),
('cms_pages','b54a6520-e56c-4991-ad5a-062342018e82','content','69e829cb9bcc4f83905b56676d911001',NULL,
'<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">W&nbsp;zwykłych wypożyczalniach motocykli usłyszysz zdanie:</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><em><span style="font-size: 13.0pt; line-height: 141%; color: #1A1A1A">„Kaucja 20 000 Kč
poproszę. Zwrócimy po oddaniu motocykla.”</span></em></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">(a jeszcze możesz się modlić, żeby to była prawda)</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Według naszego przeglądu cenników 17 czeskich wypożyczalni (październik 2026) za duże motocykle wpłaca się zwrotną kaucję w wysokości 10–50 tys. Kč, najczęściej 20–30 tys. Są też wypożyczalnie, w których powiedzą Ci, że kaucji
nie pobierają — a potem niby mimochodem dowiesz się, że <strong>dopiero od trzeciego wynajmu</strong>.
Przy dwóch pierwszych po prostu musisz ją zapłacić. Czyli pech.</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Ale jesteśmy jeszcze my – rodzinna wypożyczalnia w&nbsp;sercu regionu Vysočina.
U nas usłyszysz:</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><em><span style="font-size: 13.0pt; line-height: 141%; color: #1A1A1A">„Kluczyki są
w&nbsp;stacyjce. Miłej jazdy.”</span></em></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Od razu. Przy pierwszym wynajmie. Bez wyjątku.</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Może teraz zastanawiasz się – jak to w ogóle możliwe?
Po prostu.</span></p>

<h2>Dlaczego w MotoGo24 nie pobieramy kaucji?</h2>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Wypożyczalnie pobierają kaucję z jednego powodu — <strong>ze strachu</strong>.
Strachu, że klient zniszczy motocykl, ukradnie go, nie odda. Kaucja to ich zabezpieczenie.
W ten sposób trzymają Cię w&nbsp;szachu. </span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">My tego strachu nie mamy. I nie dlatego, że jesteśmy
naiwni. Dlatego, że:</span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <strong><span style="color: #1A1A1A">Z każdym klientem
budujemy relację opartą na wzajemnym zaufaniu i szacunku.</span></strong><span style="color: #1A1A1A">
Dając Ci kluczyki bez kaucji, wierzymy, że oddasz nam motocykl w takim samym stanie.
A Ty wiesz, że u nas nigdzie nie pojawią się ukryte opłaty.</span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <strong><span style="color: #1A1A1A">Do każdego podchodzimy
indywidualnie.</span></strong><span style="color: #1A1A1A"> Nie jesteśmy siecią, w której jeden
formularz pasuje wszystkim. Przeczytamy Twoją wiadomość, omówimy z Tobą plany,
polecimy maszynę, która Ci pasuje, bierzemy pod uwagę Twoje potrzeby.</span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <strong><span style="color: #1A1A1A">Umowa i regulamin chronią obie
strony.</span></strong><span style="color: #1A1A1A"> Żadnego drobnego druku, żadnych
niespodzianek po zwrocie. Wszystkie ważne dokumenty firmy mamy udostępnione na
naszej stronie. Jesteśmy w pełni transparentni, więc dokładnie wiesz, co podpisujesz.</span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <strong><span style="color: #1A1A1A">Szczegółowo dokumentujemy
stan motocykla.</span></strong><span style="color: #1A1A1A"> Przed wypożyczeniem i przy zwrocie
fotografujemy maszynę ze wszystkich stron. Stan jest czarno na białym — żadnych sporów o to,
czy ta rysa już tam była, czy nie. A przede wszystkim – u nas nikogo nie nękamy z powodu drobnych
zadrapań.</span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <strong>Statystyka. </strong><em>„Zdecydowana większość motocyklistów
to uczciwi ludzie, którzy szanują motocykl. Karanie wszystkich z powodu kilku
wyjątków nie ma sensu."</em></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Więc gdy przyjdziesz do nas pierwszy raz, dostajesz motocykl <strong>na
takich samych warunkach jak stali klienci</strong>. Żadnego „dwie jazdy musisz odbyć jako
dowód, że jesteś w porządku”. Żadnego „kaucja 30 000 i Ci ufamy”.</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><strong><span style="color: #1A1A1A">Ufamy Ci od razu. Ale nie na ślepo — ufamy Ci na podstawie
otwartej komunikacji, jasnej umowy i wzajemnego szacunku.</span></strong></p>

<h2>Co to oznacza w praktyce</h2>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Przykład - chcesz wypożyczyć motocykl na weekend:</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><strong><span style="color: #1A1A1A">W innej wypożyczalni:</span></strong></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <span style="color: #1A1A1A">Wynajem: 5 500 Kč</span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <span style="color: #1A1A1A">Kaucja: 20 000 Kč zablokowane
na karcie</span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <span style="color: #1A1A1A">Łącznie wydane: <strong>25 500 Kč</strong></span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <span style="color: #1A1A1A">Po zwrocie: czekasz nawet 14–30
dni, aż bank zwolni kaucję</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><strong><span style="color: #1A1A1A">U nas:</span></strong></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <span style="color: #1A1A1A">Wynajem: 5 500 Kč</span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <span style="color: #1A1A1A">Kaucja: 0 Kč</span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <span style="color: #1A1A1A">Łącznie zainwestowane: <span style="font-weight: bold;">5</span><strong>&nbsp;500 Kč</strong></span></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 133%">• <span style="color: #1A1A1A">Po zwrocie: załatwione</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">I przyznaj - kiedy w ten weekend musisz opłacić wszystkie
koszty związane z motocyklową wyprawą w Alpy (benzyna, opłaty drogowe, noclegi,
jedzenie…), to różnica, gdy masz na karcie ponad 20&nbsp;000 Kč więcej,
jest naprawdę odczuwalna. </span></p>

<h2>A gdyby coś się stało?</h2>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Mamy jasne zasady na każdą sytuację — od porysowanego
plastiku po prawdziwy wypadek. Procedury są z góry określone w umowie i regulaminie,
niczego nie wymyślamy ad hoc. Zawsze rozmawiasz z konkretną osobą, a nie z call
center.</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Jak działa 100% umowne pokrycie szkód z udziałem własnym 0 Kč i czego nie obejmuje (kradzież, wypożyczone wyposażenie), znajdziesz w <a href="https://www.motogo24.cz/blog/zavadime-100-smluvni-kryti-skod">artykule o 100% umownym pokryciu szkód</a>. </span></p>

<h2>Dlaczego inni nie robią tego tak jak my</h2>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Bo to więcej pracy.</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><strong><span style="color: #1A1A1A">Dla większości wypożyczalni motocykli kaucja to znacznie prostsze
rozwiązanie.</span></strong> <span style="font-weight: bold;">Ale my w&nbsp;MotoGo24 nie idziemy na skróty, klient jest
dla nas na 1. miejscu. Wierzymy <span style="color: #1A1A1A">w&nbsp;Ciebie i w&nbsp;siebie.</span></span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">I to działa: ludzie wracają i nas polecają.</span></p>

<p style="margin-bottom: 9.0pt; line-height: 141%"><em><span style="color: #1A1A1A">„Wypożyczanie bez kaucji to nie słabość, to rewolucja w&nbsp;wypożyczaniu
motocykli.”</span></em></p>

<h2>A teraz Ty!</h2>

<p style="margin-bottom: 9.0pt; line-height: 141%"><span style="color: #1A1A1A">Jeśli chcesz wypożyczyć motocykl bez stresu i bez niepotrzebnie zablokowanych
pieniędzy, zajrzyj do naszego katalogu i wybierz motocykl według własnego gustu. </span></p>

<p style="margin-top: 12.0pt; margin-right: 0cm; margin-bottom: 6.0pt; margin-left: 0cm"><a href="https://www.motogo24.cz/katalog" rel="noopener" target="_blank"><strong>🏍
Wybierz motocykl →</strong></a></p>'),
('cms_pages','2c803b4d-c0d0-4412-a43c-4948d45b9b45','title','30d7ac2e3adfb140d1acf2f5c7915877',NULL,
'Jaki motocykl dla początkującego? Poradnik A2 i A'),
('cms_pages','2c803b4d-c0d0-4412-a43c-4948d45b9b45','excerpt','1dcad946efbcb650696a9f17db73fba8',NULL,
'Jak wybrać pierwszy motocykl według prawa jazdy A1, A2 lub A, wysokości siedzenia i masy – i dlaczego najpierw go wypożyczyć. Typy z naszej floty.'),
('cms_pages','2c803b4d-c0d0-4412-a43c-4948d45b9b45','content','f671a8e97f60a21ec60daa95bfd8e44b',NULL,
'<p>Wybór pierwszego motocykla potrafi zaskoczyć. Katalogi pełne są liczb, każdy znajomy radzi co innego, a w internecie przeczytasz, że „poniżej 100 koni nie ma sensu". Nie daj się nastraszyć — początek z motocyklem to przede wszystkim wybór maszyny, która Ci pasuje i przy której będziesz czuć się pewnie (ale nie za bardzo). Przejdźmy przez to po kolei.</p>
<h3>Najpierw prawo jazdy: czym właściwie możesz jeździć?</h3>
<p>To absolutna podstawa, bo prawo jazdy decyduje, z czego w ogóle wybierasz:</p>
<p><strong>Kategoria A1</strong> (od 16 lat) — lekkie motocykle do 125 ccm i 11 kW. Idealny pierwszy krok dla najmłodszych kierowców.</p>
<p><strong>Kategoria A2</strong> (od 18 lat) — motocykle do 35 kW (47 koni) ze stosunkiem mocy do masy do 0,2 kW/kg. To dziś najczęstszy start dorosłego początkującego i istnieje mnóstwo świetnych maszyn właśnie w tej kategorii.</p>
<p><strong>Kategoria A</strong> (od 24 lat lub od 20 lat po dwóch latach z A2) — motocykle bez ograniczenia mocy. Otwiera drzwi także do dużych maszyn, ale uwaga: pełna moc w rękach początkującego to nie zaleta, raczej ryzyko.</p>
<p>Jeśli właśnie robisz A2, to nie jest żaden „gorszy" okres, który trzeba przetrwać. Motocykle do 35 kW są dziś tak udane, że wiele osób zostaje przy nich latami (albo całe życie), bo po prostu im wystarczają i sprawiają frajdę.</p>
<h3>Cztery rzeczy ważniejsze niż moc</h3>
<p>Początkujący często skupiają się na koniach. Tymczasem przy pierwszym motocyklu ważniejsze są te cztery rzeczy:</p>
<p><strong>Wysokość siedzenia i sięganie do ziemi.</strong> Gdy pewnie sięgasz stopami do ziemi, czujesz się swobodnie przy przepychaniu, cofaniu i zatrzymaniu na skrzyżowaniu. Motocykl, na którym stoisz „na palcach", odbiera pewność — a pewność to dla początkującego wszystko. Niskie siedzenie (około 80 cm i mniej) to przy pierwszej maszynie duża zaleta.</p>
<p><strong>Masa i prowadzenie.</strong> Lżejszy motocykl wybacza błędy, łatwiej nim manewrować przy małych prędkościach, a gdy przypadkiem położysz go na parkingu, podniesiesz go sam. Ciężkie maszyny są stabilne w czasie jazdy, ale na postoju i przy przestawianiu dają w kość.</p>
<p><strong>Charakter silnika.</strong> Na początek lepszy jest silnik, który ciągnie płynnie i przewidywalnie, niż nerwowa maszyna, która „kopie" przy każdym dodaniu gazu. Chcesz skupić się na drodze, a nie walczyć z manetką.</p>
<p><strong>Pozycja.</strong> Wyprostowana, naturalna pozycja (typowa dla motocykli naked i turystycznych enduro) daje lepszy przegląd sytuacji na drodze i mniej męczy niż sportowa, zgięta nad bakiem. Na pierwszy motocykl i zwykłą jazdę wyprostowana pozycja to oczywisty wybór.</p>
<h3>Jaki typ motocykla dla początkującego?</h3>
<p><strong>Motocykle naked</strong> — chyba najbardziej uniwersalny start. Wyprostowana pozycja, czytelna obsługa, dobre w mieście i na bocznych drogach. Świetny pierwszy wybór dla kogoś, kto chce jeden motocykl do wszystkiego.</p>
<p><strong>Turystyczne enduro</strong> — wyższa pozycja z doskonałą widocznością, wygoda także na dłuższych trasach, a przy tym dobrze się nimi manewruje. Pasują tym, którzy od początku myślą też o wycieczkach.</p>
<p><strong>Mniejsze cruisery i bobbery</strong> — niskie siedzenie, wygodnie ułożone nogi, silnik ciągnący od dołu. Świetne dla kogoś, kto nie chce się ścigać, tylko cieszyć się spokojną jazdą i stylem. Niska pozycja daje też pewność niższym kierowcom.</p>
<p>Czego na początku raczej unikać: ostrych supersportów (bezkompromisowa pozycja, nerwowy silnik) i ciężkich maszyn o dużej pojemności (masa przy manewrowaniu). Na nie przyjdzie czas później, gdy będziesz mieć trochę kilometrów za sobą.</p>
<h3>Najlepsza rada na koniec: nie kupuj, wypożycz</h3>
<p>A teraz najważniejsze, czego większość poradników Ci nie powie: <strong>pierwszego motocykla nie musisz od razu kupować.</strong> Zakup to duże zobowiązanie — wybierasz maszynę, o której jeszcze nie wiesz, czy Ci będzie pasować, wydajesz na nią dziesiątki tysięcy, doliczasz wyposażenie, ubezpieczenie, serwis. A za rok może się okazać, że chcesz czegoś zupełnie innego.</p>
<p>Wypożyczenie daje Ci to, co najcenniejsze — <strong>możliwość wypróbowania.</strong> W jeden sezon przejedziesz u nas więcej typów motocykli, niż kiedykolwiek będziesz mieć na własność, i dowiesz się, co Ci naprawdę pasuje: czy wolisz naked, turystyka, czy wciągnie Cię spokojna jazda cruiserem. Dopiero wtedy ma sens myśleć o własnej maszynie — i będziesz dokładnie wiedzieć, jakiej chcesz.</p><p>W MotoGo24 znikają też wszystkie zmartwienia, które najbardziej zniechęcają początkujących: <strong>nie wpłacasz żadnej kaucji</strong>, kompletne <strong>wyposażenie jest w cenie</strong> (kask, kominiarka, kurtka, spodnie i rękawice — nie musisz kupować niczego drogiego z powodu kilku przejażdżek), a rezerwację załatwisz <strong>online razem z płatnością w kilka minut</strong>.</p><p>Wystarczy, że masz 18 lat, chęć przejechania się maszyną i oczywiście ważne prawo jazdy odpowiedniej kategorii (zależnie od motocykla, który chcesz wypożyczyć). I nie musisz się bać, wypożyczamy każdemu - także temu, kto ma prawo jazdy dopiero od niedawna.&nbsp;</p><h3>Nasze typy dla początkujących i A2</h3><p>Z naszej floty na pierwsze jazdy polecilibyśmy:</p><p><strong>Voge 500DSX</strong> — turystyczne enduro na prawo jazdy A2. Przyjazny dwucylindrowiec, który wybacza błędy, wygodna wyprostowana pozycja i świetna widoczność. Idealny, gdy chcesz jeden motocykl na boczne drogi i wycieczki.</p><p><strong>Benelli TRK 502 X</strong> — turystyczne enduro, ulubiony wybór początkujących na całym świecie. Stabilne, wygodne na dłuższych trasach, z pozycją dającą świetny przegląd sytuacji na drodze. Jeśli od początku myślisz też o podróżach, to pewniak.</p><p><strong>Jawa RVM 500 Adventure</strong> — przygodowa maszyna dla A2 z tradycyjną marką na baku. Wyprostowana pozycja, uniwersalny charakter na asfalt i lżejszy teren, dla kogoś, kto chce wszechstronny motocykl i kibicuje Jawie.</p><p><strong>Royal Enfield Shotgun 650</strong> — stylowy bobber, którego opanujesz także z A2. Jedno z najniższych siedzeń w naszej flocie (795 mm), więc pewnie sięgniesz stopami do ziemi, i silnik, który ciągnie spokojnie i przewidywalnie. Dla kogoś, kto chce przede wszystkim luzu i stylu.</p><p>A jeśli nie wiesz, co wybrać, <strong>napisz do nas lub zadzwoń</strong> — doradzimy Ci w zależności od tego, jakie masz prawo jazdy, ile mierzysz i jak chcesz jeździć. Wspólnie wybierzemy maszynę, na której od pierwszej chwili poczujesz się pewnie.</p><p>







</p><p>Petra z MotoGo24</p>'),
('cms_pages','30595eae-9ca4-4161-aec1-43d53ff0d953','title','530de83d94f024ae6de380064e05dd36',NULL,
'Wypożyczenie motocykla dla dziecka: od ilu lat zacząć'),
('cms_pages','30595eae-9ca4-4161-aec1-43d53ff0d953','excerpt','1b86b3d694413b1a3619cdd6a231d100',NULL,
'Od ilu lat na motocykl, jak poznać, że dziecko jest gotowe, i gdzie może jeździć. Motocykle dziecięce od 3–4 lat w Mezná koło Pelhřimova.'),
('cms_pages','30595eae-9ca4-4161-aec1-43d53ff0d953','content','c6eab38736196f85568650618a950068',NULL,
'<section aria-labelledby="blog-content"><p>Nawet&nbsp;jeśli jeszcze nie wiesz, dokąd je kiedyś zaprowadzi...</p><p>Niektóre marzenia słychać wcześniej, niż dziecko potrafi je samo nazwać. Wyczytasz je z&nbsp;oczu, które rozbłyskują za każdym razem, gdy obok przejeżdża motocykl. Brzmią w&nbsp;pytaniach, które wciąż się powtarzają. Znajdziesz je w&nbsp;rysunkach, na których pojawiają się koła i&nbsp;kierownice.</p><p>Może masz w domu chłopca lub dziewczynkę, którzy mówią o&nbsp;motocyklach od rana do wieczora. I&nbsp;może chodzą Ci po głowie te same pytania, co wielu innym rodzicom:</p><p><ul><li>Czy to bezpieczne?</li><li>Czy mu/jej to nie przejdzie?</li><li>Czy warto w to inwestować?</li></ul></p><p>To całkowicie zrozumiałe obawy. I&nbsp;właśnie dlatego istnieje prosty pierwszy krok, który pozwoli Ci wesprzeć dziecięce marzenie&nbsp; - bez zbędnego ryzyka i&nbsp;bez dużych wydatków.</p><p><span style="font-size: 1.2em; font-weight: 700;">Dziecięce marzenie nie musi od razu oznaczać dużej inwestycji</span></p><p>Zakup pierwszego motocykla to niemały wydatek. Cena maszyny, całe wyposażenie, koszty serwisu, przechowywanie…a przy tym nikt nie potrafi powiedzieć, czy zainteresowanie potrwa miesiąc, rok czy całe życie.</p></section><section aria-labelledby="blog-content2"><h2><span style="font-size: 14px; font-weight: normal; text-decoration-line: underline;">Wypożyczenie motocykla daje rodzicom swobodę:</span></h2><p><ul><li>Niezobowiązująco sprawdzić, czy dziecko naprawdę będzie lubiło jeździć.</li><li>Nie obciążać domowego budżetu bardziej, niż to konieczne.</li><li>Nie przechowywać w domu maszyny, która po pół roku pokryje się kurzem.</li></ul></p><p>Dziecko może dotknąć motocykla, przejechać się, poczuć radość z&nbsp;jazdy – a&nbsp;dopiero potem zdecydować, co dalej.&nbsp;Kiedy dziecko może próbować, nie musi się bać.&nbsp;Wypożyczenie motocykla tworzy bezpieczną przestrzeń do odkrywania.</p><p>Bez presji.</p><p>Bez oczekiwań.</p><p>Bez nacisku w stylu: „Skoro już to kupiliśmy, to musisz jeździć!”</p><p>Dziecko samo poczuje, czy chce kontynuować. A Ty zyskasz pewność, że ewentualne kolejne kroki mają sens.</p><h3>Pierwszy motocykl to nie tylko&nbsp;jeżdżenie</h3><p>Dla wielu dzieci pierwsza jazda to znacznie więcej niż zabawa.</p><p>To ruch.</p><p>To sport.</p><p>To przygoda.</p><p><span style="text-decoration-line: underline;">Podczas jazdy dzieci w naturalny sposób uczą się:</span></p><p><ul><li><span style="font-weight: bold;">koncentracji;</span></li><li><span style="font-weight: bold;">szacunku do&nbsp;zasad i&nbsp;poleceń;</span></li><li><span style="font-weight: bold;">odpowiedzialności;</span></li><li><span style="font-weight: bold;">dostrzegania własnych granic;</span></li><li><span style="font-weight: bold;">pracy z&nbsp;równowagą i&nbsp;balansem.</span></li></ul></p><p>Do tego aktywnie <span style="font-weight: bold;">spędzają czas na dworze, ruszają się, angażują całe ciało i&nbsp;budują zdrową relację z&nbsp;ruchem.</span></p><p>Nie chodzi tylko o&nbsp;„kręcenie gazem”. Chodzi o&nbsp;<span style="font-weight: bold;">koordynację rąk i&nbsp;nóg, pracę ze środkiem ciężkości, reakcje na teren oraz&nbsp;umiejętność obserwowania otoczenia i&nbsp;właściwego przewidywania.</span></p><p>Dzięki jeździe <span style="font-weight: bold;">nabierają też pewności siebie. Radości z&nbsp;tego, że coś im się udało</span>. I&nbsp;poczucia, że rodzice w nie wierzą i&nbsp;je wspierają.</p><p><span style="font-weight: bold;">To wszystko są doświadczenia, które przydadzą się dzieciom niezależnie od tego, czy zostaną przy&nbsp;motocyklach, czy nie.</span></p><p><span style="font-size: 1.2em; font-weight: 700;">Rodzice nie muszą być motocyklistami</span></p><p>Może sam nigdy nie usiądziesz za kierownicą motocykla. Może w ogóle się na motocyklach nie znasz. To zupełnie nie szkodzi.</p><p>Wspieranie dziecięcego marzenia nie oznacza, że musisz znać typy silników czy wszystkie marki. Wystarczy chcieć dać dziecku szansę spróbowania czegoś nowego. O całą resztę zadbamy my.</p><p><span style="font-size: 1.2em; font-weight: 700;">U&nbsp;nas dzieci mogą bezpiecznie wypróbować swoje marzenie</span></p><p>W&nbsp;wypożyczalni motocykli MotoGo24 oferujemy wypożyczenie motocykli dziecięcych na pierwsze doświadczenia i&nbsp;dalsze postępy.&nbsp;<strong>Pomożemy Ci w wyborze, wyjaśnimy obsługę, dobierzemy wyposażenie ochronne, polecimy odpowiednie miejsca do jazdy.</strong></p><p>Na motocyklach dziecięcych wolno jeździć tylko na&nbsp;zamkniętym, bezpiecznym terenie poza drogami, ścieżkami i&nbsp;chodnikami, zawsze pod nadzorem osoby dorosłej i&nbsp;w&nbsp;wyposażeniu ochronnym (kask, rękawice, spodnie motocyklowe i&nbsp;solidne obuwie); najemcą jest zawsze przedstawiciel ustawowy w wieku powyżej 18 lat. W&nbsp;Mezná koło&nbsp;Pelhřimova wypożyczamy Yamahę PW 50 (od 3–4 lat), KTM SX 50 Replica (od 5–6 lat) i&nbsp;Husqvarnę TC 65 (9–12 lat).</p><p>Naszym celem nie jest, by z&nbsp;każdego dziecka wyrósł zawodnik. Naszym celem jest, by dzieci mogły bezpiecznie spróbować tego, co je pociąga.</p><p><span style="font-size: 1.2em; font-weight: 700;">Kiedy dziecko jest gotowe na pierwszy motocykl? Czy istnieje idealny wiek?</span></p><p>Nie ma jednej uniwersalnej liczby, która obowiązywałaby wszystkie dzieci. Ogólnie jednak pierwsze doświadczenia z&nbsp;małymi motocyklami dziecięcymi przypadają mniej więcej:</p><p><ul><li>najwcześniej od 3–4 lat;</li><li>najlepiej od 5–6 lat.&nbsp;</li></ul></p><p><span style="font-weight: bold;">Ważniejsza od samego wieku jest ogólna dojrzałość dziecka – zarówno psychiczna, jak i fizyczna.</span></p><p><span style="text-decoration-line: underline;">Dziecko powinno najlepiej:</span></p><ul><li>umieć dobrze jeździć na rowerze (utrzymywać równowagę i&nbsp;koordynować ruchy);</li><li>rozumieć proste polecenia i&nbsp;zasady;</li><li>szanować dorosłego, który je prowadzi i&nbsp;nadzoruje;</li><li>potrafić się przez chwilę skupić;</li><li>rozumieć, że elementy ochronne są konieczne dla jego bezpieczeństwa.</li></ul><p><span style="font-size: 1.2em; font-weight: 700;">Na zakończenie</span></p><p>Wielkie rzeczy często zaczynają się niepozornie.</p><p>Jedną jazdą. Jedną próbą.</p><p><strong>Jeśli chcesz wesprzeć marzenie swojego małego motocyklisty lub małej motocyklistki, chętnie Ci w&nbsp;tym pomożemy.</strong></p><p>Odezwij się do nas, a&nbsp;wspólnie wybierzemy motocykl odpowiadający umiejętnościom i&nbsp;predyspozycjom dziecka.</p><p>Czekamy na Ciebie!</p><p>Petra z MotoGo24</p></section>'),
('cms_pages','bd6dece7-5a8c-44fb-8221-31cee3aa7c76','title','f245073119a3f9130a756173da18c55f',NULL,
'Motocyklowe wesele: historia i porady o motocyklach'),
('cms_pages','bd6dece7-5a8c-44fb-8221-31cee3aa7c76','excerpt','ad700effc69c7e1b3f4722768661ea96',NULL,
'Ślub na motocyklach? Historia Dáši i Lukáša, pięć powodów na motocyklowe wesele i jak w MotoGo24 zamówić kilka motocykli naraz ze zniżką ślubną.'),
('cms_pages','bd6dece7-5a8c-44fb-8221-31cee3aa7c76','content','a67a9d121d8c8271c1b02c32f75bfe0a',NULL,
'<p style="margin-bottom: 5.0pt; text-align: justify"><span style="color: rgb(26, 26, 26);">Ryk maszyn przed kościołem. Podekscytowani
weselnicy. Promienie słońca padające na dachy okolicznych budynków. Rudowłosa panna młoda
w białej sukni powiewającej na wietrze. Pan młody z&nbsp;lekko nerwowym, ale ciepłym
uśmiechem. Dziecięcy śmiech i zaciekawione spojrzenia przechodniów.</span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Nie daj się zwieść. To nie scena
z&nbsp;filmu, lecz prawdziwe <b>motocyklowe wesele</b>.</span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">U nas w MotoGo24 zawsze mówimy, że wolność
można wypożyczyć — że każdy motocykl to Twój bilet do&nbsp;przygody i
przeżyć, których się nie zapomina. </span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Ale jeszcze Ci nie zdradziliśmy, że <b>wolność
możesz razem z&nbsp;nami także</b> <b>zakończyć</b>. I to dosłownie.</span> <b><span style="color: #1A1A1A">Kiedy na dwóch kołach pan młody z panną młodą mówią sobie TAK,
jedna jazda się kończy — a zaczyna ta wspólna.</span></b><span style="color: #1A1A1A">
Bardziej bajkowa. Głośniejsza. Prawdziwsza.<b> </b></span></p>

<h2 style="text-align: justify"><span style="font-size: 14.0pt">Ten artykuł
nie powstał przypadkiem</span></h2>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Stoją za nim <b>nasi przyjaciele</b>. Dáša
z&nbsp;Lukášem. Para tak bardzo sobą, otwarta, serdeczna i pełna energii, jak tylko
możesz sobie wyobrazić. </span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Nie chcieli ślubu dlatego, że „tak wypada”.
Czekali latami, choć otoczenie często im powtarzało: już czas.  <b>Postanowili zrobić wesele po swojemu — w
chwili, gdy nikt już się go nie spodziewał.</b></span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">A do tego w&nbsp;terminie, w którym nikt nie chce
udzielać ślubów. 1 maja. Święto państwowe. Podobno się nie da. Ale ta dwójka jest dowodem
na to, że wszystko się da i że wieloletnia miłość może przenosić góry.</span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Poza wzorcami, poza tabelkami, poza szablonem.</span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Choć ceremonia z powodu niestandardowego terminu
musiała odbyć się w&nbsp;kościele, nie zrezygnowali ze swojej pasji – motocykli. Teraz pewnie
myślisz: „Jak można pogodzić motocykle z&nbsp;kościołem?” Odpowiedź brzmi: „Zaskakująco
dobrze.” Ślub był niesamowity. Pełen emocji, radości, nieoczekiwanych zwrotów i pachnący
bzem. </span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><b><span style="font-size: 14.0pt; line-height: 133%">Dlaczego motocyklowe
wesele? 5 powodów, które Cię przekonają</span></b></p>

<h3 style="margin-top: 13.0pt; text-align: justify">1. Jest autentyczne. To nie
poza.</h3>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">W motocyklowym weselu nie chodzi o to, by postawić
motocykl w kącie i sfotografować obok niego pannę młodą. <b>Chodzi o to, że motocykle są
częścią Twojego życia — i tego dnia też.</b> Nie dopasowujesz się do tradycji.
<i>Dopasowujesz tradycje do siebie.</i></span></p>

<h3 style="margin-top: 13.0pt; text-align: justify">2. Jest niezapomniane dla
każdego</h3>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">O zwykłym weselu zapomina się po miesiącu. <b>Motocyklowe
wesele wspomina się latami.</b> Ogłuszający przyjazd kolumny motocykli, zapach
benzyny i skóry, niecodzienny wygląd gości. To chwile, w których serce zaczyna bić szybciej nawet
tym, którzy nigdy nie polubili motocykli.</span></p>

<h3 style="margin-top: 13.0pt; text-align: justify">3. Przełamuje sztywność — w naturalny sposób</h3>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Nikt nie sprawdza, czy wszystko jest zgodnie z
protokołem. Ważniejsze są <b>przeżycia.</b> Żadnego wymuszonego tańca, żadnego stresu z
rozsadzaniem gości. Zamiast weselnego teatru masz prawdziwe chwile — te, na
których naprawdę zależy.</span></p>

<h3 style="margin-top: 13.0pt; text-align: justify">4. Doskonała oprawa wizualna</h3>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Otwarty krajobraz o zachodzie słońca. Motocykle zaparkowane
w&nbsp;alei czereśni. Kaski położone obok siebie w trawie. <b>Zdjęcia z motocyklowego
wesela to nie dokumentacja, to </b><i>historia</i> — filmowo mocna, niesamowicie
wyrazista.</span></p>

<h3 style="margin-top: 13.0pt; text-align: justify">5. Wysyła w świat jasny przekaz:
To jesteśmy my.</h3>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><b><span style="color: #1A1A1A">Motocyklowe wesele mówi: nie udajemy
niczego, czym nie jesteśmy.</span></b><span style="color: #1A1A1A"> To jest nasza pasja,
nasza wolność, nasza miłość. A kogo to nie zachwyciło… ten chyba nie nadaje na naszych
falach. </span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">To nie musi być skórzana kamizelka zamiast marynarki i ceremonia
na torze motocrossowym. <b>Może być delikatne, stylowe, dzikie, romantyczne albo całkiem
minimalistyczne…</b></span></p>

<h2 style="text-align: justify"><span style="font-size: 14.0pt">Czego się tego
dnia nauczyliśmy?</span></h2>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Że <b>idealne wesele nie istnieje</b> —
bo ideał to nuda.</span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Że <b>autentyczne wesele to to</b>, w którym jest
wszystko, co tworzy Twoją historię. <i>Nawet jeśli z zewnątrz może się wydawać, że to
do siebie nie pasuje.</i></span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Że <b>najmocniejszych chwil</b> nie da się
zaplanować. Trzeba im tylko stworzyć przestrzeń.</span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Że <b>ludzie, którzy Cię kochają, pójdą wszędzie.</b>
Także do kościoła. Także na pole. Także w błoto dla zdjęcia pod kwitnącą czereśnią.</span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">I że <b>motocykl na weselu</b> to nie bunt —
to tylko sposób, by powiedzieć: <i>to jestem ja.</i></span></p>

<h2 style="text-align: justify"><span style="font-size: 14.0pt">Na zakończenie — od nas
z MotoGo24</span></h2>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Jeśli wiesz, że motocykle będą częścią Twojego
wielkiego dnia — <b>warto planować z wyprzedzeniem.</b> Nie tylko po to, by ograniczyć
stres, ale też po to, by zapewnić wystarczającą liczbę motocykli dla wszystkich biorących udział
motocyklistów. </span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">W MotoGo24 mamy doświadczenie z rezerwacjami
weselnymi. <b>Kilka motocykli naraz. W sezonie, poza sezonem, na dzień, na weekend.</b>
Zależy od Ciebie.</span></p>

<p style="margin-bottom: 8.0pt; text-align: justify; line-height: 133%"><span style="color: #1A1A1A">Wystarczy napisać na </span><a href="mailto:info@motogo24.cz" rel="noopener" target="_blank">info@motogo24.cz</a><span style="color: #1A1A1A">,
jak to sobie wyobrażasz. Albo zadzwoń, wszystko ustalimy i chętnie przy
rezerwacji większej liczby motocykli wyczarujemy dla Ciebie zniżkę weselną. </span><span style="font-family: &quot;Segoe UI Emoji&quot;,sans-serif; color: #1A1A1A">😉</span></p>

<p style="margin-top: 12.0pt; text-align: justify"><span style="color: #1A1A1A">Powodzenia i czekamy na Ciebie! </span></p>

<p style="margin-top: 12.0pt; text-align: justify"><span style="color: #1A1A1A">Petra z&nbsp;MotoGo24 🤘❤️</span></p>

<p style="margin-top: 12.0pt; margin-right: 0cm; margin-bottom: 6.0pt; margin-left: 0cm; text-align: justify"><a href="https://www.motogo24.cz/kontakt" rel="noopener" target="_blank"><b>Zarezerwuj motocykle na wesele →</b></a></p>'),
('cms_pages','901e4e63-1e1a-4d05-9a3b-1b07b2ccf39b','title','094be68e79cfdd9a0ec2689390b729de',NULL,
'Wolność można wypożyczyć: jak powstało MotoGo24'),
('cms_pages','901e4e63-1e1a-4d05-9a3b-1b07b2ccf39b','excerpt','78a614704840abeca53c54077f7aef72',NULL,
'Historia rodzinnej wypożyczalni motocykli MotoGo24: jak z rozmów przy kieliszku wina i jednego letniego wieczoru w Rudawach zrodziła się wypożyczalnia.'),
('cms_pages','901e4e63-1e1a-4d05-9a3b-1b07b2ccf39b','content','19b0c78e49258e2c48233628ef142968',NULL,
'<section aria-labelledby="blog-content"><p>Nie zaczęło się od biznesplanu. Ani od tabelki w&nbsp;Excelu. Ani od wizji szybkiego wzrostu.</p><p>Każdy porządny biznes powinien zaczynać się od&nbsp;dobrego planu. Tak przynajmniej wszędzie piszą.</p><p>U&nbsp;nas jednak wszystko zaczęło się od kilku zwyczajnych rozmów z&nbsp;mężem. Wieczorem, przy kieliszku wina.</p><p>Zmęczeni po ciężkich dniach, z&nbsp;głowami pełnymi myśli, zadawaliśmy sobie proste pytanie: co można by robić, żeby czuć się bardziej sobą. Rozmawialiśmy o&nbsp;tym, że czas płynie. O&nbsp;tym, że wiele rzeczy ma sens tylko wtedy, gdy człowiek naprawdę nimi żyje. A&nbsp;także o&nbsp;marzeniach i&nbsp;o tym, że mają jedną nieprzyjemną cechę – gdy długo je odkładamy, zaczynają ciążyć.</p><p>Motocykle nigdy nie były u&nbsp;nas w domu tylko hobby. Raczej pasją. A&nbsp;także sposobem na oczyszczenie głowy. Na motocyklu o niczym się nie myśli. Nie trzeba się kreować, niczego tłumaczyć, niczego udowadniać. Problemy zostawiasz za sobą i po prostu jedziesz. Czujesz drogę, wiatr, dźwięki krajobrazu. Jesteś tu i&nbsp;teraz.</p><p>Tylko że gdy urodziła się nam córka, motocykl poszedł w odstawkę. Potem urodziły się kolejne dzieci. Minęły lata, w których w pełni poświęcaliśmy się rodzinie, a&nbsp;nasz wolny czas praktycznie równał się zeru.</p><p>Stopniowo, gdy dzieci dorastały, pojawiały się pierwsze wolne chwile. I&nbsp;przyszedł zakup nowego motocykla.</p><p>Znów zaczęliśmy jeździć. Robić wycieczki. Odkrywać nowe miejsca. I&nbsp;na nowo zakochaliśmy się w tym uczuciu, gdy wsiadasz na maszynę, a&nbsp;cała reszta na kilka godzin przestaje istnieć.</p><p>Coraz bardziej uświadamialiśmy sobie, jak bardzo brakowało nam tych chwil. A&nbsp;także, jaka to szkoda, że więcej ludzi nie może sobie na nie pozwolić.</p><p>Nie każdy ma możliwość mieć własny motocykl.</p><p>Nie każdy ma go gdzie parkować.</p><p>Nie każdego stać, by kupić go „tylko na próbę”.</p><p>I&nbsp;gdzieś między tymi rozważaniami pojawiło się pytanie: a gdyby istniał sposób, żeby przekazywać to uczucie dalej?</p><p>Tak, żeby człowiek czuł się mile widziany. Żeby mógł bez obaw zapytać. Żeby mógł wypożyczyć motocykl choćby tylko na kilka godzin. Tak po prostu, dla przyjemności.</p><p>Wtedy to była tylko myśl. Delikatny szkic marzenia.</p><p>A&nbsp;potem przyszło pewne lato. Babcia zaproponowała, że popilnuje dzieci.&nbsp; Nagle mieliśmy cztery dni tylko dla siebie.</p></section><section aria-labelledby="blog-content2"><p>W domu było mnóstwo pracy i&nbsp;odkładanych obowiązków. Mimo to powiedzieliśmy sobie: teraz wyjeżdżamy. Spakowaliśmy plecak, wsiedliśmy na motocykl i&nbsp;ruszyliśmy. Bez planu.&nbsp; Bez harmonogramu. Miejsce wybraliśmy dopiero po drodze. Padło na Rudawy.</p><p>To było jak powrót w&nbsp;czasie. Czułam się, jakbym znów miała osiemnaście lat. Lekkość. Radość zabawy. Cisza w&nbsp;głowie. Żadnych oczekiwań.</p><p>Wieczorem siedzieliśmy na zewnątrz z&nbsp;przyjaciółmi, dyskutowaliśmy, graliśmy w ping-ponga i&nbsp;popijaliśmy. Wszystko było dokładnie tak, jak być powinno. I&nbsp;wtedy podszedł do nas obcy mężczyzna.</p><p>Pytał, czy to nasze motocykle. Opowiadał, że jest z&nbsp;Holandii, w domu jeździ cały czas, ale tutaj przyjechał z&nbsp;rodziną samochodem. Że góry i&nbsp;zakręty dookoła są przepiękne. I&nbsp;że strasznie chciałby się przejechać.</p><p>Tylko że w okolicy nie znalazł żadnej wypożyczalni. Najbliższa podobno dopiero w&nbsp;Pradze.</p><p>Gdy dowiedział się, że motocykle są nasze, widać było po nim rozczarowanie.&nbsp; Podziękował i&nbsp;chciał odejść.&nbsp;</p><p>Mąż spojrzał na mnie. I&nbsp;w ciągu kilku sekund było postanowione. Wypożyczyliśmy mu nasz motocykl. Kluczyki.&nbsp; Kask. Rękawice. Niech przede wszystkim nacieszy się tym uczuciem.&nbsp;</p><p>Nigdy nie zapomnę jego miny. Mieszanka szczerego zaskoczenia i&nbsp;absolutnej radości.&nbsp;</p><p>Kilka godzin później usłyszeliśmy nadjeżdżający motocykl. Wrócił z&nbsp;żoną. Uśmiechał się od ucha do&nbsp;ucha, oczy błyszczały mu jak małemu chłopcu.</p><p>Przynieśli nam drobne upominki, kwiatek, coś do&nbsp;picia, pieniądze na benzynę. Ale nie o&nbsp;to chodziło.</p><p>Najważniejsze było to, że widzieliśmy, iż pozwoliliśmy komuś przeżyć coś, o czym marzył. Że ze zwykłego dnia zrobiliśmy wyjątkowy.</p><p>I&nbsp;w tej chwili to do nas dotarło.</p><p>Właśnie to chcemy robić. Dawać ludziom radość. Przekazywać dalej to uczucie lekkości i&nbsp;swobody.</p><p>Bo wolność naprawdę można wypożyczyć…</p><p>Petra z MotoGo24</p></section>'),
('cms_pages','8c5abd0b-e08c-4ec3-b8e9-312534d58bf7','title','d6f2dd65bb29c243f57fa8129bf6b8a8',NULL,
'7 pomysłów na świąteczne prezenty dla motocyklistów na ostatnią chwilę'),
('cms_pages','8c5abd0b-e08c-4ec3-b8e9-312534d58bf7','excerpt','a8d5fb15b366b7f4b027d8bd3c970614',NULL,
'Szukasz oryginalnego prezentu dla motocyklisty lub motocyklistki? Wybrałam siedem praktycznych i przeżyciowych pomysłów, które zdążysz nawet w Wigilię.'),
('cms_pages','8c5abd0b-e08c-4ec3-b8e9-312534d58bf7','content','8292b7cc87b6a1bc4f92de9ec4db526b',NULL,
'<h1><br></h1><p>Wybór świątecznego prezentu dla motocyklisty to moim zdaniem osobna dyscyplina. Kask chce przymierzyć sam, przy wyborze odzieży motocyklowej często ma bardzo konkretne wymagania, a jeśli postanowisz kupić coś bezpośrednio do motocykla, łatwo się pogubić w świecie parametrów technicznych, marek i serii modeli.</p><p>Dlatego wybrałam dla Ciebie siedem pomysłów na świąteczne prezenty, które mnie osobiście zaciekawiły, niektóre nawet sama wypróbowałam, i do których wyboru nie potrzebujesz żadnej głębokiej wiedzy o motocyklach.</p><p>Wybierając, myślałam też o tym, by prezenty były jak najbardziej uniwersalne. Nie ma więc znaczenia, czy szukasz prezentu dla dwudziestoletniej motocyklistki, czterdziestoletniego miłośnika motocykli turystycznych czy dziadka, który do dziś z rozrzewnieniem wspomina swoją pierwszą motorynkę.</p><p>Wszystkie moje propozycje mają jeszcze jedną dużą zaletę, którą docenisz zwłaszcza wtedy, gdy zakup prezentów zostawiasz na ostatnią chwilę. Czy to w formie elektronicznego biletu, vouchera, czy własnoręcznie przygotowanego certyfikatu prezentowego, możesz je położyć pod choinką nawet w Wigilię. Bez nerwowego wypatrywania kuriera i biegania po zatłoczonych sklepach...</p><h2>1. Prenumerata czasopisma motocyklowego</h2><p>Choć dziś prawie wszystko znajdziemy w internecie, klasyczne drukowane czasopisma wciąż mają swój urok. Zwłaszcza w długie zimowe wieczory, gdy motocykl odpoczywa w garażu, a do początku sezonu zostało jeszcze ładnych parę miesięcy.</p><p>Testy nowych motocykli, reportaże z podróży, wywiady, techniczne ciekawostki czy inspiracje na kolejny motourlop. Czego więcej można sobie życzyć w czasie zimowego motocyklowego postu?</p><p>W prenumeracie podoba mi się przede wszystkim to, że sprawia obdarowanemu radość nie tylko w Wigilię, ale wielokrotnie przez cały rok.</p><p>Warto zwrócić uwagę na przykład na czasopismo <span style="font-weight: bold;">Motorbike</span> lub <span style="font-weight: bold;">MotoRoute</span>, które skupia się głównie na podróżach motocyklem. Roczną prenumeratę MotoRoute, obejmującą sześć numerów, kupisz za 499 Kč.</p><p>Oba czasopisma oferują też możliwość wystawienia vouchera lub certyfikatu prezentowego. Jeśli nie zdążysz już z jego dostawą, możesz po prostu przygotować własny.</p><p><strong>Gdzie kupić:</strong> <a href="https://www.motorbike-czech.cz/predplatne/" rel="noopener" target="_blank">Motorbike</a> lub <a href="https://www.motoroute.cz/casopis/predplatne" rel="noopener" target="_blank">MotoRoute</a>.&nbsp;</p><h2>2. Motokeška, czyli gdy przejażdżka zmienia się w przygodę</h2><p>Gdy trafiłam na czeski projekt <span style="font-weight: bold;">Motokeška</span>, zaciekawiła mnie przede wszystkim jego idea – połączyć pasję do motocykli z odkrywaniem nowych miejsc, przygodą i odrobiną rywalizacji.</p><p>Jeśli znasz klasyczny geocaching, czyli szukanie ukrytych skrytek, wyobraź sobie coś podobnego, tylko w wersji motocyklowej.</p><p>Motokeška oferuje ponad 3 500 kilometrów tras motocyklowych po całych Czechach, na których kierowcy szukają skrytek QR, wykonują najróżniejsze zadania, odpowiadają na pytania quizowe i zbierają punkty. Częścią projektu są też konkursy z ciekawymi nagrodami. Nie brakuje tras drogowych ani off-roadowych.</p><p>Podoba mi się w tym przede wszystkim to, że człowiek dostaje kolejny powód, by wsiąść na motocykl i odkryć miejsca, obok których inaczej mógłby przejechać, nawet ich nie zauważając. Przyznajmy, że każdy z nas ma jakieś ulubione trasy i czasem trochę zapominamy odkrywać nowe.</p><p>Jeśli ten pomysł zaciekawił Cię tak jak mnie, do wyboru masz dwa warianty voucherów:</p><ul><li><p>Jedna trasa motocyklowa do wyboru – 500 Kč.</p></li><li><p>Dostęp do wszystkich tras na 12 miesięcy – 2 500 Kč.</p></li></ul><p>Nie musisz się nigdzie rejestrować, a w ciągu kilku minut od opłacenia na Twój e-mail trafi ładnie opracowany voucher prezentowy, na którym wystarczy dopisać imię obdarowanego, ewentualnie osobistą dedykację, i go wydrukować.</p><p>Moim zdaniem to naprawdę oryginalny prezent, którym podarujesz nie jedną przejażdżkę, ale choćby cały rok motocyklowych przygód. A kto wie, może obdarowany pozna przy nich także nowych przyjaciół.</p><p><strong>Gdzie kupić:</strong> <a href="https://motokeska.cz/darek" rel="noopener" target="_blank">motokeska.cz/darek</a></p><h2>3. Voucher prezentowy na wypożyczenie motocykla w MotoGo24</h2><p>To, że motocyklista ma w domu własny motocykl, wcale nie znaczy, że nie marzy o wypróbowaniu innego. Śmiem nawet twierdzić, że ma w głowie listę może i dziesiątek maszyn, które chciałby kiedyś wypróbować.</p><p>Może kusi go turystyczne enduro, może porządnie temperamentny naked, spokojny cruiser, a może po prostu chce spróbować czegoś zupełnie innego niż to, czym jeździ na co dzień.</p><p>Właśnie dlatego wśród świątecznych propozycji nie mogłam pominąć vouchera prezentowego z naszej wypożyczalni motocykli <span style="font-weight: bold;">MotoGo24.</span></p><p>Wartość vouchera ustalasz według swojego budżetu, już od 100 Kč. Obdarowany wybiera potem motocykl i termin według własnych upodobań, a na wykorzystanie vouchera ma całe trzy lata. Do tego nie musi wpłacać żadnej kaucji, a wyposażenie dla kierowcy ma w cenie wynajmu.</p><p>Osobiście bardzo lubię prezenty w formie przeżyć. Nie zajmują miejsca w szafie, można długo na nie czekać z niecierpliwością, a wspomnienia po nich często zostają na znacznie dłużej niż radość z jakiejś rzeczy materialnej.</p><p>A jeśli należysz do prawdziwych świątecznych spóźnialskich, elektroniczny voucher dotrze e-mailem od razu po opłaceniu. Nawet w Wigilię.</p><p>I z ręką na sercu, ile motocykli miałby w garażu przeciętny motocyklista, gdyby nie ograniczały go finanse i miejsce?</p><p><strong>Gdzie kupić:</strong> <a href="https://www.motogo24.cz/poukazy" rel="noopener" target="_blank">Vouchery prezentowe MotoGo24</a></p><h2>4. BikeAngel – prezent, który docenią też bliscy motocyklisty</h2><p>Ta propozycja zaciekawiła mnie z trochę innego powodu. Chodzi bowiem nie tylko o samą radość z prezentu, ale także o bezpieczeństwo.</p><p><span style="font-weight: bold;">BikeAngel </span>oferuje inteligentne urządzenie GPS przeznaczone do motocykli, które pomaga nie tylko zabezpieczyć sam motocykl, ale także zadbać o bezpieczeństwo kierowcy.</p><p>Potrafi śledzić położenie motocykla, zapisywać historię przejażdżek, ostrzegać przed nieuprawnioną manipulacją i rozpoznać ewentualny upadek lub wypadek.</p><p>Właśnie ta ostatnia funkcja wydaje mi się szczególnie ciekawa. Jeśli masz w domu motocyklistę, który lubi sam wyruszać na długie wycieczki, być może znasz to uczucie, gdy długo się nie odzywa, a po głowie zaczynają Ci chodzić najróżniejsze scenariusze.</p><p>W razie zarejestrowanego upadku lub wypadku system może wysłać powiadomienie wraz z pozycją GPS do wybranej wcześniej bliskiej osoby.</p><p>Dla mnie to jeden z tych prezentów, przy których człowiek życzy sobie, by niektórych funkcji nigdy nie musiał użyć, a jednocześnie cieszy się, że je ma.</p><p>A jeśli nie zdążysz już z dostawą samego urządzenia, możesz je zamówić i przygotować pod choinkę własny certyfikat prezentowy. Samo urządzenie dotrze później, ale radość z prezentu może przyjść już w Wigilię.</p><p><strong>Więcej informacji:</strong> <a href="https://bikeangel.eu/gps-lokator-na-motorku/" rel="noopener" target="_blank">BikeAngel – lokalizator GPS do motocykla</a></p><h2>5. Voucher prezentowy do MotoZem</h2><p>Przyznam, że bez znajomości konkretnych wymagań obdarowanego nie bardzo porywałabym się na wybór wyposażenia motocyklowego.</p><p>Właściwy rozmiar, materiał, krój, marka, parametry bezpieczeństwa albo po prostu osobisty gust. To wszystko odgrywa przy wyborze odzieży i akcesoriów motocyklowych dość istotną rolę.</p><p>Dlatego o wiele praktyczniejsze wydaje mi się podarowanie vouchera do sklepu, w którym motocyklista wybierze dokładnie to, czego potrzebuje lub na co już od jakiegoś czasu zerka.</p><p>Na przykład <span style="font-weight: bold;">MotoZem</span> oferuje elektroniczne vouchery prezentowe także w specjalnej wersji świątecznej, o wartości 500, 1 000, 2 000, 5 000 i 10 000 Kč. Vouchery są ważne rok od zakupu i można je wykorzystać zarówno w sklepie internetowym, jak i w sklepach stacjonarnych.</p><p>Elektroniczny voucher dotrze na e-mail w ciągu kilku minut od zamówienia i aktywuje się po otrzymaniu płatności.</p><p>Może na pierwszy rzut oka to nie jest najoryginalniejszy prezent na świecie, ale i tak uważam, że lepiej podarować możliwość wyboru niż coś, co w końcu będzie leżeć w szafie.</p><p>A kto wie, może właśnie swoim prezentem dołożysz się do wymarzonego kasku albo wyposażenia na kolejną motocyklową wyprawę.</p><p><strong>Gdzie kupić:</strong> <a href="https://www.motozem.cz/vanocni-elektronicky-darkovy-poukaz-motozem/" rel="noopener" target="_blank">Świąteczny elektroniczny voucher prezentowy MotoZem</a></p><h2>6. Bilety na spektakl teatralny Fichtl</h2><p>Motocykle i teatr? Może trochę nietypowe połączenie, ale właśnie tę propozycję mogę Ci polecić na podstawie własnego doświadczenia.</p><p>Sama bowiem nie oparłam się spektaklowi Fichtl z Pavlem Liską i Michalem Isteníkiem i w czerwcu tego roku wybrałam się na niego do Kamenic nad Lipou, gdzie odbył się pod gołym niebem na dziedzińcu miejscowego browaru.</p><p>Atmosfera była niesamowita, gra aktorska świetna, ale najbardziej podobała mi się umiejętność aktorów, by w naturalny sposób wciągać publiczność, błyskawicznie reagować na najróżniejsze bodźce z otoczenia i improwizować w nieoczekiwanych sytuacjach. W takich chwilach człowiek właściwie nie wiedział, gdzie kończy się scenariusz, a zaczyna improwizacja.&nbsp;</p><p>Sama historia przenosi w lata osiemdziesiąte, w czasy dojrzewania, pierwszych miłości, motocykli i tęsknoty za wolnością w epoce, która niezbyt jej sprzyjała.</p><p>Nie sądzę przy tym, że aby dobrze się bawić na przedstawieniu, trzeba koniecznie być motocyklistą albo pamiętać czasy, gdy na małych motorowerach jeździło się powszechnie.</p><p>Jeśli więc szukasz trochę nietypowego prezentu w formie przeżycia, moim zdaniem <span style="font-weight: bold;">bilety na Fichtl </span>to zdecydowanie świetny wybór. I od razu kupiłabym dwa. Szkoda byłoby bowiem przegapić takie przeżycie.</p><p>Spektakl jest grany także w 2027 roku. Radzę tylko nie zwlekać zbytnio z zakupem, bo niektóre terminy bywają wyprzedane z dużym wyprzedzeniem.</p><p><strong>Więcej informacji i aktualne terminy:</strong> <a href="https://divadlobolkapolivky.cz/program/" rel="noopener" target="_blank">Divadlo Bolka Polívky</a></p><h2>7. Bilety na największe targi motocyklowe w Czechach</h2><p>Jeśli większość motocyklistów co do czegoś się zgadza, to prawdopodobnie co do tego, że zima jest zdecydowanie za długa. Dlaczego więc nie skrócić im trochę czekania na wiosnę?</p><p>Od 4 do 7 marca 2027 na terenach wystawowych PVA EXPO PRAHA w Letňanach odbędzie się już 25. edycja targów MOTOCYKL PRAHA, które według organizatora są największą czeską wystawą motocykli, quadów i akcesoriów.</p><p>Możesz liczyć na nowe modele motocykli, wyposażenie motocyklowe, unikatowe konstrukcje i przeróbki, motocykle zabytkowe, osobistości sportów motorowych, podróżników oraz ciekawy program towarzyszący.</p><p>W tym prezencie podoba mi się przede wszystkim jego timing. Po kilku długich zimowych miesiącach, gdy większość motocyklistów niecierpliwie wypatruje pierwszych cieplejszych dni, takie targi są miłym przedsmakiem nadchodzącego sezonu.</p><p>Do tego ten prezent nie musi kosztować Cię zawrotnej sumy. Zwykły bilet kupisz w przedsprzedaży online za 400 Kč i dotrze do Ciebie elektronicznie na e-mail.</p><p>Liczyłabym się tylko z jednym drobnym ryzykiem. Z początkowo niepozornego świątecznego prezentu za cztery stówki może w końcu wyjść nieco droższa sprawa. Zwłaszcza jeśli obdarowany upatrzy sobie na targach nowy motocykl…</p><p><strong>Gdzie kupić:</strong> <a href="https://motocykl-praha.cz/vstupenky/" rel="noopener" target="_blank">MOTOCYKL PRAHA 2027 – bilety</a></p><h2>Nawet mała koperta może kryć wielką przygodę</h2><p>Osobiście coraz bardziej lubię prezenty, które z czasem zamieniają się we wspomnienia. Nie muszą być drogie ani duże. Wystarczy, że sprawiają człowiekowi radość i dzięki nim ma na co czekać.</p><p>Mam nadzieję, że choć trochę Cię zainspirowałam i pomogłam w tegorocznym wyborze świątecznych prezentów.</p><p>A jeśli czytając ten artykuł, odkrywasz, że któryś z tych prezentów ucieszyłby także Ciebie, śmiało prześlij go dyskretnie swojemu Świętemu Mikołajowi. Czasem bowiem trzeba go trochę nakierować.</p><p>Pięknych i spokojnych Świąt, jak najkrótszej zimy i mnóstwa szczęśliwych kilometrów w nadchodzącym sezonie motocyklowym życzy Petra z MotoGo24.</p><p><em>Ceny i warunki poszczególnych ofert są aktualne na dzień 8 grudnia 2026.</em></p>'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','name','8baff580d2d461cbab58c4649364e5cf',NULL,
'Hoodie Premium'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','description','f7d937030e74b5063e4c46d6853588b4',NULL,
'Bluza premium z kapturem i zamkiem. Polarowa podszewka dla maksymalnej wygody. Haftowane logo MotoGo24 na piersi.'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','color','6dc27975e5c31e20ad64cfb7cee29019',NULL,
'Czarny'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','material','9d4a09af477faa57855aed2360990ac3',NULL,
'80% bawełna · 20% poliester · Fleece'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','name','1569bd328c536de30a9821f950f5a9a7',NULL,
'Koszulka Ride Hard'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','description','a53c4f741fdc8015d81d3e4f27da661e',NULL,
'Koszulka premium z limitowanej edycji Ride Hard. Miękki materiał, nowoczesny krój. Duży nadruk MotoGo24 Ride Hard na plecach.'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','color','386359d9e910e211dab2e4d10ceacbd1',NULL,
'Zielony'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','material','6cda2fd893962ba923eca2251ea6f591',NULL,
'100% bawełna · Premium 200g/m²'),
('cms_variables','web.jak_pujcit_cena.outro.body1','value','1d7ad4fd18aa190534a07a58c314ede0','969d9498676d28110290e06825f47690',
'Co jest w cenie wynajmu, to <strong>naprawdę dostaniesz</strong>: za wyposażenie kierowcy, odbiór wieczorem lub w weekend ani za umowne pokrycie szkód niczego nie dopłacasz. Cenę dodatków (wyposażenie pasażera, buty, podstawienie) widzisz w rezerwacji <strong>z góry</strong>, więc przy zwrocie nic Cię nie zaskoczy.'),
('cms_variables','web.jak_pujcit_cena.outro.body2','value','549a994fad256cfd2c7ffdc22cac1e34','b0d99b4a22031d77d588e59d9da06c17',
'<strong>Żadnej kaucji – zamiast niej uczciwa umowa.</strong> Gdzie indziej za duży motocykl zwykle wpłacasz zwrotną kaucję 20 000–30 000 Kč. U nas niczego nie blokujemy na karcie ani nie chcemy gotówki: polegamy na zrozumiałej umowie najmu i osobistym podejściu rodzinnej wypożyczalni. Jeśli coś się stanie podczas jazdy, zadzwoń do nas, a od razu zaczniemy to rozwiązywać.'),
('cms_variables','web.jak_pujcit_cena.gear.basic.note2','value','cb294769c08a51b74b05e9f14d3f9b58','fbd4080f20cf0fcab09254cadbc00276',
'Kufry mają wybrane motocykle – znajdziesz je w szczegółach motocykla w katalogu – i nic za nie nie płacisz. Do każdego wypożyczenia dostaniesz też blokadę tarczy, kamizelkę odblaskową, apteczkę i uchwyt na telefon. W Mezná do motocykla bez kufra wypożyczymy Ci za darmo tankbag, a w miarę dostępności także odzież przeciwdeszczową lub siatkę bagażową; w oddziale samoobsługowym we Velké Němčice wyposażenia dodatkowego nie wypożyczamy.'),
('cms_variables','web.jak_pujcit_dokumenty.midcta.text','value','f1afac5d53d0d42b88db9448786e5573','10fd33fbbf28cdbf9471d4d371652dde',
'Wybierz motocykl i zarezerwuj online.'),
('cms_variables','web.jak_pujcit_dokumenty.payments.rows.3.1','value','06fa7b57a0ee190d6463e5da0f539cfb','58ef2e867ce8f165266ec94661b72149',
'Według cennika podstawienia.&nbsp;'),
('cms_variables','web.jak_pujcit_dokumenty.required_docs.items.1','value','0a2c3a4f689482ee21829568993d4d71','6ec5ac6fdb684b43fed305c180bbe377',
'<strong>- prawo jazdy</strong>&nbsp;odpowiedniej kategorii (A, A2 lub A1/B zależnie od motocykla),'),
('cms_variables','web.jak_pujcit_postup.process.steps.5.text','value','90e25d135ebe5415e07838b583230445','8ba546c4a9b76b6521eaf5ec36e8d25a',
'Wybierz, gdzie i kiedy zwrócisz motocykl – w oddziale, a w przypadku motocykli z Mezná także pod innym adresem w Czechach. We Velké Němčice nie wybierasz godziny zwrotu: motocykl zwracasz w dowolnym momencie ostatniego dnia do 24:00.'),
('cms_variables','web.jak_pujcit_vraceni_jinde.issues.items.1','value','9d74e50191ae64d965694574263e04cb','c89121d47561d784d2f0b2aced58eb5c',
'- wyposażenie jest uszkodzone ponad normalne zużycie,'),
('cms_variables','web.jak_pujcit_vraceni_pujcovna.intro','value','9497b043b2a3a250a81aea863b6fb7e9','404bd26c20352ccd3e33f1d01d455a61',
'Motocykl zwracasz w oddziale, w którym go wypożyczyłeś/łaś, w dowolnym momencie ostatniego dnia wypożyczenia do 24:00. Nie musisz tankować – byle nie świeciła się rezerwa. W Mezná koło Pelhřimova nie musisz go nawet myć; we Velké Němčice pod Brnem odstaw go umytego do boksu, a wyposażenie do szatni – za pomocą kodów z aplikacji.'),
('cms_variables','web.jak_pujcit_vyzvednuti.cta.text2','value','f1afac5d53d0d42b88db9448786e5573','67340dd905d71e86694694f9547befb9',
'Wybierz motocykl i zarezerwuj online.'),
('cms_variables','web.jak_pujcit_vyzvednuti.bring.items.2','value','0972bb8381f35e96b8591461322094b4','a207db13b8243198aa3e4796f1913941',
'- własne wyposażenie – kask, kurtkę, spodnie, rękawice (jeśli nie masz ich zarezerwowanych u nas)'),
('cms_variables','web.katalog_detail.outro.body2','value','4d89b38b8aa347440e8af0c0aa4fd8ee','d0e14d8e7cf23be71201bcd6fc79b474',
'<span style="font-weight: 700;">Motocyklami drogowymi możesz bez obaw ruszyć za granicę – także poza UE! </span>Wystarczy przestrzegać zakresu terytorialnego zielonej karty. Motocykle dziecięce są przeznaczone wyłącznie do jazdy na zamkniętym terenie poza drogami publicznymi i pod nadzorem osoby dorosłej.<span style="font-weight: 700;"> Nie ograniczamy też przejechanych kilometrów, </span>więc nie musisz się obawiać dopłat za przekroczone limity - u nas żadnych nie znajdziesz.&nbsp;<div>Jeśli po drodze natrafisz na jakikolwiek problem, po prostu się z nami skontaktuj. <span style="font-weight: 700;">Dla naszych klientów jesteśmy dostępni pod telefonem 24/7.&nbsp;</span></div>'),
('cms_variables','web.katalog.outro.body2','value','c177163f50f701550d9b16ff697d303c','e019020a191c3b717843b19a5eeef0e5',
'Każdy motocykl w naszej flocie ma w szczegółach podane pełne parametry techniczne, zdjęcia i cennik dzienny. Wypożyczenie odbywa się <strong>bez kaucji</strong>, wyposażenie dla kierowcy (kask, kominiarka, kurtka, spodnie, rękawice) jest <strong>w cenie wynajmu</strong>, a odbiór możesz umówić na dowolną godzinę, która Ci akurat pasuje, dzięki&nbsp;<strong>całodobowemu odbiorowi i zwrotowi motocykla</strong>. Jeśli nie masz pewności, co wybrać, odezwij się do nas — chętnie doradzimy.'),
('cms_variables','web.katalog.intro','value','ddc90db2f68abf8f575599a482bee24a','332879db282d120163a1e5fd62fc0507',
'Wybierz z naszej oferty motocykli <strong>turystycznych, naked, supermoto i dziecięcych, chopperów i skuterów</strong>. Możesz filtrować według kategorii, prawa jazdy, mocy, ceny i innych parametrów.'),
('cms_variables','web.kontakt.seo.description','value','59d000a63b67525b52ba1e80973069e3','065fc7ed2dde5576317617a14dd18188',
'Motogo24 to wypożyczalnia motocykli nowej generacji. Mieścimy się w Mezná koło Pelhřimova, działamy 24/7, bez kaucji i z wyposażeniem kierowcy w cenie.'),
('cms_variables','web.layout.footer.aboutText','value','5978a27ccc665629c8390e6ef6ee504e','18073ea25c622803bf0c49d2727fb9e6',
'MotoGo24 – wypożyczalnia motocykli z dwoma oddziałami: z obsługą w <strong>Mezná koło Pelhřimova</strong> i samoobsługowym we <strong>Velké Němčice pod Brnem</strong>. Wypożyczamy bez kaucji, z wyposażeniem dla kierowcy w cenie i z rezerwacją online.'),
('cms_variables','web.pujcovna.benefits.items.2.text','value','34cf385ba6386e146cb2e38b9f6e4cd8','ae5c9447a32c55acc18b36118a611104',
'kask, kurtka, spodnie i rękawice'),
('cms_variables','web.pujcovna.process.steps.3.text','value','ddbc439e1a96a6dea98b5a1f105c5f63','ce620b025d4044b15cc0f0659c635bc0',
'Zapłać wygodnie online przez bramkę płatniczą.'),
('cms_variables','web.pujcovna.process.steps.4.title','value','37ebbf347c196efc17c30bfdd3e419e6','5c708c0a13ff5737f92d9e4fc8a97766',
'5. Odbierz motocykl'),
('cms_variables','web.pujcovna.process.steps.7.text','value','f9e1cd5a69ec0304402b90e5397ae09c','085c4b7acc8d57dd2269ffc816d1349b',
'Po każdym z pierwszych trzech zakończonych wypożyczeń automatycznie wyślemy Ci kod rabatowy na następną rezerwację.'),
('cms_variables','web.eshop.outro.body1','value','e6cb2ab25a5f3009d16c63f924053189','372dcc20ea83d1138627bd6532cca1b2',
'W e-sklepie MotoGo24 oferujemy <strong>gadżety i akcesoria motocyklowe</strong> – na przykład koszulki, czapki z daszkiem, rękawice czy kominiarki. Aktualnie dostępne produkty widzisz w ofercie nad tym tekstem.'),
('cms_variables','web.eshop.outro.body2','value','4b421733217171ff089a960c47121ab3','1ab3538d250f2bcb4f134477d52b382c',
'Dostarczamy <strong>na terenie całych Czech</strong> — możesz wybrać <strong>odbiór osobisty</strong> bezpośrednio u nas lub <strong>Pocztę Czeską</strong>. Płatność załatwisz <strong>online przez bramkę płatniczą</strong>, <strong>kodem QR </strong>lub <strong>przelewem bankowym </strong>szybko i bez papierologii. Jeśli szukasz czegoś konkretnego i nie widzisz tego w ofercie, <strong>napisz do nas&nbsp;</strong><strong>e-mail </strong>lub<strong> zadzwoń</strong>&nbsp;— chętnie doradzimy w wyborze, polecimy alternatywę albo zamówimy dla Ciebie towar.&nbsp;'),
('cms_variables','web.home.motos_section.intro','value','9ed5953744ef153f739b982c23e4be7c',NULL,
'Zobacz ofertę motocykli <strong>turystycznych</strong>, <strong>supermoto</strong>, <strong>naked</strong> i <strong>dziecięcych</strong>, a także <strong>skuterów</strong> i <strong>chopperów</strong> z naszych dwóch oddziałów. Wybierz motocykl na swoją przygodę po Czechach i za granicą i zarezerwuj online.'),
('cms_variables','web.home.process.steps.0.text','value','1db1f50f9cac84f5464f2551ac12dc8e','bc69449afff0461b7398bb9a0c6e6791',
'Wybierz motocykl z naszej oferty motocykli <strong>turystycznych</strong>, <strong>supermoto</strong>, <strong>naked</strong> i <strong>dziecięcych</strong>, a także <strong>skuterów</strong> i <strong>chopperów</strong>.');

UPDATE public.cms_variables x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{pl}', CASE WHEN jsonb_typeof(x.translations -> 'pl') = 'object' THEN x.translations -> 'pl' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_pl n JOIN public.cms_variables x ON x.key = n.k
  WHERE n.t = 'cms_variables' AND md5(x.value #>> '{}') = n.src
    AND (coalesce(x.translations -> 'pl' ->> n.f, '') = '' OR md5(x.translations -> 'pl' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.key = s.k;

UPDATE public.faq_items x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{pl}', CASE WHEN jsonb_typeof(x.translations -> 'pl') = 'object' THEN x.translations -> 'pl' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_pl n JOIN public.faq_items x ON x.id::text = n.k
  WHERE n.t = 'faq_items' AND md5(to_jsonb(x) ->> n.f) = n.src
    AND (coalesce(x.translations -> 'pl' ->> n.f, '') = '' OR md5(x.translations -> 'pl' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.id::text = s.k;

UPDATE public.cms_pages x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{pl}', CASE WHEN jsonb_typeof(x.translations -> 'pl') = 'object' THEN x.translations -> 'pl' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_pl n JOIN public.cms_pages x ON x.id::text = n.k
  WHERE n.t = 'cms_pages' AND md5(to_jsonb(x) ->> n.f) = n.src
    AND (coalesce(x.translations -> 'pl' ->> n.f, '') = '' OR md5(x.translations -> 'pl' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.id::text = s.k;

UPDATE public.products x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{pl}', CASE WHEN jsonb_typeof(x.translations -> 'pl') = 'object' THEN x.translations -> 'pl' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_pl n JOIN public.products x ON x.id::text = n.k
  WHERE n.t = 'products' AND md5(to_jsonb(x) ->> n.f) = n.src
    AND (coalesce(x.translations -> 'pl' ->> n.f, '') = '' OR md5(x.translations -> 'pl' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.id::text = s.k;
