import { MicroStoresDirectory } from '@/components/pages/MicroStoresDirectory';
import { buildMetadata } from '@/lib/seo';

export const metadata = buildMetadata({
  title: 'Explore Celebrity Stores',
  description: 'Browse approved Celebrity Stores and discover their curated products.',
  path: '/celebrity-stores/explore',
});

export default function CelebrityDirectoryPage() {
  return <MicroStoresDirectory celebrity />;
}
