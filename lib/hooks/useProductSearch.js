'use client';
/* Server-driven product search/pagination, backed by the real /products
   endpoint (category_id/subcategory_id/search/q/price_min/price_max/in_stock/
   sort/sort_by/sort_dir/per_page/page). Always passes summary=1 for lean payloads.

   Fires immediately on initial mount (0ms delay) and only debounces subsequent
   filter/input changes so Shop/Category/Search pages don't sit idle for 400ms
   before sending their first request. Accepts optional SSR `initialData` so
   server-rendered search results paint instantly without a client re-fetch. */
import { useCallback, useEffect, useRef, useState } from 'react';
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

function mapRawResponse(res) {
  const rawItems = Array.isArray(res) ? res : res?.items || res?.data || [];
  const pagination = Array.isArray(res) ? null : res?.pagination || null;
  const catsById = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));
  const items = applyStoredVariants(rawItems.map(p => mapStorefrontProduct(p, catsById)));
  return { items, pagination };
}

export function useProductSearch(params, { debounceMs = 400, enabled = true, initialData = null, initialParams = null } = {}) {
  const key = serialize(params);
  const initialKey = initialData ? serialize(initialParams || params) : null;
  const matchesInitial = Boolean(initialData && initialKey === key);

  const [state, setState] = useState(() => {
    if (!enabled) return { items: [], pagination: null, loading: false, error: null };
    if (matchesInitial) {
      const mapped = mapRawResponse(initialData);
      return { items: mapped.items, pagination: mapped.pagination, loading: false, error: null };
    }
    const cached = typeof window !== 'undefined' ? cache.get(key) : null;
    if (cached && Date.now() - cached.ts < TTL_MS) {
      return { items: cached.items, pagination: cached.pagination, loading: false, error: null };
    }
    return { items: [], pagination: null, loading: true, error: null };
  });

  const timerRef = useRef(null);
  const reqIdRef = useRef(0);
  const hasFetchedOnceRef = useRef(false);
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    cache.delete(key);
    hasFetchedOnceRef.current = false;
    setAttempt(a => a + 1);
  }, [key]);

  useEffect(() => {
    if (!enabled) {
      setState({ items: [], pagination: null, loading: false, error: null });
      return;
    }

    if (matchesInitial && attempt === 0) {
      const mapped = mapRawResponse(initialData);
      cache.set(key, { ts: Date.now(), items: mapped.items, pagination: mapped.pagination });
      setState({ items: mapped.items, pagination: mapped.pagination, loading: false, error: null });
      hasFetchedOnceRef.current = true;
      return;
    }

    const cached = cache.get(key);
    if (cached && Date.now() - cached.ts < TTL_MS) {
      setState({ items: cached.items, pagination: cached.pagination, loading: false, error: null });
      hasFetchedOnceRef.current = true;
      return;
    }

    const delay = hasFetchedOnceRef.current ? debounceMs : 0;
    hasFetchedOnceRef.current = true;

    setState(s => ({ ...s, loading: true, error: null }));
    const myReqId = ++reqIdRef.current;
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      try {
        const parsedParams = JSON.parse(key).reduce((o, [k, v]) => ({ ...o, [k]: v }), {});
        const res = await productsApi.list({ summary: 1, ...parsedParams });
        const { items, pagination } = mapRawResponse(res);
        cache.set(key, { ts: Date.now(), items, pagination });
        if (reqIdRef.current === myReqId) setState({ items, pagination, loading: false, error: null });
      } catch (e) {
        if (reqIdRef.current === myReqId) setState(s => ({ ...s, loading: false, error: e }));
      }
    }, delay);

    return () => clearTimeout(timerRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, attempt]);

  return { ...state, retry };
}
