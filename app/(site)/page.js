import { HomePage } from '@/components/pages/HomePage';
import { buildMetadata, fetchApiJson } from '@/lib/seo';
import { HERO_CONTENT_SLUG } from '@/lib/heroSlides';

const TITLE = 'Limitra | Nigeria’s Premium Shopping & Creator Marketplace';
const DESCRIPTION =
  'Discover exceptional products, shop your favourite brands and explore exclusive stores curated by creators you love. A new world of quality, convenience and limitless possibilities awaits.';

// Revalidate the pre-rendered homepage every 60 seconds (ISR) so visitors
// receive full HTML immediately without waiting on a client-side loading spinner.
export const revalidate = 60;

// Title/description are used verbatim (bypassing buildMetadata's brand-suffix
// template and 160-char truncation) since the exact copy above is what should
// show in link previews (WhatsApp, etc.) — not a truncated/suffixed variant.
const base = buildMetadata({ path: '/', images: '/assets/img/hero-shop3d.png' });

export const metadata = {
  ...base,
  title: { absolute: TITLE },
  description: DESCRIPTION,
  openGraph: { ...base.openGraph, title: TITLE, description: DESCRIPTION },
  twitter: { ...base.twitter, title: TITLE, description: DESCRIPTION },
};

async function loadInitialHomeData() {
  const home = await fetchApiJson('/home', { revalidate: 60, timeoutMs: 8000 });

  // Consolidated backend payload (limitra-api v4+): 1 single Redis-cached call
  // already contains categories, hero, cards, deals, stores, videos, and product slices.
  if (home && Array.isArray(home.full_categories)) {
    return home;
  }

  // Rolling-deploy fallback if the frontend deploys before the consolidated /home
  // backend update: assemble the same payload shape server-side (cached via ISR).
  const [cats, productsRes, hero, microstoresRes, celebRes] = await Promise.all([
    fetchApiJson('/categories', { revalidate: 60, timeoutMs: 8000 }),
    fetchApiJson('/products?per_page=30&summary=1', { revalidate: 60, timeoutMs: 8000 }),
    fetchApiJson(`/content/${HERO_CONTENT_SLUG}`, { revalidate: 60, timeoutMs: 5000 }),
    fetchApiJson('/microstores?per_page=8', { revalidate: 60, timeoutMs: 5000 }),
    fetchApiJson('/celebrity-stores?per_page=8', { revalidate: 60, timeoutMs: 5000 }),
  ]);

  const rawProducts = Array.isArray(productsRes)
    ? productsRes
    : productsRes?.items || productsRes?.data || [];
  const rawMicrostores = Array.isArray(microstoresRes)
    ? microstoresRes
    : microstoresRes?.items || microstoresRes?.data || [];
  const rawCeleb = Array.isArray(celebRes)
    ? celebRes
    : celebRes?.items || celebRes?.data || [];
  const rawCats = Array.isArray(cats) ? cats : cats?.items || cats?.data || [];

  if (!home && rawProducts.length === 0 && rawCats.length === 0) {
    return null;
  }

  return {
    ...(home || {}),
    full_categories: rawCats,
    catalog_products: rawProducts,
    hero_slides: hero || null,
    home_cards: null,
    deals_offers: null,
    microstores: rawMicrostores.slice(0, 8),
    celebrity_stores: rawCeleb.slice(0, 8),
  };
}

export default async function Home() {
  const initialData = await loadInitialHomeData();
  return <HomePage initialData={initialData} />;
}
