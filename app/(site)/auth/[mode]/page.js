import { AuthPage } from '@/components/pages/AuthPage';
import { buildMetadata } from '@/lib/seo';
import { notFound, redirect } from 'next/navigation';

const ENTRY_MODES = new Set(['signin', 'signup', 'forgot']);

export async function generateMetadata({ params }) {
  const { mode } = await params;
  const label = mode === 'signup' ? 'Create Account' : 'Sign In';
  return buildMetadata({
    title: label,
    description: `${label} to your Limitra account.`,
    path: `/auth/${encodeURIComponent(mode || 'signin')}`,
    noindex: true,
  });
}

export default async function AuthModePage({ params }) {
  const { mode } = await params;
  if (mode === 'otp') redirect('/auth/signin');
  if (mode === 'reset') redirect('/auth/forgot');
  if (!ENTRY_MODES.has(mode)) notFound();
  return <AuthPage mode={mode} />;
}
