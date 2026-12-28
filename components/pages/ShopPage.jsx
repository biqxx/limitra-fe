'use client';
/* LIMITRA, Shop, Category & Search — ported from legacy/pages-shop.jsx */
import { useState, useEffect, useMemo } from 'react';
import { Icon } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';
import { ProductCard, Thumb, REAL_IMG, Stars, Price, Breadcrumbs, EmptyState, ProductGridSkeleton } from '@/components/ui/Shared';
import { Dropdown } from '@/components/forms/Shared';
import { CAT_ICON, subSlugify, getSubcatIndex } from '@/components/chrome/Chrome';
import { PRODUCTS, CATEGORIES, SUBCATS, SUBCAT_IDS, naira, byCat, byId } from '@/lib/data';
import { contentApi, productsApi } from '@/lib/api/endpoints';
import { applyStoredVariants } from '@/lib/variantsStore';
import { mapStorefrontProduct } from '@/lib/productMapper';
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

// Maps this page's sort dropdown onto the real backend's sort_by/sort_dir
// for server mode (id/price/name only — see lib/api.json; a live
// sort_by=rating request is rejected outright). 'relevance'/'new'/'rating'
// all become newest-first since there's no real relevance ranking,
// recency filter, or rating sort server-side.
function sortToServer(sort) {
  if (sort === 'low') return { sort_by: 'price', sort_dir: 'asc' };
  if (sort === 'high') return { sort_by: 'price', sort_dir: 'desc' };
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

// `source` (optional): { category_id, subcategory_id } — when provided, this
// queries the real backend directly via useProductSearch instead of
// filtering `baseList` client-side. Only ShopPage's plain category/
// subcategory/All-Products path uses this (see ShopPage below) — Deals/New/
// Trending/Search still pass a small, already-loaded `baseList` array, since
// the backend has no discount/bestseller/relevance-sort filter to query
// against (confirmed live: a discount_active param is silently ignored, and
// sort_by=rating is rejected outright).
//
// Brand/Rating/On-sale have no backend equivalent at all, so in server mode
// they only narrow whatever page is currently loaded, not the whole
// category — same limitation client mode already has (it only ever sees the
// small PRODUCTS sample), just now correctly scoped per-category instead of
// one global stale cache. Price range and In-stock *are* real backend
// filters, so in server mode those go into the query itself.
function ShopShell({ baseList, source, title, eyebrow, crumbLabel, hideChrome = false, preserveBaseOrder = false }) {
  const { go } = useStore();
  const isServer = !!source;
  const [f, setF] = useState(DEFAULT_FILTERS);
  const [sort, setSort] = useState('relevance');
  const [view, setView] = useState('grid');
  const [page, setPage] = useState(1);
  const [drawer, setDrawer] = useState(false);
  const perPage = 30;

  const serverKey = isServer ? JSON.stringify(source) : null;
  useEffect(() => setPage(1), [f, sort, serverKey]);

  const serverParams = useMemo(() => (isServer ? {
    ...source,
    price_max: f.maxPrice ?? undefined,
    // The backend's in_stock validator only accepts 1/0, not the strings
    // "true"/"false" a JS boolean serializes to (confirmed live: in_stock=true
    // is rejected with a 422 despite the API docs describing it as boolean).
    in_stock: f.inStock ? 1 : undefined,
    per_page: perPage,
    page,
    ...sortToServer(sort),
  } : null), [isServer, serverKey, f.maxPrice, f.inStock, page, sort]);

  const { items: pageItems, pagination, loading: serverLoading } = useProductSearch(serverParams || {}, { enabled: isServer });

  const facetSource = isServer ? pageItems : baseList;
  const brands = useMemo(() => [...new Set(facetSource.map(p => (p.brand || '').trim()).filter(Boolean))].sort(), [facetSource]);
  const priceCap = useMemo(() => Math.max(100000, Math.ceil(Math.max(...facetSource.map(p => p.price), 0) / 100000) * 100000), [facetSource]);

  // Server mode: Brand/Rating/On-sale narrow further (Price/In-stock already
  // applied server-side above) — scoped to this one loaded page.
  const refined = useMemo(() => {
    if (!isServer) return null;
    return pageItems.filter(p =>
      (f.brands.length === 0 || f.brands.includes(p.brand)) &&
      p.rating >= f.minRating &&
      (!f.onSale || p.off > 0)
    );
  }, [isServer, pageItems, f.brands, f.minRating, f.onSale]);

  // Client mode (small baseList): identical to this page's existing behaviour.
  const filtered = useMemo(() => {
    if (isServer) return null;
    let r = baseList.filter(p =>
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
  const shown = isServer ? (refined || []) : (filtered || []).slice((page - 1) * perPage, page * perPage);
  const pages = isServer ? Math.max(1, pagination?.last_page || 1) : Math.max(1, Math.ceil((filtered?.length || 0) / perPage));
  const displayCount = isServer ? (pagination?.total ?? shown.length) : (filtered?.length || 0);
  const activeCount = f.brands.length + (f.onSale ? 1 : 0) + (f.inStock ? 1 : 0) + (f.minRating ? 1 : 0) + (f.maxPrice != null ? 1 : 0);

  return (
    <div className="page page-fade">
      <div className="wrap">
        {!hideChrome && <Breadcrumbs items={[{ label: 'Home', to: ['home'] }, { label: crumbLabel }]} />}
        <div className="shop-head">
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
              width={196}
              options={SORTS.map(([v, l]) => ({ value: v, label: l }))} />

            <div className="view-toggle">
              <button className={view === 'grid' ? 'on' : ''} onClick={() => setView('grid')}><Icon name="grid" size={17} /></button>
              <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}><Icon name="list" size={17} /></button>
            </div>
          </div>
        </div>

        <div className="shop-layout">
          <aside className="shop-side">
            <div className="row between" style={{ marginBottom: 4 }}>
              <h4 style={{ fontSize: 17 }}>Filters</h4>
              {activeCount > 0 && <button className="link-btn" onClick={() => setF(DEFAULT_FILTERS)}>Clear all</button>}
            </div>
            <FilterPanel f={f} setF={setF} brands={brands} priceCap={priceCap} idPrefix="desktop" />
          </aside>

          <div className="shop-main">
            {loading ? (
              <ProductGridSkeleton count={perPage} className="shop-grid" />
            ) : shown.length === 0 ? (
              <EmptyState icon="search" title="No products match your filters" body="Try widening your price range or clearing some filters." action="Clear filters" onAction={() => setF(DEFAULT_FILTERS)} />
            ) : view === 'grid' ? (
              <div className="shop-grid">{shown.map(p => <ProductCard key={p.id} product={p} />)}</div>
            ) : (
              <div className="list-grid">{shown.map(p => <ListCard key={p.id} product={p} />)}</div>
            )}

            {!loading && pages > 1 && (
              <div className="pager">
                <button className="pg" disabled={page === 1} onClick={() => setPage(p => p - 1)}><Icon name="chevleft" size={16} /></button>
                {pagerList(page, pages).map((n, i) => (
                  n === '…'
                    ? <span key={'e' + i} className="pg-gap">…</span>
                    : <button key={n} className={'pg' + (page === n ? ' on' : '')} onClick={() => setPage(n)}>{n}</button>
                ))}
                <button className="pg" disabled={page === pages} onClick={() => setPage(p => p + 1)}><Icon name="chevright" size={16} /></button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className={'scrim' + (drawer ? ' on' : '')} onClick={() => setDrawer(false)} />
      <aside className={'drawer left' + (drawer ? ' on' : '')}>
        <div className="drawer-head"><h3>Filters</h3><button className="icon-btn" onClick={() => setDrawer(false)}><Icon name="close" size={18} /></button></div>
        <div className="drawer-body"><FilterPanel f={f} setF={setF} brands={brands} priceCap={priceCap} idPrefix="mobile" /></div>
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

export function ShopPage({ cat, sub }) {
  const { go } = useStore();
  const isDeals = cat === 'deals';
  const isNew = cat === 'new';
  const isTrending = cat === 'trending';
  const isAll = cat === 'all' || !cat;
  const meta = CATEGORIES.find(c => c.slug === cat);
  const [dealsConfig, setDealsConfig] = useState(DEFAULT_DEALS);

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

  const subInfo = !isDeals && sub ? getSubcatIndex()[cat + '/' + sub] : null;

  // `base` (client mode) is used for Deals/New/Trending — no backend filter
  // exists for discount/bestseller/recency (confirmed live: a
  // discount_active query param is silently ignored, and there's no
  // is_bestseller/is_featured param at all — see lib/api.json), so these
  // stay a best-effort scan over the small catalog sample StoreProvider
  // loads for Home/mega-menu. `source` (server mode) drives the plain
  // category/subcategory/All-Products path, querying the real backend
  // directly — this used to filter that same small PRODUCTS sample via
  // byCat(cat), which only ever covered a tiny fraction of the real
  // catalog's 11,000+ products.
  let base = null;
  let source = null;
  if (isDeals) {
    const seen = new Set();
    const merged = [];
    const pushIfDiscounted = (p) => {
      if (p && hasProductDiscount(p) && !seen.has(p.id)) {
        seen.add(p.id);
        merged.push(p);
      }
    };
    if (selectedDeal) {
      (selectedDeal.productIds || []).forEach(id => pushIfDiscounted(byId(id)));
      if (selectedDeal.id === 'flash-sales' || selectedDeal.slug === 'flash-sales') {
        PRODUCTS.filter(p => isExpiringWithinDays(p, 3)).forEach(pushIfDiscounted);
      }
    } else {
      activeDeals.forEach(d => (d.productIds || []).forEach(id => pushIfDiscounted(byId(id))));
      PRODUCTS.filter(p => isExpiringWithinDays(p, 3)).forEach(pushIfDiscounted);
      PRODUCTS.filter(hasProductDiscount).forEach(pushIfDiscounted);
    }
    base = merged;
  } else if (isNew || isTrending) {
    base = isNew ? PRODUCTS.filter(p => (p.badges || []).includes('new')) : PRODUCTS.filter(p => p.bestseller);
    if (subInfo) base = base.filter(p => p.subcategoryName === subInfo.label);
  } else {
    const subcategoryId = subInfo ? SUBCAT_IDS[`${cat}/${subInfo.label}`] : undefined;
    source = { category_id: isAll ? undefined : meta?.id, subcategory_id: subcategoryId };
  }

  const title = selectedDeal ? selectedDeal.title : subInfo ? subInfo.label : isDeals ? 'Deals & Offers' : isNew ? 'New Arrivals' : isTrending ? 'Trending This Week' : isAll ? 'All Products' : (meta?.name || 'Shop');
  const eyebrow = selectedDeal ? (selectedDeal.eyebrow || 'Deals & Offers') : subInfo ? ((meta?.name) || 'Category') : isDeals ? 'Limited time' : isNew ? 'Just landed' : isTrending ? 'Best sellers' : meta ? 'Category' : 'Catalog';

  return (
    <>
      {meta && !subInfo && <CategoryBanner meta={meta} />}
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
      <ShopShell baseList={base} source={source} title={title} eyebrow={eyebrow} crumbLabel={title} />
    </>
  );
}

export function CategoryBanner({ meta }) {
  const { go } = useStore();
  const subs = ((SUBCATS && SUBCATS[meta.slug]) || []).slice(0, 8);
  return (
    <div className="wrap" style={{ paddingTop: 22 }}>
      <div className={'cat-banner' + (meta.slug === 'adult' ? ' adult-pink' : '')} style={{ '--ph-b': meta.tint?.[1], '--ph-a': meta.tint?.[0] }}>
        <div>
          <span className="eyebrow">{meta.count.toLocaleString()} products</span>
          <h1 style={{ fontSize: 38 }}>{meta.name}</h1>
          <div className="sub-chips">
            {subs.map(s => <button key={s} className="chip" onClick={() => go('shop', meta.slug, subSlugify ? subSlugify(s) : undefined)}>{s}</button>)}
          </div>
        </div>
        <span className="cat-banner-ic"><Icon name={CAT_ICON[meta.slug]} size={64} stroke={1.4} /></span>
      </div>
    </div>
  );
}

export function SearchPage({ q }) {
  const { go, query, catalogVersion, catalogLoading, searchHistory } = useStore();
  const term = q ?? query ?? '';
  const clean = term.toLowerCase().trim();
  const isBlank = !clean;
  const [remoteState, setRemoteState] = useState({ query: '', items: [], failed: false });

  useEffect(() => {
    if (!clean) return;
    let cancelled = false;
    productsApi.list({ q: term.trim(), sort: 'relevance', per_page: 100, summary: 1 })
      .then(res => {
        if (cancelled) return;
        const raw = Array.isArray(res) ? res : res?.items || res?.data?.items || res?.data || [];
        const mapped = applyStoredVariants(raw.map(p => mapStorefrontProduct(p)));
        setRemoteState({ query: clean, items: mapped, failed: false });
      })
      .catch(() => {
        if (!cancelled) setRemoteState({ query: clean, items: [], failed: true });
      });
    return () => { cancelled = true; };
  }, [clean, term]);

  // catalogVersion isn't read inside — it's here so the fallback / blank list
  // recomputes once the async catalog load populates PRODUCTS.
  const localResults = useMemo(() => {
    if (isBlank) return PRODUCTS;
    const words = clean.split(/\s+/).filter(Boolean);
    return PRODUCTS.filter(p => {
      const hay = [p.name, p.brand, p.category, p.subcategoryName, p.desc].filter(Boolean).join(' ').toLowerCase();
      return words.every(w => hay.includes(w));
    });
  }, [clean, isBlank, catalogVersion]);

  const searching = !isBlank && remoteState.query !== clean;
  const results = isBlank || remoteState.failed ? localResults : remoteState.items;
  const popular = ['Smartphones', 'Power bank', 'Headphones', 'Sneakers', 'Watches'];

  if (isBlank && catalogLoading) return <div className="page-loader" role="status"><div className="page-loader-spinner" />Loading products…</div>;
  if (searching) return <div className="page-loader" role="status"><div className="page-loader-spinner" />Searching products…</div>;

  if (results.length === 0) {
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
      <ShopShell key={clean} baseList={results} preserveBaseOrder={!isBlank && !remoteState.failed} title={(isBlank ? 'All products' : 'Search results')} crumbLabel="Search" hideChrome />
    </div>
  );
}
