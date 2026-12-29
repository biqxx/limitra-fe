'use client';
/* Catalog nav group (Products, Inventory, Orders, Coupons) — ported verbatim from
   legacy/admin-sections.jsx. `window.admToast` calls were replaced with `useAdminToast()`;
   `window.__admHL` cross-page highlight was replaced with `useHighlight()` reading
   `useSearchParams().get('highlight')` (see AdminOrders / AdminInventory below). */
import { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { Icon } from '@/components/icons/Icon';
import { Thumb, REAL_IMG } from '@/components/ui/Shared';
import { useStore } from '@/components/store/StoreProvider';
import { naira, CATEGORIES } from '@/lib/data';
import { getVariants, setVariants, applyStoredVariants } from '@/lib/variantsStore';
import { cartesianCombos, defaultSku, groupsFromFlatVariants, stockMapFromFlatVariants } from '@/lib/variants';
import { productsApi, adminCategoriesApi, adminProductsApi, sourcingApi, adminOrdersApi, adminProcurementApi, adminPromotionsApi, adminInventoryApi } from '@/lib/api/endpoints';
import { downloadCsv } from '@/lib/download';
import { hasPermission } from '@/lib/auth/permissions';
import { messageFrom } from '@/lib/api/errors';
import { Kpi } from '@/components/charts/Charts';
import { useAdminToast } from './AdminToastContext';
import { AdmHead, Pager, usePager, AdmSelect, AdmDate, useHighlight, SkeletonRows } from './AdminShared';
import { PriceBreakdown } from './PriceBreakdown';
import { buildThermalReceiptHtml, printThermalReceipt, downloadThermalReceipt, buildShippingLabelHtml, printShippingLabel, downloadShippingLabel } from './ThermalReceipt';

// Confirmed by the spec's own enum (GET /admin/orders' `status` param) — unlike
// most of this API, these request/response shapes look real, though still
// unverified live (see adminOrdersApi in lib/api/endpoints.js).
const ORDER_STATUSES = ['pending_payment', 'confirmed', 'processing', 'shipped', 'in_transit', 'delivered', 'cancelled'];
const ORDER_STATUS_LABEL = {
  pending_payment: 'Pending payment', confirmed: 'Confirmed', processing: 'Processing',
  shipped: 'Shipped', in_transit: 'In transit', delivered: 'Delivered', cancelled: 'Cancelled',
};
const ORDER_STATUS_CLS = {
  pending_payment: 'warn', confirmed: 'info', processing: 'warn',
  shipped: 'info', in_transit: 'info', delivered: 'ok', cancelled: 'bad',
};

function normalizeAdminOrder(o) {
  const items = o.items ?? o.order_items ?? o.line_items;
  const itemCount = o.items_count ?? o.item_count
    ?? (Array.isArray(items) ? items.reduce((s, it) => s + Number(it.quantity ?? it.qty ?? 1), 0) : null) ?? 0;
  const customer = o.customer_name ?? o.customer?.name ?? o.user?.name
    ?? [o.user?.first_name, o.user?.last_name].filter(Boolean).join(' ')
    ?? o.contact_email ?? o.user?.email ?? 'Customer';
  return {
    id: o.id ?? o.order_id ?? o.order_number,
    status: String(o.status ?? 'pending_payment').toLowerCase(),
    paymentStatus: o.payment_status,
    customer,
    date: o.created_at ?? o.date,
    itemCount,
    total: Number(o.order_total ?? (Number(o.total ?? o.total_amount ?? o.grand_total ?? o.amount ?? 0) + Number(o.credit_total ?? 0))),
    procurementSummary: o.procurement_summary || null,
    raw: o,
  };
}

/* ---------- PRODUCTS ---------- */
/* module-scope, mirrors the legacy `window.ADMIN_EXTRA_CATS` mutable global */
let ADMIN_EXTRA_CATS = [];

// GET /admin/products (adminProductsApi, lib/api/endpoints.js) returns the full
// backend record — brand, sku, status (draft/active/archived), compare_at_price,
// is_featured, etc. — none of which the public OpenAPI spec documents. Mapped
// here into the flat shape this table/drawer already expect; `_raw` keeps the
// untouched record around for anything not mapped.
// `variants` on the real backend is a FLAT array of per-SKU records —
// confirmed live via a 422 on POST /admin/products: "variants.0.sku",
// "variants.0.attributes" and "variants.0.stock" are each required — NOT the
// {name,type,options:[...]} "attribute group" shape this admin's authoring UI
// uses (one group per dimension, e.g. Colour/Storage, each option optionally
// carrying its own price override). The two are reconciled below: `variants`
// stays the authoring-group shape (from lib/variantsStore.js, since the
// backend doesn't store colour swatches or per-option price overrides), while
// `variantStock` carries the real sku/stock per attribute-combination, keyed
// by comboKey() so it survives regardless of group ordering. saveAdminProduct
// cross-multiplies the groups with variantStock to build the flat payload the
// backend actually validates.
const normalizeCreator = (p) => {
  if (!p) return null;
  if (p.creator && typeof p.creator === 'object') {
    return {
      id: p.creator.id ?? p.created_by ?? null,
      username: p.creator.username || '',
      name: p.creator.name || p.creator.username || '',
      email: p.creator.email || '',
      role: p.creator.role || '',
    };
  }
  if (p.created_by != null) {
    return { id: p.created_by, username: '', name: `User #${p.created_by}`, email: '', role: '' };
  }
  return null;
};

export const mapAdminProduct = (p) => {
  const flatVariants = Array.isArray(p.variants) ? p.variants.filter(v => v && typeof v === 'object') : [];
  const backendGroups = groupsFromFlatVariants(flatVariants, Number(p.price) || 0);
  const localGroups = getVariants(p.id);
  const firstImg = Array.isArray(p.images) ? p.images[0] : null;
  const imageUrl = typeof firstImg === 'string' ? firstImg : firstImg?.url || firstImg?.path;
  if (p.id && imageUrl && !REAL_IMG[p.id]) REAL_IMG[p.id] = imageUrl;
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    brand: p.brand || '',
    price: Number(p.price) || 0,
    was: Number(p.compare_at_price) || 0,
    discountActive: Boolean(p.discount_active),
    discountPercentage: Number(p.discount_percentage) || 0,
    discountStartsAt: p.discount_starts_at || null,
    discountEndsAt: p.discount_ends_at || null,
    stock: p.stock ?? 0,
    category: p.category?.slug || '',
    categoryId: p.category?.id ?? p.category_id ?? null,
    categoryName: p.category?.name || '',
    subcategoryId: p.subcategory?.id ?? p.subcategory_id ?? null,
    subcategoryName: p.subcategory?.name || '',
    status: p.status || 'draft',
    desc: p.description || '',
    variants: backendGroups.length ? backendGroups : localGroups,
    variantsCount: Number(p.variants_count ?? flatVariants.length) || 0,
    sourcesCount: Number(p.sources_count ?? (Array.isArray(p.sources) ? p.sources.length : 0)) || 0,
    variantStock: stockMapFromFlatVariants(flatVariants),
    creator: normalizeCreator(p),
    createdAt: p.created_at || null,
    commissionOverrides: p.commission_overrides || null,
    profitNgn: p.profit_ngn != null ? Number(p.profit_ngn) : null,
    _raw: p,
  };
};

export const productToDraft = (p) => ({
  id: p.id,
  name: p.name,
  brand: p.brand,
  price: p.price,
  category: p.category,
  categoryId: p.categoryId ?? p._raw?.category?.id ?? p._raw?.category_id ?? null,
  subcategoryId: p.subcategoryId ?? p._raw?.subcategory?.id ?? p._raw?.subcategory_id ?? null,
  subcategoryName: p.subcategoryName || p._raw?.subcategory?.name || '',
  status: p.status,
  desc: p.desc,
  _stock: p.stock,
  variants: p.variants,
  variantsCount: p.variantsCount,
  variantStock: p.variantStock,
  creator: p.creator || null,
  createdAt: p.createdAt || null,
  commissionOverrides: p.commissionOverrides || p._raw?.commission_overrides || null,
  profitNgn: p.profitNgn ?? (p._raw?.profit_ngn != null ? Number(p._raw.profit_ngn) : null),
  _raw: p._raw,
});

const pricingIssueMessage = (source) => {
  const reasons = source?.current_price_quote?.blocked_reasons || [];
  const missing = source?.current_price_quote?.missing_inputs || [];
  const labels = {
    delivery_above_limit: 'supplier delivery exceeds the configured limit',
    weight_above_limit: 'supplier weight exceeds the configured limit',
    supplier_price: 'supplier price',
    supplier_currency: 'supplier currency',
    delivery_days_max: 'maximum delivery time',
  };

  if (reasons.length) {
    return `Cannot activate this product: ${reasons.map(reason => labels[reason] || reason.replaceAll('_', ' ')).join(', ')}.`;
  }
  if (missing.length) {
    return `Cannot activate this product until you add: ${missing.map(field => labels[field] || field.replaceAll('_', ' ')).join(', ')}.`;
  }
  return 'Recalculate and approve the supplier price before activating this product.';
};

// Shared by AdminProducts' own editor and AdminSourcing's "Review product"
// modal (reviewing a just-imported product without leaving the Sourcing
// page) — builds the request body, runs the sourced-pricing approval flow
// when publishing a sourced product, creates or updates the product, and
// persists variants (see mapAdminProduct's comment on why both the real
// field and the localStorage fallback are written). Returns the product id
// on success, or null if blocked (pricing issue) — caller decides what to
// do next (close a drawer, reload a list, etc.), this never does either.
function invalidateStorefrontCatalogCache() {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem('lim_catalog_cache_v1');
    sessionStorage.removeItem('lim_catalog_cache_v2');
    sessionStorage.removeItem('lim_catalog_cache_v3');
    sessionStorage.removeItem('lim_catalog_cache_v4');
  } catch (e) {}
  window.dispatchEvent(new Event('lim:catalog-dirty'));
}

function editableVariantCombos(groups, variantStock) {
  const combos = cartesianCombos(groups);
  const existing = Object.values(variantStock || {}).filter((record) => record.id);
  if (!existing.length) return combos;

  const knownOptions = new Map();
  for (const record of existing) {
    for (const [name, value] of Object.entries(record.attributes || {})) {
      if (!knownOptions.has(name)) knownOptions.set(name, new Set());
      knownOptions.get(name).add(String(value));
    }
  }

  return combos.filter(({ key, attributes }) => variantStock[key] !== undefined
    || Object.entries(attributes).some(([name, value]) => !knownOptions.get(name)?.has(String(value)))
    || existing.some((record) => Object.keys(record.attributes || {}).length > Object.keys(attributes).length
      && Object.entries(attributes).every(([name, value]) => String(record.attributes[name]) === String(value))));
}

export async function saveAdminProduct(d, toast) {
  const catObj = [...CATEGORIES, ...ADMIN_EXTRA_CATS].find(c => c.slug === d.category);
  const sources = d._raw?.sources || [];
  const sourced = Boolean(sources.length);
  const optionPriceFor = (groupName, optLabel) => {
    const grp = (d.variants || []).find(g => g?.name === groupName);
    if (!grp) return null;
    const opt = (grp.options || []).find(o => (grp.type === 'color' ? o.name : o.label) === optLabel);
    return opt?.price != null && Number(opt.price) > 0 ? Number(opt.price) : null;
  };
  const basePrice = Number(d.price) || 0;
  const variantsPayload = editableVariantCombos(d.variants, d.variantStock).map(c => {
    const rec = d.variantStock?.[c.key] || {};
    let resolvedPrice = rec.price != null && Number(rec.price) > 0 ? Number(rec.price) : null;
    Object.entries(c.attributes || {}).forEach(([gName, optVal]) => {
      const op = optionPriceFor(gName, optVal);
      if (op != null && op > 0) resolvedPrice = op;
    });
    if (resolvedPrice == null && basePrice > 0) resolvedPrice = basePrice;

    const item = {
      ...(rec.id != null && { id: rec.id }),
      sku: String(rec.sku || defaultSku(d.name, c.attributes)).trim(),
      attributes: c.attributes,
      price: resolvedPrice,
      stock: rec.stock !== '' && rec.stock != null ? Math.max(0, Number(rec.stock) || 0) : Math.max(0, Number(d._stock) || 0),
    };
    if (Array.isArray(rec.images) && rec.images.length) {
      item.images = rec.images.map(img => (typeof img === 'string' ? img : img?.url || img?.path)).filter(Boolean);
    }
    return item;
  });
  const categoryId = d.categoryId != null && d.categoryId !== ''
    ? Number(d.categoryId)
    : (catObj?.id ?? d._raw?.category?.id);
  const subcategoryId = d.subcategoryId != null && d.subcategoryId !== ''
    ? Number(d.subcategoryId)
    : null;
  const body = { category_id: categoryId, subcategory_id: subcategoryId, name: d.name.trim(), brand: d.brand.trim(), description: d.desc || '', stock: Number(d._stock) || 0, status: d.status || 'draft', variants: variantsPayload };
  if (!sourced) body.price = Number(d.price) || 0;
  if (d.commissionDraft && typeof d.commissionDraft === 'object') {
    const overrides = {};
    ['affiliate', 'microstore', 'celebrity_store'].forEach((ch) => {
      const entry = d.commissionDraft[ch];
      if (!entry) return;
      const raw = String(entry.rate_percent ?? '').trim();
      overrides[ch] = raw === ''
        ? { rate_percent: null, apply_volume_tiers: false }
        : { rate_percent: Number(raw), apply_volume_tiers: Boolean(entry.apply_volume_tiers) };
    });
    body.commission_overrides = overrides;
  }

  let productId = d.id;
  if (d._new) {
    const created = await adminProductsApi.create(body);
    productId = created?.id ?? productId;
    toast(d.status === 'active' ? 'Product created and published' : 'Product created');
  } else {
    if (body.status === 'active' && sourced) {
      const unapprovable = sources.find(source => !['approved', 'pending_approval'].includes(source.pricing_status));
      if (unapprovable) {
        toast(pricingIssueMessage(unapprovable));
        return null;
      }
      for (const source of sources.filter(source => source.pricing_status === 'pending_approval')) {
        await sourcingApi.approvePrice(source.id, source.current_price_quote?.id);
      }
    }
    await adminProductsApi.update(d.id, body);
    toast(body.status === 'active' ? 'Price approved and product published' : 'Changes saved');
  }
  if (productId != null) setVariants(productId, d.variants || []);
  invalidateStorefrontCatalogCache();
  return productId;
}

// /admin/products/[id] renders this same list page with that product's edit
// drawer pre-opened (see app/admin/products/[id]/page.js) rather than being a
// separate detail page — matches every other admin section, which only ever
// has one flat list + an inline drawer, never a per-record route.
const PRODUCTS_FILTER_STORAGE_KEY = 'lim_admin_products_filters_v1';
const PRODUCTS_PAGE_LOAD_ID = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const DEFAULT_PRODUCT_FILTERS = {
  q: '',
  categoryId: 'all',
  subcategoryId: 'all',
  sort: 'featured',
  stat: 'All status',
  stockStat: 'All stock',
  source: 'all',
  pricingStatus: 'all',
  syncStatus: 'all',
  brand: '',
  createdBy: 'all',
  createdFrom: '',
  createdTo: '',
  onSale: false,
  featuredOnly: false,
  bestsellerOnly: false,
  hasCommissionOverride: false,
  hasVariants: false,
  missingImages: false,
  minPrice: '',
  maxPrice: '',
  minDiscount: '',
  maxDiscount: '',
  commissionChannel: 'affiliate',
  minCommission: '',
  maxCommission: '',
  profitMode: 'profit',
  minProfit: '',
  maxProfit: '',
  moreFiltersOpen: false,
  page: 1,
  perPage: 10,
};

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    try {
      window.localStorage.removeItem(PRODUCTS_FILTER_STORAGE_KEY);
    } catch {}
  });
}

function readSavedProductFilters() {
  if (typeof window === 'undefined') return DEFAULT_PRODUCT_FILTERS;
  try {
    const raw = window.localStorage.getItem(PRODUCTS_FILTER_STORAGE_KEY);
    if (!raw) return DEFAULT_PRODUCT_FILTERS;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.pageLoadId !== PRODUCTS_PAGE_LOAD_ID) {
      window.localStorage.removeItem(PRODUCTS_FILTER_STORAGE_KEY);
      return DEFAULT_PRODUCT_FILTERS;
    }
    const saved = parsed.filters && typeof parsed.filters === 'object' ? parsed.filters : {};
    return {
      ...DEFAULT_PRODUCT_FILTERS,
      ...saved,
      page: Math.max(1, Number(saved.page) || 1),
      perPage: Math.max(1, Number(saved.perPage) || DEFAULT_PRODUCT_FILTERS.perPage),
    };
  } catch {
    return DEFAULT_PRODUCT_FILTERS;
  }
}

function writeSavedProductFilters(filters) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      PRODUCTS_FILTER_STORAGE_KEY,
      JSON.stringify({ pageLoadId: PRODUCTS_PAGE_LOAD_ID, filters }),
    );
  } catch {}
}

function parseNonNegativeNumber(val) {
  const trimmed = String(val ?? '').trim();
  if (trimmed === '') return null;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function parseFiniteNumber(val) {
  const trimmed = String(val ?? '').trim();
  if (trimmed === '') return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function AdminProducts({ editId }) {
  const addToast = useAdminToast();
  const [init] = useState(readSavedProductFilters);
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [categories, setCategories] = useState([]);
  const [filterOptions, setFilterOptions] = useState({ creators: [], brands: [] });
  const [q, setQ] = useState(init.q);
  const [debouncedQ, setDebouncedQ] = useState(init.q);
  const [categoryId, setCategoryId] = useState(init.categoryId);
  const [subcategoryId, setSubcategoryId] = useState(init.subcategoryId);
  const [sort, setSort] = useState(init.sort);
  const [stat, setStat] = useState(init.stat);
  const [stockStat, setStockStat] = useState(init.stockStat);
  const [source, setSource] = useState(init.source);
  const [pricingStatus, setPricingStatus] = useState(init.pricingStatus);
  const [syncStatus, setSyncStatus] = useState(init.syncStatus);
  const [brand, setBrand] = useState(init.brand);
  const [debouncedBrand, setDebouncedBrand] = useState(init.brand);
  const [createdBy, setCreatedBy] = useState(init.createdBy);
  const [createdFrom, setCreatedFrom] = useState(init.createdFrom);
  const [createdTo, setCreatedTo] = useState(init.createdTo);
  const [onSale, setOnSale] = useState(Boolean(init.onSale));
  const [featuredOnly, setFeaturedOnly] = useState(Boolean(init.featuredOnly));
  const [bestsellerOnly, setBestsellerOnly] = useState(Boolean(init.bestsellerOnly));
  const [hasCommissionOverride, setHasCommissionOverride] = useState(Boolean(init.hasCommissionOverride));
  const [hasVariants, setHasVariants] = useState(Boolean(init.hasVariants));
  const [missingImages, setMissingImages] = useState(Boolean(init.missingImages));
  const [minPrice, setMinPrice] = useState(init.minPrice);
  const [maxPrice, setMaxPrice] = useState(init.maxPrice);
  const [minDiscount, setMinDiscount] = useState(init.minDiscount);
  const [maxDiscount, setMaxDiscount] = useState(init.maxDiscount);
  const [commissionChannel, setCommissionChannel] = useState(init.commissionChannel);
  const [minCommission, setMinCommission] = useState(init.minCommission);
  const [maxCommission, setMaxCommission] = useState(init.maxCommission);
  const [profitMode, setProfitMode] = useState(init.profitMode);
  const [minProfit, setMinProfit] = useState(init.minProfit);
  const [maxProfit, setMaxProfit] = useState(init.maxProfit);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(Boolean(init.moreFiltersOpen));
  const [debouncedRanges, setDebouncedRanges] = useState(() => ({
    minPrice: init.minPrice,
    maxPrice: init.maxPrice,
    minDiscount: init.minDiscount,
    maxDiscount: init.maxDiscount,
    minCommission: init.minCommission,
    maxCommission: init.maxCommission,
    minProfit: init.minProfit,
    maxProfit: init.maxProfit,
  }));
  const [page, setPage] = useState(init.page);
  const [perPage, setPerPage] = useState(init.perPage);
  const [pagination, setPagination] = useState({
    current_page: init.page,
    last_page: 1,
    total_pages: 1,
    per_page: init.perPage,
    total: 0,
    from: 0,
    to: 0,
  });
  const [editing, setEditing] = useState(null); // product being edited
  const [bulk, setBulk] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [selectedMap, setSelectedMap] = useState(() => new Map());
  const [selectingAll, setSelectingAll] = useState(false);
  const [bulkDiscount, setBulkDiscount] = useState(null);
  const [bulkStatus, setBulkStatus] = useState(null);
  const [bulkRecalc, setBulkRecalc] = useState(null);
  const [bulkQueueBusy, setBulkQueueBusy] = useState(false);
  const requestIdRef = useRef(0);
  const editReqIdRef = useRef(0);
  const t = (m) => addToast(m);

  const loadCategories = useCallback(async () => {
    try {
      const res = await adminCategoriesApi.list();
      const list = Array.isArray(res) ? res : res?.items || res?.data || [];
      setCategories(list);
    } catch {
      setCategories([]);
    }
  }, []);

  useEffect(() => {
    loadCategories();
    adminProductsApi.filterOptions().then((res) => {
      const data = res?.data ?? res ?? {};
      setFilterOptions({
        creators: Array.isArray(data.creators) ? data.creators : [],
        brands: Array.isArray(data.brands) ? data.brands : [],
      });
    }).catch(() => {});
  }, [loadCategories]);

  useEffect(() => {
    writeSavedProductFilters({
      q,
      categoryId,
      subcategoryId,
      sort,
      stat,
      stockStat,
      source,
      pricingStatus,
      syncStatus,
      brand,
      createdBy,
      createdFrom,
      createdTo,
      onSale,
      featuredOnly,
      bestsellerOnly,
      hasCommissionOverride,
      hasVariants,
      missingImages,
      minPrice,
      maxPrice,
      minDiscount,
      maxDiscount,
      commissionChannel,
      minCommission,
      maxCommission,
      profitMode,
      minProfit,
      maxProfit,
      moreFiltersOpen,
      page,
      perPage,
    });
  }, [
    q, categoryId, subcategoryId, sort, stat, stockStat,
    source, pricingStatus, syncStatus, brand, createdBy, createdFrom, createdTo,
    onSale, featuredOnly, bestsellerOnly, hasCommissionOverride, hasVariants, missingImages,
    minPrice, maxPrice, minDiscount, maxDiscount, commissionChannel, minCommission, maxCommission,
    profitMode, minProfit, maxProfit, moreFiltersOpen, page, perPage,
  ]);

  const firstDebounce = useRef(true);
  useEffect(() => {
    if (firstDebounce.current) {
      firstDebounce.current = false;
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedQ(q);
      setDebouncedBrand(brand);
      setDebouncedRanges((prev) => (
        prev.minPrice === minPrice
        && prev.maxPrice === maxPrice
        && prev.minDiscount === minDiscount
        && prev.maxDiscount === maxDiscount
        && prev.minCommission === minCommission
        && prev.maxCommission === maxCommission
        && prev.minProfit === minProfit
        && prev.maxProfit === maxProfit
          ? prev
          : { minPrice, maxPrice, minDiscount, maxDiscount, minCommission, maxCommission, minProfit, maxProfit }
      ));
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [q, brand, minPrice, maxPrice, minDiscount, maxDiscount, minCommission, maxCommission, minProfit, maxProfit]);

  const buildQueryParams = useCallback((overridePage, overridePerPage) => {
    const sortMap = {
      featured: { sort_by: 'created_at', sort_dir: 'desc' },
      'price-low': { sort_by: 'price', sort_dir: 'asc' },
      'price-high': { sort_by: 'price', sort_dir: 'desc' },
      'name-az': { sort_by: 'name', sort_dir: 'asc' },
      'stock-low': { sort_by: 'stock', sort_dir: 'asc' },
      'stock-high': { sort_by: 'stock', sort_dir: 'desc' },
    };
    const stockMap = {
      'In stock': 'in_stock',
      'Low stock': 'low_stock',
      'Out of stock': 'out_of_stock',
    };
    const chosenSort = sortMap[sort] || sortMap.featured;
    const useRelevance = Boolean(debouncedQ.trim()) && sort === 'featured';
    const params = {
      page: overridePage ?? page,
      per_page: overridePerPage ?? perPage,
      summary: 1,
      sort_by: useRelevance ? 'relevance' : chosenSort.sort_by,
      ...(useRelevance ? {} : { sort_dir: chosenSort.sort_dir }),
    };
    if (debouncedQ.trim()) params.q = debouncedQ.trim();
    if (categoryId !== 'all') params.category_id = Number(categoryId);
    if (subcategoryId !== 'all') params.subcategory_id = Number(subcategoryId);
    if (stat !== 'All status') params.status = stat.toLowerCase();
    if (stockMap[stockStat]) params.stock_status = stockMap[stockStat];
    if (source !== 'all') params.source = source;
    if (pricingStatus !== 'all') params.pricing_status = pricingStatus;
    if (syncStatus !== 'all') params.sync_status = syncStatus;
    if (debouncedBrand.trim()) params.brand = debouncedBrand.trim();
    if (createdBy !== 'all') params.created_by = Number(createdBy);
    if (createdFrom) params.created_from = createdFrom;
    if (createdTo) params.created_to = createdTo;
    if (onSale) params.on_sale = 1;
    if (featuredOnly) params.is_featured = 1;
    if (bestsellerOnly) params.is_bestseller = 1;
    if (hasCommissionOverride) params.has_commission_override = 1;
    if (hasVariants) params.has_variants = 1;
    if (missingImages) params.missing_images = 1;
    const minP = parseNonNegativeNumber(debouncedRanges.minPrice);
    const maxP = parseNonNegativeNumber(debouncedRanges.maxPrice);
    const minD = parseNonNegativeNumber(debouncedRanges.minDiscount);
    const maxD = parseNonNegativeNumber(debouncedRanges.maxDiscount);
    const minC = parseNonNegativeNumber(debouncedRanges.minCommission);
    const maxC = parseNonNegativeNumber(debouncedRanges.maxCommission);
    const minProf = parseFiniteNumber(debouncedRanges.minProfit);
    const maxProf = parseFiniteNumber(debouncedRanges.maxProfit);
    if (minP !== null) params.min_price = minP;
    if (maxP !== null) params.max_price = maxP;
    if (minD !== null) params.min_discount = Math.min(100, minD);
    if (maxD !== null) params.max_discount = Math.min(100, maxD);
    if (minC !== null || maxC !== null) {
      params.commission_channel = commissionChannel;
      if (minC !== null) params.min_commission = Math.min(100, minC);
      if (maxC !== null) params.max_commission = Math.min(100, maxC);
    }
    if (profitMode === 'margin') {
      if (minProf !== null) params.min_margin = Math.max(-1000, Math.min(100, minProf));
      if (maxProf !== null) params.max_margin = Math.max(-1000, Math.min(100, maxProf));
    } else {
      if (minProf !== null) params.min_profit = minProf;
      if (maxProf !== null) params.max_profit = maxProf;
    }
    return params;
  }, [
    page, perPage, sort, debouncedQ, categoryId, subcategoryId, stat, stockStat,
    source, pricingStatus, syncStatus, debouncedBrand, createdBy, createdFrom, createdTo,
    onSale, featuredOnly, bestsellerOnly, hasCommissionOverride, hasVariants, missingImages,
    debouncedRanges, commissionChannel, profitMode,
  ]);

  // The admin's OWN catalog, not the storefront's — productsApi.list() (what
  // StoreProvider's catalog loader feeds PRODUCTS from) always filters to
  // status:"active" only, for every caller, with no override, even an admin
  // token. A freshly created product defaults to "draft" and would never show
  // up there — this is why a just-created product "disappeared" on refresh.
  const loadProducts = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    try {
      const res = await adminProductsApi.list(buildQueryParams());
      if (reqId !== requestIdRef.current) return;
      const raw = Array.isArray(res) ? res : res?.items || res?.data?.items || res?.data || [];
      const mapped = raw.map(mapAdminProduct);
      setItems(mapped);
      const pg = res?.pagination || res?.data?.pagination || {};
      const total = Number(pg.total ?? mapped.length) || 0;
      const currentPer = Number(pg.per_page ?? perPage) || perPage;
      const totalPages = Math.max(1, Number(pg.total_pages ?? pg.last_page ?? Math.ceil(total / currentPer)) || 1);
      const currentPage = Math.max(1, Number(pg.current_page ?? page) || 1);
      setPagination({
        current_page: currentPage,
        last_page: totalPages,
        total_pages: totalPages,
        per_page: currentPer,
        total,
        from: Number(pg.from ?? 0) || 0,
        to: Number(pg.to ?? 0) || 0,
      });
      if (page > totalPages) setPage(totalPages);
    } catch (e) {
      if (reqId === requestIdRef.current) t(messageFrom(e));
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
        setLoaded(true);
      }
    }
  }, [buildQueryParams, page, perPage]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadProducts(); }, [loadProducts]);

  // Always fetch the detail record for an editor deep link. List records do not
  // include supplier sources, so using one here hides the pricing approval UI
  // even though the API still enforces supplier-price approval on activation.
  const deepLinkOpened = useRef(false);
  useEffect(() => {
    if (!editId || deepLinkOpened.current) return;

    let cancelled = false;
    deepLinkOpened.current = true;
    adminProductsApi.get(editId).then(raw => {
      if (cancelled) return;
      setEditing(productToDraft(mapAdminProduct(raw)));
    }).catch(e => {
      if (!cancelled) t(messageFrom(e));
    });
    return () => { cancelled = true; };
  }, [editId]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeEditing = useCallback(() => {
    editReqIdRef.current += 1;
    setEditing(null);
    if (typeof window !== 'undefined' && window.location.pathname !== '/admin/products') {
      window.history.replaceState(window.history.state, '', '/admin/products' + window.location.search);
    }
  }, []);
  const openEditor = async (product) => {
    const reqId = ++editReqIdRef.current;
    try {
      const detail = await adminProductsApi.get(product.id);
      if (reqId !== editReqIdRef.current) return;
      setEditing(productToDraft(mapAdminProduct(detail)));
    } catch (error) {
      if (reqId === editReqIdRef.current) t(messageFrom(error));
    }
  };

  const stockStatusOf = (s) => s === 0 ? 'Out of stock' : s < 10 ? 'Low stock' : 'In stock';
  const selectedCatObj = categories.find(c => String(c.id) === String(categoryId)) || null;
  const activeSubcategories = Array.isArray(selectedCatObj?.subcategories) ? selectedCatObj.subcategories : [];
  const hasRangeFilters = Boolean(
    String(minPrice).trim() || String(maxPrice).trim()
    || String(minDiscount).trim() || String(maxDiscount).trim()
    || String(minCommission).trim() || String(maxCommission).trim()
    || String(minProfit).trim() || String(maxProfit).trim()
  );
  const moreFilterCount = [
    source !== 'all',
    pricingStatus !== 'all',
    syncStatus !== 'all',
    Boolean(brand.trim()),
    createdBy !== 'all',
    Boolean(createdFrom || createdTo),
  ].filter(Boolean).length;
  const hasQuickFilters = Boolean(onSale || featuredOnly || bestsellerOnly || hasCommissionOverride || hasVariants || missingImages);
  const hasActiveFilters = Boolean(
    q.trim() || debouncedQ.trim()
    || categoryId !== 'all' || subcategoryId !== 'all'
    || stat !== 'All status' || stockStat !== 'All stock'
    || sort !== 'featured' || hasRangeFilters || moreFilterCount > 0 || hasQuickFilters
  );
  const resetFilters = () => {
    setQ('');
    setDebouncedQ('');
    setCategoryId('all');
    setSubcategoryId('all');
    setSort('featured');
    setStat('All status');
    setStockStat('All stock');
    setSource('all');
    setPricingStatus('all');
    setSyncStatus('all');
    setBrand('');
    setDebouncedBrand('');
    setCreatedBy('all');
    setCreatedFrom('');
    setCreatedTo('');
    setOnSale(false);
    setFeaturedOnly(false);
    setBestsellerOnly(false);
    setHasCommissionOverride(false);
    setHasVariants(false);
    setMissingImages(false);
    setMinPrice('');
    setMaxPrice('');
    setMinDiscount('');
    setMaxDiscount('');
    setCommissionChannel('affiliate');
    setMinCommission('');
    setMaxCommission('');
    setProfitMode('profit');
    setMinProfit('');
    setMaxProfit('');
    setDebouncedRanges({
      minPrice: '',
      maxPrice: '',
      minDiscount: '',
      maxDiscount: '',
      minCommission: '',
      maxCommission: '',
      minProfit: '',
      maxProfit: '',
    });
    setPage(1);
    if (typeof window !== 'undefined') {
      try { window.localStorage.removeItem(PRODUCTS_FILTER_STORAGE_KEY); } catch {}
    }
  };
  const subTitle = hasActiveFilters
    ? `${pagination.total.toLocaleString()} matching product${pagination.total === 1 ? '' : 's'}`
    : `${pagination.total.toLocaleString()} product${pagination.total === 1 ? '' : 's'} across ${categories.length} categor${categories.length === 1 ? 'y' : 'ies'}`;

  const toggleSelected = (product) => {
    setSelected(s => {
      const n = new Set(s);
      n.has(product.id) ? n.delete(product.id) : n.add(product.id);
      return n;
    });
    setSelectedMap(m => {
      const n = new Map(m);
      n.has(product.id) ? n.delete(product.id) : n.set(product.id, product);
      return n;
    });
  };
  const pageAllSelected = items.length > 0 && items.every(p => selected.has(p.id));
  const toggleSelectPage = () => {
    setSelected(s => {
      const n = new Set(s);
      items.forEach(p => pageAllSelected ? n.delete(p.id) : n.add(p.id));
      return n;
    });
    setSelectedMap(m => {
      const n = new Map(m);
      items.forEach(p => pageAllSelected ? n.delete(p.id) : n.set(p.id, p));
      return n;
    });
  };
  const selectedProducts = [...selected].map(id => selectedMap.get(id)).filter(Boolean);
  const allFilteredSelected = pagination.total > 0 && selected.size >= pagination.total && items.every(p => selected.has(p.id));
  const selectAllFiltered = async () => {
    if (pagination.total <= items.length) {
      setSelected(s => {
        const n = new Set(s);
        items.forEach(p => n.add(p.id));
        return n;
      });
      setSelectedMap(m => {
        const n = new Map(m);
        items.forEach(p => n.set(p.id, p));
        return n;
      });
      return;
    }
    setSelectingAll(true);
    try {
      const baseParams = buildQueryParams(1, 100);
      const firstRes = await adminProductsApi.list(baseParams);
      const firstRaw = Array.isArray(firstRes) ? firstRes : firstRes?.items || firstRes?.data?.items || firstRes?.data || [];
      const pg = firstRes?.pagination || firstRes?.data?.pagination || {};
      const lastPage = Math.max(1, Number(pg.total_pages ?? pg.last_page ?? 1) || 1);
      const allMapped = firstRaw.map(mapAdminProduct);
      for (let pgNum = 2; pgNum <= lastPage; pgNum++) {
        const pageRes = await adminProductsApi.list({ ...baseParams, page: pgNum });
        const pageRaw = Array.isArray(pageRes) ? pageRes : pageRes?.items || pageRes?.data?.items || pageRes?.data || [];
        allMapped.push(...pageRaw.map(mapAdminProduct));
      }
      setSelected(s => {
        const n = new Set(s);
        allMapped.forEach(p => n.add(p.id));
        return n;
      });
      setSelectedMap(m => {
        const n = new Map(m);
        allMapped.forEach(p => n.set(p.id, p));
        return n;
      });
    } catch (e) {
      t(messageFrom(e));
    } finally {
      setSelectingAll(false);
    }
  };
  const clearSelection = () => {
    setSelected(new Set());
    setSelectedMap(new Map());
  };
  return (
    <>
      <AdmHead title="Products" sub={subTitle}>
        <button className="adm-btn ghost" onClick={() => setBulk(true)}><Icon name="download" size={15} /> Bulk upload</button>
        <button className="adm-btn primary" onClick={() => setEditing({ id: 'new', name: '', brand: '', price: 0, category: categories[0]?.slug || 'phones', categoryId: categories[0]?.id ?? null, subcategoryId: null, subcategoryName: '', status: 'draft', desc: '', _stock: 20, _new: true })}><Icon name="plus" size={15} /> Add product</button>
      </AdmHead>
      <div className="adm-filters">
        <div className="adm-mini-search"><Icon name="search" size={16} className="muted" /><input placeholder="Search products…" value={q} onChange={e => setQ(e.target.value)} /></div>
        <AdmSelect
          title="Filter by category"
          value={categoryId}
          options={[{ value: 'all', label: 'All categories' }, ...categories.map(c => ({ value: String(c.id), label: c.name }))]}
          onChange={v => { setCategoryId(v); setSubcategoryId('all'); setPage(1); }}
        />
        {activeSubcategories.length > 0 && (
          <AdmSelect
            title="Filter by subcategory"
            value={subcategoryId}
            options={[{ value: 'all', label: 'All subcategories' }, ...activeSubcategories.map(s => ({ value: String(s.id), label: s.name }))]}
            onChange={v => { setSubcategoryId(v); setPage(1); }}
          />
        )}
        <div className="adm-filters-r">
          <AdmSelect compact icon="filter" title="Filter by catalog status" value={stat} options={['All status', 'Draft', 'Active', 'Archived']} onChange={v => { setStat(v); setPage(1); }} />
          <AdmSelect compact icon="filter" title="Filter by stock" value={stockStat} options={['All stock', 'In stock', 'Low stock', 'Out of stock']} onChange={v => { setStockStat(v); setPage(1); }} />
          <AdmSelect compact icon="sort" title="Sort by" value={sort} options={[{ value: 'featured', label: 'Featured' }, { value: 'price-low', label: 'Price: Low → High' }, { value: 'price-high', label: 'Price: High → Low' }, { value: 'name-az', label: 'Name: A → Z' }, { value: 'stock-low', label: 'Stock: Low → High' }, { value: 'stock-high', label: 'Stock: High → Low' }]} onChange={v => { setSort(v); setPage(1); }} />
          <button
            type="button"
            className={'adm-btn ghost adm-range-reset' + (moreFiltersOpen ? ' on' : '')}
            style={moreFiltersOpen ? { borderColor: 'var(--primary)', color: 'var(--primary)' } : undefined}
            onClick={() => setMoreFiltersOpen(o => !o)}
          >
            <Icon name="filter" size={14} /> More filters
            {moreFilterCount > 0 && <span className="adm-filter-badge">{moreFilterCount}</span>}
          </button>
        </div>
      </div>
      <div className="adm-range-filters">
        <div className="adm-range-group" title="Filter by effective selling price (NGN)">
          <span className="adm-range-label">Price (₦)</span>
          <input
            className="adm-range-input"
            type="number"
            min="0"
            inputMode="numeric"
            placeholder="Min"
            aria-label="Minimum price"
            value={minPrice}
            onChange={e => setMinPrice(e.target.value)}
          />
          <span className="adm-range-sep">–</span>
          <input
            className="adm-range-input"
            type="number"
            min="0"
            inputMode="numeric"
            placeholder="Max"
            aria-label="Maximum price"
            value={maxPrice}
            onChange={e => setMaxPrice(e.target.value)}
          />
        </div>
        <div className="adm-range-group" title="Filter by active discount percentage">
          <span className="adm-range-label">Discount (%)</span>
          <input
            className="adm-range-input sm"
            type="number"
            min="0"
            max="100"
            inputMode="numeric"
            placeholder="Min"
            aria-label="Minimum discount percentage"
            value={minDiscount}
            onChange={e => setMinDiscount(e.target.value)}
          />
          <span className="adm-range-sep">–</span>
          <input
            className="adm-range-input sm"
            type="number"
            min="0"
            max="100"
            inputMode="numeric"
            placeholder="Max"
            aria-label="Maximum discount percentage"
            value={maxDiscount}
            onChange={e => setMaxDiscount(e.target.value)}
          />
        </div>
        <div className="adm-range-group" title="Filter by effective commission rate (%)">
          <span className="adm-range-label">Commission (%)</span>
          <select
            className="adm-range-ch"
            aria-label="Commission channel"
            value={commissionChannel}
            onChange={e => { setCommissionChannel(e.target.value); if (minCommission !== '' || maxCommission !== '') setPage(1); }}
          >
            <option value="affiliate">Affiliate</option>
            <option value="microstore">MicroStore</option>
            <option value="celebrity_store">Celebrity</option>
          </select>
          <input
            className="adm-range-input sm"
            type="number"
            min="0"
            max="100"
            step="0.5"
            inputMode="decimal"
            placeholder="Min"
            aria-label="Minimum commission percentage"
            value={minCommission}
            onChange={e => setMinCommission(e.target.value)}
          />
          <span className="adm-range-sep">–</span>
          <input
            className="adm-range-input sm"
            type="number"
            min="0"
            max="100"
            step="0.5"
            inputMode="decimal"
            placeholder="Max"
            aria-label="Maximum commission percentage"
            value={maxCommission}
            onChange={e => setMaxCommission(e.target.value)}
          />
        </div>
        <div className="adm-range-group" title="Filter sourced products by net profit (NGN) or margin (%)">
          <select
            className="adm-range-ch"
            aria-label="Profit or margin mode"
            value={profitMode}
            onChange={e => { setProfitMode(e.target.value); if (minProfit !== '' || maxProfit !== '') setPage(1); }}
          >
            <option value="profit">Profit (₦)</option>
            <option value="margin">Margin (%)</option>
          </select>
          <input
            className={profitMode === 'margin' ? 'adm-range-input sm' : 'adm-range-input'}
            type="number"
            step={profitMode === 'margin' ? '0.5' : 'any'}
            inputMode="decimal"
            placeholder="Min"
            aria-label={profitMode === 'margin' ? 'Minimum margin percentage' : 'Minimum profit in NGN'}
            value={minProfit}
            onChange={e => setMinProfit(e.target.value)}
          />
          <span className="adm-range-sep">–</span>
          <input
            className={profitMode === 'margin' ? 'adm-range-input sm' : 'adm-range-input'}
            type="number"
            step={profitMode === 'margin' ? '0.5' : 'any'}
            inputMode="decimal"
            placeholder="Max"
            aria-label={profitMode === 'margin' ? 'Maximum margin percentage' : 'Maximum profit in NGN'}
            value={maxProfit}
            onChange={e => setMaxProfit(e.target.value)}
          />
        </div>
        {hasActiveFilters && (
          <button type="button" className="adm-btn ghost adm-range-reset" onClick={resetFilters}>
            <Icon name="close" size={14} /> Reset filters
          </button>
        )}
      </div>
      <div className="adm-quick-chips" role="group" aria-label="Quick product filters">
        <button type="button" className={'adm-qchip' + (onSale ? ' on' : '')} onClick={() => { setOnSale(v => !v); setPage(1); }}>
          <Icon name="tag" size={12} /> On sale
        </button>
        <button type="button" className={'adm-qchip' + (featuredOnly ? ' on' : '')} onClick={() => { setFeaturedOnly(v => !v); setPage(1); }}>
          <Icon name="star" size={12} /> Featured
        </button>
        <button type="button" className={'adm-qchip' + (bestsellerOnly ? ' on' : '')} onClick={() => { setBestsellerOnly(v => !v); setPage(1); }}>
          <Icon name="flame" size={12} /> Bestseller
        </button>
        <button type="button" className={'adm-qchip' + (hasCommissionOverride ? ' on' : '')} onClick={() => { setHasCommissionOverride(v => !v); setPage(1); }}>
          Custom commission
        </button>
        <button type="button" className={'adm-qchip' + (hasVariants ? ' on' : '')} onClick={() => { setHasVariants(v => !v); setPage(1); }}>
          Has variations
        </button>
        <button type="button" className={'adm-qchip' + (missingImages ? ' on' : '')} onClick={() => { setMissingImages(v => !v); setPage(1); }}>
          Missing images
        </button>
      </div>
      {moreFiltersOpen && (
        <div className="adm-adv-panel">
          <label className="adm-adv-field">
            <span>Supplier / Source</span>
            <select className="adm-adv-ctrl" value={source} onChange={e => { setSource(e.target.value); setPage(1); }}>
              <option value="all">All suppliers</option>
              <option value="amazon">Amazon</option>
              <option value="ebay">eBay</option>
              <option value="walmart">Walmart</option>
              <option value="manual">Manual (unsourced)</option>
            </select>
          </label>
          <label className="adm-adv-field">
            <span>Pricing approval</span>
            <select className="adm-adv-ctrl" value={pricingStatus} onChange={e => { setPricingStatus(e.target.value); setPage(1); }}>
              <option value="all">All pricing statuses</option>
              <option value="approved">Approved</option>
              <option value="pending_approval">Pending approval</option>
              <option value="pending_inputs">Missing inputs</option>
              <option value="blocked">Blocked</option>
              <option value="unsourced">Unsourced (manual)</option>
            </select>
          </label>
          <label className="adm-adv-field">
            <span>Update queue / Sync</span>
            <select className="adm-adv-ctrl" value={syncStatus} onChange={e => { setSyncStatus(e.target.value); setPage(1); }}>
              <option value="all">Any sync state</option>
              <option value="queued">Queued for update</option>
              <option value="failed">Last update failed</option>
              <option value="stale_7d">Stale (&gt; 7 days)</option>
              <option value="stale_30d">Stale (&gt; 30 days)</option>
              <option value="never_synced">Never synced</option>
            </select>
          </label>
          <label className="adm-adv-field">
            <span>Brand</span>
            <input
              className="adm-adv-ctrl"
              list="adm-product-brands"
              placeholder="Any brand…"
              value={brand}
              onChange={e => setBrand(e.target.value)}
            />
            <datalist id="adm-product-brands">
              {filterOptions.brands.map(b => <option key={b} value={b} />)}
            </datalist>
          </label>
          <label className="adm-adv-field">
            <span>Added by</span>
            <select className="adm-adv-ctrl" value={createdBy} onChange={e => { setCreatedBy(e.target.value); setPage(1); }}>
              <option value="all">Any staff member</option>
              {filterOptions.creators.map(c => (
                <option key={c.id} value={String(c.id)}>{c.name || c.username || c.email}</option>
              ))}
            </select>
          </label>
          <div className="adm-adv-field wide">
            <span>Date added</span>
            <div className="adm-adv-dates">
              <input
                className="adm-adv-ctrl"
                type="date"
                aria-label="Date added from"
                value={createdFrom}
                onChange={e => { setCreatedFrom(e.target.value); setPage(1); }}
              />
              <span className="adm-range-sep">–</span>
              <input
                className="adm-adv-ctrl"
                type="date"
                aria-label="Date added to"
                value={createdTo}
                onChange={e => { setCreatedTo(e.target.value); setPage(1); }}
              />
            </div>
          </div>
        </div>
      )}
      <div className="panel" style={{ padding: 0 }}>
        {selected.size > 0 && (
          <div className="row between" style={{ padding: '10px 16px', background: 'var(--surface-2)', borderBottom: '1px solid var(--border)', flexWrap: 'wrap', gap: 8 }}>
            <div className="row" style={{ gap: 10 }}>
              <small><b>{selected.size}</b> product{selected.size === 1 ? '' : 's'} selected</small>
              {pagination.total > items.length && !allFilteredSelected && (
                <button type="button" className="adm-btn ghost" style={{ padding: '3px 10px', fontSize: 12 }} disabled={selectingAll} onClick={selectAllFiltered}>
                  {selectingAll ? 'Selecting…' : `Select all ${pagination.total.toLocaleString()} matching`}
                </button>
              )}
            </div>
            <div className="row" style={{ gap: 8 }}>
              <button className="adm-btn ghost" onClick={() => setBulkStatus({ status: 'active' })}><Icon name="edit" size={14} /> Change status</button>
              <button className="adm-btn ghost" onClick={() => setBulkRecalc({ autoApprove: true })}><Icon name="refresh" size={14} /> Recalculate price</button>
              <button
                className="adm-btn ghost"
                disabled={bulkQueueBusy}
                onClick={async () => {
                  setBulkQueueBusy(true);
                  try {
                    const res = await sourcingApi.enqueueProductUpdates([...selected]);
                    t(res?.message || 'Products queued for extension update.');
                    clearSelection();
                    await loadProducts();
                  } catch (err) {
                    t(messageFrom(err));
                  } finally {
                    setBulkQueueBusy(false);
                  }
                }}
              >
                <Icon name="refresh" size={14} /> {bulkQueueBusy ? 'Queueing…' : 'Queue supplier update'}
              </button>
              <button className="adm-btn primary" onClick={() => setBulkDiscount({ mode: 'pct', value: '', startsAt: '', endsAt: '' })}><Icon name="tag" size={14} /> Apply discount</button>
              <button className="adm-btn ghost" onClick={clearSelection}>Clear</button>
            </div>
          </div>
        )}
        {!loaded ? <SkeletonRows rows={6} /> : (
        <div className="adm-table-wrap"><table className="adm-table">
          <thead><tr><th style={{ width: 36 }}><input type="checkbox" checked={pageAllSelected} onChange={toggleSelectPage} aria-label="Select all on this page" /></th><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Variations</th><th>Status</th><th></th></tr></thead>
          <tbody style={loading ? { opacity: 0.55, pointerEvents: 'none' } : undefined}>{items.map(p => (
            <tr key={p.id}>
              <td><input type="checkbox" checked={selected.has(p.id)} onChange={() => toggleSelected(p)} aria-label={`Select ${p.name}`} /></td>
              <td><div className="adm-prod"><span className="adm-prod-thumb"><Thumb product={p} src={REAL_IMG[p.id]} /></span><div><b>{p.name.split(',')[0]}</b><small>{p.brand ? p.brand + ' · ' : ''}{p.slug}</small>{p.creator && <small style={{ display: 'block', marginTop: 2 }} title={p.creator.email || p.creator.name}>Added by <b>{p.creator.username || p.creator.name}</b>{p.createdAt ? ` · ${new Date(p.createdAt).toLocaleDateString()}` : ''}</small>}</div></div></td>
              <td>{p.categoryName || CATEGORIES.find(x => x.slug === p.category)?.name || p.category || 'Uncategorized'}{p.subcategoryName ? <small className="muted" style={{ display: 'block', fontSize: 11 }}>{p.subcategoryName}</small> : null}</td>
              <td>
                <b>{naira(p.price)}</b>
                {p.was > p.price && (
                  <div className="row" style={{ gap: 6, marginTop: 2 }}>
                    <small className="muted" style={{ textDecoration: 'line-through' }}>{naira(p.was)}</small>
                    <span className="adm-pill warn" style={{ fontSize: 10.5, padding: '1px 6px' }}>-{p.discountPercentage || Math.round(((p.was - p.price) / p.was) * 100)}%</span>
                  </div>
                )}
              </td>
              <td>{p.stock}</td>
              <td>{(() => {
                if (p.variants?.length) {
                  const label = `${p.variants.map(g => g.name).filter(Boolean).join(', ') || `${p.variants.length} set`}${p.variantsCount > 0 ? ` (${p.variantsCount})` : ''}`;
                  return <span className="adm-pill ok adm-pill-trunc" title={label}><span className="adm-pill-txt">{label}</span></span>;
                }
                return p.variantsCount > 0
                  ? <span className="adm-pill ok">{p.variantsCount} variation{p.variantsCount === 1 ? '' : 's'}</span>
                  : <span className="adm-pill muted">None</span>;
              })()}</td>
              <td><div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <span className={'adm-pill ' + (p.stock === 0 ? 'bad' : p.stock < 10 ? 'warn' : 'ok')}>{stockStatusOf(p.stock)}</span>
                <span className={'adm-pill ' + (p.status === 'active' ? 'ok' : p.status === 'draft' ? 'warn' : 'muted')}>{p.status === 'active' ? 'Active' : p.status === 'archived' ? 'Archived' : 'Draft'}</span>
              </div></td>
              <td><div className="adm-rowact"><button title="Edit" onClick={() => openEditor(p)}><Icon name="edit" size={15} /></button><button className="del" title="Delete" onClick={async () => {
                try { await adminProductsApi.remove(p.id); } catch (e) { t(messageFrom(e)); return; }
                setSelected(s => { const n = new Set(s); n.delete(p.id); return n; });
                setSelectedMap(m => { const n = new Map(m); n.delete(p.id); return n; });
                t('Product deleted');
                if (items.length <= 1 && page > 1) {
                  setPage(page - 1);
                } else {
                  await loadProducts();
                }
              }}><Icon name="trash" size={15} /></button></div></td>
            </tr>
          ))}</tbody>
        </table>{loaded && !loading && items.length === 0 && <div style={{ padding: '28px', textAlign: 'center', color: 'var(--text-faint)' }}>No products match your filters.</div>}<Pager page={pagination.current_page} pages={pagination.total_pages} total={pagination.total} perPage={perPage} onPage={(nextPage) => setPage(nextPage)} onPerPage={(nextPer) => { setPerPage(nextPer); setPage(1); }} /></div>
        )}
      </div>
      {editing && <ProductEditDrawer key={`${editing.id}:${(editing._raw?.sources || []).map(source => source.id).join(',')}`} draft={editing} categories={categories} onCategoriesChanged={loadCategories} onClose={closeEditing} onMutated={loadProducts} onSave={async (d) => {
        try {
          const productId = await saveAdminProduct(d, t);
          if (productId == null) return; // blocked (pricing issue) — leave the drawer open
          await loadProducts();
          closeEditing();
        } catch (e) {
          t(messageFrom(e));
        }
      }} />}
      {bulk && <BulkUploadModal onClose={() => setBulk(false)} onDone={() => { loadProducts(); setBulk(false); }} />}
      {bulkDiscount && (
        <BulkDiscountModal
          count={selected.size}
          draft={bulkDiscount}
          onChange={(patch) => setBulkDiscount(d => ({ ...d, ...patch }))}
          onClose={() => setBulkDiscount(null)}
          onDone={async () => {
            const payload = bulkDiscount.mode === 'pct'
              ? { discount_percentage: Number(bulkDiscount.value) }
              : { discounted_price: Number(bulkDiscount.value) };
            if (bulkDiscount.startsAt) payload.discount_starts_at = new Date(bulkDiscount.startsAt).toISOString();
            if (bulkDiscount.endsAt) payload.discount_ends_at = new Date(bulkDiscount.endsAt).toISOString();
            const ids = [...selected];
            const results = await Promise.allSettled(ids.map(id => adminProductsApi.applyDiscount(id, payload)));
            results.forEach((result, idx) => {
              if (result.status !== 'fulfilled') return;
              const updated = result.value?.data ?? result.value;
              if (updated) {
                const remapped = mapAdminProduct(updated);
                setVariants(ids[idx], remapped.variants || []);
              }
            });
            const failed = results.filter(r => r.status === 'rejected').length;
            invalidateStorefrontCatalogCache();
            t(failed === 0 ? `Discount applied to ${ids.length} product${ids.length === 1 ? '' : 's'}` : `Applied to ${ids.length - failed} of ${ids.length} — ${failed} failed`);
            setBulkDiscount(null);
            clearSelection();
            await loadProducts();
          }}
        />
      )}
      {bulkStatus && (
        <BulkStatusModal
          products={selectedProducts}
          selectedCount={selected.size}
          draft={bulkStatus}
          onChange={(patch) => setBulkStatus(s => ({ ...s, ...patch }))}
          onClose={() => setBulkStatus(null)}
          onApply={async () => {
            try {
              const res = await adminProductsApi.bulkStatus([...selected], bulkStatus.status);
              const data = res?.data ?? res;
              const updatedCount = Number(data?.updated_count ?? 0);
              const unchangedCount = Number(data?.unchanged_count ?? 0);
              const failed = Array.isArray(data?.failed) ? data.failed : [];
              if (updatedCount > 0) invalidateStorefrontCatalogCache();
              await loadProducts();
              if (failed.length === 0) {
                const parts = [`${updatedCount} product${updatedCount === 1 ? '' : 's'} set to ${bulkStatus.status}`];
                if (unchangedCount > 0) parts.push(`${unchangedCount} already ${bulkStatus.status}`);
                t(parts.join(' · '));
                clearSelection();
                setBulkStatus(null);
                return null;
              }
              const failedSet = new Set(failed.map(f => f.id).filter(Boolean));
              setSelected(failedSet);
              setSelectedMap(m => new Map([...m].filter(([id]) => failedSet.has(id))));
              t(`${updatedCount} updated, ${failed.length} skipped`);
              return data;
            } catch (e) {
              t(messageFrom(e));
              return null;
            }
          }}
        />
      )}
      {bulkRecalc && (
        <BulkRecalculatePriceModal
          products={selectedProducts}
          selectedCount={selected.size}
          draft={bulkRecalc}
          onChange={(patch) => setBulkRecalc(s => ({ ...s, ...patch }))}
          onClose={() => setBulkRecalc(null)}
          onApply={async () => {
            try {
              const res = await adminProductsApi.bulkRecalculatePrice([...selected], { autoApprove: bulkRecalc.autoApprove });
              const data = res?.data ?? res;
              const recalcCount = Number(data?.recalculated_count ?? 0);
              const skippedCount = Number(data?.skipped_count ?? 0);
              const failed = Array.isArray(data?.failed) ? data.failed : [];
              if (recalcCount > 0) invalidateStorefrontCatalogCache();
              await loadProducts();
              if (failed.length > 0) {
                const failedSet = new Set(failed.map(f => f.id).filter(Boolean));
                setSelected(failedSet);
                setSelectedMap(m => new Map([...m].filter(([id]) => failedSet.has(id))));
              } else {
                clearSelection();
              }
              const parts = [`${recalcCount} recalculated`];
              if (skippedCount > 0) parts.push(`${skippedCount} skipped`);
              if (failed.length > 0) parts.push(`${failed.length} failed`);
              t(parts.join(' · '));
              return data;
            } catch (e) {
              t(messageFrom(e));
              return null;
            }
          }}
        />
      )}
    </>
  );
}

function BulkUploadModal({ onClose, onDone }) {
  const addToast = useAdminToast();
  const [file, setFile] = useState(null);
  const [job, setJob] = useState(null);
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!job?.id || !['pending', 'queued', 'processing'].includes(String(job.status || '').toLowerCase())) return undefined;
    const t = setInterval(async () => {
      try {
        const next = await adminProductsApi.getImport(job.id);
        setJob(next);
        if (['completed', 'failed', 'cancelled'].includes(String(next?.status || '').toLowerCase())) {
          const errRes = await adminProductsApi.importErrors(job.id).catch(() => null);
          setErrors(Array.isArray(errRes?.items) ? errRes.items : Array.isArray(errRes) ? errRes : []);
          if (String(next?.status).toLowerCase() === 'completed') onDone();
        }
      } catch {}
    }, 2500);
    return () => clearInterval(t);
  }, [job, onDone]);

  const startUpload = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await adminProductsApi.startImport(fd);
      setJob(res);
      addToast('Product import queued');
    } catch (e) {
      addToast(messageFrom(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="adm-drawer-scrim" onClick={onClose} />
      <div className="adm-modal" role="dialog" aria-label="Bulk upload">
        <div className="adm-drawer-h"><h3>Bulk product upload</h3><button className="adm-icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button></div>
        <div className="adm-drawer-body">
          <label className="adm-img-drop" style={{ height: 150 }}>
            {file
              ? <span className="adm-img-empty"><Icon name="check" size={26} stroke={3} /><b>{file.name}</b><small>Ready to import</small></span>
              : <span className="adm-img-empty"><Icon name="download" size={26} /><b>Drop CSV / Excel file</b><small>or click to browse · .csv, .xlsx</small></span>}
            <input type="file" accept=".csv,.xlsx,.xls" hidden onChange={e => { const fl = e.target.files && e.target.files[0]; if (fl) setFile(fl); }} />
          </label>
          <div className="adm-note">
            <Icon name="info" size={15} /> Columns: name, brand, category, price, stock, description, image URL.{' '}
            <a href={adminProductsApi.importTemplateUrl()} target="_blank" rel="noopener noreferrer">Download template</a>
          </div>
          {job && (
            <div className="panel" style={{ marginTop: 12, padding: 12 }}>
              <div className="row between">
                <b>Import #{job.id}</b>
                <span className="adm-pill info">{job.status || 'queued'}</span>
              </div>
              {errors.length > 0 && (
                <ul style={{ marginTop: 8, fontSize: 12, color: 'var(--red)', paddingLeft: 18 }}>
                  {errors.slice(0, 5).map((err, i) => <li key={i}>{err.message || err.error || JSON.stringify(err)}</li>)}
                </ul>
              )}
              <div className="row" style={{ gap: 8, marginTop: 8 }}>
                {['pending', 'queued', 'processing'].includes(String(job.status || '').toLowerCase()) && (
                  <button className="adm-btn ghost" onClick={async () => { await adminProductsApi.cancelImport(job.id).catch(() => {}); setJob(await adminProductsApi.getImport(job.id).catch(() => job)); }}>Cancel job</button>
                )}
                {String(job.status || '').toLowerCase() === 'failed' && (
                  <button className="adm-btn ghost" onClick={async () => { await adminProductsApi.retryImport(job.id).catch(() => {}); setJob(await adminProductsApi.getImport(job.id).catch(() => job)); }}>Retry job</button>
                )}
              </div>
            </div>
          )}
        </div>
        <div className="adm-drawer-f">
          <button className="adm-btn ghost" onClick={onClose}>Close</button>
          <button className="adm-btn primary" disabled={!file || busy} onClick={startUpload}>{busy ? 'Uploading…' : 'Import products'}</button>
        </div>
      </div>
    </>
  );
}

// No bulk-discount endpoint exists — applies POST /admin/products/{id}/discount
// to each selected product individually (Promise.allSettled), same as every
// other "bulk" action in this app without real backend support.
function BulkDiscountModal({ count, draft, onChange, onClose, onDone }) {
  const [busy, setBusy] = useState(false);
  const submit = async () => { setBusy(true); try { await onDone(); } finally { setBusy(false); } };
  return (
    <>
      <div className="adm-drawer-scrim" onClick={onClose} />
      <div className="adm-modal" role="dialog" aria-label="Apply discount to selected products">
        <div className="adm-drawer-h"><h3>Apply discount · {count} product{count === 1 ? '' : 's'}</h3><button className="adm-icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button></div>
        <div className="adm-drawer-body">
          <div className="adm-field-row">
            <label className="adm-field"><span>Type</span>
              <select value={draft.mode} onChange={e => onChange({ mode: e.target.value, value: '' })}>
                <option value="pct">Percentage off</option>
                <option value="price">Set buying price</option>
              </select>
            </label>
            <label className="adm-field">
              <span>{draft.mode === 'pct' ? 'Discount (%)' : 'New buying price (₦)'}</span>
              <input type="number" min="1" step="0.01" value={draft.value} onChange={e => onChange({ value: e.target.value })} placeholder={draft.mode === 'pct' ? 'e.g. 20' : 'e.g. 40000'} autoFocus />
            </label>
          </div>
          <div className="adm-field-row">
            <label className="adm-field"><span>Starts (optional)</span><input type="datetime-local" value={draft.startsAt} onChange={e => onChange({ startsAt: e.target.value })} /></label>
            <label className="adm-field"><span>Ends (optional)</span><input type="datetime-local" value={draft.endsAt} onChange={e => onChange({ endsAt: e.target.value })} /></label>
          </div>
          <div className="adm-note"><Icon name="info" size={15} /> Applied to each selected product individually — no change is partial; any failures are reported after the run.</div>
        </div>
        <div className="adm-drawer-f">
          <button className="adm-btn ghost" onClick={onClose}>Cancel</button>
          <button className="adm-btn primary" disabled={!draft.value || busy} onClick={submit}>{busy ? 'Applying…' : `Apply to ${count} product${count === 1 ? '' : 's'}`}</button>
        </div>
      </div>
    </>
  );
}

const STATUS_META = {
  active: { label: 'Active', pill: 'ok', hint: 'Visible and purchasable on the storefront.' },
  draft: { label: 'Draft', pill: 'warn', hint: 'Hidden from shoppers while you review or edit.' },
  archived: { label: 'Archived', pill: 'muted', hint: 'Retired from the storefront while preserving order history.' },
};

function BulkStatusModal({ products, selectedCount, draft, onChange, onClose, onApply }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const count = selectedCount || products.length;
  const counts = products.reduce((acc, p) => {
    const key = p.status === 'active' || p.status === 'archived' ? p.status : 'draft';
    acc[key] += 1;
    return acc;
  }, { draft: 0, active: 0, archived: 0 });
  const targetMeta = STATUS_META[draft.status] || STATUS_META.active;
  const submit = async () => {
    setBusy(true);
    try {
      const res = await onApply();
      if (res) setResult(res);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="adm-drawer-scrim" onClick={onClose} />
      <div className="adm-modal" role="dialog" aria-label="Change status of selected products">
        <div className="adm-drawer-h">
          <h3>Change status · {count} product{count === 1 ? '' : 's'}</h3>
          <button className="adm-icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        </div>
        <div className="adm-drawer-body">
          {!result ? (
            <>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                <small className="muted">Selected:</small>
                {counts.active > 0 && <span className="adm-pill ok">{counts.active} Active</span>}
                {counts.draft > 0 && <span className="adm-pill warn">{counts.draft} Draft</span>}
                {counts.archived > 0 && <span className="adm-pill muted">{counts.archived} Archived</span>}
              </div>
              <label className="adm-field">
                <span>New catalog status</span>
                <select value={draft.status} onChange={e => onChange({ status: e.target.value })}>
                  <option value="active">Active</option>
                  <option value="draft">Draft</option>
                  <option value="archived">Archived</option>
                </select>
                <small className="muted" style={{ marginTop: 4 }}>{targetMeta.hint}</small>
              </label>
              {draft.status === 'active' && (
                <div className="adm-note" style={{ marginTop: 12 }}>
                  <Icon name="info" size={15} /> Sourced products without an approved supplier price cannot be activated and will be skipped safely.
                </div>
              )}
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <span className="adm-pill ok">{result.updated_count || 0} updated</span>
                {(result.unchanged_count || 0) > 0 && <span className="adm-pill muted">{result.unchanged_count} already {result.status}</span>}
                <span className="adm-pill bad">{result.failed?.length || 0} skipped</span>
              </div>
              <div className="panel" style={{ padding: 12, maxHeight: 220, overflowY: 'auto' }}>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {(result.failed || []).map((f, idx) => (
                    <li key={f.id || idx}>
                      <b>{f.name || `Product #${f.id}`}</b>: <span style={{ color: 'var(--red)' }}>{f.reason}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
        <div className="adm-drawer-f">
          {result ? (
            <button className="adm-btn primary" onClick={onClose}>Done</button>
          ) : (
            <>
              <button className="adm-btn ghost" onClick={onClose}>Cancel</button>
              <button className="adm-btn primary" disabled={busy || count === 0} onClick={submit}>
                {busy ? 'Updating…' : `Set ${count} product${count === 1 ? '' : 's'} to ${targetMeta.label}`}
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}

function BulkRecalculatePriceModal({ products, selectedCount, draft, onChange, onClose, onApply }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const count = selectedCount || products.length;
  const sourcedCount = products.filter(p => p.sourcesCount > 0).length;
  const manualCount = Math.max(0, products.length - sourcedCount);
  const submit = async () => {
    setBusy(true);
    try {
      const res = await onApply();
      if (res) setResult(res);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="adm-drawer-scrim" onClick={onClose} />
      <div className="adm-modal" role="dialog" aria-label="Recalculate price of selected products">
        <div className="adm-drawer-h">
          <h3>Recalculate price · {count} product{count === 1 ? '' : 's'}</h3>
          <button className="adm-icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        </div>
        <div className="adm-drawer-body">
          {!result ? (
            <>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                <small className="muted">Selected:</small>
                {sourcedCount > 0 && <span className="adm-pill ok">{sourcedCount} Sourced</span>}
                {manualCount > 0 && <span className="adm-pill muted">{manualCount} Manual (will be skipped)</span>}
              </div>
              <label className="row" style={{ gap: 8, alignItems: 'flex-start', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(draft.autoApprove)}
                  onChange={e => onChange({ autoApprove: e.target.checked })}
                  style={{ marginTop: 3 }}
                />
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <b style={{ fontSize: 13.5 }}>Auto-approve &amp; apply recalculated prices immediately</b>
                  <small className="muted">
                    {draft.autoApprove
                      ? 'Updates live product and variant prices right away.'
                      : 'Creates pending quotes for review without changing active storefront prices yet.'}
                  </small>
                </span>
              </label>
              <div className="adm-note" style={{ marginTop: 12 }}>
                <Icon name="info" size={15} /> Recalculates from each product&apos;s supplier price using current FX rates, category/global markups, cargo, customs, and variant prices.
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <span className="adm-pill ok">{result.recalculated_count || 0} recalculated</span>
                {(result.approved_count || 0) > 0 && <span className="adm-pill ok">{result.approved_count} approved</span>}
                {(result.skipped_count || 0) > 0 && <span className="adm-pill muted">{result.skipped_count} skipped</span>}
                {(result.failed_count || 0) > 0 && <span className="adm-pill bad">{result.failed_count} failed</span>}
              </div>
              <div className="panel" style={{ padding: 12, maxHeight: 240, overflowY: 'auto' }}>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {(result.recalculated || []).map((item, idx) => (
                    <li key={`rec-${item.id || idx}`}>
                      <b>{item.name || `Product #${item.id}`}</b>:{' '}
                      {item.approved
                        ? <>{naira(item.previous_price)} → <b>{naira(item.new_price)}</b></>
                        : <>Proposed <b>{naira(item.proposed_price)}</b> · <span className="muted">Pending approval</span></>}
                    </li>
                  ))}
                  {(result.skipped || []).map((s, idx) => (
                    <li key={`skip-${s.id || idx}`}>
                      <b>{s.name || `Product #${s.id}`}</b>: <span className="muted">{s.reason}</span>
                    </li>
                  ))}
                  {(result.failed || []).map((f, idx) => (
                    <li key={`fail-${f.id || idx}`}>
                      <b>{f.name || `Product #${f.id}`}</b>: <span style={{ color: 'var(--red)' }}>{f.reason}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
        <div className="adm-drawer-f">
          {result ? (
            <button className="adm-btn primary" onClick={onClose}>Done</button>
          ) : (
            <>
              <button className="adm-btn ghost" onClick={onClose}>Cancel</button>
              <button className="adm-btn primary" disabled={busy || count === 0} onClick={submit}>
                {busy ? 'Recalculating…' : `Recalculate ${count} product${count === 1 ? '' : 's'}`}
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}

/* Per-product variations (colour, storage, size, …) — the uploader defines
   whichever groups actually apply to this product; ProductPage only renders
   the ones present, so nothing shows for products with none. */
function VariantGroupRow({ group, onChange, onRemove }) {
  const [name, setName] = useState('');
  const [hex, setHex] = useState('#0438B6');
  const label = (o) => group.type === 'color' ? o.name : o.label;
  const addOption = () => {
    const v = name.trim();
    if (!v) return;
    const exists = group.options.some(o => label(o) === v);
    if (exists) return;
    const next = group.type === 'color' ? { name: v, hex, price: null } : { label: v, price: null };
    onChange({ options: [...group.options, next] });
    setName('');
  };
  const removeOption = (oi) => onChange({ options: group.options.filter((_, i) => i !== oi) });
  const updateOptionPrice = (oi, raw) => {
    const price = raw === '' ? null : Math.max(0, Number(raw) || 0);
    onChange({ options: group.options.map((o, i) => i === oi ? { ...o, price } : o) });
  };
  return (
    <div className="adm-variant-group" style={{ border: '1.5px solid var(--border)', borderRadius: 'var(--r-md)', padding: 14, marginBottom: 12 }}>
      <div className="adm-field-row" style={{ marginBottom: 10 }}>
        <label className="adm-field"><span>Variation name</span><input value={group.name} onChange={e => onChange({ name: e.target.value })} placeholder="e.g. Colour, Size" /></label>
        <label className="adm-field"><span>Type</span>
          <AdmSelect value={group.type} options={[{ value: 'text', label: 'Text options' }, { value: 'color', label: 'Colour swatches' }]} onChange={v => onChange({ type: v, options: [] })} />
        </label>
      </div>
      <div className="adm-variant-opts" style={{ marginBottom: 10 }}>
        {group.options.map((o, oi) => (
          <div key={oi} className="adm-variant-opt-row">
            {group.type === 'color' && <i className="adm-variant-swatch" style={{ background: o.hex }} />}
            <span className="adm-variant-opt-label">{label(o)}</span>
            <div className="adm-variant-opt-price">
              <span className="muted">₦</span>
              <input type="number" min="0" step="100" placeholder="Base price" value={o.price ?? ''} onChange={e => updateOptionPrice(oi, e.target.value)} />
            </div>
            <button type="button" onClick={() => removeOption(oi)} aria-label="Remove option"><Icon name="close" size={13} /></button>
          </div>
        ))}
        {group.options.length === 0 && <span className="muted" style={{ fontSize: 12.5 }}>No options yet</span>}
      </div>
      <p className="muted" style={{ fontSize: 11.5, marginBottom: 10, marginTop: -4 }}>Leave an option&apos;s price blank to use the product&apos;s base price when it&apos;s selected.</p>
      <div className="adm-field-row" style={{ alignItems: 'flex-end' }}>
        <label className="adm-field" style={{ flex: 1 }}>
          <span>{group.type === 'color' ? 'Add colour' : 'Add option'}</span>
          <input value={name} onChange={e => setName(e.target.value)} placeholder={group.type === 'color' ? 'e.g. Cosmic Orange' : 'e.g. 256GB'} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addOption(); } }} />
        </label>
        {group.type === 'color' && (
          <label className="adm-field" style={{ width: 56 }}>
            <span>Swatch</span>
            <input type="color" value={hex} onChange={e => setHex(e.target.value)} style={{ padding: 2, height: 42 }} />
          </label>
        )}
        <button type="button" className="adm-btn ghost" onClick={addOption}>Add</button>
      </div>
      <button type="button" className="adm-btn ghost del" style={{ marginTop: 10 }} onClick={onRemove}><Icon name="trash" size={13} /> Remove variation</button>
    </div>
  );
}

function VariantsEditor({ variants, onChange }) {
  const groups = variants || [];
  const updateGroup = (i, patch) => onChange(groups.map((g, gi) => gi === i ? { ...g, ...patch } : g));
  return (
    <div className="adm-field">
      <span>Variations</span>
      {groups.map((g, i) => (
        <VariantGroupRow key={i} group={g} onChange={patch => updateGroup(i, patch)} onRemove={() => onChange(groups.filter((_, gi) => gi !== i))} />
      ))}
      <button type="button" className="adm-btn ghost" style={{ alignSelf: 'flex-start' }} onClick={() => onChange([...groups, { name: '', type: 'text', options: [] }])}>
        <Icon name="plus" size={14} /> Add variation
      </button>
    </div>
  );
}

export function ProductEditDrawer({ draft, categories: propCategories, onCategoriesChanged, onClose, onSave, onMutated }) {
  const addToast = useAdminToast();
  const [f, setF] = useState(() => {
    const existing = draft.commissionOverrides || draft._raw?.commission_overrides || {};
    const makeChannel = (ch) => ({
      rate_percent: existing[ch]?.override_rate_percent != null ? String(existing[ch].override_rate_percent) : '',
      apply_volume_tiers: Boolean(existing[ch]?.apply_volume_tiers),
    });
    return {
      ...draft,
      variants: draft.variants || [],
      variantStock: draft.variantStock || {},
      commissionDraft: {
        affiliate: makeChannel('affiliate'),
        microstore: makeChannel('microstore'),
        celebrity_store: makeChannel('celebrity_store'),
      },
    };
  });
  const [catList, setCatList] = useState(() => (Array.isArray(propCategories) ? propCategories : []));
  useEffect(() => {
    if (Array.isArray(propCategories) && propCategories.length > 0) {
      setCatList(propCategories);
    }
  }, [propCategories]);
  useEffect(() => {
    if (Array.isArray(propCategories) && propCategories.length > 0) return undefined;
    let cancelled = false;
    adminCategoriesApi.list()
      .then(res => {
        if (cancelled) return;
        const list = Array.isArray(res) ? res : res?.items || res?.data || [];
        setCatList(list);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [propCategories]);
  const [pricingBusy, setPricingBusy] = useState(false);
  const [queueBusy, setQueueBusy] = useState(false);
  const [queuedItem, setQueuedItem] = useState(() => draft._raw?.latest_update_queue_item || null);
  const toLocalDt = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const [discMode, setDiscMode] = useState('pct');
  const [discValue, setDiscValue] = useState(() => (draft._raw?.discount_percentage > 0 ? String(draft._raw.discount_percentage) : ''));
  const [discStartsAt, setDiscStartsAt] = useState(() => toLocalDt(draft._raw?.discount_starts_at));
  const [discEndsAt, setDiscEndsAt] = useState(() => toLocalDt(draft._raw?.discount_ends_at));
  const [discBusy, setDiscBusy] = useState(false);
  const initialSource = draft._raw?.sources?.[0] || null;
  const [pricingInputs, setPricingInputs] = useState({
    supplier_price: initialSource?.supplier_price || '',
    supplier_currency: initialSource?.supplier_currency || 'USD',
    weight_lb: initialSource?.weight_lb || '',
    delivery_days_min: initialSource?.delivery_days_min || '',
    delivery_days_max: initialSource?.delivery_days_max || '',
  });
  const [, force] = useState(0);
  const set = (k, v) => setF(s => ({ ...s, [k]: v }));
  const setComboField = (key, field, value) => setF(s => ({ ...s, variantStock: { ...s.variantStock, [key]: { ...(s.variantStock?.[key] || {}), [field]: value } } }));
  const combos = editableVariantCombos(f.variants, f.variantStock);
  const source = f._raw?.sources?.[0] || null;
  const quote = source?.current_price_quote;
  const sourced = Boolean(source);
  const pricingApproved = source?.pricing_status === 'approved';
  const creator = f.creator || normalizeCreator(f._raw);
  const createdAt = f.createdAt || f._raw?.created_at || null;
  const allCategories = catList.length > 0 ? catList : [...CATEGORIES, ...ADMIN_EXTRA_CATS];
  const selectedCategory =
    (f.categoryId != null && f.categoryId !== ''
      ? allCategories.find(c => String(c.id) === String(f.categoryId))
      : null) ||
    allCategories.find(c => c.slug === f.category) ||
    null;

  const categoryOptions = allCategories
    .filter(c => c?.id != null || c?.slug)
    .map(c => ({
      value: c.id != null ? String(c.id) : String(c.slug),
      label: c.name,
    }));
  const categorySelectValue = selectedCategory?.id != null
    ? String(selectedCategory.id)
    : (f.categoryId != null && f.categoryId !== ''
      ? String(f.categoryId)
      : (selectedCategory?.slug || f.category || ''));
  if (categorySelectValue && !categoryOptions.some(o => o.value === categorySelectValue)) {
    categoryOptions.unshift({
      value: categorySelectValue,
      label: f._raw?.category?.name || f.category || `Category #${categorySelectValue}`,
    });
  }

  const handleCategoryChange = (v) => {
    const nextCat = allCategories.find(c => (c.id != null ? String(c.id) : String(c.slug)) === String(v)) || null;
    const nextSubs = Array.isArray(nextCat?.subcategories) ? nextCat.subcategories : [];
    const keepsSub = f.subcategoryId != null && nextSubs.some(sub => String(sub.id) === String(f.subcategoryId));
    setF(s => ({
      ...s,
      category: nextCat?.slug || '',
      categoryId: nextCat?.id ?? (/^\d+$/.test(String(v)) ? Number(v) : null),
      ...(keepsSub ? {} : { subcategoryId: null, subcategoryName: '' }),
    }));
  };

  const subcategoriesForSelected = Array.isArray(selectedCategory?.subcategories) ? selectedCategory.subcategories : [];
  const subcategoryOptions = [
    { value: '', label: 'None' },
    ...subcategoriesForSelected.map(sub => ({ value: String(sub.id), label: sub.name })),
  ];
  const subcategorySelectValue = f.subcategoryId != null && f.subcategoryId !== '' ? String(f.subcategoryId) : '';
  if (subcategorySelectValue && !subcategoryOptions.some(o => o.value === subcategorySelectValue)) {
    subcategoryOptions.push({
      value: subcategorySelectValue,
      label: f.subcategoryName || f._raw?.subcategory?.name || `Subcategory #${subcategorySelectValue}`,
    });
  }

  const handleSubcategoryChange = (v) => {
    if (!v) {
      setF(s => ({ ...s, subcategoryId: null, subcategoryName: '' }));
      return;
    }
    const matched = subcategoriesForSelected.find(sub => String(sub.id) === String(v));
    setF(s => ({
      ...s,
      subcategoryId: Number(v),
      subcategoryName: matched?.name || '',
    }));
  };

  const addCat = async (name) => {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const existing = allCategories.find(c => c.slug === slug);
    if (existing) {
      handleCategoryChange(existing.id != null ? String(existing.id) : existing.slug);
      return;
    }
    try {
      const res = await adminCategoriesApi.create({ name });
      const created = res?.data ?? res;
      const newEntry = {
        id: created?.id ?? null,
        slug: created?.slug || slug,
        name: created?.name || name,
        subcategories: Array.isArray(created?.subcategories) ? created.subcategories : [],
      };
      if (newEntry.id != null) {
        setCatList(prev => [...prev, newEntry]);
      } else {
        ADMIN_EXTRA_CATS.push(newEntry);
        force(n => n + 1);
      }
      setF(s => ({
        ...s,
        category: newEntry.slug,
        categoryId: newEntry.id,
        subcategoryId: null,
        subcategoryName: '',
      }));
      onCategoriesChanged?.();
      addToast('Category “' + name + '” added');
    } catch (e) {
      addToast(messageFrom(e));
    }
  };

  const addSubcat = async (name) => {
    if (!selectedCategory?.id) {
      addToast('Select a category first');
      return;
    }
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const existing = subcategoriesForSelected.find(sub => sub.slug === slug || sub.name?.toLowerCase() === name.toLowerCase());
    if (existing) {
      setF(s => ({ ...s, subcategoryId: existing.id, subcategoryName: existing.name }));
      return;
    }
    try {
      const res = await adminCategoriesApi.create({ name, parent_id: selectedCategory.id });
      const created = res?.data ?? res;
      const newSub = {
        id: created?.id,
        slug: created?.slug || slug,
        name: created?.name || name,
      };
      if (newSub.id != null) {
        setCatList(prev => prev.map(c => (
          String(c.id) === String(selectedCategory.id)
            ? { ...c, subcategories: [...(Array.isArray(c.subcategories) ? c.subcategories : []), newSub] }
            : c
        )));
        setF(s => ({ ...s, subcategoryId: newSub.id, subcategoryName: newSub.name }));
      }
      onCategoriesChanged?.();
      addToast('Subcategory “' + name + '” added');
    } catch (e) {
      addToast(messageFrom(e));
    }
  };
  const applySource = updated => {
    setF(current => ({
      ...current,
      price: Number(updated.final_price_ngn || updated.current_price_quote?.proposed_price_ngn || current.price) || 0,
      _raw: {
        ...current._raw,
        ...(updated.product ? {
          price: updated.product.price ?? current._raw?.price,
          compare_at_price: updated.product.compare_at_price ?? null,
          discount_active: Boolean(updated.product.discount_active),
          discount_percentage: updated.product.discount_percentage ?? 0,
          discount_starts_at: updated.product.discount_starts_at ?? null,
          discount_ends_at: updated.product.discount_ends_at ?? null,
          status: updated.product.status ?? current._raw?.status,
        } : {}),
        sources: [updated, ...(current._raw?.sources || []).filter(item => item.id !== updated.id)],
      },
    }));
  };
  const recalculate = async () => {
    setPricingBusy(true);
    try {
      const payload = Object.fromEntries(Object.entries(pricingInputs).filter(([, value]) => value !== '').map(([key, value]) => [key, key === 'supplier_currency' ? String(value).toUpperCase() : Number(value)]));
      const updated = await sourcingApi.recalculatePrice(source.id, payload);
      applySource(updated);
      addToast(updated.pricing_status === 'pending_approval' ? 'Price calculated. Review and approve it below.' : 'Pricing details saved. Complete the missing information.');
    } catch (error) {
      addToast(messageFrom(error));
    } finally {
      setPricingBusy(false);
    }
  };
  const approve = async () => {
    setPricingBusy(true);
    try {
      const updated = await sourcingApi.approvePrice(source.id, quote?.id);
      applySource(updated);
      addToast('Selling price approved. This product can now be published.');
    } catch (error) {
      addToast(messageFrom(error));
    } finally {
      setPricingBusy(false);
    }
  };
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <>
      <div className="adm-drawer-scrim" onClick={onClose} />
      <div className="adm-modal adm-modal-lg" role="dialog" aria-modal="true" aria-label={f._new ? 'Add product' : 'Edit product'}>
        <div className="adm-drawer-h">
          <div>
            <h3>{f._new ? 'Add product' : 'Edit product'}</h3>
            {!f._new && f.id && <small className="muted">Product #{f.id}{source ? ` · ${source.supplier}` : ''}{creator ? ` · Added by ${creator.username || creator.name}` : ''}</small>}
          </div>
          <button className="adm-icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        </div>
        <div className="adm-drawer-body">
          <div className="adm-prod-modal-grid">
            <div className="adm-prod-modal-side">
              <label className="adm-img-drop" style={{ height: 220 }}>
                {f._img
                  ? <img src={f._img} alt="preview" className="adm-img-preview" />
                  : (!f._new && f._raw)
                    ? <div className="adm-drawer-thumb" style={{ height: '100%' }}><Thumb product={f._raw} src={REAL_IMG[f._raw.id]} /></div>
                    : <span className="adm-img-empty"><Icon name="download" size={26} /><b>Add product photo</b><small>Click to upload, JPG, PNG or WEBP</small></span>}
                <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => {
                  const file = e.target.files && e.target.files[0]; if (!file) return;
                  const r = new FileReader(); r.onload = () => set('_img', r.result); r.readAsDataURL(file);
                }} />
                {f._img && <span className="adm-img-replace"><Icon name="edit" size={13} /> Change photo</span>}
              </label>
              {Array.isArray(f._raw?.images) && f._raw.images.length > 1 && (
                <div className="adm-field">
                  <span>All photos ({f._raw.images.length})</span>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    {f._raw.images.map((img, i) => {
                      const src = typeof img === 'string' ? img : img?.url || img?.path;
                      if (!src) return null;
                      return <img key={img?.id ?? i} src={src} alt="" style={{ width: 54, height: 54, borderRadius: 'var(--r-md)', objectFit: 'cover', border: '1.5px solid var(--border)' }} />;
                    })}
                  </div>
                </div>
              )}

              <label className="adm-field"><span>Category</span>
                <AdmSelect value={categorySelectValue} options={categoryOptions} onChange={handleCategoryChange} creatable onCreate={addCat} />
              </label>

              <label className="adm-field"><span>Subcategory</span>
                <AdmSelect
                  value={subcategorySelectValue}
                  options={subcategoryOptions}
                  onChange={handleSubcategoryChange}
                  creatable={Boolean(selectedCategory?.id)}
                  createLabel="subcategory"
                  onCreate={addSubcat}
                />
              </label>

              <label className="adm-field"><span>Catalog status</span>
                <AdmSelect value={f.status || 'draft'} options={[{ value: 'draft', label: 'Draft' }, { value: 'active', label: 'Active' }, { value: 'archived', label: 'Archived' }]} onChange={v => set('status', v)} />
                {sourced && source.pricing_status === 'pending_approval' && <small className="muted">Saving as Active will approve the displayed price and publish the product.</small>}
                {sourced && !pricingApproved && source.pricing_status !== 'pending_approval' && <small className="muted">{pricingIssueMessage(source)} Update the pricing inputs or pricing settings, then recalculate.</small>}
              </label>

              {!f._new && (
                <div className="panel" style={{ padding: 12 }}>
                  <div className="row between" style={{ marginBottom: 4, gap: 8 }}>
                    <small className="muted" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em', fontSize: 11 }}>Uploaded by</small>
                    {creator?.role && <span className="adm-pill muted" style={{ fontSize: 10.5, padding: '2px 8px' }}>{creator.role}</span>}
                  </div>
                  {creator ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <b style={{ fontSize: 13.5 }}>
                        {creator.name || creator.username}
                        {creator.username && creator.name && creator.name !== creator.username ? <span className="muted" style={{ fontWeight: 500 }}> (@{creator.username})</span> : null}
                      </b>
                      {creator.email && <small className="muted">{creator.email}</small>}
                      {createdAt && <small className="muted">{new Date(createdAt).toLocaleString()}</small>}
                    </div>
                  ) : (
                    <small className="muted">Unknown</small>
                  )}
                  {(source?.last_synced_at || f._raw?.updated_at) && (
                    <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <small className="muted" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em', fontSize: 11 }}>Last updated</small>
                      <small className="muted">{new Date(source?.last_synced_at || f._raw?.updated_at).toLocaleString()}</small>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="adm-prod-modal-main">
              <div className="adm-field-row">
                <label className="adm-field"><span>Product name</span><input value={f.name} onChange={e => set('name', e.target.value)} placeholder="Product name" /></label>
                <label className="adm-field"><span>Brand</span><input value={f.brand} onChange={e => set('brand', e.target.value)} placeholder="Brand" /></label>
              </div>

              <div className="adm-field-row">
                <label className="adm-field"><span>{sourced ? 'Approved / proposed price (₦)' : 'Price (₦)'}</span><input type="number" min="0" step="0.01" value={f.price} onChange={e => set('price', e.target.value)} disabled={sourced} />{sourced && <small className="muted">Managed by supplier pricing below.</small>}</label>
                <label className="adm-field"><span>Stock</span><input type="number" min="0" step="1" value={f._stock} onChange={e => set('_stock', e.target.value)} /></label>
              </div>

              {f.id && f.id !== 'new' && (
                <section className="adm-supplier-card">
                  <div className="adm-supplier-head">
                    <div>
                      <b>Price discount &amp; timer</b>
                      <small className="muted" style={{ display: 'block', marginTop: 2 }}>
                        {f._raw?.discount_active
                          ? `Active: ${naira(Number(f.price))} (slashed from ${naira(Number(f._raw?.compare_at_price || f.price))}) · ${f._raw?.discount_ends_at ? 'Ends ' + new Date(f._raw.discount_ends_at).toLocaleString() : 'No expiry (infinite)'}`
                          : 'Slash the selling price by percentage or fixed amount, with optional start & end timer.'}
                      </small>
                    </div>
                    {f._raw?.discount_active && <span className="adm-pill ok">-{f._raw?.discount_percentage || 0}% OFF</span>}
                  </div>
                  <div className="adm-field-row">
                    <label className="adm-field">
                      <span>Discount type</span>
                      <select value={discMode} onChange={e => setDiscMode(e.target.value)}>
                        <option value="pct">Percentage (%)</option>
                        <option value="price">Slashed price (₦)</option>
                      </select>
                    </label>
                    <label className="adm-field">
                      <span>{discMode === 'pct' ? 'Discount (%)' : 'New buying price (₦)'}</span>
                      <input type="number" min="1" step="0.01" value={discValue} onChange={e => setDiscValue(e.target.value)} placeholder={discMode === 'pct' ? 'e.g. 20' : 'e.g. 40000'} />
                    </label>
                  </div>
                  <div className="adm-field-row">
                    <label className="adm-field">
                      <span>Starts at (optional)</span>
                      <input type="datetime-local" value={discStartsAt} onChange={e => setDiscStartsAt(e.target.value)} />
                    </label>
                    <label className="adm-field">
                      <span>Ends at (blank = infinite)</span>
                      <input type="datetime-local" value={discEndsAt} onChange={e => setDiscEndsAt(e.target.value)} />
                    </label>
                  </div>
                  <div className="adm-supplier-actions">
                    <button
                      type="button"
                      className="adm-btn ghost"
                      disabled={discBusy || !discValue}
                      onClick={async () => {
                        const num = Number(discValue);
                        if (!num || num <= 0) { addToast('Enter a valid discount value'); return; }
                        setDiscBusy(true);
                        try {
                          const payload = discMode === 'pct' ? { discount_percentage: num } : { discounted_price: num };
                          if (discStartsAt) payload.discount_starts_at = new Date(discStartsAt).toISOString();
                          if (discEndsAt) payload.discount_ends_at = new Date(discEndsAt).toISOString();
                          const res = await adminProductsApi.applyDiscount(f.id, payload);
                          const updated = res?.data ?? res;
                          if (updated) {
                            const mergedRaw = { ...f._raw, ...updated, sources: updated.sources ?? f._raw?.sources };
                            const remapped = mapAdminProduct(mergedRaw);
                            setVariants(f.id, remapped.variants || []);
                            setF(curr => ({
                              ...curr,
                              price: remapped.price,
                              variants: remapped.variants,
                              variantStock: remapped.variantStock,
                              _raw: remapped._raw,
                            }));
                          }
                          invalidateStorefrontCatalogCache();
                          onMutated?.();
                          addToast('Discount applied');
                        } catch (err) {
                          addToast(messageFrom(err));
                        } finally {
                          setDiscBusy(false);
                        }
                      }}
                    >
                      {discBusy ? 'Applying…' : 'Apply discount'}
                    </button>
                    {f._raw?.discount_active && (
                      <button
                        type="button"
                        className="adm-btn ghost"
                        style={{ color: 'var(--red)' }}
                        disabled={discBusy}
                        onClick={async () => {
                          setDiscBusy(true);
                          try {
                            const res = await adminProductsApi.removeDiscount(f.id);
                            const updated = res?.data ?? res;
                            setDiscValue('');
                            setDiscStartsAt('');
                            setDiscEndsAt('');
                            if (updated) {
                              const mergedRaw = { ...f._raw, ...updated, sources: updated.sources ?? f._raw?.sources };
                              const remapped = mapAdminProduct(mergedRaw);
                              setVariants(f.id, remapped.variants || []);
                              setF(curr => ({
                                ...curr,
                                price: remapped.price,
                                variants: remapped.variants,
                                variantStock: remapped.variantStock,
                                _raw: remapped._raw,
                              }));
                            }
                            invalidateStorefrontCatalogCache();
                            onMutated?.();
                            addToast('Discount removed');
                          } catch (err) {
                            addToast(messageFrom(err));
                          } finally {
                            setDiscBusy(false);
                          }
                        }}
                      >
                        Remove discount
                      </button>
                    )}
                  </div>
                </section>
              )}

              {sourced && (
                <section className="adm-supplier-card">
                  <div className="adm-supplier-head">
                    <div>
                      <b>Supplier pricing</b>
                      <small className="muted" style={{ display: 'block', marginTop: 2 }}>
                        {source.supplier} · {source.external_product_id}
                        {source.last_synced_at ? ` · Last synced ${new Date(source.last_synced_at).toLocaleString()}` : ''}
                      </small>
                    </div>
                    <div className="row" style={{ gap: 6 }}>
                      {queuedItem?.status && (
                        <span className={'adm-pill ' + (queuedItem.status === 'completed' ? 'ok' : queuedItem.status === 'failed' ? 'bad' : 'warn')}>
                          {queuedItem.status === 'pending'
                            ? 'Queued for update'
                            : queuedItem.status === 'processing'
                              ? 'Updating…'
                              : queuedItem.status === 'failed'
                                ? 'Update failed'
                                : 'Synced'}
                        </span>
                      )}
                      <span className={'adm-pill ' + (pricingApproved ? 'ok' : source.pricing_status === 'blocked' ? 'bad' : 'warn')}>{String(source.pricing_status || 'pending').replaceAll('_', ' ')}</span>
                    </div>
                  </div>
                  {queuedItem?.status === 'failed' && queuedItem.error_message && (
                    <div className="adm-note" style={{ color: 'var(--red)' }}>
                      <Icon name="info" size={14} /> Last extension update failed: {queuedItem.error_message}
                    </div>
                  )}

                  <div className="adm-field-row">
                    <label className="adm-field"><span>Supplier price</span><input type="number" min="0" step="0.01" value={pricingInputs.supplier_price} onChange={e => setPricingInputs(current => ({ ...current, supplier_price: e.target.value }))} /></label>
                    <label className="adm-field"><span>Currency</span><input maxLength="3" value={pricingInputs.supplier_currency} onChange={e => setPricingInputs(current => ({ ...current, supplier_currency: e.target.value.toUpperCase() }))} /></label>
                  </div>

                  <div className="adm-field-row-3">
                    <label className="adm-field"><span>Weight (lb)</span><input type="number" min="0" step="0.01" value={pricingInputs.weight_lb} onChange={e => setPricingInputs(current => ({ ...current, weight_lb: e.target.value }))} /></label>
                    <label className="adm-field"><span>Delivery min (days)</span><input type="number" min="1" value={pricingInputs.delivery_days_min} onChange={e => setPricingInputs(current => ({ ...current, delivery_days_min: e.target.value }))} /></label>
                    <label className="adm-field"><span>Delivery max (days)</span><input type="number" min="1" value={pricingInputs.delivery_days_max} onChange={e => setPricingInputs(current => ({ ...current, delivery_days_max: e.target.value }))} /></label>
                  </div>

                  {quote?.missing_inputs?.length > 0 && <div className="adm-note"><Icon name="info" size={14} /> Missing: {quote.missing_inputs.join(', ').replaceAll('_', ' ')}</div>}
                  {quote?.blocked_reasons?.length > 0 && <div className="adm-note" style={{ color: 'var(--red)' }}><Icon name="info" size={14} /> Blocked: {quote.blocked_reasons.join(', ').replaceAll('_', ' ')}</div>}

                  {(quote?.proposed_price_ngn || quote?.cost_breakdown || source?.cost_breakdown || source?.final_price_ngn) && (
                    <PriceBreakdown
                      quote={quote || source?.approved_price_quote || null}
                      source={source}
                      product={f._raw}
                    />
                  )}

                  <div className="row" style={{ gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                    {source.supplier_url && (
                      <button
                        type="button"
                        className="adm-btn ghost"
                        disabled={queueBusy || queuedItem?.status === 'pending' || queuedItem?.status === 'processing'}
                        onClick={async () => {
                          setQueueBusy(true);
                          try {
                            const res = await sourcingApi.enqueueProductUpdates([f.id]);
                            const nextItem = res?.queued?.[0] || res?.already_queued?.[0] || { status: 'pending' };
                            setQueuedItem(nextItem);
                            onMutated?.();
                            addToast(res?.message || 'Added to extension product update queue.');
                          } catch (err) {
                            addToast(messageFrom(err));
                          } finally {
                            setQueueBusy(false);
                          }
                        }}
                      >
                        <Icon name="refresh" size={14} /> {queueBusy ? 'Queueing…' : queuedItem?.status === 'pending' ? 'Queued for extension' : queuedItem?.status === 'processing' ? 'Updating…' : 'Queue extension update'}
                      </button>
                    )}
                    <button type="button" className="adm-btn ghost" onClick={recalculate} disabled={pricingBusy}>{pricingBusy ? 'Working…' : 'Recalculate'}</button>
                    {source.pricing_status === 'pending_approval' && <button type="button" className="adm-btn primary" onClick={approve} disabled={pricingBusy}>Approve price</button>}
                  </div>
                </section>
              )}

              <section className="adm-supplier-card">
                <div className="adm-supplier-head">
                  <div>
                    <b>Product Commission Overrides</b>
                    <small className="muted" style={{ display: 'block', marginTop: 2 }}>Leave blank to inherit from subcategory, category, or global channel rate.</small>
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {[
                    ['affiliate', 'Affiliate'],
                    ['microstore', 'MicroStore'],
                    ['celebrity_store', 'Celebrity Store'],
                  ].map(([ch, label]) => {
                    const meta = f.commissionOverrides?.[ch] || f._raw?.commission_overrides?.[ch] || null;
                    const entry = f.commissionDraft?.[ch] || { rate_percent: '', apply_volume_tiers: false };
                    const hasOverride = String(entry.rate_percent ?? '').trim() !== '';
                    const inheritedPct = meta?.inherited_rate_percent != null ? Number(meta.inherited_rate_percent) : null;
                    const inheritedSource = meta?.inherited_source || 'global';
                    const effectivePct = hasOverride ? Number(entry.rate_percent) : (inheritedPct ?? 0);
                    const estPrice = Number(f.price) || 0;
                    const estPayout = estPrice > 0 && Number.isFinite(effectivePct) ? Math.round((estPrice * effectivePct) / 100) : 0;
                    const profit = f.profitNgn != null ? Number(f.profitNgn) : (f._raw?.profit_ngn != null ? Number(f._raw.profit_ngn) : null);
                    const exceedsProfit = profit != null && profit > 0 && estPayout > profit;
                    return (
                      <div key={ch} style={{ padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div className="row between" style={{ gap: 8, flexWrap: 'wrap' }}>
                          <div className="row" style={{ gap: 8 }}>
                            <b style={{ fontSize: 13.5 }}>{label}</b>
                            <span className={`adm-pill ${hasOverride ? 'info' : 'muted'}`} style={{ fontSize: 11 }}>
                              {hasOverride ? 'Product override' : inheritedPct != null ? `Inherits ${inheritedPct}% (${inheritedSource})` : 'Inherits default'}
                            </span>
                          </div>
                          <small className="muted">Est. payout: <b>{naira(estPayout)}</b></small>
                        </div>
                        <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                          <div className="prc-input-wrap" style={{ maxWidth: 140 }}>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.01"
                              placeholder={inheritedPct != null ? String(inheritedPct) : '0'}
                              value={entry.rate_percent}
                              onChange={(e) => setF((s) => ({
                                ...s,
                                commissionDraft: {
                                  ...s.commissionDraft,
                                  [ch]: { ...(s.commissionDraft?.[ch] || {}), rate_percent: e.target.value },
                                },
                              }))}
                            />
                            <span className="prc-unit">%</span>
                          </div>
                          {hasOverride && (
                            <>
                              <label className="row" style={{ gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                                <input
                                  type="checkbox"
                                  checked={Boolean(entry.apply_volume_tiers)}
                                  onChange={(e) => setF((s) => ({
                                    ...s,
                                    commissionDraft: {
                                      ...s.commissionDraft,
                                      [ch]: { ...(s.commissionDraft?.[ch] || {}), apply_volume_tiers: e.target.checked },
                                    },
                                  }))}
                                />
                                <span>Also apply monthly volume tiers</span>
                              </label>
                              <button
                                type="button"
                                className="adm-btn ghost"
                                style={{ padding: '4px 10px', fontSize: 12 }}
                                onClick={() => setF((s) => ({
                                  ...s,
                                  commissionDraft: {
                                    ...s.commissionDraft,
                                    [ch]: { rate_percent: '', apply_volume_tiers: false },
                                  },
                                }))}
                              >
                                Clear
                              </button>
                            </>
                          )}
                        </div>
                        {exceedsProfit && (
                          <div className="adm-note" style={{ color: 'var(--red)', marginTop: 2 }}>
                            <Icon name="info" size={13} /> Payout ({naira(estPayout)}) exceeds product profit ({naira(profit)}).
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              <label className="adm-field"><span>Description</span><textarea rows={3} value={f.desc || (f._raw && f._raw.desc) || ''} onChange={e => set('desc', e.target.value)} placeholder="Short product description" /></label>
              <VariantsEditor variants={f.variants} onChange={v => set('variants', v)} />
              {combos.length > 0 && (
                <div className="adm-field">
                  <span>Variant pricing, stock &amp; SKU ({combos.length})</span>
                  {combos.map(c => {
                    const rec = f.variantStock?.[c.key] || {};
                    return (
                      <div key={c.key} className="adm-field-row" style={{ alignItems: 'flex-end', display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr 0.7fr', gap: 8 }}>
                        <div style={{ paddingBottom: 10, minWidth: 0 }}><small className="muted">{Object.entries(c.attributes).map(([k, v]) => `${k}: ${v}`).join(' · ')}</small></div>
                        <label className="adm-field"><span>Price (₦)</span><input type="number" min="0" step="100" value={rec.price ?? ''} placeholder={String(f.price || 'Base price')} onChange={e => setComboField(c.key, 'price', e.target.value === '' ? null : Number(e.target.value))} /></label>
                        <label className="adm-field"><span>SKU</span><input value={rec.sku ?? ''} placeholder={defaultSku(f.name, c.attributes)} onChange={e => setComboField(c.key, 'sku', e.target.value)} /></label>
                        <label className="adm-field"><span>Stock</span><input type="number" min="0" value={rec.stock ?? ''} onChange={e => setComboField(c.key, 'stock', e.target.value)} /></label>
                      </div>
                    );
                  })}
                  <p className="muted" style={{ fontSize: 11.5, marginTop: -4 }}>Each variation combination can have its own price, SKU, and stock count. Leave Price blank to use the product&apos;s base price.</p>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="adm-drawer-f">
          <button className="adm-btn ghost" onClick={onClose}>Cancel</button>
          <button className="adm-btn primary" disabled={!f.name.trim() || !f.brand.trim()} onClick={() => onSave(f)}>{f._new ? 'Create product' : 'Save changes'}</button>
        </div>
      </div>
    </>
  );
}

/* ---------- ORDERS ---------- */
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Deliberately not toLocaleDateString — its output depends on the runtime's
// ICU data, which can differ between the Node server (SSR) and the browser
// (hydration), producing a React hydration mismatch (confirmed live, see
// the same fix in components/pages/Account.jsx).
function fmtOrderDate(d) {
  if (!d) return '';
  const dt = new Date(d);
  return isNaN(dt) ? String(d) : `${dt.getDate()} ${MONTHS_SHORT[dt.getMonth()]} ${dt.getFullYear()}`;
}

function useOrderDetail(order) {
  const [detail, setDetail] = useState(order?.raw || null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminOrdersApi.get(order.id);
      setDetail(res?.data || res || order.raw);
    } catch {
      setDetail(order.raw);
    } finally {
      setLoading(false);
    }
  }, [order]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { detail: detail || order?.raw || {}, loading, reload };
}

function InvoiceModal({ order, onClose }) {
  const addToast = useAdminToast();
  const [paperWidth, setPaperWidth] = useState('80mm');
  const { detail: receiptOrder, loading } = useOrderDetail(order);
  const previewHtml = buildThermalReceiptHtml(receiptOrder, paperWidth);

  return (
    <>
      <div className="adm-drawer-scrim" onClick={onClose} />
      <div className="adm-modal inv-modal" role="dialog" aria-label="Thermal Receipt">
        <div className="adm-drawer-h">
          <h3>Thermal Receipt · #{order.id}</h3>
          <button className="adm-icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        </div>
        <div className="adm-drawer-body">
          <div className="row between" style={{ marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
            <span className="muted" style={{ fontSize: 12.5 }}>POS thermal roll format (monospace, monochrome, 0mm margin)</span>
            <div className="row" style={{ gap: 6 }}>
              {['80mm', '58mm'].map((w) => (
                <button
                  key={w}
                  type="button"
                  className={`adm-chip${paperWidth === w ? ' on' : ''}`}
                  onClick={() => setPaperWidth(w)}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', background: 'var(--surface-2)', padding: 14, borderRadius: 8, border: '1px solid var(--border)' }}>
              <div className="adm-skel" style={{ width: paperWidth === '58mm' ? 230 : 320, height: 440, borderRadius: 4 }} />
            </div>
          ) : (
            <div style={{ display: 'flex', justifyContent: 'center', background: 'var(--surface-2)', padding: 14, borderRadius: 8, border: '1px solid var(--border)' }}>
              <iframe
                title={`receipt-${order.id}`}
                srcDoc={previewHtml}
                style={{
                  width: paperWidth === '58mm' ? 230 : 320,
                  height: 440,
                  border: '1px solid #d4d4d8',
                  background: '#ffffff',
                }}
              />
            </div>
          )}

          <div className="adm-drawer-foot">
            <button className="adm-btn ghost" onClick={onClose}>Close</button>
            <button
              className="adm-btn ghost"
              disabled={loading}
              onClick={() => {
                downloadThermalReceipt(receiptOrder, paperWidth);
                addToast(`Receipt #${order.id} (${paperWidth}) downloaded`);
              }}
            >
              <Icon name="download" size={15} /> Download ({paperWidth})
            </button>
            <button
              className="adm-btn primary"
              disabled={loading}
              onClick={() => printThermalReceipt(receiptOrder, paperWidth)}
            >
              Print Thermal Receipt
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

function ShippingLabelModal({ order, onClose, onDispatched }) {
  const addToast = useAdminToast();
  const { detail: labelOrder, loading, reload } = useOrderDetail(order);
  const [dispatching, setDispatching] = useState(false);
  const labelHtml = buildShippingLabelHtml(labelOrder);
  const hasTracking = !!labelOrder?.tracking?.tracking_number;
  const isRedStar = (labelOrder?.delivery_method ?? order.raw?.delivery_method) === 'redstar';
  const carrierName = isRedStar ? 'Red Star Logistics' : 'GIG Logistics';
  const tracking = labelOrder?.tracking ?? order.raw?.tracking;
  const needsGigRetry = !isRedStar && (tracking?.needs_retry || (!hasTracking && ['confirmed', 'processing'].includes(labelOrder?.status ?? order.status) && (labelOrder?.payment_status ?? order.paymentStatus) === 'paid'));

  const registerShipment = async () => {
    setDispatching(true);
    try {
      const dispatch = isRedStar ? adminOrdersApi.shipRedStar : adminOrdersApi.shipGig;
      const payload = !isRedStar && tracking?.booking_status === 'booking' ? { force_retry: true } : {};
      await dispatch(order.id, payload);
      addToast(`Order #${order.id} registered with ${carrierName}`);
      await reload();
      onDispatched?.();
    } catch (error) {
      addToast(messageFrom(error));
    } finally {
      setDispatching(false);
    }
  };

  return (
    <>
      <div className="adm-drawer-scrim" onClick={onClose} />
      <div className="adm-modal inv-modal" role="dialog" aria-label="Shipping Label">
        <div className="adm-drawer-h">
          <h3>Shipping Label · #{order.id}</h3>
          <button className="adm-icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        </div>
        <div className="adm-drawer-body">
          <div className="row between" style={{ marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
            <span className="muted" style={{ fontSize: 12.5 }}>
              4×6″ (100×150mm) thermal shipping label · {hasTracking ? `Waybill: ${labelOrder.tracking.tracking_number}` : `Not yet registered with ${carrierName}`}
            </span>
            {!loading && !hasTracking && (
              <button
                type="button"
                className="adm-btn primary"
                disabled={dispatching}
                onClick={registerShipment}
              >
                <Icon name="truck" size={14} /> {dispatching ? 'Registering…' : (needsGigRetry ? 'Retry GIG booking' : `Register with ${carrierName}`)}
              </button>
            )}
          </div>
          {!loading && !hasTracking && tracking?.booking_error && (
            <div className="adm-note" style={{ marginBottom: 12 }}>
              <Icon name="info" size={15} /> {tracking.booking_error}
            </div>
          )}

          {loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', background: 'var(--surface-2)', padding: 14, borderRadius: 8, border: '1px solid var(--border)' }}>
              <div className="adm-skel" style={{ width: 380, height: 520, borderRadius: 4 }} />
            </div>
          ) : (
            <div style={{ display: 'flex', justifyContent: 'center', background: 'var(--surface-2)', padding: 14, borderRadius: 8, border: '1px solid var(--border)' }}>
              <iframe
                title={`shipping-label-${order.id}`}
                srcDoc={labelHtml}
                style={{
                  width: 380,
                  height: 520,
                  border: '1px solid #d4d4d8',
                  background: '#ffffff',
                }}
              />
            </div>
          )}

          <div className="adm-drawer-foot">
            <button className="adm-btn ghost" onClick={onClose}>Close</button>
            <button
              className="adm-btn ghost"
              disabled={loading}
              onClick={() => {
                downloadShippingLabel(labelOrder);
                addToast(`Shipping label #${order.id} downloaded`);
              }}
            >
              <Icon name="download" size={15} /> Download Label
            </button>
            <button
              className="adm-btn primary"
              disabled={loading}
              onClick={() => printShippingLabel(labelOrder)}
            >
              Print Shipping Label
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

function OrderDrawer({ title, sub, saving, canSave, onClose, onSave, saveLabel, children }) {
  return (
    <>
      <div className="adm-drawer-scrim" onClick={onClose} />
      <aside className="adm-drawer" role="dialog" aria-modal="true" aria-label={title}>
        <div className="adm-drawer-h">
          <div><h3>{title}</h3>{sub && <small className="muted">{sub}</small>}</div>
          <button className="adm-icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        </div>
        <div className="adm-drawer-body">{children}</div>
        <div className="adm-drawer-f">
          <button className="adm-btn ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="adm-btn primary" onClick={onSave} disabled={saving || !canSave}>{saving ? 'Saving…' : saveLabel}</button>
        </div>
      </aside>
    </>
  );
}

// The generic status-update endpoint's own enum only covers
// processing/in_transit/delivered — "shipped" is set via the dedicated
// /ship action below instead (it needs courier/tracking_number, not just
function renderProcurementPill(order, onClick) {
  const summary = order.procurementSummary;
  if (!summary || order.status === 'cancelled' || order.paymentStatus !== 'paid') {
    return <span className="muted" style={{ fontSize: 12 }}>—</span>;
  }
  const { status, bought_items: bought = 0, total_items: total = 0 } = summary;
  const cls = status === 'bought' ? 'ok' : status === 'partially_bought' ? 'warn' : 'muted';
  const label =
    status === 'bought'
      ? `Bought (${bought}/${total})`
      : status === 'partially_bought'
        ? `Partial (${bought}/${total})`
        : 'Not bought';
  return (
    <button
      type="button"
      onClick={onClick}
      className={`adm-pill ${cls}`}
      style={{ border: 'none', cursor: 'pointer' }}
      title="View item supplier purchase status"
    >
      {label}
    </button>
  );
}

function OrderProcurementDrawer({ order, canPurchase, onClose, onUpdated }) {
  const toast = useAdminToast();
  const { detail, loading, reload } = useOrderDetail(order);
  const [extRef, setExtRef] = useState('');
  const [notes, setNotes] = useState('');
  const [busyId, setBusyId] = useState(null);

  const items = Array.isArray(detail?.items) ? detail.items : [];
  const unboughtIds = items.filter((it) => !it?.procurement?.purchased).map((it) => it.id);
  const isPaidActive = detail?.payment_status === 'paid' && ['confirmed', 'processing'].includes(String(detail?.status || '').toLowerCase());

  const markItems = async (itemIds) => {
    if (!itemIds.length) return;
    setBusyId(itemIds.length > 1 ? 'all' : itemIds[0]);
    try {
      await adminProcurementApi.markPurchased({
        order_item_ids: itemIds,
        external_supplier_order_id: extRef.trim() || null,
        notes: notes.trim() || null,
        source_channel: 'admin_web',
      });
      toast(`Marked ${itemIds.length} item${itemIds.length === 1 ? '' : 's'} as bought`);
      setExtRef('');
      setNotes('');
      await reload();
      await onUpdated?.();
    } catch (err) {
      toast(messageFrom(err));
    } finally {
      setBusyId(null);
    }
  };

  const unmarkItem = async (itemId) => {
    setBusyId(itemId);
    try {
      await adminProcurementApi.unmarkPurchased({
        order_item_ids: [itemId],
        reason: 'Reverted from Admin Orders drawer',
      });
      toast('Item reverted to Not Bought');
      await reload();
      await onUpdated?.();
    } catch (err) {
      toast(messageFrom(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <div className="adm-drawer-scrim" onClick={onClose} />
      <div className="adm-drawer" role="dialog" aria-label="Supplier purchase status">
        <div className="adm-drawer-h">
          <h3>Supplier Purchase Status · #{order.id}</h3>
          <button className="adm-icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        </div>
        <div className="adm-drawer-body">
          {loading ? (
            <SkeletonRows rows={4} />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="row between" style={{ gap: 8, flexWrap: 'wrap' }}>
                <span className="muted" style={{ fontSize: 12.5 }}>
                  Order <b>{detail?.number || `#${order.id}`}</b> · {items.length} line item{items.length === 1 ? '' : 's'}
                </span>
                {canPurchase && isPaidActive && unboughtIds.length > 0 && (
                  <button
                    type="button"
                    className="adm-btn primary"
                    disabled={busyId !== null}
                    onClick={() => markItems(unboughtIds)}
                  >
                    <Icon name="check" size={14} /> {busyId === 'all' ? 'Saving…' : `Mark All Bought (${unboughtIds.length})`}
                  </button>
                )}
              </div>

              {canPurchase && isPaidActive && unboughtIds.length > 0 && (
                <div className="panel" style={{ padding: 12, background: 'var(--surface-2)', display: 'grid', gap: 8 }}>
                  <label className="adm-field" style={{ margin: 0 }}>
                    <span>Supplier Order # (optional)</span>
                    <input value={extRef} onChange={(e) => setExtRef(e.target.value)} placeholder="e.g. Amazon 112-8941234-5521009" />
                  </label>
                  <label className="adm-field" style={{ margin: 0 }}>
                    <span>Note (optional)</span>
                    <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Purchased via Limitra account" />
                  </label>
                </div>
              )}

              {items.map((it) => {
                const proc = it.procurement || {};
                const opts = Object.entries(it.selected_options || {});
                return (
                  <div key={it.id} className="panel" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div className="row between" style={{ gap: 8, alignItems: 'flex-start' }}>
                      <div>
                        <b>{it.name}</b>
                        <div className="muted" style={{ fontSize: 12 }}>
                          Qty ×{it.quantity} {it.sku ? `· SKU ${it.sku}` : ''}
                        </div>
                      </div>
                      <span className={`adm-pill ${proc.purchased ? 'ok' : 'warn'}`}>
                        {proc.purchased ? 'Bought' : 'Not bought'}
                      </span>
                    </div>

                    {opts.length > 0 && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {opts.map(([k, v]) => (
                          <span key={k} className="adm-pill muted" style={{ fontSize: 11 }}>{k}: {String(v)}</span>
                        ))}
                      </div>
                    )}

                    {proc.purchased ? (
                      <div className="row between" style={{ gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
                        <span className="muted">
                          Supplier: <b style={{ textTransform: 'capitalize' }}>{proc.supplier || '—'}</b>
                          {proc.external_supplier_order_id ? ` · Ref #${proc.external_supplier_order_id}` : ''}
                          {proc.purchased_by?.email ? ` · by ${proc.purchased_by.email}` : ''}
                          {proc.purchased_at ? ` · ${fmtOrderDate(proc.purchased_at)}` : ''}
                        </span>
                        <div className="row" style={{ gap: 6 }}>
                          {proc.supplier_product_url && (
                            <a href={proc.supplier_product_url} target="_blank" rel="noopener noreferrer" className="adm-btn ghost" style={{ padding: '4px 8px', fontSize: 12 }}>
                              Supplier ↗
                            </a>
                          )}
                          {canPurchase && (
                            <button
                              type="button"
                              className="adm-btn ghost"
                              style={{ padding: '4px 8px', fontSize: 12 }}
                              disabled={busyId !== null}
                              onClick={() => unmarkItem(it.id)}
                            >
                              {busyId === it.id ? '…' : 'Undo'}
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      canPurchase && isPaidActive && (
                        <div className="row" style={{ justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="adm-btn ghost"
                            style={{ padding: '4px 10px', fontSize: 12 }}
                            disabled={busyId !== null}
                            onClick={() => markItems([it.id])}
                          >
                            <Icon name="check" size={13} /> {busyId === it.id ? 'Saving…' : 'Mark Bought'}
                          </button>
                        </div>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="adm-drawer-foot">
          <button className="adm-btn ghost" onClick={onClose}>Close</button>
        </div>
      </div>
    </>
  );
}

// a status string).
const STATUS_UPDATE_OPTIONS = ['processing', 'in_transit', 'delivered'];

export function AdminOrders() {
  const { user } = useStore();
  const canPurchase = hasPermission(user, 'procurement.purchase');
  const highlight = useSearchParams().get('highlight');
  useHighlight(highlight);
  const toast = useAdminToast();
  const [orders, setOrders] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState('All');
  const [procFilter, setProcFilter] = useState('all');
  const [procOrder, setProcOrder] = useState(null);
  const [shippingLabel, setShippingLabel] = useState(null);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('recent');
  const [invoice, setInvoice] = useState(null);
  const [shipDraft, setShipDraft] = useState(null);
  const [statusDraft, setStatusDraft] = useState(null);
  const [refundDraft, setRefundDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [bulkStatus, setBulkStatus] = useState(null);
  const [exporting, setExporting] = useState(false);

  const loadOrders = useCallback(async () => {
    try {
      const res = await adminOrdersApi.list({ per_page: 30 });
      const list = Array.isArray(res) ? res : (res?.data ?? res?.items ?? res?.orders ?? []);
      setOrders((Array.isArray(list) ? list : []).map(normalizeAdminOrder));
    } catch (error) {
      toast(messageFrom(error));
    } finally {
      setLoaded(true);
    }
  }, [toast]);

  // Initial network hydration is intentionally triggered when the page mounts.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadOrders(); }, [loadOrders]);

  const tabs = ['All', ...ORDER_STATUSES];
  const O = orders;
  const matchesOrder = (o) => {
    if (status !== 'All' && o.status !== status) return false;
    if (procFilter !== 'all') {
      const pStatus = o.procurementSummary?.status || 'unbought';
      if (o.paymentStatus !== 'paid' || o.status === 'cancelled') return false;
      if (pStatus !== procFilter) return false;
    }
    if (q && !String(o.id).toLowerCase().includes(q.toLowerCase()) && !(o.customer || '').toLowerCase().includes(q.toLowerCase()) && !String(o.raw?.number || '').toLowerCase().includes(q.toLowerCase())) {
      return false;
    }
    return true;
  };
  const sortOrder = (a, b) => {
    if (sort === 'total-high') return b.total - a.total;
    if (sort === 'total-low') return a.total - b.total;
    if (sort === 'items') return b.itemCount - a.itemCount;
    if (sort === 'oldest') return new Date(a.date) - new Date(b.date);
    return new Date(b.date) - new Date(a.date);
  };
  const list = O.filter(matchesOrder).sort(sortOrder);
  const exportOrders = async () => {
    setExporting(true);
    try {
      const rows = [];
      let page = 1;
      let lastPage;
      do {
        const response = await adminOrdersApi.list({ page, per_page: 100, status: status === 'All' ? undefined : status });
        rows.push(...response.items.map(normalizeAdminOrder));
        lastPage = response.pagination.last_page;
        page++;
      } while (page <= lastPage);
      downloadCsv([
        ['Order ID', 'Order number', 'Customer', 'Status', 'Payment status', 'Date', 'Items', 'Total'],
        ...rows.filter(matchesOrder).sort(sortOrder).map((order) => [
          order.id, order.raw.number, order.customer, order.status, order.paymentStatus, order.date, order.itemCount, order.total,
        ]),
      ], 'limitra-orders.csv');
    } catch (error) {
      toast(messageFrom(error));
    } finally {
      setExporting(false);
    }
  };
  const { shown: oShown, pagerProps: oPager } = usePager(list, q + status + procFilter + sort);
  const toggleSelected = (id) => setSelected(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const pageAllSelected = oShown.length > 0 && oShown.every(o => selected.has(o.id));
  const toggleSelectPage = () => setSelected(s => {
    const n = new Set(s);
    oShown.forEach(o => pageAllSelected ? n.delete(o.id) : n.add(o.id));
    return n;
  });

  const submitStatus = async () => {
    if (!statusDraft?.status || !statusDraft.note.trim()) return;
    setSaving(true);
    try {
      await adminOrdersApi.updateStatus(statusDraft.order.id, { status: statusDraft.status, note: statusDraft.note.trim() });
      toast('Order status updated');
      setStatusDraft(null);
      await loadOrders();
    } catch (error) { toast(messageFrom(error)); } finally { setSaving(false); }
  };

  // No bulk order-status endpoint — fires PATCH /admin/orders/{id}/status for
  // each selected order individually (Promise.allSettled).
  const submitBulkStatus = async () => {
    if (!bulkStatus?.status || !bulkStatus.note.trim()) return;
    setSaving(true);
    try {
      const ids = [...selected];
      const results = await Promise.allSettled(ids.map(id => adminOrdersApi.updateStatus(id, { status: bulkStatus.status, note: bulkStatus.note.trim() })));
      const failed = results.filter(r => r.status === 'rejected').length;
      toast(failed === 0 ? `Status updated for ${ids.length} order${ids.length === 1 ? '' : 's'}` : `Updated ${ids.length - failed} of ${ids.length} — ${failed} failed`);
      setBulkStatus(null);
      setSelected(new Set());
      await loadOrders();
    } finally { setSaving(false); }
  };

  const submitShip = async () => {
    if (!shipDraft?.courier.trim() || !shipDraft.tracking_number.trim()) return;
    setSaving(true);
    try {
      await adminOrdersApi.ship(shipDraft.order.id, { courier: shipDraft.courier.trim(), tracking_number: shipDraft.tracking_number.trim() });
      toast('Order marked as shipped');
      setShipDraft(null);
      await loadOrders();
    } catch (error) { toast(messageFrom(error)); } finally { setSaving(false); }
  };

  const submitRefund = async () => {
    if (!refundDraft?.amount || !refundDraft.reason.trim()) return;
    setSaving(true);
    try {
      await adminOrdersApi.refund(refundDraft.order.id, { amount: Number(refundDraft.amount), method: refundDraft.method, reason: refundDraft.reason.trim() });
      toast('Refund submitted');
      setRefundDraft(null);
      await loadOrders();
    } catch (error) { toast(messageFrom(error)); } finally { setSaving(false); }
  };

  return (
    <>
      <AdmHead title="Orders" sub={`${O.length} total orders`}>
        <button className="adm-btn ghost" onClick={exportOrders} disabled={exporting}><Icon name="download" size={15} /> {exporting ? 'Exporting…' : 'Export filtered CSV'}</button>
      </AdmHead>
      <div className="adm-filters">
        <div className="adm-mini-search"><Icon name="search" size={16} className="muted" /><input placeholder="Search order # or customer…" value={q} onChange={e => setQ(e.target.value)} /></div>
        {tabs.map(t => <button key={t} className={'adm-chip' + (status === t ? ' on' : '')} onClick={() => setStatus(t)}>{t === 'All' ? 'All' : (ORDER_STATUS_LABEL[t] || t)}</button>)}
        <div className="adm-filters-r" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <AdmSelect compact icon="bag" title="Supplier status" value={procFilter} options={[{ value: 'all', label: 'Supplier: All' }, { value: 'unbought', label: 'Supplier: Not bought' }, { value: 'partially_bought', label: 'Supplier: Partial' }, { value: 'bought', label: 'Supplier: Bought' }]} onChange={setProcFilter} />
          <AdmSelect compact icon="sort" title="Sort by" value={sort} options={[{ value: 'recent', label: 'Most recent' }, { value: 'oldest', label: 'Oldest first' }, { value: 'total-high', label: 'Total: High → Low' }, { value: 'total-low', label: 'Total: Low → High' }, { value: 'items', label: 'Most items' }]} onChange={setSort} />
        </div>
      </div>
      <div className="panel" style={{ padding: 0 }}>
        {!loaded ? <SkeletonRows rows={6} /> : (
          <>
          {selected.size > 0 && (
            <div className="row between" style={{ padding: '10px 16px', background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>
              <small><b>{selected.size}</b> order{selected.size === 1 ? '' : 's'} selected</small>
              <div className="row" style={{ gap: 8 }}>
                <button className="adm-btn primary" onClick={() => setBulkStatus({ status: STATUS_UPDATE_OPTIONS[0], note: '' })}><Icon name="edit" size={14} /> Update status</button>
                <button className="adm-btn ghost" onClick={() => setSelected(new Set())}>Clear</button>
              </div>
            </div>
          )}
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th style={{ width: 36 }}><input type="checkbox" checked={pageAllSelected} onChange={toggleSelectPage} aria-label="Select all on this page" /></th><th>Order</th><th>Customer</th><th>Date</th><th>Items</th><th>Total</th><th>Status</th><th>Supplier</th><th></th></tr></thead>
              <tbody>{oShown.map(o => (
                <tr key={o.id} data-hlkey={o.id + ' ' + (o.customer || '')}>
                  <td><input type="checkbox" checked={selected.has(o.id)} onChange={() => toggleSelected(o.id)} aria-label={`Select order #${o.id}`} /></td>
                  <td><b style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 13.5 }}>#{o.id}</b></td>
                  <td>{o.customer}</td><td className="muted">{fmtOrderDate(o.date)}</td><td>{o.itemCount}</td><td><b>{naira(o.total)}</b></td>
                  <td>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                      <span className={'adm-pill ' + (ORDER_STATUS_CLS[o.status] || 'muted')}>{ORDER_STATUS_LABEL[o.status] || o.status}</span>
                      {o.paymentStatus === 'paid' && o.status !== 'cancelled' && o.raw?.delivery_method === 'gig' && (o.raw?.tracking?.needs_retry || (!o.raw?.tracking?.tracking_number && ['confirmed', 'processing'].includes(o.status))) && (
                        <button
                          type="button"
                          className="adm-pill warn"
                          style={{ border: 'none', cursor: 'pointer', fontSize: 11 }}
                          title={o.raw?.tracking?.booking_error || 'Retry booking delivery on GIG Logistics'}
                          onClick={() => setShipDraft({ order: o, courier: 'GIG Logistics', tracking_number: '' })}
                        >
                          Retry GIG
                        </button>
                      )}
                    </div>
                  </td>
                  <td>{renderProcurementPill(o, () => setProcOrder(o))}</td>
                  <td><div className="adm-rowact">
                    <button title="Supplier purchase details" onClick={() => setProcOrder(o)}><Icon name="bag" size={15} /></button>
                    <button title="Thermal receipt / invoice" onClick={() => setInvoice(o)}><Icon name="eye" size={15} /></button>
                    <button title="Shipping label" onClick={() => setShippingLabel(o)}><Icon name="tag" size={15} /></button>
                    <button title="Update status" onClick={() => setStatusDraft({ order: o, status: STATUS_UPDATE_OPTIONS[0], note: '' })}><Icon name="edit" size={15} /></button>
                    <button title="Mark as shipped" onClick={() => setShipDraft({ order: o, courier: '', tracking_number: '' })}><Icon name="truck" size={15} /></button>
                    <button title="Refund" onClick={() => setRefundDraft({ order: o, amount: o.total, method: 'original_payment', reason: '' })}><Icon name="dollar" size={15} /></button>
                  </div></td>
                </tr>
              ))}</tbody>
            </table>
            {list.length === 0 && <div style={{ padding: '28px', textAlign: 'center', color: 'var(--text-faint)' }}>No orders match your filters.</div>}
            <Pager {...oPager} />
          </div>
          </>
        )}
      </div>
      {procOrder && <OrderProcurementDrawer order={procOrder} canPurchase={canPurchase} onClose={() => setProcOrder(null)} onUpdated={loadOrders} />}
      {invoice && <InvoiceModal order={invoice} onClose={() => setInvoice(null)} />}
      {shippingLabel && <ShippingLabelModal order={shippingLabel} onClose={() => setShippingLabel(null)} onDispatched={loadOrders} />}

      {statusDraft && (
        <OrderDrawer title={`Update status · #${statusDraft.order.id}`} saving={saving} canSave={!!statusDraft.note.trim()} onClose={() => setStatusDraft(null)} onSave={submitStatus} saveLabel="Update status">
          <label className="adm-field"><span>New status</span>
            <select value={statusDraft.status} onChange={e => setStatusDraft(c => ({ ...c, status: e.target.value }))}>
              {STATUS_UPDATE_OPTIONS.map(s => <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>)}
            </select>
          </label>
          <label className="adm-field"><span>Note</span><textarea rows="3" value={statusDraft.note} onChange={e => setStatusDraft(c => ({ ...c, note: e.target.value }))} placeholder="Why this status changed (required)" autoFocus /></label>
        </OrderDrawer>
      )}

      {bulkStatus && (
        <OrderDrawer title={`Update status · ${selected.size} order${selected.size === 1 ? '' : 's'}`} saving={saving} canSave={!!bulkStatus.note.trim()} onClose={() => setBulkStatus(null)} onSave={submitBulkStatus} saveLabel={`Update ${selected.size} order${selected.size === 1 ? '' : 's'}`}>
          <label className="adm-field"><span>New status</span>
            <select value={bulkStatus.status} onChange={e => setBulkStatus(c => ({ ...c, status: e.target.value }))}>
              {STATUS_UPDATE_OPTIONS.map(s => <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>)}
            </select>
          </label>
          <label className="adm-field"><span>Note</span><textarea rows="3" value={bulkStatus.note} onChange={e => setBulkStatus(c => ({ ...c, note: e.target.value }))} placeholder="Why this status changed (required)" autoFocus /></label>
          <div className="adm-note"><Icon name="info" size={15} /> Applied to each selected order individually; any failures are reported after the run.</div>
        </OrderDrawer>
      )}

      {shipDraft && (() => {
        const isRedStar = shipDraft.order.raw?.delivery_method === 'redstar';
        const tracking = shipDraft.order.raw?.tracking;
        const needsRetry = !isRedStar && !!tracking?.needs_retry;
        return (
        <OrderDrawer title={`Mark as shipped · #${shipDraft.order.id}`} saving={saving} canSave={!!(shipDraft.courier.trim() && shipDraft.tracking_number.trim())} onClose={() => setShipDraft(null)} onSave={submitShip} saveLabel="Mark as shipped">
          <div className="panel" style={{ padding: 12, marginBottom: 14, background: 'var(--surface-2)' }}>
            <div className="row between" style={{ gap: 10, flexWrap: 'wrap' }}>
              <div>
                <b>{isRedStar ? 'Red Star Logistics' : 'GIG Logistics'}</b>
                <div className="muted" style={{ fontSize: 12 }}>
                  {needsRetry ? 'Delivery booking is pending retry. Order remains paid and confirmed.' : 'Register the shipment and generate a waybill.'}
                </div>
              </div>
              <button
                type="button"
                className="adm-btn primary"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    const dispatch = isRedStar ? adminOrdersApi.shipRedStar : adminOrdersApi.shipGig;
                    const payload = !isRedStar && tracking?.booking_status === 'booking' ? { force_retry: true } : {};
                    await dispatch(shipDraft.order.id, payload);
                    toast('Shipment registered');
                    setShipDraft(null);
                    await loadOrders();
                  } catch (error) { toast(messageFrom(error)); } finally { setSaving(false); }
                }}
              >
                <Icon name="truck" size={14} /> {needsRetry ? 'Retry GIG booking' : 'Register shipment'}
              </button>
            </div>
            {tracking?.booking_error && (
              <div className="adm-note" style={{ marginTop: 10 }}>
                <Icon name="info" size={15} /> {tracking.booking_error}
              </div>
            )}
          </div>
          <label className="adm-field"><span>Courier (manual override)</span><input value={shipDraft.courier} onChange={e => setShipDraft(c => ({ ...c, courier: e.target.value }))} placeholder="e.g. GIG Logistics" autoFocus /></label>
          <label className="adm-field"><span>Tracking number</span><input value={shipDraft.tracking_number} onChange={e => setShipDraft(c => ({ ...c, tracking_number: e.target.value }))} /></label>
        </OrderDrawer>
        );
      })()}

      {refundDraft && (
        <OrderDrawer title={`Refund · #${refundDraft.order.id}`} saving={saving} canSave={!!(Number(refundDraft.amount) > 0 && refundDraft.reason.trim())} onClose={() => setRefundDraft(null)} onSave={submitRefund} saveLabel="Submit refund">
          <div className="adm-field-row">
            <label className="adm-field"><span>Amount (₦)</span><input type="number" min="0" value={refundDraft.amount} onChange={e => setRefundDraft(c => ({ ...c, amount: e.target.value }))} autoFocus /></label>
            <label className="adm-field"><span>Refund to</span>
              <select value={refundDraft.method} onChange={e => setRefundDraft(c => ({ ...c, method: e.target.value }))}>
                <option value="original_payment">Original payment method</option>
                <option value="wallet">Wallet credit</option>
              </select>
            </label>
          </div>
          <label className="adm-field"><span>Reason</span><textarea rows="3" value={refundDraft.reason} onChange={e => setRefundDraft(c => ({ ...c, reason: e.target.value }))} placeholder="Why this order is being refunded (required)" /></label>
        </OrderDrawer>
      )}
    </>
  );
}

/* ---------- COUPONS (connected to /admin/promotions) ---------- */
function promoTypeLabel(t) {
  if (t === 'fixed') return 'Fixed amount';
  if (t === 'free_shipping') return 'Free shipping';
  return 'Percentage';
}
function promoTypeSlug(label) {
  if (label === 'Fixed amount' || label === 'fixed') return 'fixed';
  if (label === 'Free shipping' || label === 'free_shipping') return 'free_shipping';
  return 'percentage';
}

export function AdminCoupons() {
  const { user } = useStore();
  const canManage = hasPermission(user, 'promotions.manage');
  const addToast = useAdminToast();
  const [coupons, setCoupons] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [edit, setEdit] = useState(null);
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await adminPromotionsApi.list({ per_page: 30 });
      const list = Array.isArray(res) ? res : (res?.items || res?.data || []);
      setCoupons(list);
    } catch (err) {
      addToast(messageFrom(err));
    } finally {
      setLoaded(true);
    }
  }, [addToast]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const filtered = coupons.filter(c =>
    !q.trim() || `${c.code || ''} ${c.name || ''}`.toLowerCase().includes(q.trim().toLowerCase())
  );
  const { shown: cpShown, pagerProps: cpPager } = usePager(filtered, q + coupons.length);

  const save = async (d) => {
    try {
      const type = promoTypeSlug(d.type);
      const payload = {
        code: d.code.trim().toUpperCase(),
        name: d.name.trim() || d.code.trim().toUpperCase(),
        type,
        value: type === 'free_shipping' ? 0 : Number(d.value || 0),
        minimum_spend: d.minimum_spend ? Number(d.minimum_spend) : 0,
        active: d.active !== false,
        ends_at: d.expires || null,
      };
      if (d.id) await adminPromotionsApi.update(d.id, payload);
      else await adminPromotionsApi.create(payload);
      addToast(d.id ? 'Promotion updated' : 'Promotion created');
      setEdit(null);
      await load();
    } catch (err) {
      addToast(messageFrom(err));
    }
  };

  const remove = async (c) => {
    if (!window.confirm(`Deactivate promotion "${c.code}"?`)) return;
    try {
      await adminPromotionsApi.remove(c.id);
      addToast('Promotion ' + c.code + ' deactivated');
      await load();
    } catch (err) {
      addToast(messageFrom(err));
    }
  };

  return (
    <>
      <AdmHead title="Coupons & Promotions" sub="Discounts, flash sales & campaigns">
        <button className="adm-btn ghost" onClick={load}><Icon name="refresh" size={14} /> Refresh</button>
        {canManage && (
          <button className="adm-btn primary" onClick={() => setEdit({ _new: true, code: '', name: '', type: 'Percentage', value: '', minimum_spend: '', active: true, expires: '' })}><Icon name="plus" size={15} /> Create coupon</button>
        )}
      </AdmHead>
      <div className="adm-filters">
        <div className="adm-mini-search"><Icon name="search" size={16} className="muted" /><input placeholder="Search promo code or name…" value={q} onChange={e => setQ(e.target.value)} /></div>
      </div>
      <div className="panel" style={{ padding: 0 }}>
        <div className="adm-table-wrap"><table className="adm-table">
          <thead><tr><th>Code</th><th>Name</th><th>Type</th><th>Value</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {!loaded ? (
              <tr><td colSpan={6} style={{ padding: 0 }}><SkeletonRows rows={5} /></td></tr>
            ) : cpShown.length === 0 ? (
              <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 24 }}>No promotions found.</td></tr>
            ) : cpShown.map((c) => (
              <tr key={c.id || c.code}>
                <td><b style={{ fontFamily: 'var(--font-display)', letterSpacing: '.03em' }}>{c.code}</b></td>
                <td className="muted">{c.name || '—'}</td>
                <td>{promoTypeLabel(c.type)}</td>
                <td>{c.type === 'free_shipping' ? 'Free shipping' : c.type === 'fixed' ? naira(Number(c.value || 0)) : `${Number(c.value || 0)}%`}</td>
                <td><span className={'adm-pill ' + (c.active ? 'ok' : 'muted')}>{c.active ? 'Active' : 'Inactive'}</span></td>
                <td>{canManage && (
                  <div className="adm-rowact">
                    <button title="Redemptions" onClick={async () => {
                      try {
                        const res = await adminPromotionsApi.redemptions(c.id);
                        const list = Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : [];
                        addToast(`${c.code}: ${list.length} redemption(s) recorded`);
                      } catch (err) {
                        addToast(messageFrom(err));
                      }
                    }}><Icon name="eye" size={15} /></button>
                    <button title="Edit" onClick={() => setEdit({ id: c.id, code: c.code, name: c.name || '', type: promoTypeLabel(c.type), value: c.value ?? '', minimum_spend: c.minimum_spend ?? '', active: c.active !== false, expires: c.ends_at ? String(c.ends_at).slice(0, 10) : '' })}><Icon name="edit" size={15} /></button>
                    <button className="del" title="Deactivate" onClick={() => remove(c)}><Icon name="trash" size={15} /></button>
                  </div>
                )}</td>
              </tr>
            ))}
          </tbody>
        </table><Pager {...cpPager} /></div>
      </div>
      {edit && <CouponModal draft={edit} onClose={() => setEdit(null)} onSave={save} />}
    </>
  );
}

function CouponModal({ draft, onClose, onSave }) {
  const [f, setF] = useState(draft);
  const set = (k, v) => setF(s => ({ ...s, [k]: v }));
  return (
    <>
      <div className="adm-drawer-scrim" onClick={onClose} />
      <div className="adm-modal" role="dialog" aria-label="Coupon">
        <div className="adm-drawer-h"><h3>{f._new ? 'Create coupon' : 'Edit coupon'}</h3><button className="adm-icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button></div>
        <div className="adm-drawer-body">
          <label className="adm-field"><span>Coupon code</span><input value={f.code} onChange={e => set('code', e.target.value.toUpperCase())} placeholder="e.g. WELCOME15" /></label>
          <label className="adm-field"><span>Name / Description</span><input value={f.name} onChange={e => set('name', e.target.value)} placeholder="15% off first order" /></label>
          <div className="adm-field-row">
            <label className="adm-field"><span>Type</span><AdmSelect value={f.type} options={['Percentage', 'Fixed amount', 'Free shipping']} onChange={v => set('type', v)} /></label>
            <label className="adm-field"><span>{f.type === 'Percentage' ? 'Percent off' : f.type === 'Fixed amount' ? 'Amount (₦)' : 'Value'}</span><input type="number" min="0" value={f.value} onChange={e => set('value', e.target.value)} placeholder={f.type === 'Percentage' ? '15' : '5000'} disabled={f.type === 'Free shipping'} /></label>
          </div>
          <div className="adm-field-row">
            <label className="adm-field"><span>Minimum spend (₦)</span><input type="number" min="0" value={f.minimum_spend} onChange={e => set('minimum_spend', e.target.value)} placeholder="0" /></label>
            <label className="adm-field"><span>Status</span><AdmSelect value={f.active ? 'Active' : 'Inactive'} options={['Active', 'Inactive']} onChange={v => set('active', v === 'Active')} /></label>
          </div>
          <label className="adm-field"><span>Expires</span><AdmDate value={f.expires} onChange={v => set('expires', v)} placeholder="Pick a date" /></label>
        </div>
        <div className="adm-drawer-f"><button className="adm-btn ghost" onClick={onClose}>Cancel</button><button className="adm-btn primary" disabled={!f.code.trim()} onClick={() => onSave(f)}>{f._new ? 'Create coupon' : 'Save changes'}</button></div>
      </div>
    </>
  );
}

/* ---------- INVENTORY ---------- */
export function AdminInventory() {
  const addToast = useAdminToast();
  const highlight = useSearchParams().get('highlight');
  useHighlight(highlight);
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [stat, setStat] = useState('All');
  const [sort, setSort] = useState('stock-low');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [invItems, setInvItems] = useState([]);
  const [pagination, setPagination] = useState({ current_page: 1, last_page: 1, total: 0, per_page: 25 });
  const [summary, setSummary] = useState(null);
  const [inventoryLoading, setInventoryLoading] = useState(true);
  const [inventoryError, setInventoryError] = useState(null);
  const inventoryRequest = useRef(0);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [adjustments, setAdjustments] = useState([]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(q.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const loadAdjustments = async () => {
    try {
      const res = await adminInventoryApi.adjustments({ per_page: 30 });
      setAdjustments(Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : []);
      setHistoryOpen(true);
    } catch (err) {
      addToast(messageFrom(err));
    }
  };

  const setThreshold = async (p) => {
    const raw = window.prompt(`Low-stock threshold for ${p.name}:`, String(p.threshold ?? 6));
    if (raw == null) return;
    const threshold = parseInt(raw, 10);
    if (Number.isNaN(threshold) || threshold < 0) { addToast('Enter a valid non-negative integer'); return; }
    try {
      await adminInventoryApi.updateThreshold(p.id, { low_stock_threshold: threshold });
      addToast(`Low-stock threshold updated to ${threshold}`);
      await loadInventory();
    } catch (err) {
      addToast(messageFrom(err));
    }
  };

  const loadInventory = useCallback(async () => {
    const request = ++inventoryRequest.current;
    setInventoryLoading(true);
    setInventoryError(null);
    try {
      const statusMap = {
        'In stock': 'in_stock',
        'Low stock': 'low_stock',
        'Out of stock': 'out_of_stock',
      };
      const sortMap = {
        'stock-low': 'stock_asc',
        'stock-high': 'stock_desc',
        'name-az': 'name_asc',
      };
      const params = {
        page,
        per_page: perPage,
        summary: 1,
        sort: sortMap[sort] || 'stock_asc',
      };
      if (debouncedQ) params.search = debouncedQ;
      if (statusMap[stat]) params.status = statusMap[stat];

      const response = await adminInventoryApi.list(params);
      if (inventoryRequest.current !== request) return;
      const items = Array.isArray(response?.items) ? response.items : Array.isArray(response) ? response : [];
      setInvItems(items.map((item) => ({
        id: item.id,
        name: item.name,
        slug: item.sku || item.slug || String(item.id),
        stock: Number(item.stock ?? 0),
        threshold: Number(item.low_stock_threshold ?? 6),
        image: item.image || item.images?.[0]?.url || item.images?.[0] || null,
      })));
      const pg = response?.pagination || {};
      const total = Number(pg.total ?? items.length) || 0;
      const lastPage = Math.max(1, Number(pg.last_page ?? Math.ceil(total / perPage)) || 1);
      setPagination({
        current_page: Math.max(1, Number(pg.current_page ?? page) || 1),
        last_page: lastPage,
        total,
        per_page: Number(pg.per_page ?? perPage) || perPage,
      });
      if (response?.summary) {
        setSummary(response.summary);
      }
    } catch (error) {
      if (inventoryRequest.current === request) setInventoryError(messageFrom(error));
    } finally {
      if (inventoryRequest.current === request) setInventoryLoading(false);
    }
  }, [page, perPage, sort, stat, debouncedQ]);

  useEffect(() => {
    loadInventory();
    return () => { inventoryRequest.current += 1; };
  }, [loadInventory]);

  const stk = (p) => p.stock ?? 0;
  const statusOf = (p) => {
    const s = stk(p);
    const th = p.threshold ?? 6;
    return s === 0 ? 'Out of stock' : s <= th ? 'Low stock' : 'In stock';
  };
  const totalTracked = summary?.total_skus ?? pagination.total;
  const lowStockCount = summary?.low_stock ?? invItems.filter(p => statusOf(p) === 'Low stock').length;
  const outStockCount = summary?.out_of_stock ?? invItems.filter(p => statusOf(p) === 'Out of stock').length;

  const adjustStock = async (p) => {
    const raw = window.prompt(`Adjust stock for ${p.name} (enter positive or negative integer):`, '10');
    if (raw == null) return;
    const delta = parseInt(raw, 10);
    if (!delta || Number.isNaN(delta)) { addToast('Enter a valid non-zero number'); return; }
    try {
      await adminInventoryApi.adjustProduct(p.id, { quantity_delta: delta, reason: 'Admin inventory adjustment' });
      addToast(`Stock adjusted by ${delta > 0 ? '+' : ''}${delta}`);
      await loadInventory();
    } catch (err) {
      addToast(messageFrom(err));
    }
  };

  return (
    <>
      <AdmHead title="Inventory" sub="Stock levels & alerts">
        <button className="adm-btn ghost" onClick={loadAdjustments}><Icon name="clock" size={14} /> Adjustment history</button>
        <button className="adm-btn ghost" onClick={loadInventory} disabled={inventoryLoading}><Icon name="refresh" size={14} /> Refresh</button>
      </AdmHead>
      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}>
        <Kpi ic="package" tint="#0438B6" label="SKUs tracked" val={totalTracked} delta="" up />
        <Kpi ic="info" tint="#F5A623" label="Low stock" val={lowStockCount} delta="" up />
        <Kpi ic="close" tint="#E5484D" label="Out of stock" val={outStockCount} delta="" up />
      </div>
      <div className="adm-filters">
        <div className="adm-mini-search"><Icon name="search" size={16} className="muted" /><input placeholder="Search products or SKU…" value={q} onChange={e => setQ(e.target.value)} /></div>
        <div className="adm-filters-r">
          <AdmSelect compact icon="filter" title="Filter by status" value={stat} options={['All', 'In stock', 'Low stock', 'Out of stock']} onChange={v => { setStat(v); setPage(1); }} />
          <AdmSelect compact icon="sort" title="Sort by" value={sort} options={[{ value: 'stock-low', label: 'Stock: Low → High' }, { value: 'stock-high', label: 'Stock: High → Low' }, { value: 'name-az', label: 'Name: A → Z' }]} onChange={v => { setSort(v); setPage(1); }} />
        </div>
      </div>
      <div className="panel" style={{ padding: 0 }}>
        <div className="panel-h" style={{ padding: '18px 20px 0' }}><h3>Stock levels</h3></div>
        <div className="adm-table-wrap"><table className="adm-table">
          <thead><tr><th>Product</th><th>SKU</th><th>In stock</th><th>Status</th><th></th></tr></thead>
          <tbody>{invItems.map((p) => { const s = stk(p); const st = statusOf(p); return (
            <tr key={p.id} data-hlkey={p.name}><td><div className="adm-prod"><span className="adm-prod-thumb"><Thumb product={p} src={p.image || REAL_IMG[p.id]} /></span><div><b>{p.name.split(',')[0]}</b></div></div></td>
              <td className="muted">{String(p.slug || '').slice(0, 12).toUpperCase()}</td><td>{s}</td>
              <td><span className={'adm-pill ' + (s === 0 ? 'bad' : st === 'Low stock' ? 'warn' : 'ok')}>{st}</span></td>
              <td><div className="adm-rowact">
                <button title="Set low-stock threshold" disabled={inventoryLoading || !!inventoryError} onClick={() => setThreshold(p)}><Icon name="edit" size={15} /></button>
                <button title="Adjust stock" disabled={inventoryLoading || !!inventoryError} onClick={() => adjustStock(p)}><Icon name="plus" size={15} /></button>
              </div></td></tr>
          ); })}</tbody>
        </table>{(inventoryLoading || inventoryError || invItems.length === 0) && <div role={inventoryError ? "alert" : "status"} style={{ padding: '28px', textAlign: 'center', color: 'var(--text-faint)' }}>{inventoryLoading ? "Loading inventory..." : inventoryError || "No products match your filters."}</div>}<Pager page={pagination.current_page} pages={pagination.last_page} total={pagination.total} perPage={perPage} onPage={setPage} onPerPage={n => { setPerPage(n); setPage(1); }} /></div>
      </div>
      {historyOpen && (
        <>
          <div className="adm-drawer-scrim" onClick={() => setHistoryOpen(false)} />
          <div className="adm-modal" role="dialog" aria-label="Inventory adjustment history">
            <div className="adm-drawer-h"><h3>Inventory adjustment history</h3><button className="adm-icon-btn" onClick={() => setHistoryOpen(false)} aria-label="Close"><Icon name="close" size={20} /></button></div>
            <div className="adm-drawer-body" style={{ maxHeight: 420, overflowY: 'auto' }}>
              {adjustments.length === 0 ? <p className="muted">No adjustments recorded yet.</p> : (
                <div className="adm-list">
                  {adjustments.map((a, idx) => (
                    <div className="adm-li" key={a.id || idx}>
                      <div className="adm-li-main">
                        <b>{a.product?.name || `Product #${a.product_id}`}</b>
                        <small className="muted">{a.reason || 'Adjustment'} · {a.created_at ? String(a.created_at).slice(0, 10) : ''}</small>
                      </div>
                      <span className={'adm-pill ' + (Number(a.quantity_delta) >= 0 ? 'ok' : 'bad')}>{Number(a.quantity_delta) >= 0 ? `+${a.quantity_delta}` : a.quantity_delta}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="adm-drawer-f"><button className="adm-btn ghost" onClick={() => setHistoryOpen(false)}>Close</button></div>
          </div>
        </>
      )}
    </>
  );
}
