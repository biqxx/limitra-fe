import { Suspense } from 'react';
import { SearchPage } from '@/components/pages/ShopPage';
import { buildMetadata, fetchApiJson } from '@/lib/seo';

export async function generateMetadata({ searchParams }) {
  const { q } = await searchParams;
  return buildMetadata({
    title: q ? `Search results for "${q}"` : 'Search Products',
    description: 'Search curated products, brands, and categories on Limitra.',
    path: '/search',
    noindex: true,
  });
}

async function SearchBody({ searchParams }) {
  const { q } = await searchParams;
  const term = typeof q === 'string' ? q.trim() : '';
  const initialSearch = term
    ? await fetchApiJson(
        `/products?q=${encodeURIComponent(term)}&sort=relevance&per_page=30&page=1&summary=1`,
        { revalidate: 60, timeoutMs: 6000 },
      )
    : null;
  return <SearchPage q={q} initialSearch={initialSearch} />;
}

export default function SearchRoutePage({ searchParams }) {
  return (
    <Suspense fallback={null}>
      <SearchBody searchParams={searchParams} />
    </Suspense>
  );
}
