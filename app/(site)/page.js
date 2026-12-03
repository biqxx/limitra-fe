import { HomePage } from '@/components/pages/HomePage';
import { buildMetadata } from '@/lib/seo';

const TITLE = 'Limitra | Nigeria’s Premium Shopping & Creator Marketplace';
const DESCRIPTION =
  'Discover exceptional products, shop your favourite brands and explore exclusive stores curated by creators you love. A new world of quality, convenience and limitless possibilities awaits.';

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

export default function Home() {
  return <HomePage />;
}
