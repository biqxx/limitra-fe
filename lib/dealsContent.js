export const DEALS_CONTENT_SLUG = 'deals-offers';

export const DEFAULT_DEALS = [
  {
    id: 'flash-sales',
    slug: 'flash-sales',
    title: 'Flash Sales',
    eyebrow: 'Limited time',
    subtitle: 'Hot drops & limited-time price cuts',
    active: true,
    productIds: [],
  },
  {
    id: 'black-friday',
    slug: 'black-friday',
    title: 'Black Friday Sales',
    eyebrow: 'Black Friday',
    subtitle: 'Up to 50% off across top categories',
    active: true,
    productIds: [],
  },
];

export function slugifyDeal(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'deal';
}

export function normalizeDeal(raw) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const title = String(d.title || 'Untitled Deal').trim() || 'Untitled Deal';
  const slug = slugifyDeal(d.slug || d.id || title);
  const rawIds = Array.isArray(d.productIds) ? d.productIds : Array.isArray(d.product_ids) ? d.product_ids : [];
  const productIds = [...new Set(rawIds.map(id => Number(id)).filter(id => Number.isFinite(id) && id > 0))];
  return {
    id: String(d.id || slug),
    slug,
    title,
    eyebrow: String(d.eyebrow ?? 'Limited time'),
    subtitle: String(d.subtitle ?? ''),
    active: d.active !== false,
    productIds,
  };
}

export function parseDeals(entryOrBody) {
  if (!entryOrBody) return DEFAULT_DEALS;
  let raw = entryOrBody?.body !== undefined ? entryOrBody.body : entryOrBody;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return DEFAULT_DEALS;
    }
  }
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.deals) ? raw.deals : null;
  if (!list || list.length === 0) return DEFAULT_DEALS;
  const normalized = list.map(normalizeDeal);
  // Ensure core deals remain available if missing
  const byId = new Map(normalized.map(d => [d.id, d]));
  DEFAULT_DEALS.forEach(def => {
    if (!byId.has(def.id)) normalized.unshift({ ...def });
  });
  return normalized;
}
