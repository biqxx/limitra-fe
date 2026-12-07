'use client';

export default function GlobalError({ reset }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, -apple-system, sans-serif', margin: 0, background: '#f8fafc', color: '#0f172a' }}>
        <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
          <div style={{ maxWidth: 460, textAlign: 'center', background: '#fff', padding: '36px 28px', borderRadius: 16, boxShadow: '0 8px 30px rgba(15,23,42,0.08)' }}>
            <h1 style={{ fontSize: 24, margin: '0 0 10px' }}>Something went wrong</h1>
            <p style={{ color: '#475569', fontSize: 15, lineHeight: 1.5, margin: '0 0 22px' }}>
              We hit an unexpected error loading Limitra. Please try again or return to the homepage.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => reset?.()}
                style={{ padding: '10px 18px', borderRadius: 10, border: 0, background: '#0b2545', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
              >
                Try again
              </button>
              <a
                href="/"
                style={{ padding: '10px 18px', borderRadius: 10, border: '1px solid #cbd5e1', color: '#0f172a', textDecoration: 'none', fontWeight: 600 }}
              >
                Go home
              </a>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
