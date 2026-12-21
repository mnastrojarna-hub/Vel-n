-- Texty webu bez „Vysočina“ v celostátních textech (zadání majitele 2026-12-21: cílíme na celé
-- Česko, Vysočina jen u pobočky Mezná). 6 klíčů `cms_variables` — úvod (pod banerem + úvodní text),
-- kontakt (závěr + klíčová slova), dárkový poukaz, katalog. Každý UPDATE hlídá md5 živého textu
-- (ověřeno proti živým hodnotám 2026-12-21) → opakované spuštění ani pozdější ruční úprava ve Velínu
-- se nepřepíše. Změněné řádky mají smazané překlady → Velín → CMS → Texty webu → „Přeložit vše“.

UPDATE public.cms_variables SET value = to_jsonb('Pobočky v Mezné a u Brna, přistavení po celém Česku'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.home.hero.body' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = 'bd8c7068c5dbf8fc84eae825dd07dd41';

UPDATE public.cms_variables SET value = to_jsonb('<strong>Půjč si motorku bez kauce a starostí – na pobočce v Mezné, samoobslužně u Brna nebo s přistavením kamkoli v Česku.</strong> V MotoGo24 máme <strong>automatizované interní procesy</strong>. Věříme v jasná pravidla, rychlost a předvídatelnost pro zákazníka. Celý pronájem řídí náš vlastní informační systém, který zajišťuje jednotný průběh každé rezervace i každé mimořádné situace. Výsledkem je <strong>služba</strong>, která <strong>odpovídá standardu velkých profesionálních společností</strong> – <strong>s výhodou osobního přístupu rodinné motopůjčovny</strong>.<div><br></div><div><strong>Hlavní benefity MotoGo24:</strong></div><div><ul><li>Jsme jediná půjčovna motorek v Česku s <strong>vlastní vymazlenou aplikací</strong> a <strong>věrnostním programem</strong>.</li><li>Motorku půjčíme <strong>každému nad 18 let s platným ŘP a bez omezení zkušeností</strong>.</li><li><strong>Pracujeme s přátelskou firemní filozofií a 100% smluvním krytím škod.</strong></li><li>U nás vyřídíš <strong>vše online 24/7</strong> z pohodlí domova.</li><li><strong>Nevybíráme žádnou kauci.</strong></li><li>Půjčujeme motorky s <strong>výbavou pro řidiče v ceně</strong>.</li><li><strong>Pokud máš vlastní motorku, můžeš si u nás samostatně půjčit výbavu</strong> (pobočka Mezná).</li><li>Neomezujeme najeté km, cesty do zahraničí ani mimo EU (stačí se řídit platností ZK).</li><li>Jsme <strong>jedna z nejmodernějších motopůjčoven v Česku</strong>.</li><li>Nabízíme <strong>široký výběr modelů</strong> i <strong>značek</strong>.</li><li>Pobočka v Mezné sídlí na <strong>strategickém místě mezi Prahou a Brnem</strong> – snadno dostupném ze všech směrů.</li><li>Pohodlné zázemí motopůjčovny s <strong>převlékací kabinkou, toaletou, wifi a parkováním zdarma</strong> (pobočka Mezná).</li></ul></div>'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.home.intro' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = 'a96124f0e18913ce8858b6bead9d9cf4';

UPDATE public.cms_variables SET value = to_jsonb('Hledáš spolehlivou <strong>motopůjčovnu nové generace</strong>? Jsi na správné adrese. <span style="font-weight: bold;">Pobočky máme v Mezné mezi Prahou a Brnem a samoobslužně u Brna</span>, motorku ti navíc přistavíme kamkoli v Česku.&nbsp;<div><strong>Celou rezervaci si u nás vyřídíš pohodlně online</strong>, kdykoli tě napadne, a stejně tak si v ní pak můžeš <span style="font-weight: bold;">sám upravovat termíny i další podrobnosti. </span>Rezervuj si motorku přes rezervační formulář na webu nebo přes naši mobilní aplikaci. Je to snadné a za pár minut máš hotovo.&nbsp;</div>'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.kontakt.outro.body1' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = '46561720bdaa82ed18feaf388e84ac04';

UPDATE public.cms_variables SET value = to_jsonb('motopůjčovna, motopůjčovna Pelhřimov, půjčovna motorek, půjčovna motorek Česko, kontakt MotoGo24, pronájem motorky Pelhřimov'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.kontakt.seo.keywords' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = '7c66bd7ec2897ae2db26dacd4a6c40b2';

UPDATE public.cms_variables SET value = to_jsonb('<span style="font-weight: bold;">Cestovní motorky</span>&nbsp;– víkendový roadtrip po celém Česku i v zahraničí.'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.poukazy.how.items.0' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = 'db2ecbd35ae025e2fe735da9a8653ca7';

UPDATE public.cms_variables SET value = to_jsonb('<p>V katalogu MotoGo24 najdeš pět hlavních kategorií motorek a také skútry – vyber si podle toho, co od jízdy očekáváš:</p>
<h3>Cestovní motorky</h3>
<p><strong>Cestovky jsou srdcem naší flotily.</strong> Pohodlné, výkonné a vybavené pro dlouhé mototripy. Cestovku si u nás půjč, pokud plánuješ vícedenní výlet po Česku nebo do zahraničí, jízdu ve dvou s plnou bagáží, nebo prostě chceš stroj, ze kterého po osmihodinové cestě neslezeš s bolavými zády. V nabídce máme klasiku jako <strong>Suzuki DL650 V-Strom</strong>, moderní italskou střední třídu <strong>Benelli TRK 702 X</strong> i staré dobré <strong>Varadero XL 1000</strong>.</p>
<h3>Naked motorky</h3>
<p>Naked je pro tebe, pokud rád jezdíš dynamicky, miluješ hbitost a hledáš motorku stejně dobrou ve městě i na klikatých silnicích. Zábava a čistá radost z jízdy. Ideální volba na jednodenní vyjížďky po okolí, městské brázdění nebo víkendové výlety po širokém okolí. V nabídce máme ostrou <strong>Kawasaki Z900</strong> se čtyřválcem, kterou si zamiluješ hned po prvním otočení plynem, nebo svižnou <strong>MT-09</strong>.</p>
<h3>Supermoto</h3>
<p>Supermoto je pro každého, kdo si chce pořádně zalétat v zatáčkách a nestará se moc o pohodlí na dálkových cestách. Vysoký posed, lehký rám, silné brzdy a pneumatiky se silničním vzorkem – supermoto je adrenalin i tam, kde ho nečekáš. Skvělý stroj pro pokročilejší jezdce, kteří chtějí ze sezóny vytáhnout maximum, i pro fanoušky technické jízdy po okolí. U nás si vyzkoušíš třeba <strong>Husqvarnu 701 Supermoto</strong> (ŘP A) – ikonu celé kategorie – nebo <strong>Yamahu XT660 X</strong>, kterou řídíš už s ŘP A2.</p>
<h3>Choppery a cruisery</h3>
<p>Chopper je symbolem jízdy, při které nikam nespěcháš. Nízké sedlo, nohy dopředu, ruce na širokých řídítkách. Chopper si u nás půjč, pokud tě baví cesta víc než cíl, chceš si vychutnat nedělní vyjížďku ve dvou, vyrazit na sraz, nebo prostě jednou zažít, jaké to je, když se za tebou otáčí okolí. Nízký posed navíc znamená, že nohama bezpečně dosáhneš na zem – i proto jsou některé choppery vděčné i pro méně zkušené jezdce. Vyber si stylový <strong>Royal Enfield Shotgun 650</strong>, který zvládneš i na řidičák A2, nebo legendární <strong>Hondu VTX 1800</strong> s téměř dvoulitrovým motorem pro ty, kdo chtějí zažít opravdového obra.</p>
<h3>Dětské motorky</h3>
<p>Jsme motopůjčovna nové generace, která půjčuje i dětské motorky. Máme stroje už od 3 let pro ty nejšikovnější malé nedočkavce až po plnohodnotné motorky pro dospívající jezdce. Ať jsou tvému dítěti tři, sedm, nebo dvanáct — vždycky u nás najdeš motorku přesně podle jeho věku a zkušeností. Flotilu navíc neustále rozšiřujeme o nové modely.</p>
<h3>Skútry</h3>
<p>Skútr je nejjednodušší způsob, jak se svézt. Automatická převodovka, žádné řazení, úložný prostor pod sedlem a nízká spotřeba – nasedneš a jedeš. Ideální na výlet po okolí, popojíždění po městě i pro toho, kdo si chce jen tak zpříjemnit hezký den. A skvělá volba i pro začátečníky nebo držitele řidičáku skupiny B.</p>'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.katalog.outro.body1' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = '86ac4a25c660f1b99cf3ba0f751f490c';
