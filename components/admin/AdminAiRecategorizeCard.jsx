'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/icons/Icon';
import { aiRecategorizeApi } from '@/lib/api/recategorizeApi';
import { messageFrom } from '@/lib/api/errors';
import { useAdminToast } from './AdminToastContext';

const STATUS_PILL = {
  queued: 'warn',
  processing: 'warn',
  completed: 'ok',
  completed_with_errors: 'warn',
  applied: 'ok',
  rolled_back: 'muted',
  cancelled: 'muted',
  failed: 'bad',
  pending: 'warn',
  approved: 'ok',
  rejected: 'bad',
  unchanged: 'muted',
};

const CONF_TIERS = [
  { key: 'all', label: 'All confidence', min: '', max: '' },
  { key: 'high', label: 'High (≥ 90%)', min: '0.9', max: '' },
  { key: 'medium', label: 'Medium (70–89%)', min: '0.7', max: '0.899' },
  { key: 'low', label: 'Low (< 70%)', min: '', max: '0.699' },
];

const fmtPct = (v) => `${Math.round((Number(v) || 0) * 100)}%`;
const fmtTime = (iso) => (iso ? String(iso).slice(0, 16).replace('T', ' ') : '—');
const confClass = (c) => (c >= 0.9 ? 'ok' : c >= 0.7 ? 'warn' : 'bad');

export function AdminAiRecategorizeCard() {
  const addToast = useAdminToast();
  const [loading, setLoading] = useState(true);
  const [runs, setRuns] = useState([]);
  const [categories, setCategories] = useState([]);
  const [defaults, setDefaults] = useState({});
  const [selectedRunId, setSelectedRunId] = useState(null);

  // Scan form
  const [scope, setScope] = useState('all');
  const [selectedCatIds, setSelectedCatIds] = useState([]);
  const [limitInput, setLimitInput] = useState('');
  const [useCascade, setUseCascade] = useState(true);
  const [starting, setStarting] = useState(false);

  // Matrix toggle
  const [showMatrix, setShowMatrix] = useState(false);

  // Suggestions
  const [suggestions, setSuggestions] = useState([]);
  const [sugMeta, setSugMeta] = useState({ current_page: 1, last_page: 1, total: 0, per_page: 25 });
  const [sugLoading, setSugLoading] = useState(false);
  const [sugStatus, setSugStatus] = useState('all');
  const [confTier, setConfTier] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  // Apply modal / controls
  const [applyMode, setApplyMode] = useState('confidence'); // 'confidence' | 'approved'
  const [minConfidence, setMinConfidence] = useState('0.90');
  const [recalcPrices, setRecalcPrices] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null); // 'apply' | 'rollback' | null
  const [acting, setActing] = useState(false);

  const selectedRun = useMemo(
    () => runs.find((r) => r.id === selectedRunId) || runs[0] || null,
    [runs, selectedRunId],
  );

  const isSelectedActive = selectedRun && (selectedRun.status === 'queued' || selectedRun.status === 'processing');

  const loadRuns = useCallback(async ({ preserveSelection = true } = {}) => {
    try {
      const res = await aiRecategorizeApi.listRuns();
      const data = res?.data ?? res ?? {};
      const nextRuns = Array.isArray(data.runs) ? data.runs : [];
      setRuns(nextRuns);
      setCategories(Array.isArray(data.categories) ? data.categories : []);
      if (data.defaults) setDefaults(data.defaults);
      if (!preserveSelection || !selectedRunId) {
        setSelectedRunId(nextRuns[0]?.id ?? null);
      } else if (nextRuns.length > 0 && !nextRuns.some((r) => r.id === selectedRunId)) {
        setSelectedRunId(nextRuns[0].id);
      }
    } catch (e) {
      addToast(messageFrom(e));
    } finally {
      setLoading(false);
    }
  }, [addToast, selectedRunId]);

  useEffect(() => {
    loadRuns({ preserveSelection: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadSuggestions = useCallback(async (runId, opts = {}) => {
    if (!runId) {
      setSuggestions([]);
      setSugMeta({ current_page: 1, last_page: 1, total: 0, per_page: 25 });
      return;
    }
    const tier = CONF_TIERS.find((t) => t.key === (opts.confTier ?? confTier)) || CONF_TIERS[0];
    setSugLoading(true);
    try {
      const res = await aiRecategorizeApi.listSuggestions(runId, {
        page: opts.page ?? page,
        per_page: 25,
        changed_only: (opts.status ?? sugStatus) === 'unchanged' ? 0 : 1,
        status: opts.status ?? sugStatus,
        min_confidence: tier.min || undefined,
        max_confidence: tier.max || undefined,
        search: (opts.search ?? searchQuery) || undefined,
      });
      const data = res?.data ?? res ?? {};
      setSuggestions(Array.isArray(data.items) ? data.items : []);
      setSugMeta(data.meta || { current_page: 1, last_page: 1, total: 0, per_page: 25 });
    } catch (e) {
      addToast(messageFrom(e));
    } finally {
      setSugLoading(false);
    }
  }, [addToast, confTier, page, searchQuery, sugStatus]);

  useEffect(() => {
    if (selectedRun?.id) {
      loadSuggestions(selectedRun.id);
    }
  }, [selectedRun?.id, sugStatus, confTier, searchQuery, page, loadSuggestions]);

  // Poll active run every 4 seconds
  const pollRef = useRef(null);
  useEffect(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (!isSelectedActive || !selectedRun?.id) return undefined;

    pollRef.current = setInterval(async () => {
      try {
        const res = await aiRecategorizeApi.getRun(selectedRun.id);
        const updated = res?.data ?? res;
        if (!updated?.id) return;
        setRuns((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        if (updated.status !== 'queued' && updated.status !== 'processing') {
          loadSuggestions(updated.id);
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 4000);

    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [isSelectedActive, selectedRun?.id, loadSuggestions]);

  const toggleCategory = (catId) => {
    setSelectedCatIds((prev) => (prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId]));
  };

  const handleStartScan = async () => {
    if (scope === 'categories' && selectedCatIds.length === 0) {
      addToast('Select at least one category to scan.');
      return;
    }
    setStarting(true);
    try {
      const parsedLimit = limitInput.trim() !== '' ? Number(limitInput) : null;
      const body = {
        scope,
        use_cascade: useCascade,
        batch_size: defaults.batch_size || 25,
        ...(scope === 'categories' ? { category_ids: selectedCatIds } : {}),
        ...(parsedLimit && parsedLimit > 0 ? { limit: parsedLimit } : {}),
      };
      const res = await aiRecategorizeApi.startRun(body);
      const created = res?.data ?? res;
      if (created?.id) {
        setRuns((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
        setSelectedRunId(created.id);
        setPage(1);
        setSuggestions([]);
      }
      addToast('Dry-run AI scan queued. Products will NOT change until you click Apply.');
    } catch (e) {
      addToast(messageFrom(e));
    } finally {
      setStarting(false);
    }
  };

  const handleCancel = async () => {
    if (!selectedRun?.id) return;
    setActing(true);
    try {
      const res = await aiRecategorizeApi.cancelRun(selectedRun.id);
      const updated = res?.data ?? res;
      setRuns((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      addToast('Scan cancelled.');
    } catch (e) {
      addToast(messageFrom(e));
    } finally {
      setActing(false);
    }
  };

  const handleReviewRow = async (suggestion, nextStatus) => {
    if (!selectedRun?.id) return;
    try {
      await aiRecategorizeApi.reviewSuggestion(selectedRun.id, suggestion.id, nextStatus);
      setSuggestions((prev) => prev.map((item) => (
        item.id === suggestion.id ? { ...item, status: nextStatus } : item
      )));
    } catch (e) {
      addToast(messageFrom(e));
    }
  };

  const handleBulkVisible = async (nextStatus) => {
    if (!selectedRun?.id) return;
    const ids = suggestions.filter((s) => s.status !== 'applied').map((s) => s.id);
    if (ids.length === 0) return;
    setActing(true);
    try {
      await aiRecategorizeApi.bulkReview(selectedRun.id, { status: nextStatus, suggestion_ids: ids });
      setSuggestions((prev) => prev.map((item) => (
        ids.includes(item.id) ? { ...item, status: nextStatus } : item
      )));
      addToast(`Marked ${ids.length} visible suggestion(s) as ${nextStatus}.`);
    } catch (e) {
      addToast(messageFrom(e));
    } finally {
      setActing(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!selectedRun?.id || !confirmAction) return;
    setActing(true);
    try {
      if (confirmAction === 'apply') {
        const res = await aiRecategorizeApi.applyRun(selectedRun.id, {
          approved_only: applyMode === 'approved',
          min_confidence: Number(minConfidence) || 0.9,
          recalculate_prices: recalcPrices,
        });
        const data = res?.data ?? res;
        if (data?.run) setRuns((prev) => prev.map((r) => (r.id === data.run.id ? data.run : r)));
        addToast(`Applied ${data?.applied_count ?? 0} category change(s).`);
        loadSuggestions(selectedRun.id);
      } else if (confirmAction === 'rollback') {
        const res = await aiRecategorizeApi.rollbackRun(selectedRun.id);
        const data = res?.data ?? res;
        if (data?.run) setRuns((prev) => prev.map((r) => (r.id === data.run.id ? data.run : r)));
        addToast(`Rolled back ${data?.restored_count ?? 0} product category change(s).`);
        loadSuggestions(selectedRun.id);
      }
      setConfirmAction(null);
    } catch (e) {
      addToast(messageFrom(e));
    } finally {
      setActing(false);
    }
  };

  const anyActiveRun = runs.some((r) => r.status === 'queued' || r.status === 'processing');
  const migrationMatrix = Array.isArray(selectedRun?.summary?.migration_matrix)
    ? selectedRun.summary.migration_matrix
    : [];

  return (
    <div className="panel" style={{ marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: 17 }}>AI Bulk Product Recategorization</h3>
            <span className="adm-pill ok">Owner-Only · catalog.ai_recategorize</span>
          </div>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
            Scan your catalog in dry-run mode using OpenRouter AI, review proposed category shifts, apply selectively, or roll back in one click.
          </p>
        </div>
        <button className="adm-btn ghost" onClick={() => loadRuns({ preserveSelection: true })} disabled={loading}>
          <Icon name="refresh" size={14} /> Refresh
        </button>
      </div>

      {/* Scan launcher */}
      <div style={{ border: '1px solid var(--border)', background: 'var(--surface-2)', borderRadius: 12, padding: 14, marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label className="adm-field" style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, minWidth: 180, margin: 0 }}>
            <span className="muted">Scan Scope</span>
            <select value={scope} onChange={(e) => setScope(e.target.value)} style={{ padding: '8px 10px', fontSize: 13 }}>
              <option value="all">All products</option>
              <option value="active">Active products only</option>
              <option value="draft">Draft products only</option>
              <option value="categories">Specific categories</option>
            </select>
          </label>
          <label className="adm-field" style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, width: 160, margin: 0 }}>
            <span className="muted">Max Products (optional)</span>
            <input
              type="number"
              min="1"
              max="50000"
              placeholder="All matching"
              value={limitInput}
              onChange={(e) => setLimitInput(e.target.value)}
              style={{ padding: '8px 10px', fontSize: 13 }}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, paddingBottom: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={useCascade}
              onChange={(e) => setUseCascade(e.target.checked)}
            />
            <span>2nd-pass AI verification (0.65–0.89)</span>
          </label>
          <button
            className="adm-btn primary"
            onClick={handleStartScan}
            disabled={starting || anyActiveRun}
            style={{ marginLeft: 'auto' }}
          >
            <Icon name="spark" size={14} /> {starting ? 'Queueing…' : anyActiveRun ? 'Scan Running…' : 'Start Dry-Run Scan'}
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

        {defaults.primary_model && (
          <div className="muted" style={{ fontSize: 11, marginTop: 10 }}>
            Pass 1 model: <b>{defaults.primary_model}</b>
            {useCascade && defaults.cascade_model ? <> · Pass 2 verify: <b>{defaults.cascade_model}</b></> : null}
            {' '}· Batch size: <b>{defaults.batch_size || 25}</b>
          </div>
        )}
      </div>

      {/* Run selector & progress */}
      {loading ? (
        <p className="muted" style={{ fontSize: 13 }}>Loading recategorization runs…</p>
      ) : runs.length === 0 ? (
        <div className="adm-note">No AI recategorization scans have been run yet. Launch a dry-run scan above to inspect your catalog.</div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
            <div className="adm-field" style={{ margin: 0, minWidth: 260 }}>
              <select
                value={selectedRun?.id || ''}
                onChange={(e) => { setSelectedRunId(Number(e.target.value)); setPage(1); }}
                style={{ padding: '8px 10px', fontSize: 13 }}
              >
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    Run #{r.id} · {r.status} · {r.processed_products}/{r.total_products} · {r.suggested_changes} moves ({fmtTime(r.created_at)})
                  </option>
                ))}
              </select>
            </div>
            {selectedRun && <span className={`adm-pill ${STATUS_PILL[selectedRun.status] || 'muted'}`}>{selectedRun.status}</span>}
            {isSelectedActive && (
              <button className="adm-btn ghost" onClick={handleCancel} disabled={acting}>
                Cancel Scan
              </button>
            )}
            {migrationMatrix.length > 0 && (
              <button className="adm-btn ghost" onClick={() => setShowMatrix((v) => !v)} style={{ marginLeft: 'auto' }}>
                {showMatrix ? 'Hide' : 'Show'} Migration Matrix ({migrationMatrix.length})
              </button>
            )}
          </div>

          {selectedRun && (
            <>
              {/* Progress bar */}
              <div style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                  <span className="muted">
                    Processed <b>{selectedRun.processed_products}</b> / <b>{selectedRun.total_products}</b> products
                    {selectedRun.failed_batches > 0 ? <span style={{ color: '#f87171' }}> · {selectedRun.failed_batches} failed batch(es)</span> : null}
                  </span>
                  <b>{selectedRun.progress_percent}%</b>
                </div>
                <div style={{ height: 8, background: 'var(--surface-3)', borderRadius: 99, overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${selectedRun.progress_percent}%`,
                      background: selectedRun.status === 'failed' ? 'var(--red)' : 'var(--primary)',
                      transition: 'width 0.3s ease',
                    }}
                  />
                </div>
              </div>

              {/* Confidence summary pills */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                <span className="adm-pill muted">Proposed Moves: <b>{selectedRun.suggested_changes}</b></span>
                <span className="adm-pill ok">High (≥ 90%): <b>{selectedRun.high_confidence_changes}</b></span>
                <span className="adm-pill warn">Medium (70–89%): <b>{selectedRun.medium_confidence_changes}</b></span>
                <span className="adm-pill bad">Low (&lt; 70%): <b>{selectedRun.low_confidence_changes}</b></span>
                <span className="adm-pill ok">Applied: <b>{selectedRun.applied_changes}</b></span>
              </div>

              {selectedRun.last_error && (
                <div className="adm-note" style={{ border: '1px solid var(--red)', marginBottom: 12 }}>
                  <b>Last batch error:</b> {selectedRun.last_error}
                </div>
              )}

              {/* Migration matrix */}
              {showMatrix && migrationMatrix.length > 0 && (
                <div className="adm-table-wrap" style={{ marginBottom: 14, maxHeight: 260, overflowY: 'auto' }}>
                  <table className="adm-table">
                    <thead><tr><th>From Category</th><th>→</th><th>To Category</th><th>Products</th></tr></thead>
                    <tbody>
                      {migrationMatrix.map((m, idx) => (
                        <tr key={`${m.old_category_id}-${m.new_category_id}-${idx}`}>
                          <td>{m.old_category_name}</td>
                          <td className="muted">→</td>
                          <td><b>{m.new_category_name}</b></td>
                          <td><span className="adm-pill warn">{m.count}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Apply / Rollback toolbar */}
              {!isSelectedActive && (
                <div style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 12,
                  alignItems: 'center',
                  border: '1px solid var(--border)',
                  background: 'var(--surface-2)',
                  borderRadius: 12,
                  padding: 12,
                  marginBottom: 14,
                }}>
                  <div className="adm-field" style={{ margin: 0, width: 230 }}>
                    <select value={applyMode} onChange={(e) => setApplyMode(e.target.value)} style={{ padding: '8px 10px', fontSize: 13 }}>
                      <option value="confidence">Approved + High confidence ≥</option>
                      <option value="approved">Explicitly Approved Only</option>
                    </select>
                  </div>
                  {applyMode === 'confidence' && (
                    <div className="adm-field" style={{ margin: 0, width: 88 }}>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="1"
                        value={minConfidence}
                        onChange={(e) => setMinConfidence(e.target.value)}
                        style={{ padding: '8px 10px', fontSize: 13 }}
                      />
                    </div>
                  )}
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                    <input type="checkbox" checked={recalcPrices} onChange={(e) => setRecalcPrices(e.target.checked)} />
                    <span>Recalculate prices (opt-in)</span>
                  </label>
                  <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                    <button
                      className="adm-btn primary"
                      disabled={acting || selectedRun.suggested_changes === 0 || selectedRun.status === 'failed'}
                      onClick={() => setConfirmAction('apply')}
                    >
                      Apply Changes
                    </button>
                    {selectedRun.applied_changes > 0 && (
                      <button
                        className="adm-btn danger"
                        disabled={acting}
                        onClick={() => setConfirmAction('rollback')}
                      >
                        Rollback ({selectedRun.applied_changes})
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Suggestion filters */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
                <form
                  onSubmit={(e) => { e.preventDefault(); setPage(1); setSearchQuery(searchInput.trim()); }}
                  style={{ display: 'flex', gap: 6 }}
                >
                  <div className="adm-field" style={{ margin: 0, width: 210 }}>
                    <input
                      placeholder="Search product, brand, SKU…"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      style={{ padding: '8px 10px', fontSize: 13 }}
                    />
                  </div>
                  <button className="adm-btn ghost sm" type="submit">Filter</button>
                </form>
                <div className="adm-field" style={{ margin: 0, width: 150 }}>
                  <select value={sugStatus} onChange={(e) => { setSugStatus(e.target.value); setPage(1); }} style={{ padding: '8px 10px', fontSize: 13 }}>
                    <option value="all">All changes</option>
                    <option value="pending">Pending</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                    <option value="applied">Applied</option>
                    <option value="rolled_back">Rolled back</option>
                    <option value="unchanged">Unchanged</option>
                  </select>
                </div>
                <div className="adm-field" style={{ margin: 0, width: 165 }}>
                  <select value={confTier} onChange={(e) => { setConfTier(e.target.value); setPage(1); }} style={{ padding: '8px 10px', fontSize: 13 }}>
                    {CONF_TIERS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                  </select>
                </div>
                <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                  <button className="adm-btn ghost" disabled={acting || suggestions.length === 0} onClick={() => handleBulkVisible('approved')}>
                    Approve visible
                  </button>
                  <button className="adm-btn ghost" disabled={acting || suggestions.length === 0} onClick={() => handleBulkVisible('rejected')}>
                    Reject visible
                  </button>
                </div>
              </div>

              {/* Suggestions table */}
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Current → Proposed</th>
                      <th>Conf.</th>
                      <th>Reason</th>
                      <th>Status</th>
                      <th>Review</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sugLoading ? (
                      <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 20 }}>Loading suggestions…</td></tr>
                    ) : suggestions.length === 0 ? (
                      <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 20 }}>No suggestions match your filters.</td></tr>
                    ) : suggestions.map((s) => (
                      <tr key={s.id}>
                        <td style={{ maxWidth: 230 }}>
                          <b style={{ display: 'block', fontSize: 13 }}>{s.product?.name || `Product #${s.product_id}`}</b>
                          <small className="muted">{s.product?.brand || s.product?.sku || `#${s.product_id}`} · {s.product?.status || ''}</small>
                        </td>
                        <td style={{ fontSize: 12 }}>
                          <div className="muted">{s.old_category?.name || 'None'} / {s.old_subcategory?.name || '—'}</div>
                          <div><b>→ {s.new_category?.name || 'None'} / {s.new_subcategory?.name || '—'}</b></div>
                        </td>
                        <td>
                          <span className={`adm-pill ${confClass(s.confidence)}`}>{fmtPct(s.confidence)}</span>
                          <small className="muted" style={{ display: 'block', marginTop: 2 }}>P{s.pass_number}</small>
                        </td>
                        <td style={{ maxWidth: 220, fontSize: 12 }} className="muted">{s.reason || '—'}</td>
                        <td><span className={`adm-pill ${STATUS_PILL[s.status] || 'muted'}`}>{s.status}</span></td>
                        <td>
                          {s.status !== 'applied' && s.has_change && (
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button
                                className={`adm-btn ${s.status === 'approved' ? 'primary' : 'ghost'}`}
                                style={{ padding: '4px 8px', fontSize: 11 }}
                                onClick={() => handleReviewRow(s, s.status === 'approved' ? 'pending' : 'approved')}
                              >
                                Approve
                              </button>
                              <button
                                className={`adm-btn ${s.status === 'rejected' ? 'primary' : 'ghost'}`}
                                style={{ padding: '4px 8px', fontSize: 11 }}
                                onClick={() => handleReviewRow(s, s.status === 'rejected' ? 'pending' : 'rejected')}
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {sugMeta.last_page > 1 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, fontSize: 12 }}>
                  <span className="muted">{sugMeta.total} total rows · Page {sugMeta.current_page} of {sugMeta.last_page}</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="adm-btn ghost" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</button>
                    <button className="adm-btn ghost" disabled={page >= sugMeta.last_page} onClick={() => setPage((p) => Math.min(sugMeta.last_page, p + 1))}>Next</button>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Confirm Apply / Rollback modal */}
      {confirmAction && selectedRun && (
        <div className="role-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget && !acting) setConfirmAction(null); }}>
          <div className="role-modal">
            <div className="role-modal-h">
              <div>
                <h3 style={{ fontSize: 18 }}>
                  {confirmAction === 'apply' ? 'Apply Category Changes' : 'Rollback Applied Changes'}
                </h3>
                <small className="muted">Run #{selectedRun.id}</small>
              </div>
              <button className="role-modal-x" onClick={() => setConfirmAction(null)} disabled={acting} aria-label="Close">
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="role-modal-b">
              {confirmAction === 'apply' ? (
                <p style={{ margin: 0, fontSize: 14 }}>
                  {applyMode === 'approved'
                    ? 'This will update all explicitly approved suggestions in this run on the live catalog and flush storefront caches.'
                    : `This will update all approved suggestions plus pending suggestions with confidence ≥ ${fmtPct(minConfidence)} on the live catalog and flush storefront caches.`}
                  {recalcPrices ? ' Supplier-linked pricing recalculation will also be queued.' : ' Product prices will not be recalculated.'}
                </p>
              ) : (
                <p style={{ margin: 0, fontSize: 14 }}>
                  This will restore the original category and subcategory for all <b>{selectedRun.applied_changes}</b> currently applied product(s) from Run #{selectedRun.id} and flush storefront caches.
                </p>
              )}
            </div>
            <div className="role-modal-f">
              <button className="adm-btn ghost" onClick={() => setConfirmAction(null)} disabled={acting}>Cancel</button>
              <button className="adm-btn primary" onClick={handleConfirmAction} disabled={acting}>
                {acting ? 'Working…' : confirmAction === 'apply' ? 'Confirm Apply' : 'Confirm Rollback'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
