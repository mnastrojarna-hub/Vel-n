import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import '../../core/router.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/widgets/net_image.dart';
import 'shop_models.dart';
import 'shop_provider.dart';
import '../../core/currency.dart';
import '../../core/widgets/state_views.dart';
import '../../core/v2/widgets/mg_v1_pass.dart';
import '../../core/v2/flag/v2_scope.dart';
import 'v2/shop_view_v2.dart';
import '../subscription/subscription_home_entry.dart';

/// Shop product grid — mirrors s-merch from templates-shop.js.
class ShopScreen extends ConsumerWidget {
  const ShopScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final productsAsync = ref.watch(productsProvider);
    final cart = ref.watch(cartProvider);
    final cartCount = cart.fold<int>(0, (sum, item) => sum + item.qty);

    // v2 (PS-08): same provider, cart count and routes.
    if (MgV2.on(context)) {
      return ShopViewV2(
        products: productsAsync,
        cartCount: cartCount,
        onBack: () => context.backOr(Routes.profile),
        onCart: () => context.push(Routes.cart),
        onVoucher: () => context.push(Routes.voucher),
        onProduct: (p) => context.push('/shop/${p.id}'),
        onRetry: () => ref.invalidate(productsProvider),
      );
    }

    return Scaffold(
      backgroundColor: MotoGoColors.bg,
      body: CustomScrollView(
        slivers: [
          // Solid dark header under the status bar → light icons in v2
          // (scrolled away → the shell's light base again).
          SliverToBoxAdapter(
            child: mgV1StatusBar(context, dark: true, child: Container(
              padding: EdgeInsets.fromLTRB(20, MediaQuery.of(context).padding.top + 16, 20, 16),
              decoration: const BoxDecoration(
                color: MotoGoColors.dark,
                borderRadius: BorderRadius.vertical(bottom: Radius.circular(24)),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  // Viditelná šipka zpět (obchod se otevírá z menu, push
                  // notifikace i z poděkování po platbě — často bez historie).
                  MgBackArrow(onTap: () => context.backOr(Routes.profile)),
                  const SizedBox(width: 6),
                  Expanded(child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(children: [
                        ClipRRect(
                          borderRadius: BorderRadius.circular(8),
                          child: Image.asset('assets/logo.webp', width: 28, height: 28, fit: BoxFit.cover,
                            errorBuilder: (_, __, ___) => Container(width: 28, height: 28, decoration: BoxDecoration(color: MotoGoColors.green, borderRadius: BorderRadius.circular(8)), child: const Icon(Icons.motorcycle, size: 16, color: Colors.black))),
                        ),
                        const SizedBox(width: 8),
                        Text(t(context).tr('shopTitle'), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: Colors.white)),
                      ]),
                      Text(t(context).tr('shopSubtitle'), style: const TextStyle(fontSize: 12, color: Colors.white54)),
                    ],
                  )),
                  // Cart badge
                  GestureDetector(
                    onTap: () => context.push(Routes.cart),
                    child: Stack(
                      children: [
                        Container(
                          width: 40, height: 40,
                          decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(12)),
                          child: const Center(child: Text('🛒', style: TextStyle(fontSize: 20))),
                        ),
                        if (cartCount > 0)
                          Positioned(
                            right: 0, top: 0,
                            child: Container(
                              width: 18, height: 18,
                              decoration: const BoxDecoration(color: MotoGoColors.green, shape: BoxShape.circle),
                              child: Center(child: Text('$cartCount', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: Colors.black))),
                            ),
                          ),
                      ],
                    ),
                  ),
                ],
              ),
            )),
          ),

          // MotoGo24 Předplatné (5.0.5) — nahoře, jen když je vstup povolený.
          const SliverToBoxAdapter(child: SubHomeEntry()),
          // Voucher banner — prominent card
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
              child: GestureDetector(
                onTap: () => context.push(Routes.voucher),
                child: Container(
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      colors: [MotoGoColors.dark, Color(0xFF2D4A35)],
                      begin: Alignment.topLeft, end: Alignment.bottomRight,
                    ),
                    borderRadius: BorderRadius.circular(MotoGoTheme.radiusLg),
                    boxShadow: [BoxShadow(color: MotoGoColors.dark.withValues(alpha: 0.4), blurRadius: 20, offset: const Offset(0, 8))],
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      // Voucher image from web (motogo24.cz)
                      ClipRRect(
                        borderRadius: const BorderRadius.vertical(top: Radius.circular(MotoGoTheme.radiusLg)),
                        child: Image.asset(
                          'assets/darkovy-poukaz.webp',
                          fit: BoxFit.cover,
                        ),
                      ),
                      // Info row
                      Padding(
                        padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
                        child: Row(
                          children: [
                            Expanded(child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(t(context).tr('voucherDesc'), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Colors.white70)),
                                const SizedBox(height: 2),
                                Text(t(context).tr('voucherType'), style: TextStyle(fontSize: 11, color: Colors.white.withValues(alpha: 0.4))),
                              ],
                            )),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                              decoration: BoxDecoration(color: MotoGoColors.green, borderRadius: BorderRadius.circular(50)),
                              child: Row(mainAxisSize: MainAxisSize.min, children: [
                                const Icon(Icons.card_giftcard, size: 14, color: Colors.black),
                                const SizedBox(width: 6),
                                Text(t(context).tr('buyVoucher'), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Colors.black)),
                              ]),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),

          // Products grid
          productsAsync.when(
            data: (products) => products.isEmpty
                ? SliverFillRemaining(
                    child: Center(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Text('🛍️', style: TextStyle(fontSize: 36)),
                          const SizedBox(height: 12),
                          Text(t(context).tr('shopEmpty'), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: MotoGoColors.g400)),
                        ],
                      ),
                    ),
                  )
                : SliverPadding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 100),
                    sliver: SliverGrid(
                      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: 2, mainAxisSpacing: 12, crossAxisSpacing: 12, childAspectRatio: 0.82,
                      ),
                      delegate: SliverChildBuilderDelegate(
                        (context, i) => _ProductCard(
                          product: products[i],
                          onTap: () => context.push('/shop/${products[i].id}'),
                        ),
                        childCount: products.length,
                      ),
                    ),
                  ),
            loading: () => const SliverFillRemaining(child: Center(child: CircularProgressIndicator(color: MotoGoColors.green))),
            error: (_, __) => SliverFillRemaining(
              child: Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Text('⚠️', style: TextStyle(fontSize: 36)),
                    const SizedBox(height: 12),
                    Text(t(context).tr('loadingError'), style: const TextStyle(color: MotoGoColors.red)),
                    const SizedBox(height: 16),
                    OutlinedButton.icon(
                      onPressed: () => ref.invalidate(productsProvider),
                      icon: const Icon(Icons.refresh, size: 16),
                      label: Text(t(context).tr('retry')),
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

class _ProductCard extends StatelessWidget {
  final Product product;
  final VoidCallback onTap;
  const _ProductCard({required this.product, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(MotoGoTheme.radiusLg),
          boxShadow: [BoxShadow(color: MotoGoColors.black.withValues(alpha: 0.08), blurRadius: 16)],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(
              child: ClipRRect(
                borderRadius: const BorderRadius.vertical(top: Radius.circular(MotoGoTheme.radiusLg)),
                child: MgImage(
                  product.displayImage, thumbWidth: 500, fit: BoxFit.cover,
                  error: Container(color: MotoGoColors.g200, child: const Center(child: Text('🛍️', style: TextStyle(fontSize: 32)))),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(product.nameFor(t(context).lang), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: MotoGoColors.black), maxLines: 2, overflow: TextOverflow.ellipsis),
                  const SizedBox(height: 4),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('${Money.czk(product.price)}', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w900, color: MotoGoColors.greenDarker)),
                      if (!product.inStock)
                        Text(t(context).tr('soldOut'), style: const TextStyle(fontSize: 9, fontWeight: FontWeight.w700, color: MotoGoColors.red)),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
