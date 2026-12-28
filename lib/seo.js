export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || 'https://limitra.com.ng'
).replace(/\/+$/, '');

export const SITE_NAME = 'Limitra';

export const DEFAULT_DESCRIPTION =
  'Shop curated electronics, fashion, lifestyle, beauty, and home essentials on Limitra — Nigeria\'s premium marketplace with verified sellers, creator microstores, and fast nationwide delivery.';

const API_BASE = (
  process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'https://api.limitra.com.ng/api/v1'
).replace(/\/+$/, '');

export function canonicalUrl(path = '/') {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return normalized === '/' ? SITE_URL : `${SITE_URL}${normalized}`;
}

export function truncateText(value, maxLength = 158) {
  const clean = String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength - 1).trimEnd()}…`;
}

export async function fetchApiJson(path, { revalidate = 300, timeoutMs = 8000, requireSuccess = false } = {}) {
  const url = path.startsWith('http')
    ? path
    : `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      next: { revalidate },
      signal: controller.signal,
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('Unable to load storefront content.');
    const payload = await res.json().catch(() => null);
    if (!payload || payload.success === false) throw new Error('Invalid storefront content response.');
    return payload?.data ?? payload ?? null;
  } catch (error) {
    if (requireSuccess) throw error;
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function itemsOf(data) {
  return Array.isArray(data)
    ? data
    : Array.isArray(data.items)
      ? data.items
      : Array.isArray(data.data)
        ? data.data
        : [];
}

// Pages are fetched in concurrent batches rather than one at a time: this
// endpoint runs at ~2-4s per page regardless of page size, and the real
// catalog is 100+ pages deep, so a strictly sequential walk can take
// several minutes — well past the 60s budget Next.js gives a single static
// route export attempt during `next build`. Concurrency is safe here (a
// one-shot, hourly-revalidated build-time job), unlike on the storefront's
// request path, where the same full-catalog walk would block page loads.
export async function fetchPaginatedAll(
  path,
  { perPage = 100, maxPages = 50, revalidate = 3600, concurrency = 20 } = {}
) {
  const sep = path.includes('?') ? '&' : '?';
  const fetchPage = (page) =>
    fetchApiJson(`${path}${sep}per_page=${perPage}&page=${page}`, { revalidate });

  const first = await fetchPage(1);
  if (!first) return [];

  const all = [...itemsOf(first)];
  const lastPage = Math.min(Number(first?.pagination?.last_page || 1), maxPages);

  for (let start = 2; start <= lastPage; start += concurrency) {
    const end = Math.min(start + concurrency - 1, lastPage);
    const batch = await Promise.all(
      Array.from({ length: end - start + 1 }, (_, i) => fetchPage(start + i))
    );
    for (const data of batch) {
      if (!data) continue;
      all.push(...itemsOf(data));
    }
  }

  return all;
}

export function buildMetadata({
  title,
  description = DEFAULT_DESCRIPTION,
  path = '/',
  images,
  type = 'website',
  noindex = false,
  keywords,
  publishedTime,
  modifiedTime,
} = {}) {
  if (noindex) {
    return { title, description: description === DEFAULT_DESCRIPTION ? undefined : description, robots: { index: false, follow: false } };
  }

  const canonical = canonicalUrl(path);
  const desc = truncateText(description, 160) || DEFAULT_DESCRIPTION;
  const imageList = Array.isArray(images)
    ? images.filter(Boolean)
    : images
      ? [images]
      : [];

  const brandedTitle = title ? title + ' | ' + SITE_NAME : SITE_NAME;
  const shareImages = imageList.length ? imageList : [{ url: '/assets/logo-icon.png', alt: SITE_NAME }];

  return {
    title: { absolute: brandedTitle },
    description: desc,
    ...(keywords ? { keywords } : {}),
    alternates: { canonical },
    robots: { index: true, follow: true, 'max-image-preview': 'large' },
    openGraph: {
      title: brandedTitle,
      description: desc,
      url: canonical,
      siteName: SITE_NAME,
      type,
      locale: 'en_NG',
      images: shareImages,
      ...(type === 'article' && publishedTime ? { publishedTime } : {}),
      ...(type === 'article' && modifiedTime ? { modifiedTime } : {}),
    },
    twitter: {
      card: imageList.length > 0 ? 'summary_large_image' : 'summary',
      title: brandedTitle,
      description: desc,
      images: shareImages,
    },
  };
}

export function JsonLd({ data }) {
  if (!data) return null;
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}

