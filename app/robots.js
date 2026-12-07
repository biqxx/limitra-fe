import { SITE_URL } from '@/lib/seo';

export default function robots() {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/admin',
          '/account',
          '/cart',
          '/checkout',
          '/auth',
          '/payment',
          '/orders',
          '/tracking',
          '/affiliate/dashboard',
          '/microstore/dashboard',
          '/celebrity-store/dashboard',
          '/staff',
          '/access-denied',
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
