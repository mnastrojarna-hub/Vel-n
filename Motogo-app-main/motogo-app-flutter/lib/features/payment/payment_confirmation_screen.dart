import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../core/theme.dart';
import '../../core/router.dart';
import '../../core/supabase_client.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/i18n/server_reasons.dart';
import '../../core/widgets/moto_fx.dart';
import '../../core/booking_rules.dart';
import '../../core/widgets/pickup_location_link.dart';
import '../booking/booking_provider.dart';
import '../catalog/catalog_provider.dart';
import '../reservations/reservation_provider.dart';
import 'payment_provider.dart';
import 'payment_ui_helpers.dart';
import '../../core/v2/flag/v2_scope.dart';
import 'v2/confirmation_view_v2.dart';
import 'heard_from_card.dart';
import '../gear_rental/gear_contract.dart' show gearPaymentIdsProvider;
import '../gear_rental/gear_done_screen.dart';
import '../reservations/gear/gear_booking_api.dart' show fetchGearBookingJson;
import '../subscription/booking/sub_extra_after.dart';

/// Stav dokladů na děkovací stránce — parita s webovou `/potvrzeni`:
/// - `verified` = doklady OK (nebo dětská motorka, kde se nevyžadují) → zelený badge
/// - `missing` = chybí / propadlý ŘP / chybí OP → oranžový badge + návod jak doplnit
/// - `unknown` = ještě nestihli jsme se ptát backendu (loading)
enum _DocsStatus { unknown, verified, missing }

/// Údaje rezervace z DB pro hlavičku děkovací stránky — po „Dokončit
/// rezervaci" (FAB) nebo obnovení rezervace v paměti žádný draft není
/// (nebo je tam jiný), takže se nesmí ukazovat data z formuláře.
class _BookedInfo {
  final String? motoName;
  final DateTime? start;
  final DateTime? end;
  final String? pickupTime;
  final String? returnTime;
  final String returnMethod;
  final String? pickupMethod;
  final String? pickupAddress;
  final String? branchType;
  final String? branchName;
  final double lateDiscount;
  const _BookedInfo({
    this.motoName,
    this.start,
    this.end,
    this.pickupTime,
    this.returnTime,
    required this.returnMethod,
    this.pickupMethod,
    this.pickupAddress,
    this.branchType,
    this.branchName,
    this.lateDiscount = 0,
  });
}

class _ConfirmInfo {
  final _DocsStatus docsStatus;
  final String? missingReason; // text z check_booking_docs_status (pokud missing)
  final bool isChildBike; // license_required = 'N' → bez dokladů a bez výbavy
  const _ConfirmInfo({
    required this.docsStatus,
    required this.missingReason,
    required this.isChildBike,
  });
}

/// Payment success / confirmation screen — mirrors s-success from templates-done.js.
/// Shows animated checkmark, booking details, docs status (✓ Ověřeny / ⚠ Neověřeny)
/// and skipuje docs sekci pro dětské motorky (license_required='N').
class PaymentConfirmationScreen extends ConsumerStatefulWidget {
  const PaymentConfirmationScreen({super.key});

  @override
  ConsumerState<PaymentConfirmationScreen> createState() =>
      _PaymentConfirmationScreenState();
}

class _PaymentConfirmationScreenState
    extends ConsumerState<PaymentConfirmationScreen> {
  _ConfirmInfo _info = const _ConfirmInfo(
    docsStatus: _DocsStatus.unknown,
    missingReason: null,
    isChildBike: false,
  );

  // „K vyzvednutí“ (2026-09-23): pobočka, kde motorka stojí — název, adresa
  // a GPS pro odkaz na mapu. U přistavení se blok nezobrazuje.
  PickupInfo? _pickup;
  bool _pickupIsDelivery = true;
  _BookedInfo? _bk;
  /// Údaje rezervace z DB se nepodařilo načíst (offline hned po platbě).
  bool _bkFailed = false;

  /// Výpůjčka jen výbavy (`booking_kind='gear'`) → potvrzení výbavy
  /// (`GearDoneScreen`) místo motorky.
  String? _gearId;

  void _retryLoad() {
    setState(() => _bkFailed = false);
    _loadConfirmInfo();
  }

  void _setPickup(Map<String, dynamic>? br, String? method, String? address) {
    _pickup = PickupInfo.fromBranch(br);
    _pickupIsDelivery = bookingMethodWithAddress(method, address) == 'delivery';
  }

  bool get _hasPickupBlock =>
      !_pickupIsDelivery && _pickup != null && !_pickup!.isEmpty;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _loadConfirmInfo();
      // Výpůjčka z předplatného přes limit tarifu: nabídka doplatku dnů navíc.
      subOfferExtraAfter(context, ref, ref.read(lastConfirmedBookingProvider));
    });
  }

  Future<void> _loadConfirmInfo() async {
    final bookingId = ref.read(lastConfirmedBookingProvider);
    if (bookingId == null) {
      // Fallback: rezervace přišla z jiné cesty (např. extension); použij draft
      // z booking flow, ale moto neumíme — bez bookingId nemůžeme zjistit doklady.
      final moto = ref.read(bookingMotoProvider);
      final isChild = (moto?.licenseRequired ?? '').toUpperCase() == 'N';
      final draft = ref.read(bookingDraftProvider);
      if (!mounted) return;
      setState(() {
        // Bez rezervace z DB: pobočka z vybrané motorky (bez GPS → mapa
        // hledá podle názvu a adresy).
        _setPickup({
          'id': moto?.branchId,
          'name': moto?.branchName,
          'address': moto?.branchAddress,
          'city': moto?.branchCity,
        }, draft.pickupMethod, draft.pickupAddress);
        _info = _ConfirmInfo(
          docsStatus: isChild ? _DocsStatus.verified : _DocsStatus.unknown,
          missingReason: null,
          isChildBike: isChild,
        );
      });
      return;
    }

    // Výpůjčka výbavy zaplacená z objednávky výbavy → vlastní potvrzení.
    if (ref.read(gearPaymentIdsProvider).contains(bookingId)) return;
    try {
      // 1) Nacti booking + moto.license_required jedním selectem (RLS dovolí
      //    vlastníkovi přes bookings_user_select policy).
      final res = await MotoGoSupabase.client
          .from('bookings')
          .select('id, user_id, moto_id, booking_kind, start_date, end_date, pickup_method, '
              'pickup_address, pickup_time, return_time, return_method, '
              'late_pickup_discount_amount, '
              'motorcycles!moto_id(model, license_required, '
              'branches(id, name, address, zip, city, gps_lat, gps_lng, type))')
          .eq('id', bookingId)
          .maybeSingle()
          .timeout(const Duration(seconds: 15));

      // Výpůjčka jen výbavy (řádek skrytý RLS do „Zobrazit v aplikaci“, nebo
      // booking_kind='gear') → potvrzení výbavy, motorková cesta beze změny.
      final gear = res == null ? await fetchGearBookingJson(bookingId) : null;
      if (res?['booking_kind'] == 'gear' || gear?['booking_kind'] == 'gear') {
        if (mounted) setState(() => _gearId = bookingId);
        return;
      }
      if (res == null) {
        if (!mounted) return;
        _bkFailed = true;
        setState(() => _info = const _ConfirmInfo(
              docsStatus: _DocsStatus.unknown,
              missingReason: null,
              isChildBike: false,
            ));
        return;
      }

      final moto = res['motorcycles'] as Map<String, dynamic>?;
      final branch = moto?['branches'] as Map<String, dynamic>?;
      String? hm(Object? v) {
        final x = v?.toString();
        return (x == null || x.isEmpty) ? null : (x.length >= 5 ? x.substring(0, 5) : x);
      }
      if (mounted) {
        setState(() {
          _setPickup(branch, res['pickup_method'] as String?,
              res['pickup_address'] as String?);
          _bk = _BookedInfo(
            motoName: moto?['model'] as String?,
            start: DateTime.tryParse('${res['start_date'] ?? ''}'),
            end: DateTime.tryParse('${res['end_date'] ?? ''}'),
            pickupTime: hm(res['pickup_time']),
            returnTime: hm(res['return_time']),
            returnMethod: res['return_method'] == 'delivery' ? 'delivery' : 'branch',
            pickupMethod: res['pickup_method'] as String?,
            pickupAddress: res['pickup_address'] as String?,
            branchType: branch?['type'] as String?,
            branchName: branch?['name'] as String?,
            lateDiscount:
                (res['late_pickup_discount_amount'] as num?)?.toDouble() ?? 0,
          );
        });
      }
      final license = (moto?['license_required'] as String?)?.toUpperCase() ?? '';
      final isChild = license == 'N';

      // 2) Dětská motorka — nevyžaduje doklady; auto-verified bez RPC.
      if (isChild) {
        if (!mounted) return;
        setState(() => _info = const _ConfirmInfo(
              docsStatus: _DocsStatus.verified,
              missingReason: null,
              isChildBike: true,
            ));
        return;
      }

      // 3) RPC check_booking_docs_status: NULL = doklady OK,
      //    neprázdný string = withheld_reason (chybí / propadlý ŘP / OP).
      final docsRes = await MotoGoSupabase.client.rpc(
        'check_booking_docs_status',
        params: {
          'p_user_id': res['user_id'],
          'p_end_date': res['end_date'],
          'p_moto_id': res['moto_id'],
        },
      );
      final docsReason = (docsRes is String && docsRes.trim().isNotEmpty)
          ? docsRes.trim()
          : null;
      if (!mounted) return;
      setState(() => _info = _ConfirmInfo(
            docsStatus: docsReason == null ? _DocsStatus.verified : _DocsStatus.missing,
            missingReason: docsReason,
            isChildBike: false,
          ));
    } catch (e) {
      // Nezbylo nic — nezobrazíme docs sekci (raději nic, než matoucí stav)
      debugPrint('[Confirmation] docs status fetch error: $e');
      if (!mounted) return;
      _bkFailed = _bk == null;
      setState(() => _info = const _ConfirmInfo(
            docsStatus: _DocsStatus.unknown,
            missingReason: null,
            isChildBike: false,
          ));
    }
  }

  @override
  Widget build(BuildContext context) {
    final lastId = ref.watch(lastConfirmedBookingProvider);
    if (lastId != null && (_gearId == lastId || ref.watch(gearPaymentIdsProvider).contains(lastId))) {
      return GearDoneScreen(bookingId: lastId);
    }
    final draft = ref.watch(bookingDraftProvider);
    final moto = ref.watch(bookingMotoProvider);
    final dateFmt = DateFormat('d. M. yyyy');
    final tr = t(context);
    final restored = ref.watch(lastConfirmedRestoreProvider);
    // Údaje z DB (načtené podle ID rezervace) mají přednost před draftem.
    // Draft jen tehdy, když patří k téhle rezervaci (formulář v této
    // relaci) — u „Dokončit rezervaci" / obnovy by ukázal cizí motorku.
    final bk = _bk;
    final fromDb = ref.watch(lastConfirmedBookingProvider) != null;
    final useDraft =
        bk == null && (!fromDb || ref.watch(lastConfirmedFromDraftProvider));
    final noDetails = bk == null && !useDraft;
    final motoName = bk != null ? bk.motoName : (useDraft ? draft.motoName : null);
    final startDate = bk != null ? bk.start : (useDraft ? draft.startDate : null);
    final endDate = bk != null ? bk.end : (useDraft ? draft.endDate : null);
    final pickupTime = bk != null ? bk.pickupTime : (useDraft ? draft.pickupTime : null);
    final returnTime = bk != null ? bk.returnTime : (useDraft ? draft.returnTime : null);
    final returnMethod = bk != null ? bk.returnMethod : draft.returnMethod;
    final branchType = bk != null ? bk.branchType : (useDraft ? moto?.branchType : null);
    final branchName = bk != null ? bk.branchName : (useDraft ? moto?.branchName : null);
    // Hradlo kiosku (zrcadlo `_kiosk_release_at`): samoobslužná pobočka,
    // převzetí na pobočce a přiznaná sleva za vyzvednutí od 12:00.
    final lateGate = bk != null
        ? selfServiceLateGate(
            branchType: bk.branchType,
            pickupMethod: bk.pickupMethod,
            pickupAddress: bk.pickupMethod == 'delivery' ? bk.pickupAddress : null,
            lateDiscount: bk.lateDiscount,
            status: 'reserved',
          )
        : useDraft && selfServiceLateGate(
            branchType: moto?.branchType,
            pickupMethod: draft.pickupMethod,
            pickupAddress: draft.pickupMethod == 'delivery' ? draft.pickupAddress : null,
            lateDiscount: ref.watch(priceBreakdownProvider).latePickupDiscount,
            status: 'reserved',
          );
    void close() {
      ref.invalidate(reservationsProvider);
      context.go(Routes.reservations);
    }

    return BackButtonListener(
      // Systémové „zpět" → Rezervace i tehdy, když je stránka jediná v
      // zásobníku (sem se chodí přes `go`; PopScope by se nezavolal a Android
      // by appku zavřel). Nad stránkou jiná trasa (Doklady) → ať se zavře ona.
      onBackButtonPressed: () async {
        if (!isTopmostRoute(context)) return false;
        close();
        return true;
      },
      child: PopScope(
      // Hardwarové „zpět" z děkovací stránky nesmí skončit na prázdném
      // zásobníku (sem se chodí přes `context.go` → není co popnout). Vždy
      // pošli zákazníka na přehled rezervací místo pádu na „Restartujte
      // aplikaci".
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) close();
      },
      // v2 (PS-03): same data, same close / documents destinations.
      child: MgV2.on(context)
          ? ConfirmationViewV2(
              restored: restored,
              shortId: _v2ShortId(ref.watch(lastConfirmedBookingProvider)),
              motoName: motoName,
              start: startDate,
              end: endDate,
              pickup: _hasPickupBlock ? _pickup : null,
              branchName: branchName,
              pickupTime: pickupTime,
              returnTime: returnTime != null &&
                      !selfServiceHidesReturnTime(branchType: branchType, returnMethod: returnMethod)
                  ? returnTime
                  : null,
              lateGateDate: lateGate &&
                      startDate != null &&
                      DateTime.now().toUtc().isBefore(kioskReleaseAtUtc(startDate))
                  ? fmtReleaseDate(startDate)
                  : null,
              docs: switch (_info.docsStatus) {
                _DocsStatus.unknown => PayDocsV2.unknown,
                _DocsStatus.missing => PayDocsV2.missing,
                _DocsStatus.verified => _info.isChildBike ? PayDocsV2.child : PayDocsV2.verified,
              },
              missingReason: localizeServerReason(tr, _info.missingReason),
              noDetails: noDetails,
              loadFailed: _bkFailed,
              paidTotal: !fromDb || ref.watch(lastConfirmedFromDraftProvider)
                  ? ref.watch(priceBreakdownProvider).total
                  : null,
              onRetry: _retryLoad,
              onClose: close,
              onDocs: () {
                ref.invalidate(reservationsProvider);
                context.push(Routes.docs);
              },
              heard: HeardFromCard(
                bookingId: ref.watch(lastConfirmedBookingProvider),
                api: ref.watch(heardFromApiProvider),
                padding: const EdgeInsets.only(top: 16),
              ),
            )
          : Scaffold(
      backgroundColor: MotoGoColors.dark,
      body: SafeArea(
        child: Stack(children: [
          Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                // Mototematická oslava — motorka přeletí obrazovku,
                // jiskry + elastický check (viz moto_fx.dart)
                const MotoSuccessHero(),
                const SizedBox(height: 8),

                // Title
                StaggeredReveal(
                  index: 0,
                  child: Column(children: [
                    Text(
                      tr.tr('successTitle'),
                      style: const TextStyle(
                        fontSize: 22,
                        fontWeight: FontWeight.w900,
                        color: Colors.white,
                      ),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 8),
                    Text(
                      restored ? tr.tr('psRestoredSub') : tr.tr('successSubtitle'),
                      style: TextStyle(
                        fontSize: 14,
                        color: Colors.white.withValues(alpha: 0.6),
                      ),
                    ),
                  ]),
                ),
                const SizedBox(height: 20),

                // Údaje rezervace se (zatím) nenačetly a draft k ní nepatří →
                // poctivě „načítám" / „nepodařilo se" + Zkusit znovu.
                if (noDetails)
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.08),
                      borderRadius: BorderRadius.circular(MotoGoTheme.radiusSm),
                    ),
                    child: _bkFailed
                        ? Column(children: [
                            Text('📡 ${tr.tr('fxConfirmLoadFail')}',
                                textAlign: TextAlign.center,
                                style: const TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w800,
                                    color: Colors.white)),
                            const SizedBox(height: 6),
                            Text(tr.tr('fxConfirmLoadFailBody'),
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                    fontSize: 12,
                                    height: 1.35,
                                    color: Colors.white.withValues(alpha: 0.7))),
                            TextButton(
                              onPressed: _retryLoad,
                              child: Text(tr.tr('eoRetry'),
                                  style: const TextStyle(
                                      color: MotoGoColors.green,
                                      fontWeight: FontWeight.w800)),
                            ),
                          ])
                        : Text('⏳ ${tr.loading}',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                                fontSize: 12,
                                color: Colors.white.withValues(alpha: 0.7))),
                  ),
                // Booking details card
                if (motoName != null || startDate != null)
                  StaggeredReveal(
                    index: 1,
                    child: Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.08),
                      borderRadius:
                          BorderRadius.circular(MotoGoTheme.radiusSm),
                      border: Border.all(
                          color: Colors.white.withValues(alpha: 0.12)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        if (motoName != null)
                          _detailRow(
                            '🏍️',
                            motoName,
                            bold: true,
                          ),
                        if (startDate != null && endDate != null) ...[
                          const SizedBox(height: 8),
                          _detailRow(
                            '📅',
                            '${dateFmt.format(startDate)} – ${dateFmt.format(endDate)}',
                          ),
                        ],
                        // „K vyzvednutí“: pobočka motorky + mapa (u přistavení
                        // zůstává jen název pobočky jako dřív).
                        if (_hasPickupBlock) ...[
                          const SizedBox(height: 8),
                          PickupLocationLink(info: _pickup!),
                        ] else if (branchName != null) ...[
                          const SizedBox(height: 8),
                          _detailRow(
                            '📍',
                            branchName,
                          ),
                        ],
                        // Čas vyzvednutí volí zákazník i na samoobsluze
                        // (zadání 2026-10-01 večer) → řádek vždy.
                        if (pickupTime != null) ...[
                          const SizedBox(height: 8),
                          _detailRow(
                            '⏰',
                            '${tr.tr('pickupTimeLabel')}: $pickupTime',
                          ),
                        ],
                        // Samoobslužná pobočka: čas vrácení na pobočku se
                        // nevolí (23:59) → řádek se neukazuje.
                        if (returnTime != null &&
                            !selfServiceHidesReturnTime(
                                branchType: branchType,
                                returnMethod: returnMethod)) ...[
                          const SizedBox(height: 8),
                          _detailRow(
                            '⏰',
                            '${tr.tr('returnTimeLabel')}: $returnTime',
                          ),
                        ],
                        // Sleva za vyzvednutí od 12:00 na samoobslužné
                        // pobočce → kiosk vydá motorku až od 12:00 (hradlo
                        // `_kiosk_release_at`); jak to změnit.
                        if (lateGate &&
                            startDate != null &&
                            DateTime.now().toUtc().isBefore(
                                kioskReleaseAtUtc(startDate))) ...[
                          const SizedBox(height: 8),
                          _detailRow(
                            '🌗',
                            tr.tr('ssLateGateNote').replaceAll(
                                '{datum}', fmtReleaseDate(startDate)),
                          ),
                        ],
                      ],
                    ),
                  ),
                  ),
                const SizedBox(height: 16),

                // Docs status — parita s webovou /potvrzeni
                // Skipujeme jen pro stav `unknown` (fallback bez bookingId)
                if (_info.docsStatus != _DocsStatus.unknown) ...[
                  StaggeredReveal(index: 2, child: _DocsStatusCard(info: _info)),
                  const SizedBox(height: 16),
                ],

                // „Odkud o nás víš?“ — jen nový zákazník (rozhoduje server).
                HeardFromCard(
                  bookingId: ref.watch(lastConfirmedBookingProvider),
                  api: ref.watch(heardFromApiProvider),
                  padding: const EdgeInsets.only(bottom: 16),
                  onDark: true,
                ),

                // Email confirmation info
                StaggeredReveal(
                  index: 3,
                  child: Container(
                  padding: const EdgeInsets.symmetric(
                      horizontal: 14, vertical: 10),
                  decoration: BoxDecoration(
                    color: MotoGoColors.greenPale.withValues(alpha: 0.15),
                    borderRadius:
                        BorderRadius.circular(MotoGoTheme.radiusSm),
                  ),
                  child: Row(
                    children: [
                      const Text('📧',
                          style: TextStyle(fontSize: 18)),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          tr.tr('successEmailSent'),
                          style: TextStyle(
                            fontSize: 12,
                            color: Colors.white.withValues(alpha: 0.7),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                ),
                const SizedBox(height: 16),

                // Security tips
                StaggeredReveal(
                  index: 4,
                  child: Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: MotoGoColors.amberBg,
                      borderRadius:
                          BorderRadius.circular(MotoGoTheme.radiusSm),
                    ),
                    child: Column(
                      children: [
                        Text(
                          '⚠️ ${tr.tr('successSafetyTitle')}',
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w800,
                            color: Color(0xFF92400E),
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          tr.tr('successSafetyTips'),
                          style: const TextStyle(
                            fontSize: 12,
                            color: Color(0xFF78350F),
                            height: 1.6,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 16),

                // Sync badge
                StaggeredReveal(
                  index: 5,
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 12, vertical: 6),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.1),
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(
                          color: Colors.white.withValues(alpha: 0.15)),
                    ),
                    child: Text(
                      '📡 ${tr.tr('successSynced')}',
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: MotoGoColors.g400,
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 32),

                // CTA: pokud chybí doklady, primárka vede do Dokumentů (skenování)
                if (_info.docsStatus == _DocsStatus.missing)
                  StaggeredReveal(
                    index: 6,
                    child: _AnimatedCta(
                      // `push` (ne `go`) — děkovací stránka zůstane v
                      // zásobníku, takže „zpět" z Dokladů se sem vrátí a
                      // nikdy nespadne na prázdný stack („Restartujte
                      // aplikaci"). Po nahrání dokladů se vrací sem.
                      label: '📄 ${tr.tr('uploadDocumentsCta')}',
                      gradient: const [Color(0xFFFB923C), Color(0xFFEA580C)],
                      glow: const Color(0xFFEA580C),
                      textColor: Colors.white,
                      onTap: () {
                        ref.invalidate(reservationsProvider);
                        context.push(Routes.docs);
                      },
                    ),
                  )
                else
                  StaggeredReveal(
                    index: 6,
                    child: _AnimatedCta(
                      label: '🏍️ ${tr.tr('successCta')}',
                      gradient: const [MotoGoColors.green, MotoGoColors.greenDark],
                      glow: MotoGoColors.green,
                      textColor: MotoGoColors.black,
                      onTap: close,
                    ),
                  ),
                if (_info.docsStatus == _DocsStatus.missing) ...[
                  const SizedBox(height: 12),
                  TextButton(
                    onPressed: close,
                    child: Text(
                      tr.tr('successCta'),
                      style: const TextStyle(color: Colors.white70),
                    ),
                  ),
                ],
                const SizedBox(height: 40),
              ],
            ),
          ),
        ),
          // Vždy viditelné zavření (požadavek majitele: z každé obrazovky zpět).
          Positioned(
            top: 4,
            right: 4,
            child: IconButton(
              onPressed: close,
              iconSize: 26,
              color: Colors.white70,
              tooltip: tr.tr('close'),
              icon: const Icon(Icons.close),
            ),
          ),
        ]),
      ),
      ),
      ),
    );
  }

  /// "#XXXXXXXX" — the reservations' short number format.
  static String? _v2ShortId(String? id) =>
      id == null || id.length < 8 ? null : '#${id.substring(id.length - 8).toUpperCase()}';

  Widget _detailRow(String emoji, String text, {bool bold = false}) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(emoji, style: const TextStyle(fontSize: 16)),
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            text,
            style: TextStyle(
              fontSize: 13,
              fontWeight: bold ? FontWeight.w800 : FontWeight.w500,
              color: Colors.white.withValues(alpha: 0.85),
            ),
          ),
        ),
      ],
    );
  }
}

/// „Super" animované CTA tlačítko na děkovací stránce — pulzující záře
/// (GlowPulse) + přejíždějící lesk (ShimmerSweep) + pružné zmáčknutí
/// (PressableScale) + jemné „dýchání" gradientu. Pill tvar, výrazná barva.
class _AnimatedCta extends StatefulWidget {
  final String label;
  final List<Color> gradient;
  final Color glow;
  final Color textColor;
  final VoidCallback onTap;

  const _AnimatedCta({
    required this.label,
    required this.gradient,
    required this.glow,
    required this.textColor,
    required this.onTap,
  });

  @override
  State<_AnimatedCta> createState() => _AnimatedCtaState();
}

class _AnimatedCtaState extends State<_AnimatedCta>
    with SingleTickerProviderStateMixin {
  late final AnimationController _breathe = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1800),
  )..repeat(reverse: true);

  @override
  void dispose() {
    _breathe.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    const radius = BorderRadius.all(Radius.circular(30));
    return PressableScale(
      onTap: widget.onTap,
      pressedScale: 0.95,
      child: GlowPulse(
        color: widget.glow,
        borderRadius: radius,
        minBlur: 8,
        maxBlur: 28,
        child: ShimmerSweep(
          borderRadius: radius,
          period: const Duration(milliseconds: 2600),
          child: AnimatedBuilder(
            animation: _breathe,
            builder: (context, _) {
              final t = Curves.easeInOut.transform(_breathe.value);
              return Container(
                height: 58,
                width: double.infinity,
                decoration: BoxDecoration(
                  borderRadius: radius,
                  gradient: LinearGradient(
                    colors: widget.gradient,
                    begin: Alignment(-1, -1 + t),
                    end: Alignment(1, 1 - t),
                  ),
                ),
                alignment: Alignment.center,
                child: Text(
                  '${widget.label}  →',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 0.3,
                    color: widget.textColor,
                  ),
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}

class _DocsStatusCard extends StatelessWidget {
  final _ConfirmInfo info;
  const _DocsStatusCard({required this.info});

  @override
  Widget build(BuildContext context) {
    final tr = t(context);
    final isOk = info.docsStatus == _DocsStatus.verified;
    final color = isOk ? const Color(0xFF166534) : const Color(0xFFB35900);
    final bg = isOk
        ? const Color(0xFFDCFCE7)
        : const Color(0xFFFFF1E6);
    final icon = isOk ? '✓' : '⚠';
    final title = isOk
        ? (info.isChildBike
            ? tr.tr('docsChildBikeTitle')
            : tr.tr('docsVerifiedTitle'))
        : tr.tr('docsMissingTitle');
    final body = isOk
        ? (info.isChildBike
            ? tr.tr('docsChildBikeBody')
            : tr.tr('docsVerifiedBody'))
        // Důvod z DB je česky → přeložit (neznámý se v cizí appce vynechá).
        : (localizeServerReason(tr, info.missingReason) != null
            ? '${localizeServerReason(tr, info.missingReason)}\n\n${tr.tr('docsMissingBody')}'
            : tr.tr('docsMissingBody'));

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(MotoGoTheme.radiusSm),
        border: Border.all(color: color, width: 1.5),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(icon,
                  style: TextStyle(
                      fontSize: 18,
                      color: color,
                      fontWeight: FontWeight.w900)),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  title,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                    color: color,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            body,
            style: const TextStyle(
              fontSize: 12,
              height: 1.5,
              color: Color(0xFF1F2937),
            ),
          ),
        ],
      ),
    );
  }
}
