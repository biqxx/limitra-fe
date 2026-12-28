import { notFound } from 'next/navigation';
import { BlogIndexClient } from '@/components/pages/BlogIndexClient';
import { blogPageHref, pageCopySlug } from '@/lib/staticPages';
import { buildMetadata, fetchApiJson } from '@/lib/seo';

const BLOG_METADATA = {
  title: 'Shopping Guides and Marketplace News',
  description:
    'Read product buying guides, creator spotlights, and marketplace updates from Limitra.',
};

async function getPage(searchParams) {
  const { page } = await searchParams;
  const raw = Array.isArray(page) ? page[0] : page;
  if (!raw) return 1;
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < 1 || value > 2147483647) notFound();
  return value;
}

export async function generateMetadata({ searchParams }) {
  const page = await getPage(searchParams);
  return buildMetadata({
    ...BLOG_METADATA,
    ...(page > 1 && { title: BLOG_METADATA.title + ' - Page ' + page }),
    path: blogPageHref(page),
  });
}

export default async function BlogIndexPage({ searchParams }) {
  const page = await getPage(searchParams);
  const [result, copyEntry] = await Promise.all([
    fetchApiJson('/blog/posts?per_page=24&page=' + page, { requireSuccess: true }),
    fetchApiJson(`/content/${pageCopySlug('blog')}`, { revalidate: 0 }),
  ]);
  if (!result) notFound();
  const posts = Array.isArray(result.items) ? result.items : [];
  const lastPage = Number(result.pagination?.last_page) || 1;
  if (page > lastPage) notFound();
  return <BlogIndexClient posts={posts} page={page} lastPage={lastPage} copyEntry={copyEntry} />;
}
