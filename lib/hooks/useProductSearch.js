'use client';
/* Server-driven product search/pagination, backed by the real /products
   endpoint (category_id/subcategory_id/search/price_min/price_max/in_stock/
   sort_by/sort_dir/per_page/page — see lib/api.json). Replaces filtering the
   small client-side PRODUCTS sample, which only ever covered the first ~30
   of the real backend's 11,000+ products.

   Debounces param changes (filter typing/sliders fire a new object every
   render) and caches by the exact param set for a short TTL, same pattern as
   StoreProvider's catalog cache, so paging back to a filter/page combo you
   just saw doesn't refetch. Used by ShopPage/SearchPage and the storefront
   "Add product" pickers (Microstore.jsx/CelebrityStore.jsx). */
import { useEffect, useRef, useState } from 'react';
import { productsApi } from '@/lib/api/endpoints';
import { applyStoredVariants } from '@/lib/variantsStore';
import { CATEGORIES } from '@/lib/data';
import { mapStorefrontProduct } from '@/lib/productMapper';

const TTL_MS = 60 * 1000;
const cache = new Map(); // serialized params -> { ts, items, pagination }

function serialize(params) {
  const keys = Object.keys(params || {}).filter(k => params[k] !== undefined && params[k] !== null && params[k] !== '').sort();
  return JSON.stringify(keys.map(k => [k, params[k]]));
}

export function useProductSearch(params, { debounceMs = 400, enabled = true } = {}) {
  const key = serialize(params);
  const [state, setState] = useState({ items: [], pagination: null, loading: true, error: null });
  const timerRef = useRef(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    if (!enabled) {
      setState({ items: [], pagination: null, loading: false, error: null });
      return;
    }

    const cached = cache.get(key);
    if (cached && Date.now() - cached.ts < TTL_MS) {
      setState({ items: cached.items, pagination: cached.pagination, loading: false, error: null });
      return;
    }

    setState(s => ({ ...s, loading: true, error: null }));
    const myReqId = ++reqIdRef.current;
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      try {
        const parsedParams = JSON.parse(key).reduce((o, [k, v]) => ({ ...o, [k]: v }), {});
        const res = await productsApi.list({ summary: 1, ...parsedParams });
        const rawItems = Array.isArray(res) ? res : res?.items || res?.data || [];
        const pagination = Array.isArray(res) ? null : res?.pagination || null;
        const catsById = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));
        const items = applyStoredVariants(rawItems.map(p => mapStorefrontProduct(p, catsById)));
        cache.set(key, { ts: Date.now(), items, pagination });
        if (reqIdRef.current === myReqId) setState({ items, pagination, loading: false, error: null });
      } catch (e) {
        if (reqIdRef.current === myReqId) setState(s => ({ ...s, loading: false, error: e }));
      }
    }, debounceMs);

    return () => clearTimeout(timerRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);

  return state;
}
