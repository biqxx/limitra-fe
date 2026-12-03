import { API_BASE_URL } from '@/lib/api/config';
import { SITE_URL } from '@/lib/seo';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

export async function GET(request, { params }) {
  const { slug } = await params;
  if (!/^[a-z0-9_-]{1,255}$/i.test(slug)) {
    return new Response('Affiliate link not found.', { status: 404, headers: NO_STORE });
  }

  try {
    const api = API_BASE_URL.replace(/\/+$/, '');
    const upstream = await fetch(`${api}/l/${encodeURIComponent(slug)}`, {
      headers: { Accept: 'application/json', 'User-Agent': request.headers.get('user-agent') || '' },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (upstream.status === 404) {
      return new Response('Affiliate link not found.', { status: 404, headers: NO_STORE });
    }
    if (!upstream.ok) throw new Error('Affiliate link resolver failed.');

    const payload = await upstream.json();
    const site = new URL(request.url);
    const landing = new URL(payload?.data?.destination_url || '/', site.origin);
    const allowedOrigin = landing.origin === site.origin || landing.origin === new URL(SITE_URL).origin;
    if (!allowedOrigin || landing.pathname.startsWith('/l/') || landing.pathname.startsWith('//')) {
      landing.href = new URL('/', site).href;
    } else if (landing.pathname.startsWith('/products/')) {
      landing.pathname = landing.pathname.replace(/^\/products\//, '/product/');
    }

    const response = new Response(null, {
      status: 302,
      headers: { ...NO_STORE, Location: landing.pathname + landing.search + landing.hash },
    });
    for (const cookie of upstream.headers.getSetCookie()) {
      if (cookie.startsWith('limitra_affiliate=')) response.headers.append('Set-Cookie', cookie);
    }
    return response;
  } catch {
    return new Response('This affiliate link is temporarily unavailable.', { status: 502, headers: NO_STORE });
  }
}
