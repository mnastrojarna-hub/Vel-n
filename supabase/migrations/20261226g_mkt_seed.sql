-- =============================================================================
-- MARKETING g (7/7): výchozí data — seriál Baba Nab a karty postav podle referenčních obrázků majitele
--
-- Jen založí, co chybí (ON CONFLICT DO NOTHING) — úpravy z Velínu nikdy nepřepíše. Texty předloh
-- (bible, jazykový klíč, dějová linka) a obrázky nahraje pracovník úlohou „seed“ ze složky
-- marketing-worker/seed/. Popisy postav jsou anglicky, protože se vkládají do zadání pro video.
-- STATE 6.
-- =============================================================================

INSERT INTO public.mkt_series (slug, name, style_prompt, negative_prompt)
VALUES ('baba-nab', 'Baba Nab',
  'Stylized 3D animated feature-film look: caricatured proportions with large noses and big expressive eyes, realistic fabric, metal and dust textures, soft warm lighting, warm dusty colour palette, high detail. Vertical 9:16 framing. Deadpan comedy: every character plays the scene completely straight and serious, as an ordinary problem; nobody laughs, grins, smirks or winks at the camera.',
  'text, captions, subtitles, logos, watermarks, brand names, photorealistic humans, extra limbs, deformed hands, changing outfits, flicker, laughing, grinning, smirking')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.mkt_assets (series_id, kind, key, name, prompt, notes, images, sort)
SELECT s.id, v.kind, v.key, v.name, v.prompt, v.notes, v.images::jsonb, v.sort
  FROM public.mkt_series s
 CROSS JOIN (VALUES
  ('character', 'baba', 'Baba Nab', 10,
   'Baba Nab, a simple high-mountain shepherd: a very thin, wiry Pakistani man in his early fifties with a long hooked nose, big ears, deep wrinkles around the eyes, lively dark eyes, a bushy dark moustache, a short greying beard and one missing front tooth. Red patterned cloth headwrap tied in a knot at the back, dark messy hair sticking out from under it; he never wears goggles, glasses, a helmet or gloves. Beige shalwar kameez with rolled-up sleeves and cuffed trousers, worn brown multi-pocket vest with a single red-handled screwdriver in the chest pocket (his only tool, never a wrench), red patterned scarf around the neck, black digital watch on the left wrist, brown leather sandals. Default expression: sincerely puzzled and a little worried, raised eyebrows, wide eyes, head tilted, as if he cannot understand what people are doing; good-natured and dead serious, never angry, never laughing.',
   'Hlavní postava. Na hlavě šátek, nikdy brýle, přilba ani rukavice. Jediné nářadí je šroubovák s červenou rukojetí. Kladný zmatený hrdina: základní výraz je nechápavý. Vše říká s vážnou tváří, nikdy se nesměje. Obyčejný vysokohorský pastevec, který jede naučit Evropany jezdit na motorce; sám autoškolu nikdy nedělal.',
   '[{"path":"reference/10b-baba-karta-satek-bez-bryli.png","label":"karta se čtyřmi pohledy (šátek, bez brýlí)","primary":true}]'),
  ('character', 'rany', 'Rány (manželka)', 20,
   'Rany: a very large, round, calm Pakistani woman in her forties with a round face, a small beauty mark on her cheek and dark wavy hair under a magenta headscarf with orange flowers and an orange patterned border. Matching magenta floral kameez with an orange border, magenta shalwar trousers, gold hoop earrings, thin gold bangles on both wrists, brown leather sandals.',
   'Když Baba zakleje, uštědří mu rány.',
   '[{"path":"reference/11-rany-karta.png","label":"karta","primary":true}]'),
  ('prop', 'moped', 'Moped', 30,
   'The moped: a tiny battered 50cc step-through moped, faded red with a cream leg shield and cream side panels, rust and dents, round chrome headlight, orange indicators, two round mirrors on tall stalks, worn black patched saddle, rusty rear luggage rack with ropes, small chrome exhaust, thin spoked wheels.',
   'Druhá hlavní postava. Závazná podoba = karta 12.',
   '[{"path":"reference/12-moped-karta-finalni.png","label":"karta se čtyřmi pohledy","primary":true}]'),
  ('character', 'dcera', 'Dcera', 40,
   'The daughter: a slim girl of about ten with big brown eyes, freckles and two long dark braids, wearing a mustard-yellow headscarf embroidered with purple flowers, a mustard-yellow kameez with an embroidered flower hem, a purple patterned scarf, loose beige trousers, an engraved brass bangle and brown sandals. Clever, confident look.',
   'Jméno zatím není. Návrh role: tlumočnice — jediná, kdo rozumí cizincům.',
   '[{"path":"reference/13-dite-dcera-karta.png","label":"karta","primary":true}]'),
  ('character', 'syn_vesta', 'Syn s vestou', 50,
   'The eldest son: a thin boy of about twelve with messy dark hair and one big curled cowlick, a confident serious look, a patched blue-grey sleeveless work vest with pockets over a beige shirt with rolled sleeves, brown trousers with a torn knee rolled at the ankles and brown sandals. A small copy of his father.',
   'Jméno zatím není. Návrh role: malý mechanik.',
   '[{"path":"reference/14-dite-syn-vesta-karta.png","label":"karta","primary":true}]'),
  ('character', 'syn_prak', 'Syn s prakem', 60,
   'The slingshot son: a lanky boy of about thirteen with wild dark hair swept up, thick eyebrows, freckles, a gap between the front teeth and a focused serious look, wearing a brown striped open vest over a beige shirt, loose beige trousers and brown sandals. He always carries a wooden slingshot.',
   'Jméno zatím není. Návrh role: rošťák. Zatím jen jeden pohled — chybí karta ze čtyř stran.',
   '[{"path":"reference/15-dite-syn-prak.png","label":"jeden pohled","primary":true}]'),
  ('character', 'syn_zeleny', 'Syn v zelené košili', 70,
   'The quiet son: a thin boy of about eleven with a big round mop of dark curly hair and a thoughtful gentle face, wearing an oversized olive-green shirt with rolled sleeves and small holes, loose beige trousers rolled at the ankles and chunky brown buckle sandals.',
   'Jméno zatím není. Návrh role: účetní — všechno počítá.',
   '[{"path":"reference/16-dite-syn-zelena-kosile-karta.png","label":"karta","primary":true}]'),
  ('character', 'syn_brasna', 'Syn s brašnou', 80,
   'The satchel son: a thin, lively boy of about nine with dark curly hair, freckles, a gap tooth and an earnest serious look, wearing a faded orange t-shirt, dark brown shorts rolled at the knee, a canvas shoulder satchel with red stripes worn across the body and brown sandals.',
   'Jméno zatím není. Návrh role: obchodník — všechno vymění.',
   '[{"path":"reference/17-dite-syn-brasna-karta.png","label":"karta","primary":true}]'),
  ('character', 'nejmladsi', 'Nejmladší syn', 90,
   'The youngest son: a small boy of about five with thick dark bowl-cut hair, very big round eyes, big ears and two front teeth, wearing a maroon shirt with a stitched patch, baggy beige patched trousers, one striped sock inside one sandal and the other foot bare in its sandal.',
   'Jméno zatím není. Návrh role: ten, který se pořád ztrácí.',
   '[{"path":"reference/18-dite-nejmladsi-karta.png","label":"karta","primary":true}]'),
  ('style', 'rodina', 'Rodina pohromadě (poměr velikostí)', 100,
   '', 'Ukazuje poměr velikostí postav a naložený moped. Moped na tomto obrázku neodpovídá závazné kartě 12.',
   '[{"path":"reference/01-rodina-a-nalozeny-moped.png","label":"rodina a naložený moped","primary":true}]'),
  ('style', 'ukazka_zaberu', 'Ukázka hotového záběru', 110,
   '', 'Nálada, světlo a humor hotového záběru na výšku. Motorka neodpovídá závazné kartě 12; cedule s textem se do videa nedává.',
   '[{"path":"reference/05-scena-benzinka-62-ovci.png","label":"benzinka, 62 ovcí","primary":true}]'),
  ('location', 'vesnice', 'Vesnice v Pákistánu', 200,
   'A dusty rural village in Pakistan: mud-brick houses, a dirt road, a few acacia trees, chickens, late afternoon sun.',
   '', '[]'),
  ('location', 'prusmyk', 'Horský průsmyk u vesnice', 205,
   'A terrifyingly narrow unpaved mountain pass road carved into a cliff in northern Pakistan: loose gravel, no guardrail, a sheer drop of a thousand metres into a hazy valley, snowy peaks behind.',
   'Babova každodenní cesta — pro něj úplně obyčejná.', '[]'),
  ('location', 'silnice', 'Silnice v Evropě', 210,
   'A clean two-lane European country road through green rolling hills, tidy road markings, a village with a church tower in the distance, bright summer day.',
   '', '[]')
 ) AS v(kind, key, name, sort, prompt, notes, images)
 WHERE s.slug = 'baba-nab'
ON CONFLICT (series_id, key) DO NOTHING;
