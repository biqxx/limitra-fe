'use client';

import { useEffect, useState } from 'react';
import { contentApi } from '@/lib/api/endpoints';
import { pageCopySlug, pageCopyText, parsePageCopy } from './staticPages';

const COPY_TTL_MS = 5 * 60 * 1000;
const cache = new Map(); // id -> { ts, values }
const requests = new Map();

function fetchCopy(id) {
  const cached = cache.get(id);
  if (cached && Date.now() - cached.ts < COPY_TTL_MS) {
    return Promise.resolve(cached.values);
  }
  if (requests.has(id)) return requests.get(id);
  const request = contentApi.page(pageCopySlug(id))
    .then((entry) => {
      const values = parsePageCopy(id, entry);
      cache.set(id, { ts: Date.now(), values });
      return values;
    })
    .catch(() => {
      // Negative-cache missing/404 copy entries so navigating across pages
      // does not re-fire repeated 404 requests.
      cache.set(id, { ts: Date.now(), values: {} });
      return {};
    })
    .finally(() => requests.delete(id));
  requests.set(id, request);
  return request;
}

export function usePageCopy(id) {
  const [entry, setEntry] = useState(() => {
    const cached = cache.get(id);
    return cached && Date.now() - cached.ts < COPY_TTL_MS ? { id, values: cached.values } : null;
  });

  useEffect(() => {
    const cached = cache.get(id);
    if (cached && Date.now() - cached.ts < COPY_TTL_MS) {
      setEntry({ id, values: cached.values });
      return;
    }
    let active = true;
    fetchCopy(id).then((values) => {
      if (active) setEntry({ id, values });
    }).catch(() => {});
    return () => { active = false; };
  }, [id]);

  return (key) => pageCopyText(id, entry?.id === id ? entry.values : {}, key);
}
