export const HELP_FAQ_SLUG = 'help-center-faq';

export const DEFAULT_FAQS = [
    ['How long does delivery take?', 'Delivery takes 10–14 days nationwide. You’ll get live tracking updates at every step.'],
    ['What is Limitra’s return policy?', 'You can return most items within 7 days of delivery for a full refund, provided they’re in original condition. Some categories have specific terms shown on the product page.'],
    ['How do I know a product is genuine?', 'Every Limitra seller is verified and products are quality-checked before dispatch. All orders are covered by our buyer-protection guarantee.'],
    ['What payment methods are accepted?', 'We accept debit/credit cards, direct bank transfer, and pay-on-delivery in select cities. All payments are encrypted and secure.'],
    ['Can I change my delivery address after ordering?', 'Yes, if your order hasn’t shipped yet, you can update the address from My Orders. Once shipped, contact support and we’ll do our best to help.'],
  ];


export function parseHelpFaq(entry) {
  try {
    const items = JSON.parse(entry?.body ?? 'null');
    if (Array.isArray(items) && items.every(
      (item) => Array.isArray(item) && item.length === 2 && item.every((part) => typeof part === 'string' && part.trim())
    )) return items;
  } catch {
    // Fall back to the bundled questions if the CMS body is malformed.
  }
  return DEFAULT_FAQS;
}
