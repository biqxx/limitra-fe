'use client';

import { useEffect, useState } from 'react';
import { contentApi } from '@/lib/api/endpoints';
import { Breadcrumbs, Skel, SkeletonLines } from '@/components/ui/Shared';

export function CmsContentClient({ slug, initialEntry = null }) {
  const [entry, setEntry] = useState(initialEntry);
  const [loaded, setLoaded] = useState(Boolean(initialEntry));

  useEffect(() => {
    if (!slug) return;
    contentApi.page(slug)
      .then((res) => setEntry(res?.entry || res))
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, [slug]);

  return (
    <div className="page page-fade">
      <div className="wrap" style={{ maxWidth: 820 }}>
        <Breadcrumbs items={[{ label: 'Home', to: ['home'] }, { label: entry?.title || slug }]} />
        {!loaded ? (
          <article style={{ padding: '20px 0 48px' }}>
            <Skel height={30} width="60%" style={{ marginBottom: 16 }} />
            <SkeletonLines lines={6} gap={14} />
          </article>
        ) : !entry ? (
          <div style={{ padding: '48px 0' }}><h2>Page not found</h2></div>
        ) : (
          <article style={{ padding: '20px 0 48px' }}>
            <h1 style={{ fontSize: 30, marginBottom: 16 }}>{entry.title}</h1>
            <div style={{ lineHeight: 1.75, whiteSpace: 'pre-wrap' }}>
              {typeof entry.body === 'string' ? entry.body : JSON.stringify(entry.body || '', null, 2)}
            </div>
          </article>
        )}
      </div>
    </div>
  );
}

