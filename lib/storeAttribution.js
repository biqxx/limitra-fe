const STORAGE_KEY = 'lim_store_product_sources';
const MAX_AGE = 30 * 24 * 60 * 60 * 1000;
const MAX_PRODUCTS = 100;
const SESSION_KEY = 'lim_store_attribution_session';

export function storeAttributionSession(create = false) {
  try {
    const existing = localStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    if (!create || !globalThis.crypto?.randomUUID) return undefined;
    const session = globalThis.crypto.randomUUID();
    localStorage.setItem(SESSION_KEY, session);
    return session;
  } catch {
    return undefined;
  }
}

function readRecentSources() {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  const now = Date.now();
  return Array.isArray(saved)
    ? saved.filter((source) => source?.id && typeof source.slug === 'string' &&
      source.at <= now && source.at > now - MAX_AGE)
    : [];
}

export function rememberStoreSource(slug, productId) {
  if (!slug || productId == null) return;
  try {
    const id = String(productId);
    const recent = readRecentSources().filter((source) => source.id !== id);
    recent.unshift({ id, slug, at: Date.now() });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(recent.slice(0, MAX_PRODUCTS)));
  } catch {
    // Signed-in clicks still have server-side attribution.
  }
}

export function storeSourcesForCart(cart) {
  try {
    const ids = new Set(cart.map((item) => String(item.id)));
    return readRecentSources().filter((source) => ids.has(source.id)).map(({ id, slug }) => ({ product_id: id, slug }));
  } catch {
    return [];
  }
}
