-- Překlady textů webu do jazyka „es“ (texty, FAQ, blog, zboží) podle české verze z 25. 12. 2026.
-- Zapíše se jen tam, kde se český text od té doby nezměnil (md5) a překlad chybí, nebo je to starý překlad změněného textu.
-- Opakované spuštění nic nezmění.
CREATE TEMP TABLE _tr_es (t text, k text, f text, src text, old text, txt text) ON COMMIT DROP;
INSERT INTO _tr_es (t, k, f, src, old, txt) VALUES
('cms_variables','web.blog.outro.body1','value','261698cd8d1be2c90d33f35af9c28639',NULL,
'<p>Escribimos para ti: para moteros, futuros moteros y todos los que quieren <strong>volver de una moto de alquiler con buenos recuerdos, no con estrés</strong>.</p>
<p>Qué encontrarás aquí:</p><ul><li><strong>Consejos para moteros</strong>: desde novatos con el permiso recién estrenado hasta los más veteranos;</li><li><strong>Consejos prácticos</strong>: cómo elegir una moto de alquiler, qué hacer con un vale regalo, qué regalar a un motero, etc.;</li><li><strong>Todo sobre nuestro alquiler</strong>: por qué y cómo empezamos, por qué con nosotros <strong>no necesitas fianza</strong>, qué incluye el precio del alquiler y mucho más.</li></ul>'),
('cms_variables','web.home.hero.body','value','19f09d3baefaa7a8b34ea1936f2d8d40',NULL,
'Sucursales en Mezná y cerca de Brno, entrega en toda Chequia'),
('cms_variables','web.home.intro','value','b315bb02c8cdcc35926762a7f067d56a',NULL,
'<strong>Alquila una moto sin fianza ni preocupaciones: en nuestra sucursal de Mezná, en autoservicio cerca de Brno o con entrega en cualquier punto de Chequia.</strong> En MotoGo24 tenemos <strong>procesos internos automatizados</strong>. Creemos en reglas claras, rapidez y previsibilidad para el cliente. Todo el alquiler lo gestiona nuestro propio sistema informático, que garantiza que cada reserva y cada imprevisto se resuelvan de la misma manera. El resultado es un <strong>servicio</strong> que <strong>cumple el estándar de las grandes empresas profesionales</strong>, <strong>con la ventaja del trato personal de un alquiler de motos familiar</strong>.<div><br></div><div><strong>Principales ventajas de MotoGo24:</strong></div><div><ul><li>Somos el único alquiler de motos de Chequia con <strong>una app propia muy cuidada</strong> y un <strong>programa de fidelidad</strong>.</li><li>Alquilamos motos a <strong>cualquier persona mayor de 18 años con un permiso válido y sin requisitos de experiencia</strong>.</li><li><strong>Trabajamos con una filosofía de empresa cercana y una cobertura contractual de daños del 100%.</strong></li><li>Con nosotros lo gestionas <strong>todo online 24/7</strong> desde la comodidad de tu casa.</li><li><strong>No cobramos ninguna fianza.</strong></li><li>Alquilamos las motos con el <strong>equipamiento del piloto incluido</strong>.</li><li><strong>Si tienes tu propia moto, puedes alquilarnos solo el equipamiento</strong> (sucursal de Mezná).</li><li>No limitamos los kilómetros ni los viajes al extranjero, tampoco fuera de la UE (basta con respetar la validez de la carta verde).</li><li>Somos <strong>uno de los alquileres de motos más modernos de Chequia</strong>.</li><li>Ofrecemos una <strong>amplia selección de modelos</strong> y <strong>marcas</strong>.</li><li>La sucursal de Mezná está en un <strong>punto estratégico entre Praga y Brno</strong>, de fácil acceso desde todas las direcciones.</li><li>Cómodas instalaciones con <strong>probador, aseo, wifi y aparcamiento gratuito</strong> (sucursal de Mezná).</li></ul></div>'),
('cms_variables','web.home.motos_section.intro','value','9ed5953744ef153f739b982c23e4be7c',NULL,
'Descubre nuestra oferta de <strong>motos de turismo</strong>, <strong>supermoto</strong>, <strong>naked</strong> e <strong>infantiles</strong>, <strong>scooters</strong> y <strong>choppers</strong> de nuestras dos sucursales. Elige la moto para tu aventura por Chequia y el extranjero y reserva online.'),
('cms_variables','web.home.seo.description','value','cee966430c07a775cd99201b1bde06ce',NULL,
'Alquiler de motos sin fianza, con kilómetros ilimitados y equipamiento incluido. Abierto 24/7, gestión y pago online, cobertura contractual del 100%.'),
('cms_variables','web.home.seo.title','value','ab46cdd8455c2d493bbc88ffb3b75616',NULL,
'Alquiler de motos en Chequia sin fianza y sin límite de km'),
('cms_variables','web.jak_pujcit_cena.cta.text','value','4a6116bb6c692be4902fac18093b1818',NULL,
'Verás el precio de todos los extras en la reserva antes de pagar. Elige tu moto y reserva online.'),
('cms_variables','web.jak_pujcit_dokumenty.intro','value','62fd2c1eea15665e35880bf6d8ce27c4',NULL,
'En esta página tienes un resumen de las reglas más importantes: qué necesitas para firmar el contrato, cómo se paga, cuánto cuesta cancelar y de qué eres responsable. Más abajo puedes descargar las <strong>condiciones generales, el modelo de contrato de alquiler y las actas en PDF</strong>.'),
('cms_variables','web.jak_pujcit_postup.process.steps.8.text','value','92ddf61b3cf6ed9104ed3943acdf6003',NULL,
'Después de pagar recibirás un e-mail con el justificante de pago. Luego subes tus documentos en la reserva (DNI o pasaporte y permiso de conducir); en cuanto estén completos, recibirás la confirmación de la reserva con el contrato de alquiler y las instrucciones de recogida. En la sucursal de autoservicio de Velké Němčice, además, recibirás los códigos de acceso tras la verificación de tus documentos: en la app, por e-mail y por SMS.'),
('cms_variables','web.jak_pujcit_vraceni_pujcovna.cta.text','value','b412e3cda9c5a6765901c5f9e85960e1',NULL,
'Llámanos o escríbenos: estaremos encantados de ayudarte.'),
('cms_variables','web.jak_pujcit_vraceni_pujcovna.process.steps.3.title','value','31398efb7e71e49da74bff53804a8e0c',NULL,
'Recibirás la confirmación y la factura por e-mail (y, tras cada uno de tus tres primeros alquileres, también un código de descuento)'),
('cms_variables','web.jak_pujcit_vyzvednuti.intro','value','ae32ac9eff0fcd147dac224c97934a99',NULL,
'Recoger la moto lleva unos minutos. En <strong>Mezná, cerca de Pelhřimov</strong>, te la entregamos en persona a la hora que elegiste en la reserva: repasamos juntos la moto, el equipamiento y el acta de entrega. En la <strong>sucursal de autoservicio de Velké Němčice, cerca de Brno</strong>, recoges la moto y el equipamiento sin personal, con los códigos de la app.'),
('cms_variables','web.jak_pujcit.intro','value','54021776bd0a066baa06a3c3eb6f0a48',NULL,
'En Motogo24, un alquiler de motos de nueva generación,&nbsp;

–&nbsp;&nbsp;&nbsp;alquilar es sencillo, rápido y justo.'),
('cms_variables','web.jak.intro','value','b196f25ddca37961d9e5ca3273160af0',NULL,
'En Motogo24, un alquiler de motos de nueva generación,&nbsp;

–&nbsp; alquilar es sencillo, rápido y justo.'),
('cms_variables','web.katalog.outro.body1','value','943b6fb47f9df4bcef54a5ca93d9039d',NULL,
'<p>En el catálogo de MotoGo24 encontrarás cinco categorías principales de motos, además de scooters: elige según lo que esperes de la ruta:</p>
<h3>Motos de turismo</h3>
<p><strong>Las trail y de turismo son el corazón de nuestra flota.</strong> Cómodas, potentes y equipadas para viajes largos en moto. Alquila una moto de turismo si planeas un viaje de varios días por Chequia o al extranjero, ir en pareja con todo el equipaje o simplemente quieres una máquina de la que no te bajes con dolor de espalda después de ocho horas de ruta. Tenemos clásicos como la <strong>Suzuki DL650 V-Strom</strong>, la moderna italiana de media cilindrada <strong>Benelli TRK 702 X</strong> y la vieja conocida <strong>Varadero XL 1000</strong>.</p>
<h3>Motos naked</h3>
<p>La naked es para ti si te gusta la conducción dinámica, te encanta la agilidad y buscas una moto igual de buena en la ciudad que en carreteras de curvas. Diversión y puro placer de conducir. Ideal para salidas de un día por los alrededores, para moverte por la ciudad o para escapadas de fin de semana más lejos. Tenemos la afilada <strong>Kawasaki Z900</strong> de cuatro cilindros, de la que te enamorarás al primer golpe de gas, o la ágil <strong>MT-09</strong>.</p>
<h3>Supermoto</h3>
<p>La supermoto es para quien quiere volar de verdad en las curvas y no se preocupa demasiado por la comodidad en viajes largos. Posición alta, chasis ligero, frenos potentes y neumáticos de asfalto: la supermoto da adrenalina incluso donde no la esperas. Una gran máquina para pilotos avanzados que quieren exprimir la temporada y para los aficionados a la conducción técnica por los alrededores. Con nosotros puedes probar la <strong>Husqvarna 701 Supermoto</strong> (permiso A), el icono de toda la categoría, o la <strong>Yamaha XT660 X</strong>, que ya puedes llevar con el permiso A2.</p>
<h3>Choppers y cruisers</h3>
<p>La chopper es el símbolo de rodar sin prisas. Asiento bajo, pies adelantados, manos en un manillar ancho. Alquila una chopper si disfrutas más del camino que del destino, quieres saborear un paseo de domingo en pareja, ir a una concentración o simplemente vivir una vez qué se siente cuando todos se giran a mirarte. Además, el asiento bajo te permite llegar al suelo con seguridad; por eso algunas choppers son muy agradecidas también para pilotos con menos experiencia. Elige la elegante <strong>Royal Enfield Shotgun 650</strong>, que puedes llevar con el permiso A2, o la legendaria <strong>Honda VTX 1800</strong>, con un motor de casi dos litros, para quienes quieran probar un auténtico gigante.</p>
<h3>Motos infantiles</h3>
<p>Somos un alquiler de motos de nueva generación que también alquila motos infantiles. Tenemos máquinas desde los 3 años para los pequeños más hábiles e impacientes hasta motos completas para pilotos adolescentes. Tanto si tu hijo tiene tres, siete o doce años, aquí siempre encontrarás una moto acorde a su edad y experiencia. Además, ampliamos constantemente la flota con nuevos modelos.</p>
<h3>Scooters</h3>
<p>El scooter es la forma más fácil de dar una vuelta. Cambio automático, sin marchas, hueco bajo el asiento y bajo consumo: te subes y arrancas. Ideal para una excursión por los alrededores, para moverte por la ciudad y para quien simplemente quiere alegrarse un bonito día. Y una gran opción también para principiantes o titulares del permiso B.</p>'),
('cms_variables','web.kontakt.intro','value','575844ee3743b366f7b4cbf89541be2c',NULL,
'¿Tienes alguna pregunta sobre el <strong>alquiler de una moto</strong> o necesitas ayuda para elegir?&nbsp;Llama o escribe. Atendemos consultas telefónicas todos los días de 8:00 a 19:00; las reservas, la entrega de motos y el asistente de IA funcionan sin parar. También puedes seguirnos en redes sociales.'),
('cms_variables','web.kontakt.outro.body1','value','1016d4b2ed7f23331d717bc893b5188e',NULL,
'¿Buscas un <strong>alquiler de motos de nueva generación</strong> fiable? Estás en el lugar correcto. <span style="font-weight: bold;">Tenemos sucursales en Mezná, entre Praga y Brno, y una de autoservicio cerca de Brno</span>, y además te llevamos la moto a cualquier punto de Chequia.&nbsp;<div><strong>Toda la reserva la gestionas cómodamente online</strong> cuando quieras, y después también puedes <span style="font-weight: bold;">modificar tú mismo las fechas y otros detalles. </span>Reserva tu moto con el formulario de reserva de la web o con nuestra app móvil. Es fácil y en pocos minutos lo tienes listo.&nbsp;</div>'),
('cms_variables','web.kontakt.outro.body2','value','d6bc66e5d7c3c3e7bc6e77f519645a0a',NULL,
'<span style="font-weight: bold; font-size: medium;">Principales ventajas de nuestro alquiler de motos:</span><div><div>- Somos el único alquiler de motos de Chequia con un <span style="font-weight: bold;">sistema avanzado de reserva y pago totalmente automatizados</span>. <span style="font-weight: bold;">Con nosotros no tienes que esperar la confirmación de la reserva ni pagar nada más en el sitio. Lo resuelves todo tú mismo al momento.</span></div><div>- Somos el único alquiler de motos de la República Checa con una <span style="font-weight: bold;">app muy cuidada con programa de fidelidad</span>. Acumula descuentos y recompensas con cada nueva reserva.&nbsp;</div><div><strong>- Alquilamos a todo el mundo, sin requisitos de experiencia.</strong> Mientras la mayoría de alquileres exige 2–3 años de permiso y miles de kilómetros recorridos, nosotros no ponemos ninguna de esas condiciones. Basta con un permiso válido de la categoría correspondiente, tener al menos 18 años y ganas de salir.</div><div>-&nbsp;<strong>Alquilamos sin fianza.</strong> Sin bloquear decenas de miles de coronas en tu tarjeta y sin entregar efectivo.&nbsp;</div><div>-&nbsp;<strong>Somos un alquiler de motos de nueva generación</strong> y uno de los más grandes de la República Checa. Gracias a nuestra amplia flota, siempre encontrarás una moto adecuada.</div><div>-&nbsp;<strong>Una amplia selección de motos para cada piloto.</strong> En nuestra flota encontrarás <strong>motos de turismo, naked, supermoto e infantiles, choppers y scooters</strong>:&nbsp;desde máquinas para principiantes absolutos y niños hasta potentes motos de turismo para viajes de varios días por la República Checa y el extranjero.</div><div>- En nuestra flota encontrarás <span style="font-weight: bold;">motos de 16 marcas</span>.</div><div>- MotoGo24 funciona con procesos internos firmes y <span style="font-weight: bold;">muy claros</span>.</div><div>- <span style="font-weight: bold;">Trabajamos con una filosofía de empresa cercana y una cobertura contractual de daños del 100%</span>:&nbsp;¿tienes un accidente y dañas la moto? No te cobramos nada, salvo que incumplas gravemente las condiciones del contrato de alquiler.</div><div>-&nbsp;<strong>Reservas y en una hora puedes estar rodando.</strong> Sin esperar días la confirmación y sin papeleo innecesario por adelantado. Tramitamos tu reserva prácticamente al momento y la moto ya te está esperando. En la sucursal de autoservicio de Velké Němčice te enviamos los códigos de acceso tras verificar tus documentos.</div><div>-&nbsp;<strong>Sin límites de horario para recoger y devolver.</strong> Ni la recogida ni la devolución de la moto tienen un horario fijo: puedes reservar una moto perfectamente <strong>para la una de la madrugada</strong> o para el domingo por la noche. Nos adaptamos a tus planes.</div><div>-&nbsp;<strong>Lo gestionas todo online, 24/7.</strong> Rellenas el formulario de reserva, eliges la moto, las fechas y la hora de recogida, y cuando quieras cambias tú mismo en la reserva lo que necesites. Sin regateos, sin colas y sin barrera idiomática: la web y el sistema de reservas también están en otros idiomas.</div><div>-&nbsp;<strong>Equipamiento del piloto incluido.</strong> Te prestamos gratis casco, pasamontañas, chaqueta, pantalones y guantes: te ahorras miles en comprar tu propio equipo. Lo agradecerás especialmente si vienes de lejos y no quieres cargar con él.</div><div>-&nbsp;<strong>Instalaciones cómodas en el mismo sitio.</strong> Hemos creado un espacio agradable que no encontrarás en la mayoría de alquileres pequeños. Puedes usar aparcamiento gratuito, probador, wifi y aseo.</div><div>-&nbsp;<strong>Un lugar tranquilo, sin el estrés de la ciudad.</strong> Estamos en Mezná, cerca de Pelhřimov: de fácil acceso en coche, estratégicamente entre Praga y Brno, cerca de la autopista D1. Sin dar vueltas por calles de sentido único, sin buscar aparcamiento ni pagarlo en el centro de una gran ciudad.</div><div>-&nbsp;<strong>Somos un alquiler de motos familiar.</strong> Lo hacemos de corazón. Tratamos a cada cliente de forma individual y cuidamos cada máquina con esmero.</div><div>-&nbsp;<strong>Viajes al extranjero sin restricciones.</strong> No limitamos en absoluto los viajes al extranjero con nuestras motos: basta con respetar la validez territorial indicada en la carta verde.</div></div>'),
('cms_variables','web.kontakt.place.address_label','value','c94715f9bd3d7ace1d848fa302c6e4ff',NULL,
'Dirección:'),
('cms_variables','web.kontakt.place.billing_title','value','07c947fa1bc8a6687090045f886c86f3',NULL,
'Datos de facturación'),
('cms_variables','web.kontakt.place.hours_label','value','9df43fde208f5e18a9aeddbe2e4cf35c',NULL,
'Horario:'),
('cms_variables','web.kontakt.place.title','value','dea1e913ccd1d7ef7d903b363df713e9',NULL,
'Establecimiento'),
('cms_variables','web.kontakt.quick.1.label','value','174122dba2c6eb3d1ab52cc1ff4b285e',NULL,
'ESCRÍBENOS'),
('cms_variables','web.kontakt.quick.2.label','value','1cacfe9f66b47588d1e1d667f1401c54',NULL,
'BUZÓN ELECTRÓNICO'),
('cms_variables','web.kontakt.seo','value','59d000a63b67525b52ba1e80973069e3',NULL,
'Motogo24 es un alquiler de motos de nueva generación. Estamos en Mezná, cerca de Pelhřimov, abrimos sin parar y alquilamos sin fianza, con todo el equipamiento del piloto incluido.'),
('cms_variables','web.kontakt.seo_text.body','value','98cb35a49bb3bc7715d525700e8b6d24',NULL,
'MotoGo24 está en <strong>Mezná, cerca de Pelhřimov</strong>. Aquí entregamos y recibimos las motos <strong>según reserva todos los días</strong>, también fines de semana y festivos; atendemos consultas telefónicas todos los días de 8:00 a 19:00. Nuestra segunda sucursal, de autoservicio, está en <strong>Velké Němčice, cerca de Brno</strong>.'),
('cms_variables','web.kontakt.seo.keywords','value','7d8bc960d6a8c80a92cca454ad190cdc',NULL,
'alquiler de motos, alquiler de motos Pelhřimov, alquilar moto, alquiler de motos Chequia, contacto MotoGo24, alquilar moto Pelhřimov'),
('cms_variables','web.layout.confirm.paydocs.continueDocs','value','5d199e753c4462f24b2c8c7ef28c3647',NULL,
'Continuar al paso 4: documentos'),
('cms_variables','web.layout.confirm.paydocs.emailInfo','value','7c4b5ec9d60129dcd03311065689eecc',NULL,
'Acabamos de enviarte por e-mail el justificante del pago recibido (factura de anticipo y comprobante de pago).'),
('cms_variables','web.layout.confirm.paydocs.later','value','4849e1e257c67ce64818acc205ab10ad',NULL,
'Subiré los documentos más tarde'),
('cms_variables','web.layout.confirm.paydocs.lead','value','6e77e639e82d7f84ac0bbdaa99bdfa5a',NULL,
'Gracias, {name}. El pago se ha realizado correctamente. Queda un último paso: rellenar y subir tus documentos para que podamos confirmar tu reserva y enviarte los códigos de acceso.'),
('cms_variables','web.layout.confirm.paydocs.leadAnon','value','bbc096792e3db4f6df8345ffc1f5a5f6',NULL,
'Gracias. El pago se ha realizado correctamente. Queda un último paso: rellenar y subir tus documentos para que podamos confirmar tu reserva y enviarte los códigos de acceso.'),
('cms_variables','web.layout.confirm.paydocs.step1','value','35fca8d5255b688eb7b70f9d1d09c84a',NULL,
'Rellena los números de tu documento de identidad (DNI/pasaporte) y de tu permiso de conducir.'),
('cms_variables','web.layout.confirm.paydocs.step2','value','439ca6842dfe1dc5680d509da47087de',NULL,
'Sube fotos de tus documentos (DNI/pasaporte + permiso). Sin verificarlos no te enviaremos los códigos de acceso: en la sucursal de autoservicio es imprescindible subirlos, sin códigos no podrás entrar. En la sucursal con personal podemos revisar los documentos al recoger la moto.'),
('cms_variables','web.layout.confirm.paydocs.step3','value','2877540d78f77e33fe16c8369b89ca84',NULL,
'En cuanto rellenes los documentos, confirmaremos la reserva y enviaremos el contrato. El código de acceso a la moto (y el del vestuario, si alquilas equipamiento) lo enviaremos cuando subas el anverso y el reverso del DNI (o pasaporte) y del permiso y se comprueben los datos.'),
('cms_variables','web.layout.confirm.pending.voucher.nextStep3','value','e8e1443ac9633723ce27dd2ca27fe550',NULL,
'Cuando se abone el pago, recibirás el vale regalo en tu correo electrónico.'),
('cms_variables','web.layout.confirm.qrdocs.codesInfo','value','fc69c51478ff4bb7c04007a420dc404a',NULL,
'Cuando se abone el pago, te enviaremos por e-mail el justificante de pago; la confirmación de la reserva y el contrato los enviaremos en cuanto estén subidos tus documentos. El código de acceso a la moto (y el del vestuario, si alquilas equipamiento) lo enviaremos cuando los documentos estén completos y en orden.'),
('cms_variables','web.layout.confirm.qrdocs.title','value','cc624a3a1920e5d649ae9b060500e4fa',NULL,
'Documentos subidos, ¡gracias!'),
('cms_variables','web.layout.confirm.success.emailSentBooking','value','cc00b42e8f433d7d6a9278df4bc19630',NULL,
'Te hemos enviado por e-mail el justificante del pago recibido. Enviaremos la confirmación de la reserva con el contrato en cuanto estén subidos tus documentos.'),
('cms_variables','web.layout.confirm.success.nextBookingDocsMissing','value','61cf517da911a65e2a2638f03cc1afb3',NULL,
'Tus documentos aún no están verificados: verifícalos más tarde en la modificación de la reserva (foto del DNI/pasaporte + permiso). Sin verificación no te enviaremos los códigos de acceso: en la sucursal de autoservicio no podrás entrar sin ellos; en la sucursal con personal revisaremos tus documentos al recoger la moto.'),
('cms_variables','web.layout.editRez.cancel.success','value','ad742a0caeb8022a9a1bee4a19f6f51f',NULL,
'La reserva se ha cancelado. Hemos iniciado el reembolso de {amount} ({percent}%): el dinero volverá por la misma vía con la que se pagó la reserva (a tarjeta, normalmente en 5–10 días laborables).'),
('cms_variables','web.layout.editRez.shorten.success','value','1aeb7414baa764b277ec8f6655f0346c',NULL,
'Reserva acortada. Hemos iniciado el reembolso de {amount} ({percent}%): el dinero volverá por la misma vía con la que se pagó la reserva (a tarjeta, normalmente en 5–10 días laborables).'),
('cms_variables','web.layout.editRez.storno.note','value','37925ffeebe50aca2634d2b72d81a34c',NULL,
'El reembolso se hace por la misma vía con la que se pagó la reserva (a tarjeta, normalmente en 5–10 días laborables).'),
('cms_variables','web.layout.rez.pickup.selfServiceNoDelivery','value','41a3e938c17ee0cceb2a943fb62cafa9',NULL,
'Aún no disponible en la sucursal de autoservicio'),
('cms_variables','web.layout.rez.pickup.selfServiceNoDeliveryText','value','06aa490c120d99b88e4cd9b8ebc30724',NULL,
'Las motos de la sucursal de autoservicio se recogen y se devuelven solo en la sucursal, sin parar (24/7), con el código que recibirás tras pagar y verificar los documentos. Por ahora no ofrecemos entrega ni recogida en una dirección para ellas; activaremos este servicio en el futuro.'),
('cms_variables','web.layout.rezervace.description','value','fbfd275fdc2f096fc9695921671bea9e',NULL,
'Reserva online una moto en MotoGo24, alquiler de nueva generación. Sin fianza, equipamiento incluido y 24/7. Elige moto y fechas y paga online.'),
('cms_variables','web.layout.rezervace.keywords','value','ab41b8ed1cc5c559286d8bcb689e88a4',NULL,
'reserva de moto online, alquilar moto, alquiler de moto, alquiler de motos, reserva online'),
('cms_variables','web.layout.voucher.fieldDic','value','6a21352a9cafd98178aed5d427fc4bcb',NULL,
'NIF-IVA (opcional)'),
('cms_variables','web.layout.voucher.pageTitle','value','fffb57857b94a28ec8903e15688c6a78',NULL,
'Comprar un vale regalo | Alquiler de motos MotoGo24'),
('cms_variables','web.mapa_stranek.outro.body2','value','064fd068fd50605730e4d87229f90d26',NULL,
'¿Sigues sin orientarte? Contáctanos por teléfono, e-mail o redes sociales; las encontrarás en la sección <a href="/kontakt">Contacto</a>. Atendemos consultas telefónicas todos los días de 8 a 19, y el asistente de IA de la web te ayuda en cualquier momento: a elegir moto y fechas y a pedir un vale regalo.'),
('cms_variables','web.oblasti.citiesLabel','value','290bf90b0240ad2c7d1b45d6cd130a6c',NULL,
'Alquiler de motos en las ciudades:'),
('cms_variables','web.oblasti.cta.buttons.0.label','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'RESERVAR UNA MOTO'),
('cms_variables','web.oblasti.region.jihocesky_kraj.citiesTitle','value','6102306cf4915eb4896d437ba7048ca7',NULL,
'Adónde te llevamos la moto'),
('cms_variables','web.oblasti.region.jihocesky_kraj.h1','value','ea17b23b75c42c6543df46e98ffc65b8',NULL,
'Alquiler de motos en la región de Bohemia Meridional'),
('cms_variables','web.oblasti.region.jihocesky_kraj.heroCta','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'RESERVAR UNA MOTO'),
('cms_variables','web.oblasti.region.jihomoravsky_kraj.citiesTitle','value','6102306cf4915eb4896d437ba7048ca7',NULL,
'Adónde te llevamos la moto'),
('cms_variables','web.oblasti.region.jihomoravsky_kraj.heroCta','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'RESERVAR UNA MOTO'),
('cms_variables','web.oblasti.region.vysocina.citiesTitle','value','6102306cf4915eb4896d437ba7048ca7',NULL,
'Adónde te llevamos la moto'),
('cms_variables','web.oblasti.region.vysocina.h1','value','db9bf1dbb1261e2433197dfa71e076be',NULL,
'Alquiler de motos Vysočina'),
('cms_variables','web.oblasti.region.vysocina.heroCta','value','ad7416d3dc1df9d72d45890c5d720551',NULL,
'RESERVAR UNA MOTO'),
('cms_variables','web.oblasti.regionCta','value','81b4494e1aaf72a9f3ca9e2a4a4c7abf',NULL,
'Ver región'),
('cms_variables','web.oblasti.seo.keywords','value','4ce1329f5deab799f09a8d96f50babf5',NULL,
'alquiler de motos, alquilar moto, alquiler de motos por ciudad, alquiler de moto, moto sin fianza, MotoGo24'),
('cms_variables','web.oblasti.seo.title','value','2ab436a75c71bf62a751dd6dbc4a806c',NULL,
'Alquiler de motos por región y ciudad, Chequia | MotoGo24'),
('cms_variables','web.pobocky.back_link','value','1f9e0dfe6f3701c36affcf3c6a30598f',NULL,
'← Todas las sucursales'),
('cms_variables','web.pobocky.branches.0.gallery_title','value','d8e3037e6772bce54466c7d2e9420df2',NULL,
'Galería de fotos de la sucursal'),
('cms_variables','web.pobocky.branches.0.seo_title','value','cc5acd144371ac9c6b4a5be9d8b86339',NULL,
'Alquiler de motos Pelhřimov – sucursal Mezná | MotoGo24'),
('cms_variables','web.pobocky.branches.1.gallery_title','value','d8e3037e6772bce54466c7d2e9420df2',NULL,
'Galería de fotos de la sucursal'),
('cms_variables','web.pobocky.branches.1.gear','value','28931e776231ffb8da3ada47fbfa7cc1',NULL,
'Solo hay <strong>casco, chaqueta con espaldera, pantalones, guantes, pasamontañas y botas</strong>: el equipamiento del piloto está incluido y las botas de moto tienen suplemento. Chaquetas y pantalones hasta la talla <strong>4XL</strong> (tallas mayores, hasta 6XL, las ofrecemos en Mezná). En la sucursal de autoservicio no alquilamos <strong>trajes de lluvia</strong> ni otro equipamiento adicional: solo en la sucursal con personal de Mezná. Te pruebas el equipamiento en el vestuario y, si la talla no te va bien, coges otra disponible y simplemente la marcas en el acta de entrega. El chaleco reflectante, el botiquín, el parte de accidente, el candado de disco y la llave del soporte del móvil los encontrarás en la moto.'),
('cms_variables','web.pobocky.branches.1.seo_description','value','df9593afa93c47f52f47aa3e50009499',NULL,
'Así funciona el autoservicio cerca de Brno: códigos de la app, vestuario con equipo y box con la moto. Devolución hasta las 24:00, parking gratis.'),
('cms_variables','web.pobocky.branches.1.seo_title','value','74b5cdca73a156d69351b118f570b87d',NULL,
'Velké Němčice: alquiler de motos en autoservicio | MotoGo24'),
('cms_variables','web.pobocky.seo.description','value','ea11a35edcf4f5749da458111147dbf8',NULL,
'Mapa de sucursales MotoGo24: Mezná (Pelhřimov) con entrega en persona y Velké Němčice (Brno) en autoservicio 24/7. Opiniones, ruta y reserva.'),
('cms_variables','web.pobocky.seo.keywords','value','d95dc2a4e3f73fea2230fc8f26c7da6c',NULL,
'sucursales MotoGo24, alquiler de motos Pelhřimov, alquiler de motos Brno, alquiler de motos en autoservicio, Velké Němčice, Mezná'),
('cms_variables','web.pobocky.seo.title','value','750db1645d79d4e5b4fff25a4d6d9a34',NULL,
'Sucursales de alquiler de motos en Chequia – mapa y reseñas'),
('cms_variables','web.postup.intro','value','77b44e957cb067dc3a95856b76ecfd37',NULL,
'En <b>Motogo24</b>, un <b>alquiler de motos de nueva generación</b>,&nbsp;

–&nbsp;&nbsp;&nbsp;alquilar es sencillo, rápido y justo. <b>Sin fianza</b>, <b>con el equipamiento del piloto incluido</b> y <b>servicio 24/7</b> para recoger y devolver la moto. ¡Comprueba lo fácil que es!'),
('cms_variables','web.poukazy.faq.items.0.a','value','0fcd51c95c3427932bab672be5010333',NULL,
'Todos los vales son válidos durante <strong>3 años</strong> desde la fecha de emisión. La persona agasajada elige la fecha del alquiler.'),
('cms_variables','web.poukazy.faq.items.0.q','value','646e80fbbd2609c812768bcd2ea243e1',NULL,
'¿Qué validez tiene un vale regalo?'),
('cms_variables','web.poukazy.faq.items.1.q','value','8cd4433de0b9635707be678fd9497e15',NULL,
'¿Cómo se entrega el vale?'),
('cms_variables','web.poukazy.faq.items.2.a','value','a923926c2923b68ab3748635632d8e83',NULL,
'No. <strong>Alquilamos sin fianza</strong>. Las condiciones son claras y justas, y el equipamiento del piloto está incluido.'),
('cms_variables','web.poukazy.faq.items.2.q','value','43ee2352d6941e738cc22658ff76a456',NULL,
'¿Tiene que pagar fianza quien recibe el regalo?'),
('cms_variables','web.poukazy.faq.items.3.q','value','bf1651e01fd31a9d8b11602815e9221a',NULL,
'¿Se puede cambiar la fecha de canje?'),
('cms_variables','web.poukazy.faq.items.4.q','value','3381812aab45298e9e6a1b5930f35bbb',NULL,
'¿Para qué motos se puede usar el vale?'),
('cms_variables','web.poukazy.how.items.0','value','81a3e324fb1dd2c09edad96149cef794',NULL,
'<span style="font-weight: bold;">Motos de turismo</span>:&nbsp;un viaje de fin de semana por toda Chequia y el extranjero.'),
('cms_variables','web.pujcovna.ben.bottom','value','81415de49d8987f2b769150bad5283bf',NULL,
'<b>¿Buscas un alquiler de motos de nueva generación?</b> Motogo24 ofrece condiciones justas, un proceso claro y motos en un estado impecable para viajes por la República Checa y el extranjero.'),
('cms_variables','web.pujcovna.benefits.closing','value','81415de49d8987f2b769150bad5283bf',NULL,
'<b>¿Buscas un alquiler de motos de nueva generación?</b> Motogo24 ofrece condiciones justas, un proceso claro y motos en un estado impecable para viajes por la República Checa y el extranjero.'),
('cms_variables','web.pujcovna.cta.text','value','8b2bbcdbaa0b80d52778cfbb8890a264',NULL,
'Nuestro <strong>alquiler de motos de nueva generación</strong>&nbsp;está abierto <strong>sin parar</strong>. Unos pocos clics y tu ruta puede empezar.'),
('cms_variables','web.pujcovna.h1','value','4d2d9f118eb3e8ed0df039f6a72575c9',NULL,
'MotoGo24, alquiler de motos de nueva generación'),
('cms_variables','web.pujcovna.intro','value','f98b74bc60393690dee0a26ea5605cd4',NULL,
'<b>MotoGo24, un alquiler de motos de nueva generación</b> con sucursales cerca de Pelhřimov y de Brno, ofrece <b>alquiler de motos</b> sin obstáculos innecesarios: sin fianza, con reserva online y el equipamiento del piloto incluido. Elige entre motos de <b>turismo</b>, <b>supermoto</b>, <b>naked</b> e <b>infantiles</b> y sal cuando quieras según tu reserva.&nbsp;'),
('cms_variables','web.pujcovna.intro.body','value','f98b74bc60393690dee0a26ea5605cd4',NULL,
'<b>MotoGo24, un alquiler de motos de nueva generación</b> con sucursales cerca de Pelhřimov y de Brno, ofrece <b>alquiler de motos</b> sin obstáculos innecesarios: sin fianza, con reserva online y el equipamiento del piloto incluido. Elige entre motos de <b>turismo</b>, <b>supermoto</b>, <b>naked</b> e <b>infantiles</b> y sal cuando quieras según tu reserva.&nbsp;'),
('cms_variables','web.pujcovna.intro.h1','value','4d2d9f118eb3e8ed0df039f6a72575c9',NULL,
'MotoGo24, alquiler de motos de nueva generación'),
('cms_variables','web.pujcovna.process.title','value','6a96cf0b8dafe5c4c8e102f34e4413d7',NULL,
'Cómo funciona el alquiler de una moto'),
('cms_variables','web.pujcovna.seo.description','value','022696e26c92ff0469ab7ed43a5a8f29',NULL,
'MotoGo24, alquiler de motos de nueva generación. Sin fianza, reserva online y equipo incluido. Turismo, naked, infantiles, scooters, choppers. 24/7.'),
('cms_variables','web.pujcovna.seo.keywords','value','66b1433b9633bbf5dc48411f374d9a0b',NULL,
'alquiler de motos, alquiler de motos de nueva generación, alquiler de motos Pelhřimov, alquilar moto, alquiler de motos Chequia, alquiler de moto, alquiler de motocicletas, moto sin fianza, alquiler de motos 24/7, MotoGo24'),
('cms_variables','web.pujcovna.seo.title','value','ed639b46aadcb858dd2b994ebc833fee',NULL,
'Nuestro alquiler de motos de nueva generación | MotoGo24'),
('cms_variables','web.pujcovna.step.8','value','c6ab3ac43a73b0189716a0b7bae5f810',NULL,
'8. Descuento en tu próxima ruta: tras cada uno de tus tres primeros alquileres completados te enviamos automáticamente un código de descuento para la siguiente reserva.'),
('faq_items','bc998060-a598-433c-acc3-f0f03c32ca14','question','e7a097dacb5e093814b54a61217ce862',NULL,
'¿Necesito algo especial para viajar al extranjero?'),
('faq_items','bc998060-a598-433c-acc3-f0f03c32ca14','answer','a25c86dc0b83629b825436033939f128',NULL,
'Nada especial: el permiso de circulación y la carta verde van con la moto. Recomendamos llevar el <strong>contrato de alquiler</strong>, que te enviamos por e-mail junto con la confirmación de la reserva una vez pagada y con tus documentos subidos.&nbsp;<div>El contrato de alquiler sirve como prueba del uso autorizado del vehículo en un posible control policial. También recomendamos contratar un seguro de viaje.</div>'),
('faq_items','9d0038c0-0839-4485-a900-123c816b98af','question','df6e02788922dca81b31adbdea16ee6e',NULL,
'¿Cómo funciona la reserva?'),
('faq_items','9d0038c0-0839-4485-a900-123c816b98af','answer','d94e13385811e62de3070ae92172ab10',NULL,
'Con el <span style="font-weight: bold;">formulario de reserva</span>. <span style="font-weight: bold;">Rellenarlo </span>es <span style="font-weight: bold;">fácil </span>y lleva 2 minutos. Introduces los datos básicos, revisas el resumen y el precio y pagas online.&nbsp;<div>También puedes reservar directamente <span style="font-weight: bold;">en nuestra nueva app</span>, disponible para descargar en Google Play (Android) y en la App Store (iPhone).</div><div><span style="font-weight: bold;">Si no te convencen las reservas online, llámanos y queda a una hora concreta en el propio alquiler, donde podrás ver las motos y hacemos la reserva juntos.&nbsp;</span></div><div><div><br></div><div>Después de pagar recibirás por e-mail el justificante del pago. Luego subes tus documentos en la reserva (DNI o pasaporte y permiso de conducir); en cuanto estén completos, llegará la confirmación de la reserva con el contrato de alquiler y, en la sucursal de autoservicio de Velké Němčice, también los códigos de acceso. El contrato entra en vigor al recoger la moto (en la sucursal de autoservicio, al firmar el acta de entrega en la pantalla).</div></div>'),
('faq_items','745b52dd-712d-4bb8-b1ca-65204ef49b90','question','4ec205274cb78a806631ca01738d9126',NULL,
'<strong>He comprado un vale de MotoGo24 en Slevomat, ¿cómo lo canjeo?</strong><br>'),
('faq_items','745b52dd-712d-4bb8-b1ca-65204ef49b90','answer','8694a78ce09444231d40c8729e2f7713',NULL,
'<blockquote><p>Muy fácil: eliges la fecha, la moto y todo lo demás directamente en nuestra web (haz clic en el botón RESERVAR). En el formulario de reserva rellenas todos los datos necesarios y aplicas el vale en el campo <span style="font-weight: bold;">Código de descuento/vale regalo.&nbsp;</span>Basta con introducir su código. O aún más sencillo: canjéalo en la app MotoGo24. El vale de Slevomat es válido para reservar cualquier moto; no se puede usar para equipamiento por separado, suscripción, tienda online ni para comprar un vale regalo.&nbsp;</p></blockquote>'),
('faq_items','57912624-b5dd-4412-bbcc-e20d9c7a5938','question','48da7232a60d779e51730ae85ea2803b',NULL,
'¿Tenéis programa de fidelidad?'),
('faq_items','57912624-b5dd-4412-bbcc-e20d9c7a5938','answer','2ba650c271501f89aa5619b125c72879',NULL,
'<p>¡Sí! El programa de fidelidad forma parte de nuestra app móvil. Por cada alquiler de moto completado acumulas puntos y subes de nivel; cada nivel supone un descuento mayor (del 1 al 20%) en las siguientes reservas de moto hechas en la app. Al iniciar sesión verás en la app tu nivel y cuánto te falta para el siguiente. Encontrarás la app en Google Play (Android) y en la App Store (iPhone).</p>
<p>Y también pensamos en ti fuera de la app: tras cada uno de tus tres primeros alquileres de moto completados te enviamos por e-mail un código de descuento de 200 Kč para el próximo alquiler.</p>'),
('faq_items','1f0e38c0-35a8-4737-93ba-bde974234a9e','question','9d055e59a2e929d5de2fb69e105c489b',NULL,
'¿Puedo viajar también fuera de la UE?'),
('faq_items','1f0e38c0-35a8-4737-93ba-bde974234a9e','answer','f89fa9e03915274194b3a7d2fef36fa3',NULL,
'Sí, <span style="font-weight: bold;">puedes</span> <span style="font-weight: bold;">viajar </span>también a <span style="font-weight: bold;">países de fuera de la UE</span>. Solo hay que respetar la validez territorial de la carta verde por el seguro obligatorio de responsabilidad civil; los países permitidos están enumerados en el contrato de alquiler. No está permitido viajar con la moto a países donde la carta verde no es válida (por ejemplo, los Estados africanos) ni a Bielorrusia, Irán, Rusia, Serbia y Chipre.&nbsp;'),
('faq_items','b0f644e0-643d-495f-b6db-7a752c02cbeb','question','8f132536deee1652123406590c02ea3b',NULL,
'¿Puedo viajar al extranjero con la moto?'),
('faq_items','b0f644e0-643d-495f-b6db-7a752c02cbeb','answer','526c3bab24125674bf53de37d6c23ead',NULL,
'Sí, puedes viajar al extranjero con la moto sin problema. No limitamos los viajes fuera de Chequia, solo hay que respetar la validez territorial del seguro (carta verde).<br>El seguro no cubre Bielorrusia, Irán, Rusia, Serbia ni Chipre, ni los países donde la carta verde no es válida (por ejemplo, los Estados africanos); por eso está prohibido viajar a esos países. Los países permitidos están enumerados en el contrato de alquiler.'),
('faq_items','eb9da018-552b-4c67-a224-e7b116c0c55f','question','4da24a2846bb562689d7f416004c5baf',NULL,
'¿Puedo pagar al recoger la moto?'),
('faq_items','eb9da018-552b-4c67-a224-e7b116c0c55f','answer','b88a6e00718674116db9c5af9bf04f93',NULL,
'No. Siempre se paga online por adelantado: con tarjeta (también con Apple Pay o Google Pay), o con código QR / transferencia bancaria. Con transferencia, la reserva espera el pago durante el plazo que verás junto al pago y en el e-mail; si el pago no llega a tiempo, la reserva se cancela y las fechas quedan libres. No aceptamos efectivo ni pagos en el sitio.'),
('faq_items','77557a0b-8c40-431e-a966-34848e738b7b','question','76323002193b4244068ce2faf9ebd8f2',NULL,
'<span style="font-weight: bold;">¿Puedo alquilar solo el equipamiento si tengo mi propia moto?</span>'),
('faq_items','77557a0b-8c40-431e-a966-34848e738b7b','answer','67b5e8c4e39ef880249c997a3762c578',NULL,
'Sí. Puedes pedir y pagar online el casco, la chaqueta, los pantalones, los guantes y las botas sin moto en la sección <a href="/pujceni-obleceni">Alquiler de equipamiento</a>; allí encontrarás la lista de precios actual y las sucursales donde está disponible.<div><br></div><div>También te prestamos encantados trajes de lluvia, candado de disco, red de equipaje, bolsa de depósito, etc. El precio es de 100 Kč por todo el set/día (da igual si quieres todo o solo una parte). Este equipamiento adicional solo lo alquilamos en la sucursal con personal de Mezná, cerca de Pelhřimov: avísanos con antelación y lo acordamos. Siempre se paga online por adelantado; en el sitio no se paga nada.</div>'),
('cms_pages','c3356f4a-e608-4bca-b16d-dcee9dc6c101','title','2491987ce0dbd08d382dea38dda79b25',NULL,
'Cobertura contractual de daños del 100%: franquicia 0 Kč'),
('cms_pages','c3356f4a-e608-4bca-b16d-dcee9dc6c101','excerpt','63e66acc256ffa44408aa2653ef856a6',NULL,
'Si dañas la moto por tu culpa, en MotoGo24 tu franquicia es de 0 Kč. En qué condiciones se aplica la cobertura y qué no cubre: robo, equipamiento e incumplimiento grave de las Condiciones Generales.'),
('cms_pages','c3356f4a-e608-4bca-b16d-dcee9dc6c101','content','cf99ac28a66dd0fa6fa6a69ef4e53200',NULL,
'<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Primero, esa parte
incómoda de la que a nadie le gusta hablar</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Planear el alquiler de una moto
es divertido. Firmar el contrato, no tanto. Y la mayoría de la gente se atasca justo en
un punto: «¿Y si rompo la moto?»</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Es una pregunta
totalmente legítima. Incluso una simple caída en parado en un aparcamiento puede dejar arañazos en el depósito,
una maneta rota y las maletas raspadas. En muchos alquileres te enteras entonces de que la franquicia
es de al menos el 10% del valor de la moto, como mínimo unas 20 o 30 mil coronas. Y además
está la fianza que te bloquean en la tarjeta.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Justo esa
sensación es la que queríamos eliminar del alquiler. Antes ya quitamos la fianza. Ahora damos un
paso más.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Qué es la cobertura contractual
de daños del 100%</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Dicho de forma
sencilla: <strong>si durante el alquiler dañas la moto y la culpa es tuya, no pagas
los daños. Tu franquicia es de 0 Kč y los costes los asume MotoGo24.</strong></p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Se aplica a
situaciones típicas que les pasan incluso a moteros con experiencia:</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• un accidente de tráfico que has provocado tú,</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• una caída a baja velocidad o en terreno difícil,</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• tumbar la moto en el aparcamiento o al maniobrar,</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 4.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">• daños por una manipulación descuidada.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><br></p><p style="margin-bottom: 8.0pt; line-height: 115%">Esto sencillamente forma parte de la vida en moto y así nos lo tomamos.&nbsp;</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Y otra
situación que conviene conocer: <strong>si el accidente no lo causas tú</strong> (otra persona te
golpea, alguien daña la moto a propósito, le cae un árbol encima durante un
vendaval), <span style="font-weight: bold;">tampoco respondes de los daños. Se resuelven a través del seguro obligatorio
de responsabilidad civil del culpable.</span></p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">En qué condiciones se aplica
la cobertura</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Para que
funcione, necesitamos cuatro cosas de ti. No son trampas, son cosas
de sentido común:</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">1. <strong>Que no haya un incumplimiento grave de las condiciones. </strong>Es decir:
no conduces bajo los efectos del alcohol o de sustancias estupefacientes, tienes un permiso válido de la categoría correspondiente, no dejas la moto a nadie que no figure en el contrato, no participas en carreras ni competiciones y no hay dolo ni otro incumplimiento grave del contrato o de las Condiciones Generales.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">2. <strong>Avisas de inmediato. </strong>Llámanos en cuanto las
circunstancias lo permitan. Tenemos una línea SOS y en la app MotoGo24 lo haces con un par de
toques.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">3. <strong>En caso de accidente llamas a la Policía. </strong>Es necesario que la policía compruebe lo ocurrido.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">4. <strong>Colaboras en la investigación. </strong>Fotos, parte de
accidente, descripción de la situación. Nada más.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Si cumples
esto, por tu parte está todo resuelto.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Qué no incluye la cobertura:
lo decimos claro</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">No queremos que
nadie descubra una excepción cuando ya está delante de una moto accidentada. Así que,
sin rodeos:</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong>El robo
no forma parte de la cobertura. </strong>Aquí las reglas no cambian: si aseguras la moto
correctamente (dirección bloqueada, llave retirada, lugar público iluminado, de noche idealmente un aparcamiento vigilado o un garaje, uso del candado de disco) y aun así
desaparece, pagas como máximo 30 000 Kč.&nbsp; Eres tú quien debe demostrar que la moto estaba bien asegurada. Si incumples las reglas de seguridad (llave en el contacto, dirección sin bloquear, sin candado de disco, aparcamiento en un lugar sin iluminar), respondes hasta el valor de mercado habitual de la moto.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong>El equipamiento
prestado tiene sus propias reglas. </strong>Casco, chaqueta, guantes, pantalones, pasamontañas, chaleco reflectante,
botiquín, permiso de circulación: todo esto te lo entregamos nosotros y figura en el acta de
entrega. Si el equipamiento se pierde o no se devuelve, lo pagas íntegro. Si
vuelve dañado más allá del desgaste normal, pagas la reparación o la restitución al
estado original. Los roces y el desgaste normal de la conducción, por supuesto, no los reclamamos: hablamos
de un casco roto, una chaqueta rasgada o unos pantalones que faltan.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong>La cobertura se
refiere a la moto, no a ti ni a tus cosas. </strong>No es un seguro de salud ni un
seguro de tu propio equipo. Tu mono, tu casco, el móvil en la mochila:
eso es cosa tuya.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Por qué no lo llamamos
«seguro a todo riesgo»</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Porque no es
un seguro y no sería justo llamarlo así. <strong>MotoGo24 no es una aseguradora</strong>
y la cobertura contractual de daños no es un seguro en el sentido de la legislación de seguros.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><span style="font-weight: bold;">Es un acuerdo
contractual entre tú y nosotros por el que renunciamos voluntariamente al derecho a reclamarte
la indemnización por los daños de la moto.&nbsp;</span> En la práctica, para ti el resultado es <strong>mejor</strong>. Con un seguro a todo riesgo clásico, entre tú y el alquiler hay además una aseguradora, y si reduce o rechaza la indemnización, la diferencia suele acabar pagándola tú. Con nosotros no hay ningún tercero.&nbsp;</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Qué hacer si pasa
algo</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Guárdalo en
algún sitio, idealmente en el móvil:</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">1. <strong>Garantiza la seguridad. </strong>La tuya, la del pasajero y la de los demás
implicados. ¡La moto puede esperar!</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">2. <strong>Llama al 155 o al 112 si hay alguien herido.</strong></p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">3. <strong>Avisa siempre a la policía </strong>(158; en el extranjero, a la policía local): es condición de la cobertura contractual de daños.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">4. <strong>Fotografía todo. </strong>Los daños, la posición de los vehículos, el entorno,
las matrículas.</p>

<p style="margin-top: 0cm; margin-right: 0cm; margin-bottom: 5.0pt; margin-left: 36.0pt; text-indent: -18.0pt; line-height: 115%">5. <strong>Contáctanos. </strong>Por teléfono o con
el SOS de la app. Te guiamos en lo demás.</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">No repares nada
por tu cuenta y no sigas manipulando la moto sin acordarlo con nosotros.</p>

<h2 style="margin-top: 18.0pt; margin-right: 0cm; margin-bottom: 7.0pt; margin-left: 0cm"><strong><span style="font-size: 14.0pt; color: #1F6FB2">Por qué lo hacemos</span></strong></h2>

<p style="margin-bottom: 8.0pt; line-height: 115%">Porque nosotros
también somos moteros y nos hacemos una idea de qué temores te rondan, qué te preocupa y qué servicios te gustaría tener:</p><p style="margin-bottom: 8.0pt; line-height: 115%">Por ejemplo, alquilar sin
fianza. Sin un contrato absurdamente duro. Sin leer letra pequeña escondida en anexos. Sin tener durante todo el alquiler en la cabeza «que no se me caiga, que me costaría una fortuna».</p>

<p style="margin-bottom: 8.0pt; line-height: 115%">Una moto tiene que
ir de disfrutar la ruta, no de asustar. A partir de ahora las cuentas son cosa nuestra. Tú no te comas la cabeza y mejor planea un buen viaje, ¡que merezca la pena!</p><p style="margin-bottom: 8.0pt; line-height: 115%">Así que buena ruta y ojalá nos veamos pronto.</p><p style="margin-bottom: 8.0pt; line-height: 115%">Petra, de MotoGo24</p>

<div style="border: none; border-bottom: solid #CCCCCC 1.0pt; padding: 0cm 0cm 6.0pt 0cm">

</div>

<p style="margin-bottom: 8.0pt; line-height: 115%"><strong><br></strong></p><p style="margin-bottom: 8.0pt; line-height: 115%"><strong>¿Quieres alquilar
una moto? </strong>Gestionas la reserva online en pocos minutos, sin fianza y con la cobertura
de daños incluida en el precio. Echa un vistazo al&nbsp;<a href="https://www.motogo24.cz/katalog" rel="noopener" target="_blank">catálogo de motos</a>&nbsp;o descarga la app
MotoGo24 (Google Play para Android y App Store para iPhone).</p>

<p style="margin-bottom: 8.0pt; line-height: 115%"><em><span style="font-size: 9.5pt; line-height: 115%; color: #666666">El texto completo y vinculante de las condiciones está en las Condiciones Generales y en el contrato de alquiler. Este
artículo es un resumen orientativo, no un documento jurídico.</span></em></p>'),
('cms_pages','8c5abd0b-e08c-4ec3-b8e9-312534d58bf7','title','d6f2dd65bb29c243f57fa8129bf6b8a8',NULL,
'7 ideas de regalos de Navidad para moteros que puedes conseguir a última hora'),
('cms_pages','8c5abd0b-e08c-4ec3-b8e9-312534d58bf7','excerpt','a8d5fb15b366b7f4b027d8bd3c970614',NULL,
'¿Buscas un regalo de Navidad original para un motero o una motera? He elegido para ti siete ideas prácticas y de experiencias que gustarán a los amantes de las dos ruedas de todas las generaciones. ¿Y lo mejor? Puedes tenerlas listas bajo el árbol incluso el mismo día de Nochebuena.'),
('cms_pages','8c5abd0b-e08c-4ec3-b8e9-312534d58bf7','content','8292b7cc87b6a1bc4f92de9ec4db526b',NULL,
'<h1><br></h1><p>Elegir un regalo de Navidad para un motero es, en mi opinión, toda una disciplina. El casco quiere probárselo él mismo, con la ropa de moto suele tener exigencias muy concretas y, si decides comprar algo directamente para la moto, puedes perderte fácilmente en un mundo de datos técnicos, marcas y gamas de modelos.</p><p>Por eso he elegido para ti siete ideas de regalos de Navidad que personalmente me han llamado la atención, algunas incluso las he probado yo misma, y para las que no necesitas grandes conocimientos sobre motos.</p><p>Además, al elegirlas he pensado en que fueran lo más universales posible. Da igual si buscas un regalo para una motera de veinte años, para un apasionado de las motos de turismo de cuarenta o para un abuelo que todavía recuerda con cariño su primer ciclomotor.</p><p>Todas mis ideas tienen además una gran ventaja que apreciarás sobre todo si dejas las compras navideñas para el último momento. Ya sea en forma de entrada electrónica, vale o certificado de regalo hecho por ti, puedes ponerlas bajo el árbol incluso el día de Nochebuena. Sin esperar con los nervios de punta al mensajero ni correr por tiendas abarrotadas...</p><h2>1. Suscripción a una revista de motos</h2><p>Aunque hoy encontramos casi todo en internet, las revistas impresas de toda la vida siguen teniendo su encanto. Sobre todo en las largas tardes de invierno, cuando la moto descansa en el garaje y todavía quedan unos cuantos meses para que empiece la temporada.</p><p>Pruebas de motos nuevas, reportajes de viajes, entrevistas, curiosidades técnicas o inspiración para las próximas vacaciones en moto. ¿Qué más se puede pedir durante el ayuno motero del invierno?</p><p>Lo que más me gusta de una suscripción es que no alegra a quien la recibe solo en Nochebuena, sino una y otra vez a lo largo de todo el año.</p><p>Merecen atención, por ejemplo, la revista <span style="font-weight: bold;">Motorbike</span> o <span style="font-weight: bold;">MotoRoute</span>, centrada sobre todo en los viajes en moto. La suscripción anual a MotoRoute, con seis números, cuesta 499 Kč.</p><p>Ambas revistas ofrecen además la posibilidad de emitir un vale o certificado de regalo. Si ya no llega a tiempo, puedes preparar fácilmente el tuyo.</p><p><strong>Dónde comprarlo:</strong> <a href="https://www.motorbike-czech.cz/predplatne/" rel="noopener" target="_blank">Motorbike</a> o <a href="https://www.motoroute.cz/casopis/predplatne" rel="noopener" target="_blank">MotoRoute</a>.&nbsp;</p><h2>2. Motokeška, o cuando una salida en moto se convierte en aventura</h2><p>Cuando descubrí el proyecto checo <span style="font-weight: bold;">Motokeška</span>, me atrajo sobre todo su idea: unir la pasión por las motos con el descubrimiento de lugares nuevos, la aventura y un poco de competitividad.</p><p>Si conoces el geocaching clásico, es decir, la búsqueda de cachés escondidos, imagina algo parecido, pero en versión motera.</p><p>Motokeška ofrece más de 3 500 kilómetros de rutas moteras por toda la República Checa, en las que los pilotos buscan cachés con códigos QR, cumplen diversas misiones, responden preguntas de concurso y suman puntos. El proyecto incluye además sorteos de premios interesantes. No faltan rutas de carretera ni off-road.</p><p>Lo que más me gusta es que te da un motivo más para salir en moto y descubrir lugares por los que quizá de otro modo habrías pasado sin darte cuenta. Reconozcámoslo: todos tenemos nuestras rutas favoritas y a veces nos olvidamos un poco de descubrir otras nuevas.</p><p>Si esta idea te ha gustado tanto como a mí, tienes dos opciones de vales regalo:</p><ul><li><p>Una ruta motera a tu elección: 500 Kč.</p></li><li><p>Acceso a todas las rutas durante 12 meses: 2 500 Kč.</p></li></ul><p>No tienes que registrarte en ningún sitio y, pocos minutos después de pagar, te llegará por e-mail un vale regalo bien diseñado, en el que solo tienes que añadir el nombre de la persona, si quieres una dedicatoria, e imprimirlo.</p><p>Para mí es un regalo realmente original: no regalas solo una salida, sino todo un año de aventuras moteras. Y quién sabe, quizá con ellas la persona que lo reciba haga nuevos amigos.</p><p><strong>Dónde comprarlo:</strong> <a href="https://motokeska.cz/darek" rel="noopener" target="_blank">motokeska.cz/darek</a></p><h2>3. Vale regalo para alquilar una moto de MotoGo24</h2><p>Que un motero tenga su propia moto en casa no significa, ni mucho menos, que no le apetezca probar otra. Me atrevo incluso a decir que tendrá en la cabeza una lista de quizá decenas de máquinas que le gustaría probar en el futuro.</p><p>Puede que le tiente una trail, una naked con mucho temperamento, una cruiser relajada o que simplemente quiera probar algo completamente distinto de lo que suele conducir.</p><p>Precisamente por eso no podía faltar entre mis ideas navideñas el vale regalo de nuestro alquiler de motos <span style="font-weight: bold;">MotoGo24.</span></p><p>Tú decides el valor del vale según tu presupuesto, desde 100 Kč. Después, quien lo recibe elige la moto y la fecha a su gusto y tiene tres años enteros para usarlo. Además, no tiene que pagar ninguna fianza y el equipamiento del piloto está incluido en el precio del alquiler.</p><p>A mí personalmente me encantan los regalos de experiencias. No ocupan sitio en el armario, puedes esperarlos con ilusión durante mucho tiempo y los recuerdos suelen durar mucho más que la alegría de un objeto.</p><p>Y si eres de los auténticos rezagados navideños, el vale electrónico te llega por e-mail inmediatamente después del pago. Incluso el día de Nochebuena.</p><p>Y siendo sinceros, ¿cuántas motos tendría en el garaje un motero medio si no lo limitaran el dinero y el espacio?</p><p><strong>Dónde comprarlo:</strong> <a href="https://www.motogo24.cz/poukazy" rel="noopener" target="_blank">Vales regalo MotoGo24</a></p><h2>4. BikeAngel: un regalo que también agradecerán los seres queridos del motero</h2><p>Esta idea me llamó la atención por un motivo algo distinto. No se trata solo de la alegría del regalo, sino también de la seguridad.</p><p><span style="font-weight: bold;">BikeAngel </span>ofrece un dispositivo GPS inteligente para motos que ayuda no solo a proteger la propia moto, sino también a velar por la seguridad del piloto.</p><p>Puede seguir la posición de la moto, registrar el historial de rutas, avisar de una manipulación no autorizada y detectar una posible caída o accidente.</p><p>Precisamente esta última función me parece especialmente interesante. Si tienes en casa a un motero al que le gusta hacer viajes largos en solitario, quizá conozcas esa sensación cuando lleva un buen rato sin dar señales y empiezan a pasarte por la cabeza todo tipo de escenarios.</p><p>Si se detecta una caída o un accidente, el sistema puede enviar un aviso con la posición GPS a una persona de confianza elegida de antemano.</p><p>Para mí es uno de esos regalos cuyas funciones uno desea no tener que usar nunca, pero que se alegra de tener.</p><p>Y si ya no llegas a tiempo para recibir el dispositivo, puedes pedirlo y preparar tu propio certificado de regalo para ponerlo bajo el árbol. El dispositivo llegará más tarde, pero la ilusión del regalo puede llegar ya en Nochebuena.</p><p><strong>Más información:</strong> <a href="https://bikeangel.eu/gps-lokator-na-motorku/" rel="noopener" target="_blank">BikeAngel – localizador GPS para moto</a></p><h2>5. Vale regalo de MotoZem</h2><p>Reconozco que no me lanzaría a elegir equipamiento de moto sin conocer las preferencias concretas de la persona.</p><p>La talla correcta, el material, el corte, la marca, las características de seguridad o sencillamente el gusto personal. Todo eso pesa bastante a la hora de elegir ropa y accesorios de moto.</p><p>Por eso me parece mucho más práctico regalar un vale de una tienda, donde el motero elija exactamente lo que necesita o lo que lleva tiempo mirando.</p><p>Por ejemplo, <span style="font-weight: bold;">MotoZem</span> ofrece vales regalo electrónicos, también con un diseño navideño especial, por valor de 500, 1 000, 2 000, 5 000 y 10 000 Kč. Los vales son válidos un año desde la compra y se pueden usar tanto en la tienda online como en las tiendas físicas.</p><p>El vale electrónico llega por e-mail pocos minutos después del pedido y se activa al recibirse el pago.</p><p>Puede que a primera vista no sea el regalo más original del mundo, pero sigue pareciéndome mejor regalar la posibilidad de elegir que algo que acabe olvidado en el armario.</p><p>Y quién sabe, quizá tu regalo contribuya al casco soñado o al equipamiento para la próxima expedición en moto.</p><p><strong>Dónde comprarlo:</strong> <a href="https://www.motozem.cz/vanocni-elektronicky-darkovy-poukaz-motozem/" rel="noopener" target="_blank">Vale regalo electrónico navideño de MotoZem</a></p><h2>6. Entradas para la obra de teatro Fichtl</h2><p>¿Motos y teatro? Quizá una combinación poco habitual, pero precisamente esta idea puedo recomendártela por experiencia propia.</p><p>Y es que yo misma no pude resistirme a la obra Fichtl, con Pavel Liška y Michal Isteník, y este junio fui a verla a Kamenice nad Lipou, donde se representó al aire libre en el patio de la cervecería local.</p><p>El ambiente fue increíble y las interpretaciones estupendas, pero lo que más me divirtió fue la capacidad de los actores para implicar al público con naturalidad, reaccionar al instante a todo lo que ocurría alrededor e improvisar en situaciones inesperadas. En ese momento ya ni sabías dónde terminaba el guion y empezaba la improvisación.&nbsp;</p><p>La historia en sí te lleva a los años ochenta, a la época de la adolescencia, los primeros amores, las motos y el ansia de libertad en un tiempo que no la favorecía demasiado.</p><p>Tampoco creo que para disfrutar de la obra haya que ser necesariamente motero o haber vivido la época en que los ciclomotores eran cosa de todos los días.</p><p>Así que, si buscas un regalo de experiencia un poco diferente, para mí las <span style="font-weight: bold;">entradas para Fichtl </span>son sin duda una gran elección. Y yo compraría directamente dos. Sería una pena perderse una experiencia así.</p><p>La obra también se representa en 2027. Solo te recomiendo no tardar demasiado en comprar, porque algunas fechas se agotan con mucha antelación.</p><p><strong>Más información y fechas actuales:</strong> <a href="https://divadlobolkapolivky.cz/program/" rel="noopener" target="_blank">Divadlo Bolka Polívky</a></p><h2>7. Entradas para el mayor salón de la moto de la República Checa</h2><p>Si en algo coincide la mayoría de los moteros, probablemente sea en que el invierno es demasiado largo. ¿Por qué no acortarles un poco la espera hasta la primavera?</p><p>Del 4 al 7 de marzo de 2027 se celebrará en el recinto ferial PVA EXPO PRAHA, en Letňany, la 25.ª edición del salón MOTOCYKL PRAHA, que según el organizador es la mayor exposición checa de motos, quads y accesorios.</p><p>Podrás ver nuevos modelos de motos, equipamiento motero, construcciones y transformaciones únicas, clásicas, personalidades del motorsport, viajeros y un interesante programa de actividades.</p><p>Lo que más me gusta de este regalo es el momento en que llega. Tras varios largos meses de invierno, cuando la mayoría de los moteros ya espera con impaciencia los primeros días cálidos, un salón así es un agradable anticipo de la temporada que viene.</p><p>Además, este regalo no tiene por qué costarte una cantidad enorme. Una entrada normal cuesta 400 Kč en la venta anticipada online y te llega en formato electrónico por e-mail.</p><p>Yo solo contaría con un pequeño riesgo. Un discreto regalo de Navidad de cuatrocientas coronas puede acabar convirtiéndose en algo bastante más caro. Sobre todo si quien lo recibe se encapricha en el salón de una moto nueva…</p><p><strong>Dónde comprarlo:</strong> <a href="https://motocykl-praha.cz/vstupenky/" rel="noopener" target="_blank">MOTOCYKL PRAHA 2027 – entradas</a></p><h2>Un sobre pequeño también puede esconder una gran aventura</h2><p>A mí cada vez me gustan más los regalos que con el tiempo se convierten en recuerdos. No tienen por qué ser caros ni grandes. Basta con que hagan ilusión y den algo que esperar.</p><p>Espero haberte inspirado al menos un poco y haberte ayudado con los regalos de Navidad de este año.</p><p>Y si al leer este artículo descubres que alguno de estos regalos también te haría ilusión a ti, reenvíaselo discretamente a tu Papá Noel. A veces necesita que le orienten un poco.</p><p>Petra, de MotoGo24, te desea una Navidad bonita y tranquila, el invierno más corto posible y muchos kilómetros felices en la próxima temporada motera.</p><p><em>Los precios y las condiciones de cada oferta están actualizados a 8 de diciembre de 2026.</em></p>'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','name','8baff580d2d461cbab58c4649364e5cf',NULL,
'Hoodie Premium'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','description','f7d937030e74b5063e4c46d6853588b4',NULL,
'Sudadera premium con capucha y cremallera. Forro polar para la máxima comodidad. Logo MotoGo24 bordado en el pecho.'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','color','6dc27975e5c31e20ad64cfb7cee29019',NULL,
'Negro'),
('products','a9c859d0-5a98-4906-9ce0-239906d93c87','material','9d4a09af477faa57855aed2360990ac3',NULL,
'80% algodón · 20% poliéster · Polar'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','name','1569bd328c536de30a9821f950f5a9a7',NULL,
'Camiseta Ride Hard'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','description','a53c4f741fdc8015d81d3e4f27da661e',NULL,
'Camiseta premium de la edición limitada Ride Hard. Tejido suave y corte moderno. Gran estampado MotoGo24 Ride Hard en la espalda.'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','color','386359d9e910e211dab2e4d10ceacbd1',NULL,
'Verde'),
('products','c5f4c048-7073-4deb-afb8-7194ba585ecf','material','6cda2fd893962ba923eca2251ea6f591',NULL,
'100% algodón · Premium 200g/m²'),
('cms_variables','web.jak_pujcit_cena.outro.body1','value','1d7ad4fd18aa190534a07a58c314ede0','80184f99764186b0e264cec7f65aae05',
'Lo que está incluido en el precio del alquiler es lo que <strong>de verdad recibes</strong>: no pagas nada extra por el equipamiento del piloto, por recoger por la tarde o en fin de semana ni por la cobertura contractual de daños. El precio de los extras (equipamiento del pasajero, botas, entrega) lo ves en la reserva <strong>por adelantado</strong>, así que nada te sorprenderá al devolver la moto.'),
('cms_variables','web.jak_pujcit_cena.outro.body2','value','549a994fad256cfd2c7ffdc22cac1e34','35a87364357cc3f4d39f8f90ad892ef4',
'<strong>Sin fianza: en su lugar, un contrato justo.</strong> En otros sitios, por una moto grande sueles depositar una fianza reembolsable de 20 000–30 000 Kč. Nosotros no te bloqueamos nada en la tarjeta ni pedimos efectivo: confiamos en un contrato de alquiler claro y en el trato personal de un negocio familiar. Si pasa algo durante la ruta, llámanos y nos ponemos a resolverlo enseguida.'),
('cms_variables','web.jak_pujcit_cena.gear.basic.note2','value','cb294769c08a51b74b05e9f14d3f9b58','cc22adfed610736b3329530bdc8fca92',
'Algunas motos llevan maletas (lo verás en la ficha de la moto en el catálogo) y no pagas nada por ellas. Con cada alquiler recibes además un candado de disco, un chaleco reflectante, un botiquín y un soporte para el móvil. En Mezná te prestamos gratis una bolsa de depósito para motos sin maletas y, según disponibilidad, trajes de lluvia o una red de equipaje; en la sucursal de autoservicio de Velké Němčice no alquilamos equipamiento adicional.'),
('cms_variables','web.jak_pujcit_dokumenty.midcta.text','value','f1afac5d53d0d42b88db9448786e5573','729b5243250b419ebb1713c166ea3c30',
'Elige tu moto y reserva online.'),
('cms_variables','web.jak_pujcit_dokumenty.required_docs.items.1','value','0a2c3a4f689482ee21829568993d4d71','1abf5ace4b502ce34ca41e6cac11b64d',
'<strong>- permiso de conducir</strong>&nbsp;de la categoría correspondiente (A, A2 o A1/B según la moto),'),
('cms_variables','web.jak_pujcit_postup.process.steps.5.text','value','90e25d135ebe5415e07838b583230445','abcaf017b89063adfc5ceac7802eebef',
'Elige dónde y cuándo devolverás la moto: en la sucursal o, en el caso de las motos de Mezná, también en otra dirección de la República Checa. En Velké Němčice no eliges la hora de devolución: devuelves la moto en cualquier momento del último día, hasta las 24:00.'),
('cms_variables','web.jak_pujcit_vraceni_jinde.issues.items.1','value','9d74e50191ae64d965694574263e04cb','f996f16de5972d1944bc639a9cab1309',
'- el equipamiento está dañado más allá del desgaste normal,'),
('cms_variables','web.jak_pujcit_vraceni_pujcovna.intro','value','9497b043b2a3a250a81aea863b6fb7e9','822a8dbfc1612985f8659cb59341795c',
'Devuelves la moto en la sucursal donde la alquilaste, en cualquier momento del último día de alquiler, hasta las 24:00. No hace falta repostar: basta con que no esté encendida la reserva. En Mezná, cerca de Pelhřimov, ni siquiera tienes que lavarla; en Velké Němčice, cerca de Brno, devuélvela lavada al box y el equipamiento al vestuario, con los códigos de la app.'),
('cms_variables','web.jak_pujcit_vyzvednuti.cta.text2','value','f1afac5d53d0d42b88db9448786e5573','caf19c1485128445d8ca1e3e9c9a6147',
'Elige tu moto y reserva online.'),
('cms_variables','web.jak_pujcit_vyzvednuti.bring.items.2','value','0972bb8381f35e96b8591461322094b4','1d1f2cc7910f424d7d01508c7348c119',
'- tu propio equipamiento: casco, chaqueta, pantalones y guantes (si no los has reservado con nosotros)'),
('cms_variables','web.katalog_detail.outro.body2','value','4d89b38b8aa347440e8af0c0aa4fd8ee','3990d3be94b0b3f2d2cf77a3f5bb64d1',
'<span style="font-weight: 700;">¡Con las motos de carretera puedes viajar tranquilo al extranjero, también fuera de la UE! </span>Basta con respetar la validez territorial de la carta verde. Las motos infantiles están pensadas solo para circular en un recinto cerrado fuera de las vías públicas y bajo la supervisión de un adulto.<span style="font-weight: 700;"> Tampoco limitamos los kilómetros, </span>así que no tienes que preocuparte por recargos por superar límites - con nosotros no encontrarás ninguno.&nbsp;<div>Si te surge cualquier problema por el camino, simplemente contáctanos. <span style="font-weight: 700;">Para nuestros clientes estamos disponibles por teléfono 24/7.&nbsp;</span></div>'),
('cms_variables','web.katalog.outro.body2','value','c177163f50f701550d9b16ff697d303c','7c41bcbbfd4fbfdd78288a9a7b9eda32',
'Cada moto de nuestra flota tiene en su ficha las especificaciones técnicas completas, fotos y la tarifa por días. Alquilas <strong>sin fianza</strong>, el equipamiento del piloto (casco, pasamontañas, chaqueta, pantalones y guantes) está <strong>incluido en el precio</strong> y puedes acordar la recogida a la hora que mejor te venga gracias al&nbsp;<strong>servicio 24/7 para recoger y devolver la moto</strong>. Si no estás seguro de cuál elegir, contáctanos: estaremos encantados de aconsejarte.'),
('cms_variables','web.katalog.intro','value','ddc90db2f68abf8f575599a482bee24a','952b715c8c755a9a0b8fb7862bc914c9',
'Elige entre nuestras <strong>motos de turismo, naked, supermoto e infantiles, choppers y scooters</strong>. Puedes filtrar por categoría, permiso de conducir, potencia, precio y otros parámetros.'),
('cms_variables','web.kontakt.seo.description','value','59d000a63b67525b52ba1e80973069e3','f639539985ac30880c5145d49ab2cf99',
'Motogo24, alquiler de motos de nueva generación en Mezná (Pelhřimov). Abierto 24/7, sin fianza y con el equipamiento del piloto incluido.'),
('cms_variables','web.layout.footer.aboutText','value','5978a27ccc665629c8390e6ef6ee504e','dc21b79a41e981dda543aae5e479fcc4',
'MotoGo24: alquiler de motos con dos sucursales, una con personal en <strong>Mezná, cerca de Pelhřimov</strong>, y otra de autoservicio en <strong>Velké Němčice, cerca de Brno</strong>. Alquilamos sin fianza, con el equipamiento del piloto incluido y reserva online.'),
('cms_variables','web.pujcovna.benefits.items.2.text','value','34cf385ba6386e146cb2e38b9f6e4cd8','cad971fcd0340c14c169ee5d6056704c',
'casco, chaqueta, pantalones y guantes'),
('cms_variables','web.pujcovna.process.steps.3.text','value','ddbc439e1a96a6dea98b5a1f105c5f63','ca8d6d88e12097c222d3c5458c6957a7',
'Paga fácilmente online a través de la pasarela de pago.'),
('cms_variables','web.pujcovna.process.steps.4.title','value','37ebbf347c196efc17c30bfdd3e419e6','cfc20562c8c6ae8f4972cc3ce047dfef',
'5. Recoge tu moto'),
('cms_variables','web.pujcovna.process.steps.7.text','value','f9e1cd5a69ec0304402b90e5397ae09c','b40d9677a98e84bd9e91cd9a537fcfa0',
'Tras cada uno de tus tres primeros alquileres completados te enviamos automáticamente un código de descuento para la siguiente reserva.'),
('cms_variables','web.eshop.outro.body1','value','e6cb2ab25a5f3009d16c63f924053189','832ca2242f82a36d0c1e7152fc393cc1',
'En la tienda online de MotoGo24 ofrecemos <strong>merchandising y accesorios moteros</strong>, por ejemplo camisetas, gorras, guantes o pasamontañas. Los artículos disponibles actualmente los ves en la oferta que aparece encima de este texto.'),
('cms_variables','web.eshop.outro.body2','value','4b421733217171ff089a960c47121ab3','c49e0b7ca70377ece7295c4e7a5b5c69',
'Enviamos <strong>a toda la República Checa</strong>; puedes elegir <strong>recogida en persona</strong> en nuestro local o <strong>Correos checos</strong>. Pagas <strong>online mediante la pasarela de pago</strong>, con <strong>código QR </strong>o por <strong>transferencia bancaria </strong>de forma rápida y sin papeleo. Si buscas algo concreto y no lo ves en la oferta, <strong>envíanos un&nbsp;</strong><strong>e-mail </strong>o<strong> llámanos</strong>:&nbsp;te ayudamos a elegir, te recomendamos una alternativa o pedimos el artículo para ti.&nbsp;'),
('cms_variables','web.home.motos_section.intro','value','9ed5953744ef153f739b982c23e4be7c',NULL,
'Descubre nuestra oferta de <strong>motos de turismo</strong>, <strong>supermoto</strong>, <strong>naked</strong> e <strong>infantiles</strong>, <strong>scooters</strong> y <strong>choppers</strong> de nuestras dos sucursales. Elige la moto para tu aventura por Chequia y el extranjero y reserva online.'),
('cms_variables','web.home.process.steps.0.text','value','1db1f50f9cac84f5464f2551ac12dc8e','de374044f37955ba95f8f9d5cfd19f41',
'Elige una moto de nuestra oferta de <strong>motos de turismo</strong>, <strong>supermoto</strong>, <strong>naked</strong> e <strong>infantiles</strong>, <strong>scooters</strong> y <strong>choppers</strong>.');

UPDATE public.cms_variables x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{es}', CASE WHEN jsonb_typeof(x.translations -> 'es') = 'object' THEN x.translations -> 'es' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_es n JOIN public.cms_variables x ON x.key = n.k
  WHERE n.t = 'cms_variables' AND md5(x.value #>> '{}') = n.src
    AND (coalesce(x.translations -> 'es' ->> n.f, '') = '' OR md5(x.translations -> 'es' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.key = s.k;

UPDATE public.faq_items x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{es}', CASE WHEN jsonb_typeof(x.translations -> 'es') = 'object' THEN x.translations -> 'es' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_es n JOIN public.faq_items x ON x.id::text = n.k
  WHERE n.t = 'faq_items' AND md5(to_jsonb(x) ->> n.f) = n.src
    AND (coalesce(x.translations -> 'es' ->> n.f, '') = '' OR md5(x.translations -> 'es' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.id::text = s.k;

UPDATE public.cms_pages x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{es}', CASE WHEN jsonb_typeof(x.translations -> 'es') = 'object' THEN x.translations -> 'es' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_es n JOIN public.cms_pages x ON x.id::text = n.k
  WHERE n.t = 'cms_pages' AND md5(to_jsonb(x) ->> n.f) = n.src
    AND (coalesce(x.translations -> 'es' ->> n.f, '') = '' OR md5(x.translations -> 'es' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.id::text = s.k;

UPDATE public.products x
SET translations = jsonb_set(CASE WHEN jsonb_typeof(x.translations) = 'object' THEN x.translations ELSE '{}'::jsonb END,
      '{es}', CASE WHEN jsonb_typeof(x.translations -> 'es') = 'object' THEN x.translations -> 'es' ELSE '{}'::jsonb END || s.add, true),
    updated_at = now()
FROM (
  SELECT n.k, jsonb_object_agg(n.f, n.txt) AS add
  FROM _tr_es n JOIN public.products x ON x.id::text = n.k
  WHERE n.t = 'products' AND md5(to_jsonb(x) ->> n.f) = n.src
    AND (coalesce(x.translations -> 'es' ->> n.f, '') = '' OR md5(x.translations -> 'es' ->> n.f) = n.old)
  GROUP BY n.k
) s
WHERE x.id::text = s.k;
