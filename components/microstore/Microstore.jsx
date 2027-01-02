'use client';
/* LIMITRA MicroStore owner dashboard — sits inside the normal site chrome
   (header/footer), unlike the isolated full-viewport Admin/Affiliate dashboard
   shells, because that's how the target design presents it. Reuses the same
   Kpi/BarChart/Donut/.panel/.adm-table primitives as those dashboards (see
   components/charts/Charts.jsx, styles/admin.css) for visual consistency,
   just laid out inside the page flow instead of owning the viewport.

   Orders/Inventory/Customers/Reviews/Earnings/Withdrawals/Transactions now
   have real endpoints (myMicrostoreApi.orders/inventory/customers/reviews/
   earnings/withdrawals/transactions) but, like everything else undocumented
   in this app, with no published field names — every normalizer below reads
   defensively and degrades to an empty state rather than fabricating data.
   The overview uses the analytics endpoint for sales and the earnings endpoint for balance. */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, Fragment } from 'react';
import { createPortal } from 'react-dom';
import { useRouter, usePathname } from 'next/navigation';
import styles from './StoreAppearance.module.css';
import { Icon } from '@/components/icons/Icon';
import { Kpi, BarChart } from '@/components/charts/Charts';
import { useStore } from '@/components/store/StoreProvider';
import { Breadcrumbs, Thumb } from '@/components/ui/Shared';
import { Pager, usePager, SkeletonRows } from '@/components/admin/AdminShared';
import { normalizeConvoSummary, StoreChatThread } from '@/components/microstore/Chat';
import { useStoreChatSocket } from '@/lib/useStoreChatSocket';
import { StoreApplicationResubmission } from '@/components/forms/StoreAudienceFields';
import { isValidPhone, normalizePhone } from '@/components/store/StoreOwnerPhoneGate';
import { naira, REAL_IMG } from '@/lib/data';
import { myMicrostoreApi } from '@/lib/api/endpoints';
import { messageFrom } from '@/lib/api/errors';
import { useProductSearch } from '@/lib/hooks/useProductSearch';

const fn = naira;

// Shared defensive-read helpers for the newly-added, still field-name-
// undocumented endpoints below.
const pick = (obj, keys, fallback) => { for (const k of keys) { if (obj?.[k] != null) return obj[k]; } return fallback; };
const unwrapList = (res) => Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : Array.isArray(res?.items) ? res.items : [];
const fmtDate = (v) => { if (!v) return '—'; const d = new Date(v); return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString(); };

const MS_ORDER_STATUS_LABEL = { pending_payment: 'Pending payment', confirmed: 'Confirmed', processing: 'Processing', shipped: 'Shipped', in_transit: 'In transit', delivered: 'Delivered', cancelled: 'Cancelled' };
const MS_ORDER_STATUS_CLS = { delivered: 'ok', cancelled: 'bad', shipped: 'info', in_transit: 'info', processing: 'warn', confirmed: 'warn', pending_payment: 'muted' };

export const MS_NAV = [
  ['Overview', [['dashboard', 'Dashboard', 'grid']]],
  ['Sales', [['orders', 'Orders', 'cart'], ['products', 'Products', 'bag'], ['inventory', 'Inventory', 'package'], ['customers', 'Customers', 'user'], ['messages', 'Messages', 'chat']]],
  ['Growth', [['analytics', 'Analytics', 'spark'], ['reviews', 'Reviews', 'star']]],
  ['Finance', [['earnings', 'Earnings', 'dollar'], ['withdrawals', 'Withdrawals', 'wallet'], ['transactions', 'Transactions', 'list']]],
  ['Store', [['storefront', 'Storefront', 'store'], ['settings', 'Store Settings', 'lock']]],
];

export const msPath = (key) => '/microstore/dashboard' + (key === 'dashboard' ? '' : '/' + key);

/* ---- Per-page header slot: a page can override the topbar's subtitle and
   swap the default "Add Products" action for its own (e.g. Settings' "Save
   Changes"), without the Frame needing to know about every page's actions. */
const MsHeaderCtx = createContext(null);
export function useMsPageHeader({ subtitle, actionLabel, onAction, actionBusy } = {}) {
  const setHeader = useContext(MsHeaderCtx);
  useEffect(() => {
    setHeader?.({ subtitle, actionLabel, onAction, actionBusy });
    return () => setHeader?.(null);
  }, [setHeader, subtitle, actionLabel, onAction, actionBusy]);
}

function initialsOf(name) {
  return String(name || 'MS').trim().split(/\s+/).map((w) => w[0]).join('').toUpperCase().slice(0, 2) || 'MS';
}

/* ---- Shared context: loads the store + best-effort analytics once ---- */
const MicrostoreCtx = createContext(null);
export function useMicrostore() {
  return useContext(MicrostoreCtx);
}

// GET /my-microstore's shape for the curated-products relation is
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

export function MicrostoreProvider({ children }) {
  const { isAuthenticated, userResolved } = useStore();
  const [store, setStore] = useState(null);
  const [products, setProducts] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [analyticsError, setAnalyticsError] = useState('');
  const [earnings, setEarnings] = useState(null);
  const [earningsLoading, setEarningsLoading] = useState(true);
  const [earningsError, setEarningsError] = useState('');
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState('');
  const refreshId = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++refreshId.current;
    setLoading(true);
    setError('');
    setAnalyticsError('');
    setEarningsLoading(true);
    setEarningsError('');
    try {
      myMicrostoreApi.analytics().then((result) => {
        if (id === refreshId.current) setAnalytics(result?.analytics || result || null);
      }).catch((error) => {
        if (id === refreshId.current) setAnalyticsError(messageFrom(error));
      });
      myMicrostoreApi.earnings().then((result) => {
        if (id === refreshId.current) setEarnings(result || null);
      }).catch((error) => {
        if (id === refreshId.current) setEarningsError(messageFrom(error));
      }).finally(() => {
        if (id === refreshId.current) setEarningsLoading(false);
      });
      const storeRes = await myMicrostoreApi.get();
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
    () => ({ store, products, analytics, analyticsError, earnings, earningsLoading, earningsError, loading, notFound, error, refresh, updateStoreLocal, addProductLocal, updateProductLocal, removeProductLocal }),
    [store, products, analytics, analyticsError, earnings, earningsLoading, earningsError, loading, notFound, error, refresh, updateStoreLocal, addProductLocal, updateProductLocal, removeProductLocal],
  );

  return <MicrostoreCtx.Provider value={value}>{children}</MicrostoreCtx.Provider>;
}

/* ---- Dashboard frame loading state — mirrors MicrostoreDashboardFrame's real
   sidebar/topbar/KPI layout with shimmer placeholders (.adm-skel, same as
   Admin's SkeletonRows) instead of a blank "Loading…" line, so the shell
   doesn't jump/reflow once the real data lands. */
function MicrostoreDashboardSkeleton() {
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
   app/(site)/microstore/dashboard ---- */
export function MicrostoreDashboardFrame({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isAuthenticated, userResolved } = useStore();
  const { store, loading, notFound, error, refresh } = useMicrostore();
  const [headerConfig, setHeaderConfig] = useState(null);

  useEffect(() => {
    if (!userResolved) return;
    if (!isAuthenticated) { router.replace('/auth/signin'); return; }
    if (!loading && notFound) router.replace('/start-microstore');
  }, [userResolved, isAuthenticated, loading, notFound, router]);

  // `loading` flips true on every refresh() call, not just the first one —
  // once a store is already loaded, a background refresh (after adding a
  // product, saving settings, etc.) must not unmount {children}, or it wipes
  // out whatever local UI state that subtree was holding (an open modal, an
  // in-progress edit) every single time.
  if (!userResolved || !isAuthenticated || (loading && !store) || notFound) {
    return <MicrostoreDashboardSkeleton />;
  }

  if (error && !store) return <div className="wrap panel"><p role="alert">{error}</p><button className="btn btn-ghost" onClick={refresh}>Retry</button></div>;

  const isActive = (key) => pathname === msPath(key);
  const current = MS_NAV.flatMap(([, items]) => items).find(([key]) => isActive(key));
  const currentLabel = current?.[1] || 'Dashboard';
  const greetingName = store?.name || 'there';
  const storeHref = store?.status === 'active' && store?.moderation_status === 'approved' && store.slug ? `/microstores/${store.slug}` : null;

  return (
    <div className="page page-fade">
      <div className="wrap">
        <Breadcrumbs items={currentLabel === 'Dashboard' ? [{ label: 'Microstore' }] : [{ label: 'Microstore', to: ['microstoreDashboard'] }, { label: currentLabel }]} />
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
              {MS_NAV.map(([grp, items]) => (
                <Fragment key={grp}>
                  <div className="ms-dash-grp">{grp}</div>
                  {items.map(([key, label, ic]) => (
                    <button key={key} className={'ms-dash-link' + (isActive(key) ? ' on' : '')} onClick={() => router.push(msPath(key))}>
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
                <span className="muted">{currentLabel === 'Dashboard' ? `Good day, ${greetingName}` : currentLabel}</span>
                {store?.moderation_status === 'pending' && <p role="status" className="muted">Application pending review. Your store is private.</p>}
                {store?.moderation_status === 'rejected' && <button className="link-btn" onClick={() => router.push(msPath('settings'))}>Update and resubmit your application</button>}
                <h1 style={{ marginTop: 2 }}>{currentLabel === 'Dashboard' ? 'Welcome back to your MicroStore!' : currentLabel}</h1>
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
                  <button className="btn btn-primary" onClick={() => router.push(msPath('products'))}><Icon name="plus" size={15} /> Add Products</button>
                )}
              </div>
            </div>
            <MsHeaderCtx.Provider value={setHeaderConfig}>
              {!String(user?.phone || user?.profile?.phone || store?.owner_phone || '').trim() && (
                <div className="panel" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 16, borderColor: 'var(--orange, #F67208)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Icon name="phone" size={18} style={{ color: 'var(--orange, #F67208)', flex: 'none' }} />
                    <span style={{ fontSize: 13.5 }}><b>Add your phone number</b> — needed for order updates, payout verification, and partner support.</span>
                  </div>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => window.dispatchEvent(new Event('lim:open-store-phone-prompt'))}>Add phone number</button>
                </div>
              )}
              {children}
            </MsHeaderCtx.Provider>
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
      <p className="muted" style={{ maxWidth: 380, marginInline: 'auto' }}>{desc || `${title} isn't available for MicroStores yet — this will populate once that's supported.`}</p>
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
export function MSOverview() { return <StoreOverview api={myMicrostoreApi} dashboard={useMicrostore()} />; }

export function StoreOverview({ api, dashboard }) {
  const { products, analytics, analyticsError, earnings, earningsLoading, earningsError, refresh } = dashboard;
  const hasProviderEarnings = 'earnings' in (dashboard || {});
  const [fallbackBalance, setFallbackBalance] = useState({ loading: !hasProviderEarnings });
  useEffect(() => {
    if (hasProviderEarnings) return;
    let active = true;
    api.earnings().then((result) => {
      if (active) setFallbackBalance({ value: result?.available_balance });
    }).catch((error) => {
      if (active) setFallbackBalance({ error: messageFrom(error) });
    });
    return () => { active = false; };
  }, [api, hasProviderEarnings]);
  const balance = hasProviderEarnings
    ? { loading: Boolean(earningsLoading), value: earnings?.available_balance, error: earningsError || '' }
    : fallbackBalance;
  const totalSales = analytics?.total_sales ?? analytics?.total_revenue ?? null;
  const ordersCount = analytics?.orders_count ?? analytics?.total_orders ?? null;
  const series = Array.isArray(analytics?.series) ? analytics.series : [];
  const chartSlice = series;
  const chartData = chartSlice.map((d) => Number(d.sales ?? d.revenue ?? d.total ?? 0));
  const chartLabels = chartSlice.map((d) => String(d.date || '').slice(5));

  return (
    <>
      <div className="kpi-grid">
        <Kpi ic="bag" tint="#0438B6" label="Products" val={String(products.length)} />
        <Kpi ic="dollar" tint="#1F8A5B" label="Sales after returns" val={totalSales != null ? fn(Number(totalSales)) : analyticsError ? 'Unavailable' : 'Loading…'} />
        <Kpi ic="cart" tint="#F5A623" label="Orders" val={ordersCount != null ? String(ordersCount) : analyticsError ? 'Unavailable' : 'Loading…'} />
        <Kpi ic="wallet" tint="#7A5AE0" label="Available balance" val={balance.loading ? 'Loading…' : balance.value != null ? fn(Number(balance.value)) : 'Unavailable'} />
      </div>

      <div className="panel">
        <div className="panel-h"><h3>Sales after returns over the last 30 days</h3></div>
        {analyticsError && <p role="alert">{analyticsError} <button className="link-btn" onClick={refresh}>Retry</button></p>}
        {balance.error && <p role="alert">{balance.error}</p>}
        {chartData.some((v) => v > 0)
          ? <BarChart data={chartData} labels={chartLabels} alt />
          : analytics && <p className="muted" style={{ padding: '24px 0', textAlign: 'center' }}>No sales data available yet — this will populate once your store has orders.</p>}
      </div>

      <div className="adm-row c2">
        <section className="panel">
          <div className="panel-h"><h3>Order status</h3></div>
          {Object.entries(analytics?.order_status_breakdown || {}).map(([status, count]) => (
            <p key={status}>{MS_ORDER_STATUS_LABEL[status] || status} <strong>{count}</strong></p>
          ))}
          {analytics && !Object.keys(analytics.order_status_breakdown || {}).length && <p>No orders yet.</p>}
        </section>
        <section className="panel">
          <div className="panel-h"><h3>Top performing products</h3></div>
          {(analytics?.top_performing_products || []).map((product) => (
            <p key={product.product_id}>{product.product_name} <strong>{product.units_sold} sold</strong> · {fn(product.revenue)}</p>
          ))}
          {analytics && !analytics.top_performing_products?.length && <p>No paid sales yet.</p>}
        </section>
      </div>

      <div className="panel" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="panel-h" style={{ padding: '18px 20px 0' }}><h3>My products ({products.length})</h3></div>
        {products.length === 0 ? (
          <p className="muted" style={{ textAlign: 'center', padding: 28 }}>No products curated yet.</p>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>Product</th><th>Status</th></tr></thead>
              <tbody>
                {products.slice(0, 5).map((p) => (
                  <tr key={p.id || p.product_id}>
                    <td><b>{p.custom_title || p.product?.name || p.name || `Product #${p.product_id || p.id}`}</b></td>
                    <td><span className={'adm-pill ' + (p.is_pinned ? 'ok' : 'muted')}>{p.is_pinned ? 'Pinned' : 'Standard'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

/* ---- Products ---- */
/* Mirrors Admin's "Add product" modal chrome (.adm-drawer-scrim/.adm-modal/
   .adm-drawer-h/-body/-f) for visual consistency — but a MicroStore owner
   curates from the existing live catalog rather than creating a new product
   (api.addProduct only takes a product_id + note), so this is a searchable
   picker over the real catalog (useProductSearch, queried live against the
   backend — not a creation form, and not the small client-side PRODUCTS
   sample, which only ever covers a tiny fraction of the real
   11,000+-product catalog).

   Supports picking several products at once: there's no bulk-create endpoint
   (confirmed in lib/api.json — POST /my-microstore/products only accepts one
   product_id), so "Add N products" just fires that same call once per picked
   product in sequence, reporting a per-item toast if any individual add fails
   instead of aborting the whole batch. Per-product custom title/description
   only make sense for a single pick, so those fields are hidden once more
   than one product is selected (the "pin to top" toggle still applies to all
   of them, since pinning several at once is a reasonable bulk action). */
function useModalLock(open, onClose) {
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });
  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') onCloseRef.current?.();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
}

function AddProductModal({ api, excludeIds, onClose, onAdded }) {
  const { toast } = useStore();
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState([]); // array of full product objects, in pick order
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [pinned, setPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [addedCount, setAddedCount] = useState(0);
  const [mobileTab, setMobileTab] = useState('pick');

  useModalLock(true, () => { if (!saving) onClose(); });

  const pickedIds = useMemo(() => new Set(picked.map((p) => p.id)), [picked]);
  const single = picked.length === 1 ? picked[0] : null;

  // Debounced real-backend search (lib/hooks/useProductSearch.js) — this used
  // to filter the small client-side PRODUCTS sample, which meant an owner
  // could only ever add from the first ~30-100 of the real catalog's 11,000+
  // products. per_page here is just "a reasonable picker page size", not a
  // completeness claim.
  const term = search.trim().toLowerCase();
  const { items: searchResults, loading: searching } = useProductSearch({ search: term || undefined, per_page: 40 });
  const results = searchResults.filter((p) => !excludeIds.has(p.id));

  const togglePick = (p) => {
    setPicked((list) => (list.some((x) => x.id === p.id) ? list.filter((x) => x.id !== p.id) : [...list, p]));
  };

  const removePick = (id) => setPicked((list) => list.filter((x) => x.id !== id));

  const resetSelection = () => {
    setPicked([]);
    setTitle('');
    setDesc('');
    setPinned(false);
    setSearch('');
    setMobileTab('pick');
  };

  // Syncs the name/description editor fields to whichever single product is
  // currently picked (they're hidden entirely once more than one is picked).
  useEffect(() => {
    if (single) { setTitle(single.name); setDesc(single.desc || ''); }
    else { setTitle(''); setDesc(''); }
  }, [single?.id]);

  const addOne = async (p) => {
    const body = single
      ? {
          product_id: p.id,
          custom_title: title.trim() && title.trim() !== p.name ? title.trim() : undefined,
          custom_description: desc.trim() || undefined,
          is_pinned: pinned || undefined,
        }
      : { product_id: p.id, is_pinned: pinned || undefined };
    const res = await api.addProduct(body);
    // Use whatever the server actually returns for the new curated record if
    // it looks like one; otherwise fall back to a client-built item so it
    // shows up immediately regardless of what the response shape is.
    const created = res?.microstore_product || res?.product || res;
    return (created && typeof created === 'object' && (created.product_id || created.id))
      ? created
      : { ...body, product: { id: p.id, name: p.name, price: p.price } };
  };

  // Adds every picked product (one request each — see the file-level note on
  // why there's no bulk endpoint) and keeps the modal open afterwards so the
  // owner can pick more straight away. excludeIds (from MSProducts) is
  // recomputed from the live curated list on every refresh, so already-added
  // products drop out of this picker's results automatically.
  const confirm = async () => {
    if (!picked.length) return;
    setSaving(true);
    const added = [];
    const failed = [];
    for (const p of picked) {
      try {
        const item = await addOne(p);
        onAdded(item);
        added.push(p);
      } catch (e) {
        failed.push({ product: p, message: messageFrom(e) });
      }
    }
    if (added.length > 0) {
      toast(added.length === 1 ? `Added "${added[0].name}" to your store` : `Added ${added.length} products to your store`);
      setAddedCount((n) => n + added.length);
    }
    failed.forEach(({ product, message }) => toast(`${product.name}: ${message}`, 'error'));
    if (failed.length) setPicked(failed.map(({ product }) => product));
    else resetSelection();
    setSaving(false);
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      <div className="adm-drawer-scrim ms-modal-scrim" onClick={() => { if (!saving) onClose(); }} />
      <div className="adm-modal adm-modal-lg ms-modal" role="dialog" aria-modal="true" aria-label="Add product">
        <div className="adm-drawer-h">
          <div style={{ minWidth: 0 }}>
            <h3>Add products to your store</h3>
            <small className="muted">Base product, photo &amp; variations come from Limitra&rsquo;s live catalog. Pick as many as you like.</small>
          </div>
          <button type="button" className="adm-icon-btn" onClick={() => { if (!saving) onClose(); }} aria-label="Close"><Icon name="close" size={20} /></button>
        </div>

        <div className="ms-modal-tabs" role="tablist" aria-label="Add product steps">
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'pick'}
            className={'ms-modal-tab' + (mobileTab === 'pick' ? ' on' : '')}
            onClick={() => setMobileTab('pick')}
          >
            1. Pick products
            {picked.length > 0 && <span className="ms-modal-tab-badge">{picked.length}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'details'}
            className={'ms-modal-tab' + (mobileTab === 'details' ? ' on' : '')}
            onClick={() => setMobileTab('details')}
          >
            2. Details
          </button>
        </div>

        <div className="adm-drawer-body">
          <div className="adm-prod-modal-grid">
            <div className={'adm-prod-modal-side' + (mobileTab !== 'pick' ? ' ms-tab-hidden-mob' : '')}>
              <div className="ms-preview-desktop">
                <div className="adm-img-drop" style={{ cursor: 'default', height: 160 }}>
                  {single
                    ? <div className="ms-thumb-fit" style={{ height: '100%' }}><Thumb product={single} src={REAL_IMG[single.id]} /></div>
                    : picked.length > 1
                      ? <span className="adm-img-empty"><Icon name="check" size={24} /><b>{picked.length} products selected</b><small>They&rsquo;ll all be added together</small></span>
                      : <span className="adm-img-empty"><Icon name="package" size={24} /><b>No product selected</b><small>Pick one or more below</small></span>}
                </div>
                <p className="muted" style={{ fontSize: 12, lineHeight: 1.4, display: 'flex', gap: 5, alignItems: 'flex-start', margin: 0 }}><Icon name="lock" size={12} style={{ marginTop: 2, flex: 'none' }} /> <span>Photo is managed by Limitra&rsquo;s catalog &mdash; there&rsquo;s no per-store photo upload.</span></p>
              </div>

              <label className="adm-field">
                <span>Base product{picked.length > 1 ? `s (${picked.length} selected)` : ''}</span>
                <input placeholder="Search by name or brand…" value={search} onChange={(e) => setSearch(e.target.value)} />
              </label>

              {picked.length > 0 && (
                <div className="ms-picked-chips">
                  {picked.map((p) => (
                    <span key={p.id} className="adm-pill ms-picked-chip">
                      <span className="ms-picked-chip-name">{p.name}</span>
                      <button type="button" onClick={() => removePick(p.id)} aria-label={`Remove ${p.name}`}><Icon name="close" size={11} /></button>
                    </span>
                  ))}
                </div>
              )}

              <div className="ms-picker-list">
                {searching ? (
                  <p className="muted" style={{ textAlign: 'center', padding: 16, fontSize: 13 }}>Searching…</p>
                ) : results.length === 0 ? (
                  <p className="muted" style={{ textAlign: 'center', padding: 16, fontSize: 13 }}>No matching products.</p>
                ) : results.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={'ms-picker-item' + (pickedIds.has(p.id) ? ' on' : '')}
                    onClick={() => togglePick(p)}
                  >
                    <div className="ms-thumb-fit ms-picker-thumb"><Thumb product={p} src={REAL_IMG[p.id]} /></div>
                    <div className="ms-picker-meta">
                      <b>{p.name}</b>
                      <span className="muted">{p.brand} · {fn(Number(p.price || 0))}</span>
                    </div>
                    {pickedIds.has(p.id) && <Icon name="check" size={16} stroke={3} style={{ color: 'var(--primary)', flex: 'none' }} />}
                  </button>
                ))}
              </div>
            </div>

            <div className={'adm-prod-modal-main' + (mobileTab !== 'details' ? ' ms-tab-hidden-mob' : '')}>
              <div className="ms-preview-mobile">
                {single ? (
                  <>
                    <div className="ms-thumb-fit ms-picker-thumb"><Thumb product={single} src={REAL_IMG[single.id]} /></div>
                    <div className="ms-preview-mobile-meta">
                      <b>{single.name}</b>
                      <small>{single.brand} · {fn(Number(single.price || 0))}</small>
                    </div>
                    <button type="button" className="link-btn" style={{ flex: 'none', fontSize: 12.5 }} onClick={() => setMobileTab('pick')}>Change</button>
                  </>
                ) : picked.length > 1 ? (
                  <>
                    <Icon name="check" size={20} style={{ color: 'var(--primary)', flex: 'none' }} />
                    <div className="ms-preview-mobile-meta">
                      <b>{picked.length} products selected</b>
                      <small>They&rsquo;ll all be added together.</small>
                    </div>
                    <button type="button" className="link-btn" style={{ flex: 'none', fontSize: 12.5 }} onClick={() => setMobileTab('pick')}>Edit</button>
                  </>
                ) : (
                  <>
                    <Icon name="package" size={20} style={{ color: 'var(--text-faint)', flex: 'none' }} />
                    <div className="ms-preview-mobile-meta">
                      <b>No product selected yet</b>
                      <small>Pick one or more from the catalog first.</small>
                    </div>
                    <button type="button" className="link-btn" style={{ flex: 'none', fontSize: 12.5 }} onClick={() => setMobileTab('pick')}>Browse</button>
                  </>
                )}
              </div>

              {picked.length > 1 ? (
                <p className="muted" style={{ fontSize: 12.5 }}>Custom name &amp; description can only be set when adding one product at a time &mdash; edit them individually afterwards from your curated products list.</p>
              ) : (
                <>
                  <label className="adm-field">
                    <span>Product name</span>
                    <input value={title} onChange={(e) => setTitle(e.target.value)} disabled={!single} placeholder={single ? '' : 'Select a base product first'} />
                    <small className="muted">Shown on your storefront in place of the catalog name.</small>
                  </label>
                  <label className="adm-field">
                    <span>Description</span>
                    <textarea rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} disabled={!single} placeholder={single ? 'Why you recommend it' : 'Select a base product first'} />
                  </label>
                </>
              )}
              <div className="row between" style={{ padding: '2px 0', gap: 12 }}>
                <span style={{ fontSize: 13.5, fontWeight: 600 }}>Pin to the top of my storefront</span>
                <button
                  type="button"
                  className={'toggle' + (pinned ? ' on' : '')}
                  onClick={() => setPinned((p) => !p)}
                  disabled={!picked.length}
                  style={{ opacity: picked.length ? 1 : .5, flex: 'none' }}
                  role="switch"
                  aria-checked={pinned}
                  aria-label="Pin to top of storefront"
                />
              </div>

              {picked.length <= 1 && (
                <div className="adm-field" style={{ opacity: .65 }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                    Variations <Icon name="lock" size={11} /> <small className="muted" style={{ textTransform: 'none', fontWeight: 400, letterSpacing: 0 }}>not editable per MicroStore</small>
                  </span>
                  {single ? (
                    single.variants?.length > 0 ? (
                      <div style={{ display: 'grid', gap: 4, marginTop: 4 }}>
                        {single.variants.map((v) => (
                          <p key={v.name} className="muted" style={{ fontSize: 12.5, margin: 0, wordBreak: 'break-word' }}>
                            <b style={{ color: 'var(--text)' }}>{v.name}:</b> {(v.options || []).map((o) => o.name || o).join(', ')}
                          </p>
                        ))}
                      </div>
                    ) : <p className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>This product has no variations.</p>
                  ) : <p className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>Select a base product to see its variations.</p>}
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="adm-drawer-f ms-modal-footer">
          {addedCount > 0 && <span className="ms-modal-footer-note">{addedCount} product{addedCount === 1 ? '' : 's'} added</span>}
          <div className="ms-modal-footer-actions">
            <button type="button" className="adm-btn ghost" disabled={saving} onClick={onClose}>{addedCount > 0 ? 'Done' : 'Cancel'}</button>
            <button type="button" className="adm-btn primary" disabled={!picked.length || saving} onClick={confirm}>{saving ? 'Adding…' : `Add ${picked.length > 1 ? `${picked.length} products` : 'product'}`}</button>
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}

export function MSProducts() { return <StoreProducts api={myMicrostoreApi} dashboard={useMicrostore()} />; }

export function StoreProducts({ api, dashboard }) {
  const { products, addProductLocal, updateProductLocal, removeProductLocal } = dashboard;
  const [picker, setPicker] = useState(false);
  const [productError, setProductError] = useState('');
  const [pendingProduct, setPendingProduct] = useState(null);

  const excludeIds = useMemo(() => new Set(products.map((p) => p.product_id || p.id)), [products]);

  const togglePinned = async (p) => {
    const key = p.product_id || p.id;
    setProductError('');
    setPendingProduct(key);
    try {
      const updated = await api.updateProduct(key, { is_pinned: !p.is_pinned });
      updateProductLocal(key, updated);
    } catch (error) { setProductError(messageFrom(error)); }
    finally { setPendingProduct(null); }
  };

  const removeProd = async (p) => {
    const key = p.product_id || p.id;
    setProductError('');
    setPendingProduct(key);
    try {
      await api.removeProduct(key);
      removeProductLocal(key);
    } catch (error) { setProductError(messageFrom(error)); }
    finally { setPendingProduct(null); }
  };

  return (
    <>
      {productError && <p role="alert">{productError}</p>}
      {picker && (
        <AddProductModal
          api={api}
          excludeIds={excludeIds}
          onClose={() => setPicker(false)}
          onAdded={addProductLocal}
        />
      )}

      <div className="panel" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="panel-h ms-products-head" style={{ padding: '18px 20px 0' }}>
          <h3>Curated products ({products.length})</h3>
          <button className="adm-btn primary" onClick={() => setPicker(true)}><Icon name="plus" size={15} /> Add product</button>
        </div>
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead><tr><th>Product</th><th>Price</th><th>Pinned</th><th></th></tr></thead>
            <tbody>
              {products.length === 0 ? (
                <tr><td colSpan={4} className="muted" style={{ textAlign: 'center', padding: 24 }}>No curated products yet.</td></tr>
              ) : products.map((p) => (
                <tr key={p.id || p.product_id}>
                  <td><b>{p.custom_title || p.product?.name || p.name || `Product #${p.product_id || p.id}`}</b></td>
                  <td>{fn(Number(p.product?.price || p.price || 0))}</td>
                  <td><button className={'adm-pill ' + (p.is_pinned ? 'ok' : 'muted')} disabled={pendingProduct !== null} onClick={() => togglePinned(p)}>{p.is_pinned ? 'Pinned' : 'Standard'}</button></td>
                  <td><div className="adm-rowact"><button className="del" title="Remove" disabled={pendingProduct !== null} onClick={() => removeProd(p)}><Icon name="trash" size={15} /></button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

/* ---- Storefront ---- */
export function MSStorefront() {
  const { store } = useMicrostore();
  const href = store?.status === 'active' && store?.moderation_status === 'approved' && store.slug ? `/microstores/${store.slug}` : null;
  return (
    <div className="panel" style={{ textAlign: 'center', padding: '40px 20px' }}>
      <h3 style={{ marginBottom: 8 }}>{store?.name}</h3>
      <p className="muted" style={{ marginBottom: 20 }}>{store?.tagline || 'Your Microstore storefront.'}</p>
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
function ImageSlot({ label, value, onChange, file, onFileChange, disabled, round }) {
  const picker = useRef(null);
  const [preview, setPreview] = useState('');
  const [failedImage, setFailedImage] = useState('');
  const [error, setError] = useState('');
  const [draft, setDraft] = useState(null);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const image = file ? preview : value;
  const hasPreview = image && image !== failedImage;
  const choose = (imageFile) => {
    if (!imageFile || disabled) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(imageFile.type) || imageFile.size > 5 * 1024 * 1024) {
      setError('Choose a JPG, PNG or WebP image up to 5 MB.');
      return;
    }
    onFileChange(imageFile);
    setError('');
    setDraft(null);
  };
  const useLink = () => {
    const address = draft.trim();
    if (!/^https?:\/\/[^\s]+$/i.test(address)) {
      setError('Enter a valid image URL.');
      return;
    }
    onChange(address);
    onFileChange(null);
    setError('');
    setDraft(null);
  };
  return (
    <section className={styles.asset}>
      <div className={styles.assetHeader}><strong>{label}</strong><span>{round ? '500 ? 500 px' : '1200 ? 400 px'}</span></div>
      <input hidden ref={picker} type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled}
        onChange={(event) => { choose(event.target.files?.[0]); event.target.value = ''; }} />
      <button type="button" className={styles.dropzone} disabled={disabled} aria-label={'Upload ' + label.toLowerCase()}
        onClick={() => picker.current?.click()} onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => { event.preventDefault(); choose(event.dataTransfer.files[0]); }}>
        {hasPreview ? <img className={round ? styles.logo : styles.banner} src={image} alt={label + ' preview'} onError={() => setFailedImage(image)} /> :
          <span className={styles.placeholder}><Icon name="paperclip" size={23} /><strong>Choose an image</strong><small>or drop it here</small></span>}
        {hasPreview && <span className={styles.replace}><Icon name="edit" size={14} /> Replace image</span>}
      </button>
      {file ? <p className={styles.caption}>{file.name} ? Ready to save</p> : image && !hasPreview ? <p className={styles.caption}>Preview unavailable. Choose a replacement or update the link.</p> : null}
      <div className={styles.actions}>
        <button type="button" className="link-btn" disabled={disabled} onClick={() => { setDraft(draft === null ? value : null); setError(''); }}><Icon name="link" size={14} /> Use image link</button>
        {(file || value) && <button type="button" className="link-btn" disabled={disabled} onClick={() => { onFileChange(null); onChange(''); setDraft(null); setError(''); }}>Remove</button>}
      </div>
      {draft !== null && <div className={styles.linkEditor}>
        <input className="input" type="url" aria-label={label + ' URL'} placeholder="https://?" maxLength={500} value={draft} onChange={(event) => setDraft(event.target.value)} />
        <button type="button" className="adm-btn primary sm" disabled={disabled} onClick={useLink}>Use link</button>
      </div>}
      {error && <p className="err-msg" role="alert">{error}</p>}
    </section>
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

function MicrostoreSettingsHeader(props) {
  useMsPageHeader(props);
  return null;
}

export function MSSettings() {
  return <StoreSettings api={myMicrostoreApi} dashboard={useMicrostore()} Header={MicrostoreSettingsHeader} />;
}

export function StoreSettings({ api, dashboard, Header }) {
  const { store, updateStoreLocal } = dashboard;
  const { user, refreshUser, toast } = useStore();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [bio, setBio] = useState('');
  const [phone, setPhone] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [logoFile, setLogoFile] = useState(null);
  const [bannerFile, setBannerFile] = useState(null);
  const [themeColor, setThemeColor] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(store?.name || ''); // eslint-disable-line react-hooks/set-state-in-effect
    setDescription(store?.tagline || '');
    setBio(store?.bio || '');
    setPhone(store?.owner_phone || user?.phone || user?.profile?.phone || '');
    setLogoUrl(store?.logo_url || '');
    setBannerUrl(store?.banner_url || '');
    setThemeColor(store?.theme_color || '');
  }, [store, user?.phone, user?.profile?.phone]);

  const save = useCallback(async () => {
    if (!name.trim()) {
      toast('Enter a store name.');
      return;
    }
    const normalizedPhone = normalizePhone(phone);
    if (normalizedPhone && !isValidPhone(normalizedPhone)) {
      toast('Enter a valid phone number (7 to 15 digits, e.g. +2348012345678).', 'error');
      return;
    }
    setSaving(true);
    try {
      const values = {
        name: name.trim(),
        tagline: description.trim() || undefined,
        bio: bio.trim() || undefined,
        ...(normalizedPhone ? { phone: normalizedPhone } : {}),
        logo_url: logoUrl.trim() || null,
        banner_url: bannerUrl.trim() || null,
        theme_color: themeColor || undefined,
      };
      let payload = values;
      if (logoFile || bannerFile) {
        payload = new FormData();
        payload.set('_method', 'PATCH');
        Object.entries(values).forEach(([key, value]) => {
          if (value !== undefined) payload.set(key, value ?? '');
        });
        if (logoFile) payload.set('logo', logoFile);
        if (bannerFile) payload.set('banner', bannerFile);
      }
      const updated = await api.update(payload);
      setLogoFile(null);
      setBannerFile(null);
      updateStoreLocal(updated);
      if (normalizedPhone) await refreshUser();
      toast('Store settings saved.');
    } catch (error) {
      toast(messageFrom(error, 'Could not save store settings.'));
    } finally {
      setSaving(false);
    }
  }, [name, description, bio, phone, logoUrl, bannerUrl, logoFile, bannerFile, themeColor, api, updateStoreLocal, refreshUser, toast]);

  return (
    <>
      <Header subtitle="Manage your store information, brand assets and policies" actionLabel="Save Changes" onAction={save} actionBusy={saving} />
      {store?.moderation_status === "rejected" && <StoreApplicationResubmission store={store} api={api} onSubmitted={updateStoreLocal} />}
      <div className="panel">
        <h3>Store Appearance</h3>
        <p className="muted" style={{ marginTop: 4, marginBottom: 16 }}>JPG, PNG or WebP up to 5 MB per image. Select Save Changes to publish your updates.</p>
        <div className={styles.grid}>
          <ImageSlot label="Logo" value={logoUrl} onChange={setLogoUrl} file={logoFile} onFileChange={setLogoFile} disabled={saving} round />
          <ImageSlot label="Banner" value={bannerUrl} onChange={setBannerUrl} file={bannerFile} onFileChange={setBannerFile} disabled={saving} />
        </div>
      </div>

      <div className="panel">
        <h3>Store Information</h3>
        <p className="muted" style={{ marginTop: 4, marginBottom: 16 }}>Tell customers about your store and where you&rsquo;re located.</p>
        <div className="adm-field-row">
          <label className="adm-field"><span>Store name</span><input maxLength={150} value={name} onChange={(e) => setName(e.target.value)} /></label>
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
          <label className="adm-field">
            <span>Phone number</span>
            <input type="tel" inputMode="tel" placeholder="+234 801 234 5678" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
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

// Internal identifiers (microstore_id, "Microstore ID", etc.) aren't a
// metric the owner needs to see as a KPI tile.
const isIdField = (key) => /(^|[_\s])id$/i.test(key.trim());

export function MSAnalytics() {
  const { analytics, analyticsError, refresh } = useMicrostore();
  const entries = analytics && typeof analytics === 'object'
    ? Object.entries(analytics).filter(([k, v]) => typeof v === 'number' && !isIdField(k))
    : [];

  if (analyticsError) return <div className="panel"><p role="alert">{analyticsError}</p><button className="btn btn-ghost" onClick={refresh}>Retry</button></div>;
  if (!analytics) return <div className="panel" role="status">Loading analytics...</div>;
  if (entries.length === 0) {
    return <ComingSoon title="Analytics" desc="No analytics data is available for your MicroStore yet." />;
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

export function MSPromotion() {
  const router = useRouter();
  useMsPageHeader({ subtitle: "Tools to help your Microstore reach more shoppers." });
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
        <button className="link-btn" onClick={() => router.push(msPath('products'))}>Manage Products <Icon name="arrowr" size={14} /></button>
      </div>
    </div>
  );
}

/* ---- Orders ---- */
function normalizeStoreOrder(o) {
  return {
    raw: o,
    id: pick(o, ['order_item_id', 'id', 'order_id'], '—'),
    product: pick(o, ['product_name'], null) || pick(o.product || {}, ['name', 'title'], null) || `Product #${pick(o, ['product_id'], '—')}`,
    customer: pick(o, ['customer_name', 'buyer_ref'], null) || pick(o.customer || o.user || {}, ['name'], 'Customer'),
    qty: Number(pick(o, ['quantity', 'qty'], 1)),
    total: Number(pick(o, ['total', 'amount', 'price', 'line_total'], 0)),
    status: pick(o, ['order_status', 'status'], 'processing'),
    date: pick(o, ['created_at', 'date', 'ordered_at'], null),
  };
}

export function MSOrders() { return <StoreOrders api={myMicrostoreApi} storeLabel="Microstore" />; }

export function StoreOrders({ api, storeLabel }) {
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(null);

  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [pagination, setPagination] = useState(null);
  const requestId = useRef(0);
  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoaded(false);
    setLoadError(null);
    try {
      const response = await api.orders({ page, per_page: 20, status, search: query });
      if (id !== requestId.current) return;
      setItems(unwrapList(response).map(normalizeStoreOrder));
      setPagination(response?.pagination);
    } catch (error) {
      if (id === requestId.current) setLoadError(messageFrom(error));
    } finally {
      if (id === requestId.current) setLoaded(true);
    }
  }, [api, page, status, query]);
  useEffect(() => { load(); return () => { requestId.current += 1; }; }, [load]);

  if (loadError) {
    return <div className="panel">
      <p role="alert">{loadError}</p>
      <button className="btn btn-ghost" onClick={load}>Retry</button>
    </div>;
  }
  if (loaded && items.length === 0 && !status && !query) {
    return <ComingSoon title="Orders" icon="cart" desc={`No orders from your ${storeLabel} yet.`} />;
  }

  return (
    <div className="panel" style={{ padding: 0 }}>
      <form className="row" onSubmit={(event) => { event.preventDefault(); setPage(1); setQuery(search.trim()); }}>
        <input className="input" aria-label="Search orders" placeholder="Order reference, product or SKU" value={search} onChange={(event) => setSearch(event.target.value)} />
        <select className="input" aria-label="Order status" value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }}>
          <option value="">All statuses</option>
          {Object.entries(MS_ORDER_STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <button className="btn btn-ghost" type="submit">Search</button>
      </form>
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead><tr><th>Product</th><th>Customer</th><th>Qty</th><th>Total</th><th>Status</th><th>Date</th></tr></thead>
          <tbody>
            {!loaded ? <tr><td colSpan={6} style={{ padding: 0 }}><SkeletonRows rows={5} /></td></tr> : items.length === 0 ? <tr><td colSpan={6}>No matching orders.</td></tr> : items.map((o) => (
              <tr key={o.id}>
                <td data-label="Product"><b>{o.product}</b><br />{o.raw.order_number}</td>
                <td data-label="Customer">{o.customer}</td>
                <td data-label="Qty">{o.qty}</td>
                <td data-label="Total"><b>{fn(o.total)}</b></td>
                <td data-label="Status"><span className={'adm-pill ' + (MS_ORDER_STATUS_CLS[o.status] || 'muted')}>{MS_ORDER_STATUS_LABEL[o.status] || o.status}</span><br /><small>{[o.raw.payment_status, o.raw.fulfilment_status].filter(Boolean).map((value) => value.replaceAll('_', ' ')).join(' / ')}</small></td>
                <td data-label="Date" className="muted">{fmtDate(o.date)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {pagination && <Pager page={page} pages={pagination.last_page} total={pagination.total} perPage={20} onPage={setPage} />}
      </div>

    </div>
  );
}

/* ---- Inventory (read-only — no stock-adjustment endpoint for MicroStores) ---- */
export function MSInventory() {
  const { toast } = useStore();
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    myMicrostoreApi.inventory({ per_page: 25 })
      .then((res) => setItems(unwrapList(res).map((i) => ({
        product: pick(i, ['name', 'product_name'], null) || pick(i.product || {}, ['name', 'title'], `Product #${pick(i, ['product_id'], '—')}`),
        stock: Number(pick(i, ['stock', 'quantity', 'stock_quantity'], 0)),
        commissionRate: i.commission_rate != null ? Number(i.commission_rate) : null,
        rateSource: i.rate_source || 'global',
        estimatedCommission: i.estimated_commission != null ? Number(i.estimated_commission) : null,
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
          <thead><tr><th>Product</th><th>Commission</th><th>Stock</th><th>Status</th></tr></thead>
          <tbody>
            {!loaded ? <tr><td colSpan={4} style={{ padding: 0 }}><SkeletonRows rows={5} /></td></tr> : shown.map((i, idx) => {
              const [label, cls] = statusOf(i.stock);
              return (
                <tr key={idx}>
                  <td data-label="Product"><b>{i.product}</b></td>
                  <td data-label="Commission">
                    {i.commissionRate != null ? (
                      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        <b>{i.commissionRate}%</b>
                        {i.estimatedCommission != null && <small className="muted">{fn(i.estimatedCommission)}</small>}
                        {i.rateSource && i.rateSource !== 'global' && <span className="adm-pill info" style={{ fontSize: 10, padding: '1px 6px' }}>{i.rateSource}</span>}
                      </div>
                    ) : '—'}
                  </td>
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
export function MSCustomers() {
  const { toast } = useStore();
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    myMicrostoreApi.customers({ per_page: 25 })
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

/* ---- Reviews (read-only — no reply/moderate endpoint for MicroStores) ---- */
export function MSReviews() {
  const { toast } = useStore();
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    myMicrostoreApi.reviews({ per_page: 25 })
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
export function MSEarnings() {
  const { toast } = useStore();
  const [data, setData] = useState(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    myMicrostoreApi.earnings()
      .then((res) => setData(res?.earnings || res))
      .catch((e) => toast(messageFrom(e, 'Could not load earnings')))
      .finally(() => setLoaded(true));
  }, [toast]);

  const entries = data && typeof data === 'object'
    ? Object.entries(data).filter(([k, v]) => (typeof v === 'number' || typeof v === 'string') && !isIdField(k) && k !== 'channel')
    : [];
  const vp = data?.monthly_volume_progress || null;
  const orderEntries = Array.isArray(data?.entries) ? data.entries : [];
  const tierAdjustments = Array.isArray(data?.tier_adjustments) ? data.tier_adjustments : [];

  if (loaded && entries.length === 0) {
    return <ComingSoon title="Earnings" icon="dollar" desc="No earnings data is available for your MicroStore yet." />;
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px' }}>
        <Icon name="clock" size={16} style={{ color: 'var(--orange, #F67208)', flex: 'none' }} />
        <span style={{ fontSize: 13.5 }}>Monthly payments are made on the <b>15th</b> of every month for settled (delivered) qualifying orders.</span>
      </div>
      <div className="kpi-grid">
        {entries.map(([k, v]) => {
          const [ic, tint] = analyticsIcon(k);
          const isRate = k === 'commission_rate';
          const isMoney = /revenue|earning|balance|sales|withdrawn|withdrawal/i.test(k) && !Number.isNaN(Number(v));
          return <Kpi key={k} ic={ic} tint={tint} label={k.replace(/_/g, ' ')} val={isRate ? `${v}%` : isMoney ? fn(Number(v)) : String(v)} />;
        })}
      </div>

      {vp && Array.isArray(vp.tiers) && vp.tiers.length > 0 && (
        <div className="panel">
          <div className="panel-h" style={{ marginBottom: 8 }}>
            <h3>Monthly Volume Tier ({vp.commission_month})</h3>
            <span className="adm-pill info">
              {vp.tier_application_mode === 'retroactive' ? 'Retroactive' : 'Progressive'} · {vp.current_tier?.name || 'Base'} ({vp.current_effective_rate_percent}%)
            </span>
          </div>
          <div className="row between" style={{ fontSize: 13, marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
            <span>MTD Sales: <b>{fn(Number(vp.monthly_sales_ngn || 0))}</b></span>
            {vp.next_tier ? (
              <span className="muted"><b>{fn(Number(vp.amount_to_next_tier_ngn || 0))}</b> more to reach <b>{vp.next_tier.name}</b> ({vp.next_effective_rate_percent}%)</span>
            ) : (
              <span className="adm-pill ok">Top tier unlocked</span>
            )}
          </div>
          <div style={{ height: 8, background: 'var(--border)', borderRadius: 99, overflow: 'hidden' }}>
            <div style={{ width: `${Math.max(0, Math.min(100, Number(vp.progress_percent ?? 0)))}%`, height: '100%', background: 'var(--accent, #F67208)', borderRadius: 99 }} />
          </div>
        </div>
      )}

      {orderEntries.length > 0 && (
        <div className="panel" style={{ padding: 0 }}>
          <div className="panel-h" style={{ padding: '18px 20px 0' }}><h3>Recent Order Commissions</h3></div>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>Order</th><th>Sale</th><th>Rate</th><th>Commission</th><th>Status</th></tr></thead>
              <tbody>
                {orderEntries.map((row) => (
                  <tr key={row.order_id}>
                    <td><b>{row.order_number}</b><div className="muted" style={{ fontSize: 11.5 }}>{fmtDate(row.created_at)}</div></td>
                    <td>{fn(Number(row.order_total || 0))}</td>
                    <td>
                      {row.commission_rate != null ? `${row.commission_rate}%` : '—'}
                      {row.rate_source && row.rate_source !== 'global' && <span className="adm-pill info" style={{ marginLeft: 6, fontSize: 10, padding: '1px 6px' }}>{row.rate_source}</span>}
                    </td>
                    <td><b>{fn(Number(row.commission_amount || 0))}</b></td>
                    <td><span className={`adm-pill ${row.earning_status === 'available' ? 'ok' : 'warn'}`}>{row.earning_status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tierAdjustments.length > 0 && (
        <div className="panel" style={{ padding: 0 }}>
          <div className="panel-h" style={{ padding: '18px 20px 0' }}><h3>Monthly Tier Adjustments</h3></div>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>Month</th><th>Tier</th><th>Adjustment</th></tr></thead>
              <tbody>
                {tierAdjustments.map((adj) => (
                  <tr key={adj.id}>
                    <td>{adj.commission_month}</td>
                    <td><b>{adj.tier_name}</b></td>
                    <td><b style={{ color: adj.adjustment_amount >= 0 ? 'var(--success)' : 'var(--red)' }}>{adj.adjustment_amount >= 0 ? '+' : ''}{fn(Number(adj.adjustment_amount || 0))}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---- Withdrawals ---- */
export function MSWithdrawals() { return <StoreWithdrawals api={myMicrostoreApi} storeLabel="Microstore" />; }

export function StoreWithdrawals({ api, storeLabel }) {
  const { toast } = useStore();
  const [result, setResult] = useState(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [request, setRequest] = useState(null);
  const [requestError, setRequestError] = useState('');
  const [saving, setSaving] = useState(false);
  useModalLock(Boolean(request), () => { if (!saving) setRequest(null); });
  const load = useCallback(async () => {
    setError('');
    try { setResult(await api.withdrawals({ page, per_page: 20 })); }
    catch (error) { setError(messageFrom(error)); }
  }, [api, page]);
  useEffect(() => { load(); }, [load]);
  const balance = result?.available_balance;
  const fields = [['bank_name', 'Bank name', 120], ['account_number', 'Account number', 40], ['account_name', 'Account holder', 150]];
  const submit = async (event) => {
    event.preventDefault();
    if (saving || balance == null) return;
    const data = new FormData(event.currentTarget);
    const amount = Number(data.get('amount'));
    if (!Number.isFinite(amount) || amount < 100 || amount > balance) return;
    const payout_details = Object.fromEntries(fields.map(([key]) => [key, data.get(key).trim()]));
    setSaving(true);
    setRequestError('');
    try {
      await api.requestWithdrawal({ amount, payout_details });
      setRequest(null);
      toast('Withdrawal requested');
      if (page === 1) await load();
      else setPage(1);
    } catch (error) { setRequestError(messageFrom(error)); }
    finally { setSaving(false); }
  };
  return <div className="panel">
    <div className="panel-h">
      <h3>Withdrawals</h3>
      <button className="adm-btn primary" disabled={balance == null || balance < 100} onClick={() => { setRequestError(''); setRequest(true); }}>Request withdrawal</button>
    </div>
    <p>Available balance <strong>{balance == null ? 'Unavailable' : fn(balance)}</strong></p>
    {storeLabel === 'Microstore' && (
      <p className="muted" style={{ fontSize: 13, marginTop: 6, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
        <Icon name="clock" size={14} style={{ color: 'var(--orange, #F67208)', flex: 'none' }} />
        <span>Monthly payments are made on the <b>15th</b> of every month for settled (delivered) qualifying orders.</span>
      </p>
    )}
    {error && <p role="alert">{error} <button className="link-btn" onClick={load}>Retry</button></p>}
    {result && <div className="adm-table-wrap"><table className="adm-table">
      <thead><tr><th>Reference</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
      <tbody>{result.items?.length ? result.items.map((item) => <tr key={item.id}>
        <td>{item.reference}</td><td>{fn(Number(item.amount))}</td><td>{item.status}</td><td>{fmtDate(item.created_at)}</td>
      </tr>) : <tr><td colSpan={4}>No withdrawal requests yet.</td></tr>}</tbody>
    </table></div>}
    {result?.pagination && <Pager page={page} pages={result.pagination.last_page} total={result.pagination.total} perPage={20} onPage={setPage} />}
    {request && typeof document !== 'undefined' && createPortal(
      <>
        <div className="adm-drawer-scrim ms-modal-scrim" onClick={() => { if (!saving) setRequest(null); }} />
        <form className="adm-modal ms-modal ms-modal-sm" role="dialog" aria-modal="true" aria-label={'Request ' + storeLabel + ' withdrawal'} onSubmit={submit}>
          <div className="adm-drawer-h">
            <h3>Request withdrawal</h3>
            <button type="button" className="adm-icon-btn" disabled={saving} onClick={() => setRequest(null)} aria-label="Close"><Icon name="close" size={20} /></button>
          </div>
          <div className="adm-drawer-body">
            <p>Minimum withdrawal {fn(100)}</p>
            <label className="adm-field"><span>Amount</span><input name="amount" type="number" min="100" max={balance} step="0.01" required /></label>
            {fields.map(([key, label, maxLength]) => <label className="adm-field" key={key}><span>{label}</span><input name={key} maxLength={maxLength} inputMode={key === 'account_number' ? 'numeric' : undefined} required /></label>)}
            {requestError && <p role="alert">{requestError}</p>}
          </div>
          <div className="adm-drawer-f ms-modal-footer">
            <div className="ms-modal-footer-actions">
              <button type="button" className="adm-btn ghost" disabled={saving} onClick={() => setRequest(null)}>Cancel</button>
              <button type="submit" className="adm-btn primary" disabled={saving}>{saving ? 'Submitting...' : 'Request withdrawal'}</button>
            </div>
          </div>
        </form>
      </>,
      document.body,
    )}
  </div>;
}

/* ---- Transactions (read-only ledger) ---- */
export function MSTransactions() {
  const { toast } = useStore();
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    myMicrostoreApi.transactions({ per_page: 25 })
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
    return <ComingSoon title="Transactions" icon="list" desc="No transactions on your MicroStore account yet." />;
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
export function MSMessages() {
  const { toast, user } = useStore();
  const [convos, setConvos] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [activeId, setActiveId] = useState(null);

  const loadConversations = useCallback(async () => {
    const result = await myMicrostoreApi.chats({ per_page: 25 });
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
            <StoreChatThread key={activeId + ":" + user?.id} api={myMicrostoreApi} target={activeId} userId={user?.id} toast={toast} owner placeholder="Reply to customer…" />
          </>
        )}
      </div>
    </div>
  );
}
