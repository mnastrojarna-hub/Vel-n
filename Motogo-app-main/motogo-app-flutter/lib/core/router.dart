import 'package:flutter/foundation.dart' show defaultTargetPlatform;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../main.dart' show rootNavigatorKey;
import 'app_shell.dart';
import 'fresh_marks.dart';
import 'v2/chrome/mg_hide_on_scroll.dart' show MgBarsRouteObserver;
import 'v2/flag/v2_scope.dart' show MgV2, V2Switch;
import 'v2/motion/mg_pages.dart' show mgTabPage;
import 'v2/shell/app_shell_v2.dart';
import 'booking_form_widget.dart';
import 'widgets/mg_back.dart';
import 'widgets/route_error_page.dart';
import 'supabase_client.dart';
import '../features/auth/auth_provider.dart';
import '../features/auth/login_screen.dart';
import '../features/auth/register_screen.dart';
import '../features/auth/reset_password_screen.dart';
import '../features/catalog/moto_detail_screen.dart';
import '../features/catalog/moto_search_screen.dart';
import '../features/catalog/v2/motorky_screen_v2.dart';
import '../features/home/home_screen.dart';
import '../features/home/v2/home_screen_v2.dart';
import '../features/payment/payment_screen.dart';
import '../features/payment/payment_confirmation_screen.dart';
import '../features/payment/payment_result_screen.dart';
import '../features/payment/crypto/crypto_pay_screen.dart';
import '../features/payment/crypto/crypto_pay_vm.dart' show CryptoPayArgs;
import '../features/payment/bank/bank_pay_screen.dart';
import '../features/payment/bank/bank_pay_vm.dart' show BankPayArgs;
import 'pay_link_gate.dart';
import '../features/reservations/reservations_screen.dart';
import '../features/reservations/v2/reservations_screen_v2.dart';
import '../features/reservations/reservation_detail_screen.dart';
import '../features/documents/documents_screen.dart';
import '../features/documents/document_scanner_screen.dart';
import '../features/documents/invoices_screen.dart';
import '../features/documents/contracts_screen.dart';
import '../features/messages/messages_screen.dart';
import '../features/messages/thread_detail_screen.dart';
import '../features/messages/ai_agent_screen.dart';
import '../features/profile/profile_screen.dart';
import '../features/profile/permissions_screen.dart';
import '../features/reservations/reservation_edit_screen.dart';
import '../features/shop/shop_checkout_screen.dart';
import '../features/shop/shop_screen.dart';
import '../features/branches/branches_info_screen.dart';
import '../features/branches/branch_detail_screen.dart';
import '../features/shop/product_detail_screen.dart';
import '../features/shop/cart_screen.dart';
import '../features/shop/voucher_screen.dart';
import '../features/sos/sos_report_screen.dart';
import '../features/sos/sos_detail_screen.dart';
import '../features/sos/sos_replacement_screen.dart';
import '../features/sos/sos_immobile_screen.dart';
import '../features/sos/sos_theft_screen.dart';
import '../features/sos/sos_breakdown_immobile_screen.dart';
import '../features/sos/sos_service_screen.dart';
import '../features/loyalty/loyalty_ranks_screen.dart';
import '../features/loyalty/v2/loyalty_screen_v2.dart';
import '../features/routes/routes_screen.dart';
import '../features/routes/route_detail_screen.dart';
import '../features/routes/route_navigation_screen.dart';
import '../features/routes/all_pois_screen.dart';
import '../features/routes/places_map_screen.dart';
import '../features/routes/routes_map_screen.dart';
import '../features/routes/route_builder_screen.dart';
import '../features/routes/routes_model.dart' show RouteItem;
import '../features/routes/routes_provider.dart' show CustomNavArgs;
import '../features/routes/my_experiences_provider.dart' show RouteBuilderArgs;
import '../features/routes/my_experiences_screen.dart';
import '../features/routes/ride_detail_screen.dart';
import '../features/gear_rental/gear_contract.dart' show kGearRentalRoute;
import '../features/subscription/subscription_checkout_screen.dart';
import '../features/subscription/subscription_manage_screen.dart';
import '../features/subscription/subscription_offer_screen.dart';
import '../features/subscription/subscription_routes.dart';
import '../features/gear_rental/gear_order_screen.dart';

/// All route paths — mirrors router.js screen IDs.
class Routes {
  Routes._();

  static const String login = '/login';
  static const String register = '/register';
  static const String resetPassword = '/reset-password';
  static const String home = '/';
  static const String search = '/search';
  static const String detail = '/moto/:id';
  static const String booking = '/booking';
  static const String payment = '/payment';
  /// Platba kryptoměnou (K6, 5.0.5) — data v `extra` ([CryptoPayArgs]).
  static const String cryptoPay = '/payment/crypto';
  /// Platba převodem / QR (5.0.6) — data v `extra` ([BankPayArgs]).
  static const String bankPay = '/payment/bank';
  static const String success = '/success';
  static const String paymentResult = '/payment-result';
  static const String reservations = '/reservations';
  static const String reservationDetail = '/reservations/:id';
  static const String editReservation = '/reservations/:id/edit';
  static const String doneDetail = '/reservations/:id/done';
  static const String profile = '/profile';
  static const String messages = '/messages';
  static const String messageThread = '/messages/:id';
  static const String invoices = '/invoices';
  static const String contracts = '/contracts';
  static const String branchesInfo = '/pobocky';
  static const String docs = '/docs';
  static const String docScan = '/docs/scan';
  static const String shop = '/shop';
  static const String shopDetail = '/shop/:id';
  static const String cart = '/cart';
  static const String checkout = '/checkout';
  static const String voucher = '/voucher';
  static const String sos = '/sos';
  static const String sosAccident = '/sos/accident';
  static const String sosBreakdown = '/sos/breakdown';
  static const String sosTheft = '/sos/theft';
  static const String sosService = '/sos/service';
  static const String sosReplacement = '/sos/replacement';
  static const String sosPayment = '/sos/payment';
  static const String sosDone = '/sos/done';
  static const String aiAgent = '/ai-agent';
  static const String permissions = '/permissions';
  static const String loyalty = '/loyalty';
  /// PRIMÁRNÍ obrazovka sekce — od 2026-09-16 zobrazuje MÍSTA (dřív seznam
  /// tras). Spodní lišta na ni odkazuje beze změny.
  static const String routes = '/routes';
  /// Seznam doporučených tras — nově sekundární, dostupný z rozcestníku Míst.
  static const String routesList = '/routes-list';
  /// Mapa všech míst.
  static const String placesMap = '/places-map';
  static const String routesMap = '/routes-map';
  static const String routeDetail = '/routes/:id';
  static const String routeNav = '/route-nav/:id';
}

/// Bezpečná navigace „zpět" — sdílená pro všechny obrazovky.
extension MotoGoBackNav on BuildContext {
  /// Když je v zásobníku co popnout, popne (běžné „zpět"). Když ne (na
  /// obrazovku se přišlo přes `context.go`, deep link, FAB nebo děkovací
  /// stránku), přejde o úroveň výš na [fallback] — šipka tak nikdy neuvízne
  /// na prázdném zásobníku ani neskončí na „Restartujte aplikaci".
  void backOr(String fallback) {
    if (canPop()) {
      pop();
    } else {
      go(fallback);
    }
  }

  /// Otevře obrazovku ze SPODNÍ LIŠTY (AppShell). Leží-li navrchu obrazovka
  /// MIMO shell (Moje zážitky, navigace, doklady, děkovačka…), push by v
  /// go_routeru 13 zdvojil shell (duplicitní klíč stránky → rozbitá obrazovka
  /// bez cesty zpět). Pak `go` — zpět vede přes MgBackGuard na rodiče.
  void pushOrGo(String location, {Object? extra}) {
    var topInShell = true;
    try {
      topInShell = GoRouter.of(this).routerDelegate.currentConfiguration.matches.last
          is ShellRouteMatch;
    } catch (_) {}
    if (topInShell) {
      push(location, extra: extra);
    } else {
      go(location, extra: extra);
    }
  }
}

/// Stránka otevíraná push: na iPhonu běžná (MaterialPage → funguje swipe zpět
/// od levého okraje), na Androidu beze změny okamžitý přechod (systémové zpět
/// tam funguje vždy). Dřív NoTransitionPage všude → na iPhonu jen šipka.
///
/// v2 vzhled (SH-14): MaterialPage na obou platformách — iOS swipe zpět,
/// Android prediktivní zpět (MgPageTransitions); VYPNUTO beze změny.
Page<void> routerSwipeBackPage(LocalKey key, Widget child, [BuildContext? context]) =>
    defaultTargetPlatform == TargetPlatform.iOS || (context != null && MgV2.peek(context))
        ? MaterialPage<void>(key: key, child: child)
        : NoTransitionPage<void>(key: key, child: child);

/// Kořen záložky: v2 = fade-through `tab` 210 (design M1, SH-13), jinak beze
/// změny okamžitě.
Page<void> routerTabPage(BuildContext context, GoRouterState state, Widget child) => MgV2.peek(context)
    ? mgTabPage(key: state.pageKey, child: child)
    : NoTransitionPage<void>(child: child);

/// Screens that do NOT show bottom navigation — matches noNav in router.js.
const _noNavRoutes = {
  Routes.login,
  Routes.register,
  Routes.resetPassword,
  Routes.success,
  Routes.docs,
  Routes.docScan,
};

/// Screens that require authentication — matches _authRequired in router.js.
const _authRequired = {
  Routes.home,
  Routes.reservations,
  Routes.booking,
  kGearRentalRoute,
  kSubOfferRoute, // i /predplatne/koupit a /predplatne/sprava (prefix)
  Routes.payment,
  Routes.success,
  Routes.profile,
  Routes.messages,
  Routes.invoices,
  Routes.contracts,
  Routes.sos,
  Routes.sosAccident,
  Routes.sosBreakdown,
  Routes.sosTheft,
  Routes.sosService,
  Routes.sosReplacement,
  Routes.sosPayment,
  Routes.sosDone,
  Routes.checkout,
};

/// Notifier that triggers GoRouter redirect re-evaluation on auth changes.
/// Unlike ref.watch, this does NOT recreate the GoRouter instance —
/// it only re-runs the redirect function, preserving navigation state.
class _AuthNotifier extends ChangeNotifier {
  _AuthNotifier(Ref ref) {
    ref.listen(authStateProvider, (_, __) => notifyListeners());
  }
}

final routerProvider = Provider<GoRouter>((ref) {
  final authNotifier = _AuthNotifier(ref);

  // Import rootNavigatorKey from main.dart for push notification deep links
  final navKey = rootNavigatorKey;

  return GoRouter(
    navigatorKey: navKey,
    initialLocation: Routes.login,
    debugLogDiagnostics: false,
    refreshListenable: authNotifier,
    // Neznámý / zastaralý odkaz → srozumitelná stránka s cestou Domů (dřív
    // anglická stránka go_routeru se syrovou výjimkou a bez zpět).
    errorBuilder: (context, state) => RouteErrorPage(state: state),
    redirect: (context, state) {
      // App Link https://motogo24.cz/app/… → stejná obrazovka bez prefixu.
      final p = state.uri.path;
      if (p == '/app' || p.startsWith('/app/')) {
        final rest = p.substring(4);
        final q = state.uri.hasQuery ? '?${state.uri.query}' : '';
        return '${rest.isEmpty ? Routes.home : rest}$q';
      }
      // Use synchronous session check — avoids null during stream transitions
      final isLoggedIn = MotoGoSupabase.currentSession != null;
      final isAuthRoute = state.matchedLocation == Routes.login ||
          state.matchedLocation == Routes.register ||
          state.matchedLocation == Routes.resetPassword;

      // Logged in user trying to access login → redirect to home.
      // Výjimka: obnova hesla — ověřený kód zákazníka přihlásí („recovery"
      // session), ale krok 3 (nové heslo) musí ještě proběhnout.
      if (isLoggedIn &&
          isAuthRoute &&
          !(state.matchedLocation == Routes.resetPassword &&
              AuthService.recoveryInProgress)) {
        return Routes.home;
      }

      // Not logged in trying to access protected route → redirect to login
      final isProtected = _authRequired.any((r) {
        if (r == '/') return state.matchedLocation == '/';
        final prefix = r.split(':').first;
        return state.matchedLocation.startsWith(prefix);
      });
      if (!isLoggedIn && isProtected && !isAuthRoute) return Routes.login;

      return null;
    },
    routes: [
      // Auth routes (no shell)
      GoRoute(
        path: Routes.login,
        builder: (context, state) => LoginScreen(initialEmail: state.uri.queryParameters['email']),
      ),
      GoRoute(
        path: Routes.register,
        builder: (context, state) =>
            MgBackGuard(child: RegisterScreen(initialEmail: state.uri.queryParameters['email'])),
      ),
      GoRoute(
        path: Routes.resetPassword,
        builder: (context, state) {
          final email = state.uri.queryParameters['email'];
          return MgBackGuard(child: ResetPasswordScreen(initialEmail: email));
        },
      ),
      GoRoute(
        path: Routes.success,
        builder: (context, state) =>
            const MgBackGuard(child: PaymentConfirmationScreen()),
      ),
      GoRoute(
        path: Routes.paymentResult,
        builder: (context, state) => const MgBackGuard(child: PaymentResultScreen()),
      ),
      // Platba kryptoměnou: nad shellem (plovoucí proužky ji nepřekryjí);
      // vzhled starý / v2 přepíná obrazovka sama (MgV2.on), logika je jedna.
      GoRoute(
        path: Routes.cryptoPay,
        builder: (context, state) => CryptoPayScreen(
            args: state.extra is CryptoPayArgs ? state.extra as CryptoPayArgs : null),
      ),
      // Platba převodem (5.0.6): stejně jako krypto nad shellem.
      GoRoute(
        path: Routes.bankPay,
        builder: (context, state) =>
            BankPayScreen(args: state.extra is BankPayArgs ? state.extra as BankPayArgs : null),
      ),
      GoRoute(
        path: Routes.docs,
        builder: (context, state) => const MgBackGuard(child: DocumentsScreen()),
      ),
      GoRoute(
        path: Routes.docScan,
        builder: (context, state) => MgBackGuard(
          child: DocumentScannerScreen(
            scanMode: state.uri.queryParameters['mode'],
          ),
        ),
      ),

      // Navigace trasy — fullscreen, BEZ spodní lišty
      GoRoute(
        path: '/route-nav/:id',
        builder: (context, state) => MgBackGuard(
            child: RouteNavigationScreen(routeId: state.pathParameters['id']!)),
      ),

      // Katalog všech bodů zájmu napříč trasami — vlastní vyjížďka
      GoRoute(
        path: '/pois',
        builder: (context, state) {
          final ids = state.extra is Set<String> ? state.extra as Set<String> : null;
          return MgBackGuard(child: AllPoisScreen(initialSelected: ids));
        },
      ),

      // Editor trasy — přidat/přehazovat zastávky, profil, živý náhled.
      // Extra: RouteItem (z detailu trasy) NEBO RouteBuilderArgs (uložená
      // trasa z Mých zážitků — nese explicitní zastávky vč. bodů zájmu).
      GoRoute(
        path: '/route-build',
        builder: (context, state) {
          final e = state.extra;
          // Bez extra (obnova procesu / deep link) → Místa, ne pád na cast.
          if (e is RouteBuilderArgs) {
            return MgBackGuard(
                child: RouteBuilderScreen(route: e.route, initialStops: e.stops));
          }
          if (e is! RouteItem) return RouteErrorPage(state: state);
          return MgBackGuard(child: RouteBuilderScreen(route: e));
        },
      ),

      // Moje zážitky — uložené trasy + objevená místa (osobní deník jezdce)
      GoRoute(
        path: '/my-experiences',
        builder: (context, state) => const MgBackGuard(child: MyExperiencesScreen()),
      ),

      // Detail projeté jízdy (stopa na mapě, zastávky s fotkami, sdílení)
      GoRoute(
        path: '/ride/:id',
        builder: (context, state) => MgBackGuard(
          child: RideDetailScreen(
            rideId: state.pathParameters['id'] ?? '',
            siblingIds:
                state.extra is List<String> ? state.extra as List<String> : const [],
          ),
        ),
      ),

      // Navigace přes vlastní (zákazníkem složenou) trasu z vybraných POI
      GoRoute(
        path: '/route-nav-custom',
        builder: (context, state) {
          final e = state.extra;
          if (e is CustomNavArgs) {
            return MgBackGuard(
                child: RouteNavigationScreen.custom(route: e.route, profile: e.profile));
          }
          if (e is! RouteItem) return RouteErrorPage(state: state);
          return MgBackGuard(child: RouteNavigationScreen.custom(route: e));
        },
      ),

      // Main app with bottom nav shell. Kill-switch `app_v2_ui`
      // (appV2UiProvider → MgV2Scope v main.dart): ZAPNUTO = v2 shell (5 tabů
      // vč. Profilu, AI tlačítko), VYPNUTO = původní AppShell. Cesty, deep
      // linky i zpět jsou v obou režimech stejné; přepíná se jen vzhled.
      ShellRoute(
        // v2 hide-on-scroll: a page pushed / popped on the shell navigator
        // (also pageless `Navigator.push`) brings the bars back; sheets do
        // not fold them (no-op in the old look).
        observers: [MgBarsRouteObserver()],
        builder: (context, state, child) =>
            V2Switch(v1: AppShell(child: child), v2: AppShellV2(child: child)),
        routes: [
          GoRoute(
            path: Routes.home,
            pageBuilder: (context, state) => routerTabPage(context, state, const V2Switch(v1: HomeScreen(), v2: HomeScreenV2())),
          ),
          GoRoute(
            path: Routes.search,
            pageBuilder: (context, state) => routerTabPage(context, state, const V2Switch(v1: MotoSearchScreen(), v2: MotorkyScreenV2())),
          ),
          GoRoute(
            path: Routes.reservations,
            // `?pay=<id>` (odkaz „Dokončit rezervaci“ z e-mailu) → platba té
            // rezervace, je-li ještě nezaplacená; jinak jen Rezervace.
            pageBuilder: (context, state) => routerTabPage(
                context,
                state,
                PayLinkGate(
                  payId: state.uri.queryParameters['pay'],
                  child: const V2Switch(v1: ReservationsScreen(), v2: ReservationsScreenV2()),
                )),
          ),
          GoRoute(
            path: Routes.shop,
            // v2: běžná push stránka (swipe / prediktivní zpět, PS-15);
            // VYPNUTO beze změny okamžitě (i na iPhonu).
            pageBuilder: (context, state) => MgV2.peek(context)
                ? routerSwipeBackPage(state.pageKey, const ShopScreen(), context)
                : const NoTransitionPage(child: ShopScreen()),
          ),
          GoRoute(
            path: Routes.profile,
            pageBuilder: (context, state) => routerTabPage(context, state, const ProfileScreen()),
          ),
          // Sub-routes inside shell
          GoRoute(
            path: '/moto/:id',
            builder: (context, state) =>
                MotoDetailScreen(motoId: state.pathParameters['id']!),
          ),
          GoRoute(
            path: Routes.booking,
            pageBuilder: (context, state) => routerSwipeBackPage(
              const ValueKey('booking-debug'),
              const BookingDebugWrapper(),
              context,
            ),
          ),
          // Půjčení samotné výbavy (Domů → „Půjčit samotnou výbavu“).
          GoRoute(
            path: kGearRentalRoute,
            pageBuilder: (context, state) =>
                routerSwipeBackPage(state.pageKey, const GearOrderScreen(), context),
          ),
          // MotoGo24 Předplatné (5.0.5): nabídka, koupě, správa.
          GoRoute(
            path: kSubOfferRoute,
            pageBuilder: (context, state) =>
                routerSwipeBackPage(state.pageKey, const SubscriptionOfferScreen(), context),
          ),
          GoRoute(
            path: kSubCheckoutRoute,
            pageBuilder: (context, state) => routerSwipeBackPage(
                state.pageKey,
                SubscriptionCheckoutScreen(args: state.extra is SubCheckoutArgs ? state.extra as SubCheckoutArgs : null),
                context),
          ),
          GoRoute(
            path: kSubManageRoute,
            pageBuilder: (context, state) =>
                routerSwipeBackPage(state.pageKey, const SubscriptionManageScreen(), context),
          ),
          GoRoute(
            path: Routes.payment,
            builder: (context, state) => const PaymentScreen(),
          ),
          GoRoute(
            path: '/reservations/:id',
            builder: (context, state) =>
                ReservationDetailScreen(bookingId: state.pathParameters['id']!),
          ),
          GoRoute(
            path: '/reservations/:id/edit',
            builder: (context, state) =>
                ReservationEditScreen(bookingId: state.pathParameters['id']!),
          ),
          GoRoute(
            path: Routes.messages,
            // ?n=<admin_messages.id> z push notifikace → zprávu rozbalit a označit přečtenou
            builder: (context, state) => MessagesScreen(focusId: state.uri.queryParameters['n']),
          ),
          GoRoute(
            path: '/messages/:id',
            builder: (context, state) =>
                ThreadDetailScreen(threadId: state.pathParameters['id']!),
          ),
          GoRoute(
            path: Routes.invoices,
            builder: (context, state) => const FreshSeen(kind: FreshKind.invoices, child: InvoicesScreen()),
          ),
          GoRoute(
            path: Routes.contracts,
            builder: (context, state) => const FreshSeen(kind: FreshKind.contracts, child: ContractsScreen()),
          ),
          GoRoute(
            path: Routes.branchesInfo,
            builder: (context, state) => const BranchesInfoScreen(),
          ),
          GoRoute(
            path: '/pobocky/:index',
            builder: (context, state) => BranchDetailScreen(
                index: int.tryParse(state.pathParameters['index'] ?? '') ?? 0),
          ),
          GoRoute(
            path: '/shop/:id',
            builder: (context, state) =>
                ProductDetailScreen(productId: state.pathParameters['id']!),
          ),
          GoRoute(
            path: Routes.cart,
            builder: (context, state) => const CartScreen(),
          ),
          GoRoute(
            path: Routes.checkout,
            builder: (context, state) => const ShopCheckoutScreen(),
          ),
          GoRoute(
            path: Routes.voucher,
            builder: (context, state) => const VoucherScreen(),
          ),
          GoRoute(
            path: Routes.sos,
            builder: (context, state) => const SosReportScreen(),
          ),
          GoRoute(
            path: Routes.sosAccident,
            builder: (context, state) => const SosImmobileScreen(),
          ),
          GoRoute(
            path: Routes.sosBreakdown,
            builder: (context, state) => const SosBreakdownImmobileScreen(),
          ),
          GoRoute(
            path: Routes.sosTheft,
            builder: (context, state) => const SosTheftScreen(),
          ),
          GoRoute(
            path: Routes.sosService,
            builder: (context, state) => const SosServiceScreen(),
          ),
          GoRoute(
            path: Routes.sosReplacement,
            builder: (context, state) => const SosReplacementScreen(),
          ),
          GoRoute(
            path: Routes.sosPayment,
            builder: (context, state) => const PaymentScreen(),
          ),
          GoRoute(
            path: Routes.sosDone,
            builder: (context, state) => const SosDetailScreen(),
          ),
          GoRoute(
            path: Routes.aiAgent,
            builder: (context, state) => const AiAgentScreen(),
          ),
          GoRoute(
            path: Routes.permissions,
            builder: (context, state) => const PermissionsScreen(),
          ),
          GoRoute(
            path: Routes.loyalty,
            builder: (context, state) =>
                const V2Switch(v1: LoyaltyRanksScreen(), v2: LoyaltyScreenV2()),
          ),
          // PROHOZENO 2026-09-16 (zadání uživatele): tab v hlavním menu
          // otevírá MÍSTA jako primární obsah; seznam tras se přesunul na
          // /routes-list, tedy tam, kde byl dřív vstup do bodů zájmu.
          // Obě obrazovky jsou UVNITŘ shellu, takže si drží spodní lištu —
          // dřív byl katalog bodů zájmu mimo shell a lišta na něm mizela.
          GoRoute(
            path: Routes.routes,
            pageBuilder: (context, state) => routerTabPage(context, state, const AllPoisScreen(asTab: true)),
          ),
          GoRoute(
            path: Routes.routesList,
            pageBuilder: (context, state) =>
                routerSwipeBackPage(state.pageKey, const RoutesScreen(), context),
          ),
          GoRoute(
            path: Routes.placesMap,
            builder: (context, state) => const PlacesMapScreen(),
          ),
          GoRoute(
            path: Routes.routesMap,
            builder: (context, state) => const RoutesMapScreen(),
          ),
          GoRoute(
            path: '/routes/:id',
            builder: (context, state) =>
                RouteDetailScreen(
              routeId: state.pathParameters['id']!,
              // Sousedi pro listování swipem — seznam je posílá přes extra,
              // takže odpovídá tomu, co měl uživatel zrovna vyfiltrované.
              siblingIds:
                  state.extra is List<String> ? state.extra as List<String> : const [],
            ),
          ),
        ],
      ),
    ],
  );
});
