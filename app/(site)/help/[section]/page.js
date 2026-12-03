import { HelpPage } from '@/components/pages/Account';
import { buildMetadata } from '@/lib/seo';
import { redirect } from 'next/navigation';
import { POLICY_PATHS } from '@/lib/policyRoutes';

export const metadata = buildMetadata({
  title: 'Help Center & Customer Support',
  description: 'Find answers about Limitra orders, delivery, returns, and payments or contact customer support.',
  path: '/help',
});

export default async function HelpSectionPage({ params }) {
  const { section } = await params;
  if (Object.hasOwn(POLICY_PATHS, section)) redirect(POLICY_PATHS[section]);
  return <HelpPage section={section} />;
}
