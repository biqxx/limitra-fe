'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

const CONSENT_KEY = 'lim_cookie_consent_v1';

export function getCookieConsent() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CONSENT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function hasAnalyticsConsent() {
  const c = getCookieConsent();
  return Boolean(c?.analytics);
}

function loadAnalyticsScripts() {
  if (typeof window === 'undefined' || !hasAnalyticsConsent()) return;

  const gaId = process.env.NEXT_PUBLIC_GA_ID;
  if (gaId && !document.getElementById('limitra-ga-script')) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function gtag() { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', gaId, { anonymize_ip: true });
    const s = document.createElement('script');
    s.id = 'limitra-ga-script';
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
    document.head.appendChild(s);
  }

  const pixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID;
  if (pixelId && !document.getElementById('limitra-meta-pixel')) {
    if (!window.fbq) {
      const n = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      };
      n.push = n;
      n.loaded = true;
      n.version = '2.0';
      n.queue = [];
      window.fbq = n;
      window._fbq = n;
    }
    window.fbq('init', pixelId);
    window.fbq('track', 'PageView');
    const s = document.createElement('script');
    s.id = 'limitra-meta-pixel';
    s.async = true;
    s.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(s);
  }
}

export function CookieConsent() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const existing = getCookieConsent();
    if (!existing) {
      setVisible(true);
    } else if (existing.analytics) {
      loadAnalyticsScripts();
    }
  }, []);

  if (!visible) return null;

  const save = (analytics) => {
    try {
      localStorage.setItem(CONSENT_KEY, JSON.stringify({ essential: true, analytics, updatedAt: new Date().toISOString() }));
      window.dispatchEvent(new CustomEvent('limitra-consent-updated', { detail: { analytics } }));
      if (analytics) loadAnalyticsScripts();
    } catch {}
    setVisible(false);
  };

  return (
    <div
      role="dialog"
      aria-label="Cookie preferences"
      style={{
        position: 'fixed',
        left: 16,
        right: 16,
        bottom: 16,
        zIndex: 9500,
        maxWidth: 560,
        margin: '0 auto',
        background: 'var(--surface, #fff)',
        border: '1px solid var(--border, #e2e8f0)',
        borderRadius: 14,
        boxShadow: '0 14px 40px rgba(15, 23, 42, 0.16)',
        padding: '16px 18px',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: 'var(--text-muted, #475569)' }}>
        We use essential cookies to run your cart and checkout, and optional analytics cookies to improve Limitra. Read our{' '}
        <Link href="/pages/cookie-policy" style={{ color: 'var(--primary)', textDecoration: 'underline' }}>Cookie Policy</Link> and{' '}
        <Link href="/pages/privacy-policy" style={{ color: 'var(--primary)', textDecoration: 'underline' }}>Privacy Policy</Link>.
      </p>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => save(false)}>Essential only</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => save(true)}>Accept all</button>
      </div>
    </div>
  );
}
