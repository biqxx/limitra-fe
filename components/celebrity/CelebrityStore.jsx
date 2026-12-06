'use client';
/* LIMITRA Celebrity Store owner dashboard — sits inside the normal site chrome
   (header/footer), unlike the isolated full-viewport Admin/Affiliate dashboard
   shells, because that's how the target design presents it. Reuses the same
   Kpi/BarChart/Donut/.panel/.adm-table primitives as those dashboards (see
   components/charts/Charts.jsx, styles/admin.css) for visual consistency,
   just laid out inside the page flow instead of owning the viewport.

   Orders/Inventory/Customers/Reviews/Earnings/Withdrawals/Transactions now
   have real endpoints (myCelebrityStoreApi.orders/inventory/customers/reviews/
   earnings/withdrawals/transactions) but, like everything else undocumented
   in this app, with no published field names — every normalizer below reads
   defensively and degrades to an empty state rather than fabricating data.
   Store overview, product controls, orders and withdrawals are shared with Microstores. */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, Fragment } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { StoreOverview, StoreProducts, StoreOrders, StoreWithdrawals } from '@/components/microstore/Microstore';
import { Icon } from '@/components/icons/Icon';
import { Kpi } from '@/components/charts/Charts';
import { useStore } from '@/components/store/StoreProvider';
import { Breadcrumbs } from '@/components/ui/Shared';
import { Pager, usePager, SkeletonRows } from '@/components/admin/AdminShared';
import { normalizeConvoSummary, StoreChatThread } from '@/components/microstore/Chat';
import { useStoreChatSocket } from '@/lib/useStoreChatSocket';
import { StoreApplicationResubmission } from '@/components/forms/StoreAudienceFields';
import { naira } from '@/lib/data';
import { myCelebrityStoreApi } from '@/lib/api/endpoints';
import { messageFrom } from '@/lib/api/errors';

const fn = naira;

// Shared defensive-read helpers for the newly-added, still field-name-
// undocumented endpoints below.
const pick = (obj, keys, fallback) => { for (const k of keys) { if (obj?.[k] != null) return obj[k]; } return fallback; };
const unwrapList = (res) => Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : Array.isArray(res?.items) ? res.items : [];
const fmtDate = (v) => { if (!v) return '—'; const d = new Date(v); return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString(); };


export const CS_NAV = [
  ['Overview', [['dashboard', 'Dashboard', 'grid']]],
  ['Sales', [['orders', 'Orders', 'cart'], ['products', 'Products', 'bag'], ['inventory', 'Inventory', 'package'], ['customers', 'Customers', 'user'], ['messages', 'Messages', 'chat']]],
  ['Growth', [['analytics', 'Analytics', 'spark'], ['reviews', 'Reviews', 'star']]],
  ['Finance', [['earnings', 'Earnings', 'dollar'], ['withdrawals', 'Withdrawals', 'wallet'], ['transactions', 'Transactions', 'list']]],
  ['Store', [['storefront', 'Storefront', 'store'], ['settings', 'Store Settings', 'lock']]],
];

export const csPath = (key) => '/celebrity-store/dashboard' + (key === 'dashboard' ? '' : '/' + key);

/* ---- Per-page header slot: a page can override the topbar's subtitle and
   swap the default "Add Products" action for its own (e.g. Settings' "Save
   Changes"), without the Frame needing to know about every page's actions. */
const CsHeaderCtx = createContext(null);
export function useCsPageHeader({ subtitle, actionLabel, onAction, actionBusy } = {}) {
  const setHeader = useContext(CsHeaderCtx);
  useEffect(() => {
    setHeader?.({ subtitle, actionLabel, onAction, actionBusy });
    return () => setHeader?.(null);
  }, [setHeader, subtitle, actionLabel, onAction, actionBusy]);
}

function initialsOf(name) {
  return String(name || 'CS').trim().split(/\s+/).map((w) => w[0]).join('').toUpperCase().slice(0, 2) || 'CS';
}

/* ---- Shared context: loads the store + best-effort analytics once ---- */
const CelebrityStoreCtx = createContext(null);
export function useCelebrityStore() {
  return useContext(CelebrityStoreCtx);
}

// GET /my-celebrity-store's shape for the curated-products relation is
// undocumented — try every plausible key a Laravel resource might use for it
// instead of assuming `.products` is the only one.
function extractProducts(s, raw) {
  for (const obj of [s, raw]) {
    for (const key of ['products', 'curated_products', 'store_products', 'microstore_products', 'items']) {
      if (Array.isArray(obj?.[key])) return obj[key];
    }
  }
  return null;
}

const productKeyOf = (p) => p.product_id ?? p.id;

export function CelebrityStoreProvider({ children }) {
  const { isAuthenticated, userResolved } = useStore();
  const [store, setStore] = useState(null);
  const [products, setProducts] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [analyticsError, setAnalyticsError] = useState('');
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState('');
  const refreshId = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++refreshId.current;
    setLoading(true);
    setError('');
    setAnalyticsError('');
    try {
      myCelebrityStoreApi.analytics().then((result) => {
        if (id === refreshId.current) setAnalytics(result?.analytics || result || null);
      }).catch((error) => {
        if (id === refreshId.current) setAnalyticsError(messageFrom(error));
      });
      const storeRes = await myCelebrityStoreApi.get();
      if (id !== refreshId.current) return;
      const s = storeRes?.microstore || storeRes;
      if (!s) {
        setNotFound(true);
        setStore(null);
      } else {
        setNotFound(false);
        setStore(s);
        const fetched = extractProducts(s, storeRes);
        if (fetched) setProducts(fetched);
      }
    } catch (e) {
      if (id !== refreshId.current) return;
      setNotFound(e?.status === 404);
      if (e?.status === 404) setStore(null);
      else setError(messageFrom(e));
    } finally {
      if (id === refreshId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Gates on userResolved (set right after authApi.me()/profileApi.get()
    // resolve) rather than authLoading, which also waits on StoreProvider's
    // slower secondary bootstrap (cart, addresses, wallet, referral, etc.)
    // that this dashboard doesn't need — see StoreProvider.jsx's note on
    // userResolved. That bootstrap was adding several seconds of unrelated
    // latency before this dashboard's own data even started loading.
    if (!userResolved) return;
    if (!isAuthenticated) { setLoading(false); return; } // eslint-disable-line react-hooks/set-state-in-effect
    refresh();
  }, [userResolved, isAuthenticated, refresh]);

  // Optimistic local mutators — update the UI immediately from what the
  // add/update/remove endpoints themselves return or imply, instead of
  // depending on a follow-up GET /my-microstore to echo the relation back
  // correctly (see extractProducts above for why that can't be trusted alone).
  const addProductLocal = useCallback((item) => {
    setProducts((prev) => {
      const key = productKeyOf(item);
      if (prev.some((p) => productKeyOf(p) === key)) return prev;
      return [...prev, item];
    });
  }, []);
  const updateProductLocal = useCallback((productId, patch) => {
    setProducts((prev) => prev.map((p) => (productKeyOf(p) === productId ? { ...p, ...patch } : p)));
  }, []);
  const removeProductLocal = useCallback((productId) => {
    setProducts((prev) => prev.filter((p) => productKeyOf(p) !== productId));
  }, []);

  const updateStoreLocal = useCallback((updated) => {
    setStore((current) => ({ ...current, ...updated }));
  }, []);

  const value = useMemo(
    () => ({ store, products, analytics, analyticsError, loading, notFound, error, refresh, updateStoreLocal, addProductLocal, updateProductLocal, removeProductLocal }),
    [store, products, analytics, analyticsError, loading, notFound, error, refresh, updateStoreLocal, addProductLocal, updateProductLocal, removeProductLocal],
  );

  return <CelebrityStoreCtx.Provider value={value}>{children}</CelebrityStoreCtx.Provider>;
}

/* ---- Dashboard frame loading state — mirrors CelebrityStoreDashboardFrame's
   real sidebar/topbar/KPI layout with shimmer placeholders (.adm-skel, same as
   Admin's SkeletonRows) instead of a blank "Loading…" line, so the shell
   doesn't jump/reflow once the real data lands. */
function CelebrityStoreDashboardSkeleton() {
  return (
    <div className="page page-fade">
      <div className="wrap">
        <div className="adm-skel" style={{ width: 140, height: 13, marginBottom: 18 }} />
      </div>
      <section className="sec" style={{ paddingTop: 10 }}>
        <div className="wrap ms-dash">
          <aside className="ms-dash-side">
            <div className="ms-dash-store">
              <span className="adm-skel" style={{ width: 44, height: 44, borderRadius: '50%', flex: 'none' }} />
              <div style={{ flex: 1, display: 'grid', gap: 6 }}>
                <div className="adm-skel" style={{ width: '72%', height: 14 }} />
                <div className="adm-skel" style={{ width: '48%', height: 11 }} />
              </div>
            </div>
            <nav className="ms-dash-nav">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="adm-skel" style={{ width: i % 3 === 0 ? '55%' : '82%', height: 15, borderRadius: 6, margin: '9px 0' }} />
              ))}
            </nav>
          </aside>

          <div className="ms-dash-main">
            <div className="ms-dash-top">
              <div style={{ display: 'grid', gap: 8 }}>
                <div className="adm-skel" style={{ width: 130, height: 12 }} />
                <div className="adm-skel" style={{ width: 260, height: 20 }} />
              </div>
              <div className="adm-skel" style={{ width: 150, height: 38, borderRadius: 10 }} />
            </div>

            <div className="kpi-grid">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="kpi">
                  <div className="kpi-top"><span className="adm-skel" style={{ width: 34, height: 34, borderRadius: 10 }} /></div>
                  <div className="adm-skel" style={{ width: '45%', height: 20, margin: '10px 0 6px' }} />
                  <div className="adm-skel" style={{ width: '65%', height: 11 }} />
                </div>
              ))}
            </div>

            <div className="panel">
              <div className="adm-skel" style={{ width: 150, height: 14, marginBottom: 16 }} />
              <div className="adm-skel" style={{ width: '100%', height: 180, borderRadius: 10 }} />
            </div>

            <div className="panel" style={{ padding: 0, overflow: 'hidden' }}>
              <SkeletonRows rows={4} />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

/* ---- Dashboard frame: sidebar + topbar, wraps every page under
   app/(site)/celebrity-store/dashboard ---- */
export function CelebrityStoreDashboardFrame({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isAuthenticated, userResolved } = useStore();
  const { store, loading, notFound, error, refresh } = useCelebrityStore();
  const [headerConfig, setHeaderConfig] = useState(null);

  useEffect(() => {
    if (!userResolved) return;
    if (!isAuthenticated) { router.replace('/auth/signin'); return; }
    if (!loading && notFound) router.replace('/become-celebrity');
  }, [userResolved, isAuthenticated, loading, notFound, router]);

  // `loading` flips true on every refresh() call, not just the first one —
  // once a store is already loaded, a background refresh (after adding a
  // product, saving settings, etc.) must not unmount {children}, or it wipes
  // out whatever local UI state that subtree was holding (an open modal, an
  // in-progress edit) every single time.
  if (!userResolved || !isAuthenticated || (loading && !store) || notFound) {
    return <CelebrityStoreDashboardSkeleton />;
  }

  if (error && !store) return <div className="wrap panel"><p role="alert">{error}</p><button className="btn btn-ghost" onClick={refresh}>Retry</button></div>;

  const isActive = (key) => pathname === csPath(key);
  const current = CS_NAV.flatMap(([, items]) => items).find(([key]) => isActive(key));
  const currentLabel = current?.[1] || 'Dashboard';
  const firstName = (user?.name || user?.username || 'there').split(' ')[0];
  const storeHref = store?.status === 'active' && store?.moderation_status === 'approved' && store.slug ? `/celebrity-stores/${store.slug}` : null;

  return (
    <div className="page page-fade">
      <div className="wrap">
        <Breadcrumbs items={currentLabel === 'Dashboard' ? [{ label: 'Celebrity Store' }] : [{ label: 'Celebrity Store', to: ['celebrityStoreDashboard'] }, { label: currentLabel }]} />
      </div>

      <section className="sec" style={{ paddingTop: 10 }}>
        <div className="wrap ms-dash">
          <aside className="ms-dash-side">
            <div className="ms-dash-store">
              <span className="ms-dash-avatar">{initialsOf(store?.name)}</span>
              <div>
                <b>{store?.name}</b>
                {store?.verified && <span className="adm-pill ok" style={{ marginLeft: 6 }}>Verified</span>}
                {store?.tagline && <p className="muted" style={{ marginTop: 2, fontSize: 12.5 }}>{store.tagline}</p>}
              </div>
            </div>
            <nav className="ms-dash-nav">
              {CS_NAV.map(([grp, items]) => (
                <Fragment key={grp}>
                  <div className="ms-dash-grp">{grp}</div>
                  {items.map(([key, label, ic]) => (
                    <button key={key} className={'ms-dash-link' + (isActive(key) ? ' on' : '')} onClick={() => router.push(csPath(key))}>
                      <Icon name={ic} size={17} /> {label}
                    </button>
                  ))}
                </Fragment>
              ))}
            </nav>
            {storeHref && (
              <a className="btn btn-primary btn-block" href={storeHref} target="_blank" rel="noreferrer">View Store</a>
            )}
          </aside>

          <div className="ms-dash-main">
            <div className="ms-dash-top">
              <div>
                <span className="muted">{currentLabel === 'Dashboard' ? `Good day, ${firstName}` : currentLabel}</span>
                {store?.moderation_status === 'pending' && <p role="status" className="muted">Application pending review. Your store is private.</p>}
                {store?.moderation_status === 'rejected' && <button className="link-btn" onClick={() => router.push(csPath('settings'))}>Update and resubmit your application</button>}
                <h1 style={{ marginTop: 2 }}>{currentLabel === 'Dashboard' ? 'Welcome back to your Celebrity Store!' : currentLabel}</h1>
                {headerConfig?.subtitle && <p className="muted" style={{ marginTop: 6 }}>{headerConfig.subtitle}</p>}
              </div>
              <div className="row" style={{ gap: 10 }}>
                {storeHref && (
                  <a className="btn btn-ghost" href={storeHref} target="_blank" rel="noreferrer"><Icon name="eye" size={15} /> Preview Store</a>
                )}
                {headerConfig?.onAction ? (
                  <button className="btn btn-primary" onClick={headerConfig.onAction} disabled={headerConfig.actionBusy}>
                    <Icon name="check" size={15} /> {headerConfig.actionBusy ? 'Saving…' : (headerConfig.actionLabel || 'Save Changes')}
                  </button>
                ) : (
                  <button className="btn btn-primary" onClick={() => router.push(csPath('products'))}><Icon name="plus" size={15} /> Add Products</button>
                )}
              </div>
            </div>
            <CsHeaderCtx.Provider value={setHeaderConfig}>
              {children}
            </CsHeaderCtx.Provider>
          </div>
        </div>
      </section>
    </div>
  );
}

/* ---- Shared "no backend for this yet" panel ---- */
export function ComingSoon({ title, desc, icon, bullets }) {
  return (
    <div className="panel" style={{ textAlign: 'center', padding: icon ? '48px 24px' : '36px 20px' }}>
      {icon && (
        <span style={{ width: 52, height: 52, borderRadius: '50%', background: 'var(--surface-2)', display: 'grid', placeItems: 'center', marginInline: 'auto', marginBottom: 16 }}>
          <Icon name={icon} size={24} className="muted" />
        </span>
      )}
      {!icon && <div className="panel-h" style={{ justifyContent: 'center', marginBottom: 8 }}><h3>{title}</h3></div>}
      {icon && <h3 style={{ marginBottom: 8 }}>{title}</h3>}
      <p className="muted" style={{ maxWidth: 380, marginInline: 'auto' }}>{desc || `${title} isn't available for Celebrity Stores yet — this will populate once that's supported.`}</p>
      {bullets?.length > 0 && (
        <ul style={{ listStyle: 'none', maxWidth: 320, marginInline: 'auto', marginTop: 18, textAlign: 'left', display: 'grid', gap: 8 }}>
          {bullets.map((b) => (
            <li key={b} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13.5, color: 'var(--text-muted)' }}>
              <Icon name="clock" size={14} style={{ marginTop: 2, flex: 'none', color: 'var(--text-faint)' }} /> {b}
            </li>
          ))}
        </ul>
      )}
      <span className="adm-pill muted" style={{ marginTop: 18, display: 'inline-flex' }}>Coming soon</span>
    </div>
  );
}

/* ---- Overview ---- */
export function CSOverview() { return <StoreOverview api={myCelebrityStoreApi} dashboard={useCelebrityStore()} />; }

export function CSProducts() { return <StoreProducts api={myCelebrityStoreApi} dashboard={useCelebrityStore()} />; }

/* ---- Storefront ---- */
export function CSStorefront() {
  const { store } = useCelebrityStore();
  const href = store?.status === 'active' && store?.moderation_status === 'approved' && store.slug ? `/celebrity-stores/${store.slug}` : null;
  return (
    <div className="panel" style={{ textAlign: 'center', padding: '40px 20px' }}>
      <h3 style={{ marginBottom: 8 }}>{store?.name}</h3>
      <p className="muted" style={{ marginBottom: 20 }}>{store?.tagline || 'Your Celebrity Store storefront.'}</p>
      {href ? (
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          <a className="btn btn-primary" href={href} target="_blank" rel="noreferrer"><Icon name="eye" size={15} /> Preview storefront</a>
          <button
            className="btn btn-ghost"
            onClick={async () => { try { await navigator.clipboard.writeText(window.location.origin + href); } catch (e) {} }}
          ><Icon name="copy" size={15} /> Copy link</button>
        </div>
      ) : (
        <p className="muted">Your storefront link is available once your store is approved and active.</p>
      )}
    </div>
  );
}

/* ---- Store settings ---- */
// logo_url/banner_url must be a real, valid URL under 500 characters
// (confirmed live: a 422 rejects anything else, including an embedded
// data: URL) — and there's no upload endpoint for a store owner to get a
// hosted URL from (only generic admin media and the user's own profile
// avatar exist, neither of which fits here). So this has to stay a pasted
// link to an already-hosted image, not a real file picker, until the
// backend adds a dedicated upload endpoint.
function ImageSlot({ label, value, onChange, round, recommended }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value || '');
  const size = round ? 90 : undefined;
  return (
    <div className="panel" style={{ flex: round ? '0 0 220px' : '1 1 320px' }}>
      <b style={{ display: 'block', marginBottom: 12 }}>{label}</b>
      {value ? (
        <img src={value} alt="" style={{ width: round ? size : '100%', height: round ? size : 90, borderRadius: round ? '50%' : 'var(--r-sm)', objectFit: 'cover', background: 'var(--surface-2)', display: 'block' }} />
      ) : (
        <div style={{ width: round ? size : '100%', height: round ? size : 90, borderRadius: round ? '50%' : 'var(--r-sm)', background: 'var(--surface-2)', display: 'grid', placeItems: 'center' }}>
          <Icon name="store" size={22} className="muted" />
        </div>
      )}
      {editing ? (
        <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
          <input className="input" placeholder="Paste image URL" value={draft} onChange={(e) => setDraft(e.target.value)} style={{ flex: 1 }} />
          <button className="adm-btn primary sm" onClick={() => { onChange(draft.trim()); setEditing(false); }}>Save</button>
        </div>
      ) : (
        <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
          <button className="adm-btn ghost sm" onClick={() => { setDraft(value || ''); setEditing(true); }}>Change image</button>
          {value && <button className="adm-btn danger sm" onClick={() => onChange('')}>Remove image</button>}
        </div>
      )}
      <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>{recommended} Paste a link to an already-hosted image (max 500 characters) — there&rsquo;s no file upload for this yet.</p>
    </div>
  );
}

function LockedField({ label, placeholder }) {
  return (
    <label className="adm-field">
      <span>{label} <small className="muted">(coming soon)</small></span>
      <input disabled placeholder={placeholder} style={{ opacity: .55, cursor: 'not-allowed' }} />
    </label>
  );
}

const THEME_SWATCHES = ['#0438B6', '#DC2626', '#059669', '#D97706', '#7C3AED', '#DB2777', '#111827'];

export function CSSettings() {
  const { store, refresh } = useCelebrityStore();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [bio, setBio] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [themeColor, setThemeColor] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(store?.name || ''); // eslint-disable-line react-hooks/set-state-in-effect
    setDescription(store?.tagline || '');
    setBio(store?.bio || '');
    setLogoUrl(store?.logo_url || '');
    setBannerUrl(store?.banner_url || '');
    setThemeColor(store?.theme_color || '');
  }, [store]);

  const save = useCallback(async () => {
    setSaving(true);
    try {
      await myCelebrityStoreApi.update({
        name: name.trim(),
        tagline: description.trim() || undefined,
        bio: bio.trim() || undefined,
        logo_url: logoUrl.trim() || undefined,
        banner_url: bannerUrl.trim() || undefined,
        theme_color: themeColor || undefined,
      });
      await refresh();
    } finally {
      setSaving(false);
    }
  }, [name, description, bio, logoUrl, bannerUrl, themeColor, refresh]);

  useCsPageHeader({
    subtitle: 'Manage your store information, brand assets and policies',
    actionLabel: 'Save Changes',
    onAction: save,
    actionBusy: saving,
  });

  return (
    <>
      {store?.moderation_status === "rejected" && <StoreApplicationResubmission store={store} api={myCelebrityStoreApi} onSubmitted={refresh} />}
      <div className="panel">
        <h3>Store Appearance</h3>
        <p className="muted" style={{ marginTop: 4, marginBottom: 16 }}>Update your store logo and cover image. These will be visible on your Celebrity Store.</p>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <ImageSlot label="Logo" value={logoUrl} onChange={setLogoUrl} round recommended="Recommended: 500x500px." />
          <ImageSlot label="Cover image" value={bannerUrl} onChange={setBannerUrl} recommended="Recommended: 1200x400px." />
        </div>
      </div>

      <div className="panel">
        <h3>Store Information</h3>
        <p className="muted" style={{ marginTop: 4, marginBottom: 16 }}>Tell customers about your store and where you&rsquo;re located.</p>
        <div className="adm-field-row">
          <label className="adm-field"><span>Store name</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="adm-field"><span>Tagline</span><input value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        </div>
        <label className="adm-field" style={{ marginTop: 10, display: 'block' }}>
          <span>Bio</span>
          <textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Tell customers more about your store" />
        </label>
        <div className="adm-field-row" style={{ marginTop: 10 }}>
          <LockedField label="Store category" placeholder="e.g. Gaming and Tech" />
          <LockedField label="Contact email" placeholder="you@email.com" />
        </div>
        <div className="adm-field-row" style={{ marginTop: 10 }}>
          <LockedField label="Store location" placeholder="e.g. Lagos, Nigeria" />
          <LockedField label="Phone number" placeholder="+234…" />
        </div>
      </div>

      <div className="panel">
        <h3>Theme Color</h3>
        <p className="muted" style={{ marginTop: 4, marginBottom: 16 }}>Pick an accent color for your storefront.</p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <input type="color" value={themeColor || '#0438B6'} onChange={(e) => setThemeColor(e.target.value)} style={{ width: 44, height: 44, padding: 0, border: '1px solid var(--border)', borderRadius: 8, cursor: 'pointer' }} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {THEME_SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                title={c}
                onClick={() => setThemeColor(c)}
                style={{ width: 26, height: 26, borderRadius: '50%', background: c, border: themeColor === c ? '2px solid var(--text)' : '1px solid var(--border)', cursor: 'pointer' }}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="panel">
        <h3>Store Links</h3>
        <p className="muted" style={{ marginTop: 4, marginBottom: 16 }}>Add your social media and website links.</p>
        <div className="adm-field-row">
          <LockedField label="Instagram" placeholder="yourhandle" />
          <LockedField label="Facebook" placeholder="yourhandle" />
        </div>
        <div className="adm-field-row" style={{ marginTop: 10 }}>
          <LockedField label="TikTok" placeholder="yourhandle" />
          <LockedField label="Website" placeholder="https://" />
        </div>
      </div>

      <div className="panel">
        <h3>Store Policies</h3>
        <p className="muted" style={{ marginTop: 4, marginBottom: 16 }}>Add your store policies to build trust with your customers.</p>
        <div className="adm-field-row">
          <LockedField label="Shipping policy" placeholder="" />
          <LockedField label="Return & refund policy" placeholder="" />
        </div>
        <div className="adm-field-row" style={{ marginTop: 10 }}>
          <LockedField label="Consolidation policy" placeholder="" />
        </div>
      </div>
    </>
  );
}

/* ---- Analytics (real endpoint, undocumented shape) ---- */
// Field names aren't documented, so match by keyword rather than an exact
// key list — anything unrecognized still gets a sensible default icon.
const ANALYTICS_ICON = [
  [/id$/i, 'hash', '#6B7280'],
  [/name/i, 'store', '#0438B6'],
  [/link|url|slug/i, 'link', '#0438B6'],
  [/view/i, 'eye', '#7A5AE0'],
  [/click/i, 'click', '#F5A623'],
  [/order/i, 'cart', '#F5A623'],
  [/revenue|sales|earning|balance/i, 'wallet', '#1F8A5B'],
];
function analyticsIcon(key) {
  const hit = ANALYTICS_ICON.find(([re]) => re.test(key));
  return hit ? [hit[1], hit[2]] : ['spark', '#0438B6'];
}

// Internal identifiers (celebrity_store_id, "Celebrity Store ID", etc.)
// aren't a metric the owner needs to see as a KPI tile.
const isIdField = (key) => /(^|[_\s])id$/i.test(key.trim());

export function CSAnalytics() {
  const { analytics, analyticsError, refresh } = useCelebrityStore();
  const entries = analytics && typeof analytics === 'object'
    ? Object.entries(analytics).filter(([k, v]) => typeof v === 'number' && !isIdField(k))
    : [];

  if (analyticsError) return <p role="alert">{analyticsError} <button className="link-btn" onClick={refresh}>Retry</button></p>;
  if (!analytics) return <p role="status">Loading analytics...</p>;
  if (entries.length === 0) {
    return <ComingSoon title="Analytics" desc="No analytics data is available for your Celebrity Store yet." />;
  }

  return (
    <div className="kpi-grid">
      {entries.map(([k, v]) => {
        const [ic, tint] = analyticsIcon(k);
        return <Kpi key={k} ic={ic} tint={tint} label={k.replace(/_/g, ' ')} val={String(v)} />;
      })}
    </div>
  );
}

/* ---- Promotion (no backend yet — styled preview of what's coming) ---- */
const PROMO_TOOLS = [
  { icon: 'ticket', title: 'Discount Codes', desc: 'Share approved offers with your customers.' },
  { icon: 'rocket', title: 'Product Boosts', desc: 'Put selected products in the spotlight.' },
  { icon: 'share', title: 'Social Sharing Kits', desc: 'Promote your store with ready-to-share content.' },
];

export function CSPromotion() {
  const router = useRouter();
  useCsPageHeader({ subtitle: "Tools to help your Celebrity Store reach more shoppers." });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="panel" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24, flexWrap: 'wrap', background: 'linear-gradient(135deg, var(--primary-soft), var(--surface))' }}>
        <div>
          <span className="adm-pill warn" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Icon name="clock" size={12} /> Coming soon</span>
          <h2 style={{ marginTop: 14, fontSize: 24 }}>More visibility. More possibilities.</h2>
          <p className="muted" style={{ marginTop: 6 }}>New ways to promote your store are on the way.</p>
        </div>
        <Icon name="megaphone" size={64} className="muted" style={{ flex: 'none', opacity: .3 }} />
      </div>

      <h3>Your promotion tools</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
        {PROMO_TOOLS.map((t) => (
          <div key={t.title} className="panel">
            <span style={{ width: 46, height: 46, borderRadius: 'var(--r-md)', background: 'var(--primary-soft)', color: 'var(--primary)', display: 'grid', placeItems: 'center', marginBottom: 14 }}>
              <Icon name={t.icon} size={21} />
            </span>
            <h4 style={{ marginBottom: 6, fontSize: 15.5 }}>{t.title}</h4>
            <p className="muted" style={{ fontSize: 13.5, marginBottom: 14 }}>{t.desc}</p>
            <span className="adm-pill muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><Icon name="clock" size={12} /> Coming soon</span>
          </div>
        ))}
      </div>

      <div className="panel" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span style={{ width: 40, height: 40, borderRadius: 'var(--r-md)', background: 'var(--primary-soft)', color: 'var(--primary)', display: 'grid', placeItems: 'center', flex: 'none' }}>
            <Icon name="store" size={18} />
          </span>
          <div>
            <b>Get your store ready</b>
            <p className="muted" style={{ fontSize: 13.5, marginTop: 2 }}>Add products and preview your storefront before you promote it.</p>
          </div>
        </div>
        <button className="link-btn" onClick={() => router.push(csPath('products'))}>Manage Products <Icon name="arrowr" size={14} /></button>
      </div>
    </div>
  );
}

/* ---- Orders ---- */
export function CSOrders() { return <StoreOrders api={myCelebrityStoreApi} storeLabel="Celebrity Store" />; }

/* ---- Inventory (read-only — no stock-adjustment endpoint for Celebrity Stores) ---- */
export function CSInventory() {
  const { toast } = useStore();
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    myCelebrityStoreApi.inventory({ per_page: 100 })
      .then((res) => setItems(unwrapList(res).map((i) => ({
        product: pick(i, ['product_name'], null) || pick(i.product || {}, ['name', 'title'], `Product #${pick(i, ['product_id'], '—')}`),
        stock: Number(pick(i, ['stock', 'quantity', 'stock_quantity'], 0)),
      }))))
      .catch((e) => toast(messageFrom(e, 'Could not load inventory')))
      .finally(() => setLoaded(true));
  }, [toast]);

  const statusOf = (s) => s === 0 ? ['Out of stock', 'bad'] : s < 10 ? ['Low stock', 'warn'] : ['In stock', 'ok'];
  const { shown, pagerProps } = usePager(items, '');

  if (loaded && items.length === 0) {
    return <ComingSoon title="Inventory" icon="package" desc="No curated products to track stock for yet." />;
  }

  return (
    <div className="panel" style={{ padding: 0 }}>
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead><tr><th>Product</th><th>Stock</th><th>Status</th></tr></thead>
          <tbody>
            {!loaded ? <tr><td colSpan={3} style={{ padding: 0 }}><SkeletonRows rows={5} /></td></tr> : shown.map((i, idx) => {
              const [label, cls] = statusOf(i.stock);
              return (
                <tr key={idx}>
                  <td data-label="Product"><b>{i.product}</b></td>
                  <td data-label="Stock">{i.stock}</td>
                  <td data-label="Status"><span className={'adm-pill ' + cls}>{label}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <Pager {...pagerProps} />
      </div>
    </div>
  );
}

/* ---- Customers (read-only — no messaging/export endpoint) ---- */
export function CSCustomers() {
  const { toast } = useStore();
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    myCelebrityStoreApi.customers({ per_page: 100 })
      .then((res) => setItems(unwrapList(res).map((c) => ({
        name: pick(c, ['name'], null) || pick(c.user || c.customer || {}, ['name'], 'Customer'),
        email: pick(c, ['email'], null) || pick(c.user || c.customer || {}, ['email'], ''),
        orders: Number(pick(c, ['order_count', 'orders_count', 'total_orders'], 0)),
        spent: Number(pick(c, ['total_spent', 'lifetime_value', 'amount_spent'], 0)),
      }))))
      .catch((e) => toast(messageFrom(e, 'Could not load customers')))
      .finally(() => setLoaded(true));
  }, [toast]);

  const { shown, pagerProps } = usePager(items, '');

  if (loaded && items.length === 0) {
    return <ComingSoon title="Customers" icon="user" desc="No customers yet — anyone who buys from your store will show up here." />;
  }

  return (
    <div className="panel" style={{ padding: 0 }}>
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead><tr><th>Customer</th><th>Orders</th><th>Total spent</th></tr></thead>
          <tbody>
            {!loaded ? <tr><td colSpan={3} style={{ padding: 0 }}><SkeletonRows rows={5} /></td></tr> : shown.map((c, idx) => (
              <tr key={idx}>
                <td data-label="Customer"><b>{c.name}</b>{c.email && <div><small className="muted">{c.email}</small></div>}</td>
                <td data-label="Orders">{c.orders}</td>
                <td data-label="Total spent"><b>{fn(c.spent)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pager {...pagerProps} />
      </div>
    </div>
  );
}

/* ---- Reviews (read-only — no reply/moderate endpoint for Celebrity Stores) ---- */
export function CSReviews() {
  const { toast } = useStore();
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    myCelebrityStoreApi.reviews({ per_page: 100 })
      .then((res) => setItems(unwrapList(res).map((r) => ({
        product: pick(r, ['product_name'], null) || pick(r.product || {}, ['name', 'title'], `Product #${pick(r, ['product_id'], '—')}`),
        customer: pick(r, ['customer_name'], null) || pick(r.user || r.customer || {}, ['name'], 'Customer'),
        rating: Number(pick(r, ['rating', 'stars'], 0)),
        comment: pick(r, ['comment', 'body', 'text'], ''),
        date: pick(r, ['created_at', 'date'], null),
      }))))
      .catch((e) => toast(messageFrom(e, 'Could not load reviews')))
      .finally(() => setLoaded(true));
  }, [toast]);

  if (loaded && items.length === 0) {
    return <ComingSoon title="Reviews" icon="star" desc="No reviews on your curated products yet." />;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {!loaded ? Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="panel">
          <div className="row between" style={{ marginBottom: 8 }}>
            <div className="adm-skel" style={{ width: 140, height: 14 }} />
            <div className="adm-skel" style={{ width: 90, height: 14 }} />
          </div>
          <div className="adm-skel" style={{ width: '88%', height: 12, marginBottom: 10 }} />
          <div className="adm-skel" style={{ width: 160, height: 11 }} />
        </div>
      )) : items.map((r, idx) => (
        <div key={idx} className="panel">
          <div className="row between" style={{ marginBottom: 6 }}>
            <b>{r.product}</b>
            <span className="row" style={{ gap: 2 }}>{Array.from({ length: 5 }).map((_, i) => <Icon key={i} name="star" size={14} fill={i < r.rating ? '#FFD166' : 'none'} className={i < r.rating ? '' : 'muted'} />)}</span>
          </div>
          {r.comment && <p style={{ fontSize: 13.5 }}>{r.comment}</p>}
          <small className="muted">{r.customer} · {fmtDate(r.date)}</small>
        </div>
      ))}
    </div>
  );
}

/* ---- Earnings (summary object, not a list — same KPI-tile treatment as
   Analytics) ---- */
export function CSEarnings() {
  const { toast } = useStore();
  const [data, setData] = useState(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    myCelebrityStoreApi.earnings()
      .then((res) => setData(res?.earnings || res))
      .catch((e) => toast(messageFrom(e, 'Could not load earnings')))
      .finally(() => setLoaded(true));
  }, [toast]);

  const entries = data && typeof data === 'object'
    ? Object.entries(data).filter(([k, v]) => (typeof v === 'number' || typeof v === 'string') && !isIdField(k))
    : [];

  if (loaded && entries.length === 0) {
    return <ComingSoon title="Earnings" icon="dollar" desc="No earnings data is available for your Celebrity Store yet." />;
  }

  return !loaded ? (
    <div className="kpi-grid">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="kpi">
          <div className="kpi-top"><span className="adm-skel" style={{ width: 34, height: 34, borderRadius: 10 }} /></div>
          <div className="adm-skel" style={{ width: '45%', height: 20, margin: '10px 0 6px' }} />
          <div className="adm-skel" style={{ width: '65%', height: 11 }} />
        </div>
      ))}
    </div>
  ) : (
    <div className="kpi-grid">
      {entries.map(([k, v]) => {
        const [ic, tint] = analyticsIcon(k);
        return <Kpi key={k} ic={ic} tint={tint} label={k.replace(/_/g, ' ')} val={/revenue|earning|balance|sales/i.test(k) && !Number.isNaN(Number(v)) ? fn(Number(v)) : String(v)} />;
      })}
    </div>
  );
}

/* ---- Withdrawals ---- */
export function CSWithdrawals() { return <StoreWithdrawals api={myCelebrityStoreApi} storeLabel="Celebrity Store" />; }

/* ---- Transactions (read-only ledger) ---- */
export function CSTransactions() {
  const { toast } = useStore();
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    myCelebrityStoreApi.transactions({ per_page: 100 })
      .then((res) => setItems(unwrapList(res).map((t) => ({
        type: pick(t, ['type'], 'transaction'),
        amount: Number(pick(t, ['amount'], 0)),
        status: pick(t, ['status'], 'completed'),
        date: pick(t, ['created_at', 'date'], null),
      }))))
      .catch((e) => toast(messageFrom(e, 'Could not load transactions')))
      .finally(() => setLoaded(true));
  }, [toast]);

  const { shown, pagerProps } = usePager(items, '');

  if (loaded && items.length === 0) {
    return <ComingSoon title="Transactions" icon="list" desc="No transactions on your Celebrity Store account yet." />;
  }

  return (
    <div className="panel" style={{ padding: 0 }}>
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead><tr><th>Type</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
          <tbody>
            {!loaded ? <tr><td colSpan={4} style={{ padding: 0 }}><SkeletonRows rows={5} /></td></tr> : shown.map((t, idx) => (
              <tr key={idx}>
                <td data-label="Type" style={{ textTransform: 'capitalize' }}>{t.type}</td>
                <td data-label="Amount"><b>{fn(t.amount)}</b></td>
                <td data-label="Status"><span className="adm-pill muted">{t.status}</span></td>
                <td data-label="Date" className="muted">{fmtDate(t.date)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pager {...pagerProps} />
      </div>
    </div>
  );
}

/* ---- Messages (real in-app chat with customers) ---- */
export function CSMessages() {
  const { toast, user } = useStore();
  const [convos, setConvos] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [activeId, setActiveId] = useState(null);

  const loadConversations = useCallback(async () => {
    const result = await myCelebrityStoreApi.chats({ per_page: 50 });
    setConvos(unwrapList(result).map(normalizeConvoSummary));
  }, []);

  useStoreChatSocket(user?.id ? `private-store-inbox.${user.id}` : null, () => {
    loadConversations().catch(() => {});
  }, 15000);

  useEffect(() => {
    loadConversations()
      .catch((e) => toast(messageFrom(e, 'Could not load messages')))
      .finally(() => setLoaded(true));
  }, [loadConversations, toast]);

  if (loaded && convos.length === 0) {
    return <ComingSoon title="Messages" icon="chat" desc="No customer messages yet — conversations started from your storefront will show up here." />;
  }

  return (
    <div className="panel ms-inbox" style={{ padding: 0, minHeight: 460 }}>
      <div className={'ms-inbox-list' + (activeId ? ' ms-inbox-hide-mobile' : '')}>
        {!loaded ? Array.from({ length: 6 }).map((_, i) => (
          <div key={i} style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 6, borderBottom: '1px solid var(--border)' }}>
            <div className="adm-skel" style={{ width: '50%', height: 13 }} />
            <div className="adm-skel" style={{ width: '75%', height: 11 }} />
          </div>
        )) : convos.map((c) => (
          <button
            key={c.id}
            onClick={() => setActiveId(c.id)}
            style={{
              width: '100%', textAlign: 'left', padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 2,
              background: activeId === c.id ? 'var(--surface-2)' : 'transparent', borderBottom: '1px solid var(--border)',
            }}
          >
            <span className="row between" style={{ width: '100%' }}>
              <b style={{ fontSize: 13.5 }}>{c.customer}</b>
              {c.unread > 0 && <span className="adm-pill ok" style={{ fontSize: 10 }}>{c.unread}</span>}
            </span>
            <small className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', width: '100%' }}>{c.preview || 'No messages yet'}</small>
          </button>
        ))}
      </div>
      <div className={'ms-inbox-thread' + (!activeId ? ' ms-inbox-hide-mobile' : '')}>
        {!activeId ? (
          <p className="muted" style={{ margin: 'auto' }}>Select a conversation to view messages.</p>
        ) : (
          <>
            <button className="ms-inbox-back" onClick={() => setActiveId(null)}><Icon name="chevleft" size={16} /> Back</button>
            <StoreChatThread key={activeId + ":" + user?.id} api={myCelebrityStoreApi} target={activeId} userId={user?.id} toast={toast} owner placeholder="Reply to customer…" />
          </>
        )}
      </div>
    </div>
  );
}
