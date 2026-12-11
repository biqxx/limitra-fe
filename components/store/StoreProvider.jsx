'use client';
/* LIMITRA store — global cart/wishlist/theme/etc state, ported from legacy/store.jsx.
   Routing changes from a hash router to next/navigation; everything else is unchanged. */
import { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { naira, byId, REAL_IMG, slugify, setCategories, setSubcats, setProducts, unitPriceOf } from '@/lib/data';
import { applyStoredVariants } from '@/lib/variantsStore';
import { groupsFromFlatVariants, stockMapFromFlatVariants, imageMapFromFlatVariants } from '@/lib/variants';
import { routeFor, parseRoute } from '@/lib/routes';
import { getToken, clearTokens, getStoredUser } from '@/lib/auth';
import { authApi, profileApi, cartApi, cartItemsApi, favoritesApi, categoriesApi, productsApi, addressesApi, walletApi, referralsApi, publicSettingsApi, analyticsApi, savedCardsApi, myMicrostoreApi, myCelebrityStoreApi } from '@/lib/api/endpoints';
import { hasAnyAdminAccess } from '@/lib/auth/permissions';
import { hasAnalyticsConsent } from '@/components/ui/CookieConsent';
import { messageFrom } from '@/lib/api/errors';

// cosmetic placeholder tints, cycled per category — the backend has no color/theme
// field for a category, this just keeps empty-image product cards visually varied.
const CAT_TINTS = [
  ['rgba(4,56,182,.12)', 'rgba(4,56,182,.04)'],
  ['rgba(246,114,8,.14)', 'rgba(246,114,8,.05)'],
  ['rgba(16,122,69,.12)', 'rgba(16,122,69,.04)'],
  ['rgba(142,85,230,.12)', 'rgba(142,85,230,.04)'],
  ['rgba(229,72,77,.12)', 'rgba(229,72,77,.04)'],
  ['rgba(201,137,10,.12)', 'rgba(201,137,10,.04)'],
];

const StoreCtx = createContext(null);
export const useStore = () => useContext(StoreCtx);

const CATALOG_TTL_MS = 60 * 1000;
const CATALOG_CACHE_KEY = 'lim_catalog_cache_v4';
let _catalogFetchedAt = 0;
let _catalogPromise = null;

function needsCatalogOnRoute(pathname) {
  if (!pathname) return false;
  if (pathname === '/' || pathname.startsWith('/admin')) return true;
  return ['/shop', '/search', '/checkout', '/deals', '/category', '/product', '/cart', '/wishlist', '/channels', '/microstore', '/celebrity-store', '/store'].some(
    prefix => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function defaultVariantFor(product) {
  const list = Array.isArray(product?.rawVariants)
    ? product.rawVariants
    : Array.isArray(product?.variants)
      ? product.variants
      : [];
  if (!list.length) return null;
  return list.find(v => (v.status ?? 'active') === 'active' && (v.stock ?? 1) > 0) || list[0];
}

export function StoreProvider({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const route = useMemo(() => parseRoute(pathname), [pathname]);

  const [theme, setTheme] = useState('light');
  /* guest cart/wishlist — localStorage-backed. Once signed in, the backend cart
     (remoteCart/favorites below) takes over as the source of truth instead;
     the backend has no guest/anonymous cart support (its routes require auth). */
  const [localCart, setLocalCart] = useState([]);
  const localCartRef = useRef(localCart);
  const [localWish, setLocalWish] = useState([]);
  const localWishRef = useRef(localWish);
  const [remoteCart, setRemoteCart] = useState(null); // raw cartApi cart object, signed-in users only
  const remoteCartRef = useRef(remoteCart);
  const [favorites, setFavorites] = useState([]); // [{id, product_id, ...}], signed-in users only
  const favoritesRef = useRef(favorites);
  const [addresses, setAddresses] = useState([]);
  const [savedCards, setCards] = useState(null);
  useEffect(() => {
    localCartRef.current = localCart;
    localWishRef.current = localWish;
    remoteCartRef.current = remoteCart;
    favoritesRef.current = favorites;
  }, [localCart, localWish, remoteCart, favorites]);
  const [toasts, setToasts] = useState([]);
  const [query, setQuery] = useState('');
  const [searchHistory, setSearchHistory] = useState([]);
  const [referral, setReferral] = useState({ code: null, credit: 0, referrals: [] });
  const [rewards, setRewards] = useState([]);
  const [promo, setPromo] = useState(null); // applied promo code (in-memory: never auto-applies on reload)
  const [spinUsed, setSpinUsed] = useState(false);
  const [user, setUser] = useState(null);
  const cards = savedCards?.userId === user?.id ? savedCards?.items ?? [] : [];
  const isAuthenticated = !!user;
  const [authLoading, setAuthLoading] = useState(true);
  // Flips true as soon as we know *who* is signed in (right after authApi.me()
  // + profileApi.get()) — well before authLoading, which also waits on the
  // slower secondary bootstrap below (cart, addresses, wallet, referral,
  // hasMicrostore/hasCelebrityStore probes). Feature dashboards that only need
  // to know "is this user authenticated" (MicroStore, Celebrity Store) should
  // gate on this instead of authLoading so they don't sit idle behind data
  // they don't use.
  const [userResolved, setUserResolved] = useState(false);
  const tid = useRef(0);

  /* hydrate from localStorage once on mount (avoids SSR/client markup mismatch).
     cards/referral have no fake seed anymore — they start empty until a real
     backend (or, for cards, the user's own local entries) fills them in.
     Addresses are no longer part of this — see loadAddresses() below, which
     reads from the real addressesApi instead of localStorage.
     `hydrated` gates every persist-effect below: without it, a persist effect's
     first run (same commit as this one, before these setState calls have landed)
     would still see the pre-hydration default and write it straight back over
     whatever was just read — invisible in prod where it self-corrects next tick,
     but permanent under StrictMode's double-invoked mount, which re-hydrates from
     that already-clobbered value. */
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    try { setTheme(localStorage.getItem('lim_theme') || 'light'); } catch (e) {}
    try { setLocalCart(JSON.parse(localStorage.getItem('lim_cart') || '[]')); } catch (e) {}
    try { setLocalWish(JSON.parse(localStorage.getItem('lim_wish') || '[]')); } catch (e) {}

    try { setSearchHistory(JSON.parse(localStorage.getItem('lim_search') || '[]')); } catch (e) {}
    try {
      const saved = JSON.parse(localStorage.getItem('lim_referral') || 'null');
      if (saved) setReferral(saved);
    } catch (e) {}
    try { setRewards(JSON.parse(localStorage.getItem('lim_rewards') || '[]')); } catch (e) {}
    try { setSpinUsed(localStorage.getItem('lim_spin_used') === '1'); } catch (e) {}
    setHydrated(true);
  }, []);

  /* backend cart/favorites — only exist for signed-in users (both routes 401 without
     a token; there's no guest/anonymous cart on this backend). Loaded once right
     after a session resolves; refreshRemoteCart() re-fetches after any mutation
     since the API doesn't document what addToActive/updateQty/etc. return. */
  const refreshRemoteCart = useCallback(async () => {
    try { setRemoteCart(await cartApi.getActive()); } catch (e) { /* leave stale cart on a transient failure */ }
  }, []);
  const [publicSettings, setPublicSettings] = useState(null);

  const trackEvent = useCallback((event, payload = {}) => {
    if (!hasAnalyticsConsent()) return;
    analyticsApi.track({ events: [{ type: event, page: pathname || '/', properties: payload }] }).catch(() => {});
    try {
      if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
        window.gtag('event', event, payload);
      }
      if (typeof window !== 'undefined' && typeof window.fbq === 'function') {
        const fbMap = { view_item: 'ViewContent', add_to_cart: 'AddToCart', begin_checkout: 'InitiateCheckout', purchase: 'Purchase' };
        if (fbMap[event]) window.fbq('track', fbMap[event], payload);
      }
    } catch {}
  }, [pathname]);

  useEffect(() => {
    publicSettingsApi.get().then(setPublicSettings).catch(() => {});
  }, []);

  useEffect(() => {
    if (pathname && hasAnalyticsConsent()) {
      analyticsApi.track({ events: [{ type: 'page_view', page: pathname }] }).catch(() => {});
    }
  }, [pathname]);

  const loadCartAndFavorites = useCallback(async () => {
    try {
      const guestToken = typeof window !== 'undefined' ? localStorage.getItem('lim_guest_cart_token') : null;
      if (guestToken) {
        try {
          await cartApi.merge(guestToken);
          localStorage.removeItem('lim_guest_cart_token');
        } catch {}
      }
      let pendingLocal = localCartRef.current || [];
      if (pendingLocal.length === 0 && typeof window !== 'undefined') {
        try { pendingLocal = JSON.parse(localStorage.getItem('lim_cart') || '[]'); } catch (e) {}
      }
      if (pendingLocal.length > 0) {
        const failed = [];
        for (const item of pendingLocal) {
          try {
            const payload = { product_id: item.id, quantity: item.qty || 1 };
            if (item.variantId != null) payload.variant_id = item.variantId;
            if (item.selectedOptions && Object.keys(item.selectedOptions).length > 0) payload.selected_options = item.selectedOptions;
            await cartApi.addToActive(payload);
          } catch (e) {
            failed.push(item);
          }
        }
        setLocalCart(failed);
        try { localStorage.setItem('lim_cart', JSON.stringify(failed)); } catch (e) {}
      }
      let c;
      try { c = await cartApi.getActive(); } catch (e) { c = await cartApi.getOrCreateActive(); }
      setRemoteCart(c);
    } catch (e) { setRemoteCart(null); }
    try {
      let pendingWish = localWishRef.current || [];
      if (pendingWish.length === 0 && typeof window !== 'undefined') {
        try { pendingWish = JSON.parse(localStorage.getItem('lim_wish') || '[]'); } catch (e) {}
      }
      if (pendingWish.length > 0) {
        for (const pid of pendingWish) {
          try {
            const v = defaultVariantFor(byId(pid));
            await favoritesApi.add(pid, v?.id ?? null);
          } catch (e) { /* skip unavailable guest favorite */ }
        }
        setLocalWish([]);
        try { localStorage.setItem('lim_wish', '[]'); } catch (e) {}
      }
      const favs = await favoritesApi.list();
      // Confirmed live: GET /favorites' data is { items: [...], pagination }
      // — not a bare array and not nested under `.data` again, which is why
      // this silently fell back to [] every time despite favorites existing.
      setFavorites(Array.isArray(favs) ? favs : (favs?.items ?? favs?.data ?? []));
    } catch (e) { setFavorites([]); }
  }, []);

  /* real addresses — also signed-in only (401 without a token, confirmed live).
     Loaded alongside cart/favorites once a session resolves. */
  const [addressesLoading, setAddressesLoading] = useState(false);
  const loadAddresses = useCallback(async () => {
    setAddressesLoading(true);
    try {
      const list = await addressesApi.list();
      setAddresses(Array.isArray(list) ? list : list?.data || list?.items || []);
    } catch (e) {
      setAddresses([]);
    } finally {
      setAddressesLoading(false);
    }
  }, []);

  /* real wallet balance ("Lim Cash" in the UI) — signed-in only. Loaded
     alongside cart/addresses once a session resolves. Response shape isn't in
     the OpenAPI schema (generic SuccessResponse) — balance is read
     defensively at the call site below. */
  const [wallet, setWallet] = useState(null);
  const loadWallet = useCallback(async () => {
    try { setWallet(await walletApi.get()); } catch (e) { setWallet(null); }
  }, []);
  const walletBalance = Number(
    wallet?.balances?.total
    ?? wallet?.balances?.cash
    ?? wallet?.balance
    ?? wallet?.data?.balances?.total
    ?? wallet?.data?.balance
    ?? 0
  );

  /* Whether this user owns a MicroStore — there's no reliable role flag for
     this on the user object (field names unconfirmed/unused in practice), so
     this probes the real endpoint directly, same as AuthPage's routeAfterAuth
     does post-login. Lets the nav ("MicroStores" link) route owners straight
     to their dashboard instead of the public directory. */
  const [hasMicrostore, setHasMicrostore] = useState(false);
  const loadHasMicrostore = useCallback(async () => {
    try { const res = await myMicrostoreApi.get(); setHasMicrostore(!!(res?.microstore || res)); }
    catch (e) { setHasMicrostore(false); }
  }, []);

  // Same reliable probe as hasMicrostore above, for the parallel Celebrity
  // Store program.
  const [hasCelebrityStore, setHasCelebrityStore] = useState(false);
  const loadHasCelebrityStore = useCallback(async () => {
    try { const res = await myCelebrityStoreApi.get(); setHasCelebrityStore(!!(res?.celebrity_store || res)); }
    catch (e) { setHasCelebrityStore(false); }
  }, []);

  /* real session — resolves who's signed in from a stored JWT.
     lib/api/endpoints.js: authApi.me() (id/username/email/role) + profileApi.get()
     (first_name/last_name/phone/etc.) together make up the real profile.
     Exposed as refreshUser() so a fresh login can populate `user` immediately
     instead of waiting for the next full page load. Returns the resolved user
     (or null) directly so a caller like AuthPage can route on `role` right away
     instead of reading back a `user` that may not have re-rendered into its
     closure yet. */
  const loadReferral = useCallback(async () => {
    try {
      const res = await referralsApi.me();
      const d = res?.data ?? res;
      if (d) {
        setReferral((prev) => ({
          ...prev,
          code: d.code || d.referral_code || prev.code,
          credit: Number(d.credit ?? d.total_earned ?? prev.credit ?? 0),
          referrals: Array.isArray(d.referrals) ? d.referrals : Array.isArray(d.invitations) ? d.invitations : prev.referrals,
        }));
      }
    } catch (e) {}
  }, []);

  const refreshUser = useCallback(async () => {
    if (!getToken()) { setUser(null); setRemoteCart(null); setFavorites([]); setAddresses([]); setWallet(null); setHasMicrostore(false); setHasCelebrityStore(false); setAuthLoading(false); setUserResolved(true); return null; }
    try {
      const me = await authApi.me();
      // profileApi.get() 404s/500s for accounts with no profile row yet (seen
      // live on at least one admin account) — that's not a reason to drop a
      // session authApi.me() already proved valid, so it's non-fatal here.
      let profile = null;
      try { profile = await profileApi.get(); } catch (e) { /* no profile yet, proceed with `me` alone */ }
      const resolved = { ...me, ...profile };
      setUser(resolved);
      setUserResolved(true);
      await Promise.all([
        loadCartAndFavorites(),
        loadAddresses(),
        loadWallet(),
        loadReferral(),
        loadHasMicrostore(),
        loadHasCelebrityStore(),
      ]);
      return resolved;
    } catch (e) {
      if (e?.status === 401 || e?.status === 403) {
        clearTokens();
        setUser(null);
        setRemoteCart(null);
        setFavorites([]);
        setAddresses([]);
        setWallet(null);
        setHasMicrostore(false);
        setHasCelebrityStore(false);
        setUserResolved(true);
        return null;
      }
      const stored = getStoredUser();
      if (getToken() && stored) setUser(stored);
      setUserResolved(true);
      return stored;
    } finally {
      setAuthLoading(false);
    }
  }, [loadCartAndFavorites, loadAddresses, loadWallet, loadReferral, loadHasMicrostore, loadHasCelebrityStore]);
  useEffect(() => { refreshUser(); }, [refreshUser]);
  useEffect(() => {
    const clearSession = () => refreshUser();
    window.addEventListener('limitra-session-cleared', clearSession);
    return () => window.removeEventListener('limitra-session-cleared', clearSession);
  }, [refreshUser]);

  const logout = useCallback(async () => {
    try { await authApi.logout(); } catch (e) {}
    clearTokens();
    setCards(null);
    setUser(null);
    setRemoteCart(null);
    setFavorites([]);
    setAddresses([]);
    setWallet(null);
    setPromo(null);
    setHasMicrostore(false);
    setHasCelebrityStore(false);
    try {
      ['lim_use_credit', 'lim_referral', 'lim_rewards', 'lim_spin_used', 'lim_search'].forEach(k => localStorage.removeItem(k));
    } catch (e) {}
  }, []);

  /* catalog — categories + products, both public (no auth) endpoints. Mutates
     the shared CATEGORIES/SUBCATS/PRODUCTS arrays/objects from lib/data.js in
     place (see their definitions for why) and bumps `catalogVersion` so every
     useStore() consumer re-renders and picks up the now-populated data on its
     next render. Response shapes aren't in the OpenAPI schema (no Product/
     Category component defined) so fields are read defensively; anything the
     real UI needs but the backend doesn't model yet (discounts, badges,
     ratings, brand) is left at a neutral default rather than invented. Fails
     open: an error here just leaves the catalog empty, same as today. */
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogVersion, setCatalogVersion] = useState(0);
  const applyCatalogPayload = useCallback((catList, rawProducts) => {
    const catsById = {};
    const mappedCats = catList.map((c, i) => {
      const slug = c.slug || slugify(c.name) || `category-${c.id}`;
      const mapped = {
        id: c.id,
        slug,
        name: c.name,
        count: c.products_count ?? c.product_count ?? c.count ?? 0,
        tint: CAT_TINTS[i % CAT_TINTS.length],
      };
      catsById[c.id] = mapped;
      return mapped;
    });
    const subcats = {};
    catList.forEach(c => {
      const slug = catsById[c.id]?.slug;
      const subs = c.subcategories || c.subCategories || [];
      if (slug && Array.isArray(subs) && subs.length) subcats[slug] = subs.map(s => s.name).filter(Boolean);
    });

    const mappedProducts = rawProducts.map(p => {
      const cat = catsById[p.category_id ?? p.category?.id];
      const imageUrls = Array.isArray(p.images)
        ? p.images.map(img => (typeof img === 'string' ? img : img?.url || img?.path)).filter(Boolean)
        : [];
      const imageUrl = imageUrls[0];
      const stock = Number(p.stock) || 0;
      if (imageUrl) REAL_IMG[p.id] = imageUrl;
      const createdAt = p.created_at ? new Date(p.created_at) : null;
      const isNew = createdAt ? (Date.now() - createdAt.getTime()) < 14 * 24 * 60 * 60 * 1000 : false;
      const rawVariants = Array.isArray(p.variants) ? p.variants.filter(v => v && typeof v === 'object') : [];
      const isAlreadyGrouped = rawVariants.length > 0 && Array.isArray(rawVariants[0]?.options);
      const groupedVariants = isAlreadyGrouped
        ? rawVariants
        : groupsFromFlatVariants(rawVariants, Number(p.price) || 0);
      const variantStock = isAlreadyGrouped ? (p.variantStock || {}) : stockMapFromFlatVariants(rawVariants);
      const variantImages = isAlreadyGrouped ? (p.variantImages || null) : imageMapFromFlatVariants(rawVariants);
      return {
        id: p.id,
        slug: p.slug || slugify(p.name) || `product-${p.id}`,
        name: p.name,
        brand: p.brand || '',
        price: Number(p.price) || 0,
        was: Number(p.compare_at_price) || 0,
        off: Number(p.discount_percentage) || 0,
        discountActive: Boolean(p.discount_active),
        discountStartsAt: p.discount_starts_at || null,
        discountEndsAt: p.discount_ends_at || null,
        discountRemainingSeconds: p.discount_remaining_seconds != null ? Number(p.discount_remaining_seconds) : null,
        stock,
        category: cat?.slug || p.category?.slug || 'all',
        subcategoryName: p.subcategory?.name || null,
        desc: p.description || '',
        description: p.description || '',
        store: 'Limitra',
        rating: Number(p.average_rating ?? p.rating) || 0,
        reviews: Number(p.review_count ?? p.reviews_count ?? p.reviews) || 0,
        specs: Array.isArray(p.specifications)
          ? p.specifications.filter(s => s?.name).map(s => [s.name, s.value ?? ''])
          : [],
        images: imageUrls,
        variants: groupedVariants,
        variantStock,
        variantImages,
        rawVariants,
        variantsCount: Number(p.variants_count ?? rawVariants.length) || 0,
        badges: [...(stock === 0 ? ['out-of-stock'] : []), ...(isNew ? ['new'] : []), ...(p.is_featured ? ['hot'] : [])],
        bestseller: !!p.is_bestseller,
        tint: cat?.tint || CAT_TINTS[0],
      };
    });

    setCategories(mappedCats);
    setSubcats(subcats);
    setProducts(applyStoredVariants(mappedProducts));
    setCatalogVersion(v => v + 1);
  }, []);

  const loadCatalog = useCallback(async (force = false) => {
    try {
      if (!force && typeof window !== 'undefined') {
        if (Date.now() - _catalogFetchedAt < CATALOG_TTL_MS) {
          setCatalogLoading(false);
          return;
        }
        try {
          const cached = JSON.parse(sessionStorage.getItem(CATALOG_CACHE_KEY) || 'null');
          if (cached && (Date.now() - cached.ts) < CATALOG_TTL_MS && Array.isArray(cached.products)) {
            _catalogFetchedAt = cached.ts;
            applyCatalogPayload(cached.cats || [], cached.products);
            setCatalogLoading(false);
            return;
          }
        } catch (e) {}
      }

      if (!_catalogPromise || force) {
        _catalogPromise = Promise.all([
          categoriesApi.list(),
          (async () => {
            const extract = (r) => (Array.isArray(r) ? r : r?.items || r?.data?.items || r?.data || []);
            const fetchPage = (page) => productsApi.list({ per_page: 100, page, summary: 1 });
            const firstRes = await fetchPage(1);
            const products = [...extract(firstRes)];
            const lastPage = Number(firstRes?.pagination?.last_page ?? firstRes?.data?.pagination?.last_page) || 1;
            for (let page = 2; page <= lastPage; page += 5) {
              const batch = await Promise.all(Array.from({ length: Math.min(5, lastPage - page + 1) }, (_, i) => fetchPage(page + i)));
              products.push(...batch.flatMap(extract));
            }
            return products;
          })(),
        ]).finally(() => { _catalogPromise = null; });
      }
      const [rawCats, rawProducts] = await _catalogPromise;
      const catList = Array.isArray(rawCats) ? rawCats : rawCats?.items || rawCats?.data || [];
      _catalogFetchedAt = Date.now();
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify({ ts: _catalogFetchedAt, cats: catList, products: rawProducts }));
        } catch (e) {}
      }
      applyCatalogPayload(catList, rawProducts);
    } catch (e) {
      console.error('[catalog] load failed:', e);
    } finally {
      setCatalogLoading(false);
    }
  }, [applyCatalogPayload]);

  useEffect(() => {
    if (!needsCatalogOnRoute(pathname)) {
      setCatalogLoading(false);
      return;
    }
    loadCatalog();
  }, [loadCatalog, pathname]);

  useEffect(() => {
    const onSignup = () => setSpinUsed(false);
    const onCatalogDirty = () => {
      _catalogFetchedAt = 0;
      try { sessionStorage.removeItem(CATALOG_CACHE_KEY); } catch (e) {}
      if (needsCatalogOnRoute(pathname)) loadCatalog(true);
    };
    window.addEventListener('lim:signup', onSignup);
    window.addEventListener('lim:catalog-dirty', onCatalogDirty);
    return () => {
      window.removeEventListener('lim:signup', onSignup);
      window.removeEventListener('lim:catalog-dirty', onCatalogDirty);
    };
  }, [loadCatalog, pathname]);

  /* theme */
  useEffect(() => {
    if (!hydrated) return;
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('lim_theme', theme); } catch (e) {}
  }, [theme, hydrated]);
  const toggleTheme = () => setTheme(t => (t === 'light' ? 'dark' : 'light'));

  /* routing */
  const isAdmin = isAuthenticated && hasAnyAdminAccess(user);
  const ADMIN_BLOCKED_ROUTES = useMemo(() => new Set(['account', 'orders', 'wishlist', 'tracking', 'cart', 'checkout']), []);
  useEffect(() => {
    if (authLoading || !isAdmin || !pathname) return;
    if (/^\/(account|orders|wishlist|tracking|cart|checkout)(\/|$)/.test(pathname)) {
      router.replace('/admin');
    }
  }, [authLoading, isAdmin, pathname, router]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [pathname]);
  const go = useCallback((name, ...params) => {
    const target = isAdmin && ADMIN_BLOCKED_ROUTES.has(name) ? '/admin' : routeFor(name, params);
    if (typeof window !== 'undefined') {
      const current = `${window.location.pathname}${window.location.search}`;
      if (target !== current) {
        window.dispatchEvent(new Event('lim:nav-start'));
      }
    }
    router.push(target);
  }, [ADMIN_BLOCKED_ROUTES, isAdmin, router]);

  /* persistence — gated on `hydrated` (see the hydrate effect above) so a
     pre-hydration default never gets written back over real stored data. */
  useEffect(() => { if (!hydrated) return; try { localStorage.setItem('lim_cart', JSON.stringify(localCart)); } catch (e) {} }, [localCart, hydrated]);
  useEffect(() => { if (!hydrated) return; try { localStorage.setItem('lim_wish', JSON.stringify(localWish)); } catch (e) {} }, [localWish, hydrated]);

  useEffect(() => { if (!hydrated) return; try { localStorage.setItem('lim_search', JSON.stringify(searchHistory)); } catch (e) {} }, [searchHistory, hydrated]);
  useEffect(() => { if (!hydrated) return; try { localStorage.setItem('lim_referral', JSON.stringify(referral)); } catch (e) {} }, [referral, hydrated]);
  useEffect(() => { if (!hydrated) return; try { localStorage.setItem('lim_rewards', JSON.stringify(rewards)); } catch (e) {} }, [rewards, hydrated]);
  useEffect(() => { if (!hydrated) return; try { localStorage.setItem('lim_spin_used', spinUsed ? '1' : '0'); } catch (e) {} }, [spinUsed, hydrated]);

  /* search history */
  const addSearch = useCallback((q) => {
    q = (q || '').trim(); if (!q) return;
    setSearchHistory(h => [q, ...h.filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 8));
  }, []);
  const clearSearch = useCallback(() => setSearchHistory([]), []);

  /* addresses — real backend calls (addressesApi, lib/api/endpoints.js), confirmed
     live (401 without a token, not 404 — a stale earlier check here had wrongly
     assumed the route wasn't deployed). Errors are toasted AND rethrown so the
     calling form (AddressForm) can turn field-level errors into inline messages
     and keep its modal open instead of silently closing on failure. */
  /* toasts */
  const toast = useCallback((msg, kind = 'ok') => {
    const id = ++tid.current;
    setToasts(t => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 2600);
  }, []);

  const saveAddress = useCallback(async (data) => {
    const { id, ...rest } = data;
    const payload = { ...rest, is_default: !!rest.is_default };
    try {
      if (id) {
        const updated = await addressesApi.update(id, payload);
        const merged = { id, ...payload, ...updated };
        setAddresses(list => list.map(a => a.id === id ? merged : (merged.is_default && a.type === merged.type ? { ...a, is_default: false } : a)));
        toast('Address updated');
        return merged;
      }
      const created = await addressesApi.create(payload);
      setAddresses(list => created.is_default ? [...list.map(a => a.type === created.type ? { ...a, is_default: false } : a), created] : [...list, created]);
      toast('Address added');
      return created;
    } catch (e) {
      toast(messageFrom(e), 'error');
      throw e;
    }
  }, [toast]);
  const removeAddress = useCallback(async (id) => {
    try {
      await addressesApi.remove(id);
      setAddresses(list => list.filter(a => a.id !== id));
      toast('Address removed');
    } catch (e) {
      toast(messageFrom(e), 'error');
    }
  }, [toast]);
  const setPrimaryAddress = useCallback(async (id) => {
    try {
      await addressesApi.setDefault(id);
      setAddresses(list => {
        const target = list.find(a => a.id === id);
        return target ? list.map(a => a.type === target.type ? { ...a, is_default: a.id === id } : a) : list;
      });
      toast('Default address updated');
    } catch (e) {
      toast(messageFrom(e), 'error');
    }
  }, [toast]);

  const loadCards = useCallback(async () => {
    const userId = user?.id;
    if (userId == null) return;
    const list = await savedCardsApi.list();
    const items = (Array.isArray(list) ? list : list?.items || []).map(card => ({
      ...card, last: card.last4, exp: [card.expiry_month, String(card.expiry_year ?? '').slice(-2)].filter(Boolean).join('/'),
      name: card.cardholder_name, primary: card.is_default,
    }));
    setCards({ userId, items });
  }, [user?.id]);

  useEffect(() => { loadCards().catch(() => {}); }, [loadCards]);

  const removeCard = useCallback(async (id) => {
    try { await savedCardsApi.remove(id); await loadCards(); toast('Card removed'); }
    catch (e) { toast(messageFrom(e), 'error'); }
  }, [loadCards, toast]);
  const setPrimaryCard = useCallback(async (id) => {
    try { await savedCardsApi.setDefault(id); await loadCards(); toast('Default card updated'); }
    catch (e) { toast(messageFrom(e), 'error'); }
  }, [loadCards, toast]);

  /* cart ops — guests stay fully local; signed-in users hit the real backend and
     re-fetch the active cart afterward rather than trust each endpoint's response
     shape (undocumented in the API spec). `opts.variants` (a per-product-defined
     map of group name -> {label, hex?}, from ProductPage) is UI-only: the backend
     cart has no variant fields, so it's never sent and won't survive a reload
     once signed in. `opts.unitPrice` (ProductPage's effectivePrice() result, which
     already accounts for any per-variant price override) is snapshotted onto the
     guest-cart line so a later price change doesn't retroactively reprice
     something already sitting in someone's cart — see unitPriceOf() in lib/data.js. */
  const addToCart = useCallback(async (product, opts = {}, qty = 1) => {
    let fallbackVariant = opts.variantId == null ? defaultVariantFor(product) : null;
    if (opts.variantId == null && !fallbackVariant && (product?.variantsCount || 0) > 0) {
      try {
        const detail = await productsApi.get(product.id);
        fallbackVariant = defaultVariantFor({ rawVariants: Array.isArray(detail?.variants) ? detail.variants : [] });
      } catch {}
    }
    const variants = opts.variants || {};
    const variantId = opts.variantId ?? fallbackVariant?.id ?? null;
    const selectedOptions = (opts.selectedOptions && Object.keys(opts.selectedOptions).length > 0)
      ? opts.selectedOptions
      : (fallbackVariant?.attributes || {});
    const unitPrice = opts.unitPrice ?? fallbackVariant?.price ?? product.price;
    const compareAtPrice = opts.compareAtPrice ?? Number(fallbackVariant?.compare_at_price ?? product.was ?? 0);

    if (!isAuthenticated) {
      const variantKey = Object.keys(variants).sort().map(k => `${k}:${variants[k].label}`).join('|');
      const key = [product.id, variantId ?? variantKey].join('|');
      setLocalCart(c => {
        const ex = c.find(i => i.key === key);
        if (ex) return c.map(i => i.key === key ? { ...i, qty: i.qty + qty } : i);
        return [...c, {
          key, id: product.id, qty, variants, unitPrice, compareAtPrice, variantId, selectedOptions,
          product: {
            id: product.id,
            name: product.name,
            images: Array.isArray(product.images) ? product.images.slice(0, 1) : undefined,
          },
        }];
      });
      toast(`Added to cart · ${product.name.split(',')[0]}`);
      trackEvent('add_to_cart', { item_id: product.id, item_name: product.name, value: Number(unitPrice || 0) * qty, quantity: qty, currency: 'NGN' });
      return true;
    }

    const prevCart = remoteCartRef.current;
    const prevItems = prevCart?.items || prevCart?.cart_items || [];
    const matchIdx = prevItems.findIndex(it =>
      (it.product_id ?? it.product?.id) === product.id
      && (it.variant_id ?? it.variant?.id ?? null) === variantId
    );
    const nextItems = matchIdx >= 0
      ? prevItems.map((it, idx) => idx === matchIdx ? { ...it, quantity: (it.quantity || 0) + qty } : it)
      : [
          ...prevItems,
          {
            id: `opt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            product_id: product.id,
            variant_id: variantId,
            selected_options: selectedOptions,
            quantity: qty,
            unit_price: unitPrice,
            compare_at_price: compareAtPrice > unitPrice ? compareAtPrice : null,
            price: unitPrice,
            product,
          },
        ];
    setRemoteCart({ ...(prevCart || {}), items: nextItems });

    try {
      const payload = { product_id: product.id, quantity: qty };
      if (variantId != null) payload.variant_id = variantId;
      if (Object.keys(selectedOptions).length > 0) payload.selected_options = selectedOptions;
      const updated = await cartApi.addToActive(payload);
      if (updated && (Array.isArray(updated.items) || Array.isArray(updated.cart_items))) {
        setRemoteCart(updated);
      } else {
        await refreshRemoteCart();
      }
      toast(`Added to cart · ${product.name.split(',')[0]}`);
      trackEvent('add_to_cart', { item_id: product.id, item_name: product.name, value: Number(unitPrice || 0) * qty, quantity: qty, currency: 'NGN' });
      return true;
    } catch (e) {
      setRemoteCart(prevCart);
      toast(messageFrom(e), 'error');
      return false;
    }
  }, [isAuthenticated, toast, refreshRemoteCart, trackEvent]);

  const setQty = useCallback(async (key, qty) => {
    if (!isAuthenticated) {
      setLocalCart(c => qty <= 0 ? c.filter(i => i.key !== key) : c.map(i => i.key === key ? { ...i, qty } : i));
      return;
    }
    if (String(key).startsWith('opt-')) {
      toast('Syncing cart item, please try again in a moment');
      return;
    }
    try {
      if (qty <= 0) await cartItemsApi.remove(key);
      else await cartItemsApi.updateQty(key, qty);
      await refreshRemoteCart();
    } catch (e) {
      toast(messageFrom(e), 'error');
    }
  }, [isAuthenticated, refreshRemoteCart, toast]);

  const removeItem = useCallback(async (key) => {
    if (!isAuthenticated) { setLocalCart(c => c.filter(i => i.key !== key)); return; }
    if (String(key).startsWith('opt-')) {
      toast('Syncing cart item, please try again in a moment');
      return;
    }
    try {
      await cartItemsApi.remove(key);
      await refreshRemoteCart();
    } catch (e) {
      toast(messageFrom(e), 'error');
    }
  }, [isAuthenticated, refreshRemoteCart, toast]);

  const clearCart = useCallback(async () => {
    if (!isAuthenticated) { setLocalCart([]); return; }
    try { if (remoteCart?.id) await cartApi.clear(remoteCart.id); } catch (e) { /* order creation may already have closed this cart */ }
    await refreshRemoteCart();
  }, [isAuthenticated, remoteCart, refreshRemoteCart]);

  /* wishlist — same guest-local / signed-in-real split as cart above.
     favoritesApi.remove takes the favorite record's own id, not the product id,
     so signed-in state has to track that pairing (unlike the plain id array below). */
  const toggleWish = useCallback(async (id) => {
    if (!isAuthenticated) {
      setLocalWish(w => {
        const has = w.includes(id);
        toast(has ? 'Removed from wishlist' : 'Saved to wishlist');
        return has ? w.filter(x => x !== id) : [...w, id];
      });
      return;
    }
    const prevFavorites = favoritesRef.current;
    const existing = prevFavorites.find(f => (f.product_id ?? f.product?.id) === id);
    const optimisticId = `opt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    if (existing) {
      setFavorites(fs => fs.filter(f => f.id !== existing.id));
      toast('Removed from wishlist');
      try {
        await favoritesApi.remove(existing.id);
      } catch (e) {
        setFavorites(prevFavorites);
        toast(messageFrom(e), 'error');
      }
      return;
    }

    const defaultVariant = defaultVariantFor(byId(id));
    setFavorites(fs => [...fs, { id: optimisticId, product_id: id, variant_id: defaultVariant?.id ?? null }]);
    toast('Saved to wishlist');
    try {
      const created = await favoritesApi.add(id, defaultVariant?.id ?? null);
      if (created && created.id) {
        setFavorites(fs => fs.map(f => f.id === optimisticId ? created : f));
      }
    } catch (e) {
      setFavorites(prevFavorites);
      toast(messageFrom(e), 'error');
    }
  }, [isAuthenticated, toast]);

  /* referrals, referrer earns ₦5,000 store credit per completed referral; credit only offsets order totals */
  const REFERRAL_REWARD = 5000;
  const referralRef = useRef(referral);
  useEffect(() => { referralRef.current = referral; }, [referral]);
  // spend up to `amount` (or full balance) of credit; returns the amount actually applied
  const redeemCredit = useCallback((amount) => {
    const applied = Math.max(0, Math.min(Number(referralRef.current?.credit) || 0, Number(amount) || 0));
    if (applied > 0) {
      setReferral(r => ({ ...r, credit: Math.max(0, (Number(r.credit) || 0) - applied) }));
    }
    return applied;
  }, []);

  // spin-to-win rewards (single spin per account); a reward becomes a coupon usable at checkout
  const claimSpin = useCallback((reward) => {
    // cash prizes go straight to referral credit (points), not a coupon
    if (reward.kind === 'fixed') {
      setReferral(r => ({ ...r, credit: r.credit + reward.value }));
      setSpinUsed(true);
      return null;
    }
    const code = (reward.codePrefix || 'WELCOME') + Math.floor(10 + Math.random() * 89);
    const expires = new Date(Date.now() + 7 * 864e5).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });
    setRewards(r => [{ ...reward, code, expires, status: 'Active', won: 'Just now' }, ...r]);
    setSpinUsed(true);
    return code;
  }, []);
  const redeemReward = useCallback((code) => setRewards(r => r.map(x => x.code === code ? { ...x, status: 'Used' } : x)), []);

  /* remote cart item shape is undocumented in the API spec — checked defensively
     against a couple of plausible field names, and needs live verification once
     /products (and therefore real cart items) actually exist. */
  const remoteCartItems = remoteCart?.items || remoteCart?.cart_items || [];
  useEffect(() => {
    remoteCartItems.forEach((it) => {
      const pid = it.product_id ?? it.product?.id;
      const p = it.product;
      const firstImg = Array.isArray(p?.images) ? p.images[0] : null;
      const imageUrl = typeof firstImg === 'string' ? firstImg : firstImg?.url || firstImg?.path;
      if (pid && imageUrl && !REAL_IMG[pid]) REAL_IMG[pid] = imageUrl;
    });
  }, [remoteCartItems]);
  const cart = isAuthenticated
    ? remoteCartItems.map(it => {
        const pid = it.product_id ?? it.product?.id;
        const p = it.product;
        const opts = it.selected_options && typeof it.selected_options === 'object' ? it.selected_options : {};
        const variants = Object.fromEntries(
          Object.entries(opts).map(([k, v]) => [k, typeof v === 'object' && v !== null ? v : { label: String(v) }])
        );
        return {
          key: it.id,
          id: pid,
          qty: it.quantity,
          variants,
          unitPrice: Number(it.unit_price ?? it.price ?? p?.price ?? 0),
          compareAtPrice: Number(it.compare_at_price ?? p?.compare_at_price ?? 0),
          product: p ? {
            id: p.id,
            slug: p.slug || `product-${p.id}`,
            name: p.name,
            brand: p.brand || '',
            price: Number(p.price) || 0,
            was: Number(p.compare_at_price) || 0,
            off: Number(p.discount_percentage) || 0,
            discountActive: Boolean(p.discount_active),
            discountEndsAt: p.discount_ends_at || null,
            stock: Number(p.stock) || 0,
            tint: CAT_TINTS[0],
          } : null,
        };
      })
    : localCart;
  // Needed by checkoutApi.quote({cart_id}) — only meaningful for signed-in users
  // (the real backend has no guest cart, so there's nothing to quote against
  // until checkout itself requires sign-in).
  const cartId = remoteCart?.id ?? null;
  const wish = isAuthenticated ? favorites.map(f => f.product_id ?? f.product?.id) : localWish;

  const cartCount = cart.reduce((s, i) => s + i.qty, 0);
  const cartTotal = isAuthenticated
    ? remoteCartItems.reduce((s, it) => s + Number(it.unit_price ?? it.price ?? it.product?.price ?? 0) * (it.quantity || 0), 0)
    : localCart.reduce((s, i) => s + unitPriceOf(i, byId(i.id)) * i.qty, 0);

  const value = useMemo(() => ({
    theme, toggleTheme, route, go,
    user, isAuthenticated, authLoading, userResolved, logout, refreshUser,
    catalogLoading, catalogVersion, loadCatalog,
    cart, addToCart, setQty, removeItem, clearCart, refreshCart: loadCartAndFavorites, cartCount, cartTotal, cartId,
    wish, toggleWish,
    addresses, addressesLoading, loadAddresses, saveAddress, removeAddress, setPrimaryAddress,
    cards, removeCard, setPrimaryCard,
    wallet, walletBalance, loadWallet,
    hasMicrostore, hasCelebrityStore,
    toasts, toast,
    query, setQuery,
    searchHistory, addSearch, clearSearch,
    referral, REFERRAL_REWARD, redeemCredit,
    rewards, spinUsed, claimSpin, redeemReward,
    promo, setPromo,
    publicSettings, trackEvent,
  }), [
    theme, toggleTheme, route, go,
    user, isAuthenticated, authLoading, userResolved, logout, refreshUser,
    catalogLoading, catalogVersion, loadCatalog,
    cart, addToCart, setQty, removeItem, clearCart, loadCartAndFavorites, cartCount, cartTotal, cartId,
    wish, toggleWish,
    addresses, addressesLoading, loadAddresses, saveAddress, removeAddress, setPrimaryAddress,
    cards, removeCard, setPrimaryCard,
    wallet, walletBalance, loadWallet,
    hasMicrostore, hasCelebrityStore,
    toasts, toast,
    query, setQuery,
    searchHistory, addSearch, clearSearch,
    referral, redeemCredit,
    rewards, spinUsed, claimSpin, redeemReward,
    promo,
    publicSettings, trackEvent,
  ]);
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export const fmt = n => naira(n);
