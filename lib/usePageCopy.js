'use client';

import { useEffect, useState } from 'react';
import { contentApi } from '@/lib/api/endpoints';
import { pageCopySlug, pageCopyText, parsePageCopy } from './staticPages';

// Shared sections on one route should use the same in-flight request.
const requests = new Map();

function fetchCopy(id) {
  if (requests.has(id)) return requests.get(id);
  const request = contentApi.page(pageCopySlug(id))
    .then((entry) => parsePageCopy(id, entry))
    .finally(() => requests.delete(id));
  requests.set(id, request);
  return request;
}

export function usePageCopy(id) {
  const [entry, setEntry] = useState(null);

  useEffect(() => {
    let active = true;
    fetchCopy(id).then((values) => {
      if (active) setEntry({ id, values });
    }).catch(() => {});
    return () => { active = false; };
  }, [id]);

  return (key) => pageCopyText(id, entry?.id === id ? entry.values : {}, key);
}
