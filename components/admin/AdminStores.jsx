'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/icons/Icon';
import { Kpi } from '@/components/charts/Charts';
import { adminCelebrityStoresApi, adminMicrostoresApi } from '@/lib/api/endpoints';
import { apiFetch } from '@/lib/api/client';
import { messageFrom } from '@/lib/api/errors';
import { useStore } from '@/components/store/StoreProvider';
import { hasPermission } from '@/lib/auth/permissions';
import { useAdminToast } from './AdminToastContext';
import { AdmHead, Pager, usePager } from './AdminShared';

const asList = (res) => (Array.isArray(res) ? res : res?.items || res?.data || []);

function SocialReview({ store, canManage, busy, onClose, onDecision }) {
  const dialog = useRef(null);
  const [confirmed, setConfirmed] = useState(false);
  const [notes, setNotes] = useState('');
  const handles = store.social_handles || [];

  useEffect(() => { dialog.current.showModal(); }, []);

  return (
    <dialog ref={dialog} className="adm-modal" aria-labelledby="social-review-title"
      style={{ margin: 0, padding: 0, color: 'inherit' }}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <div className="adm-drawer-h">
        <h3 id="social-review-title">Review {store.name}</h3>
        <button type="button" className="adm-icon-btn" aria-label="Close review" disabled={busy} onClick={onClose}><Icon name="close" size={18} /></button>
      </div>
      <div className="adm-drawer-body" style={{ overflowY: 'auto' }}>
        <p style={{ marginBottom: 8 }}>
          <b>Owner phone:</b>{' '}
          {(store.owner_phone || store.user?.profile?.phone)
            ? <a href={`tel:${store.owner_phone || store.user?.profile?.phone}`} style={{ textDecoration: 'underline' }}>{store.owner_phone || store.user?.profile?.phone}</a>
            : <span className="muted">Not provided yet</span>}
        </p>
        <p><b>Estimated total followers</b> {store.estimated_followers == null ? 'Unavailable' : Number(store.estimated_followers).toLocaleString('en-NG')}</p>
        {handles.length > 0 ? (
          <ul style={{ marginBlock: 12, paddingLeft: 20 }}>
            {handles.map(({ platform, handle }, index) => (
              <li key={index} style={{ marginBottom: 6, overflowWrap: 'anywhere' }}>
                <b>{platform}</b>{' '}
                {/^(https?:)\/\//i.test(handle)
                  ? <a href={handle} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline' }}>{handle}</a>
                  : handle}
              </li>
            ))}
          </ul>
        ) : <p className="muted">No social profiles were submitted with this application.</p>}
        {canManage && store.moderation_status !== 'approved' && handles.length > 0 && (
          <label className="check" style={{ marginTop: 14 }}>
            <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
            <span className="cbox" aria-hidden="true"><Icon name="check" size={12} stroke={3} /></span>
            I reviewed the social profiles and estimated follower count.
          </label>
        )}
        {canManage && store.moderation_status !== 'approved' && (
          <label className="adm-field" style={{ marginTop: 14 }}>
            <span>Notes for the applicant (optional)</span>
            <textarea maxLength={1000} rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} />
          </label>
        )}
      </div>
      {canManage && store.moderation_status !== 'approved' && (
        <div className="adm-drawer-foot">
          <button type="button" className="adm-btn ghost" disabled={busy} onClick={() => onDecision('rejected', notes)}>Reject</button>
          <button type="button" className="adm-btn primary" disabled={busy || (handles.length > 0 && !confirmed)} onClick={() => onDecision('approved', notes, confirmed)}>Approve store</button>
        </div>
      )}
    </dialog>
  );
}

function RecordPayoutModal({ store, celebrity, busy, onClose, onSubmit }) {
  const dialog = useRef(null);
  const available = Number(store?.available_balance ?? 0);
  const [amount, setAmount] = useState(available > 0 ? String(available) : '');
  const [payoutRef, setPayoutRef] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => { dialog.current?.showModal(); }, []);

  const handleSubmit = (event) => {
    event.preventDefault();
    onSubmit({
      amount: Number(amount),
      payout_reference: payoutRef.trim(),
      bank_name: bankName.trim() || undefined,
      account_number: accountNumber.trim() || undefined,
      account_name: accountName.trim() || undefined,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <dialog ref={dialog} className="adm-modal" aria-labelledby="record-payout-title"
      style={{ margin: 0, padding: 0, color: 'inherit' }}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <form onSubmit={handleSubmit}>
        <div className="adm-drawer-h">
          <h3 id="record-payout-title">Mark payout paid — {store.name}</h3>
          <button type="button" className="adm-icon-btn" aria-label="Close" disabled={busy} onClick={onClose}><Icon name="close" size={18} /></button>
        </div>
        <div className="adm-drawer-body" style={{ overflowY: 'auto' }}>
          <p className="muted" style={{ fontSize: 13.5, marginBottom: 12 }}>
            Available balance: <b>₦{available.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b>
            {(store.owner_phone || store.user?.profile?.phone) && <> · Phone: <b>{store.owner_phone || store.user?.profile?.phone}</b></>}
          </p>
          <label className="adm-field">
            <span>Amount paid (NGN)</span>
            <input type="number" min="100" max={available > 0 ? available : undefined} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label className="adm-field">
            <span>Bank transfer reference</span>
            <input maxLength={100} required placeholder="e.g. NIP-20270115-001" value={payoutRef} onChange={(e) => setPayoutRef(e.target.value)} />
          </label>
          <div className="adm-field-row">
            <label className="adm-field"><span>Bank name (optional)</span><input maxLength={120} value={bankName} onChange={(e) => setBankName(e.target.value)} /></label>
            <label className="adm-field"><span>Account number (optional)</span><input maxLength={40} inputMode="numeric" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} /></label>
          </div>
          <label className="adm-field"><span>Account name (optional)</span><input maxLength={150} value={accountName} onChange={(e) => setAccountName(e.target.value)} /></label>
          <label className="adm-field"><span>Notes (optional)</span><textarea maxLength={500} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        </div>
        <div className="adm-drawer-foot">
          <button type="button" className="adm-btn ghost" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className="adm-btn primary" disabled={busy || available < 100}>{busy ? 'Saving…' : 'Mark as paid'}</button>
        </div>
      </form>
    </dialog>
  );
}

function WithdrawalQueue({ api }) {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [result, setResult] = useState(null);
  const [decision, setDecision] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const load = useCallback(async () => {
    setError('');
    setResult(null);
    try { setResult(await api.withdrawals({ page, status, per_page: 20 })); }
    catch (error) { setError(messageFrom(error)); }
  }, [api, page, status]);
  useEffect(() => { load(); }, [load]);
  const submit = async (event) => {
    event.preventDefault();
    if (saving || !decision) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setSaving(true);
    setError('');
    try {
      await api.updateWithdrawal(decision.id, { status: decision.status, ...fields });
      setDecision(null);
      if (page === 1) await load();
      else setPage(1);
    } catch (error) { setError(messageFrom(error)); }
    finally { setSaving(false); }
  };
  return <section className="panel">
    <div className="panel-h"><h3>Withdrawal requests</h3>
      <select aria-label="Withdrawal status" className="input" value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }}>
        <option value="">All statuses</option>
        {['pending', 'approved', 'rejected', 'paid'].map((item) => <option key={item} value={item}>{item}</option>)}
      </select>
    </div>
    {error && <p role="alert">{error} {!decision && <button className="link-btn" onClick={load}>Retry</button>}</p>}
    {!result && !error && <p role="status">Loading withdrawal requests...</p>}
    {result && <div className="adm-table-wrap"><table className="adm-table">
      <thead><tr><th>Store</th><th>Request</th><th>Amount</th><th>Bank details</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>{result.items.length ? result.items.map((item) => <tr key={item.id}>
        <td>{item.microstore?.name}</td><td>{item.reference}</td>
        <td>{Number(item.amount).toLocaleString('en-NG', { style: 'currency', currency: item.currency || 'NGN' })}</td>
        <td>{item.payout_details?.bank_name}<br />{item.payout_details?.account_number}<br />{item.payout_details?.account_name}</td>
        <td>{item.status}{item.payout_reference && <><br />{item.payout_reference}</>}</td>
        <td>{item.status === 'pending' && <button className="adm-btn ghost" onClick={() => setDecision({ ...item, status: 'approved' })}>Approve</button>}
          {item.status === 'approved' && <button className="adm-btn ghost" onClick={() => setDecision({ ...item, status: 'paid' })}>Mark paid</button>}
          {['pending', 'approved'].includes(item.status) && <button className="adm-btn ghost" onClick={() => setDecision({ ...item, status: 'rejected' })}>Reject</button>}</td>
      </tr>) : <tr><td colSpan={6}>No withdrawal requests found.</td></tr>}</tbody>
    </table></div>}
    {result && <Pager page={page} pages={result.pagination.last_page} total={result.pagination.total} perPage={20} onPage={setPage} />}
    {decision && <form className="panel" key={decision.id + decision.status} onSubmit={submit}>
      <h4>Confirm {decision.status} for {decision.reference}</h4>
      {decision.status === 'paid' && <label className="adm-field">Bank transfer reference<input name="payout_reference" maxLength={100} required /></label>}
      {decision.status === 'rejected' && <label className="adm-field">Rejection reason<textarea name="reason" maxLength={500} required /></label>}
      <button type="button" className="adm-btn ghost" disabled={saving} onClick={() => setDecision(null)}>Cancel</button>
      <button type="submit" className="adm-btn primary" disabled={saving}>{saving ? 'Saving...' : 'Confirm'}</button>
    </form>}
  </section>;
}

function StoreConsole({ celebrity = false }) {
  const { user } = useStore();
  const api = celebrity ? adminCelebrityStoresApi : adminMicrostoresApi;
  const canManage = hasPermission(user, celebrity ? 'celebrity_stores.manage' : 'microstores.manage');
  const addToast = useAdminToast();

  const [stores, setStores] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [pagination, setPagination] = useState({ current_page: 1, last_page: 1, total: 0 });
  const [summary, setSummary] = useState(null);
  const [review, setReview] = useState(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [payoutStore, setPayoutStore] = useState(null);
  const [payoutBusy, setPayoutBusy] = useState(false);
  const [showWithdrawals, setShowWithdrawals] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(q.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    try {
      const params = { page, per_page: perPage };
      if (debouncedQ) params.search = debouncedQ;
      if (statusFilter === 'featured') params.featured = 1;
      else if (statusFilter !== 'all') params.moderation_status = statusFilter;

      const res = await api.list(params);
      const list = asList(res);
      setStores(list);
      const pg = res?.pagination || {};
      const total = Number(pg.total ?? list.length) || 0;
      setPagination({
        current_page: Math.max(1, Number(pg.current_page ?? page) || 1),
        last_page: Math.max(1, Number(pg.last_page ?? Math.ceil(total / perPage)) || 1),
        total,
      });
      if (res?.summary) setSummary(res.summary);
    } catch (err) {
      addToast(messageFrom(err));
    } finally {
      setLoaded(true);
    }
  }, [addToast, api, page, perPage, debouncedQ, statusFilter]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const shown = stores;
  const pagerProps = {
    page: pagination.current_page,
    pages: pagination.last_page,
    total: pagination.total,
    perPage,
    onPage: setPage,
    onPerPage: (n) => { setPerPage(n); setPage(1); },
  };

  const moderate = async (store, moderation_status, notes, confirmed) => {
    try {
      await api.moderate(store.id, {
        moderation_status,
        moderation_notes: notes?.trim() || undefined,
        social_review_confirmed: confirmed || undefined,
      });
      setReview(null);
      addToast(`${store.name} marked as ${moderation_status}`);
      await load();
    } catch (err) {
      addToast(messageFrom(err));
    }
  };

  const submitReview = async (status, notes, confirmed) => {
    setReviewBusy(true);
    try { await moderate(review, status, notes, confirmed); }
    finally { setReviewBusy(false); }
  };

  const submitPayout = async (payload) => {
    if (!payoutStore) return;
    setPayoutBusy(true);
    try {
      const base = celebrity ? '/admin/celebrity-stores' : '/admin/microstores';
      await apiFetch(`${base}/${payoutStore.id}/payouts`, { method: 'POST', body: payload });
      addToast(`Payout marked as paid for ${payoutStore.name}`);
      setPayoutStore(null);
      await load();
    } catch (err) {
      addToast(messageFrom(err));
    } finally {
      setPayoutBusy(false);
    }
  };

  const toggleFeature = async (store) => {
    try {
      await api.toggleFeatured(store.id, { is_featured: !store.is_featured });
      addToast(store.is_featured ? `${store.name} unfeatured` : `${store.name} featured`);
      await load();
    } catch (err) {
      addToast(messageFrom(err));
    }
  };

  const totalCount = summary?.total ?? pagination.total;
  const activeCount = summary?.active ?? stores.filter((s) => s.status === 'active' && s.moderation_status === 'approved').length;
  const pendingCount = summary?.pending ?? stores.filter((s) => s.moderation_status === 'pending' || s.moderation_status === 'pending_review').length;
  const featuredCount = summary?.featured ?? stores.filter((s) => Boolean(s.is_featured)).length;

  return (
    <>
      <AdmHead
        title={celebrity ? "Celebrity Stores" : "MicroStores"}
        sub="Moderate creator storefronts, featured placements, and store status."
      >
        {canManage && <button className="adm-btn ghost" onClick={() => setShowWithdrawals((visible) => !visible)}>{showWithdrawals ? 'Hide payout history' : 'Payout history'}</button>}
        <button className="adm-btn ghost" onClick={load}><Icon name="refresh" size={14} /> Refresh</button>
      </AdmHead>

      {canManage && showWithdrawals && <WithdrawalQueue api={api} />}
      <div className="kpi-grid">
        <Kpi ic="store" tint="#0438B6" label="Total stores" val={loaded ? totalCount : '—'} delta="" up />
        <Kpi ic="check" tint="#1F8A5B" label="Approved / Active" val={loaded ? activeCount : '—'} delta="" up />
        <Kpi ic="clock" tint="#F5A623" label="Pending review" val={loaded ? pendingCount : '—'} delta="" />
        <Kpi ic="star" tint="#7A5AE0" label="Featured" val={loaded ? featuredCount : '—'} delta="" up />
      </div>

      <div className="adm-filters">
        <div className="adm-mini-search">
          <Icon name="search" size={16} className="muted" />
          <input placeholder="Search store name, slug, owner…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {['all', 'approved', 'pending', 'rejected', 'suspended', 'featured'].map((st) => (
          <button key={st} className={'adm-chip' + (statusFilter === st ? ' on' : '')} onClick={() => { setStatusFilter(st); setPage(1); }} style={{ textTransform: 'capitalize' }}>
            {st}
          </button>
        ))}
      </div>

      <div className="panel" style={{ padding: 0 }}>
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>Store</th>
                <th>Owner</th>
                <th>Balance</th>
                <th>Moderation</th>
                <th>Featured</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {!loaded ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td>
                      <div className="adm-skel" style={{ width: 140, height: 13, marginBottom: 6 }} />
                      <div className="adm-skel" style={{ width: 90, height: 10 }} />
                    </td>
                    <td><div className="adm-skel" style={{ width: 120, height: 13 }} /></td>
                    <td><div className="adm-skel" style={{ width: 80, height: 13 }} /></td>
                    <td><div className="adm-skel" style={{ width: 80, height: 20, borderRadius: 99 }} /></td>
                    <td><div className="adm-skel" style={{ width: 40, height: 20, borderRadius: 99 }} /></td>
                    <td><div className="adm-skel" style={{ width: 60, height: 24, borderRadius: 8, marginLeft: 'auto' }} /></td>
                  </tr>
                ))
              ) : shown.length === 0 ? (
                <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 28 }}>No stores match your filters.</td></tr>
              ) : shown.map((s) => {
                const mod = String(s.moderation_status || s.status || 'pending').toLowerCase();
                const avail = Number(s.available_balance ?? 0);
                return (
                  <tr key={s.id}>
                    <td>
                      <b>{s.name}</b>
                      <small className="muted" style={{ display: 'block' }}>/{s.slug}</small>
                    </td>
                    <td>
                      <div>{s.user?.username || s.user?.email || `User #${s.user_id}`}</div>
                      {s.user?.email && <small className="muted" style={{ display: 'block' }}>{s.user.email}</small>}
                      {(s.owner_phone || s.user?.profile?.phone)
                        ? <small className="muted" style={{ display: 'block' }}>{s.owner_phone || s.user?.profile?.phone}</small>
                        : <small className="muted" style={{ display: 'block', fontStyle: 'italic' }}>No phone yet</small>}
                    </td>
                    <td>
                      <b>₦{avail.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b>
                      {Number(s.withdrawn_total ?? 0) > 0 && <small className="muted" style={{ display: 'block' }}>Paid: ₦{Number(s.withdrawn_total).toLocaleString('en-NG')}</small>}
                    </td>
                    <td>
                      <span className={'adm-pill ' + (mod === 'approved' || mod === 'active' ? 'ok' : mod === 'suspended' || mod === 'rejected' ? 'bad' : 'warn')} style={{ textTransform: 'capitalize' }}>
                        {mod.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td>
                      <span className={'adm-pill ' + (s.is_featured ? 'info' : 'muted')}>
                        {s.is_featured ? 'Featured' : 'Standard'}
                      </span>
                    </td>
                    <td>
                      <div className="adm-rowact">
                        {canManage && avail >= 100 && (
                          <button type="button" className="adm-btn primary" style={{ width: 'auto', paddingInline: 8 }} onClick={() => setPayoutStore(s)}>Mark paid</button>
                        )}
                        <button type="button" className="adm-btn ghost" style={{ width: 'auto', paddingInline: 8 }} onClick={() => setReview(s)}>Review</button>
                        {canManage && (
                          <>
                            <button title={s.is_featured ? 'Unfeature' : 'Feature'} onClick={() => toggleFeature(s)}><Icon name="star" size={15} /></button>
                            <button className="del" title="Suspend" onClick={() => moderate(s, 'suspended')}><Icon name="close" size={15} /></button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Pager {...pagerProps} />
        </div>
      </div>
      {review && <SocialReview key={review.id} store={review} canManage={canManage} busy={reviewBusy} onClose={() => setReview(null)} onDecision={submitReview} />}
      {payoutStore && <RecordPayoutModal key={payoutStore.id} store={payoutStore} celebrity={celebrity} busy={payoutBusy} onClose={() => setPayoutStore(null)} onSubmit={submitPayout} />}
    </>
  );
}

export function AdminMicrostores() {
  return <StoreConsole />;
}

export function AdminCelebrityStores() {
  return <StoreConsole celebrity />;
}
