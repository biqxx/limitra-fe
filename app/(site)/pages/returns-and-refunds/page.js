import { ReturnsPolicyPage } from '@/components/pages/ReturnsPolicyPage';
import { JsonLd, SITE_NAME, buildMetadata, canonicalUrl } from '@/lib/seo';
import { POLICY_PATHS } from '@/lib/policyRoutes';

export const metadata = buildMetadata({
  title: 'Returns, Refunds & Exchanges',
  description:
    'Read Limitra Limited’s return, refund, exchange, and cancellation policy for orders delivered in Nigeria — including 7-day change-of-mind returns and 3-month fault protection.',
  path: POLICY_PATHS.returns,
});

export default function ReturnsAndRefundsPage() {
  const pageUrl = canonicalUrl(POLICY_PATHS.returns);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: `Returns, Refunds & Exchanges — ${SITE_NAME}`,
    url: pageUrl,
    mainEntity: {
      '@type': 'MerchantReturnPolicy',
      applicableCountry: 'NG',
      returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
      merchantReturnDays: 7,
      returnMethod: 'https://schema.org/ReturnByMail',
      returnFees: 'https://schema.org/ReturnShippingFees',
      refundType: 'https://schema.org/FullRefund',
    },
  };

  return (
    <>
      <JsonLd data={jsonLd} />
      <ReturnsPolicyPage />
    </>
  );
}
