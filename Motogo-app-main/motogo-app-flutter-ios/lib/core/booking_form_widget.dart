import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'booking_address_carry.dart' show handoverDeliveryBlocked;
import 'booking_form_header_widget.dart';
import 'widgets/moto_fx.dart';
import 'widgets/state_views.dart';
import 'booking_form_moto_card.dart';
import 'booking_form_time_section.dart';
import 'booking_form_pickup_section.dart';
import 'booking_form_return_section.dart';
import 'booking_form_extras_section.dart';
import 'booking_form_price_section.dart';
import 'booking_form_promo_section.dart';
import 'booking_rules.dart';
import 'i18n/i18n_provider.dart';
import '../features/booking/booking_models.dart';
import '../features/booking/booking_provider.dart';
import '../features/booking/booking_ui_helpers.dart';
import '../features/catalog/catalog_provider.dart';
import '../features/catalog/moto_model.dart';
import '../features/catalog/widgets/availability_calendar.dart';
import 'currency.dart';
import 'engagement_service.dart';
import 'v2/flag/v2_scope.dart';
import '../features/booking/v2/booking_form_view_v2.dart';
import '../features/booking/v2/booking_sync_v2.dart';
import '../features/catalog/v2/bike_screen_list_v2.dart' show catalogShowListStart;
import '../features/subscription/booking/sub_booking.dart';
import '../features/subscription/booking/sub_booking_card.dart';

// ═══════════════════════════════════════════════════════════════════
// INLINE BOOKING FORM — everything in ONE file, per-section try-catch
// ═══════════════════════════════════════════════════════════════════

class BookingDebugWrapper extends ConsumerStatefulWidget {
  const BookingDebugWrapper({super.key});

  @override
  ConsumerState<BookingDebugWrapper> createState() => _BDWState();
}

class _BDWState extends ConsumerState<BookingDebugWrapper> {
  bool _calOpen = false;
  // Poznámka k rezervaci — sbalená, aby se formulář neprodlužoval.
  bool _noteOpen = false;
  late final TextEditingController _noteCtrl;

  @override
  void initState() {
    super.initState();
    _noteCtrl = TextEditingController(
        text: ref.read(bookingDraftProvider).notes ?? '');
    _noteOpen = _noteCtrl.text.trim().isNotEmpty;
  }

  @override
  void dispose() {
    _noteCtrl.dispose();
    super.dispose();
  }

  void _upd(BookingDraft Function(BookingDraft) fn) {
    final d = ref.read(bookingDraftProvider);
    ref.read(bookingDraftProvider.notifier).state = fn(d);
  }

  // Obsluha sdílená starým i v2 vzhledem (těla beze změny, jen vytažená
  // z inline closur, aby obě větve volaly totéž).
  void _toggleNote() => setState(() => _noteOpen = !_noteOpen);

  void _onNoteChanged(String v) => _upd((d) => d.copyWith(
      notes: () => v.trim().isEmpty ? null : v.trim()));

  void _openCalendar() => setState(() => _calOpen = true);

  void _onDatesSelected(DateTime s, DateTime e) {
    _upd((d) =>
        d.copyWith(startDate: () => s, endDate: () => e));
    // v2: nový termín i pro seznam, Domů a kalkulačku (nic dvakrát).
    if (MgV2.peek(context)) bookingFormShareDates(ref, ref.read(bookingDraftProvider).motoId, s, e);
    setState(() => _calOpen = false);
  }

  /// v2 „Ponechat termín“: zavře kalendář beze změny termínu.
  void _closeCalendar() => setState(() => _calOpen = false);

  void _onDatesReset() {
    _upd((d) => d.copyWith(
        startDate: () => null, endDate: () => null));
  }

  // ─── Poznámka k rezervaci (rozbalovací karta) ────────────────────
  Widget _buildNoteSection(BuildContext context) {
    final hasNote = _noteCtrl.text.trim().isNotEmpty;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
      child: Container(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(18),
          boxShadow: [
            BoxShadow(
                color: Colors.black.withValues(alpha: 0.06), blurRadius: 12),
          ],
        ),
        child: Column(children: [
          GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: _toggleNote,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(children: [
                const Icon(Icons.edit_note,
                    size: 20, color: Color(0xFF1A8A18)),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    t(context).tr('bookingNoteToggle'),
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w800,
                      color: Color(0xFF0F1A14),
                      decoration: TextDecoration.none,
                    ),
                  ),
                ),
                if (!_noteOpen && hasNote)
                  const Padding(
                    padding: EdgeInsets.only(right: 6),
                    child: Icon(Icons.check_circle,
                        size: 16, color: Color(0xFF3DBA3A)),
                  ),
                Icon(_noteOpen ? Icons.expand_less : Icons.expand_more,
                    size: 20, color: const Color(0xFF8AAB99)),
              ]),
            ),
          ),
          if (_noteOpen)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
              child: TextField(
                controller: _noteCtrl,
                maxLines: 3,
                maxLength: 500,
                style: const TextStyle(
                    fontSize: 13, color: Color(0xFF0F1A14)),
                decoration: InputDecoration(
                  hintText: t(context).tr('bookingNotePlaceholder'),
                  hintStyle: const TextStyle(
                      fontSize: 12, color: Color(0xFF8AAB99)),
                  filled: true,
                  fillColor: const Color(0xFFF4FAF7),
                  contentPadding: const EdgeInsets.all(12),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(10),
                    borderSide:
                        const BorderSide(color: Color(0xFFD4E8E0)),
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(10),
                    borderSide:
                        const BorderSide(color: Color(0xFFD4E8E0)),
                  ),
                  focusedBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(10),
                    borderSide: const BorderSide(
                        color: Color(0xFF74FB71), width: 2),
                  ),
                ),
                onChanged: _onNoteChanged,
              ),
            ),
        ]),
      ),
    );
  }

  /// Gear sizes that must be filled before proceeding — independent of the
  /// pickup method. Základní výbava zdarma je volitelná PO KUSECH (klidně jen
  /// rukavice nebo jen bunda), ale bez „Mám vlastní výbavu“ musí zákazník
  /// vybrat ASPOŇ JEDEN kus (zadání majitele 2026-10-05): rezervace bez vlastní
  /// výbavy dostane kód šatny jen s vybranou velikostí (od 2026-10-05) a displej
  /// pobočky v protokolu ukazuje, co si objednal — prázdný výběr = bez kódu
  /// šatny, na samoobsluze by výbavu nedostal. Velikost je povinná
  /// i u zaškrtnutých doplňků se sedícími velikostmi (boty, spolujezdec).
  /// Vozík/přívěs jako hlavní položka ([trailer]) se půjčuje bez výbavy (web
  /// krok výbavy skrývá) — základní výbava řidiče se u něj nevyžaduje.
  /// Returns a human-readable list of missing items — empty list means OK.
  List<String> _missingGearSizes(BuildContext context, BookingDraft d,
      {required bool kids, bool trailer = false, bool selfService = false}) {
    final missing = <String>[];
    // jen velikost z nabízené řady (dětská ↔ dospělá, samoobsluha) — jinou formulář neukáže, zákazník ji nevybral
    bool none(String type, String? s) =>
        s == null || s.trim().isEmpty ||
        !gearSizesFor(type, kids: kids, selfService: selfService).contains(s);
    if (!trailer && !d.ownGear && none('helmet', d.helmetSize) && none('jacket', d.jacketSize) &&
        none('pants', d.pantsSize) && none('gloves', d.glovesSize)) {
      missing.add(t(context).tr('gearBasicPickOne'));
    }
    SelectedExtra? findExtra(String id) =>
        d.extras.where((e) => e.id == id).firstOrNull;
    final botyRidic = findExtra('extra-boty-ridic');
    if (botyRidic != null && (botyRidic.size == null || botyRidic.size!.isEmpty)) {
      missing.add(t(context).tr('gearBootsDriver'));
    }
    final spolujezdec = findExtra('extra-spolujezdec');
    if (spolujezdec != null && (spolujezdec.size == null || spolujezdec.size!.isEmpty)) {
      missing.add(t(context).tr('gearPassenger'));
    }
    final botySpolu = findExtra('extra-boty-spolu');
    if (botySpolu != null && (botySpolu.size == null || botySpolu.size!.isEmpty)) {
      missing.add(t(context).tr('gearBootsPassenger'));
    }
    return missing;
  }

  // ─── Date section (stateful — owns _calOpen) ─────────────────────

  Widget _buildDateSection(BuildContext context, BookingDraft draft, PriceBreakdown bd,
      bool hasDates, int dc, String Function(DateTime) f) {
    return bookingCard(
      2,
      t(context).tr('sectionDateTitle'),
      Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (!_calOpen && hasDates)
            GestureDetector(
              onTap: _openCalendar,
              child: Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: const Color(0xFFE8FFE8),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Row(children: [
                  const Icon(Icons.calendar_today,
                      size: 14, color: Color(0xFF1A8A18)),
                  const SizedBox(width: 6),
                  Text(
                    '${f(draft.startDate!)} – ${f(draft.endDate!)}',
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      decoration: TextDecoration.none,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 6, vertical: 2),
                    decoration: BoxDecoration(
                      color: const Color(0xFF1A8A18),
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Text(
                      '$dc ${dc == 1 ? t(context).tr('day1') : dc < 5 ? t(context).tr('days24') : t(context).tr('days5')}',
                      style: const TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w800,
                        color: Colors.white,
                        decoration: TextDecoration.none,
                      ),
                    ),
                  ),
                  const Spacer(),
                  Text(
                    t(context).tr('edit').toUpperCase(),
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w800,
                      color: Color(0xFF3DBA3A),
                      decoration: TextDecoration.none,
                    ),
                  ),
                ]),
              ),
            ),
          if (_calOpen || !hasDates) ...[
            Text(
              t(context).tr('singleDayClickHint'),
              style: const TextStyle(
                fontSize: 11,
                color: Color(0xFF8AAB99),
                decoration: TextDecoration.none,
              ),
            ),
            const SizedBox(height: 8),
            Consumer(builder: (context, ref, _) {
              final motoKey = draft.motoId ?? '';
              final booked = ref.watch(bookedDatesProvider(motoKey));
              // Obsazenost se nenačetla (offline, slabé LTE, server) —
              // kalendář by ukázal všechny dny jako volné, což není pravda.
              if (booked.hasError && !booked.hasValue) {
                return MgErrorView(
                  error: booked.error,
                  what: t(context).tr('fxBookedDatesFail'),
                  onRetry: () => ref.invalidate(bookedDatesProvider(motoKey)),
                  compact: true,
                  contact: false,
                );
              }
              return AvailabilityCalendar(
                bookedDates: booked.valueOrNull ?? [],
                selectedStart: draft.startDate,
                selectedEnd: draft.endDate,
                onRangeSelected: _onDatesSelected,
                onReset: _onDatesReset,
              );
            }),
          ],
          if (hasDates)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Container(
                padding: const EdgeInsets.symmetric(
                    horizontal: 14, vertical: 10),
                decoration: BoxDecoration(
                  color: const Color(0xFFE8FFE8),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                      color: const Color(0xFF74FB71), width: 1.5),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      t(context).tr('totalForRental'),
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: Color(0xFF4A6357),
                        decoration: TextDecoration.none,
                      ),
                    ),
                    Text(
                      '${Money.czk(bd.basePrice)}',
                      style: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w900,
                        color: Color(0xFF1A8A18),
                        decoration: TextDecoration.none,
                      ),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }

  // ─── Main build ──────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    final moto = ref.watch(bookingMotoProvider);
    if (moto == null) {
      // v2 vzhled (kill-switch app_v2_ui): stejné cíle jako tlačítko a šipka níže.
      if (MgV2.on(context)) {
        return BookingNoMotoV2(
          onPick: () => GoRouter.of(context).go('/search'),
          onBack: () => context.canPop() ? context.pop() : context.go('/search'),
        );
      }
      return Container(
        color: const Color(0xFFDFF0EC),
        child: SafeArea(
          child: Stack(children: [
            Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.motorcycle,
                      size: 48, color: Color(0xFF8AAB99)),
                  const SizedBox(height: 12),
                  Text(
                    t(context).tr('selectMotoFirst'),
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: Color(0xFF0F1A14),
                      decoration: TextDecoration.none,
                    ),
                  ),
                  const SizedBox(height: 16),
                  ElevatedButton(
                    onPressed: () => GoRouter.of(context).go('/search'),
                    child: Text(t(context).tr('selectMotoBtn')),
                  ),
                ],
              ),
            ),
            // Viditelná šipka zpět i bez vybrané motorky (dřív jen tlačítko).
            Positioned(
              top: 8,
              left: 8,
              child: MgBackArrow(
                onTap: () => context.canPop() ? context.pop() : context.go('/search'),
              ),
            ),
          ]),
        ),
      );
    }

    final draft = ref.watch(bookingDraftProvider);
    final bd = ref.watch(priceBreakdownProvider);
    // Velín → App funnel: „spočítal cenu“ (motorka + termín) — max 1× za den.
    if (draft.startDate != null && draft.endDate != null && bd.total > 0) {
      EngagementService.trackCalc();
    }
    // Předplatné (5.0.5): náhled ceny „z předplatného“ / doprava se slevou
    // předplatitele; vkládá se dál běžná cena (server ji přepočte).
    final sub = ref.watch(bookingSubStateProvider);
    final bdShow = ref.watch(bookingDisplayBreakdownProvider);
    // Doplňky s cenami dle ranku — od [loyaltyFreeGearLevel] je gear zdarma.
    final pricedExtras = ref.watch(bookingDisplayExtrasProvider);
    final err = ref.watch(bookingValidationErrorProvider);
    // Povinné údaje profilu (adresa; ŘP u motorek s ŘP) — bez nich appka
    // rezervaci NEPUSTÍ; foto dokladů lze doplnit dodatečně (2026-08-22).
    final profileErr = ref.watch(profileCompletenessValidationProvider);
    final hasDates = draft.startDate != null && draft.endDate != null;
    final dc = hasDates ? draft.dayCount : 0;
    final isKids = moto.licenseRequired == 'N';
    // Samoobslužná pobočka vozík nevydává (výdej 24/7 kódem, bez obsluhy)
    // a má užší řady velikostí výbavy (helma S–3XL, ostatní max 4XL).
    final selfService = moto.branchType == 'samoobslužná';
    // Vozík zbylý z dříve vybrané motorky z OBSLUŽNÉ pobočky — jinak by se
    // skrytá dlaždice propsala do rezervace a DB ji odmítla
    // (trg_check_trailer_overlap).
    if (selfService &&
        (draft.trailerMotoId != null ||
            draft.extras.any((e) => e.id == 'extra-vozik'))) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _upd((d) => d.copyWith(
              extras:
                  d.extras.where((e) => e.id != 'extra-vozik').toList(),
              trailerMotoId: () => null,
            ));
      });
    }
    // Samoobslužná pobočka bez přistavení / odvozu na adresu (rozhodnutí
    // majitele 2026-09-28, feature flag `self_service_delivery` — default OFF):
    // volby zůstávají v sekcích 4 a 5 vidět zabalené s vysvětlením, vybrat
    // nejdou. Draft z dříve vybrané obslužné motorky (nebo po zapnutí a
    // vypnutí flagu) se vrací na pobočku, aby insert nešel proti DB triggeru.
    final deliveryBlocked = handoverDeliveryBlocked(ref, moto);
    if (deliveryBlocked &&
        (draft.pickupMethod == 'delivery' || draft.returnMethod == 'delivery')) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _upd((d) => d.copyWith(
              pickupMethod: 'store',
              returnMethod: 'store',
            ));
      });
    }
    // Samoobslužná pobočka (zadání 2026-10-01 večer): čas VYZVEDNUTÍ se volí
    // vždy (sleva 50 % na 1. den od 12:00, kiosk ji vydá až od 12:00); čas
    // NÁVRATU na pobočku se nevolí, do rezervace jde 23:59 (čas zůstává jen
    // u vrácení na adresu). Draft se normalizuje tady, aby cena, validace,
    // insert i potvrzení viděly efektivní hodnoty; stará hodnota 00:01
    // (ranní pravidlo „bez času“) i 23:59 při zviditelnění pole se vrací na
    // výchozí čas, aby nabídka nezačínala na 00:01 / 23:59.
    final selfServiceAtBranch = moto.branchType == selfServiceBranchType &&
        draft.pickupMethod != 'delivery';
    final hideReturnTime = selfServiceHidesReturnTime(
        branchType: moto.branchType, returnMethod: draft.returnMethod);
    final String? pickupFix =
        isLegacyAllDayPickupTime(draft.pickupTime) ? '09:00' : null;
    final String? returnFix = hideReturnTime
        ? (draft.returnTime != selfServiceReturnTime
            ? selfServiceReturnTime
            : null)
        : (draft.returnTime == selfServiceReturnTime ? '19:00' : null);
    if (pickupFix != null || returnFix != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _upd((d) => d.copyWith(
              pickupTime: pickupFix != null ? () => pickupFix : null,
              returnTime: returnFix != null ? () => returnFix : null,
            ));
      });
    }
    // Dětská motorka nikdy nemá spolujezdce — odstraň případnou výbavu
    // spolujezdce, pokud zůstala z dříve vybrané dospělácké motorky.
    if (isKids &&
        draft.extras.any((e) =>
            e.id == 'extra-spolujezdec' || e.id == 'extra-boty-spolu')) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _upd((d) => d.copyWith(
              extras: d.extras
                  .where((e) =>
                      e.id != 'extra-spolujezdec' &&
                      e.id != 'extra-boty-spolu')
                  .toList(),
            ));
      });
    }
    // Velikost řidiče mimo nabízenou řadu (předvyplněná z profilu po dětské ↔ dospělé motorce,
    // na samoobsluze helma XS / 5XL+ — 2026-10-10) formulář neukáže → vynulovat, ať se
    // neuloží velikost, kterou zákazník neviděl (2026-10-05).
    bool offList(String type, String? s) =>
        s != null && s.trim().isNotEmpty &&
        !gearSizesFor(type, kids: isKids, selfService: selfService).contains(s);
    if (offList('helmet', draft.helmetSize) || offList('jacket', draft.jacketSize) ||
        offList('pants', draft.pantsSize) || offList('gloves', draft.glovesSize)) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _upd((d) => d.copyWith(
              helmetSize: offList('helmet', d.helmetSize) ? () => null : null,
              jacketSize: offList('jacket', d.jacketSize) ? () => null : null,
              pantsSize: offList('pants', d.pantsSize) ? () => null : null,
              glovesSize: offList('gloves', d.glovesSize) ? () => null : null,
            ));
      });
    }
    final missingSizes = _missingGearSizes(context, draft,
        kids: isKids, trailer: moto.isTrailer, selfService: selfService);
    // „Na pobočce“ u samoobsluhy = adresa pobočky VYBRANÉ motorky z DB
    // (kus v Brně se vydává tam); obslužná pobočka má text beze změny.
    final String? branchLabel = selfServiceBranchLabel(
        branchType: moto.branchType,
        name: moto.branchName,
        address: moto.branchAddress,
        city: moto.branchCity);
    String f(DateTime d) => '${d.day}.${d.month}.${d.year}';

    // Obsluha sdílená starým i v2 vzhledem (těla beze změny, jen vytažená
    // z inline closur stromu níže).
    void setPickupTime(String t) =>
        _upd((d) => d.copyWith(pickupTime: () => t));
    void setReturnTime(String t) =>
        _upd((d) => d.copyWith(returnTime: () => t));
    void setVop(bool v) => _upd((d) => d.copyWith(consentVop: v));
    void setGdpr(bool v) => _upd((d) => d.copyWith(consentGdpr: v));
    void setKids(bool v) => _upd((d) => d.copyWith(consentKids: v));
    // Pravidlo CTA (dřív inline v Builderu tlačítka) — jedno pro oba vzhledy.
    bool canProceedNow() {
      final consentsOk = draft.consentVop &&
          draft.consentGdpr &&
          (!isKids || draft.consentKids);
      // Bez známé obsazenosti motorky se dál nejde — jinak by
      // zákazník platil za termín, který může být obsazený.
      final motoKey = draft.motoId ?? '';
      final bookedAsync = motoKey.isEmpty
          ? null
          : ref.watch(bookedDatesProvider(motoKey));
      final datesKnown =
          bookedAsync == null || bookedAsync.hasValue;
      final canProceed = draft.startDate != null &&
          draft.endDate != null &&
          missingSizes.isEmpty &&
          err == null &&
          profileErr == null &&
          consentsOk &&
          datesKnown &&
          // Tarif termín odmítl / ještě se ověřuje → nejdřív další krok
          // z karty předplatného (žádná běžná cena bez výslovné volby).
          !(sub?.blocks ?? false) &&
          !(sub?.waits ?? false);
      return canProceed;
    }

    // v2 vzhled (kill-switch app_v2_ui): stejný stav, normalizace i obsluha,
    // jen jiný strom (PLAN §2.3.1, technika S).
    if (MgV2.on(context)) {
      final motoKey = draft.motoId ?? '';
      final booked = motoKey.isEmpty ? null : ref.watch(bookedDatesProvider(motoKey));
      // Přenesený termín s obsazeným dnem → kalendář otevřený + zámek
      // (DB by rezervaci odmítla až při platbě).
      final rangeBusy = bookingDraftRangeBusy(ref, draft, booked);
      return BookingFormV2View(
        moto: moto,
        draft: draft,
        bd: bdShow,
        pricedExtras: pricedExtras,
        err: err,
        profileErr: profileErr,
        hasDates: hasDates,
        dayCount: dc,
        isKids: isKids,
        selfService: selfService,
        selfServiceAtBranch: selfServiceAtBranch,
        hideReturnTime: hideReturnTime,
        deliveryBlocked: deliveryBlocked,
        branchLabel: branchLabel,
        missingSizes: missingSizes,
        canProceed: canProceedNow() && !rangeBusy,
        booked: booked,
        rangeBusy: rangeBusy,
        errKind: bookingErrKind(ref),
        calOpen: _calOpen || rangeBusy,
        onCloseCalendar: _closeCalendar,
        noteOpen: _noteOpen,
        noteCtrl: _noteCtrl,
        onUpd: _upd,
        onBack: () => bookingFormBack(context, draft),
        // Majitel 2026-11-14 (M3-04): seznam motorek (kořen záložky Motorky,
        // stejný cíl jako ostatní „jiná motorka“); draft zůstává jako při Zpět,
        // termín nese filtr katalogu (bookingFormShareDates).
        onPickOtherMoto: () {
          catalogShowListStart(ref); // seznam od začátku, ne na téže motorce
          GoRouter.of(context).go('/search');
        },
        onOpenCalendar: _openCalendar,
        onDatesSelected: _onDatesSelected,
        onDatesReset: _onDatesReset,
        onRetryBooked: () => ref.invalidate(bookedDatesProvider(motoKey)),
        onPickupTime: setPickupTime,
        onReturnTime: setReturnTime,
        onToggleNote: _toggleNote,
        onNoteChanged: _onNoteChanged,
        onVop: setVop,
        onGdpr: setGdpr,
        onKids: setKids,
        onProceed: () => GoRouter.of(context).push('/payment'),
        // Stejný cíl jako staré tlačítko „Doplnit profil“; `?edit=personal`
        // jen zapne v2 navigaci k chybějícím údajům (R3-02, profile_booking_fix_v2).
        onCompleteProfile: () => GoRouter.of(context).push('/profile?edit=personal'),
        subscriptionCard: SubBookingCard(
          draft: draft,
          onUpd: _upd,
          onOpenCalendar: _openCalendar,
          onBack: () => bookingFormBack(context, draft),
        ),
        hidePromo: sub?.applies ?? false,
        subBlocker: sub == null
            ? null
            : sub.waits
                ? t(context).tr('subBkChecking')
                : sub.blocks
                    ? t(context).tr('subBkBlocked')
                    : null,
      );
    }

    return Material(
      color: const Color(0xFFDFF0EC),
      child: SafeArea(
        top: false,
        child: Column(children: [
          Expanded(
            child: SingleChildScrollView(
              child: Column(children: [
                BookingFormHeader(draft: draft, moto: moto),
                BookingFormMotoCard(moto: moto),
                _buildDateSection(context, draft, bdShow, hasDates, dc, f),
                BookingFormTimeSection(
                  draft: draft,
                  onTimeChanged: setPickupTime,
                  onReturnTimeChanged: setReturnTime,
                  showReturn: !hideReturnTime,
                  selfService: selfServiceAtBranch,
                ),
                BookingFormPickupSection(
                    draft: draft,
                    onUpd: _upd,
                    branchLabel: branchLabel,
                    deliveryBlocked: deliveryBlocked),
                BookingFormReturnSection(
                    draft: draft,
                    onUpd: _upd,
                    branchLabel: branchLabel,
                    deliveryBlocked: deliveryBlocked),
                BookingFormExtrasSection(
                  draft: draft,
                  onUpd: _upd,
                  isKids: isKids,
                  // Samoobslužná pobočka vozík nevydává → sekce ho nenabídne.
                  selfService: selfService,
                  motoId: moto.id,
                  isTrailer: moto.isTrailer,
                ),
                SubBookingCard(
                  draft: draft,
                  onUpd: _upd,
                  onOpenCalendar: _openCalendar,
                  onBack: () => bookingFormBack(context, draft),
                ),
                BookingFormPriceSection(
                    draft: draft,
                    bd: bdShow,
                    dayCount: dc,
                    pricedExtras: pricedExtras),
                // Výpůjčka z předplatného je bez slev a kódů (P3 §2).
                if (!(sub?.applies ?? false))
                  BookingFormPromoSection(draft: draft, onUpd: _upd),
                _buildNoteSection(context),
                // SOUHLASY — VOP + GDPR jsou POVINNÉ vždy (parita s webem;
                // 2026-08-22 — dřív tu checkboxy chyběly a payment_screen pak
                // zapisoval consent_vop/gdpr=false do profilu). U dětských
                // motorek navíc povinný souhlas zákonného zástupce.
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      bookingCheckbox(
                        t(context).tr('consentTermsVop'),
                        draft.consentVop,
                        setVop,
                      ),
                      const SizedBox(height: 8),
                      bookingCheckbox(
                        t(context).tr('consentPersonalData'),
                        draft.consentGdpr,
                        setGdpr,
                      ),
                      if (isKids) ...[
                        const SizedBox(height: 8),
                        bookingCheckbox(
                          t(context).tr('consentKidsGuardian'),
                          draft.consentKids,
                          setKids,
                        ),
                      ],
                    ],
                  ),
                ),
                // WARNING — chybějící velikosti výbavy při přistavení
                if (missingSizes.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFFF9E6),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(
                          color: const Color(0xFFFFD54F),
                          width: 1,
                        ),
                      ),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Icon(Icons.warning_amber_rounded,
                              size: 18, color: Color(0xFF92400E)),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Column(
                              crossAxisAlignment:
                                  CrossAxisAlignment.start,
                              children: [
                                Text(
                                  t(context).tr('fillGearSizesOnDelivery'),
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w800,
                                    color: Color(0xFF92400E),
                                    decoration: TextDecoration.none,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  '${t(context).tr('missingLabel')}: ${missingSizes.join(', ')}',
                                  style: const TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w600,
                                    color: Color(0xFF92400E),
                                    decoration: TextDecoration.none,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                // Validační chyba (licence / překryv rezervací / délka pronájmu
                // / čas vyzvednutí — zpětná rezervace nebo přistavení < +6 h).
                if (err != null)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFFF4F4),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(
                          color: const Color(0xFFF0C8C8),
                          width: 1,
                        ),
                      ),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Icon(Icons.error_outline,
                              size: 18, color: Color(0xFFA02020)),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              err,
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                color: Color(0xFFA02020),
                                decoration: TextDecoration.none,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                // Neúplný profil (adresa / ŘP) — rezervaci NELZE odeslat,
                // tlačítko vede rovnou do profilu na doplnění údajů.
                if (profileErr != null)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFFF9E6),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(
                          color: const Color(0xFFFFD54F),
                          width: 1,
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Icon(Icons.badge_outlined,
                                  size: 18, color: Color(0xFF92400E)),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  profileErr,
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                    color: Color(0xFF92400E),
                                    decoration: TextDecoration.none,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          SizedBox(
                            height: 36,
                            child: ElevatedButton(
                              onPressed: () =>
                                  GoRouter.of(context).push('/profile'),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: const Color(0xFF92400E),
                                foregroundColor: Colors.white,
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(18),
                                ),
                              ),
                              child: Text(
                                t(context).tr('completeProfileBtn'),
                                style: const TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                // Nepotvrzené povinné souhlasy — jen hint, CTA je zamčené.
                if (!(draft.consentVop &&
                    draft.consentGdpr &&
                    (!isKids || draft.consentKids)))
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
                    child: Text(
                      t(context).tr('consentsRequired'),
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: Color(0xFF8AAB99),
                        decoration: TextDecoration.none,
                      ),
                    ),
                  ),
                // Obsazenost motorky se nenačetla → proč je CTA zamčené + oprava.
                Builder(builder: (context) {
                  final motoKey = draft.motoId ?? '';
                  if (motoKey.isEmpty) return const SizedBox.shrink();
                  final b = ref.watch(bookedDatesProvider(motoKey));
                  if (!b.hasError || b.hasValue) return const SizedBox.shrink();
                  return Padding(
                    padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
                    child: Row(children: [
                      Expanded(
                        child: Text(
                          t(context).tr('fxBookedDatesWait'),
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                            color: Color(0xFFA02020),
                            decoration: TextDecoration.none,
                          ),
                        ),
                      ),
                      TextButton(
                        onPressed: () =>
                            ref.invalidate(bookedDatesProvider(motoKey)),
                        child: Text(t(context).tr('eoRetry')),
                      ),
                    ]),
                  );
                }),
                // CTA — disabled when sizes are missing (přistavení), there is
                // a validation error (err), profile is incomplete (profileErr)
                // or mandatory consents are not ticked.
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
                  child: SizedBox(
                    height: 52,
                    child: Builder(builder: (context) {
                    final canProceed = canProceedNow();
                    return PressableScale(
                    enabled: canProceed,
                    child: ElevatedButton(
                      onPressed: canProceed
                          ? () => GoRouter.of(context).push('/payment')
                          : null,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF74FB71),
                        foregroundColor: Colors.black,
                        disabledBackgroundColor: const Color(0xFFD4E8E0),
                        disabledForegroundColor: const Color(0xFF8AAB99),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(50),
                        ),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Text(
                            t(context).tr('proceedToPayment'),
                            style: const TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.5,
                            ),
                          ),
                          const SizedBox(width: 8),
                          const Icon(Icons.arrow_forward, size: 18),
                        ],
                      ),
                    ),
                    );
                    }),
                  ),
                ),
                const SizedBox(height: 100),
              ]),
            ),
          ),
        ]),
      ),
    );
  }
}
// END of _BDWState
