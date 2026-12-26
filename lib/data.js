/* LIMITRA shared data helpers.
   CATEGORIES/SUBCATS/PRODUCTS are populated at runtime from the real backend
   (categoriesApi/productsApi, see lib/api/endpoints.js) by the catalog loader
   in components/store/StoreProvider.jsx. They start empty so every call site
   across the app already renders a correct "no data yet" state for the moment
   between first paint and that fetch resolving (and if it fails — the loader
   fails open, not closed).
   setCategories/setSubcats/setProducts REASSIGN these bindings (not mutate in
   place) — every module that does `import { PRODUCTS } from '@/lib/data'` still
   sees the update with no re-import needed, because ES module imports are live
   bindings that track reassignment of the exporting module's `let`. This used
   to mutate in place instead (`.length = 0; .push(...)`), which seemed
   equivalent but silently broke any `useMemo`/`useCallback` that listed the
   array itself as a dependency (e.g. ShopPage's `filtered` list): React compares
   dependencies by reference, and an in-place-mutated array never changes
   reference, so those memos stayed stuck on their first (empty) render forever
   — products existed in the array but no page would ever show them. */
const naira = n => '₦ ' + n.toLocaleString('en-NG');

let CATEGORIES = [];
let SUBCATS = {};
// subcategory name -> real backend id, keyed "parentSlug/name" — SUBCATS above
// only keeps display names (every existing consumer renders those as plain
// labels), so this is a separate lookup for anything that needs to pass a
// real subcategory_id to the backend (see useProductSearch.js).
let SUBCAT_IDS = {};
let PRODUCTS = [];

// a few products carry hand-picked real photos (see components/ui/Shared.jsx,
// which re-exports this); the catalog loader also fills in product.id -> first
// uploaded image for anything the real backend returns with `images`.
const REAL_IMG = {
  p1: '/assets/img/cat-03.jpg',
  p2: '/assets/img/cat-02.jpg',
  iphone17promax: '/assets/img/ip17-orange-front.webp',
};

const slugify = (s) => String(s ?? '').toLowerCase().replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// cosmetic placeholder tints, cycled per category — the backend has no color/
// theme field for a category, this just keeps empty-image product cards
// visually varied. Shared by the category mapper (StoreProvider) and
// mapProduct's fallback below.
const CAT_TINTS = [
  ['rgba(4,56,182,.12)', 'rgba(4,56,182,.04)'],
  ['rgba(246,114,8,.14)', 'rgba(246,114,8,.05)'],
  ['rgba(16,122,69,.12)', 'rgba(16,122,69,.04)'],
  ['rgba(142,85,230,.12)', 'rgba(142,85,230,.04)'],
  ['rgba(229,72,77,.12)', 'rgba(229,72,77,.04)'],
  ['rgba(201,137,10,.12)', 'rgba(201,137,10,.04)'],
];

function setCategories(list) { CATEGORIES = list; }
function setSubcats(map) { SUBCATS = map; }
function setSubcatIds(map) { SUBCAT_IDS = map; }
function setProducts(list) { PRODUCTS = list; }

// Maps one raw /products (or /products/{id}) backend record onto the shape
// every storefront component actually renders (ProductCard, ListCard, etc).
// Shared by StoreProvider's catalog loader and useProductSearch (ShopPage/
// SearchPage/the storefront "Add product" pickers) so a product looks
// identical no matter which endpoint call found it. `catsById` is the
// already-mapped {id -> {slug, name, tint, ...}} category lookup built from
// CATEGORIES (see StoreProvider.applyCatalogPayload).
function mapProduct(p, catsById = {}) {
  const cat = catsById[p.category_id ?? p.category?.id];
  const imageUrls = Array.isArray(p.images)
    ? p.images.map(img => (typeof img === 'string' ? img : img?.url || img?.path)).filter(Boolean)
    : [];
  const imageUrl = imageUrls[0];
  const stock = Number(p.stock) || 0;
  if (imageUrl) REAL_IMG[p.id] = imageUrl;
  const createdAt = p.created_at ? new Date(p.created_at) : null;
  const isNew = createdAt ? (Date.now() - createdAt.getTime()) < 14 * 24 * 60 * 60 * 1000 : false;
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
    store: p.creator?.name || p.creator?.username || 'Limitra',
    rating: Number(p.average_rating ?? p.rating) || 0,
    reviews: Number(p.review_count ?? p.reviews_count ?? p.reviews) || 0,
    specs: Array.isArray(p.specifications)
      ? p.specifications.filter(s => s?.name).map(s => [s.name, s.value ?? ''])
      : [],
    images: imageUrls,
    variants: Array.isArray(p.variants) ? p.variants : [],
    badges: [...(stock === 0 ? ['out-of-stock'] : []), ...(isNew ? ['new'] : []), ...(p.is_featured ? ['hot'] : [])],
    bestseller: !!p.is_bestseller,
    tint: cat?.tint || CAT_TINTS[0],
  };
}

// Products created in the admin panel get added to this shared array for
// instant feedback in the current tab, ahead of (or alongside) the real
// productsApi.create() call — see AdminCatalog.jsx. A new array, not a push,
// for the same reference-identity reason as setProducts above.
const addAdminProduct = (p) => { PRODUCTS = [...PRODUCTS, p]; };

// Loose equality: callers pass ids sourced from several undocumented API
// response shapes (cart items, favorites, etc.) that aren't guaranteed to
// match the catalog's own id type (e.g. "42" vs 42) — a strict === here
// would silently show real items as "unavailable" on a type mismatch alone.
const byId   = id => PRODUCTS.find(p => p.id == id);
const bySlug = s => PRODUCTS.find(p => p.slug === s || p.id == s);
const byCat  = c  => PRODUCTS.filter(p => p.category === c);

// A variant option can carry its own `price` (set in the admin, see
// AdminCatalog.jsx's VariantGroupRow) that overrides the product's base price
// when that option is selected — e.g. 256GB costs more than 128GB. `selected`
// is ProductPage's {groupName: chosenOption} map. Groups are walked in their
// stored order, so if more than one group has a priced option selected (rare —
// normally only one dimension, like storage, drives price) the later group in
// `product.variants` wins; most products will only ever set this on one group.
const effectivePrice = (product, selected) => {
  let price = product?.price ?? 0;
  (product?.variants || []).forEach(g => {
    const sel = selected?.[g.name];
    if (sel?.price != null && sel.price > 0) price = sel.price;
  });
  return price;
};

// Cart lines snapshot the resolved price at add-to-cart time (`unitPrice`,
// set in StoreProvider.addToCart) so a later price/variant-price change
// doesn't retroactively change what's already in someone's cart. Falls back
// to the product's current base price for any cart line saved before this
// existed, or if it was added without going through ProductPage.
const unitPriceOf = (cartItem, product) => cartItem?.unitPrice ?? product?.price ?? 0;

// generic product-variant option lists (storage sizes, fallback swatch colours)
const VARIANTS = {
  color: [
    { name:'Titanium', hex:'#8E8E93' },
    { name:'Phantom Black', hex:'#1C1C1E' },
    { name:'Sky Blue', hex:'#5AA9E6' },
    { name:'Sunset Orange', hex:'#F67208' },
  ],
  storage: ['128GB','256GB','512GB','1TB'],
};

// detect card brand from the first digit(s) of a PAN
const cardBrand = (num) => {
  const n = (num || '').replace(/\D/g, '');
  if (/^4/.test(n)) return 'Visa';
  if (/^5[1-5]/.test(n) || /^2[2-7]/.test(n)) return 'Mastercard';
  if (/^(50|65|6)/.test(n)) return 'Verve';
  if (/^3[47]/.test(n)) return 'Amex';
  return 'Card';
};

export {
  naira, CATEGORIES, SUBCATS, SUBCAT_IDS, PRODUCTS, REAL_IMG,
  VARIANTS, byId, bySlug, byCat, cardBrand, addAdminProduct,
  slugify, setCategories, setSubcats, setSubcatIds, setProducts,
  effectivePrice, unitPriceOf, CAT_TINTS, mapProduct,
};
