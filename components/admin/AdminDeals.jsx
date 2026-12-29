'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/icons/Icon';
import { adminContentApi, adminProductsApi } from '@/lib/api/endpoints';
import { DEALS_CONTENT_SLUG, DEFAULT_DEALS, hasProductDiscount, isExpiringWithinDays, normalizeDeal, parseDeals, slugifyDeal } from '@/lib/dealsContent';
import { naira } from '@/lib/data';
import { messageFrom } from '@/lib/api/errors';
import { useStore } from '@/components/store/StoreProvider';
import { hasAnyPermission } from '@/lib/auth/permissions';
import { useAdminToast } from './AdminToastContext';
import { AdmHead, Toggle } from './AdminShared';

const asList = res => (Array.isArray(res) ? res : res?.items || res?.data || []);

const productThumb = (p) => {
  const first = Array.isArray(p?.images) ? p.images[0] : p?.image;
  return typeof first === 'string' ? first : (first?.url || first?.path || '');
};

export function AdminDeals() {
  const { user } = useStore();
  const addToast = useAdminToast();
  const canManage = hasAnyPermission(user, ['promotions.manage', 'cms.manage', 'catalog.manage']);

  const [deals, setDeals] = useState(DEFAULT_DEALS);
  const [entryId, setEntryId] = useState(null);
  const [selectedId, setSelectedId] = useState(DEFAULT_DEALS[0].id);
  const [productMap, setProductMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [newDealOpen, setNewDealOpen] = useState(false);
  const [newDraft, setNewDraft] = useState({ title: '', eyebrow: 'Special Offer', subtitle: '', active: true });

  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const cRes = await adminContentApi.list({ slug: DEALS_CONTENT_SLUG, per_page: 1 });
      const list = asList(cRes);
      const entry = list.find(e => e.slug === DEALS_CONTENT_SLUG || e.key === DEALS_CONTENT_SLUG);
      const parsedDeals = entry ? parseDeals(entry) : DEFAULT_DEALS;
      if (entry) {
        setEntryId(entry.id);
        setDeals(parsedDeals);
      }

      // Fetch ONLY the products referenced in the configured deals instead of
      // downloading 20 pages of the entire catalog.
      const neededIds = Array.from(new Set(
        parsedDeals.flatMap(d => (Array.isArray(d?.productIds) ? d.productIds : []))
          .map(id => Number(id))
          .filter(id => Number.isFinite(id) && id > 0)
      ));
      if (neededIds.length > 0) {
        const chunks = [];
        for (let i = 0; i < neededIds.length; i += 100) {
          chunks.push(neededIds.slice(i, i + 100));
        }
        const results = await Promise.all(
          chunks.map(chunk =>
            adminProductsApi.list({ ids: chunk.join(','), per_page: chunk.length, summary: 1 })
              .then(asList)
              .catch(() => [])
          )
        );
        const map = {};
        results.flat().forEach(p => { if (p?.id != null) map[p.id] = p; });
        setProductMap(prev => ({ ...prev, ...map }));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const activeDeal = useMemo(
    () => deals.find(d => d.id === selectedId) || deals[0] || DEFAULT_DEALS[0],
    [deals, selectedId]
  );

  useEffect(() => {
    const q = searchQ.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    const timer = setTimeout(() => {
      adminProductsApi.list({ q, per_page: 15, summary: 1 })
        .then(res => {
          if (!active) return;
          const items = asList(res);
          setSearchResults(items);
          setProductMap(prev => {
            const next = { ...prev };
            items.forEach(p => { if (p?.id != null) next[p.id] = p; });
            return next;
          });
        })
        .catch(() => { if (active) setSearchResults([]); })
        .finally(() => { if (active) setSearching(false); });
    }, 220);
    return () => { active = false; clearTimeout(timer); };
  }, [searchQ]);

  const persistDeals = async (nextDeals = deals, toastMsg = 'Deals & Offers saved') => {
    setSaving(true);
    try {
      const payload = {
        title: 'Deals & Offers',
        slug: DEALS_CONTENT_SLUG,
        status: 'published',
        body: JSON.stringify(nextDeals),
        change_summary: 'Updated deals & offers',
      };
      let id = entryId;
      if (id) {
        await adminContentApi.update(id, payload);
      } else {
        const created = await adminContentApi.create(payload);
        id = created?.id ?? created?.data?.id ?? null;
        if (id) setEntryId(id);
      }
      if (id) await adminContentApi.publish(id).catch(() => {});
      addToast(toastMsg);
    } catch (e) {
      addToast(messageFrom(e));
    } finally {
      setSaving(false);
    }
  };

  const updateDeal = (patch) => {
    setDeals(prev => prev.map(d => (d.id === activeDeal.id ? normalizeDeal({ ...d, ...patch }) : d)));
  };

  const createDeal = async () => {
    const title = newDraft.title.trim();
    if (!title) { addToast('Enter a deal title'); return; }
    const baseSlug = slugifyDeal(title);
    let uniqueId = baseSlug;
    let n = 2;
    while (deals.some(d => d.id === uniqueId)) {
      uniqueId = `${baseSlug}-${n++}`;
    }
    const created = normalizeDeal({ ...newDraft, id: uniqueId, slug: uniqueId, productIds: [] });
    const nextDeals = [...deals, created];
    setDeals(nextDeals);
    setSelectedId(created.id);
    setNewDraft({ title: '', eyebrow: 'Special Offer', subtitle: '', active: true });
    setNewDealOpen(false);
    if (canManage) await persistDeals(nextDeals, `Created "${created.title}"`);
  };

  const deleteDeal = async (dealId) => {
    if (dealId === 'flash-sales' || dealId === 'black-friday') return;
    if (!window.confirm('Delete this deal?')) return;
    const nextDeals = deals.filter(d => d.id !== dealId);
    setDeals(nextDeals);
    setSelectedId(nextDeals[0]?.id || 'flash-sales');
    if (canManage) await persistDeals(nextDeals, 'Deal deleted');
  };

  const addProductToDeal = async (product) => {
    if (!product?.id) return;
    if (!hasProductDiscount(product)) {
      addToast('Only products with an active discount can be added to a deal');
      return;
    }
    setProductMap(prev => ({ ...prev, [product.id]: product }));
    if (activeDeal.productIds.includes(product.id)) return;
    const nextDeals = deals.map(d =>
      d.id === activeDeal.id ? { ...d, productIds: [...d.productIds, product.id] } : d
    );
    setDeals(nextDeals);
    if (canManage) await persistDeals(nextDeals, `Added to ${activeDeal.title}`);
  };

  const removeProductFromDeal = async (productId) => {
    const nextDeals = deals.map(d =>
      d.id === activeDeal.id ? { ...d, productIds: d.productIds.filter(id => id !== productId) } : d
    );
    setDeals(nextDeals);
    if (canManage) await persistDeals(nextDeals, `Removed from ${activeDeal.title}`);
  };

  const moveProduct = async (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= activeDeal.productIds.length) return;
    const ids = [...activeDeal.productIds];
    const [moved] = ids.splice(idx, 1);
    ids.splice(target, 0, moved);
    const nextDeals = deals.map(d => (d.id === activeDeal.id ? { ...d, productIds: ids } : d));
    setDeals(nextDeals);
    if (canManage) await persistDeals(nextDeals, 'Order updated');
  };

  return (
    <>
      <AdmHead title="Deals & Offers" sub="Manage Flash Sales, Black Friday Sales, and custom promotional collections.">
        <button className="adm-btn ghost" onClick={load} disabled={loading}><Icon name="refresh" size={14} /> Refresh</button>
        {canManage && (
          <>
            <button className="adm-btn ghost" onClick={() => setNewDealOpen(v => !v)}><Icon name="plus" size={15} /> New deal</button>
            <button className="adm-btn primary" onClick={() => persistDeals()} disabled={saving}>{saving ? 'Saving…' : 'Save & Publish'}</button>
          </>
        )}
      </AdmHead>

      {newDealOpen && canManage && (
        <div className="panel" style={{ padding: 18, marginBottom: 16 }}>
          <b style={{ display: 'block', marginBottom: 12 }}>Create New Deal</b>
          <div className="adm-field-row">
            <label className="adm-field"><span>Title</span><input value={newDraft.title} onChange={e => setNewDraft(d => ({ ...d, title: e.target.value }))} placeholder="e.g. Weekend Tech Drop" /></label>
            <label className="adm-field"><span>Eyebrow</span><input value={newDraft.eyebrow} onChange={e => setNewDraft(d => ({ ...d, eyebrow: e.target.value }))} placeholder="e.g. Limited time" /></label>
            <label className="adm-field"><span>Subtitle</span><input value={newDraft.subtitle} onChange={e => setNewDraft(d => ({ ...d, subtitle: e.target.value }))} placeholder="Short description" /></label>
          </div>
          <div className="row" style={{ gap: 8, marginTop: 12 }}>
            <button className="adm-btn primary" onClick={createDeal}>Create deal</button>
            <button className="adm-btn ghost" onClick={() => setNewDealOpen(false)}>Cancel</button>
          </div>
        </div>
      )}

      <div className="adm-filters" style={{ flexWrap: 'wrap', gap: 8 }}>
        {deals.map(d => (
          <button key={d.id} className={'adm-chip' + (activeDeal.id === d.id ? ' on' : '')} onClick={() => setSelectedId(d.id)}>
            {d.title} ({d.productIds.length})
          </button>
        ))}
      </div>

      <div style={{ display: 'grid', gap: 16 }}>
        <div className="panel" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
            <div>
              <b style={{ fontSize: 16 }}>{activeDeal.title}</b>
              <small className="muted" style={{ display: 'block' }}>Route: /shop/deals/{activeDeal.slug}</small>
            </div>
            <div className="row" style={{ gap: 12 }}>
              <label className="row" style={{ gap: 8, fontSize: 13 }}>
                <span>Active</span>
                <Toggle checked={activeDeal.active} onChange={val => canManage && updateDeal({ active: val })} />
              </label>
              {canManage && activeDeal.id !== 'flash-sales' && activeDeal.id !== 'black-friday' && (
                <button className="adm-btn ghost" style={{ color: 'var(--red, #e5484d)' }} onClick={() => deleteDeal(activeDeal.id)}>
                  <Icon name="trash" size={14} /> Delete
                </button>
              )}
            </div>
          </div>

          <div className="adm-field-row">
            <label className="adm-field"><span>Title</span><input value={activeDeal.title} onChange={e => updateDeal({ title: e.target.value })} disabled={!canManage} /></label>
            <label className="adm-field"><span>Eyebrow</span><input value={activeDeal.eyebrow} onChange={e => updateDeal({ eyebrow: e.target.value })} disabled={!canManage} /></label>
            <label className="adm-field"><span>Subtitle</span><input value={activeDeal.subtitle} onChange={e => updateDeal({ subtitle: e.target.value })} disabled={!canManage} /></label>
          </div>
        </div>

        <div className="panel" style={{ padding: 18 }}>
          <b style={{ display: 'block', marginBottom: 10 }}>Search & Add Products to {activeDeal.title}</b>
          <div className="adm-mini-search" style={{ maxWidth: 460, marginBottom: 12 }}>
            <Icon name="search" size={15} className="muted" />
            <input
              value={searchQ}
              onChange={e => setSearchQ(e.target.value)}
              placeholder="Search products by name, brand, or SKU…"
            />
          </div>

          {searchQ.trim().length >= 2 && (
            <div style={{ border: '1px solid var(--border)', borderRadius: 12, marginBottom: 18, overflow: 'hidden' }}>
              {searching ? (
                <div className="muted" style={{ padding: 14, fontSize: 13 }}>Searching products…</div>
              ) : searchResults.length === 0 ? (
                <div className="muted" style={{ padding: 14, fontSize: 13 }}>No products match &ldquo;{searchQ}&rdquo;.</div>
              ) : searchResults.map(p => {
                const added = activeDeal.productIds.includes(p.id);
                const discounted = hasProductDiscount(p);
                const img = productThumb(p);
                return (
                  <div key={p.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 14px', borderBottom: '1px solid var(--border)' }}>
                    <div className="row" style={{ gap: 10, minWidth: 0 }}>
                      {img ? <img src={img} alt="" style={{ width: 38, height: 38, borderRadius: 8, objectFit: 'cover', flex: 'none' }} /> : <span style={{ width: 38, height: 38, borderRadius: 8, background: 'var(--bg-2)', flex: 'none' }} />}
                      <div style={{ minWidth: 0 }}>
                        <b style={{ display: 'block', fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</b>
                        <small className="muted">
                          {naira(Number(p.price) || 0)}
                          {p.sku ? ` · ${p.sku}` : ''}
                          {discounted ? ` · ${Number(p.discount_percentage) > 0 ? `-${Number(p.discount_percentage)}%` : 'Discounted'}` : ' · No discount'}
                        </small>
                      </div>
                    </div>
                    {canManage && (
                      <button
                        className={'adm-btn ' + (added || !discounted ? 'ghost' : 'primary')}
                        style={{ padding: '6px 12px', fontSize: 12.5, flex: 'none', opacity: !discounted ? 0.6 : 1 }}
                        disabled={added || !discounted}
                        onClick={() => addProductToDeal(p)}
                      >
                        {added ? 'Added' : !discounted ? 'No discount' : '+ Add'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <b style={{ display: 'block', marginBottom: 10 }}>Products in {activeDeal.title} ({activeDeal.productIds.length})</b>
          {activeDeal.productIds.length === 0 ? (
            <div className="muted" style={{ padding: '18px 0', fontSize: 13 }}>No products added yet. Use the search box above to add products.</div>
          ) : (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr><th>Product</th><th>Price</th><th></th></tr>
                </thead>
                <tbody>
                  {activeDeal.productIds.map((pid, idx) => {
                    const p = productMap[pid];
                    const img = productThumb(p);
                    return (
                      <tr key={pid}>
                        <td>
                          <div className="row" style={{ gap: 10 }}>
                            {img ? <img src={img} alt="" style={{ width: 36, height: 36, borderRadius: 8, objectFit: 'cover', flex: 'none' }} /> : null}
                            <div>
                              <b>{p?.name || `Product #${pid}`}</b>
                              {p?.sku && <small className="muted" style={{ display: 'block' }}>{p.sku}</small>}
                            </div>
                          </div>
                        </td>
                        <td>{p ? naira(Number(p.price) || 0) : '—'}</td>
                        <td>
                          {canManage && (
                            <div className="adm-rowact">
                              <button title="Move up" disabled={idx === 0} onClick={() => moveProduct(idx, -1)}><Icon name="chevup" size={15} /></button>
                              <button title="Move down" disabled={idx === activeDeal.productIds.length - 1} onClick={() => moveProduct(idx, 1)}><Icon name="chevdown" size={15} /></button>
                              <button className="del" title="Remove" onClick={() => removeProductFromDeal(pid)}><Icon name="trash" size={15} /></button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {activeDeal.id === 'flash-sales' && (() => {
            const autoFlash = Object.values(productMap).filter(p => p && !activeDeal.productIds.includes(p.id) && isExpiringWithinDays(p, 3));
            if (!autoFlash.length) return null;
            return (
              <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
                <b style={{ display: 'block', marginBottom: 8 }}>Auto-included in Flash Sales (discount expiring within 3 days · {autoFlash.length})</b>
                <div className="adm-table-wrap">
                  <table className="adm-table">
                    <tbody>
                      {autoFlash.map(p => (
                        <tr key={`auto-${p.id}`}>
                          <td><b>{p.name}</b></td>
                          <td>{naira(Number(p.price) || 0)}</td>
                          <td><span className="adm-pill ok">Auto</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </>
  );
}
