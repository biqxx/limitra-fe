import { notFound } from 'next/navigation';
import { CmsContentClient } from '@/components/pages/CmsContentClient';
import {
  JsonLd,
  SITE_NAME,
  buildMetadata,
  canonicalUrl,
  fetchApiJson,
  truncateText,
} from '@/lib/seo';

async function getContentEntry(slug) {
  if (!slug || slug.startsWith('page-copy-')) return null;
  const data = await fetchApiJson(`/content/${encodeURIComponent(slug)}`, { revalidate: 0, requireSuccess: true });
  return data?.entry || data || null;
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const entry = await getContentEntry(slug);
  if (!entry) notFound();

  const title = entry.title || slug.replace(/-/g, ' ');
  const rawBody = typeof entry.body === 'string' ? entry.body : '';
  const description =
    truncateText(entry.description || rawBody, 160) ||
    `${title} — ${SITE_NAME}.`;

  return buildMetadata({
    title,
    description,
    images: entry.cover_image_url || entry.image_url,
    path: `/pages/${encodeURIComponent(slug)}`,
  });
}

export default async function CmsContentPage({ params }) {
  const { slug } = await params;
  const entry = await getContentEntry(slug);
  if (!entry) notFound();
  const pageUrl = canonicalUrl(`/pages/${encodeURIComponent(slug)}`);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: entry.title || slug,
    url: pageUrl,
  };

  return (
    <>
      <JsonLd data={jsonLd} />
      <CmsContentClient slug={slug} initialEntry={entry} />
    </>
  );
}
