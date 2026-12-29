'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/icons/Icon';
import { bulkUpdateQueueApi } from '@/lib/api/recategorizeApi';
import { messageFrom } from '@/lib/api/errors';
import { useAdminToast } from './AdminToastContext';

const fmtTime = (iso) => (iso ? String(iso).slice(0, 16).replace('T', ' ') : '—');

export function AdminBulkUpdateQueueCard() {
  const addToast = useAdminToast();
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState(null);

  const [scope, setScope] = useState('active');
  const [selectedCatIds, setSelectedCatIds] = useState([]);
  const [supplier, setSupplier] = useState('all');
  const [staleHours, setStaleHours] = useState('');
  const [showFailures, setShowFailures] = useState(false);

  const [confirmAction, setConfirmAction] = useState(null); // 'enqueue' | 'clear' | 'clear_all' | null
  const [acting, setActing] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const res = await bulkUpdateQueueApi.getStatus();
      setStatus(res?.data ?? res ?? null);
    } catch (e) {
      addToast(messageFrom(e));
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const counts = status?.counts || { pending: 0, delayed_pending: 0, processing: 0, completed: 0, failed: 0 };
  const activeWorkers = Array.isArray(status?.active_workers) ? status.active_workers : [];
  const supplierBreakdown = Array.isArray(status?.supplier_breakdown) ? status.supplier_breakdown : [];
  const recentFailures = Array.isArray(status?.recent_failures) ? status.recent_failures : [];
  const categories = Array.isArray(status?.categories) ? status.categories : [];
  const hasLiveWork = counts.pending > 0 || counts.processing > 0;

  const pollRef = useRef(null);
  useEffect(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (!hasLiveWork) return undefined;
    pollRef.current = setInterval(() => {
      loadStatus();
    }, 8000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [hasLiveWork, loadStatus]);

  const toggleCategory = (catId) => {
    setSelectedCatIds((prev) => (prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId]));
  };

  const handleConfirm = async () => {
    if (!confirmAction) return;
    if (confirmAction === 'enqueue' && scope === 'categories' && selectedCatIds.length === 0) {
      addToast('Select at least one category.');
      return;
    }
    setActing(true);
    try {
      if (confirmAction === 'enqueue') {
        const parsedStale = staleHours.trim() !== '' ? Number(staleHours) : null;
        const body = {
          scope,
          supplier,
          ...(scope === 'categories' ? { category_ids: selectedCatIds } : {}),
          ...(parsedStale && parsedStale > 0 ? { stale_only_hours: parsedStale } : {}),
        };
        const res = await bulkUpdateQueueApi.enqueueAll(body);
        const data = res?.data ?? res;
        addToast(`Queued ${data?.enqueued_count ?? 0} product(s) (${data?.already_queued_count ?? 0} already queued).`);
      } else if (confirmAction === 'clear' || confirmAction === 'clear_all') {
        const res = await bulkUpdateQueueApi.clearPending({ include_failed: confirmAction === 'clear_all' });
        const data = res?.data ?? res;
        addToast(`Cleared ${data?.deleted_count ?? 0} item(s) from the update queue.`);
      }
      setConfirmAction(null);
      await loadStatus();
    } catch (e) {
      addToast(messageFrom(e));
    } finally {
      setActing(false);
    }
  };

  const handleRetryFailed = async () => {
    setActing(true);
    try {
      const res = await bulkUpdateQueueApi.retryFailed();
      const data = res?.data ?? res;
      addToast(`Moved ${data?.reset_count ?? 0} failed item(s) back to pending.`);
      await loadStatus();
    } catch (e) {
      addToast(messageFrom(e));
    } finally {
      setActing(false);
    }
  };

  return (
    <div className="panel" style={{ marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: 17 }}>Bulk Product Update Queue (Extension Sync)</h3>
            <span className="adm-pill ok">Owner-Only · catalog.bulk_update_queue</span>
          </div>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
            Queue catalog products for connected browser extensions to refresh gradually with atomic per-worker locking (no double updates across multiple users).
          </p>
        </div>
        <button className="adm-btn ghost" onClick={loadStatus} disabled={loading}>
          <Icon name="refresh" size={14} /> Refresh
        </button>
      </div>

      {/* Live counters */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        <span className="adm-pill muted">Eligible Products: <b>{status?.eligible_products_total ?? '—'}</b></span>
        <span className="adm-pill warn">Pending: <b>{counts.pending}</b>{counts.delayed_pending > 0 ? ` (${counts.delayed_pending} cooling)` : ''}</span>
        <span className="adm-pill info">In Progress: <b>{counts.processing}</b></span>
        <span className="adm-pill ok">Completed: <b>{counts.completed}</b></span>
        <span className="adm-pill bad">Failed: <b>{counts.failed}</b></span>
      </div>

      {/* Active extension workers */}
      {activeWorkers.length > 0 && (
        <div className="adm-note" style={{ marginBottom: 12, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <span><b>Active Extension Workers ({activeWorkers.length}):</b></span>
          {activeWorkers.map((w) => (
            <span className="adm-pill info" key={`${w.worker_id}-${w.email || 'u'}`}>
              {w.email || w.username || 'user'} · {w.claimed_count} active
            </span>
          ))}
        </div>
      )}

      {/* Supplier breakdown */}
      {supplierBreakdown.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14, alignItems: 'center' }}>
          <span className="muted" style={{ fontSize: 12 }}>Remaining by supplier:</span>
          {supplierBreakdown.map((row) => (
            <span className="adm-pill muted" key={row.supplier}>
              {row.supplier}: <b>{row.count}</b>
            </span>
          ))}
        </div>
      )}

      {/* Enqueue controls */}
      <div style={{ border: '1px solid var(--border)', background: 'var(--surface-2)', borderRadius: 12, padding: 14, marginBottom: 12 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label className="adm-field" style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, minWidth: 180, margin: 0 }}>
            <span className="muted">Product Scope</span>
            <select value={scope} onChange={(e) => setScope(e.target.value)} style={{ padding: '8px 10px', fontSize: 13 }}>
              <option value="active">Active products only</option>
              <option value="all">All products (with URL)</option>
              <option value="draft">Draft products only</option>
              <option value="categories">Specific categories</option>
            </select>
          </label>
          <label className="adm-field" style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, minWidth: 160, margin: 0 }}>
            <span className="muted">Supplier Filter</span>
            <select value={supplier} onChange={(e) => setSupplier(e.target.value)} style={{ padding: '8px 10px', fontSize: 13 }}>
              <option value="all">All suppliers</option>
              <option value="amazon">Amazon</option>
              <option value="ebay">eBay</option>
              <option value="walmart">Walmart</option>
              <option value="macys">Macy&apos;s</option>
            </select>
          </label>
          <label className="adm-field" style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, width: 190, margin: 0 }}>
            <span className="muted">Skip synced within (hours)</span>
            <input
              type="number"
              min="1"
              max="8760"
              placeholder="Optional (e.g. 24)"
              value={staleHours}
              onChange={(e) => setStaleHours(e.target.value)}
              style={{ padding: '8px 10px', fontSize: 13 }}
            />
          </label>
          <button
            className="adm-btn primary"
            disabled={acting || loading}
            onClick={() => setConfirmAction('enqueue')}
            style={{ marginLeft: 'auto' }}
          >
            Queue All Matching Products
          </button>
        </div>

        {scope === 'categories' && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
            {categories.map((cat) => {
              const active = selectedCatIds.includes(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  className={`adm-pill ${active ? 'ok' : 'muted'}`}
                  style={{ cursor: 'pointer', border: 'none' }}
                  onClick={() => toggleCategory(cat.id)}
                >
                  {active ? '✓ ' : ''}{cat.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Secondary queue actions */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {counts.failed > 0 && (
          <button className="adm-btn ghost sm" disabled={acting} onClick={handleRetryFailed}>
            Retry Failed ({counts.failed})
          </button>
        )}
        {counts.pending > 0 && (
          <button className="adm-btn danger sm" disabled={acting} onClick={() => setConfirmAction('clear')}>
            Clear Pending ({counts.pending})
          </button>
        )}
        {recentFailures.length > 0 && (
          <button className="adm-btn ghost sm" onClick={() => setShowFailures((v) => !v)} style={{ marginLeft: 'auto' }}>
            {showFailures ? 'Hide' : 'Show'} Recent Failures ({recentFailures.length})
          </button>
        )}
      </div>

      {showFailures && recentFailures.length > 0 && (
        <div className="adm-table-wrap" style={{ marginTop: 12, maxHeight: 260, overflowY: 'auto' }}>
          <table className="adm-table">
            <thead>
              <tr><th>Product</th><th>Supplier</th><th>Error</th><th>Attempts</th><th>Updated</th></tr>
            </thead>
            <tbody>
              {recentFailures.map((f) => (
                <tr key={f.id}>
                  <td><b>{f.product_name || `#${f.product_id}`}</b></td>
                  <td>{f.supplier || '—'}</td>
                  <td className="muted" style={{ maxWidth: 280, fontSize: 12 }}>{f.error_message || '—'}</td>
                  <td>{f.attempts}</td>
                  <td className="muted" style={{ fontSize: 12 }}>{fmtTime(f.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {confirmAction && (
        <div className="role-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget && !acting) setConfirmAction(null); }}>
          <div className="role-modal">
            <div className="role-modal-h">
              <div>
                <h3 style={{ fontSize: 18 }}>
                  {confirmAction === 'enqueue' ? 'Queue All Matching Products' : 'Clear Pending Queue Items'}
                </h3>
                <small className="muted">Extension Update Queue</small>
              </div>
              <button className="role-modal-x" onClick={() => setConfirmAction(null)} disabled={acting} aria-label="Close">
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="role-modal-b">
              {confirmAction === 'enqueue' ? (
                <p style={{ margin: 0, fontSize: 14 }}>
                  This will add all matching products (scope: <b>{scope}</b>, supplier: <b>{supplier}</b>
                  {staleHours.trim() ? `, not synced within ${staleHours.trim()}h` : ''}) that are not already queued.
                  Connected extensions will pick them up gradually using their per-batch and hourly rate limits.
                </p>
              ) : (
                <p style={{ margin: 0, fontSize: 14 }}>
                  This will remove all <b>{counts.pending}</b> pending items from the extension update queue. Items currently in progress will finish normally.
                </p>
              )}
            </div>
            <div className="role-modal-f">
              <button className="adm-btn ghost" onClick={() => setConfirmAction(null)} disabled={acting}>Cancel</button>
              <button
                className={`adm-btn ${confirmAction === 'enqueue' ? 'primary' : 'danger'}`}
                onClick={handleConfirm}
                disabled={acting}
              >
                {acting ? 'Working…' : confirmAction === 'enqueue' ? 'Confirm Queue' : 'Confirm Clear'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
