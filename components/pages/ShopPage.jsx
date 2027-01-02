'use client';
/* LIMITRA, Shop, Category & Search — ported from legacy/pages-shop.jsx */
import { useState, useEffect, useMemo, useRef } from 'react';
import { Icon } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';
import { ProductCard, Thumb, REAL_IMG, Stars, Price, Breadcrumbs, EmptyState, ProductGridSkeleton } from '@/components/ui/Shared';
import { Dropdown } from '@/components/forms/Shared';
import { CAT_ICON, subSlugify, getSubcatIndex } from '@/components/chrome/Chrome';
import { PRODUCTS, CATEGORIES, SUBCATS, SUBCAT_IDS, naira, byCat, byId } from '@/lib/data';
import { contentApi, productsApi } from '@/lib/api/endpoints';
import { applyStoredVariants } from '@/lib/variantsStore';
import { bannerColorFor, mapStorefrontProduct } from '@/lib/productMapper';
import { DEALS_CONTENT_SLUG, DEFAULT_DEALS, hasProductDiscount, isExpiringWithinDays, parseDeals } from '@/lib/dealsContent';
import { useProductSearch } from '@/lib/hooks/useProductSearch';

const SORTS = [['relevance', 'Most relevant'], ['low', 'Price: low to high'], ['high', 'Price: high to low'], ['rating', 'Top rated'], ['new', 'Newest']];

// Windowed page list: 1 … around(current) … last, with ellipses.
export function pagerList(cur, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const out = [1];
  let lo = Math.max(2, cur - 1), hi = Math.min(total - 1, cur + 1);
  if (cur <= 3) { lo = 2; hi = 4; }
  if (cur >= total - 2) { lo = total - 3; hi = total - 1; }
  if (lo > 2) out.push('…');
  for (let i = lo; i <= hi; i++) out.push(i);
  if (hi < total - 1) out.push('…');
  out.push(total);
  return out;
}

// Client-side sort, used for the small baseList pages (Deals/New/Trending/
// Search — see ShopPage/SearchPage below).
export function priceSort(a, b, s) {
  if (s === 'low') return a.price - b.price;
  if (s === 'high') return b.price - a.price;
  if (s === 'rating') return b.rating - a.rating;
  if (s === 'new') return (b.badges.includes('new') ? 1 : 0) - (a.badges.includes('new') ? 1 : 0);
  return b.reviews - a.reviews;
}

// Maps this page's sort dropdown onto the backend's `sort` / `sort_by` params.
function sortToServer(sort, hasQuery = false, defaultSort = null) {
  if (sort === 'low') return { sort_by: 'price', sort_dir: 'asc' };
  if (sort === 'high') return { sort_by: 'price', sort_dir: 'desc' };
  if (sort === 'rating') return { sort: 'rating' };
  if (sort === 'new') return { sort: 'newest' };
  if ((hasQuery || defaultSort === 'relevance') && sort === 'relevance') return { sort: 'relevance' };
  if (defaultSort === 'new') return { sort: 'newest' };
  return { sort_by: 'id', sort_dir: 'desc' };
}

const DEFAULT_FILTERS = { maxPrice: null, brands: [], minRating: 0, onSale: false, inStock: false };

// `idPrefix` scopes the rating radios' `name` per render site — ShopShell
// renders this twice (desktop sidebar + mobile drawer) with the same `f`/
// `setF`, and native <input type="radio"> groups by `name` across the whole
// document, not per component instance or even per React tree: two unscoped
// groups both named "rate" fight over which one the browser marks checked,
// so the one you actually clicked can visibly un-check itself even though the
// filter did apply (React's `checked` prop was right; the browser's native
// radio-exclusivity constraint overrode it because it saw a second same-named
// group elsewhere in the DOM).
export function FilterPanel({ f, setF, brands, priceCap, idPrefix = 'a' }) {
  const toggleBrand = b => setF(s => ({ ...s, brands: s.brands.includes(b) ? s.brands.filter(x => x !== b) : [...s.brands, b] }));
  return (
    <div className="filters">
      <div className="filter-block">
        <h5>Price range</h5>
        <input type="range" min="10000" max={priceCap} step="10000" value={f.maxPrice ?? priceCap}
          onChange={e => setF(s => ({ ...s, maxPrice: +e.target.value >= priceCap ? null : +e.target.value }))} className="range" />
        <div className="row between" style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: 13 }}>
          <span className="muted">₦ 10,000</span><span style={{ color: 'var(--primary)' }}>up to {f.maxPrice == null ? naira(priceCap) + '+' : naira(f.maxPrice)}</span>
        </div>
      </div>
      <div className="filter-block">
        <h5>Brand</h5>
        {brands.map(b => (
          <label key={b} className="check">
            <input type="checkbox" checked={f.brands.includes(b)} onChange={() => toggleBrand(b)} />
            <span className="cbox"><Icon name="check" size={13} stroke={3} /></span>{b}
          </label>
        ))}
      </div>
      <div className="filter-block">
        <h5>Rating</h5>
        {[4, 3, 2].map(r => (
          <label key={r} className="check">
            <input type="radio" name={`rate-${idPrefix}`} checked={f.minRating === r} onChange={() => setF(s => ({ ...s, minRating: r }))} />
            <span className="cbox round"><Icon name="check" size={12} stroke={3} /></span>
            <span className="row" style={{ gap: 6 }}><Stars value={r} /> & up</span>
          </label>
        ))}
      </div>
      <div className="filter-block">
        <h5>Offers</h5>
        <label className="check">
          <input type="checkbox" checked={f.onSale} onChange={e => setF(s => ({ ...s, onSale: e.target.checked }))} />
          <span className="cbox"><Icon name="check" size={13} stroke={3} /></span>On sale only
        </label>
        <label className="check">
          <input type="checkbox" checked={f.inStock} onChange={e => setF(s => ({ ...s, inStock: e.target.checked }))} />
          <span className="cbox"><Icon name="check" size={13} stroke={3} /></span>In stock
        </label>
      </div>
    </div>
  );
}

// `source` (optional): query parameters for server-driven pagination via
// `useProductSearch` (category/subcategory/all/deals/new/trending/search).
// All sidebar filters (price_max, brand, min_rating, on_sale, in_stock) and
// sort modes are sent to the backend so every page has complete results and
// accurate pagination totals.
function ShopShell({ baseList, source, title, eyebrow, crumbLabel, breadcrumbs, topNav, hideChrome = false, preserveBaseOrder = false, defaultSort = null, initialPageData = null, initialPageParams = null }) {
  const { go } = useStore();
  const isServer = !!source;
  const hasQuery = Boolean(source?.q);
  const [f, setF] = useState(DEFAULT_FILTERS);
  const [sort, setSort] = useState('relevance');
  const [view, setView] = useState('grid');
  const [page, setPage] = useState(1);
  const [drawer, setDrawer] = useState(false);
  const shopHeadRef = useRef(null);
  const perPage = 30;

  const serverKey = isServer ? JSON.stringify({ source, defaultSort }) : null;
  useEffect(() => setPage(1), [f, sort, serverKey]);

  const goToPage = (nextPage) => {
    setPage(nextPage);
    if (typeof window !== 'undefined') {
      const top = shopHeadRef.current
        ? Math.max(0, shopHeadRef.current.getBoundingClientRect().top + window.scrollY - 120)
        : 0;
      window.scrollTo({ top, behavior: 'smooth' });
    }
  };

  const serverParams = useMemo(() => (isServer ? {
    ...source,
    price_max: f.maxPrice ?? undefined,
    brand: f.brands.length > 0 ? f.brands.join(',') : undefined,
    min_rating: f.minRating > 0 ? f.minRating : undefined,
    on_sale: (source?.on_sale || f.onSale) ? 1 : undefined,
    // The backend's in_stock validator only accepts 1/0, not "true"/"false".
    in_stock: f.inStock ? 1 : undefined,
    per_page: perPage,
    page,
    ...sortToServer(sort, hasQuery, defaultSort),
  } : null), [isServer, serverKey, hasQuery, defaultSort, f.maxPrice, f.brands, f.minRating, f.onSale, f.inStock, page, sort]);

  const { items: pageItems, pagination, loading: serverLoading, error: serverError, retry } = useProductSearch(serverParams || {}, {
    enabled: isServer,
    initialData: initialPageData,
    initialParams: initialPageParams,
  });

  // Preserve facet options discovered on this category/query so selecting a
  // brand or narrowing price doesn't hide the remaining sidebar checkboxes.
  const [facetCache, setFacetCache] = useState({ key: null, brands: [], priceCap: 100000 });
  useEffect(() => {
    if (!isServer) return;
    setFacetCache(prev => {
      const sameScope = prev.key === serverKey;
      const nextBrands = new Set(sameScope ? prev.brands : []);
      pageItems.forEach(p => {
        const b = (p.brand || '').trim();
        if (b) nextBrands.add(b);
      });
      const batchMax = Math.max(...pageItems.map(p => p.price), 0);
      const batchCap = Math.max(100000, Math.ceil(batchMax / 100000) * 100000);
      const nextCap = sameScope ? Math.max(prev.priceCap, batchCap) : batchCap;
      return { key: serverKey, brands: [...nextBrands].sort(), priceCap: nextCap };
    });
  }, [isServer, serverKey, pageItems]);

  const brands = useMemo(() => {
    if (isServer) return facetCache.key === serverKey ? facetCache.brands : [...new Set(pageItems.map(p => (p.brand || '').trim()).filter(Boolean))].sort();
    return [...new Set((baseList || []).map(p => (p.brand || '').trim()).filter(Boolean))].sort();
  }, [isServer, facetCache, serverKey, pageItems, baseList]);

  const priceCap = useMemo(() => {
    if (isServer) {
      if (facetCache.key === serverKey) return facetCache.priceCap;
      return Math.max(100000, Math.ceil(Math.max(...pageItems.map(p => p.price), 0) / 100000) * 100000);
    }
    return Math.max(100000, Math.ceil(Math.max(...(baseList || []).map(p => p.price), 0) / 100000) * 100000);
  }, [isServer, facetCache, serverKey, pageItems, baseList]);

  // Client mode (curated sub-deal baseList): identical to existing behaviour.
  const filtered = useMemo(() => {
    if (isServer) return null;
    let r = (baseList || []).filter(p =>
      p.price <= (f.maxPrice ?? Infinity) &&
      (f.brands.length === 0 || f.brands.includes(p.brand)) &&
      p.rating >= f.minRating &&
      (!f.onSale || p.off > 0) &&
      (!f.inStock || p.stock > 0)
    );
    if (!(preserveBaseOrder && sort === 'relevance')) {
      r = [...r].sort((a, b) => priceSort(a, b, sort));
    }
    return r;
  }, [isServer, baseList, f, sort, preserveBaseOrder]);

  const loading = isServer && serverLoading;
  const shown = isServer ? pageItems : (filtered || []).slice((page - 1) * perPage, page * perPage);
  const pages = isServer
    ? Math.max(1, Number(pagination?.last_page ?? pagination?.total_pages ?? (pagination?.total ? Math.ceil(pagination.total / perPage) : 1)) || 1)
    : Math.max(1, Math.ceil((filtered?.length || 0) / perPage));
  const displayCount = isServer ? (pagination?.total ?? shown.length) : (filtered?.length || 0);
  const activeCount = f.brands.length + (f.onSale ? 1 : 0) + (f.inStock ? 1 : 0) + (f.minRating ? 1 : 0) + (f.maxPrice != null ? 1 : 0);

  const resolvedCrumbs = breadcrumbs || [{ label: 'Home', to: ['home'] }, { label: crumbLabel }];

  return (
    <div className="page page-fade">
      <div className="wrap">
        {!hideChrome && <Breadcrumbs items={resolvedCrumbs} />}
        <div className="shop-head" ref={shopHeadRef}>
          <div>
            {!hideChrome && eyebrow && <div className="eyebrow">{eyebrow}</div>}
            {!hideChrome && <h1 style={{ fontSize: 30 }}>{title}</h1>}
            <p className="muted" style={{ fontFamily: 'var(--font-display)', fontWeight: 600, marginTop: 4 }}>{displayCount.toLocaleString()} products</p>
          </div>
          <div className="shop-tools">
            <button className="btn btn-outline mobile-filter" onClick={() => setDrawer(true)}>
              <Icon name="filter" size={17} /> Filters {activeCount > 0 && <span className="fcount">{activeCount}</span>}
            </button>
            <Dropdown
              value={sort}
              onChange={setSort}
              icon="sort"
              width={210}
              options={SORTS.map(([v, l]) => ({ value: v, label: l }))} />

            <div className="view-toggle">
              <button className={view === 'grid' ? 'on' : ''} onClick={() => setView('grid')}><Icon name="grid" size={17} /></button>
              <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}><Icon name="list" size={17} /></button>
            </div>
          </div>
        </div>

        <div className="shop-layout">
          <aside className="shop-side">
            {topNav}
            <div className="row between" style={{ marginBottom: 4, marginTop: topNav ? 8 : 0 }}>
              <h4 style={{ fontSize: 17 }}>Filters</h4>
              {activeCount > 0 && <button className="link-btn" onClick={() => setF(DEFAULT_FILTERS)}>Clear all</button>}
            </div>
            <FilterPanel f={f} setF={setF} brands={brands} priceCap={priceCap} idPrefix="desktop" />
          </aside>

          <div className="shop-main">
            {loading ? (
              <ProductGridSkeleton count={perPage} className="shop-grid" />
            ) : isServer && serverError && shown.length === 0 ? (
              <EmptyState icon="refresh" title="Could not load products" body="We hit a temporary connection issue loading this catalog page." action="Try again" onAction={retry} />
            ) : shown.length === 0 ? (
              <EmptyState icon="search" title="No products match your filters" body="Try widening your price range or clearing some filters." action="Clear filters" onAction={() => setF(DEFAULT_FILTERS)} />
            ) : view === 'grid' ? (
              <div className="shop-grid">{shown.map(p => <ProductCard key={p.id} product={p} />)}</div>
            ) : (
              <div className="list-grid">{shown.map(p => <ListCard key={p.id} product={p} />)}</div>
            )}

            {!loading && pages > 1 && (
              <div className="pager">
                <button className="pg" disabled={page === 1} onClick={() => goToPage(page - 1)}><Icon name="chevleft" size={16} /></button>
                {pagerList(page, pages).map((n, i) => (
                  n === '…'
                    ? <span key={'e' + i} className="pg-gap">…</span>
                    : <button key={n} className={'pg' + (page === n ? ' on' : '')} onClick={() => goToPage(n)}>{n}</button>
                ))}
                <button className="pg" disabled={page === pages} onClick={() => goToPage(page + 1)}><Icon name="chevright" size={16} /></button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className={'scrim' + (drawer ? ' on' : '')} onClick={() => setDrawer(false)} />
      <aside className={'drawer left' + (drawer ? ' on' : '')}>
        <div className="drawer-head"><h3>Filters</h3><button className="icon-btn" onClick={() => setDrawer(false)}><Icon name="close" size={18} /></button></div>
        <div className="drawer-body">{topNav}<FilterPanel f={f} setF={setF} brands={brands} priceCap={priceCap} idPrefix="mobile" /></div>
        <div className="drawer-foot"><button className="btn btn-primary btn-block" onClick={() => setDrawer(false)}>Show {displayCount.toLocaleString()} results</button></div>
      </aside>
    </div>
  );
}

export function ListCard({ product, onOpen, onAdd }) {
  const { go, addToCart, toggleWish, wish } = useStore();
  return (
    <article className="list-card" onClick={() => { onOpen?.(product.id); go('product', product.slug || product.id); }}>
      <div className="lc-thumb"><Thumb product={product} src={REAL_IMG[product.id]} /></div>
      <div className="lc-body">
        <span className="pc-brand">{product.brand}</span>
        <h4 style={{ fontSize: 17, margin: '4px 0 6px' }}>{product.name}</h4>
        <span className="pc-rate" style={{ marginBottom: 8 }}><Stars value={product.rating} /> {product.rating} · {product.reviews.toLocaleString()} reviews</span>
        <p className="muted" style={{ fontSize: 13.5, maxWidth: 520, textWrap: 'pretty' }}>{product.desc}</p>
      </div>
      <div className="lc-buy">
        <Price now={product.price} was={product.was} />
        {product.stock <= 0
          ? <span className="badge badge-soft" style={{ marginTop: 8, color: 'var(--red)' }}>Out of stock</span>
          : product.stock <= 5 && <span className="badge badge-soft" style={{ marginTop: 8 }}>Only {product.stock} left</span>}
        <button className="btn btn-ghost btn-sm" style={{ marginTop: 12 }} onClick={e => { e.stopPropagation(); toggleWish(product.id); }}><Icon name="heart" size={15} fill={wish.includes(product.id) ? 'currentColor' : 'none'} /> Save</button>
        <button className="btn btn-primary" style={{ marginTop: 8 }} disabled={product.stock <= 0} onClick={e => { e.stopPropagation(); onAdd?.(product.id); addToCart(product); }}><Icon name="cart" size={16} /> {product.stock <= 0 ? 'Out of stock' : 'Add to cart'}</button>
      </div>
    </article>
  );
}

export function ShopPage({ cat, sub, initialCategory = null, initialSubcategory = null }) {
  const { go, catalogVersion } = useStore();
  void catalogVersion;
  const isDeals = cat === 'deals';
  const isNew = cat === 'new';
  const isTrending = cat === 'trending';
  const isTopPicks = cat === 'top-picks';
  const isAll = cat === 'all' || !cat;
  const isSpecialFeed = isDeals || isNew || isTrending || isTopPicks;
  const storeMeta = CATEGORIES.find(c => c.slug === cat);
  const ssrBanner = bannerColorFor(initialCategory?.banner_color);
  const meta = storeMeta || (initialCategory ? {
    id: initialCategory.id,
    slug: initialCategory.slug || cat,
    name: initialCategory.name,
    icon: initialCategory.icon || null,
    bannerColor: initialCategory.banner_color || null,
    tint: ssrBanner?.tint || null,
    bannerAccent: ssrBanner?.accent || null,
    count: Number(initialCategory.products_count ?? initialCategory.count ?? 0) || 0,
  } : null);

  // Selected subcategory stays inside this category view so the category
  // banner remains visible with the chosen subcategory highlighted.
  const [selectedSub, setSelectedSub] = useState(!isDeals ? (sub || null) : null);
  const [feedCategoryId, setFeedCategoryId] = useState(null);
  const [dealsConfig, setDealsConfig] = useState(DEFAULT_DEALS);

  useEffect(() => {
    setSelectedSub(!isDeals ? (sub || null) : null);
    setFeedCategoryId(null);
  }, [cat, sub, isDeals]);

  const selectSub = (nextSlug) => {
    const normalized = nextSlug || null;
    setSelectedSub(normalized);
    if (typeof window !== 'undefined' && cat && !isAll && !isSpecialFeed) {
      const targetPath = normalized
        ? `/shop/${encodeURIComponent(cat)}/${encodeURIComponent(normalized)}`
        : `/shop/${encodeURIComponent(cat)}`;
      if (window.location.pathname !== targetPath) {
        window.history.replaceState(window.history.state, '', targetPath + window.location.search);
      }
    }
  };

  useEffect(() => {
    if (!isDeals) return;
    let active = true;
    contentApi.page(DEALS_CONTENT_SLUG)
      .then(entry => { if (active && entry) setDealsConfig(parseDeals(entry)); })
      .catch(() => {});
    return () => { active = false; };
  }, [isDeals]);

  const activeDeals = useMemo(() => dealsConfig.filter(d => d.active !== false), [dealsConfig]);
  const selectedDeal = isDeals && sub ? activeDeals.find(d => d.slug === sub || d.id === sub) : null;

  // Build normalized subcategory list for the current department from either
  // StoreProvider's SUBCATS/SUBCAT_IDS or SSR's initialCategory.subcategories.
  const categorySubs = useMemo(() => {
    if (!meta || isAll || isSpecialFeed) return [];
    const storeNames = (SUBCATS && SUBCATS[meta.slug]) || [];
    if (storeNames.length > 0) {
      return storeNames.map(name => ({
        id: SUBCAT_IDS[`${meta.slug}/${name}`],
        name,
        slug: subSlugify(name),
      }));
    }
    const ssrSubs = Array.isArray(initialCategory?.subcategories) ? initialCategory.subcategories : [];
    return ssrSubs.map(s => ({
      id: s.id,
      name: s.name,
      slug: s.slug || subSlugify(s.name),
    }));
  }, [meta, isAll, isSpecialFeed, initialCategory, catalogVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeSubObj = !isDeals && selectedSub
    ? (categorySubs.find(s => s.slug === selectedSub || subSlugify(s.name) === selectedSub)
      || (initialSubcategory && (initialSubcategory.slug === selectedSub || subSlugify(initialSubcategory.name) === selectedSub)
        ? { id: initialSubcategory.id, name: initialSubcategory.name, slug: selectedSub }
        : null))
    : null;

  const subInfo = activeSubObj
    ? { label: activeSubObj.name, parent: cat, id: activeSubObj.id, slug: activeSubObj.slug }
    : (!isDeals && selectedSub ? getSubcatIndex()[cat + '/' + selectedSub] : null);

  // All catalog views (All, Category, Subcategory, Deals, New Arrivals,
  // Trending) query the real backend with server-driven pagination so every
  // page shows complete products and accurate page counts. Only a curated
  // CMS sub-deal with explicitly pinned product IDs falls back to client mode.
  let base = null;
  let source = null;
  let defaultSort = null;
  if (isDeals) {
    if (selectedDeal && Array.isArray(selectedDeal.productIds) && selectedDeal.productIds.length > 0) {
      const seen = new Set();
      const merged = [];
      const pushIfDiscounted = (p) => {
        if (p && hasProductDiscount(p) && !seen.has(p.id)) {
          seen.add(p.id);
          merged.push(p);
        }
      };
      selectedDeal.productIds.forEach(id => pushIfDiscounted(byId(id)));
      if (selectedDeal.id === 'flash-sales' || selectedDeal.slug === 'flash-sales') {
        PRODUCTS.filter(p => isExpiringWithinDays(p, 3)).forEach(pushIfDiscounted);
      }
      const catFiltered = feedCategoryId != null ? merged.filter(p => p.categoryId === feedCategoryId) : merged;
      if (merged.length > 0) {
        base = catFiltered;
      } else {
        source = { on_sale: 1, ...(feedCategoryId != null ? { category_id: feedCategoryId } : {}) };
      }
    } else {
      source = { on_sale: 1, ...(feedCategoryId != null ? { category_id: feedCategoryId } : {}) };
    }
  } else if (isNew) {
    source = feedCategoryId != null ? { category_id: feedCategoryId } : {};
    defaultSort = 'new';
  } else if (isTrending) {
    source = { bestseller: 1, ...(feedCategoryId != null ? { category_id: feedCategoryId } : {}) };
  } else if (isTopPicks) {
    source = { top_picks: 1, ...(feedCategoryId != null ? { category_id: feedCategoryId } : {}) };
    defaultSort = 'relevance';
  } else {
    const resolvedCatId = isAll ? undefined : meta?.id;
    const resolvedSubId = activeSubObj?.id ?? (subInfo ? SUBCAT_IDS[`${cat}/${subInfo.label}`] : undefined);
    source = {
      ...(resolvedCatId != null ? { category_id: resolvedCatId } : (!isAll && cat ? { category_slug: cat } : {})),
      ...(resolvedSubId != null ? { subcategory_id: resolvedSubId } : (!isDeals && selectedSub ? { subcategory_slug: selectedSub } : {})),
    };
  }

  const title = selectedDeal ? selectedDeal.title : subInfo ? subInfo.label : isDeals ? 'Deals & Offers' : isNew ? 'New Arrivals' : isTrending ? 'Trending This Week' : isTopPicks ? 'Top Picks' : isAll ? 'All Products' : (meta?.name || 'Shop');
  const eyebrow = selectedDeal ? (selectedDeal.eyebrow || 'Deals & Offers') : subInfo ? ((meta?.name) || 'Category') : isDeals ? 'Limited time' : isNew ? 'Just landed' : isTrending ? 'Best sellers' : isTopPicks ? 'Curated for you' : meta ? 'Category' : 'Catalog';

  // Breadcrumbs: Home > Category_name > Subcategory_name when a subcategory is
  // active (clicking Category_name clears the subcategory in place).
  const breadcrumbs = meta && subInfo
    ? [
        { label: 'Home', to: ['home'] },
        { label: meta.name, onClick: () => selectSub(null) },
        { label: subInfo.label },
      ]
    : [{ label: 'Home', to: ['home'] }, { label: title }];

  // Sidebar category / subcategory navigator:
  // - On a category page: lets users pick subcategories in place + jump back to All categories
  // - On All Products / Deals / New / Trending: lets users select any category
  const topNav = meta && !isAll && !isSpecialFeed ? (
    <div className="filter-block" style={{ paddingTop: 0, borderTop: 'none' }}>
      <div className="filter-head">
        <h5>Subcategories</h5>
        <button type="button" className="link-btn" onClick={() => go('shop', 'all')}>All categories</button>
      </div>
      <div className="shop-cat-list">
        <button
          type="button"
          className={'shop-cat-item' + (!selectedSub ? ' on' : '')}
          onClick={() => selectSub(null)}
        >
          <span>All {meta.name}</span>
          {meta.count > 0 && <small>{meta.count.toLocaleString()}</small>}
        </button>
        {categorySubs.map(s => {
          const isOn = selectedSub === s.slug || (subInfo && subInfo.label === s.name);
          return (
            <button
              type="button"
              key={s.slug}
              className={'shop-cat-item' + (isOn ? ' on' : '')}
              onClick={() => selectSub(isOn ? null : s.slug)}
            >
              <span>{s.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  ) : CATEGORIES.length > 0 ? (
    <div className="filter-block" style={{ paddingTop: 0, borderTop: 'none' }}>
      <div className="filter-head">
        <h5>Categories</h5>
      </div>
      <div className="shop-cat-list">
        <button
          type="button"
          className={'shop-cat-item' + ((isSpecialFeed ? feedCategoryId == null : isAll) ? ' on' : '')}
          onClick={() => (isSpecialFeed ? setFeedCategoryId(null) : go('shop', 'all'))}
        >
          <span>All categories</span>
        </button>
        {CATEGORIES.map(c => {
          const isOn = isSpecialFeed ? feedCategoryId === c.id : cat === c.slug;
          return (
            <button
              type="button"
              key={c.slug}
              className={'shop-cat-item' + (isOn ? ' on' : '')}
              onClick={() => (isSpecialFeed ? setFeedCategoryId(isOn ? null : c.id) : go('shop', c.slug))}
            >
              <span>{c.name}</span>
              {c.count > 0 && <small>{c.count.toLocaleString()}</small>}
            </button>
          );
        })}
      </div>
    </div>
  ) : null;

  return (
    <>
      {meta && !isAll && !isSpecialFeed && (
        <CategoryBanner
          meta={meta}
          subs={categorySubs}
          selectedSub={selectedSub}
          selectedSubName={subInfo?.label || null}
          onSelectSub={selectSub}
        />
      )}
      {isDeals && activeDeals.length > 0 && (
        <div className="wrap" style={{ paddingTop: 22 }}>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className={'chip' + (!selectedDeal ? ' on' : '')} onClick={() => go('shop', 'deals')}>All Deals</button>
            {activeDeals.map(d => (
              <button key={d.id} className={'chip' + (selectedDeal?.id === d.id ? ' on' : '')} onClick={() => go('shop', `deals/${d.slug}`)}>
                {d.title}
              </button>
            ))}
          </div>
        </div>
      )}
      <ShopShell
        baseList={base}
        source={source}
        defaultSort={defaultSort}
        title={title}
        eyebrow={eyebrow}
        crumbLabel={title}
        breadcrumbs={breadcrumbs}
        topNav={topNav}
      />
    </>
  );
}

export function CategoryBanner({ meta, subs: propSubs, selectedSub = null, selectedSubName = null, onSelectSub }) {
  const { go } = useStore();
  const subs = Array.isArray(propSubs) && propSubs.length > 0
    ? propSubs
    : ((SUBCATS && SUBCATS[meta.slug]) || []).map(name => ({ name, slug: subSlugify(name) }));
  const customBanner = bannerColorFor(meta.bannerColor);
  const useAdultDefault = meta.slug === 'adult' && !customBanner;
  const bannerStyle = customBanner
    ? { '--ph-b': customBanner.bg, '--ph-a': customBanner.tint[0], '--cat-accent': customBanner.accent }
    : { '--ph-b': meta.tint?.[1], '--ph-a': meta.tint?.[0] };

  return (
    <div className="wrap" style={{ paddingTop: 22 }}>
      <div className={'cat-banner' + (useAdultDefault ? ' adult-pink' : '') + (customBanner ? ' custom-tint' : '')} style={bannerStyle}>
        <div>
          <span className="eyebrow">{meta.count.toLocaleString()} products</span>
          <h1 style={{ fontSize: 38 }}>{meta.name}</h1>
          {subs.length > 0 && (
            <div className="sub-chips">
              <button
                type="button"
                className={'chip' + (!selectedSub ? ' on' : '')}
                onClick={() => (onSelectSub ? onSelectSub(null) : go('shop', meta.slug))}
              >
                All {meta.name}
              </button>
              {subs.map(s => {
                const isOn = selectedSub === s.slug || (selectedSubName && selectedSubName === s.name);
                return (
                  <button
                    type="button"
                    key={s.slug}
                    className={'chip' + (isOn ? ' on' : '')}
                    onClick={() => (onSelectSub ? onSelectSub(isOn ? null : s.slug) : go('shop', meta.slug, s.slug))}
                  >
                    {s.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <span className="cat-banner-ic"><Icon name={meta.icon || CAT_ICON[meta.slug] || 'grid'} size={64} stroke={1.4} /></span>
      </div>
    </div>
  );
}

export function SearchPage({ q, initialSearch = null }) {
  const { go, query, searchHistory, catalogVersion, loadCatalog } = useStore();
  void catalogVersion;
  const term = (q ?? query ?? '').trim();
  const clean = term.toLowerCase();
  const isBlank = !clean;
  const popular = ['Smartphones', 'Power bank', 'Headphones', 'Sneakers', 'Watches'];
  const [selectedCatId, setSelectedCatId] = useState(null);

  useEffect(() => { setSelectedCatId(null); }, [clean]);
  useEffect(() => {
    if (CATEGORIES.length === 0 && typeof loadCatalog === 'function') {
      loadCatalog();
    }
  }, [loadCatalog]);

  const searchSource = useMemo(() => ({
    ...(!isBlank ? { q: term } : {}),
    ...(selectedCatId != null ? { category_id: selectedCatId } : {}),
  }), [isBlank, term, selectedCatId]);
  const initialPageParams = useMemo(
    () => (isBlank || selectedCatId != null ? null : { q: term, sort: 'relevance', per_page: 30, page: 1 }),
    [isBlank, term, selectedCatId]
  );

  const searchTopNav = CATEGORIES.length > 0 ? (
    <div className="filter-block" style={{ paddingTop: 0, borderTop: 'none' }}>
      <div className="filter-head"><h5>Categories</h5></div>
      <div className="shop-cat-list">
        <button type="button" className={'shop-cat-item' + (selectedCatId == null ? ' on' : '')} onClick={() => setSelectedCatId(null)}>
          <span>All categories</span>
        </button>
        {CATEGORIES.map(c => (
          <button
            type="button"
            key={c.slug}
            className={'shop-cat-item' + (selectedCatId === c.id ? ' on' : '')}
            onClick={() => setSelectedCatId(selectedCatId === c.id ? null : c.id)}
          >
            <span>{c.name}</span>
          </button>
        ))}
      </div>
    </div>
  ) : null;

  // Use server-driven pagination (per_page: 30, summary=1) with optional SSR
  // initialSearch data so direct loads render immediately with zero spinner,
  // and in-app searches show a grid skeleton instead of a full-page loader.
  const hasKnownEmptySsr = !isBlank && initialSearch && Array.isArray(initialSearch.items) && initialSearch.items.length === 0;
  if (hasKnownEmptySsr) {
    return (
      <div className="page page-fade"><div className="wrap">
        <Breadcrumbs items={[{ label: 'Home', to: ['home'] }, { label: 'Search' }]} />
        <h1 style={{ fontSize: 28, margin: '10px 0 4px' }}>No results for “{term}”</h1>
        <p className="muted">We couldn’t find any products matching your search.</p>
        <div className="search-empty">
          <EmptyState icon="search" title="Try something else" body="Check your spelling or explore popular searches below." />
          <div style={{ textAlign: 'center', marginTop: -30 }}>
            <div className="muted" style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 13, marginBottom: 10 }}>POPULAR SEARCHES</div>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              {popular.map(p => <button key={p} className="chip" onClick={() => go('search', encodeURIComponent(p))}>{p}</button>)}
            </div>
          </div>
        </div>
      </div></div>
    );
  }

  return (
    <div className="page page-fade"><div className="wrap">
      <Breadcrumbs items={[{ label: 'Home', to: ['home'] }, { label: 'Search results' }]} />
      <h1 style={{ fontSize: 26, margin: '8px 0 2px' }}>{isBlank ? 'All products' : <>Results for “<span style={{ color: 'var(--primary)' }}>{term}</span>”</>}</h1>
      {!isBlank && searchHistory.length > 0 && (
        <div className="row" style={{ gap: 10, flexWrap: 'wrap', margin: '14px 0 4px' }}>
          <span className="muted" style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 12 }}>RECENT:</span>
          {searchHistory.map(h => <button key={h} className="chip" onClick={() => go('search', encodeURIComponent(h))}>{h}</button>)}
        </div>
      )}
    </div>
      <ShopShell
        key={clean}
        source={searchSource}
        topNav={searchTopNav}
        initialPageData={initialSearch}
        initialPageParams={initialPageParams}
        preserveBaseOrder={!isBlank}
        title={isBlank ? 'All products' : 'Search results'}
        crumbLabel="Search"
        hideChrome
      />
    </div>
  );
}
