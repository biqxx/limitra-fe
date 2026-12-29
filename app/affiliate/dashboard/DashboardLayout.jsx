'use client';
/* Affiliate dashboard shell — ported from legacy/aff-dashboard.jsx's `AffShell`.
   The legacy `page` useState + `PAGES[page]` switch is gone; {children} is whatever the
   matched route under app/affiliate/dashboard renders for the current URL. Sidebar links and
   the active-state check are built from the same `affPath` helper the page components use for
   their own internal `go(...)` navigation (see components/affiliate/Affiliate.jsx), so both
   stay in sync. */
import { Suspense, useState, useEffect, Fragment } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { Icon } from '@/components/icons/Icon';
import { FAFF_NAV, fn, affPath, initialsOf, AffiliateProvider, useAffiliate } from '@/components/affiliate/Affiliate';
import { AffiliateToastProvider } from '@/components/affiliate/AffiliateToastContext';
import { StoreProvider, useStore } from '@/components/store/StoreProvider';
import { hasAffiliateAccess } from '@/lib/auth/permissions';
// NOTE: these two stylesheets were relocated from legacy/ to styles/ as part of this
// conversion (styles/admin.css, styles/aff-dashboard.css); the affiliate dashboard depends
// on admin's shared .adm-* classes plus its own .aff-* additions on top (see
// legacy/aff-dashboard.html's <link> tags). Update these import paths if the CSS is moved
// again later.
import '@/styles/admin.css';
import '@/styles/aff-dashboard.css';

/* This tree had no StoreProvider of its own — components/affiliate/Affiliate.jsx
   reads the shared PRODUCTS array directly in several places, but with no
   Provider mounted anywhere above it those reads just saw whatever (if
   anything) another part of the app had already loaded into that same module-
   level state, frozen — Affiliate.jsx couldn't call useStore() itself to fix
   that the way ShopPage/HomePage did, since there was no context to read from.
   Split into a thin outer layout + inner shell, same shape as app/admin/layout.js,
   so StoreProvider (which calls useSearchParams(), needing a Suspense boundary)
   sits outside the shell rather than the shell needing to be the Suspense
   boundary for its own provider. The localStorage-based `lim_affiliate`/
   `lim_admin` route guard below is intentionally left as-is — swapping it for
   real `user.role` auth is a separate decision, not bundled into this fix. */
export default function AffiliateDashboardLayout({ children }) {
  return (
    <Suspense fallback={null}>
      <StoreProvider mode="affiliate">
        <AffiliateProvider>
          <AffiliateDashboardShell>{children}</AffiliateDashboardShell>
        </AffiliateProvider>
      </StoreProvider>
    </Suspense>
  );
}

function AffiliateDashboardShell({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isAuthenticated, userResolved, logout, theme, toggleTheme } = useStore();
  const { dashboard, availableBalance } = useAffiliate() || {};

  /* route guard — real session + affiliate role check */
  const allowedAffiliate = isAuthenticated && hasAffiliateAccess(user);
  useEffect(() => {
    if (!userResolved) return;
    if (!allowedAffiliate) {
      router.replace('/access-denied?need=affiliate');
    }
  }, [userResolved, allowedAffiliate, router]);

  const [collapsed, setCollapsed] = useState(false);
  const [mobOpen, setMobOpen] = useState(false);
  const [acctOpen, setAcctOpen] = useState(false);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setMobOpen(false); window.scrollTo(0, 0); }, [pathname]);

  if (!userResolved) {
    return (
      <div className="adm">
        <aside className="adm-side" aria-hidden="true" />
        <div className="adm-main">
          <div className="adm-top" />
          <div className="adm-body">
            <div className="adm-skel" style={{ width: 220, height: 24, marginBottom: 18 }} />
            <div className="kpi-grid">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="kpi"><div className="adm-skel" style={{ width: '60%', height: 24 }} /></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }
  if (!allowedAffiliate) return null;

  const displayName = user?.name || user?.username || 'Affiliate';
  const displayEmail = user?.email || '';
  const initials = initialsOf(displayName);
  const tierLabel = dashboard?.current_tier || 'Bronze';

  const go = (p) => { router.push(affPath(p)); };
  const isActive = (key) => pathname === affPath(key);
  const currentKey = FAFF_NAV.flatMap(([, items]) => items).find(([key]) => isActive(key))?.[0] || 'dashboard';

  const signOut = async () => {
    try { await logout(); } catch (e) {}
    router.replace('/');
  };

  return (
    <AffiliateToastProvider>
      <div className={'adm' + (collapsed ? ' collapsed' : '') + (mobOpen ? ' mobopen' : '')}>
        {mobOpen && <div className="adm-scrim" onClick={() => setMobOpen(false)} />}
        <aside className="adm-side">
          <div className="adm-brand"><img src="/assets/logo.png" alt="Limitra" /><span className="adm-badge aff">Affiliate</span><button className="adm-collapse-btn" onClick={() => setCollapsed(c => !c)} aria-label="Collapse sidebar" title="Collapse sidebar"><Icon name="chevleft" size={17} /></button></div>
          <nav className="adm-nav">
            {FAFF_NAV.map(([grp, items]) => (
              <Fragment key={grp}>
                <div className="adm-nav-grp">{grp}</div>
                {items.map(([key, label, ic]) => (
                  <button key={key} className={'adm-link' + (isActive(key) ? ' on' : '')} onClick={() => go(key)} title={label}><Icon name={ic} size={18} /><span>{label}</span></button>
                ))}
              </Fragment>
            ))}
          </nav>
        </aside>
        <div className="adm-main">
          <div className="adm-top">
            <button className="adm-burger" onClick={() => { if (window.matchMedia('(max-width: 860px)').matches) setMobOpen(o => !o); else setCollapsed(c => !c); }} aria-label="Toggle menu"><Icon name="menu" size={20} /></button>
            <div className="aff-balance-chip"><Icon name="card" size={15} /> Balance <b>{fn(availableBalance || 0)}</b><button className="aff-bal-wd" onClick={() => go('withdraw')}>Withdraw</button></div>
            <div className="adm-top-actions">
              <Link className="adm-icon-btn" href="/" title="View store"><Icon name="store" size={19} /></Link>
              <button className="adm-icon-btn" onClick={toggleTheme} title="Theme"><Icon name={theme === 'dark' ? 'sun' : 'moon'} size={19} /></button>
              <div className="adm-acct-wrap">
                <button className="adm-avatar" onClick={() => setAcctOpen(o => !o)}>{initials}</button>
                {acctOpen && (<>
                  <div className="adm-notif-scrim" onClick={() => setAcctOpen(false)} />
                  <div className="adm-acct" role="menu">
                    <div className="adm-acct-head"><span className="adm-avatar" style={{ width: 42, height: 42 }}>{initials}</span><div><b>{displayName}</b><small>{displayEmail}</small></div></div>
                    <div className="adm-acct-role"><span className="adm-pill info">{tierLabel} affiliate</span></div>
                    <button className="adm-acct-item" onClick={() => { go('settings'); setAcctOpen(false); }}><Icon name="lock" size={16} /> Profile &amp; settings</button>
                    <button className="adm-acct-item" onClick={() => { go('withdraw'); setAcctOpen(false); }}><Icon name="card" size={16} /> Withdraw earnings</button>
                    <Link className="adm-acct-item" href="/"><Icon name="store" size={16} /> Back to store</Link>
                    <button className="adm-acct-item danger" onClick={signOut}><Icon name="lock" size={16} /> Sign out</button>
                  </div>
                </>)}
              </div>
            </div>
          </div>
          <div className="adm-body" data-page={currentKey}>{children}</div>
        </div>
      </div>
    </AffiliateToastProvider>
  );
}
