import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import '../../core/router.dart';
import '../../core/mg_back_dispatcher.dart';
import '../../core/i18n/i18n_provider.dart';
import '../catalog/catalog_provider.dart';
import '../catalog/widgets/moto_card.dart';
import '../catalog/widgets/moto_filter_panel.dart';
import '../loyalty/loyalty_rank_card.dart';
import '../reservations/reservation_models.dart';
import '../reservations/reservation_provider.dart';
import 'home_actions.dart';
import 'widgets/home_gear_row.dart';
import 'widgets/home_header.dart';
import 'widgets/home_reservations_section.dart';
import '../../core/widgets/state_views.dart';
import '../subscription/subscription_home_entry.dart';

/// Home screen — 1:1 replica of Capacitor MotoGo24 home page.
/// Shows header, search bar, active reservations, filters, and motorcycle listing.
class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> {
  final ScrollController _scrollCtrl = ScrollController();
  bool _showScrollToTop = false;

  @override
  void initState() {
    super.initState();
    mgHomeScroll = _scrollCtrl; // „Zpět“ na kořeni Domů → nahoru
    _scrollCtrl.addListener(() {
      final show = _scrollCtrl.offset > 600;
      if (show != _showScrollToTop) setState(() => _showScrollToTop = show);
    });
    // Warm-up tabu „Trasy": těžké payloady (trasy + katalog POI) se přednačtou
    // na pozadí po vykreslení domů, ať se tab otevře okamžitě. Stahování i
    // parsování běží v isolate a přes diskovou cache (routes_cache.dart),
    // takže domů nezdrží ani nezasekne.
    Future.delayed(const Duration(seconds: 2), () {
      if (!mounted) return;
      warmUpRoutes(ref);
    });
  }

  @override
  void dispose() {
    if (identical(mgHomeScroll, _scrollCtrl)) mgHomeScroll = null;
    _scrollCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final motosAsync = ref.watch(filteredMotorcyclesProvider);
    final reservations = ref.watch(reservationsProvider);

    // Get active/upcoming reservations — only paid (mirrors apiGetActiveLoan)
    final activeReservations = reservations.valueOrNull?.where((r) {
          final status = r.displayStatus;
          return (status == ResStatus.aktivni || status == ResStatus.nadchazejici) &&
              r.paymentStatus == 'paid';
        }).toList() ??
        [];

    return Scaffold(
      backgroundColor: MotoGoColors.bg,
      body: Stack(
        children: [
          RefreshIndicator(
            color: MotoGoColors.green,
            onRefresh: () => refreshHome(ref),
            child: CustomScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              controller: _scrollCtrl,
            slivers: [
              // ===== HEADER =====
              const SliverToBoxAdapter(child: HomeHeader()),

              // ===== VĚRNOSTNÍ RANK — původní karta z profilu, rozšířená i sem =====
              const SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(16, 12, 16, 0),
                  child: LoyaltyRankCard(),
                ),
              ),

              // ===== RESERVATIONS + SOS =====
              SliverToBoxAdapter(
                child: HomeReservationsSection(activeReservations: activeReservations),
              ),

              // ===== PŮJČIT SAMOTNOU VÝBAVU (jen při zapnuté službě a otevřené pobočce) =====
              const SliverToBoxAdapter(child: HomeGearRow()),
              // ===== PŘEDPLATNÉ (5.0.5; jen předplatitel / otevřený prodej) =====
              const SliverToBoxAdapter(child: SubHomeEntry()),

              // ===== FILTR MOTOREK (sdílený s Rezervovat; tady i s kalendářem) =====
              const SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(16, 20, 16, 0),
                  child: MotoFilterPanel(showDates: true),
                ),
              ),

              // ===== MOTORCYCLE COUNT =====
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(20, 14, 20, 8),
                  child: motosAsync.when(
                    // Při změně filtru se výpis jen přepočítá — nesmí zmizet
                    // pod celoobrazovkový spinner.
                    skipLoadingOnReload: true,
                    data: (motos) => Text(
                      t(context).tr('homeMotorcycleCount').replaceAll('{n}', '${motos.length}'),
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: MotoGoColors.g400,
                      ),
                    ),
                    loading: () => Text(
                      t(context).tr('homeLoadingMotorcycles'),
                      style: const TextStyle(fontSize: 13, color: MotoGoColors.g400),
                    ),
                    error: (_, __) => Text(
                      t(context).tr('homeLoadingError'),
                      style: const TextStyle(fontSize: 13, color: MotoGoColors.red),
                    ),
                  ),
                ),
              ),

              // ===== MOTORCYCLE LISTING =====
              motosAsync.when(
                skipLoadingOnReload: true,
                data: (motos) {
                  final sorted =
                      sortMotorcycles(motos, ref.watch(catalogSortProvider));
                  return SliverPadding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 100),
                    sliver: SliverList(
                      delegate: SliverChildBuilderDelegate(
                        (context, index) => Padding(
                          padding: const EdgeInsets.only(bottom: 16),
                          child: MotoCard(
                            moto: sorted[index],
                            onTap: () {
                              ref.read(filteredMotoIdsProvider.notifier).state =
                                  sorted.map((m) => m.id).toList();
                              context.push('/moto/${sorted[index].id}');
                            },
                          ),
                        ),
                        childCount: sorted.length,
                      ),
                    ),
                  );
                },
                loading: () => const SliverFillRemaining(
                  child: Center(
                    child: CircularProgressIndicator(color: MotoGoColors.green),
                  ),
                ),
                // Důvod + Zkusit znovu, nikdy syrová výjimka.
                error: (e, _) => SliverFillRemaining(
                  hasScrollBody: false,
                  child: MgErrorView(
                    error: e,
                    what: t(context).tr('eoMotosLoadFail'),
                    onRetry: () => ref.invalidate(motorcyclesProvider),
                  ),
                ),
              ),
            ],
          ),
          ), // RefreshIndicator

          // Scroll to top FAB
          if (_showScrollToTop)
            Positioned(
              right: 16,
              bottom: 16,
              child: FloatingActionButton.small(
                onPressed: () => _scrollCtrl.animateTo(
                  0,
                  duration: const Duration(milliseconds: 400),
                  curve: Curves.easeOut,
                ),
                backgroundColor: MotoGoColors.green,
                child: const Icon(Icons.arrow_upward, color: Colors.black),
              ),
            ),

          // AI asistent FAB — vlevo dole, otevře AI servisního agenta
          // (technická podpora + rádce). Zrcadlí scroll-to-top vpravo.
          Positioned(
            left: 16,
            bottom: 16,
            child: GestureDetector(
              onTap: () => context.push(Routes.aiAgent),
              child: Container(
                width: 56,
                height: 56,
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                    colors: [MotoGoColors.green, MotoGoColors.greenDark],
                  ),
                  shape: BoxShape.circle,
                  boxShadow: [
                    BoxShadow(
                      color: MotoGoColors.green.withValues(alpha: 0.5),
                      blurRadius: 16,
                      offset: const Offset(0, 4),
                    ),
                  ],
                ),
                child: const Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(Icons.smart_toy, size: 22, color: Colors.black),
                    Text(
                      'AI',
                      style: TextStyle(
                        fontSize: 9,
                        fontWeight: FontWeight.w900,
                        color: Colors.black,
                        height: 1.0,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
