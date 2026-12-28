import { REAL_IMG, slugify, CATEGORIES } from '@/lib/data';
import { groupsFromFlatVariants, stockMapFromFlatVariants, imageMapFromFlatVariants } from '@/lib/variants';

export const CAT_TINTS = [
  ['rgba(4,56,182,.12)', 'rgba(4,56,182,.04)'],
  ['rgba(246,114,8,.14)', 'rgba(246,114,8,.05)'],
  ['rgba(16,122,69,.12)', 'rgba(16,122,69,.04)'],
  ['rgba(142,85,230,.12)', 'rgba(142,85,230,.04)'],
  ['rgba(229,72,77,.12)', 'rgba(229,72,77,.04)'],
  ['rgba(201,137,10,.12)', 'rgba(201,137,10,.04)'],
];

export function mapStorefrontProduct(p, catsById = {}) {
  const catId = p.category_id ?? p.category?.id;
  const cat = (catId != null ? catsById[catId] : null)
    || (p.category?.slug ? CATEGORIES.find(c => c.slug === p.category.slug) : null)
    || (catId != null ? CATEGORIES.find(c => c.id == catId) : null);

  const imageUrls = Array.isArray(p.images)
    ? p.images.map(img => (typeof img === 'string' ? img : img?.url || img?.path)).filter(Boolean)
    : [];
  const imageUrl = imageUrls[0];
  const stock = Number(p.stock) || 0;
  if (imageUrl && typeof window !== 'undefined') REAL_IMG[p.id] = imageUrl;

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
    affiliateCommissionRate: p.affiliate_commission_rate != null ? Number(p.affiliate_commission_rate) : null,
    affiliateCommissionMaxRate: p.affiliate_commission_max_rate != null ? Number(p.affiliate_commission_max_rate) : null,
    tint: cat?.tint || CAT_TINTS[0],
  };
}
