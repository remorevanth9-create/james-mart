import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Search, ShoppingBag, ArrowRight, Store, LogIn, LogOut, CheckCircle2, Compass } from 'lucide-react';
import { auth, signInCustomerOrOwner, signOutStore } from './firebase';
import {
  CATEGORY_IMAGES,
  CATEGORY_TO_IMAGE_KEY,
  HERO_IMAGE,
  isAdminAccount,
  PRODUCT_CATEGORIES,
  type CartItem,
  type CustomerProfile,
  type FulfillmentType,
  type MobileCustomerSession,
  type Order,
  type OrderStatusPublic,
  type Product,
  type StorePublicConfig,
} from './types';
import {
  placeCustomerOrder,
  saveCustomerProfile,
  seedStarterCatalog,
  subscribeActiveProducts,
  subscribeCustomerOrders,
  subscribeCustomerProfile,
  subscribeOrderStatusesByIds,
  subscribePublicStoreConfig,
} from './services/storeService';
import {
  addOrderIdToMobileSession,
  clearMobileSession,
  loadMobileSession,
  saveMobileSession,
} from './services/mobileSessionService';
import { starterCatalogAsProducts } from './data/starterCatalog';
import { productMatchesSearch } from './utils/smartSearch';
import { useProductImages } from './hooks/useProductImages';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ProductCard } from './components/ProductCard';
import { CartDrawer } from './components/CartDrawer';
import { CustomerAuthModal } from './components/CustomerAuthModal';
import { CustomerOrdersView } from './components/CustomerOrdersView';
import { OwnerDashboard } from './components/OwnerDashboard';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PrivacyPolicyView } from './components/PrivacyPolicyView';

type AppView = 'store' | 'orders' | 'owner' | 'privacy';

const ORDER_STATUS_SHORT: Record<Order['status'], string> = {
  pending_approval: 'Waiting for shop approval',
  approved: 'Approved by shop · Packing your order',
  ready_pickup: 'Ready — Please collect at the shop',
  out_for_delivery: 'Approved — Shop will deliver your order',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

function getInitialView(): AppView {
  if (typeof window === 'undefined') return 'store';
  const params = new URLSearchParams(window.location.search);
  const hash = window.location.hash.toLowerCase();
  if (
    hash === '#owner' ||
    hash === '#admin' ||
    params.get('owner') === '1' ||
    params.get('admin') === '1'
  ) {
    return 'owner';
  }
  if (hash === '#privacy') {
    return 'privacy';
  }
  if (hash === '#orders') {
    return 'orders';
  }
  return 'store';
}

function clearAdminRouteParams() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  url.searchParams.delete('owner');
  url.searchParams.delete('admin');
  if (url.hash.toLowerCase() === '#owner' || url.hash.toLowerCase() === '#admin') {
    url.hash = '';
  }
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

function StoreApp() {
  const [view, setView] = useState<AppView>(getInitialView);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [mobileSession, setMobileSession] = useState<MobileCustomerSession | null>(() =>
    loadMobileSession()
  );

  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoaded, setProductsLoaded] = useState(false);
  const [isSeedingCatalog, setIsSeedingCatalog] = useState(false);
  const [storeConfig, setStoreConfig] = useState<StorePublicConfig | null>(null);
  const [customerOrders, setCustomerOrders] = useState<Order[]>([]);
  const [mobileOrderStatuses, setMobileOrderStatuses] = useState<OrderStatusPublic[]>([]);

  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [customerProfile, setCustomerProfile] = useState<CustomerProfile | null>(null);
  const [orderPlacedBanner, setOrderPlacedBanner] = useState<string | null>(null);
  const [accessDeniedNotice, setAccessDeniedNotice] = useState<string | null>(null);
  const [adminLoginError, setAdminLoginError] = useState<string | null>(null);

  const isOwner = isAdminAccount(user);
  const isCustomerLoggedIn = Boolean(user || mobileSession);
  const sampleProducts = useMemo(() => starterCatalogAsProducts(), []);
  const isShowingSamplePreview = productsLoaded && products.length === 0;
  const displayProducts = isShowingSamplePreview ? sampleProducts : products;
  const { images: customProductImages } = useProductImages(displayProducts);

  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash.toLowerCase();
      if (hash === '#owner' || hash === '#admin') {
        if (user && !isAdminAccount(user)) {
          clearAdminRouteParams();
          setAccessDeniedNotice(
            'Access denied. The Admin Dashboard is restricted to the authorized store administrator.'
          );
          setView('store');
        } else {
          setAdminLoginError(null);
          setView('owner');
        }
      } else if (hash === '#privacy') {
        setView('privacy');
      } else if (hash === '#orders') {
        setView('orders');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [user]);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    const unsubProducts = subscribeActiveProducts((items) => {
      setProducts(items);
      setProductsLoaded(true);
    });
    const unsubConfig = subscribePublicStoreConfig(setStoreConfig);
    return () => {
      unsubProducts();
      unsubConfig();
    };
  }, []);

  // Prevent non-owner users from ever viewing the owner dashboard
  useEffect(() => {
    if (authReady && view === 'owner' && user && !isOwner) {
      clearAdminRouteParams();
      setAccessDeniedNotice(
        'Access denied. The Admin Dashboard is restricted to the authorized store administrator.'
      );
      setView('store');
    }
  }, [authReady, view, user, isOwner]);

  // Automatically publish the 24-item Kiranam catalog to Firestore when the owner signs in and the shop is empty
  useEffect(() => {
    if (!isOwner || !productsLoaded || products.length > 0 || isSeedingCatalog) {
      return;
    }
    setIsSeedingCatalog(true);
    void seedStarterCatalog().finally(() => setIsSeedingCatalog(false));
  }, [isOwner, productsLoaded, products.length, isSeedingCatalog]);

  useEffect(() => {
    if (!authReady || !user) {
      setCustomerOrders([]);
      setCustomerProfile(null);
      return;
    }
    const unsubOrders = subscribeCustomerOrders(user.uid, setCustomerOrders);
    const unsubProfile = subscribeCustomerProfile(user.uid, setCustomerProfile);
    return () => {
      unsubOrders();
      unsubProfile();
    };
  }, [authReady, user]);

  const mobileOrderIdsKey = mobileSession?.orderIds.join(',') ?? '';
  useEffect(() => {
    if (user || !mobileOrderIdsKey) {
      setMobileOrderStatuses([]);
      return;
    }
    const ids = mobileOrderIdsKey.split(',').filter(Boolean);
    const unsubStatuses = subscribeOrderStatusesByIds(ids, setMobileOrderStatuses);
    return () => unsubStatuses();
  }, [user, mobileOrderIdsKey]);

  // Keep cart synced with live backend product stock and prices
  const syncedCart = useMemo(() => {
    return cart
      .map((item) => {
        const live = displayProducts.find((p) => p.id === item.product.id);
        if (!live || live.stock <= 0) return null;
        return {
          product: live,
          quantity: Math.min(item.quantity, live.stock),
        };
      })
      .filter((x): x is CartItem => x !== null);
  }, [cart, displayProducts]);

  const cartQtyMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of syncedCart) {
      map[item.product.id] = item.quantity;
    }
    return map;
  }, [syncedCart]);

  const totalCartItems = syncedCart.reduce((sum, i) => sum + i.quantity, 0);
  const totalCartAmount = syncedCart.reduce((sum, i) => sum + i.product.price * i.quantity, 0);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { All: displayProducts.length };
    for (const p of displayProducts) {
      counts[p.category] = (counts[p.category] ?? 0) + 1;
    }
    return counts;
  }, [displayProducts]);

  const filteredProducts = useMemo(() => {
    return displayProducts.filter((p) => {
      const catMatch = selectedCategory === 'All' || p.category === selectedCategory;
      if (!catMatch) return false;
      return productMatchesSearch(p, searchQuery);
    });
  }, [displayProducts, selectedCategory, searchQuery]);

  const visibleOrders = user ? customerOrders : mobileOrderStatuses;
  const activeCustomerOrder = visibleOrders.find(
    (o) =>
      o.status === 'pending_approval' ||
      o.status === 'approved' ||
      o.status === 'ready_pickup' ||
      o.status === 'out_for_delivery'
  );

  const isShopOpen = storeConfig ? storeConfig.isShopOpen : true;
  const shopName = storeConfig?.storeName || 'FreshBasket';

  const handleAddToCart = (product: Product) => {
    if (product.stock <= 0 || !isShopOpen) return;
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stock) return prev;
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, product, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const handleIncrement = (productId: string) => {
    setCart((prev) =>
      prev.map((i) => {
        if (i.product.id !== productId) return i;
        const live = displayProducts.find((p) => p.id === productId) ?? i.product;
        if (i.quantity >= live.stock) return i;
        return { ...i, product: live, quantity: i.quantity + 1 };
      })
    );
  };

  const handleDecrement = (productId: string) => {
    setCart((prev) =>
      prev
        .map((i) => (i.product.id === productId ? { ...i, quantity: i.quantity - 1 } : i))
        .filter((i) => i.quantity > 0)
    );
  };

  const handlePlaceOrder = async (payload: {
    customerName: string;
    customerPhone: string;
    fulfillmentType: FulfillmentType;
    deliveryAddress: string;
    notes: string;
  }) => {
    if (!user && !mobileSession) {
      throw new Error('Please login with your mobile number first.');
    }
    if (products.length === 0) {
      if (isAdminAccount(user)) {
        await seedStarterCatalog();
      } else {
        throw new Error(
          'The shop inventory is still in preview mode. Please sign in with the shop owner account once to publish the live catalog.'
        );
      }
    }
    const res = await placeCustomerOrder({
      user,
      mobileCustomerUid: user ? undefined : mobileSession?.uid,
      cart: syncedCart,
      ...payload,
    });
    if (user) {
      if (payload.deliveryAddress || customerProfile?.address) {
        try {
          await saveCustomerProfile({
            uid: user.uid,
            name: payload.customerName,
            phone: payload.customerPhone,
            address: payload.deliveryAddress || customerProfile?.address || 'Shop Pickup Customer',
            shopOrLandmark: customerProfile?.shopOrLandmark,
          });
        } catch {
          // Non-blocking profile save
        }
      }
    } else if (mobileSession) {
      saveMobileSession({
        name: payload.customerName,
        phone: payload.customerPhone,
        address: payload.deliveryAddress || mobileSession.address || 'Shop Pickup Customer',
        shopOrLandmark: mobileSession.shopOrLandmark,
      });
      const updated = addOrderIdToMobileSession(res.orderId);
      if (updated) {
        setMobileSession(updated);
      }
    }
    setCart([]);
    setIsCartOpen(false);
    setOrderPlacedBanner(
      `Order ${res.orderNumber} placed! Waiting for shop owner approval.`
    );
    setView('orders');
  };

  const handleMobileLogin = (session: MobileCustomerSession) => {
    setMobileSession(session);
  };

  const handleSignIn = async () => {
    setAccessDeniedNotice(null);
    setAdminLoginError(null);
    await signInCustomerOrOwner();
  };

  const handleAdminSignIn = async () => {
    setAdminLoginError(null);
    setAccessDeniedNotice(null);
    const signedInUser = await signInCustomerOrOwner();
    if (!isAdminAccount(signedInUser)) {
      await signOutStore();
      setAdminLoginError(
        'Access denied. Only the authorized admin account can sign in to the Admin Dashboard.'
      );
      return;
    }
    setView('owner');
  };

  const handleSignOut = async () => {
    if (user) {
      await signOutStore();
    }
    clearMobileSession();
    setMobileSession(null);
    setAdminLoginError(null);
    if (view === 'owner') {
      clearAdminRouteParams();
      setView('store');
    }
  };

  const scrollToSection = (id: string) => {
    setView('store');
    setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
    }, 50);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAF8] text-[#11181C]">
      {/* Top Bar Contract: 3 Zones separated by gap-8 */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#E5E7E1]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            type="button"
            onClick={() => setView('store')}
            className="text-xl font-extrabold tracking-tight text-[#11181C] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {shopName}
          </button>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="flex items-center gap-3 sm:gap-6 text-sm font-medium text-[#4B5563]">
            <button
              type="button"
              onClick={() => scrollToSection('shop-shelves')}
              className={`hidden md:inline-block hover:text-[#11181C] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'store' ? 'text-[#11181C] font-semibold' : ''
              }`}
            >
              Groceries
            </button>
            <button
              type="button"
              onClick={() => setView('orders')}
              className={`hover:text-[#11181C] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'orders' ? 'text-[#11181C] font-semibold' : ''
              }`}
            >
              My Orders{visibleOrders.length > 0 ? ` (${visibleOrders.length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('how-it-works')}
              className="hidden md:inline-block hover:text-[#11181C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              How It Works
            </button>
            {isOwner ? (
              <button
                type="button"
                onClick={() => setView('owner')}
                className={`inline-block hover:text-[#0C831F] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  view === 'owner' ? 'text-[#0C831F] font-semibold' : ''
                }`}
              >
                Admin
              </button>
            ) : null}
            {isCustomerLoggedIn ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 hover:text-[#B91C1C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title={`Signed in as ${
                  customerProfile?.name ||
                  user?.phoneNumber ||
                  user?.email ||
                  mobileSession?.name ||
                  mobileSession?.phone ||
                  'Account'
                }`}
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 hover:text-[#0C831F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Login</span>
              </button>
            )}
          </nav>

          {/* Zone 3: Install App (when eligible) + Primary Basket Action */}
          <div className="shrink-0 flex items-center gap-2">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-[#0C831F] rounded-lg hover:bg-[#096B19] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="tabular-nums">
                {totalCartItems > 0
                  ? `Basket · ${totalCartItems} · ₹${totalCartAmount.toFixed(0)}`
                  : 'Basket'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {accessDeniedNotice ? (
          <div className="bg-[#FEF2F2] border-b border-[#FECACA]">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-[#991B1B]">
              <span className="font-semibold">{accessDeniedNotice}</span>
              <button
                type="button"
                onClick={() => setAccessDeniedNotice(null)}
                className="text-xs font-semibold underline cursor-pointer whitespace-nowrap"
              >
                Dismiss
              </button>
            </div>
          </div>
        ) : null}

        {view === 'privacy' ? (
          <PrivacyPolicyView
            storeConfig={storeConfig}
            hasLocalData={isCustomerLoggedIn}
            onClearLocalData={handleSignOut}
            onBackToStore={() => {
              if (window.location.hash.toLowerCase() === '#privacy') {
                window.history.replaceState(null, '', window.location.pathname + window.location.search);
              }
              setView('store');
            }}
          />
        ) : view === 'owner' ? (
          <OwnerDashboard
            user={user}
            storeConfig={storeConfig}
            onSignIn={handleAdminSignIn}
            authError={adminLoginError}
            onBackToStore={() => {
              clearAdminRouteParams();
              setAdminLoginError(null);
              setView('store');
            }}
          />
        ) : view === 'orders' ? (
          <div>
            {orderPlacedBanner ? (
              <div className="bg-[#F0F9F1] border-b border-[#BBF7D0]">
                <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3 text-sm text-[#0C831F]">
                  <span className="font-semibold">{orderPlacedBanner}</span>
                  <button
                    type="button"
                    onClick={() => setOrderPlacedBanner(null)}
                    className="text-xs underline cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ) : null}
            <CustomerOrdersView
              user={user}
              mobileSession={mobileSession}
              orders={customerOrders}
              mobileOrderStatuses={mobileOrderStatuses}
              storeConfig={storeConfig}
              onOpenAuth={() => setIsAuthModalOpen(true)}
              onBrowseShop={() => setView('store')}
            />
          </div>
        ) : (
          <>
            {/* Live Order Status Strip for Customers with an Active Order */}
            {activeCustomerOrder ? (
              <div className="bg-[#F8CB46] border-b border-[#E5B832]">
                <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-[#11181C]">
                  <div className="flex items-center gap-2">
                    <Store className="w-4 h-4 shrink-0" />
                    <span className="font-bold font-mono tabular-nums">
                      {activeCustomerOrder.orderNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold">
                      {ORDER_STATUS_SHORT[activeCustomerOrder.status]}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setView('orders')}
                    className="inline-flex items-center gap-1 font-bold underline cursor-pointer whitespace-nowrap"
                  >
                    <span>Track Live Order</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : null}

            {/* Storefront Hero */}
            <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-4">
              <div className="rounded-2xl overflow-hidden border border-[#14532D] bg-[#0B3B1E] text-white grid grid-cols-1 lg:grid-cols-12 items-stretch shadow-sm">
                <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center space-y-5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#D1FAE5]">
                    <span className={isShopOpen ? 'text-[#F8CB46] font-bold' : 'text-[#FCA5A5] font-bold'}>
                      {isShopOpen ? 'Shop Open Now' : 'Currently Closed'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{storeConfig?.storeHours || '7:00 AM – 10:30 PM Daily'}</span>
                    <span aria-hidden="true">·</span>
                    <span>Pickup or Local Delivery</span>
                  </div>

                  <h1
                    className="font-extrabold tracking-tight leading-[1.12] text-white"
                    style={{
                      fontSize: 'clamp(1.85rem, 3.4vw, 2.85rem)',
                      textWrap: 'balance',
                    }}
                  >
                    Fresh daily groceries from{' '}
                    <span className="text-[#F8CB46]">our shop</span>, packed as you order.
                  </h1>

                  <p className="text-sm sm:text-base text-[#E2EFE6] max-w-xl leading-relaxed">
                    Check live shelf stock in real time, book in seconds, and follow live shop approval when your items are ready for pickup or delivery.
                  </p>

                  {/* Search Input + Quick Multilingual Try Chips */}
                  <div className="pt-1 space-y-2.5">
                    <div className="flex flex-col sm:flex-row gap-3">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search rice, milk, karam, pasupu, pappu, కారం..."
                          className="w-full pl-10 pr-4 py-3 text-sm text-[#11181C] bg-white border border-white/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F8CB46]"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setView('orders')}
                        className="px-5 py-3 text-sm font-bold text-[#11181C] bg-[#F8CB46] rounded-xl hover:bg-[#FACC15] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Track My Orders
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#D1FAE5]">
                      <span>Try searching:</span>
                      {[
                        { label: 'Karam / కారం', q: 'karam' },
                        { label: 'Pappu / Dal', q: 'pappu' },
                        { label: 'Rice / Biyyam', q: 'rice' },
                        { label: 'Milk', q: 'milk' },
                        { label: 'Brown Eggs', q: 'eggs' },
                      ].map((chip) => (
                        <button
                          key={chip.q}
                          type="button"
                          onClick={() => {
                            setSelectedCategory('All');
                            setSearchQuery(chip.q);
                            document.getElementById('shop-shelves')?.scrollIntoView({ behavior: 'smooth' });
                          }}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-5 bg-[#082B15] min-h-[240px] lg:min-h-[340px]">
                  <img
                    src={HERO_IMAGE}
                    alt="Fresh grocery basket with organic vegetables, milk, apples, and sourdough bread"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </section>

            {/* Full-Width New Customer Quick-Start Guide Strip */}
            <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-6">
              <div className="bg-white border border-[#E4E9DF] rounded-2xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#EAF8EC] text-[#0C831F] flex items-center justify-center shrink-0">
                    <Compass className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-[#0C831F]">New here? Quick Guide</p>
                    <p className="text-xs text-[#4B5563] mt-0.5">3 simple steps to order groceries from our shop</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => scrollToSection('shop-shelves')}
                  className="text-left p-3 rounded-xl bg-[#FAFBF7] hover:bg-[#F0F9F1] border border-[#E4E9DF] transition-colors cursor-pointer"
                >
                  <p className="text-xs font-bold text-[#11181C]">01. Add Items</p>
                  <p className="text-[11px] text-[#4B5563] mt-0.5">
                    Pick fresh items below — live stock updates every second.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => (isCustomerLoggedIn ? setIsCartOpen(true) : setIsAuthModalOpen(true))}
                  className="text-left p-3 rounded-xl bg-[#FAFBF7] hover:bg-[#F0F9F1] border border-[#E4E9DF] transition-colors cursor-pointer"
                >
                  <p className="text-xs font-bold text-[#11181C] flex items-center gap-1.5">
                    <span>{isCustomerLoggedIn ? '02. Book Basket' : '02. Enter Mobile & Address'}</span>
                    {isCustomerLoggedIn ? <CheckCircle2 className="w-3.5 h-3.5 text-[#0C831F]" /> : null}
                  </p>
                  <p className="text-[11px] text-[#4B5563] mt-0.5">
                    {isCustomerLoggedIn
                      ? 'Open your basket and choose Shop Pickup or Door Delivery.'
                      : 'Login with mobile number (no OTP) and save your address.'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setView('orders')}
                  className="text-left p-3 rounded-xl bg-[#FAFBF7] hover:bg-[#F0F9F1] border border-[#E4E9DF] transition-colors cursor-pointer"
                >
                  <p className="text-xs font-bold text-[#11181C]">03. Track Shop Approval</p>
                  <p className="text-[11px] text-[#4B5563] mt-0.5">
                    See live when ready at counter or out for delivery.
                  </p>
                </button>
              </div>
            </section>

            {/* Visual Category Explorer + Product Grid */}
            <section id="shop-shelves" className="max-w-6xl mx-auto px-4 sm:px-6 py-2 space-y-6">
              <div className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-[#11181C]">
                      Shop by Category
                    </h2>
                    <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                      Showing {filteredProducts.length} available{' '}
                      {filteredProducts.length === 1 ? 'item' : 'items'}
                      {selectedCategory !== 'All' ? ` in ${selectedCategory}` : ''}
                    </p>
                  </div>
                  {(selectedCategory !== 'All' || searchQuery) ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategory('All');
                        setSearchQuery('');
                      }}
                      className="text-xs font-semibold text-[#0C831F] hover:underline cursor-pointer"
                    >
                      Show all categories
                    </button>
                  ) : null}
                </div>

                {/* Illustrated Interactive Category Tiles */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('All')}
                    className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-all duration-150 cursor-pointer ${
                      selectedCategory === 'All'
                        ? 'bg-[#EAF8EC] border-[#0C831F] text-[#11181C] shadow-xs'
                        : 'bg-white border-[#E4E9DF] text-[#374151] hover:border-[#0C831F]/40'
                    }`}
                  >
                    <img
                      src={HERO_IMAGE}
                      alt="All groceries"
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-lg object-cover shrink-0 bg-[#F3F5F0]"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold leading-tight truncate">All Items</p>
                      <p className="text-[11px] text-[#64748B] tabular-nums mt-0.5">
                        {categoryCounts['All'] ?? 0} items
                      </p>
                    </div>
                  </button>

                  {PRODUCT_CATEGORIES.map((cat) => {
                    const isSelected = selectedCategory === cat;
                    const imgSrc = CATEGORY_IMAGES[CATEGORY_TO_IMAGE_KEY[cat]];
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-all duration-150 cursor-pointer ${
                          isSelected
                            ? 'bg-[#EAF8EC] border-[#0C831F] text-[#11181C] shadow-xs'
                            : 'bg-white border-[#E4E9DF] text-[#374151] hover:border-[#0C831F]/40'
                        }`}
                      >
                        <img
                          src={imgSrc}
                          alt={cat}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-lg object-cover shrink-0 bg-[#F3F5F0]"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold leading-tight line-clamp-2">{cat}</p>
                          <p className="text-[11px] text-[#64748B] tabular-nums mt-0.5">
                            {categoryCounts[cat] ?? 0} items
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {!productsLoaded ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="bg-white border border-[#E5E7E1] rounded-xl h-72 animate-pulse"
                    />
                  ))}
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="bg-white border border-[#E5E7E1] rounded-2xl p-10 text-center space-y-3">
                  <p className="text-base font-semibold text-[#11181C]">
                    No groceries match your search
                  </p>
                  <p className="text-sm text-[#6B7280]">
                    Try clearing your search or switching categories.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('All');
                    }}
                    className="mt-2 px-4 py-2 text-xs font-semibold text-[#0C831F] bg-[#F0F9F1] rounded-lg cursor-pointer"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {filteredProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      customImageSrc={customProductImages[product.id]}
                      cartQuantity={cartQtyMap[product.id] ?? 0}
                      onAdd={handleAddToCart}
                      onIncrement={(p) => handleIncrement(p.id)}
                      onDecrement={(p) => handleDecrement(p.id)}
                      isShopOpen={isShopOpen}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* How It Works Section */}
            <section id="how-it-works" className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
              <div className="bg-white border border-[#E5E7E1] rounded-2xl p-6 sm:p-8">
                <h2 className="text-lg font-bold text-[#11181C]">How Ordering Works</h2>
                <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-6 divide-y md:divide-y-0 md:divide-x divide-[#F0F1EC]">
                  <div className="pt-4 md:pt-0 md:pr-6">
                    <p className="text-xs font-mono font-semibold text-[#0C831F]">01</p>
                    <h3 className="mt-1 text-base font-semibold text-[#11181C]">
                      Pick groceries & book
                    </h3>
                    <p className="mt-1 text-sm text-[#4B5563] leading-relaxed">
                      Every item shows real-time shop stock. Add what you need, choose shop pickup or home delivery, and place your order.
                    </p>
                  </div>
                  <div className="pt-4 md:pt-0 md:px-6">
                    <p className="text-xs font-mono font-semibold text-[#0C831F]">02</p>
                    <h3 className="mt-1 text-base font-semibold text-[#11181C]">
                      Shopkeeper confirms
                    </h3>
                    <p className="mt-1 text-sm text-[#4B5563] leading-relaxed">
                      Stock reserves immediately. Our shopkeeper reviews your order and marks it Approved & Packing.
                    </p>
                  </div>
                  <div className="pt-4 md:pt-0 md:pl-6">
                    <p className="text-xs font-mono font-semibold text-[#0C831F]">03</p>
                    <h3 className="mt-1 text-base font-semibold text-[#11181C]">
                      Collect or receive delivery
                    </h3>
                    <p className="mt-1 text-sm text-[#4B5563] leading-relaxed">
                      See live status on your My Orders screen when it&apos;s ready to collect at the counter or on the way to your home.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Mobile Bottom Cart Bar (Respects <= 15% mobile viewport height) */}
      {view === 'store' && totalCartItems > 0 && !isCartOpen ? (
        <div className="md:hidden sticky bottom-3 z-30 px-4">
          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            className="w-full py-3 px-4 bg-[#0C831F] text-white rounded-xl shadow-lg flex items-center justify-between text-sm font-bold cursor-pointer"
          >
            <span className="tabular-nums">
              {totalCartItems} {totalCartItems === 1 ? 'item' : 'items'} · ₹{totalCartAmount.toFixed(0)}
            </span>
            <span className="inline-flex items-center gap-1">
              View Basket <ArrowRight className="w-4 h-4" />
            </span>
          </button>
        </div>
      ) : null}

      {/* Clean Footer */}
      <footer className="border-t border-[#E5E7E1] bg-white mt-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[#6B7280]">
          <div className="space-y-1">
            <p className="font-semibold text-[#11181C]">{shopName}</p>
            <p>
              {storeConfig?.pickupAddress || 'Shop 14, Main Market Lane, Ground Floor'} ·{' '}
              {storeConfig?.storeHours || '7:00 AM – 10:30 PM Daily'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setView('orders')}
              className="hover:text-[#11181C] cursor-pointer"
            >
              My Orders
            </button>
            <button
              type="button"
              onClick={() => {
                window.location.hash = '#privacy';
                setView('privacy');
              }}
              className="hover:text-[#11181C] cursor-pointer"
            >
              Privacy Policy
            </button>
            {isCustomerLoggedIn ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="hover:text-[#11181C] cursor-pointer"
              >
                Logout ({customerProfile?.name || user?.phoneNumber || user?.email || mobileSession?.phone})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsAuthModalOpen(true)}
                className="hover:text-[#11181C] cursor-pointer"
              >
                Login
              </button>
            )}
          </div>
        </div>
      </footer>

      <OfflineIndicator />

      {/* Cart & Checkout Drawer */}
      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        cart={syncedCart}
        onIncrement={handleIncrement}
        onDecrement={handleDecrement}
        onClearCart={() => setCart([])}
        user={user}
        mobileSession={mobileSession}
        customerProfile={customerProfile}
        onOpenAuth={() => setIsAuthModalOpen(true)}
        storeConfig={storeConfig}
        onPlaceOrder={handlePlaceOrder}
      />

      {/* Customer Login Modal */}
      <CustomerAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        existingMobileSession={mobileSession}
        onMobileLogin={handleMobileLogin}
        onGoogleSignIn={handleSignIn}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreApp />
    </ErrorBoundary>
  );
}
