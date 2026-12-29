import defaults from './staticPageCopy.json';
import { POLICY_PATHS } from './policyRoutes';

export const STATIC_COPY_PAGES = [
  ['about', 'About Us', '/about'],
  ['help', 'Help Center', '/help'],
  ['channels', 'Shopping Channels', '/channels'],
  ['careers', 'Careers', '/careers'],
  ['affiliate', 'Affiliate Program', '/affiliate'],
  ['microstores', 'Microstores', '/microstores'],
  ['celebrity-stores', 'Celebrity Stores', '/celebrity-stores'],
  ['creator-signup', 'Creator Signup Pages', '/become-affiliate'],
  ['store-directories', 'Store Directories', '/microstores/explore'],
  ['blog', 'Blog Landing Page', '/blog'],
  ['videos', 'Videos Landing Page', '/videos'],
  ['creator-program-sections', 'Shared Creator Program Sections', '/affiliate'],
].map(([id, title, path]) => ({ id, title, path, slug: pageCopySlug(id), fields: defaults[id] ?? {} }));

export const POLICY_PAGES = [
  ['Terms & Conditions', POLICY_PATHS.terms],
  ['Privacy Policy', POLICY_PATHS.privacy],
  ['Cookie Policy', POLICY_PATHS.cookies],
  ['Returns, Refunds & Exchanges', POLICY_PATHS.returns, 'returns-and-refunds'],
  ['Shipping & Delivery', '/pages/shipping-and-delivery'],
  ['Buyer Protection', '/pages/buyer-protection'],
].map(([title, path, copyId]) => (
  copyId
    ? { id: copyId, title, path, slug: pageCopySlug(copyId), fields: defaults[copyId] ?? {} }
    : { id: path, title, path, slug: path.split('/').at(-1) }
));

export function pageCopySlug(id) {
  return `page-copy-${id}`;
}

export function parsePageCopy(id, entry) {
  try {
    const values = JSON.parse(entry?.body ?? '{}');
    if (!values || typeof values !== 'object' || Array.isArray(values)) return {};
    return Object.fromEntries(Object.entries(values).filter(([key, value]) =>
      Object.hasOwn(defaults[id] ?? {}, key) && typeof value === 'string'
    ));
  } catch {
    return {};
  }
}

export function pageCopyText(id, values, key) {
  return values[key] ?? defaults[id]?.[key] ?? '';
}

export function blogPageHref(page) {
  return page > 1 ? '/blog?page=' + page : '/blog';
}
