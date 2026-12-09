'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/icons/Icon';
import { adminProcurementApi, adminReviewsApi } from '@/lib/api/endpoints';
import { hasPermission } from '@/lib/auth/permissions';
import { messageFrom } from '@/lib/api/errors';
import { useStore } from '@/components/store/StoreProvider';
import { useAdminToast } from './AdminToastContext';
import { AdmHead, Pager, usePager, SkeletonRows } from './AdminShared';

const asList = (res) => (Array.isArray(res) ? res : res?.items || res?.data || []);

function formatShortDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? String(val) : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function AdminProcurement() {
  const { user } = useStore();
  const canPurchase = hasPermission(user, 'procurement.purchase');
  const canReadOrders = hasPermission(user, 'procurement.read');
  const addToast = useAdminToast();

  const [tab, setTab] = useState(canPurchase ? 'queue' : 'history');
  const [orders, setOrders] = useState([]);
  const [queueData, setQueueData] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [q, setQ] = useState('');
  const [extRef, setExtRef] = useState('');
  const [busyKey, setBusyKey] = useState(null);

  const load = useCallback(async () => {
    try {
      const jobs = [];
      if (canReadOrders) {
        jobs.push(
          adminProcurementApi.list({ per_page: 100 })
            .then((res) => setOrders(asList(res)))
            .catch((err) => addToast(messageFrom(err)))
        );
      }
      if (canPurchase) {
        jobs.push(
          adminProcurementApi.queue({ purchase_state: 'to_buy' })
            .then((res) => setQueueData(res))
            .catch((err) => addToast(messageFrom(err)))
        );
      }
      await Promise.all(jobs);
    } finally {
      setLoaded(true);
    }
  }, [addToast, canPurchase, canReadOrders]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const filteredHistory = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return orders;
    return orders.filter((o) => JSON.stringify(o).toLowerCase().includes(needle));
  }, [orders, q]);

  const filteredQueueItems = useMemo(() => {
    const items = Array.isArray(queueData?.items) ? queueData.items : [];
    const needle = q.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((it) => JSON.stringify(it).toLowerCase().includes(needle));
  }, [queueData, q]);

  const { shown: shownHistory, pagerProps: historyPager } = usePager(filteredHistory, q + orders.length + tab);
  const { shown: shownQueue, pagerProps: queuePager } = usePager(filteredQueueItems, q + filteredQueueItems.length + tab);

  const markBought = async (orderItemIds, supplier, key) => {
    if (!orderItemIds.length) return;
    setBusyKey(key);
    try {
      const res = await adminProcurementApi.markPurchased({
        order_item_ids: orderItemIds,
        supplier: supplier || null,
        external_supplier_order_id: extRef.trim() || null,
        source_channel: 'admin_web',
      });
      addToast(`Marked ${res?.purchased_count ?? orderItemIds.length} item(s) as bought.`);
      setExtRef('');
      await load();
    } catch (err) {
      addToast(messageFrom(err));
    } finally {
      setBusyKey(null);
    }
  };

  const revertBought = async (orderItemId) => {
    if (!orderItemId) return;
    setBusyKey(`undo-${orderItemId}`);
    try {
      await adminProcurementApi.unmarkPurchased({
        order_item_ids: [orderItemId],
        reason: 'Reverted from Supplier Procurement page',
      });
      addToast('Reverted item back to Buy Queue.');
      await load();
    } catch (err) {
      addToast(messageFrom(err));
    } finally {
      setBusyKey(null);
    }
  };

  const supplierCards = Array.isArray(queueData?.summary?.by_supplier) ? queueData.summary.by_supplier : [];

  return (
    <>
      <AdmHead title="Supplier Procurement" sub="Track ordered products waiting to be bought from suppliers and view purchase history.">
        <button className="adm-btn ghost" onClick={load}><Icon name="refresh" size={14} /> Refresh</button>
      </AdmHead>

      <div className="adm-filters" style={{ alignItems: 'center' }}>
        {canPurchase && (
          <button className={'adm-chip' + (tab === 'queue' ? ' on' : '')} onClick={() => setTab('queue')}>
            To Buy ({queueData?.summary?.total_to_buy_lines ?? 0})
          </button>
        )}
        {canReadOrders && (
          <button className={'adm-chip' + (tab === 'history' ? ' on' : '')} onClick={() => setTab('history')}>
            Purchased History ({orders.length})
          </button>
        )}
        <div className="adm-mini-search" style={{ marginLeft: 'auto' }}>
          <Icon name="search" size={16} className="muted" />
          <input placeholder="Search order #, product, supplier, ref…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {tab === 'queue' && canPurchase && (
        <>
          {supplierCards.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 12, marginBottom: 14 }}>
              {supplierCards.map((s) => (
                <div key={s.supplier} className="panel" style={{ padding: 14 }}>
                  <div className="row between" style={{ marginBottom: 6 }}>
                    <b style={{ textTransform: 'capitalize' }}>{s.label || s.supplier}</b>
                    <span className="adm-pill info">{s.lines} item{s.lines === 1 ? '' : 's'}</span>
                  </div>
                  <div className="muted" style={{ fontSize: 12.5 }}>
                    {s.units} total unit{s.units === 1 ? '' : 's'}
                    {Number(s.estimated_total || 0) > 0 ? ` · ~${s.currency || 'USD'} ${Number(s.estimated_total).toFixed(2)}` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="panel" style={{ padding: 12, marginBottom: 12, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="muted" style={{ fontSize: 12.5 }}>
              Use the <b>Limitra Chrome Extension → Buy tab</b> to bulk-add items to Amazon, Walmart, eBay, or Macy&apos;s carts, or mark bought here:
            </span>
            <input
              style={{ maxWidth: 260, marginLeft: 'auto' }}
              placeholder="Optional Supplier Order # for Mark Bought"
              value={extRef}
              onChange={(e) => setExtRef(e.target.value)}
            />
          </div>

          <div className="panel" style={{ padding: 0 }}>
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Product &amp; Variation</th>
                    <th>Supplier</th>
                    <th>Qty</th>
                    <th>Supplier Price</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {!loaded ? (
                    <tr><td colSpan={6} style={{ padding: 0 }}><SkeletonRows rows={5} /></td></tr>
                  ) : shownQueue.length === 0 ? (
                    <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 28 }}>All paid orders have been bought from suppliers!</td></tr>
                  ) : shownQueue.map((it) => {
                    const opts = Object.entries(it.selected_options || {});
                    return (
                      <tr key={it.order_item_id}>
                        <td>
                          <b>{it.order_number}</b>
                          <small className="muted" style={{ display: 'block' }}>{it.customer_name}</small>
                        </td>
                        <td>
                          <b>{it.product_name}</b>
                          {opts.length > 0 && (
                            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                              {opts.map(([k, v]) => (
                                <span key={k} className="adm-pill muted" style={{ fontSize: 11 }}>{k}: {String(v)}</span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td>
                          <span className="adm-pill info" style={{ textTransform: 'capitalize' }}>{it.supplier_label || it.supplier}</span>
                          {it.supplier_url && (
                            <a href={it.supplier_url} target="_blank" rel="noopener noreferrer" className="muted" style={{ display: 'block', fontSize: 11.5, marginTop: 3 }}>
                              Open link ↗
                            </a>
                          )}
                        </td>
                        <td><b>×{it.quantity}</b></td>
                        <td className="muted">
                          {it.supplier_unit_price != null ? `${it.supplier_currency || 'USD'} ${Number(it.supplier_unit_price).toFixed(2)}` : '—'}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="adm-btn primary"
                            style={{ padding: '5px 10px', fontSize: 12 }}
                            disabled={busyKey !== null}
                            onClick={() => markBought([it.order_item_id], it.supplier, `item-${it.order_item_id}`)}
                          >
                            <Icon name="check" size={13} /> {busyKey === `item-${it.order_item_id}` ? 'Saving…' : 'Mark Bought'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <Pager {...queuePager} />
            </div>
          </div>
        </>
      )}

      {tab === 'history' && (
        <div className="panel" style={{ padding: 0 }}>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>PO #</th>
                  <th>Customer Order &amp; Product</th>
                  <th>Supplier</th>
                  <th>Supplier Ref</th>
                  <th>Purchased</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {!loaded ? (
                  <tr><td colSpan={7} style={{ padding: 0 }}><SkeletonRows rows={5} /></td></tr>
                ) : shownHistory.length === 0 ? (
                  <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 28 }}>No procurement orders found.</td></tr>
                ) : shownHistory.map((o) => {
                  const opts = Object.entries(o.order_item?.selected_options || o.metadata?.selected_options || {});
                  const statusStr = String(o.status || 'pending');
                  const pillCls = ['purchased', 'delivered'].includes(statusStr) ? 'ok' : ['cancelled', 'refunded'].includes(statusStr) ? 'bad' : 'info';
                  return (
                    <tr key={o.id}>
                      <td><b>#{o.id}</b></td>
                      <td>
                        <b>{o.order?.number || (o.order_id ? `Order #${o.order_id}` : 'Manual PO')}</b>
                        {o.order_item?.product_name && (
                          <div className="muted" style={{ fontSize: 12 }}>
                            {o.order_item.product_name} ×{o.quantity || o.order_item.quantity || 1}
                          </div>
                        )}
                        {opts.length > 0 && (
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 3 }}>
                            {opts.map(([k, v]) => (
                              <span key={k} className="adm-pill muted" style={{ fontSize: 10.5 }}>{k}: {String(v)}</span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td style={{ textTransform: 'capitalize' }}>
                        <b>{o.supplier || '—'}</b>
                        {o.supplier_product_url && (
                          <a href={o.supplier_product_url} target="_blank" rel="noopener noreferrer" className="muted" style={{ display: 'block', fontSize: 11 }}>
                            Open ↗
                          </a>
                        )}
                      </td>
                      <td className="muted">{o.external_supplier_order_id || o.batch_reference || '—'}</td>
                      <td className="muted" style={{ fontSize: 12 }}>
                        <div>{formatShortDate(o.purchased_at || o.created_at)}</div>
                        {(o.purchased_by?.email || o.created_by?.email) && (
                          <small>{o.purchased_by?.email || o.created_by?.email}</small>
                        )}
                      </td>
                      <td>
                        <span className={`adm-pill ${pillCls}`} style={{ textTransform: 'capitalize' }}>
                          {statusStr.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td>
                        {canPurchase && statusStr === 'purchased' && o.order_item_id && (
                          <button
                            type="button"
                            className="adm-btn ghost"
                            style={{ padding: '4px 8px', fontSize: 11.5 }}
                            disabled={busyKey !== null}
                            onClick={() => revertBought(o.order_item_id)}
                          >
                            {busyKey === `undo-${o.order_item_id}` ? '…' : 'Undo'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Pager {...historyPager} />
          </div>
        </div>
      )}
    </>
  );
}

export function AdminReviews() {
  const { user } = useStore();
  const canModerate = hasPermission(user, 'reviews.moderate');
  const addToast = useAdminToast();
  const [reviews, setReviews] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await adminReviewsApi.list({ per_page: 100 });
      setReviews(asList(res));
    } catch (err) {
      addToast(messageFrom(err));
    } finally {
      setLoaded(true);
    }
  }, [addToast]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return reviews;
    return reviews.filter((r) => JSON.stringify(r).toLowerCase().includes(needle));
  }, [q, reviews]);

  const { shown, pagerProps } = usePager(filtered, q + reviews.length);

  const moderate = async (rev, status) => {
    try {
      await adminReviewsApi.moderate(rev.id, { status });
      addToast(`Review #${rev.id} ${status}`);
      await load();
    } catch (err) {
      addToast(messageFrom(err));
    }
  };

  return (
    <>
      <AdmHead title="Product Reviews" sub="Moderate customer ratings and written feedback.">
        <button className="adm-btn ghost" onClick={load}><Icon name="refresh" size={14} /> Refresh</button>
      </AdmHead>
      <div className="adm-filters">
        <div className="adm-mini-search">
          <Icon name="search" size={16} className="muted" />
          <input placeholder="Search reviews…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <div className="panel" style={{ padding: 0 }}>
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead><tr><th>Product / Author</th><th>Rating</th><th>Comment</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {!loaded ? (
                <tr><td colSpan={5} style={{ padding: 0 }}><SkeletonRows rows={5} /></td></tr>
              ) : shown.length === 0 ? (
                <tr><td colSpan={5} className="muted" style={{ textAlign: 'center', padding: 28 }}>No reviews found.</td></tr>
              ) : shown.map((r) => (
                <tr key={r.id}>
                  <td><b>{r.product?.name || `Product #${r.product_id || ''}`}</b><small className="muted" style={{ display: 'block' }}>{r.user?.username || r.user?.email || 'Customer'}</small></td>
                  <td><b>{r.rating ?? '—'} ★</b></td>
                  <td className="muted" style={{ maxWidth: 320 }}>{r.comment || r.body || '—'}</td>
                  <td><span className={'adm-pill ' + (r.status === 'approved' ? 'ok' : r.status === 'rejected' ? 'bad' : 'warn')}>{r.status || 'pending'}</span></td>
                  <td>
                    {canModerate && (
                      <div className="adm-rowact">
                        <button title="Approve" onClick={() => moderate(r, 'approved')}><Icon name="check" size={15} /></button>
                        <button className="del" title="Reject" onClick={() => moderate(r, 'rejected')}><Icon name="close" size={15} /></button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager {...pagerProps} />
        </div>
      </div>
    </>
  );
}

