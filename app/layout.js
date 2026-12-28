import { Suspense } from 'react';
import '@/styles/styles.css';
import TopProgressBar from '@/components/ui/TopProgressBar';
import { DEFAULT_DESCRIPTION, JsonLd, SITE_NAME, SITE_URL } from '@/lib/seo';

const API_ORIGIN = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_API_URL || 'https://api.limitra.com.ng/api/v1').origin;
  } catch {
    return 'https://api.limitra.com.ng';
  }
})();

export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} — Premium Marketplace`,
    template: `%s | ${SITE_NAME}`,
  },
  description: DEFAULT_DESCRIPTION,
  applicationName: SITE_NAME,

};

const SITE_GRAPH_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      name: SITE_NAME,
      url: SITE_URL,
      logo: SITE_URL + '/assets/logo.png',
    },
    {
      '@type': 'WebSite',
      name: SITE_NAME,
      url: SITE_URL,

    },
  ],
};

export default function RootLayout({ children }) {
  return (
    <html lang="en-NG">
      <head>
        <link rel="preconnect" href={API_ORIGIN} crossOrigin="anonymous" />
        <link rel="dns-prefetch" href={API_ORIGIN} />
      </head>
      <body>
        <JsonLd data={SITE_GRAPH_LD} />
        <Suspense fallback={null}>
          <TopProgressBar />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
