'use client';

import { usePageCopy } from '@/lib/usePageCopy';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';
import { Breadcrumbs, Skel } from '@/components/ui/Shared';
import { celebrityStoresApi, microstoresApi } from '@/lib/api/endpoints';

const SORTS = [['popular', 'Most popular'], ['latest', 'Newest'], ['name', 'Name: A → Z']];
const TINTS = ['#0438B6', '#F67208', '#107A45', '#8E55E6', '#E5484D', '#C9890A'];

function unwrapStores(res) {
  if (Array.isArray(res)) return res;
  for (const k of ['data', 'items', 'microstores']) if (Array.isArray(res?.[k])) return res[k];
  return [];
}

export function normalizeStore(s, i = 0, celebrity = false) {
  return {
    slug: s.slug,
    name: s.name || (celebrity ? 'Celebrity Store' : 'MicroStore'),
    tagline: s.tagline || '',
    rating: s.rating ?? s.average_rating ?? null,
    reviews: s.reviews_count ?? s.reviews ?? null,
    verified: !!s.verified,
    logoUrl: s.logo_url || null,
    bannerUrl: s.banner_url || null,
    tint: s.theme_color || TINTS[i % TINTS.length],
  };
}

/* Mirrors StoreCard's .ms-dir-card/.ms-dir-cover/.ms-dir-avatar shape. */
function StoreCardSkeleton() {
  return (
    <div className="ms-dir-card card">
      <Skel height={72} radius={0} />
      <div className="ms-dir-body">
        <Skel width={48} height={48} radius={999} style={{ marginTop: -36, marginBottom: 10, border: '3px solid var(--surface)' }} />
        <Skel width="65%" height={15} style={{ marginBottom: 8 }} />
        <Skel width="85%" height={12} style={{ marginBottom: 14 }} />
        <Skel width="100%" height={32} radius={8} />
      </div>
    </div>
  );
}

export function StoreCard({ store, celebrity, source = 'directory' }) {
  const { go, hasMicrostore, hasCelebrityStore } = useStore();
  const ownsStore = celebrity ? hasCelebrityStore : hasMicrostore;
  const openStore = () => {
    const api = celebrity ? celebrityStoresApi : microstoresApi;
    api.trackClick(store.slug, { source }).catch(() => {});
    go(celebrity ? 'celebrityStore' : 'microstore', store.slug);
  };
  return (
    <div className="ms-dir-card card">
      <div
        className="ms-dir-cover"
        onClick={openStore}
        style={store.bannerUrl
          ? { backgroundImage: `url(${store.bannerUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' }
          : { background: `linear-gradient(135deg, ${store.tint}, ${store.tint}99)` }}
      />
      <div className="ms-dir-body">
        <span className="ms-dir-avatar" style={{ background: store.tint }}>
          {store.logoUrl ? <img src={store.logoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }} /> : <Icon name="store" size={18} />}
        </span>
        <b onClick={openStore}>{store.name}</b>
        {store.tagline && <p className="muted">{store.tagline}</p>}
        <div className="ms-dir-meta">
          {store.rating != null && <span><Icon name="star" size={13} fill="var(--gold)" /> {Number(store.rating).toFixed(1)} {store.reviews != null && <small>({store.reviews})</small>}</span>}
          {store.verified && <span className="ms-dir-verified"><Icon name="shield" size={13} /> Verified</span>}
        </div>
        <button className="btn btn-primary btn-sm btn-block" onClick={openStore}>View store</button>
      </div>
    </div>
  );
}

export function MicroStoresDirectory({ celebrity = false }) {
  const copy = usePageCopy('store-directories');
  const { go, hasMicrostore, hasCelebrityStore } = useStore();
  const ownsStore = celebrity ? hasCelebrityStore : hasMicrostore;
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('popular');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const api = celebrity ? celebrityStoresApi : microstoresApi;
  const label = celebrity ? 'Celebrity Stores' : 'MicroStores';
  const key = JSON.stringify([q, sort, page]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      api.list({ search: q.trim() || undefined, sort, page, per_page: 24 })
        .then((response) => { if (active) setResult({ key, response }); })
        .catch(() => { if (active) setResult({ key, failed: true }); });
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [api, key, q, sort, page]);

  const current = result?.key === key ? result : null;
  const list = unwrapStores(current?.response).map((s, i) => normalizeStore(s, i, celebrity));
  const pages = current?.response?.pagination?.last_page ?? 1;
  return (
    <div className="page page-fade">
      <div className="wrap"><Breadcrumbs items={[{ label: 'Home', to: ['home'] }, { label, to: [celebrity ? 'celebrityStores' : 'microstores'] }, { label: 'Explore' }]} /></div>

      <section className="sec" style={{ paddingTop: 10 }}>
        <div className="wrap">
          <div className="ms-explore-hero">
            <span className="eyebrow">{copy("limitra") + " "}{label}</span>
            <h1>{copy("explore-amazing-stores") + " "}<span className="hl">{copy("on-limitra")}</span></h1>
            <p className="muted">{copy("discover-microstore-partners-support-independent-sellers-and")}</p>
            <div className="ms-hero-trust" style={{ marginTop: 20, maxWidth: 600 }}>
              <span><Icon name="package" size={16} />{copy("no-inventory-required")}</span>
              <span><Icon name="truck" size={16} />{copy("products-delivery-returns-handled-by-limitra")}</span>
              <span><Icon name="dollar" size={16} />{copy("earn-on-delivered-sales")}</span>
              <span><Icon name="spark" size={16} />{copy("ai-content-tools-for-your-store")}</span>
            </div>
          </div>
        </div>
      </section>

      <section className="sec" style={{ paddingTop: 0 }}>
        <div className="wrap ms-dir-layout">
          <aside className="ms-dir-side">
            <div className="ms-search">
              <Icon name="search" size={16} className="muted" />
              <input className="input" placeholder={copy("placeholder.search-stores")} maxLength={100} value={q} onChange={e => { setQ(e.target.value); setPage(1); }} />
            </div>
            <div className="filter-block">
              <h5>{copy("sort-by")}</h5>
              <div className="sort-wrap" style={{ width: '100%', borderRadius: 'var(--r-sm)' }}>
                <select className="sort-sel" style={{ width: '100%' }} value={sort} onChange={e => { setSort(e.target.value); setPage(1); }}>
                  {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <Icon name="chevdown" size={15} className="muted sort-chev" />
              </div>
            </div>
          </aside>

          <div>
            {!current ? (
              <div className="ms-dir-grid">
                {Array.from({ length: 6 }).map((_, i) => <StoreCardSkeleton key={i} />)}
              </div>
            ) : current.failed ? (
              <div style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-faint)' }}>{copy("no-microstores-have-opened-yet-check-back")}</div>
            ) : list.length === 0 ? (
              <div style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-faint)' }}>{copy("no-stores-match-your-filters")}</div>
            ) : (
              <div className="ms-dir-grid">
                {list.map(s => <StoreCard key={s.slug} store={s} celebrity={celebrity} />)}
              </div>
            )}
            {pages > 1 && <nav className="row" style={{ gap: 12, marginTop: 20 }} aria-label="Store pages">
              <button className="btn btn-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{copy("previous")}</button>
              <span>{copy("page") + " "}{page}{" " + copy("of") + " "}{pages}</span>
              <button className="btn btn-outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>{copy("next")}</button>
            </nav>}
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap">
          <div className="ms-sell-banner">
            <span className="ms-sell-ic"><Icon name="store" size={22} /></span>
            <div><b>{copy("want-to-sell-on-limitra")}</b><p>{copy("start-a-store-and-earn-commissions")}</p></div>
            <button className="btn btn-accent" onClick={() => go(ownsStore ? (celebrity ? 'celebrityStoreDashboard' : 'microstoreDashboard') : (celebrity ? 'becomeCelebrity' : 'startMicrostore'))}>{ownsStore ? 'Open your dashboard' : copy("create-a-store")}</button>
          </div>
        </div>
      </section>
    </div>
  );
}
