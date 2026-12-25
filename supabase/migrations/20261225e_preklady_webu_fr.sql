-- Překlady textů webu do jazyka „fr“ (texty, FAQ, blog, zboží) podle české verze z 25. 12. 2026.
-- Zapíše se jen tam, kde se český text od té doby nezměnil (md5) a překlad chybí, nebo je to starý překlad změněného textu.
-- Opakované spuštění nic nezmění.
CREATE TEMP TABLE _tr_fr (t text, k text, f text, src text, old text, txt text) ON COMMIT DROP;
INSERT INTO _tr_fr (t, k, f, src, old, txt) VALUES
('cms_variables','web.blog.outro.body1','value','261698cd8d1be2c90d33f35af9c28639',NULL,
'<p>Nous écrivons pour toi – motard, futur motard et tous ceux qui veulent <strong>rapporter des souvenirs, pas du stress</strong>, de leur virée sur une moto de location.</p>
<p>Ce que tu trouveras ici :</p><ul><li><strong>Des conseils pour motards</strong> – des débutants au permis tout neuf jusqu''aux plus aguerris ;</li><li><strong>Des astuces pratiques</strong> – comment choisir ta moto de location, que faire d''un bon cadeau, quoi offrir à un motard, etc. ;</li><li><strong>Tout sur notre agence de location</strong> – pourquoi et comment nous sommes nés, pourquoi chez nous <strong>tu n''as pas besoin de caution</strong>, tout ce qui est compris dans le prix de la location et bien plus encore.</li></ul>'),
('cms_variables','web.home.hero.body','value','19f09d3baefaa7a8b34ea1936f2d8d40',NULL,
'Agences à Mezná et près de Brno, livraison dans toute la Tchéquie'),
('cms_variables','web.home.intro','value','b315bb02c8cdcc35926762a7f067d56a',NULL,
'<strong>Loue une moto sans caution ni soucis – à l''agence de Mezná, en libre-service près de Brno ou avec livraison partout en Tchéquie.</strong> Chez MotoGo24, nos <strong>processus internes sont automatisés</strong>. Nous croyons aux règles claires, à la rapidité et à la prévisibilité pour le client. Toute la location est pilotée par notre propre système d''information, qui garantit le même déroulement pour chaque réservation et chaque imprévu. Le résultat : un <strong>service</strong> qui <strong>répond aux standards des grandes entreprises professionnelles</strong> – <strong>avec l''atout de l''accueil personnalisé d''une location de motos familiale</strong>.<div><br></div><div><strong>Les principaux avantages MotoGo24 :</strong></div><div><ul><li>Nous sommes la seule location de motos en Tchéquie avec sa <strong>propre application soignée</strong> et un <strong>programme de fidélité</strong>.</li><li>Nous louons à <strong>toute personne de plus de 18 ans titulaire d''un permis valide, sans condition d''expérience</strong>.</li><li><strong>Une philosophie d''entreprise conviviale et une couverture contractuelle des dommages à 100 %.</strong></li><li>Chez nous, tu règles <strong>tout en ligne 24h/24 et 7j/7</strong>, depuis chez toi.</li><li><strong>Nous ne demandons aucune caution.</strong></li><li>Nos motos sont louées avec <strong>l''équipement pilote inclus</strong>.</li><li><strong>Si tu as ta propre moto, tu peux louer chez nous l''équipement seul</strong> (agence de Mezná).</li><li>Aucune limite de kilométrage ni de voyages à l''étranger, même hors UE (il suffit de respecter la validité de la carte verte).</li><li>Nous sommes <strong>l''une des locations de motos les plus modernes de Tchéquie</strong>.</li><li>Nous proposons un <strong>large choix de modèles</strong> et de <strong>marques</strong>.</li><li>L''agence de Mezná occupe un <strong>emplacement stratégique entre Prague et Brno</strong>, facile d''accès de partout.</li><li>Un accueil confortable avec <strong>cabine pour se changer, toilettes, wifi et parking gratuit</strong> (agence de Mezná).</li></ul></div>'),
('cms_variables','web.home.motos_section.intro','value','9ed5953744ef153f739b982c23e4be7c',NULL,
'Découvre notre offre de <strong>motos de tourisme</strong>, <strong>supermotos</strong>, <strong>roadsters</strong>, <strong>motos pour enfants</strong>, <strong>scooters</strong> et <strong>choppers</strong> dans nos deux agences. Choisis la moto de ton aventure en Tchéquie ou à l''étranger et réserve en ligne.'),
('cms_variables','web.home.seo.description','value','cee966430c07a775cd99201b1bde06ce',NULL,
'Location de motos sans caution, km illimités et équipement pilote inclus. 24h/24, démarches et paiement en ligne, dommages couverts à 100 % par contrat.'),
('cms_variables','web.home.seo.title','value','ab46cdd8455c2d493bbc88ffb3b75616',NULL,
'Location de motos sans caution, kilométrage illimité'),
('cms_variables','web.jak_pujcit_cena.cta.text','value','4a6116bb6c692be4902fac18093b1818',NULL,
'Le prix de tous les suppléments s''affiche dans la réservation avant le paiement. Choisis ta moto et réserve en ligne.'),
('cms_variables','web.jak_pujcit_dokumenty.intro','value','62fd2c1eea15665e35880bf6d8ce27c4',NULL,
'Cette page réunit les règles essentielles : ce qu''il te faut pour signer le contrat, comment payer, le coût d''une annulation et tes responsabilités. Tu peux télécharger ci-dessous les <strong>conditions générales, le modèle de contrat de location et les procès-verbaux en PDF</strong>.'),
('cms_variables','web.jak_pujcit_postup.process.steps.8.text','value','92ddf61b3cf6ed9104ed3943acdf6003',NULL,
'Après le paiement, tu reçois par e-mail un justificatif de paiement. Tu téléverses ensuite tes documents dans la réservation (carte d''identité ou passeport et permis de conduire) – dès qu''ils sont complets, tu reçois la confirmation de réservation avec le contrat de location et les instructions de retrait. À l''agence en libre-service de Velké Němčice, une fois les documents vérifiés, tu reçois aussi les codes d''accès – dans l''application, par e-mail et par SMS.'),
('cms_variables','web.jak_pujcit_vraceni_pujcovna.cta.text','value','b412e3cda9c5a6765901c5f9e85960e1',NULL,
'Appelle-nous ou écris-nous – nous te conseillerons avec plaisir.'),
('cms_variables','web.jak_pujcit_vraceni_pujcovna.process.steps.3.title','value','31398efb7e71e49da74bff53804a8e0c',NULL,
'Tu reçois la confirmation et la facture par e-mail (et, après chacune de tes trois premières locations, un code promo)'),
('cms_variables','web.jak_pujcit_vyzvednuti.intro','value','ae32ac9eff0fcd147dac224c97934a99',NULL,
'Le retrait de la moto ne prend que quelques minutes. À <strong>Mezná, près de Pelhřimov</strong>, nous te la remettons en personne à l''heure choisie dans ta réservation – nous faisons ensemble le tour de la moto, de l''équipement et du procès-verbal de remise. À l''<strong>agence en libre-service de Velké Němčice, près de Brno</strong>, tu récupères la moto et l''équipement sans personnel, grâce aux codes de l''application.'),
('cms_variables','web.jak_pujcit.intro','value','54021776bd0a066baa06a3c3eb6f0a48',NULL,
'Chez Motogo24 – la location de motos nouvelle génération&nbsp;

–&nbsp;&nbsp;&nbsp;louer est simple, rapide et équitable.'),
('cms_variables','web.jak.intro','value','b196f25ddca37961d9e5ca3273160af0',NULL,
'Chez Motogo24 – la location de motos nouvelle génération&nbsp;

–&nbsp; louer est simple, rapide et équitable.'),
('cms_variables','web.katalog.outro.body1','value','943b6fb47f9df4bcef54a5ca93d9039d',NULL,
'<p>Le catalogue MotoGo24 compte cinq grandes catégories de motos, plus des scooters – choisis selon ce que tu attends de la route :</p>
<h3>Motos de tourisme</h3>
<p><strong>Les motos de tourisme sont le cœur de notre flotte.</strong> Confortables, puissantes et équipées pour les longs road trips. Loue une routière chez nous si tu prévois une escapade de plusieurs jours en Tchéquie ou à l''étranger, un voyage en duo avec tous les bagages, ou si tu veux simplement une machine dont tu ne descendras pas avec le dos en compote après huit heures de route. Au menu : des classiques comme la <strong>Suzuki DL650 V-Strom</strong>, la <strong>Benelli TRK 702 X</strong>, une moyenne cylindrée italienne moderne, et la bonne vieille <strong>Varadero XL 1000</strong>.</p>
<h3>Roadsters</h3>
<p>Le roadster est fait pour toi si tu aimes la conduite dynamique, l''agilité, et cherches une moto aussi à l''aise en ville que sur les routes sinueuses. Du fun et le pur plaisir de rouler. Le choix idéal pour une balade d''une journée dans les environs, la ville ou un week-end un peu plus loin. Nous proposons la <strong>Kawasaki Z900</strong>, un quatre-cylindres affûté dont tu tomberas amoureux au premier coup de gaz, et la vive <strong>MT-09</strong>.</p>
<h3>Supermotos</h3>
<p>Le supermoto est pour tous ceux qui veulent s''éclater dans les virages et se soucient peu du confort sur les longues distances. Position haute, cadre léger, freins puissants et pneus à profil route – le supermoto, c''est de l''adrénaline même là où tu ne l''attends pas. Une super machine pour les pilotes confirmés qui veulent tirer le maximum de la saison, et pour les amateurs de pilotage technique. Chez nous, tu peux par exemple essayer la <strong>Husqvarna 701 Supermoto</strong> (permis A), l''icône de la catégorie, ou la <strong>Yamaha XT660 X</strong>, accessible dès le permis A2.</p>
<h3>Choppers et cruisers</h3>
<p>Le chopper symbolise la route sans se presser. Selle basse, pieds en avant, mains sur un large guidon. Loue un chopper chez nous si le trajet compte plus que la destination, si tu veux savourer une balade du dimanche à deux, aller à un rassemblement ou simplement découvrir ce que ça fait quand tout le monde se retourne sur ton passage. L''assise basse te permet aussi de poser les pieds au sol en toute sécurité – c''est pourquoi certains choppers conviennent bien aux pilotes moins expérimentés. Choisis l''élégante <strong>Royal Enfield Shotgun 650</strong>, accessible avec le permis A2, ou la légendaire <strong>Honda VTX 1800</strong> et son moteur de près de deux litres, pour ceux qui veulent goûter à un vrai géant.</p>
<h3>Motos pour enfants</h3>
<p>Nous sommes une location nouvelle génération qui loue aussi des motos pour enfants. Nous avons des machines dès 3 ans pour les petits impatients les plus doués, jusqu''aux vraies motos pour les jeunes pilotes. Que ton enfant ait trois, sept ou douze ans, tu trouveras toujours chez nous une moto adaptée à son âge et à son expérience. Et nous ajoutons sans cesse de nouveaux modèles à la flotte.</p>
<h3>Scooters</h3>
<p>Le scooter est la façon la plus simple de se balader. Boîte automatique, aucune vitesse à passer, coffre sous la selle et faible consommation – tu montes et tu roules. Idéal pour une virée dans les environs, pour circuler en ville ou juste pour profiter d''une belle journée. Un excellent choix aussi pour les débutants ou les titulaires du permis B.</p>'),
('cms_variables','web.kontakt.intro','value','575844ee3743b366f7b4cbf89541be2c',NULL,
'Une question sur la <strong>location d''une moto</strong>, besoin d''aide pour choisir ?&nbsp;Appelle ou écris-nous. Nous répondons au téléphone tous les jours de 8:00 à 19:00 ; les réservations, la remise des motos et l''assistant IA fonctionnent 24h/24. Tu peux aussi nous suivre sur les réseaux sociaux.'),
('cms_variables','web.kontakt.outro.body1','value','1016d4b2ed7f23331d717bc893b5188e',NULL,
'Tu cherches une <strong>location de motos nouvelle génération</strong> fiable ? Tu es à la bonne adresse. <span style="font-weight: bold;">Nous avons des agences à Mezná, entre Prague et Brno, et en libre-service près de Brno</span>, et nous pouvons aussi te livrer la moto partout en Tchéquie.&nbsp;<div><strong>Chez nous, toute la réservation se fait facilement en ligne</strong>, quand tu veux, et tu peux ensuite <span style="font-weight: bold;">modifier toi-même les dates et les autres détails. </span>Réserve ta moto via le formulaire de réservation du site ou notre application mobile. C''est facile et réglé en quelques minutes.&nbsp;</div>'),
('cms_variables','web.kontakt.place.address_label','value','c94715f9bd3d7ace1d848fa302c6e4ff',NULL,
'Adresse :'),
('cms_variables','web.kontakt.place.billing_title','value','07c947fa1bc8a6687090045f886c86f3',NULL,
'Coordonnées de facturation'),
('cms_variables','web.kontakt.place.hours_label','value','9df43fde208f5e18a9aeddbe2e4cf35c',NULL,
'Horaires :'),
('cms_variables','web.kontakt.place.title','value','dea1e913ccd1d7ef7d903b363df713e9',NULL,
'Établissement'),
('cms_variables','web.kontakt.quick.1.label','value','174122dba2c6eb3d1ab52cc1ff4b285e',NULL,
'ÉCRIS-NOUS'),
('cms_variables','web.kontakt.quick.2.label','value','1cacfe9f66b47588d1e1d667f1401c54',NULL,
'BOÎTE DE DONNÉES (DATOVÁ SCHRÁNKA)'),
('cms_variables','web.kontakt.seo','value','59d000a63b67525b52ba1e80973069e3',NULL,
'Motogo24 est une location de motos nouvelle génération. Basés à Mezná, près de Pelhřimov, nous sommes ouverts 24h/24 et louons sans caution, équipement pilote complet inclus.'),
('cms_variables','web.kontakt.seo_text.body','value','98cb35a49bb3bc7715d525700e8b6d24',NULL,
'MotoGo24 est situé à <strong>Mezná, près de Pelhřimov</strong>. Nous y remettons et reprenons les motos <strong>tous les jours selon la réservation</strong>, week-ends et jours fériés compris ; nous répondons au téléphone tous les jours de 8:00 à 19:00. Notre seconde agence, en libre-service, se trouve à <strong>Velké Němčice, près de Brno</strong>.'),
('cms_variables','web.kontakt.seo.keywords','value','7d8bc960d6a8c80a92cca454ad190cdc',NULL,
'location de motos, location moto Pelhřimov, louer une moto, location de motos Tchéquie, contact MotoGo24, location de moto Pelhřimov'),
('cms_variables','web.layout.confirm.paydocs.continueDocs','value','5d199e753c4462f24b2c8c7ef28c3647',NULL,
'Passer à l''étape 4 — documents'),
('cms_variables','web.layout.confirm.paydocs.emailInfo','value','7c4b5ec9d60129dcd03311065689eecc',NULL,
'Nous venons de t''envoyer par e-mail le justificatif du paiement reçu (facture d''acompte et justificatif de paiement).'),
('cms_variables','web.layout.confirm.paydocs.later','value','4849e1e257c67ce64818acc205ab10ad',NULL,
'J''ajouterai mes documents plus tard'),
('cms_variables','web.layout.confirm.paydocs.lead','value','6e77e639e82d7f84ac0bbdaa99bdfa5a',NULL,
'Merci, {name}. Le paiement a bien été effectué. Il reste une dernière étape — renseigner et téléverser tes documents, pour que nous puissions confirmer ta réservation et t''envoyer les codes d''accès.'),
('cms_variables','web.layout.confirm.paydocs.leadAnon','value','bbc096792e3db4f6df8345ffc1f5a5f6',NULL,
'Merci. Le paiement a bien été effectué. Il reste une dernière étape — renseigner et téléverser tes documents, pour que nous puissions confirmer ta réservation et t''envoyer les codes d''accès.'),
('cms_variables','web.layout.confirm.paydocs.step1','value','35fca8d5255b688eb7b70f9d1d09c84a',NULL,
'Saisis les numéros de ta pièce d''identité (carte d''identité/passeport) et de ton permis de conduire.'),
('cms_variables','web.layout.confirm.paydocs.step2','value','439ca6842dfe1dc5680d509da47087de',NULL,
'Téléverse les photos de tes documents (carte d''identité/passeport + permis). Sans leur vérification, nous ne t''enverrons pas les codes d''accès — à l''agence en libre-service, le téléversement est indispensable : sans codes, tu ne peux pas entrer. À l''agence avec personnel, nous pouvons au besoin vérifier les documents sur place lors du retrait.'),
('cms_variables','web.layout.confirm.paydocs.step3','value','2877540d78f77e33fe16c8369b89ca84',NULL,
'Dès que tu as renseigné tes documents, nous confirmons la réservation et envoyons le contrat. Le code d''accès à la moto (et le code du vestiaire si tu loues de l''équipement) est envoyé après le téléversement du recto et du verso de ta carte d''identité (ou du passeport) et de ton permis, et la vérification des données.'),
('cms_variables','web.layout.confirm.pending.voucher.nextStep3','value','e8e1443ac9633723ce27dd2ca27fe550',NULL,
'Une fois le paiement crédité, tu recevras le bon cadeau dans ta boîte e-mail.'),
('cms_variables','web.layout.confirm.qrdocs.codesInfo','value','fc69c51478ff4bb7c04007a420dc404a',NULL,
'Une fois le paiement crédité, nous t''enverrons par e-mail le justificatif de paiement ; la confirmation de réservation et le contrat suivront dès que les documents seront téléversés. Le code d''accès à la moto (et le code du vestiaire si tu loues de l''équipement) sera envoyé dès que les documents seront complets et en règle.'),
('cms_variables','web.layout.confirm.qrdocs.title','value','cc624a3a1920e5d649ae9b060500e4fa',NULL,
'Documents téléversés, merci !'),
('cms_variables','web.layout.confirm.success.emailSentBooking','value','cc00b42e8f433d7d6a9278df4bc19630',NULL,
'Nous avons envoyé à ton adresse e-mail le justificatif du paiement reçu. La confirmation de réservation avec le contrat suivra dès que les documents seront téléversés.'),
('cms_variables','web.layout.confirm.success.nextBookingDocsMissing','value','61cf517da911a65e2a2638f03cc1afb3',NULL,
'Tes documents ne sont pas encore vérifiés — fais-le ultérieurement dans la modification de la réservation (photo carte d''identité/passeport + permis). Sans vérification, nous ne t''enverrons pas les codes d''accès : à l''agence en libre-service, impossible d''entrer sans eux ; à l''agence avec personnel, nous vérifierons les documents sur place lors du retrait.'),
('cms_variables','web.layout.editRez.cancel.success','value','ad742a0caeb8022a9a1bee4a19f6f51f',NULL,
'La réservation a été annulée. Nous avons lancé le remboursement de {amount} ({percent}%) — l''argent sera restitué par le même moyen que celui utilisé pour payer la réservation (sur une carte, généralement sous 5 à 10 jours ouvrés).'),
('cms_variables','web.layout.editRez.shorten.success','value','1aeb7414baa764b277ec8f6655f0346c',NULL,
'Réservation raccourcie. Nous avons lancé le remboursement de {amount} ({percent}%) — l''argent sera restitué par le même moyen que celui utilisé pour payer la réservation (sur une carte, généralement sous 5 à 10 jours ouvrés).'),
('cms_variables','web.layout.editRez.storno.note','value','37925ffeebe50aca2634d2b72d81a34c',NULL,
'Le remboursement s''effectue par le même moyen que celui utilisé pour payer la réservation (sur une carte, généralement sous 5 à 10 jours ouvrés).'),
('cms_variables','web.layout.rez.pickup.selfServiceNoDelivery','value','41a3e938c17ee0cceb2a943fb62cafa9',NULL,
'Pas encore disponible à l''agence en libre-service'),
('cms_variables','web.layout.rez.pickup.selfServiceNoDeliveryText','value','06aa490c120d99b88e4cd9b8ebc30724',NULL,
'Les motos de l''agence en libre-service se retirent et se rendent uniquement à l''agence — 24h/24 et 7j/7, grâce au code que tu reçois après le paiement et la vérification des documents. Nous n''y proposons pas encore la livraison à une adresse ni la reprise à une adresse ; nous activerons ce service à l''avenir.'),
('cms_variables','web.layout.rezervace.description','value','fbfd275fdc2f096fc9695921671bea9e',NULL,
'Réservation de moto en ligne chez MotoGo24, la location de motos nouvelle génération. Sans caution, équipement inclus, ouvert 24h/24. Choisis ta moto, tes dates et paie en ligne.'),
('cms_variables','web.layout.rezervace.keywords','value','ab41b8ed1cc5c559286d8bcb689e88a4',NULL,
'réservation de moto en ligne, louer une moto, location de moto, location de motos, online booking'),
('cms_variables','web.layout.voucher.fieldDic','value','6a21352a9cafd98178aed5d427fc4bcb',NULL,
'N° de TVA (facultatif)'),
('cms_variables','web.layout.voucher.pageTitle','value','fffb57857b94a28ec8903e15688c6a78',NULL,
'Acheter un bon cadeau | Location de motos MotoGo24'),
('cms_variables','web.mapa_stranek.outro.body2','value','064fd068fd50605730e4d87229f90d26',NULL,
'Toujours perdu ? Contacte-nous par téléphone, e-mail ou sur nos réseaux sociaux — tu les trouveras dans la rubrique <a href="/kontakt">Contact</a>. Nous répondons au téléphone tous les jours 8–19 h, et l''assistant IA du site te conseille à toute heure — pour le choix de la moto, les dates ou la commande d''un bon cadeau.'),
('cms_variables','web.oblasti.citiesLabel','value','290bf90b0240ad2c7d1b45d6cd130a6c',NULL,
'Location de motos dans les villes :'),
('cms_variables','web.oblasti.cta.buttons.0.label','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'RÉSERVER UNE MOTO'),
('cms_variables','web.oblasti.region.jihocesky_kraj.citiesTitle','value','6102306cf4915eb4896d437ba7048ca7',NULL,
'Où nous livrons la moto'),
('cms_variables','web.oblasti.region.jihocesky_kraj.h1','value','ea17b23b75c42c6543df46e98ffc65b8',NULL,
'Location de motos en Bohême-du-Sud'),
('cms_variables','web.oblasti.region.jihocesky_kraj.heroCta','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'RÉSERVER UNE MOTO'),
('cms_variables','web.oblasti.region.jihomoravsky_kraj.citiesTitle','value','6102306cf4915eb4896d437ba7048ca7',NULL,
'Où nous livrons la moto'),
('cms_variables','web.oblasti.region.jihomoravsky_kraj.heroCta','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'RÉSERVER UNE MOTO'),
('cms_variables','web.oblasti.region.vysocina.citiesTitle','value','6102306cf4915eb4896d437ba7048ca7',NULL,
'Où nous livrons la moto'),
('cms_variables','web.oblasti.region.vysocina.h1','value','db9bf1dbb1261e2433197dfa71e076be',NULL,
'Location de motos en Vysočina'),
('cms_variables','web.oblasti.region.vysocina.heroCta','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'RÉSERVER UNE MOTO'),
('cms_variables','web.oblasti.regionCta','value','81b4494e1aaf72a9f3ca9e2a4a4c7abf',NULL,
'Voir la région'),
('cms_variables','web.oblasti.seo.keywords','value','4ce1329f5deab799f09a8d96f50babf5',NULL,
'location de motos, louer une moto, location de motos par ville, location de moto, moto sans caution, MotoGo24'),
('cms_variables','web.oblasti.seo.title','value','2ab436a75c71bf62a751dd6dbc4a806c',NULL,
'Zones – location de motos par région et ville | MotoGo24'),
('cms_variables','web.pobocky.back_link','value','1f9e0dfe6f3701c36affcf3c6a30598f',NULL,
'← Toutes les agences'),
('cms_variables','web.pobocky.branches.0.gallery_title','value','d8e3037e6772bce54466c7d2e9420df2',NULL,
'Galerie photos de l''agence'),
('cms_variables','web.pobocky.branches.0.seo_title','value','cc5acd144371ac9c6b4a5be9d8b86339',NULL,
'Location de motos Pelhřimov – agence de Mezná | MotoGo24'),
('cms_variables','web.pobocky.branches.1.gallery_title','value','d8e3037e6772bce54466c7d2e9420df2',NULL,
'Galerie photos de l''agence'),
('cms_variables','web.pobocky.branches.1.gear','value','28931e776231ffb8da3ada47fbfa7cc1',NULL,
'Seuls sont disponibles <strong>le casque, le blouson avec protection dorsale, le pantalon, les gants, la cagoule et les bottes</strong> – l''équipement pilote est inclus, les bottes moto en supplément. Blousons et pantalons jusqu''à la taille <strong>4XL</strong> (les tailles supérieures, jusqu''à 6XL, sont proposées à Mezná). À l''agence en libre-service, nous ne louons ni <strong>vêtements de pluie</strong> ni autre équipement complémentaire – ils sont réservés à l''agence avec personnel de Mezná. Tu essaies l''équipement au vestiaire et, si la taille ne va pas, tu prends une autre taille disponible et tu l''indiques simplement dans le procès-verbal de remise. Le gilet réfléchissant, la trousse de secours, le constat d''accident, le bloque-disque et la clé du support de téléphone sont dans la moto.'),
('cms_variables','web.pobocky.branches.1.seo_description','value','df9593afa93c47f52f47aa3e50009499',NULL,
'Agence en libre-service près de Brno : codes de l''appli, vestiaire avec équipement, box avec la moto. Retour le dernier jour avant 24:00, parking gratuit.'),
('cms_variables','web.pobocky.branches.1.seo_title','value','74b5cdca73a156d69351b118f570b87d',NULL,
'Velké Němčice : motos à louer en libre-service | MotoGo24'),
('cms_variables','web.pobocky.seo.description','value','ea11a35edcf4f5749da458111147dbf8',NULL,
'Agences MotoGo24 : Mezná près de Pelhřimov avec remise en personne, Velké Němčice près de Brno en libre-service 24/7. Avis, itinéraire et réservation.'),
('cms_variables','web.pobocky.seo.keywords','value','d95dc2a4e3f73fea2230fc8f26c7da6c',NULL,
'agences MotoGo24, location de motos Pelhřimov, location de motos Brno, location de motos en libre-service, Velké Němčice, Mezná'),
('cms_variables','web.pobocky.seo.title','value','750db1645d79d4e5b4fff25a4d6d9a34',NULL,
'Agences de location de motos en Tchéquie – carte et avis'),
('cms_variables','web.postup.intro','value','77b44e957cb067dc3a95856b76ecfd37',NULL,
'Chez <b>Motogo24</b> – <b>la location de motos nouvelle génération</b>&nbsp;

–&nbsp;&nbsp;&nbsp;louer est simple, rapide et équitable. <b>Sans caution</b>, avec <b>l''équipement pilote inclus</b> et un <b>fonctionnement 24h/24</b> pour le retrait et le retour de la moto. Vois par toi-même à quel point c''est facile !'),
('cms_variables','web.poukazy.faq.items.0.a','value','0fcd51c95c3427932bab672be5010333',NULL,
'Tous les bons sont valables <strong>3 ans</strong> à compter de leur émission. Le bénéficiaire choisit lui-même la date de la location.'),
('cms_variables','web.poukazy.faq.items.0.q','value','646e80fbbd2609c812768bcd2ea243e1',NULL,
'Quelle est la durée de validité du bon cadeau ?'),
('cms_variables','web.poukazy.faq.items.1.q','value','8cd4433de0b9635707be678fd9497e15',NULL,
'Comment le bon est-il livré ?'),
('cms_variables','web.poukazy.faq.items.2.a','value','a923926c2923b68ab3748635632d8e83',NULL,
'Non. <strong>Nous louons sans caution</strong>. Les conditions sont claires et équitables, et l''équipement pilote est inclus.'),
('cms_variables','web.poukazy.faq.items.2.q','value','43ee2352d6941e738cc22658ff76a456',NULL,
'Le bénéficiaire doit-il verser une caution ?'),
('cms_variables','web.poukazy.faq.items.3.q','value','bf1651e01fd31a9d8b11602815e9221a',NULL,
'Peut-on changer la date d''utilisation ?'),
('cms_variables','web.poukazy.faq.items.4.q','value','3381812aab45298e9e6a1b5930f35bbb',NULL,
'Pour quelles motos le bon est-il valable ?'),
('cms_variables','web.poukazy.how.items.0','value','81a3e324fb1dd2c09edad96149cef794',NULL,
'<span style="font-weight: bold;">Motos de tourisme</span>&nbsp;– un road trip le temps d''un week-end, en Tchéquie ou à l''étranger.'),
('cms_variables','web.pujcovna.ben.bottom','value','81415de49d8987f2b769150bad5283bf',NULL,
'<b>Tu cherches une location de motos nouvelle génération ?</b> Motogo24 offre des conditions équitables, une marche à suivre claire et des machines parfaitement entretenues pour tes virées en Tchéquie et à l''étranger.'),
('cms_variables','web.pujcovna.benefits.closing','value','81415de49d8987f2b769150bad5283bf',NULL,
'<b>Tu cherches une location de motos nouvelle génération ?</b> Motogo24 offre des conditions équitables, une marche à suivre claire et des machines parfaitement entretenues pour tes virées en Tchéquie et à l''étranger.'),
('cms_variables','web.pujcovna.cta.text','value','8b2bbcdbaa0b80d52778cfbb8890a264',NULL,
'Notre <strong>location de motos nouvelle génération</strong>&nbsp;est ouverte <strong>24h/24</strong>. Quelques clics suffisent et ton voyage peut commencer.'),
('cms_variables','web.pujcovna.h1','value','4d2d9f118eb3e8ed0df039f6a72575c9',NULL,
'MotoGo24, la location de motos nouvelle génération'),
('cms_variables','web.pujcovna.intro','value','f98b74bc60393690dee0a26ea5605cd4',NULL,
'<b>MotoGo24 – la location de motos nouvelle génération</b>, avec des agences près de Pelhřimov et de Brno, propose la <b>location de motos</b> sans obstacles inutiles – sans caution, avec réservation en ligne et équipement pilote inclus. Choisis parmi les <b>motos de tourisme</b>, <b>supermotos</b>, <b>roadsters</b> et <b>motos pour enfants</b>, et pars quand tu veux, selon ta réservation.&nbsp;'),
('cms_variables','web.pujcovna.intro.body','value','f98b74bc60393690dee0a26ea5605cd4',NULL,
'<b>MotoGo24 – la location de motos nouvelle génération</b>, avec des agences près de Pelhřimov et de Brno, propose la <b>location de motos</b> sans obstacles inutiles – sans caution, avec réservation en ligne et équipement pilote inclus. Choisis parmi les <b>motos de tourisme</b>, <b>supermotos</b>, <b>roadsters</b> et <b>motos pour enfants</b>, et pars quand tu veux, selon ta réservation.&nbsp;'),
('cms_variables','web.pujcovna.intro.h1','value','4d2d9f118eb3e8ed0df039f6a72575c9',NULL,
'MotoGo24, la location de motos nouvelle génération'),
('cms_variables','web.pujcovna.process.title','value','6a96cf0b8dafe5c4c8e102f34e4413d7',NULL,
'Comment se déroule la location d''une moto'),
('cms_variables','web.pujcovna.seo.description','value','022696e26c92ff0469ab7ed43a5a8f29',NULL,
'MotoGo24 nouvelle génération : sans caution, réservation en ligne, équipement inclus. Tourisme, roadster, supermoto, enfants, scooters, choppers. 24h/24.'),
('cms_variables','web.pujcovna.seo.keywords','value','66b1433b9633bbf5dc48411f374d9a0b',NULL,
'location de motos, location de motos nouvelle génération, location moto Pelhřimov, louer une moto, location de motos Tchéquie, location de moto, location de motocycles, moto sans caution, location de motos 24h/24, MotoGo24'),
('cms_variables','web.pujcovna.seo.title','value','ed639b46aadcb858dd2b994ebc833fee',NULL,
'Location de motos nouvelle génération – à propos | MotoGo24'),
('cms_variables','web.pujcovna.step.8','value','c6ab3ac43a73b0189716a0b7bae5f810',NULL,
'8. Une remise pour ta prochaine virée – Après chacune de tes trois premières locations terminées, nous t''envoyons automatiquement un code promo pour la réservation suivante.'),
('faq_items','bc998060-a598-433c-acc3-f0f03c32ca14','question','e7a097dacb5e093814b54a61217ce862',NULL,
'Me faut-il quelque chose de particulier pour l''étranger ?'),
('faq_items','bc998060-a598-433c-acc3-f0f03c32ca14','answer','a25c86dc0b83629b825436033939f128',NULL,
'Rien de particulier – le certificat d''immatriculation et la carte verte sont fournis avec la moto. Nous te conseillons d''avoir sur toi le <strong>contrat de location</strong>, que nous t''envoyons par e-mail avec la confirmation de réservation une fois le paiement effectué et tes documents téléversés.&nbsp;<div>Le contrat de location atteste que tu utilises le véhicule légitimement en cas de contrôle de police. Nous recommandons aussi de souscrire une assurance voyage.</div>'),
('faq_items','9d0038c0-0839-4485-a900-123c816b98af','question','df6e02788922dca81b31adbdea16ee6e',NULL,
'Comment se passe la réservation ?'),
('faq_items','9d0038c0-0839-4485-a900-123c816b98af','answer','d94e13385811e62de3070ae92172ab10',NULL,
'Via le <span style="font-weight: bold;">formulaire de réservation</span>. Le <span style="font-weight: bold;">remplir </span>est <span style="font-weight: bold;">facile </span>et prend 2 minutes. Tu saisis les informations de base, vérifies le récapitulatif et le prix, puis paies en ligne.&nbsp;<div>Tu peux aussi réserver directement <span style="font-weight: bold;">dans notre nouvelle application</span>, disponible au téléchargement sur Google Play (Android) et l''App Store (iPhone).</div><div><span style="font-weight: bold;">Si les réservations en ligne ne sont pas ton truc, appelle-nous et prends rendez-vous à l''agence à une heure précise : tu pourras voir les motos et nous ferons la réservation ensemble.&nbsp;</span></div><div><div><br></div><div>Après le paiement, tu reçois par e-mail le justificatif du paiement reçu. Tu téléverses ensuite tes documents dans la réservation (carte d''identité ou passeport et permis de conduire) – dès qu''ils sont complets, tu reçois la confirmation de réservation avec le contrat de location et, pour l''agence en libre-service de Velké Němčice, les codes d''accès. Le contrat prend effet au retrait de la moto (à l''agence en libre-service, à la signature du procès-verbal de remise sur l''écran).</div></div>'),
('faq_items','745b52dd-712d-4bb8-b1ca-65204ef49b90','question','4ec205274cb78a806631ca01738d9126',NULL,
'<strong>J''ai acheté un bon MotoGo24 sur Slevomat, comment l''utiliser ?</strong><br>'),
('faq_items','745b52dd-712d-4bb8-b1ca-65204ef49b90','answer','8694a78ce09444231d40c8729e2f7713',NULL,
'<blockquote><p>Tout simplement — tu choisis la date, la moto et tout le reste directement sur notre site (en cliquant sur le bouton RÉSERVER). Dans le formulaire de réservation, tu remplis toutes les informations nécessaires et tu utilises le bon dans le champ <span style="font-weight: bold;">Code promo/bon cadeau.&nbsp;</span>Il suffit de saisir son code. Ou encore plus simple : utilise-le dans l''application MotoGo24. Le bon Slevomat est valable pour la réservation de n''importe quelle moto – il n''est pas utilisable pour l''équipement seul, l''abonnement, la boutique en ligne ni l''achat d''un bon cadeau.&nbsp;</p></blockquote>'),
('faq_items','57912624-b5dd-4412-bbcc-e20d9c7a5938','question','48da7232a60d779e51730ae85ea2803b',NULL,
'Avez-vous un programme de fidélité ?'),
('faq_items','57912624-b5dd-4412-bbcc-e20d9c7a5938','answer','2ba650c271501f89aa5619b125c72879',NULL,
'<p>Oui ! Le programme de fidélité fait partie de notre application mobile. Chaque location de moto terminée te rapporte des points et te fait monter de niveau – chaque niveau donne une remise plus élevée (de 1 à 20 %) sur tes prochaines réservations de moto faites dans l''application. Ton niveau et ce qu''il te manque pour le suivant s''affichent dans l''application après connexion. L''application est disponible sur Google Play (Android) et l''App Store (iPhone).</p>
<p>Et nous pensons à toi aussi en dehors de l''application — après chacune de tes trois premières locations de moto terminées, nous t''envoyons par e-mail un code promo de 200 CZK pour ta prochaine location.</p>'),
('faq_items','1f0e38c0-35a8-4737-93ba-bde974234a9e','question','9d055e59a2e929d5de2fb69e105c489b',NULL,
'Puis-je voyager aussi hors de l''UE ?'),
('faq_items','1f0e38c0-35a8-4737-93ba-bde974234a9e','answer','f89fa9e03915274194b3a7d2fef36fa3',NULL,
'Oui, <span style="font-weight: bold;">tu peux</span> <span style="font-weight: bold;">partir </span>aussi dans des <span style="font-weight: bold;">pays hors UE</span>. Il faut seulement respecter la validité territoriale de la carte verte liée à l''assurance responsabilité civile obligatoire – les pays autorisés sont énumérés dans le contrat de location. Il est interdit de rouler avec la moto dans les pays où la carte verte n''est pas valable (par exemple les pays d''Afrique), ainsi qu''en Biélorussie, en Iran, en Russie, en Serbie et à Chypre.&nbsp;'),
('faq_items','b0f644e0-643d-495f-b6db-7a752c02cbeb','question','8f132536deee1652123406590c02ea3b',NULL,
'Puis-je partir à l''étranger avec la moto ?'),
('faq_items','b0f644e0-643d-495f-b6db-7a752c02cbeb','answer','526c3bab24125674bf53de37d6c23ead',NULL,
'Oui, tu peux sans problème partir à l''étranger avec la moto. Nous ne limitons pas les trajets hors de Tchéquie, il faut seulement respecter la validité territoriale de l''assurance (carte verte).<br>L''assurance ne couvre pas la Biélorussie, l''Iran, la Russie, la Serbie, Chypre ni les pays où la carte verte n''est pas du tout valable (par exemple les pays d''Afrique) – il est donc interdit d''y rouler. Les pays autorisés sont énumérés dans le contrat de location.'),
('faq_items','eb9da018-552b-4c67-a224-e7b116c0c55f','question','4da24a2846bb562689d7f416004c5baf',NULL,
'Puis-je payer seulement au retrait de la moto ?'),
('faq_items','eb9da018-552b-4c67-a224-e7b116c0c55f','answer','b88a6e00718674116db9c5af9bf04f93',NULL,
'Non. Le paiement se fait toujours d''avance, en ligne – par carte (y compris Apple Pay ou Google Pay), ou par QR code / virement bancaire. En cas de virement, la réservation attend le paiement pendant le délai indiqué lors du paiement et dans l''e-mail ; si le paiement n''arrive pas à temps, la réservation est annulée et les dates sont libérées. Nous n''acceptons ni les espèces ni le paiement sur place.'),
('faq_items','77557a0b-8c40-431e-a966-34848e738b7b','question','76323002193b4244068ce2faf9ebd8f2',NULL,
'<span style="font-weight: bold;">Puis-je louer chez vous seulement l''équipement, si j''ai ma propre moto ?</span>'),
('faq_items','77557a0b-8c40-431e-a966-34848e738b7b','answer','67b5e8c4e39ef880249c997a3762c578',NULL,
'Oui. Tu peux commander et payer en ligne casque, blouson, pantalon, gants et bottes sans moto dans la rubrique <a href="/pujceni-obleceni">Location d''équipement</a> – tu y trouveras les tarifs à jour et les agences où la location est disponible.<div><br></div><div>Nous te prêtons aussi volontiers vêtements de pluie, bloque-disque, filet, sacoche de réservoir, etc. Le prix est de 100 CZK par set complet et par jour (que tu loues tout ou seulement une partie). Cet équipement complémentaire n''est loué qu''à l''agence avec personnel de Mezná, près de Pelhřimov – préviens-nous à l''avance, nous nous arrangerons. Le paiement se fait toujours d''avance en ligne – rien à payer sur place.</div>'),
('cms_pages','c3356f4a-e608-4bca-b16d-dcee9dc6c101','title','2491987ce0dbd08d382dea38dda79b25',NULL,
'Couverture contractuelle à 100 % : franchise 0 CZK'),
('cms_pages','c3356f4a-e608-4bca-b16d-dcee9dc6c101','excerpt','63e66acc256ffa44408aa2653ef856a6',NULL,
'Si tu abîmes la moto par ta faute, chez MotoGo24 ta franchise est de 0 CZK. À quelles conditions la couverture s''applique et ce qu''elle ne couvre pas – le vol, l''équipement et la violation grave des conditions générales.'),
('cms_pages','c3356f4a-e608-4bca-b16d-dcee9dc6c101','content','cf99ac28a66dd0fa6fa6a69ef4e53200',NULL,
'<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">D''abord la partie
désagréable, celle dont on n''aime pas parler</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Préparer la location d''une moto,
c''est un plaisir. Signer le contrat, beaucoup moins. Et la plupart des gens bloquent
précisément sur un point : « Et si j''abîme la moto ? »</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">C''est une question
tout à fait légitime. Même une banale chute à l''arrêt sur un parking peut laisser des rayures sur le réservoir,
un levier cassé et des valises éraflées. Et chez bien des loueurs, tu apprends alors que la franchise
est d''au moins 10 % de la valeur de la machine, soit au minimum 20 ou 30 mille couronnes. Plus
la caution bloquée sur ta carte.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">C''est exactement
ce sentiment que nous voulions supprimer de la location. Nous avions déjà supprimé la caution. Nous allons maintenant
un cran plus loin.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Qu''est-ce que la couverture contractuelle
des dommages à 100 %</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">En termes
simples : <strong>si tu endommages la moto pendant la location et que c''est de ta faute, tu ne paies pas
les dégâts. Ta franchise est de 0 CZK et les frais sont pris en charge par MotoGo24.</strong></p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Cela concerne
les situations typiques qui arrivent même aux motards expérimentés :</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• un accident de la route dont tu es responsable,</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• une chute à basse vitesse ou en tout-terrain,</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• la moto couchée sur un parking ou pendant une manœuvre,</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• un dommage dû à une manipulation imprudente.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><br></p><p style="margin-bottom: 8.0pt; line-height: 115%">Tout cela fait partie de la vie à moto, et nous le prenons comme tel.&nbsp;</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Et encore
une situation à connaître : <strong>si l''accident n''est pas de ton fait</strong> – quelqu''un
te percute, quelqu''un abîme volontairement la machine, un arbre tombe dessus pendant
une tempête – <span style="font-weight: bold;">tu ne réponds de toute façon pas du dommage. Il est réglé par l''assurance responsabilité civile
du responsable.</span></p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">À quelles conditions la couverture
s''applique</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Pour que
cela fonctionne, nous attendons de toi quatre choses. Ce ne sont pas des pièges, ce sont
des évidences :</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">1. <strong>Aucune violation grave des conditions. </strong>C''est-à-dire :
tu ne conduis pas sous l''emprise de l''alcool ou de stupéfiants, tu as un permis valide de la catégorie requise, tu ne confies la moto à personne qui ne figure pas au contrat, tu ne fais ni courses ni compétitions, et il n''y a ni acte intentionnel ni autre violation grave du contrat ou des conditions générales.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">2. <strong>Tu le signales sans tarder. </strong>Appelle-nous dès que
les circonstances le permettent. Nous avons une ligne SOS et, dans l''application MotoGo24, quelques
touches suffisent.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">3. <strong>En cas d''accident, tu appelles la police. </strong>Il est nécessaire que la police constate les faits.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">4. <strong>Tu coopères à l''enquête. </strong>Photos, constat
d''accident, description de la situation. Rien de plus.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Si tu respectes
cela, l''affaire est réglée de ton côté.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Ce que la couverture n''inclut pas –
disons-le franchement</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Nous ne voulons pas
que quelqu''un découvre une exception au moment où il se tient à côté d''une moto accidentée. Alors
franchement :</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong>Le vol
n''est pas couvert. </strong>Ici, les règles ne changent pas : si tu sécurises correctement
la machine (direction verrouillée, clé retirée, lieu public éclairé, de préférence un parking surveillé ou un garage la nuit, bloque-disque) et qu''elle
disparaît malgré tout, tu paies au maximum 30 000 CZK.&nbsp; C''est à toi de prouver que la machine était correctement sécurisée. Si tu ne respectes pas les règles de sécurisation (clé sur le contact, direction non verrouillée, pas de bloque-disque, stationnement dans un endroit non éclairé), tu réponds jusqu''à la valeur marchande habituelle de la moto.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong>L''équipement
loué a ses propres règles. </strong>Casque, blouson, gants, pantalon, cagoule, gilet réfléchissant,
trousse de secours, certificat d''immatriculation – tout cela, c''est nous qui te le confions, et c''est listé dans le procès-verbal de
remise. Si l''équipement est perdu ou n''est pas rendu, tu le paies intégralement. S''il
revient abîmé au-delà de l''usure normale, tu paies la réparation ou la remise
en état. Les petites éraflures et l''usure due à la route, nous ne les comptons évidemment pas – nous parlons
d''un casque cassé, d''un blouson déchiré ou d''un pantalon manquant.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong>La couverture
concerne la moto, pas toi ni tes affaires. </strong>Ce n''est ni une assurance santé ni
une assurance de ton propre équipement. Ta combinaison, ton casque, le téléphone dans ton sac à dos –
c''est à ta charge.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Pourquoi nous n''appelons pas cela
une « assurance tous risques »</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Parce que ce n''est pas
une assurance et qu''il serait malhonnête de l''appeler ainsi. <strong>MotoGo24 n''est pas un assureur</strong>
et la couverture contractuelle des dommages n''est pas une assurance au sens de la loi sur les assurances.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><span style="font-weight: bold;">C''est un accord
contractuel entre toi et nous, par lequel nous renonçons volontairement au droit de te
réclamer réparation des dommages à la moto.&nbsp;</span> Concrètement, le résultat est <strong>meilleur</strong> pour toi. Avec une assurance tous risques classique, un assureur s''interpose encore entre toi et le loueur – et s''il réduit ou refuse l''indemnisation, la différence finit généralement à ta charge. Chez nous, il n''y a aucun tiers.&nbsp;</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Que faire s''il se passe
quelque chose</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Note-le
quelque part, idéalement dans ton téléphone :</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">1. <strong>Mets tout le monde en sécurité. </strong>Toi, ton passager, les autres
personnes impliquées. La moto attendra !</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">2. <strong>Appelle le 155 ou le 112 s''il y a un blessé.</strong></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">3. <strong>Fais toujours venir la police </strong>(158, à l''étranger la police locale) – c''est une condition de la couverture contractuelle des dommages.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">4. <strong>Photographie tout. </strong>Les dégâts, la position des véhicules, les alentours,
les plaques d''immatriculation.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">5. <strong>Contacte-nous. </strong>Par téléphone ou via
le SOS dans l''application. Nous te guiderons pour la suite.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Ne répare rien
de ton propre chef et ne manipule plus la machine sans notre accord.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Pourquoi nous faisons cela</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Parce que nous sommes
nous-mêmes motards et que nous imaginons les inquiétudes qui te trottent dans la tête, ce qui te préoccupe et les services que tu aimerais trouver :</p><p style="margin-bottom: 8.0pt; line-height: 115%">Par exemple une location sans
caution. Sans contrat d''une sévérité absurde. Sans petits caractères à déchiffrer quelque part dans les avenants. Sans avoir en tête pendant toute la location « pourvu que je ne la fasse pas tomber, ça me coûterait une fortune ».</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">La moto, c''est
le plaisir de rouler, pas la peur. Les calculs, désormais, c''est notre affaire. Ne te prends pas la tête et prépare plutôt un beau trip – qu''il en vaille la peine !</p><p style="margin-bottom: 8.0pt; line-height: 115%">Alors bonne route et à bientôt, j''espère.</p><p style="margin-bottom: 8.0pt; line-height: 115%">Petra de MotoGo24</p>

<div style="border: none; border-bottom: solid #CCCCCC 1.0pt; padding: 0cm 0cm 6.0pt 0cm">

</div>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong><br></strong></p><p style="margin-bottom: 8.0pt; line-height: 115%"><strong>Envie de louer
une moto ? </strong>La réservation se fait en ligne en quelques minutes, sans caution, avec la couverture
des dommages incluse. Jette un œil au&nbsp;<a href="https://www.motogo24.cz/katalog" rel="noopener" target="_blank">catalogue des motos</a>&nbsp;ou télécharge l''application
MotoGo24 (Google Play pour Android, App Store pour iPhone).</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><em><span style="font-size: 9.5pt; line-height: 115%; color: #666666">Le texte complet et contraignant des conditions figure dans les Conditions générales et dans le contrat de location. Cet
article est un résumé destiné à te repérer, pas un document juridique.</span></em></p>'),
('cms_pages','8c5abd0b-e08c-4ec3-b8e9-312534d58bf7','title','d6f2dd65bb29c243f57fa8129bf6b8a8',NULL,
'7 idées de cadeaux de Noël pour motards, à dénicher à la dernière minute'),
('cms_pages','8c5abd0b-e08c-4ec3-b8e9-312534d58bf7','excerpt','a8d5fb15b366b7f4b027d8bd3c970614',NULL,
'Tu cherches un cadeau de Noël original pour un motard ou une motarde ? J''ai choisi pour toi sept idées, pratiques ou à vivre, qui raviront les amoureux des deux-roues de toutes les générations. Et le meilleur ? Tu peux les préparer pour le pied du sapin même le 24 décembre.'),
('cms_pages','8c5abd0b-e08c-4ec3-b8e9-312534d58bf7','content','8292b7cc87b6a1bc4f92de9ec4db526b',NULL,
'<h1><br></h1><p>Choisir un cadeau de Noël pour un motard est à mes yeux une discipline à part entière. Le casque, il veut l''essayer lui-même, pour les vêtements de moto il a souvent des exigences très précises, et si tu décides d''acheter quelque chose pour la moto, tu peux vite te perdre dans le monde des caractéristiques techniques, des marques et des gammes.</p><p>C''est pourquoi j''ai choisi pour toi sept idées de cadeaux de Noël qui m''ont personnellement séduite, dont certaines que j''ai même testées, et qui ne demandent aucune connaissance pointue en motos.</p><p>J''ai aussi veillé à ce que les cadeaux soient les plus universels possible. Peu importe donc que tu cherches un cadeau pour une motarde de vingt ans, un passionné de motos de tourisme de quarante ans ou un grand-père qui se souvient encore avec tendresse de sa première mobylette.</p><p>Toutes mes idées ont en plus un grand avantage, que tu apprécieras surtout si tu achètes tes cadeaux à la dernière minute. Sous forme de billet électronique, de bon ou de certificat cadeau fait maison, tu peux les glisser sous le sapin même le 24 décembre. Sans guetter nerveusement le livreur ni courir dans des magasins bondés...</p><h2>1. Un abonnement à un magazine moto</h2><p>Même si l''on trouve presque tout sur Internet aujourd''hui, les magazines papier gardent leur charme. Surtout pendant les longues soirées d''hiver, quand la moto se repose au garage et qu''il reste encore de longs mois avant la saison.</p><p>Essais de nouvelles motos, récits de voyage, interviews, curiosités techniques ou idées pour les prochaines vacances à moto. Que souhaiter de plus pendant le jeûne hivernal du motard ?</p><p>Ce qui me plaît surtout dans un abonnement, c''est qu''il ne fait pas plaisir uniquement à Noël, mais encore et encore tout au long de l''année.</p><p>À noter par exemple le magazine <span style="font-weight: bold;">Motorbike</span> ou <span style="font-weight: bold;">MotoRoute</span>, consacré surtout au voyage à moto. Un abonnement d''un an à MotoRoute, soit six numéros, coûte 499 CZK.</p><p>Les deux magazines proposent aussi un bon ou un certificat cadeau. Si tu n''as plus le temps de le recevoir, tu peux simplement en préparer un toi-même.</p><p><strong>Où l''acheter :</strong> <a href="https://www.motorbike-czech.cz/predplatne/" rel="noopener" target="_blank">Motorbike</a> ou <a href="https://www.motoroute.cz/casopis/predplatne" rel="noopener" target="_blank">MotoRoute</a>.&nbsp;</p><h2>2. Motokeška, ou quand la balade se transforme en aventure</h2><p>Quand je suis tombée sur le projet tchèque <span style="font-weight: bold;">Motokeška</span>, c''est surtout son idée qui m''a plu : associer la passion de la moto à la découverte de nouveaux lieux, à l''aventure et à un brin de compétition.</p><p>Si tu connais le géocaching classique, la recherche de caches, imagine quelque chose de similaire, version motard.</p><p>Motokeška propose plus de 3 500 kilomètres d''itinéraires moto à travers toute la République tchèque, sur lesquels les pilotes cherchent des caches QR, relèvent divers défis, répondent à des quiz et collectent des points. Le projet comprend aussi des concours avec de beaux lots. Il y a des parcours sur route comme en tout-terrain.</p><p>Ce que j''aime surtout, c''est que l''on a une raison de plus de partir à moto et de découvrir des endroits devant lesquels on serait peut-être passé sans les remarquer. Avouons-le, nous avons tous nos itinéraires préférés et oublions parfois d''en découvrir de nouveaux.</p><p>Si l''idée te séduit autant que moi, tu as le choix entre deux formules de bons cadeaux :</p><ul><li><p>Un itinéraire moto au choix – 500 CZK.</p></li><li><p>L''accès à tous les itinéraires pendant 12 mois – 2 500 CZK.</p></li></ul><p>Pas besoin de t''inscrire : quelques minutes après le paiement, un bon cadeau joliment mis en page arrive dans ta boîte e-mail, il ne reste qu''à ajouter le nom du bénéficiaire, éventuellement une dédicace, et à l''imprimer.</p><p>Pour moi, c''est un cadeau vraiment original : tu n''offres pas une seule balade, mais une année entière d''aventures à moto. Et qui sait, le bénéficiaire y fera peut-être de nouveaux amis.</p><p><strong>Où l''acheter :</strong> <a href="https://motokeska.cz/darek" rel="noopener" target="_blank">motokeska.cz/darek</a></p><h2>3. Un bon cadeau pour la location d''une moto MotoGo24</h2><p>Qu''un motard ait sa propre moto à la maison ne veut pas dire qu''il n''a pas envie d''en essayer une autre. J''ose même dire qu''il a sûrement en tête une liste de dizaines de machines qu''il aimerait essayer un jour.</p><p>Peut-être est-il tenté par un trail routier, un roadster au tempérament bien trempé, un cruiser tranquille, ou veut-il simplement essayer quelque chose de totalement différent de sa moto habituelle.</p><p>C''est pourquoi je ne pouvais pas oublier, parmi mes idées de Noël, le bon cadeau de notre location de motos <span style="font-weight: bold;">MotoGo24.</span></p><p>Tu fixes la valeur du bon selon ton budget, dès 100 CZK. Le bénéficiaire choisit ensuite la moto et la date à son goût, et il a trois ans pour l''utiliser. En plus, il ne verse aucune caution et l''équipement pilote est compris dans le prix de la location.</p><p>Personnellement, j''aime beaucoup les cadeaux à vivre. Ils ne prennent pas de place dans l''armoire, on les attend longtemps avec impatience et leurs souvenirs durent souvent bien plus que la joie d''un objet.</p><p>Et si tu fais partie des vrais retardataires de Noël, le bon électronique t''arrive par e-mail dès le paiement. Même le 24 décembre.</p><p>Et la main sur le cœur, combien de motos un motard moyen aurait-il dans son garage s''il n''était pas limité par le budget et la place ?</p><p><strong>Où l''acheter :</strong> <a href="https://www.motogo24.cz/poukazy" rel="noopener" target="_blank">Bons cadeaux MotoGo24</a></p><h2>4. BikeAngel – un cadeau que les proches du motard apprécieront aussi</h2><p>Cette idée m''a séduite pour une raison un peu différente. Il ne s''agit pas seulement du plaisir d''offrir, mais aussi de sécurité.</p><p><span style="font-weight: bold;">BikeAngel </span>propose un boîtier GPS intelligent conçu pour les motos, qui aide non seulement à protéger la moto elle-même, mais aussi à veiller à la sécurité de son pilote.</p><p>Il peut suivre la position de la moto, enregistrer l''historique des balades, alerter en cas de manipulation non autorisée et détecter une chute ou un accident.</p><p>C''est cette dernière fonction que je trouve particulièrement intéressante. Si tu as à la maison un motard qui aime partir seul pour de longues virées, tu connais peut-être ce moment où il ne donne plus de nouvelles et où les scénarios commencent à défiler dans ta tête.</p><p>En cas de chute ou d''accident détecté, le système peut envoyer une alerte avec la position GPS à un proche choisi à l''avance.</p><p>Pour moi, c''est l''un de ces cadeaux dont on espère ne jamais avoir à utiliser certaines fonctions, tout en étant content de les avoir.</p><p>Et si tu n''as plus le temps de te faire livrer l''appareil, tu peux le commander et glisser sous le sapin un certificat cadeau fait maison. L''appareil arrivera plus tard, mais la joie du cadeau peut venir dès le 24 décembre.</p><p><strong>Plus d''informations :</strong> <a href="https://bikeangel.eu/gps-lokator-na-motorku/" rel="noopener" target="_blank">BikeAngel – traceur GPS pour moto</a></p><h2>5. Un bon cadeau MotoZem</h2><p>J''avoue que sans connaître les exigences précises du bénéficiaire, je ne me risquerais pas trop à choisir son équipement moto.</p><p>La bonne taille, la matière, la coupe, la marque, les caractéristiques de sécurité ou tout simplement les goûts personnels : tout cela joue un rôle essentiel dans le choix des vêtements et accessoires moto.</p><p>Je trouve donc bien plus pratique d''offrir un bon d''achat dans un magasin où le motard choisira exactement ce dont il a besoin ou ce qu''il lorgne depuis un moment.</p><p>Par exemple, <span style="font-weight: bold;">MotoZem</span> propose des bons cadeaux électroniques, y compris en version spéciale Noël, d''une valeur de 500, 1 000, 2 000, 5 000 et 10 000 CZK. Les bons sont valables un an à compter de l''achat et s''utilisent sur la boutique en ligne comme en magasin.</p><p>Le bon électronique arrive par e-mail quelques minutes après la commande et s''active à la réception du paiement.</p><p>Ce n''est peut-être pas à première vue le cadeau le plus original du monde, mais je trouve qu''il vaut mieux offrir le choix qu''un objet qui finira au fond d''une armoire.</p><p>Et qui sait, ton cadeau contribuera peut-être au casque de ses rêves ou à l''équipement de sa prochaine expédition à moto.</p><p><strong>Où l''acheter :</strong> <a href="https://www.motozem.cz/vanocni-elektronicky-darkovy-poukaz-motozem/" rel="noopener" target="_blank">Bon cadeau électronique de Noël MotoZem</a></p><h2>6. Des places pour la pièce de théâtre Fichtl</h2><p>Motos et théâtre ? L''association est peut-être un peu inhabituelle, mais cette idée, je peux te la recommander par expérience.</p><p>Je n''ai moi-même pas résisté à la pièce Fichtl avec Pavel Liška et Michal Isteník, et en juin dernier je suis allée la voir à Kamenice nad Lipou, où elle était jouée à ciel ouvert dans la cour de la brasserie locale.</p><p>L''ambiance était formidable, le jeu des acteurs excellent, mais ce qui m''a le plus amusée, c''est leur façon d''impliquer naturellement le public, de réagir du tac au tac à tout ce qui se passait autour et d''improviser dans les situations inattendues. On ne savait plus trop où finissait le texte et où commençait l''improvisation.&nbsp;</p><p>L''histoire elle-même t''emmène dans les années quatre-vingt, au temps de l''adolescence, des premières amours, des motos et de la soif de liberté à une époque qui ne lui était guère favorable.</p><p>Et je ne crois pas qu''il faille forcément être motard ou avoir connu l''époque où l''on roulait couramment en mobylette pour apprécier le spectacle.</p><p>Si tu cherches un cadeau à vivre un peu original, les <span style="font-weight: bold;">places pour Fichtl </span>sont pour moi un excellent choix. Et j''en prendrais directement deux. Ce serait dommage de manquer une telle expérience.</p><p>La pièce se joue aussi en 2027. Je te conseille seulement de ne pas trop tarder à acheter, car certaines dates affichent complet longtemps à l''avance.</p><p><strong>Plus d''informations et dates à jour :</strong> <a href="https://divadlobolkapolivky.cz/program/" rel="noopener" target="_blank">Théâtre Bolek Polívka</a></p><h2>7. Des billets pour le plus grand salon de la moto en République tchèque</h2><p>S''il y a un point sur lequel la plupart des motards s''accordent, c''est que l''hiver est bien trop long. Alors pourquoi ne pas raccourcir un peu leur attente du printemps ?</p><p>Du 4 au 7 mars 2027, le parc des expositions PVA EXPO PRAHA à Letňany accueillera la 25e édition du salon MOTOCYKL PRAHA, qui est selon l''organisateur la plus grande exposition tchèque de motos, quads et accessoires.</p><p>Au programme : nouveaux modèles de motos, équipement, préparations et transformations uniques, motos anciennes, personnalités des sports mécaniques, voyageurs et animations intéressantes.</p><p>Ce qui me plaît surtout dans ce cadeau, c''est son timing. Après plusieurs longs mois d''hiver, quand la plupart des motards guettent avec impatience les premiers beaux jours, un tel salon est un agréable avant-goût de la saison à venir.</p><p>En plus, ce cadeau ne te coûtera pas une somme folle. Un billet standard coûte 400 CZK en prévente en ligne et arrive par e-mail au format électronique.</p><p>Je prévoirais juste un petit risque. Un modeste cadeau de Noël à quatre cents couronnes peut finalement se révéler une affaire un peu plus chère. Surtout si le bénéficiaire repère une nouvelle moto au salon…</p><p><strong>Où l''acheter :</strong> <a href="https://motocykl-praha.cz/vstupenky/" rel="noopener" target="_blank">MOTOCYKL PRAHA 2027 – billets</a></p><h2>Une petite enveloppe peut cacher une grande aventure</h2><p>Personnellement, je préfère de plus en plus les cadeaux qui se transforment avec le temps en souvenirs. Ils n''ont pas besoin d''être chers ni grands. Il suffit qu''ils fassent plaisir et donnent quelque chose à attendre.</p><p>J''espère t''avoir au moins un peu inspiré et aidé dans le choix de tes cadeaux de Noël cette année.</p><p>Et si, en lisant cet article, tu te rends compte que l''un de ces cadeaux te ferait plaisir à toi aussi, transfère-le discrètement à ton Père Noël. Il a parfois besoin qu''on le mette sur la voie.</p><p>Petra de MotoGo24 te souhaite un beau Noël serein, un hiver le plus court possible et plein de kilomètres sans encombre pour la saison moto qui arrive.</p><p><em>Les prix et conditions des différentes offres sont à jour au 8 décembre 2026.</em></p>'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','name','8baff580d2d461cbab58c4649364e5cf',NULL,
'Sweat à capuche Premium'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','description','f7d937030e74b5063e4c46d6853588b4',NULL,
'Sweat premium à capuche et zip. Doublure polaire pour un confort maximal. Logo MotoGo24 brodé sur la poitrine.'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','color','6dc27975e5c31e20ad64cfb7cee29019',NULL,
'Noir'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','material','9d4a09af477faa57855aed2360990ac3',NULL,
'80 % coton · 20 % polyester · Polaire'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','name','1569bd328c536de30a9821f950f5a9a7',NULL,
'T-shirt Ride Hard'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','description','a53c4f741fdc8015d81d3e4f27da661e',NULL,
'T-shirt premium de l''édition limitée Ride Hard. Matière douce, coupe moderne. Grand imprimé MotoGo24 Ride Hard dans le dos.'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','color','386359d9e910e211dab2e4d10ceacbd1',NULL,
'Vert'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','material','6cda2fd893962ba923eca2251ea6f591',NULL,
'100 % coton · Premium 200g/m²'),
('cms_variables','web.jak_pujcit_cena.outro.body1','value','1d7ad4fd18aa190534a07a58c314ede0','54e8488f99b531a8c5696f1cf6a9e77e',
'Ce qui est compris dans le prix, <strong>tu l''obtiens vraiment</strong> : aucun supplément pour l''équipement du pilote, pour un retrait le soir ou le week-end, ni pour la couverture contractuelle des dommages. Le prix des suppléments (équipement passager, bottes, livraison) s''affiche <strong>à l''avance</strong> dans la réservation, donc aucune surprise au retour.'),
('cms_variables','web.jak_pujcit_cena.outro.body2','value','549a994fad256cfd2c7ffdc22cac1e34','216f1fea4905748ecf3a4d4dc69f46e2',
'<strong>Aucune caution – à la place, un contrat équitable.</strong> Ailleurs, pour une grosse moto, tu verses généralement une caution remboursable de 20 000–30 000 CZK. Chez nous, nous ne bloquons rien sur ta carte et ne demandons pas d''espèces : nous misons sur un contrat de location clair et sur l''accueil personnalisé d''une agence familiale. S''il arrive quelque chose en route, appelle-nous et nous nous en occupons immédiatement.'),
('cms_variables','web.jak_pujcit_cena.gear.basic.note2','value','cb294769c08a51b74b05e9f14d3f9b58','b7471080a7c2f13a70fa8e1d73581017',
'Certaines motos sont équipées de valises – tu les trouveras sur la fiche de la moto dans le catalogue – et tu ne paies rien pour elles. Avec chaque location, tu reçois aussi un bloque-disque, un gilet réfléchissant, une trousse de secours et un support de téléphone. À Mezná, pour une moto sans valises, nous te prêtons gratuitement une sacoche de réservoir et, selon disponibilité, des vêtements de pluie ou un filet à bagages ; à l''agence en libre-service de Velké Němčice, nous ne prêtons pas d''équipement complémentaire.'),
('cms_variables','web.jak_pujcit_dokumenty.midcta.text','value','f1afac5d53d0d42b88db9448786e5573','6d8d4836a6e6db36891b7bdd3e26d61e',
'Choisis ta moto et réserve en ligne.'),
('cms_variables','web.jak_pujcit_dokumenty.required_docs.items.1','value','0a2c3a4f689482ee21829568993d4d71','dd0dd2fbde7bb50eccaf296d4f02b324',
'<strong>- un permis de conduire</strong>&nbsp;de la catégorie requise (A, A2 ou A1/B selon la moto),'),
('cms_variables','web.jak_pujcit_postup.process.steps.5.text','value','90e25d135ebe5415e07838b583230445','370e72eb4281ed1c0c213930022ea658',
'Choisis où et quand tu rends la moto – à l''agence ou, pour les motos de Mezná, aussi à une autre adresse en Tchéquie. À Velké Němčice, tu ne choisis pas d''heure de retour : tu rends la moto quand tu veux le dernier jour avant 24:00.'),
('cms_variables','web.jak_pujcit_vraceni_jinde.issues.items.1','value','9d74e50191ae64d965694574263e04cb','059531bbcebf1d89c77ff3c6a7c0c804',
'- l''équipement est endommagé au-delà de l''usure normale,'),
('cms_variables','web.jak_pujcit_vraceni_pujcovna.intro','value','9497b043b2a3a250a81aea863b6fb7e9','4bbded8fc378a168d2ca1af7d7912a81',
'Tu rends la moto à l''agence où tu l''as louée, à tout moment le dernier jour de location avant 24:00. Pas besoin de faire le plein – il faut seulement que le voyant de réserve ne soit pas allumé. À Mezná, près de Pelhřimov, pas besoin non plus de la laver ; à Velké Němčice, près de Brno, remets-la lavée dans son box et l''équipement au vestiaire – à l''aide des codes de l''application.'),
('cms_variables','web.jak_pujcit_vyzvednuti.cta.text2','value','f1afac5d53d0d42b88db9448786e5573','12df6ce5944deb2e3e39297ce9400bf8',
'Choisis ta moto et réserve en ligne.'),
('cms_variables','web.jak_pujcit_vyzvednuti.bring.items.2','value','0972bb8381f35e96b8591461322094b4','55c9a0bd120cc5fffc63b8f67486f8b5',
'- ton propre équipement – casque, blouson, pantalon, gants (si tu ne les as pas réservés chez nous)'),
('cms_variables','web.katalog_detail.outro.body2','value','4d89b38b8aa347440e8af0c0aa4fd8ee','70f69d6110fa352692a82d2a7f3e3e27',
'<span style="font-weight: 700;">Avec les motos routières, tu peux partir sans crainte à l''étranger – même hors UE ! </span>Il suffit de respecter la validité territoriale de la carte verte. Les motos pour enfants sont destinées uniquement à rouler dans un espace clos, hors de la voie publique et sous la surveillance d''un adulte.<span style="font-weight: 700;"> Nous ne limitons pas non plus le kilométrage, </span>tu n''as donc pas à craindre de suppléments pour dépassement - chez nous, il n''y en a aucun.&nbsp;<div>Si tu rencontres le moindre problème en route, contacte-nous tout simplement. <span style="font-weight: 700;">Nous sommes joignables par téléphone 24h/24 et 7j/7 pour nos clients.&nbsp;</span></div>'),
('cms_variables','web.katalog.outro.body2','value','c177163f50f701550d9b16ff697d303c','fab9e05eee00bd30387fe4ccbb34410d',
'Chaque moto de notre flotte dispose d''une fiche avec ses caractéristiques techniques complètes, des photos et les tarifs par jour. La location se fait <strong>sans caution</strong>, l''équipement pilote (casque, cagoule, blouson, pantalon, gants) est <strong>compris dans le prix de la location</strong> et tu peux fixer le retrait à l''heure qui te convient, grâce au&nbsp;<strong>fonctionnement 24h/24 pour le retrait comme pour le retour de la moto</strong>. Si tu hésites dans ton choix, contacte-nous — nous te conseillerons avec plaisir.'),
('cms_variables','web.katalog.intro','value','ddc90db2f68abf8f575599a482bee24a','83e84aca2e1740ec18ab26cae29965fe',
'Choisis dans notre offre de <strong>motos de tourisme, roadsters, supermotos, motos pour enfants, choppers et scooters</strong>. Tu peux filtrer par catégorie, permis de conduire, puissance, prix et d''autres critères.'),
('cms_variables','web.kontakt.seo.description','value','59d000a63b67525b52ba1e80973069e3','95ab274c09b9be052f4cecc9ec565ddf',
'Motogo24 est une location de motos nouvelle génération. Basés à Mezná, près de Pelhřimov, ouverts 24h/24, nous louons sans caution, équipement pilote inclus.'),
('cms_variables','web.layout.footer.aboutText','value','5978a27ccc665629c8390e6ef6ee504e','84f2f335219f4adfa490bb4d890f5ddd',
'MotoGo24 – location de motos avec deux agences : une avec personnel à <strong>Mezná, près de Pelhřimov</strong>, et une en libre-service à <strong>Velké Němčice, près de Brno</strong>. Nous louons sans caution, avec l''équipement pilote inclus et la réservation en ligne.'),
('cms_variables','web.pujcovna.benefits.items.2.text','value','34cf385ba6386e146cb2e38b9f6e4cd8','cfdaca45c447083e4c63d8992a7db2e9',
'casque, blouson, pantalon et gants'),
('cms_variables','web.pujcovna.process.steps.3.text','value','ddbc439e1a96a6dea98b5a1f105c5f63','7b244189e79e879bc42cdf8eaa234b4a',
'Paie simplement en ligne via la passerelle de paiement.'),
('cms_variables','web.pujcovna.process.steps.4.title','value','37ebbf347c196efc17c30bfdd3e419e6','e8b4e613413d1a75fe60b46d332615c0',
'5. Récupère ta moto'),
('cms_variables','web.pujcovna.process.steps.7.text','value','f9e1cd5a69ec0304402b90e5397ae09c','b0b58ca5a747fc96ef775a2910709b13',
'Après chacune de tes trois premières locations terminées, nous t''envoyons automatiquement un code promo pour la réservation suivante.'),
('cms_variables','web.eshop.outro.body1','value','e6cb2ab25a5f3009d16c63f924053189','ab60aeeadf3f6859204797561e8f73d6',
'Dans la boutique en ligne MotoGo24, nous proposons du <strong>merch et des accessoires moto</strong> – par exemple des t-shirts, des casquettes, des gants ou des cagoules. Les articles actuellement disponibles sont affichés dans l''offre au-dessus de ce texte.'),
('cms_variables','web.eshop.outro.body2','value','4b421733217171ff089a960c47121ab3','90d03088b466eec2a4cdb34a2dc92cb0',
'Nous livrons <strong>dans toute la République tchèque</strong> — tu peux choisir le <strong>retrait en personne</strong> directement chez nous ou la <strong>Poste tchèque</strong>. Le paiement se fait <strong>en ligne via la passerelle de paiement</strong>, par <strong>QR code </strong>ou <strong>virement bancaire </strong>rapidement et sans paperasse. Si tu cherches quelque chose de précis que tu ne vois pas dans l''offre, <strong>envoie-nous&nbsp;</strong><strong>un e-mail </strong>ou<strong> appelle-nous</strong>&nbsp;— nous t''aiderons volontiers à choisir, te proposerons une alternative ou commanderons l''article pour toi.&nbsp;'),
('cms_variables','web.home.motos_section.intro','value','9ed5953744ef153f739b982c23e4be7c',NULL,
'Découvre notre offre de <strong>motos de tourisme</strong>, <strong>supermotos</strong>, <strong>roadsters</strong>, <strong>motos pour enfants</strong>, <strong>scooters</strong> et <strong>choppers</strong> dans nos deux agences. Choisis la moto de ton aventure en Tchéquie ou à l''étranger et réserve en ligne.'),
('cms_variables','web.home.process.steps.0.text','value','1db1f50f9cac84f5464f2551ac12dc8e','a4c993bc409e44e280a4899692804518',
'Choisis ta moto dans notre offre de <strong>motos de tourisme</strong>, <strong>supermotos</strong>, <strong>roadsters</strong>, <strong>motos pour enfants</strong>, <strong>scooters</strong> et <strong>choppers</strong>.');

UPDATE public.cms_variables x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{fr}', CASE WHEN jsonb_typeof(x.translations -> 'fr') = 'object' THEN x.translations -> 'fr' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_fr n JOIN public.cms_variables x ON x.key = n.k
  WHERE n.t = 'cms_variables' AND md5(x.value #>> '{}') = n.src
    AND (coalesce(x.translations -> 'fr' ->> n.f, '') = '' OR md5(x.translations -> 'fr' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.key = s.k;

UPDATE public.faq_items x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{fr}', CASE WHEN jsonb_typeof(x.translations -> 'fr') = 'object' THEN x.translations -> 'fr' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_fr n JOIN public.faq_items x ON x.id::text = n.k
  WHERE n.t = 'faq_items' AND md5(to_jsonb(x) ->> n.f) = n.src
    AND (coalesce(x.translations -> 'fr' ->> n.f, '') = '' OR md5(x.translations -> 'fr' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.id::text = s.k;

UPDATE public.cms_pages x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{fr}', CASE WHEN jsonb_typeof(x.translations -> 'fr') = 'object' THEN x.translations -> 'fr' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_fr n JOIN public.cms_pages x ON x.id::text = n.k
  WHERE n.t = 'cms_pages' AND md5(to_jsonb(x) ->> n.f) = n.src
    AND (coalesce(x.translations -> 'fr' ->> n.f, '') = '' OR md5(x.translations -> 'fr' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.id::text = s.k;

UPDATE public.products x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{fr}', CASE WHEN jsonb_typeof(x.translations -> 'fr') = 'object' THEN x.translations -> 'fr' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_fr n JOIN public.products x ON x.id::text = n.k
  WHERE n.t = 'products' AND md5(to_jsonb(x) ->> n.f) = n.src
    AND (coalesce(x.translations -> 'fr' ->> n.f, '') = '' OR md5(x.translations -> 'fr' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.id::text = s.k;
