'use client';
/* LIMITRA, Account, Wishlist, Order Tracking, Help — ported from legacy/pages-account.jsx */
import '@/styles/spin.css';
import { usePageCopy } from '@/lib/usePageCopy';
import { useState, useEffect, useRef } from 'react';
import { DEFAULT_FAQS, HELP_FAQ_SLUG, parseHelpFaq } from '@/lib/helpFaq';
import { Icon } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';
import { SocialMark } from '@/components/ui/SocialMark';
import { Breadcrumbs, EmptyState, ProductCard, Skel, SkeletonLines, ProductGridSkeleton } from '@/components/ui/Shared';
import { Modal, AddressForm, CardBrandMark, Field } from '@/components/forms/Shared';
import { naira, byId } from '@/lib/data';
import {
  authApi, profileApi, ordersApi, favoritesApi, sharedWishlistsApi, supportTicketsApi,
  privacyApi, walletApi, returnsApi, notificationsApi, userPreferencesApi, referralsApi, supportAttachmentsApi, contentApi,
} from '@/lib/api/endpoints';
import { apiFetch } from '@/lib/api/client';
import { messageFrom } from '@/lib/api/errors';
import { isPaid, paymentFailed, paymentRedirect, startOrderPayment } from '@/lib/orderPayment';
import { usePaymentSocket } from '@/lib/usePaymentSocket';

// GET /orders and /orders/{id} have no documented response shape (generic
// SuccessResponse) — every field below is read defensively under several
// plausible names. Only the `status` enum is confirmed by the spec itself:
// pending_payment, confirmed, processing, shipped, in_transit, delivered,
// cancelled.
const STATUS_LABEL = {
  pending_payment: 'Pending payment', confirmed: 'Confirmed', processing: 'Processing',
  shipped: 'Shipped', in_transit: 'In transit', delivered: 'Delivered', cancelled: 'Cancelled',
};
const STATUS_TINT = {
  pending_payment: 'warn', confirmed: 'info', processing: 'warn',
  shipped: 'info', in_transit: 'info', delivered: 'ok', cancelled: 'bad',
};

function normalizeOrder(o) {
  const items = o.items ?? o.order_items ?? o.line_items;
  const itemCount = o.items_count ?? o.item_count
    ?? (Array.isArray(items) ? items.reduce((s, it) => s + Number(it.quantity ?? it.qty ?? 1), 0) : null)
    ?? 0;
  const status = String(o.status ?? 'pending_payment').toLowerCase();
  return {
    id: o.id ?? o.order_id ?? o.order_number,
    number: o.number ?? o.order_number ?? o.id,
    status,
    date: o.created_at ?? o.date ?? o.placed_at,
    itemCount,
    total: Number(o.order_total ?? (Number(o.total ?? o.total_amount ?? o.grand_total ?? o.amount ?? 0) + Number(o.credit_total ?? 0))),
    raw: o,
  };
}

// Shared by Dashboard, Orders and TrackingPage — each fetches independently
// since they need different filters, not shared state.
function useOrders(params = {}) {
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  const key = JSON.stringify(params);
  useEffect(() => {
    let cancelled = false;
    ordersApi.list(JSON.parse(key)).then((res) => {
      const list = Array.isArray(res) ? res : res?.items ?? [];
      if (!cancelled) setResult({ key, revision, orders: list.map(normalizeOrder), pagination: res?.pagination });
    }).catch((error) => {
      if (!cancelled) setResult({ key, revision, orders: [], error: messageFrom(error) });
    });
    return () => { cancelled = true; };
  }, [key, revision]);
  const current = result?.key === key && result.revision === revision ? result : null;
  return { orders: current?.orders ?? [], loaded: Boolean(current), pagination: current?.pagination,
    error: current?.error, reload: () => setRevision(value => value + 1) };
}

function displayName(user) {
  if (!user) return '';
  return [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username || user.email || '';
}
function initialsFor(user) {
  const name = displayName(user);
  if (!name) return '?';
  return name.split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();
}

const ACCT_TABS = [
  ['dashboard', 'Dashboard', 'grid'],
  ['orders', 'My orders', 'package'],
  ['returns', 'Returns', 'refresh'],
  ['tracking', 'Track order', 'truck'],
  ['wallet', 'Wallet & deposits', 'dollar'],
  ['notifications', 'Notifications', 'bell'],
  ['support', 'Support tickets', 'headset'],
  ['wishlist', 'Wishlist', 'heart'],
  ['referrals', 'Refer & earn', 'spark'],
  ['rewards', 'My rewards', 'gift'],
  ['addresses', 'Addresses', 'location'],
  ['payments', 'Payment methods', 'card'],
  ['security', 'Security & sessions', 'lock'],
  ['profile', 'Profile settings', 'user'],
];

function AccountShell({ active, children }) {
  const { go, user, isAuthenticated, authLoading, logout } = useStore();
  const [navOpen, setNavOpen] = useState(false);
  const activeTab = ACCT_TABS.find(t => t[0] === active);

  if (authLoading) return null;

  if (!isAuthenticated) {
    return (
      <div className="page page-fade"><div className="wrap">
        <Breadcrumbs items={[{ label: 'Home', to: ['home'] }, { label: 'My account' }]} />
        <EmptyState icon="user" title="Sign in to view your account" body="Your orders, addresses, wishlist and settings live here once you're signed in." action="Sign in" onAction={() => go('auth', 'signin')} />
      </div></div>
    );
  }

  const signOut = async () => { await logout(); go('auth', 'signin'); };

  return (
    <div className="page page-fade"><div className="wrap">
      <Breadcrumbs items={[{ label: 'Home', to: ['home'] }, { label: 'My account' }]} />
      <div className="acct-layout">
        <aside className={'acct-side' + (navOpen ? ' nav-open' : '')}>
          <div className="acct-user">
            <span className="acct-avatar">{initialsFor(user)}</span>
            <div><b>{displayName(user)}</b><small className="muted">@{user.username || user.email}</small></div>
          </div>
          <button type="button" className="acct-nav-toggle" onClick={() => setNavOpen(o => !o)} aria-expanded={navOpen}>
            <span><Icon name={activeTab ? activeTab[2] : 'grid'} size={18} /> {activeTab ? activeTab[1] : 'Menu'}</span>
            <Icon name="chevdown" size={18} />
          </button>
          <nav className="acct-nav">
            {ACCT_TABS.map(([key, label, ic]) => (
              <button key={key} className={'acct-link' + (active === key ? ' on' : '')} onClick={() => { setNavOpen(false); go(key === 'tracking' ? 'tracking' : key === 'wishlist' ? 'wishlist' : 'account', key === 'dashboard' || key === 'wishlist' || key === 'tracking' ? undefined : key); }}>
                <Icon name={ic} size={18} /> {label}
              </button>
            ))}
            <button className="acct-link signout" onClick={signOut}><Icon name="lock" size={18} /> Sign out</button>
          </nav>
        </aside>
        <div className="acct-main">{children}</div>
      </div>
    </div></div>
  );
}

function StatusPill({ status }) {
  return <span className={'status-pill ' + (STATUS_TINT[status] || 'info')}>{STATUS_LABEL[status] || status}</span>;
}

function fmtDate(d) {
  if (!d) return '';
  const dt = new Date(d);
  return isNaN(dt) ? String(d) : dt.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });
}

function Dashboard() {
  const { go, wish, walletBalance, user } = useStore();
  const { orders, loaded, reload } = useOrders();
  const stats = [
    ['package', 'Total orders', orders.length, 'orders'],
    ['truck', 'In transit', orders.filter(o => o.status === 'in_transit' || o.status === 'shipped').length, 'orders'],
    ['heart', 'Wishlist', wish.length, 'wishlist'],
    ['limcash', 'Lim Cash', naira(walletBalance), 'referrals'],
  ];
  const firstName = (displayName(user).split(' ')[0]) || 'there';
  const recent = orders.slice(0, 3);
  return (
    <>
      <div className="acct-welcome">
        <div><h1 style={{ fontSize: 26 }}>Welcome back, {firstName} 👋</h1><p className="muted">Here’s what’s happening with your account.</p></div>
      </div>
      <div className="stat-grid">
        {stats.map(([ic, label, val, route]) => (
          <button key={label} className="stat-card" onClick={() => route && go(route === 'orders' ? 'orders' : route)}>
            <span className="stat-ic">{ic === 'limcash' ? <img src="/assets/limcash.png" alt="Lim Cash" className="limcash-ic" /> : <Icon name={ic} size={20} />}</span>
            <span className="stat-val">{val}</span>
            <span className="stat-lbl">{label}</span>
          </button>
        ))}
      </div>

      <div className="acct-panel">
        <div className="row between" style={{ marginBottom: 16 }}><h3>Recent orders</h3><button className="link-btn" onClick={() => go('orders')}>View all</button></div>
        {!loaded ? <OrderRowSkeleton count={3} /> : recent.length === 0
          ? <p className="muted" style={{ fontSize: 14 }}>No orders yet.</p>
          : <OrderList orders={recent} onChange={reload} />}
      </div>
    </>
  );
}

const RETURN_REASONS = { damaged: 'Damaged', defective: 'Defective', wrong_item: 'Wrong item', not_as_described: 'Not as described', missing_parts: 'Missing parts', other: 'Other' };
const DEFAULT_RETURN_RESOLUTIONS = ['refund', 'store_credit', 'replacement'];

function optionLabel(value) {
  const text = value.replaceAll('_', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function ReturnModal({ order, saving, onClose, onSave }) {
  const { publicSettings } = useStore();
  const resolutions = publicSettings?.returns?.['returns.allowed_resolutions'] ?? DEFAULT_RETURN_RESOLUTIONS;
  const items = Array.isArray(order.raw.items) ? order.raw.items.filter(item => item.id && item.quantity > 0) : [];
  const [selection, setSelection] = useState({});
  const [resolution, setResolution] = useState('');
  const [notes, setNotes] = useState('');
  const selected = items.filter(item => selection[item.id]?.selected);
  const resolved = resolutions.includes(resolution) ? resolution : resolutions[0];
  const update = (item, change) => setSelection(prev => ({ ...prev, [item.id]: { quantity: '1', reason: 'damaged', ...prev[item.id], ...change } }));
  const submit = (event) => {
    event.preventDefault();
    if (!selected.length || !resolved || saving) return;
    onSave({ resolution: resolved, notes: notes.trim() || undefined, items: selected.map(item => ({
      order_item_id: item.id, quantity: Number(selection[item.id].quantity), reason: selection[item.id].reason,
    })) });
  };
  return (
    <Modal title={"Request a return · " + order.number} sub="Select the items you want to return." onClose={onClose}>
      <form onSubmit={submit}>
        {items.map(item => {
          const choice = selection[item.id];
          return (
            <fieldset key={item.id} style={{ marginBottom: 12 }} disabled={saving}>
              <label><input type="checkbox" checked={!!choice?.selected} onChange={e => update(item, { selected: e.target.checked })} /> {item.name}</label>
              {choice?.selected && <>
                <label className="adm-field"><span>Quantity</span><input type="number" min="1" max={item.quantity} required value={choice.quantity} onChange={e => update(item, { quantity: e.target.value })} /></label>
                <label className="adm-field"><span>Reason</span><select value={choice.reason} onChange={e => update(item, { reason: e.target.value })}>
                  {Object.entries(RETURN_REASONS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select></label>
              </>}
            </fieldset>
          );
        })}
        <label className="adm-field"><span>Preferred resolution</span><select value={resolved ?? ""} onChange={e => setResolution(e.target.value)}>
          {resolutions.map(value => <option key={value} value={value}>{optionLabel(value)}</option>)}
        </select></label>
        <label className="adm-field"><span>Details (optional)</span><textarea rows="3" maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)} /></label>
        <div className="modal-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="btn btn-primary" disabled={saving || !selected.length || !resolved}>{saving ? "Submitting…" : "Submit request"}</button>
        </div>
      </form>
    </Modal>
  );
}

/* Shimmer rows matching .order-list/.order-row's shape (or-main: id+meta line,
   or-meta: right-aligned line) — reused for orders, tickets and returns, which
   all render that same row layout. */
function OrderRowSkeleton({ count = 3 }) {
  return (
    <div className="order-list">
      {Array.from({ length: count }).map((_, i) => (
        <div className="order-row" key={i}>
          <div className="or-main">
            <Skel width={120} height={14} style={{ marginBottom: 8 }} />
            <Skel width={`${55 + (i % 3) * 10}%`} height={12} />
          </div>
          <div className="or-meta"><Skel width={70} height={13} style={{ marginLeft: 'auto' }} /></div>
        </div>
      ))}
    </div>
  );
}

function OrderList({ orders, onChange }) {
  const { go, toast, refreshCart } = useStore();
  const [returning, setReturning] = useState(null); // order object or null
  const [saving, setSaving] = useState(false);
  const [paying, setPaying] = useState(null);
  const resumePayment = async (order) => {
    setPaying(order.id);
    try {
      const latest = await ordersApi.get(order.id);
      if (latest.payment_status === 'paid') {
        toast('This order has already been paid.');
      } else {
        const payment = await startOrderPayment(latest);
        if (paymentRedirect(payment)) return;
        if (isPaid(payment.status)) toast('Payment confirmed.');
        else if (paymentFailed(payment.status)) toast(payment.failure_message || 'Payment failed.', 'error');
        else toast('Payment is awaiting confirmation.');
      }
      onChange?.();
    } catch (error) {
      toast(messageFrom(error), 'error');
    } finally {
      setPaying(null);
    }
  };
  const submitReturn = async (data) => {
    setSaving(true);
    try {
      await ordersApi.requestReturn(returning.id, data);
      toast('Return request submitted');
      setReturning(null);
    } catch (e) {
      toast(messageFrom(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="order-list">
      {orders.map(o => (
        <div className="order-row" key={o.id}>
          <div className="or-main">
            <div className="or-id"><b>{o.number}</b><StatusPill status={o.status} /></div>
            <span className="muted" style={{ fontSize: 13 }}>{fmtDate(o.date)} · {o.itemCount} {o.itemCount === 1 ? 'item' : 'items'}</span>
          </div>
          <div className="or-meta">
            <b>{naira(o.total)}</b>
          </div>
          <div className="or-actions">
            {o.status === 'pending_payment' && ['card', 'bank_transfer'].includes(o.raw.payment_method) && o.raw.payment_status !== 'paid' && (
              <button type="button" className="btn btn-primary btn-sm" disabled={paying !== null} onClick={() => resumePayment(o)}>
                {paying === o.id ? 'Checking payment…' : 'Pay now'}
              </button>
            )}
            {o.status !== 'cancelled' && <button className="btn btn-outline btn-sm" onClick={() => go('tracking', o.raw.public_id ?? o.id)}><Icon name="truck" size={15} /> Track</button>}
            {o.status === 'delivered' && <button className="btn btn-ghost btn-sm" onClick={() => setReturning(o)}><Icon name="refresh" size={15} /> Request return</button>}
            {['pending_payment', 'confirmed'].includes(o.status) && (
              <button className="btn btn-ghost btn-sm" style={{ color: 'var(--red)' }} onClick={async () => {
                if (!window.confirm('Cancel this order?')) return;
                try { await ordersApi.cancel(o.id, 'Customer cancelled'); toast('Order cancelled'); onChange?.(); }
                catch (e) { toast(messageFrom(e)); }
              }}>Cancel</button>
            )}
            <button className="btn btn-ghost btn-sm" onClick={async () => {
              try {
                await ordersApi.buyAgain(o.id);
                await refreshCart();
                toast('Items added to your cart');
                go('cart');
              } catch (error) {
                toast(messageFrom(error), 'error');
              }
            }}>Buy again</button>
          </div>
        </div>
      ))}
      {returning && <ReturnModal order={returning} saving={saving} onClose={() => setReturning(null)} onSave={submitReturn} />}
    </div>
  );
}

function Orders() {
  const { toast } = useStore();
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const { orders, loaded, pagination, error, reload } = useOrders(filter === 'all' ? { page } : { page, status: filter });
  usePaymentSocket(true, (payload) => {
    if (!payload || payload.kind === 'order') {
      reload();
      if (payload?.status === 'succeeded') toast('Payment confirmed for your order!');
    }
  });
  const tabs = [['all', 'All'], ['active', 'Active'], ['delivered', 'Delivered'], ['cancelled', 'Cancelled']];
  return (
    <>
      <h1 style={{ fontSize: 26, marginBottom: 18 }}>My orders</h1>
      <div className="pill-tabs">
        {tabs.map(([v, l]) => <button key={v} className={'pill-tab' + (filter === v ? ' on' : '')} onClick={() => { setFilter(v); setPage(1); }}>{l}</button>)}
      </div>
      {!loaded ? <div className="acct-panel"><OrderRowSkeleton count={5} /></div> : error
        ? <EmptyState icon="package" title="Could not load orders" body={error} action="Retry" onAction={reload} />
        : orders.length === 0
          ? <EmptyState icon="package" title="No orders here" body="Nothing to show for this filter yet." />
          : <div className="acct-panel"><OrderList orders={orders} onChange={reload} /></div>}
      {loaded && !error && (page > 1 || pagination?.last_page > 1) && (
        <div className="row between" style={{ marginTop: 16 }}>
          <button className="btn btn-outline btn-sm" onClick={() => setPage(page - 1)} disabled={page === 1}>Previous</button>
          <span>Page {page} of {pagination?.last_page ?? page}</span>
          <button className="btn btn-outline btn-sm" onClick={() => setPage(page + 1)} disabled={page >= (pagination?.last_page ?? page)}>Next</button>
        </div>
      )}
    </>
  );
}

/* ---------------- SUPPORT TICKETS ---------------- */
function normalizeTicket(t) {
  return {
    id: t.id,
    subject: t.subject ?? t.title ?? 'Support ticket',
    status: String(t.status ?? 'open').toLowerCase(),
    priority: t.priority,
    date: t.updated_at ?? t.created_at,
  };
}

const DEFAULT_TICKET_CATEGORIES = ['order', 'payment', 'delivery', 'return_refund', 'product', 'account', 'technical', 'other'];
const SUPPORT_FILE_TYPES = '.jpg,.jpeg,.png,.webp,.pdf,.txt,.doc,.docx';

function supportPayload(fields, files) {
  if (!files.length) return fields;
  const payload = new FormData();
  for (const [key, value] of Object.entries(fields)) if (value) payload.append(key, value);
  for (const file of files) payload.append('attachments[]', file);
  return payload;
}

async function downloadSupportAttachment(file) {
  const blob = await supportAttachmentsApi.get(file.id);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name || 'attachment';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function CreateTicketModal({ onClose, onCreate, saving }) {
  const { publicSettings } = useStore();
  const categories = publicSettings?.support?.['support.allowed_categories'] ?? DEFAULT_TICKET_CATEGORIES;
  const [category, setCategory] = useState('');
  const [files, setFiles] = useState([]);
  const chosenCategory = categories.includes(category) ? category : categories[0];
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  return (
    <Modal title="New support ticket" onClose={onClose}>
      <label className="adm-field" style={{ marginBottom: 14 }}>
        <span>Category</span><select value={chosenCategory ?? ""} onChange={e => setCategory(e.target.value)}>
          {categories.map(value => <option key={value} value={value}>{optionLabel(value)}</option>)}
        </select>
      </label>
      <label className="adm-field" style={{ marginBottom: 14 }}><span>Subject</span><input maxLength={200} value={subject} onChange={e => setSubject(e.target.value)} placeholder="What do you need help with?" autoFocus /></label>
      <label className="adm-field"><span>Message</span><textarea rows="5" maxLength={10000} value={message} onChange={e => setMessage(e.target.value)} placeholder="Describe the issue" /></label>
      <label className="adm-field"><span>Attachments (optional)</span><input type="file" multiple accept={SUPPORT_FILE_TYPES} onChange={e => setFiles(Array.from(e.target.files))} disabled={saving} /></label>
      <div className="row" style={{ gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
        <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
        <button className="btn btn-primary" onClick={() => onCreate(supportPayload({ category: chosenCategory, subject: subject.trim(), message: message.trim() }, files))} disabled={saving || !chosenCategory || subject.trim().length < 5 || message.trim().length < 10}>{saving ? 'Creating…' : 'Create ticket'}</button>
      </div>
    </Modal>
  );
}

function TicketThread({ ticketId, onBack, onClosed }) {
  const { toast } = useStore();
  const [ticket, setTicket] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [reply, setReply] = useState('');
  const [replyFiles, setReplyFiles] = useState([]);
  const replyFilesInput = useRef(null);
  const [sending, setSending] = useState(false);

  const reload = async () => {
    try {
      const res = await supportTicketsApi.get(ticketId);
      setTicket(res?.data ?? res);
    } catch (e) { setTicket(null); }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await supportTicketsApi.get(ticketId);
        if (!cancelled) setTicket(res?.data ?? res);
      } catch (e) {
        if (!cancelled) setTicket(null);
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, [ticketId]);

  const sendReply = async () => {
    if ((!reply.trim() && !replyFiles.length) || sending) return;
    setSending(true);
    try {
      await supportTicketsApi.message(ticketId, supportPayload({ message: reply.trim() }, replyFiles));
      setReply('');
      setReplyFiles([]);
      if (replyFilesInput.current) replyFilesInput.current.value = '';
      await reload();
    } catch (e) { toast(messageFrom(e)); } finally { setSending(false); }
  };

  const closeTicket = async () => {
    try {
      await supportTicketsApi.close(ticketId);
      toast('Ticket closed');
      await reload();
      onClosed && onClosed();
    } catch (e) { toast(messageFrom(e)); }
  };

  if (!loaded) {
    return (
      <>
        <Skel width={120} height={28} style={{ marginBottom: 10 }} />
        <Skel width={220} height={22} style={{ marginBottom: 4 }} />
        <Skel width={160} height={14} style={{ marginBottom: 18 }} />
        <div className="acct-panel"><SkeletonLines lines={4} /></div>
      </>
    );
  }
  if (!ticket) return <EmptyState icon="headset" title="Ticket not found" body="This ticket may have been removed." action="Back to tickets" onAction={onBack} />;

  const t = normalizeTicket(ticket);
  // Response shape is undocumented — messages array key and each message's
  // own fields/sender-flag are all read defensively.
  const messages = ticket.messages ?? ticket.replies ?? [];

  return (
    <>
      <div className="row between" style={{ marginBottom: 6, flexWrap: 'wrap', gap: 10 }}>
        <button className="btn btn-ghost btn-sm" onClick={onBack}><Icon name="chevleft" size={15} /> All tickets</button>
        {t.status !== 'closed' && <button className="btn btn-outline btn-sm" onClick={closeTicket}>Close ticket</button>}
      </div>
      <h1 style={{ fontSize: 22, marginBottom: 4 }}>{t.subject}</h1>
      <p className="muted" style={{ marginBottom: 18 }}>Ticket #{t.id} · <StatusPill status={t.status} /></p>
      <div className="acct-panel" style={{ marginBottom: 18 }}>
        {(Array.isArray(messages) ? messages : []).length === 0 ? <p className="muted">No messages yet.</p> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {messages.map((m, i) => {
              const fromStaff = m.sender_type === 'staff';
              return (
                <div key={m.id ?? i} style={{ alignSelf: fromStaff ? 'flex-start' : 'flex-end', maxWidth: '80%', background: fromStaff ? 'var(--surface-2)' : 'var(--primary-soft)', borderRadius: 'var(--r-md)', padding: '10px 14px' }}>
                  {m.message && <p style={{ margin: 0, fontSize: 13.5, whiteSpace: "pre-wrap" }}>{m.message}</p>}
                  {m.attachments?.map(file => (
                    <div key={file.id}><button className="btn btn-ghost btn-sm" onClick={() => downloadSupportAttachment(file).catch(error => toast(messageFrom(error), "error"))}>{file.name || "Download attachment"}</button></div>
                  ))}
                  <small className="muted" style={{ fontSize: 11 }}>{fmtDate(m.created_at)}</small>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {t.status !== 'closed' && (
        <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
          <textarea rows="2" maxLength={10000} style={{ flex: 1 }} value={reply} onChange={e => setReply(e.target.value)} placeholder="Type a reply…" />
          <label className="adm-field"><span>Attach files</span><input ref={replyFilesInput} type="file" multiple accept={SUPPORT_FILE_TYPES} onChange={e => setReplyFiles(Array.from(e.target.files))} disabled={sending} /></label>
          <button className="btn btn-primary" onClick={sendReply} disabled={sending || (!reply.trim() && !replyFiles.length)}>{sending ? 'Sending…' : 'Send'}</button>
        </div>
      )}
    </>
  );
}

function SupportTickets() {
  const { toast } = useStore();
  const [tickets, setTickets] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [openTicket, setOpenTicket] = useState(null);

  const load = async () => {
    try {
      const res = await supportTicketsApi.list();
      const list = Array.isArray(res) ? res : (res?.data?.items ?? res?.items ?? res?.data ?? []);
      setTickets((Array.isArray(list) ? list : []).map(normalizeTicket));
    } catch (e) {
      setTickets([]);
    } finally {
      setLoaded(true);
    }
  };
  // Initial network hydration is intentionally triggered when the page mounts.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, []);

  const createTicket = async (data) => {
    setSaving(true);
    try {
      const res = await supportTicketsApi.create(data);
      const created = res?.data ?? res;
      toast('Ticket created');
      setCreating(false);
      await load();
      if (created?.id) setOpenTicket(created.id);
    } catch (e) {
      toast(messageFrom(e));
    } finally {
      setSaving(false);
    }
  };

  if (openTicket) return <TicketThread ticketId={openTicket} onBack={() => { setOpenTicket(null); load(); }} onClosed={load} />;

  return (
    <>
      <div className="row between" style={{ marginBottom: 18, flexWrap: 'wrap', gap: 12 }}>
        <h1 style={{ fontSize: 26 }}>Support tickets</h1>
        <button className="btn btn-primary btn-sm" onClick={() => setCreating(true)}><Icon name="plus" size={15} /> New ticket</button>
      </div>
      {!loaded ? <OrderRowSkeleton count={4} /> : tickets.length === 0 ? (
        <EmptyState icon="headset" title="No support tickets yet" body="Need help with something? Open a ticket and we'll get back to you." action="New ticket" onAction={() => setCreating(true)} />
      ) : (
        <div className="order-list">
          {tickets.map(t => (
            <div className="order-row" key={t.id} style={{ cursor: 'pointer' }} onClick={() => setOpenTicket(t.id)}>
              <div className="or-main">
                <div className="or-id"><b>#{t.id}</b><StatusPill status={t.status} /></div>
                <span className="muted" style={{ fontSize: 13 }}>{t.subject}</span>
              </div>
              <div className="or-meta">
                <span className="muted" style={{ fontSize: 12.5 }}>{fmtDate(t.date)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      {creating && <CreateTicketModal onClose={() => setCreating(false)} onCreate={createTicket} saving={saving} />}
    </>
  );
}

function Addresses() {
  const { addresses, addressesLoading, saveAddress, removeAddress, setPrimaryAddress } = useStore();
  const [editing, setEditing] = useState(null); // address obj or 'new' or null
  const close = () => setEditing(null);
  // GET /addresses has no documented response shape at all — read defensively
  // under both the line1/line2 names the live create/update validation
  // actually wants and the address_line_1/2 names POST/PUT's (apparently
  // stale) docs show, in case a saved address comes back under either.
  const addressLine = (a) => [a.line1 ?? a.address_line_1, a.line2 ?? a.address_line_2].filter(Boolean).join(', ');
  return (
    <>
      <div className="row between" style={{ marginBottom: 18 }}><h1 style={{ fontSize: 26 }}>Saved addresses</h1><button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}><Icon name="plus" size={16} /> Add address</button></div>
      {addressesLoading ? (
        <div className="addr-grid">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="addr-card card">
              <Skel width={90} height={13} style={{ marginBottom: 14 }} />
              <Skel width="70%" height={14} style={{ marginBottom: 8 }} />
              <SkeletonLines lines={2} />
            </div>
          ))}
        </div>
      ) : addresses.length === 0 ? (
        <EmptyState icon="location" title="No saved addresses" body="Add a delivery address to speed up checkout." action="Add address" onAction={() => setEditing('new')} />
      ) : (
        <div className="addr-grid">
          {addresses.map(a => (
            <div key={a.id} className={'addr-card card' + (a.is_default ? ' primary' : '')}>
              <div className="row between">
                <span className="addr-label"><Icon name="location" size={15} /> {a.type === 'billing' ? 'Billing' : 'Delivery'}</span>
                {a.is_default && <span className="badge badge-soft">Default</span>}
              </div>
              {a.recipient_name && <p style={{ marginBottom: 2 }}><b>{a.recipient_name}</b>{a.phone && <span className="muted"> · {a.phone}</span>}</p>}
              <p><b>{addressLine(a)}</b><br />{a.city}{a.state ? ', ' + a.state : ''}{a.postal_code ? ' ' + a.postal_code : ''}{a.landmark && <><br /><span className="muted">Near {a.landmark}</span></>}</p>
              <div className="row" style={{ gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
                <button className="btn btn-ghost btn-sm" onClick={() => setEditing(a)}><Icon name="edit" size={14} /> Edit</button>
                {!a.is_default && <button className="btn btn-outline btn-sm" onClick={() => setPrimaryAddress(a.id)}>Set as default</button>}
                {!a.is_default && <button className="btn btn-ghost btn-sm danger" onClick={() => removeAddress(a.id)}><Icon name="trash" size={14} /></button>}
              </div>
            </div>
          ))}
          <button className="addr-add" onClick={() => setEditing('new')}><Icon name="plus" size={26} /><span>Add new address</span></button>
        </div>
      )}
      {editing && (
        <Modal title={editing === 'new' ? 'Add a new address' : 'Edit address'} sub="Where should we deliver your orders?" onClose={close}>
          <AddressForm initial={editing === 'new' ? null : editing} onSave={async d => { await saveAddress(d); close(); }} onCancel={close} />
        </Modal>
      )}
    </>
  );
}

function Payments() {
  const { cards, removeCard, setPrimaryCard, user } = useStore();
  return (
    <>
      <h1 style={{ fontSize: 26, marginBottom: 18 }}>Payment methods</h1>
      <p className="muted" style={{ marginBottom: 18 }}>Cards authorized through the payment provider appear here.</p>
      <div className="pay-cards">
        {cards.map(c => (
          <div key={c.id} className="pay-card other">
            <div className="row between"><CardBrandMark brand={c.brand} />{c.primary && <span className="pay-default">Default</span>}</div>
            <div className="pay-num">•••• •••• •••• {c.last}</div>
            <div className="row between pay-foot"><span>{c.name || displayName(user)}</span><span>{c.exp}</span></div>
            <div className="pay-actions">
              {!c.primary && <button className="pay-act" onClick={() => setPrimaryCard(c.id)} aria-label="Set as default"><Icon name="check" size={15} stroke={3} /></button>}
              <button className="pay-act" onClick={() => removeCard(c.id)} aria-label="Remove card"><Icon name="trash" size={15} /></button>
            </div>
          </div>
        ))}
      </div>
      {!cards.length && <EmptyState icon="card" title="No saved payment methods" body="Use the secure payment page at checkout to pay by card." />}
    </>
  );
}

function Profile() {
  const { toast, go, user, refreshUser } = useStore();
  const [f, setF] = useState({ name: displayName(user), username: user?.username || '', email: user?.email || '', phone: user?.phone || '' });
  const [saving, setSaving] = useState(false);
  const [consents, setConsents] = useState({ marketing_emails: false, analytics: false });
  const [savingConsents, setSavingConsents] = useState(false);
  useEffect(() => {
    privacyApi.getConsents()
      .then((res) => {
        const c = res?.consents || res || {};
        setConsents({ marketing_emails: Boolean(c.marketing_emails), analytics: Boolean(c.analytics) });
      })
      .catch(() => {});
  }, []);
  const [channels, setChannels] = useState({
    app: { connected: true, value: 'iPhone · this device' },
    email: { connected: true, value: user?.email || '' },
    WhatsApp: { connected: !!user?.phone, value: user?.phone || '' },
    Facebook: { connected: false, value: '' },
    Instagram: { connected: false, value: '' },
    X: { connected: false, value: '' },
  });
  const saveProfile = async () => {
    setSaving(true);
    const [first_name, ...rest] = f.name.trim().split(/\s+/);
    try {
      await profileApi.update({ first_name: first_name || undefined, last_name: rest.join(' ') || undefined, phone: f.phone || undefined });
      await refreshUser();
      toast('Profile saved');
    } catch (e) {
      toast(messageFrom(e), 'error');
    } finally {
      setSaving(false);
    }
  };
  const CH_META = {
    app:       { name: 'Mobile App', glyph: false, icon: 'phone', cls: 'app', ph: '', note: 'Shop, track & get notifications' },
    email:     { name: 'Email', glyph: false, icon: 'mail', cls: 'email', ph: 'you@email.com', note: 'Support & notifications' },
    WhatsApp:  { name: 'WhatsApp', glyph: true, cls: 'whatsapp', ph: '+234 800 000 0000', note: 'Shop & support via Elo AI' },
    Facebook:  { name: 'Facebook', glyph: true, cls: 'facebook', ph: 'facebook.com/yourpage', note: 'Shop & support via Elo AI' },
    Instagram: { name: 'Instagram', glyph: true, cls: 'instagram', ph: '@yourhandle', note: 'Shop & support via Elo AI' },
    X:         { name: 'X (Twitter)', glyph: true, cls: 'x', ph: '@yourhandle', note: 'Shop & support via Elo AI' },
  };
  const toggleCh = (k) => setChannels(s => ({ ...s, [k]: { ...s[k], connected: !s[k].connected } }));
  return (
    <>
      <h1 style={{ fontSize: 26, marginBottom: 18 }}>Profile settings</h1>
      <div className="acct-panel" style={{ maxWidth: 560 }}>
        <div className="row" style={{ gap: 16, marginBottom: 24 }}>
          <span className="acct-avatar" style={{ width: 64, height: 64, fontSize: 24 }}>{initialsFor(user)}</span>
          <div><b style={{ fontFamily: 'var(--font-display)', fontSize: 16 }}>{f.name}</b><div className="muted" style={{ fontSize: 13 }}>@{f.username}</div><button className="btn btn-ghost btn-sm" style={{ marginTop: 8 }}>Change photo</button></div>
        </div>
        <div className="form-grid">
          <Field label="Full name" full value={f.name} onChange={v => setF(s => ({ ...s, name: v }))} />
          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label>Username</label>
            <div className="input" style={{ display: 'flex', alignItems: 'center', padding: 0, overflow: 'hidden' }}>
              <span style={{ padding: '0 0 0 14px', color: 'var(--text-faint)', fontFamily: 'var(--font-display)', fontWeight: 600 }}>@</span>
              <input value={f.username} onChange={e => setF(s => ({ ...s, username: e.target.value.replace(/[^a-z0-9_.]/gi, '').toLowerCase() }))} style={{ flex: 1, border: 'none', outline: 'none', background: 'none', padding: '13px 14px 13px 4px' }} placeholder="username" />
            </div>
            <span className="muted" style={{ fontSize: 12, marginTop: 5, display: 'block' }}>@{f.username || 'username'}</span>
          </div>
          <Field label="Email address" full value={f.email} onChange={v => setF(s => ({ ...s, email: v }))} />
          <Field label="Phone number" full value={f.phone} onChange={v => setF(s => ({ ...s, phone: v }))} />
        </div>
        <button className="btn btn-primary" style={{ marginTop: 20 }} disabled={saving} onClick={saveProfile}>{saving ? 'Saving…' : 'Save changes'}</button>
      </div>
      <div className="acct-panel" style={{ maxWidth: 560, marginTop: 20 }}>
        <div className="row between" style={{ marginBottom: 4, alignItems: 'flex-start' }}>
          <h3 id="connected-channels" style={{ marginBottom: 4 }}>Connected channels</h3>
          <button className="link-btn" onClick={() => go('channels')}>How it works</button>
        </div>
        <p className="muted" style={{ fontSize: 13.5, marginBottom: 18 }}>Link your channels to one account so your cart, wishlist and orders stay in sync everywhere you shop.</p>
        <div className="chan-links">
          {Object.keys(CH_META).map(k => {
            const m = CH_META[k]; const c = channels[k];
            return (
              <div key={k} className={'chan-row ' + m.cls + (c.connected ? ' on' : '')}>
                <span className="chan-ic">{m.glyph ? <SocialMark name={k} size={18} /> : <Icon name={m.icon} size={18} />}</span>
                <div className="chan-info">
                  <b>{m.name}</b>
                  <small className="muted">{c.connected && c.value ? c.value : m.note}</small>
                </div>
                {c.connected
                  ? <button className="chan-btn connected" onClick={() => toggleCh(k)}><Icon name="check" size={14} stroke={3} /> Linked</button>
                  : <button className="chan-btn" onClick={() => { toggleCh(k); toast(m.name + ' linked'); }}>Link</button>}
              </div>
            );
          })}
        </div>
      </div>

      <div className="acct-panel" style={{ maxWidth: 560, marginTop: 20 }}>
        <h3 style={{ marginBottom: 6 }}>Password</h3>
        <p className="muted" style={{ fontSize: 13.5, marginBottom: 16 }}>Update your password or reset access.</p>
        <button className="btn btn-outline btn-sm" onClick={() => go('auth', 'forgot')}>Change password</button>
      </div>

      <div className="acct-panel" style={{ maxWidth: 560, marginTop: 20 }}>
        <h3 style={{ marginBottom: 6 }}>Privacy &amp; Data</h3>
        <p className="muted" style={{ fontSize: 13.5, marginBottom: 14 }}>Manage your communication &amp; analytics consent, export your account data, or request account deletion.</p>
        <div style={{ display: 'grid', gap: 10, marginBottom: 16 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={consents.marketing_emails}
              onChange={(e) => setConsents((c) => ({ ...c, marketing_emails: e.target.checked }))}
            />
            <span>Receive promotional and product-update emails</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={consents.analytics}
              onChange={(e) => setConsents((c) => ({ ...c, analytics: e.target.checked }))}
            />
            <span>Allow analytics to improve product recommendations</span>
          </label>
        </div>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <button
            className="btn btn-outline btn-sm"
            disabled={savingConsents}
            onClick={async () => {
              setSavingConsents(true);
              try {
                await privacyApi.updateConsents(consents);
                toast('Privacy consents saved.');
              } catch (err) {
                toast(messageFrom(err));
              } finally {
                setSavingConsents(false);
              }
            }}
          >
            {savingConsents ? 'Saving…' : 'Save privacy consents'}
          </button>
          <button
            className="btn btn-outline btn-sm"
            onClick={async () => {
              try {
                await userPreferencesApi.update({ currency: 'NGN', language: 'en' });
                toast('Preferences saved.');
              } catch (err) {
                toast(messageFrom(err));
              }
            }}
          >
            Sync preferences
          </button>
          <button
            className="btn btn-outline btn-sm"
            onClick={async () => {
              try {
                const res = await privacyApi.exportData();
                const expId = res?.id ?? res?.data?.id;
                if (expId) {
                  const statusRes = await privacyApi.getExport(expId).catch(() => null);
                  if (statusRes?.status === 'completed' || statusRes?.status === 'ready') {
                    const blob = await apiFetch(`/privacy/exports/${expId}/download`, { responseType: 'blob' });
                    const dlUrl = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = dlUrl;
                    a.download = `limitra-data-export-${expId}.json`;
                    a.click();
                    URL.revokeObjectURL(dlUrl);
                  }
                }
                toast(expId ? `Data export #${expId} ready/queued.` : 'Data export requested.');
              } catch (err) {
                toast(messageFrom(err));
              }
            }}
          >
            Export my data
          </button>
          <button
            className="btn btn-outline btn-sm"
            onClick={async () => {
              try {
                await privacyApi.cancelDeletion();
                toast('Account deletion request cancelled.');
              } catch (err) {
                toast(messageFrom(err));
              }
            }}
          >
            Cancel deletion
          </button>
          <button
            className="btn btn-outline btn-sm"
            style={{ color: 'var(--red)', borderColor: 'var(--red)' }}
            onClick={async () => {
              if (!window.confirm('Request permanent account deletion? You can cancel this before it processes.')) return;
              try {
                await privacyApi.requestDeletion({ reason: 'User requested via account settings' });
                toast('Account deletion request submitted.');
              } catch (err) {
                toast(messageFrom(err));
              }
            }}
          >
            Request account deletion
          </button>
        </div>
      </div>
    </>
  );
}

function Referrals() {
  const { referral, walletBalance, REFERRAL_REWARD, toast, go } = useStore();
  const link = `https://limitra.com.ng/auth/signup?ref=${encodeURIComponent(referral.code || '')}`;
  const completed = referral.referrals.filter(r => r.status === 'Completed').length;
  const enc = encodeURIComponent;
  const msg = `Shop premium tech, fashion & beauty on Limitra! Use my link and we both win: ${link}`;
  const share = (href, src) => {
    window.open(href, '_blank', 'noopener');
    referralsApi.shareEvent({ channel: src, source: 'referral-share' }).catch(() => {});
  };
  const channels = [
    ['whatsapp', 'WhatsApp', `https://wa.me/?text=${enc(msg)}`],
    ['facebook', 'Facebook', `https://www.facebook.com/sharer/sharer.php?u=${enc(link)}`],
    ['x', 'X', `https://twitter.com/intent/tweet?text=${enc(msg)}`],
  ];
  return (
    <>
      <h1 style={{ fontSize: 26, marginBottom: 6 }}>Refer &amp; earn</h1>
      <p className="muted" style={{ marginBottom: 22 }}>Invite a friend, when they place their first order, you earn <b style={{ color: 'var(--text)' }}>{naira(REFERRAL_REWARD)}</b> credit to spend on your next purchase.</p>

      <div className="ref-grid">
        <div className="ref-balance">
          <span className="rb-label"><img src="/assets/limcash.png" alt="" className="limcash-ic sm" /> Lim Cash</span>
          <span className="rb-amount">{naira(walletBalance)}</span>
          <span className="rb-note">Applied automatically at checkout</span>
          <button className="btn btn-block btn-light-on-navy" onClick={() => go('shop', 'all')} style={{ marginTop: 16 }}>Shop &amp; redeem</button>
        </div>
        <div className="ref-stats">
          <div className="ref-stat"><b>{completed}</b><small className="muted">Successful referrals</small></div>
          <div className="ref-stat"><b>{naira(completed * REFERRAL_REWARD)}</b><small className="muted">Total earned</small></div>
          <div className="ref-stat"><b>{referral.referrals.length}</b><small className="muted">Invites sent</small></div>
        </div>
      </div>

      <div className="acct-panel" style={{ marginTop: 20 }}>
        <h3 style={{ marginBottom: 6 }}>Your referral link</h3>
        <p className="muted" style={{ fontSize: 13.5, marginBottom: 14 }}>Share your link or code. You earn {naira(REFERRAL_REWARD)} per friend’s first completed order.</p>
        <div className="aff-link-row" style={{ marginBottom: 14 }}>
          <code>{link}</code>
          <button className="btn btn-primary btn-sm" onClick={async () => { try { await navigator.clipboard.writeText(link); } catch (e) {} toast('Referral link copied'); }}><Icon name="copy" size={15} /> Copy</button>
        </div>
        <div className="ref-share">
          {channels.map(([k, label, href]) => (
            <button key={k} className={'vshare-btn ' + k} title={'Share on ' + label} onClick={() => share(href, k)}><SocialMark name={label} size={16} /></button>
          ))}
          <span className="ref-code-pill">Code: <b>{referral.code}</b></span>
        </div>
      </div>

      <div className="acct-panel" style={{ marginTop: 20 }}>
        <div className="row between" style={{ marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <h3>Referral history</h3>
        </div>
        {referral.referrals.length === 0 ? (
          <p className="muted" style={{ fontSize: 14 }}>No referrals yet, share your link to start earning.</p>
        ) : (
          <div className="ref-list">
            {referral.referrals.map((r, i) => {
              const name = String(r?.name || r?.username || r?.email || 'User');
              const initials = name.trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'U';
              return (
              <div className="ref-row" key={r?.id ?? i}>
                <span className="ref-av">{initials}</span>
                <div className="ref-row-main"><b>{name}</b><small className="muted">{r?.date || ''}</small></div>
                <StatusPill status={r?.status === 'Completed' ? 'Delivered' : 'Processing'} />
                <b className="ref-reward">{r?.reward > 0 ? '+' + naira(r.reward) : 'Pending'}</b>
              </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="ref-how">
        {[['share', 'Share your link', 'Send your unique link to friends via WhatsApp, social or your code.'], ['user', 'Friend orders', 'They sign up and complete their first order using your link.'], ['dollar', 'You earn ₦7,000', 'Credit lands in your account, auto-applied to your next checkout.']].map(([ic, t, s], i) => (
          <div className="ref-how-step" key={t}><span className="ref-how-num">{i + 1}</span><span className="ref-how-ic"><Icon name={ic} size={18} /></span><b>{t}</b><p className="muted">{s}</p></div>
        ))}
      </div>
    </>
  );
}

function MyRewards() {
  const { rewards, go, toast } = useStore();
  const fmtReward = (r) => r.kind === 'pct' ? Math.round(r.value * 100) + '% off' : r.kind === 'fixed' ? naira(r.value) + ' coupon' : 'Free shipping';
  return (
    <>
      <h1 style={{ fontSize: 26, marginBottom: 6 }}>My rewards</h1>
      <p className="muted" style={{ marginBottom: 22 }}>Coupons you’ve won. Active rewards are applied automatically at checkout.</p>
      {rewards.length === 0 ? (
        <EmptyState icon="gift" title="No rewards yet" body="Win discount coupons by spinning the welcome wheel and through seasonal promos." action="Start shopping" onAction={() => go('shop', 'all')} />
      ) : (
        <div className="rw-list">
          {rewards.map((r, i) => (
            <div className={'rw-card' + (r.status === 'Used' ? ' used' : '')} key={i}>
              <span className="rw-ic"><Icon name="gift" size={22} /></span>
              <div className="rw-main">
                <b>{fmtReward(r)}</b>
                <span className="rw-code">{r.code}</span>
                <div className="rw-meta">{r.status === 'Used' ? 'Redeemed' : 'Expires ' + r.expires} · won {r.won}</div>
              </div>
              {r.status === 'Used'
                ? <StatusPill status="Delivered" />
                : <button className="btn btn-outline btn-sm rw-copy" onClick={async () => { try { await navigator.clipboard.writeText(r.code); } catch (e) {} toast('Code copied'); }}><Icon name="copy" size={14} /> Copy</button>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function AccountWallet() {
  const { walletBalance, loadWallet, toast } = useStore();
  const [txs, setTxs] = useState([]);
  const [amount, setAmount] = useState('5000');
  const [depositMethod, setDepositMethod] = useState('card');
  const [busy, setBusy] = useState(false);
  const depositIdemRef = useRef({ signature: '', key: '' });
  const depositKeyFor = (val, method) => {
    const signature = `${val}:${method}`;
    if (depositIdemRef.current.signature !== signature || !depositIdemRef.current.key) {
      const key = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : `dep-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      depositIdemRef.current = { signature, key };
    }
    return depositIdemRef.current.key;
  };

  const load = async () => {
    try {
      const res = await walletApi.transactions({ per_page: 25 });
      setTxs(Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : []);
    } catch {}
  };
  usePaymentSocket(true, (payload) => {
    if (!payload || payload.kind === 'deposit') {
      load();
      loadWallet?.();
      if (payload?.status === 'completed') toast('Wallet deposit confirmed!');
      else if (payload?.status === 'failed') toast('Wallet deposit failed', 'error');
    }
  });
  useEffect(() => {
    load();
    loadWallet?.();
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('reference') || params.get('trxref');
    if (ref) {
      walletApi.verifyDeposit(ref)
        .then((data) => {
          const status = (data?.deposit ?? data)?.status;
          toast(['success', 'successful', 'succeeded', 'completed', 'paid'].includes(status) ? 'Deposit verified' : status === 'failed' ? 'Deposit failed' : 'Deposit is pending');
          load();
          loadWallet?.();
        })
        .catch((err) => toast(messageFrom(err)))
        .finally(() => {
          const clean = new URL(window.location.href);
          clean.searchParams.delete('reference');
          clean.searchParams.delete('trxref');
          window.history.replaceState({}, '', clean.pathname + clean.search);
        });
    }
  }, [loadWallet, toast]);

  const deposit = async (e) => {
    e.preventDefault();
    const val = Number(amount);
    if (!val || val < 100) { toast('Enter at least ₦100'); return; }
    setBusy(true);
    try {
      const callbackUrl = typeof window !== 'undefined'
        ? `${window.location.origin}/payment/callback?kind=deposit`
        : 'https://limitra.com.ng/payment/callback?kind=deposit';
      const idemKey = depositKeyFor(val, depositMethod);
      const res = await apiFetch('/wallet/deposits/initialize', {
        method: 'POST',
        body: {
          amount: val,
          method: depositMethod,
          callback_url: callbackUrl,
        },
        headers: { 'Idempotency-Key': idemKey },
      });
      const dep = res?.deposit || res;
      const url = dep?.authorization_url || dep?.url;
      const ref = dep?.reference;
      depositIdemRef.current = { signature: '', key: '' };
      if (url) {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:') throw new Error('Invalid payment gateway URL.');
        window.location.href = parsed.toString();
        return;
      }
      if (ref) await walletApi.verifyDeposit(ref);
      toast('Deposit initialized');
      await load();
    } catch (err) {
      if (err?.status >= 400 && err?.status < 500) {
        depositIdemRef.current = { signature: '', key: '' };
      }
      toast(messageFrom(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h1 style={{ fontSize: 26, marginBottom: 6 }}>Wallet &amp; Deposits</h1>
      <p className="muted" style={{ marginBottom: 18 }}>Balance: <b style={{ color: 'var(--text)' }}>{naira(walletBalance)}</b></p>
      <form className="acct-panel row" style={{ gap: 10, maxWidth: 560, marginBottom: 20, alignItems: 'flex-end', flexWrap: 'wrap' }} onSubmit={deposit}>
        <Field label="Top-up amount (NGN)" type="number" min="100" value={amount} onChange={setAmount} />
        <div className="field" style={{ minWidth: 150 }}>
          <label>Method</label>
          <div className="sort-wrap" style={{ height: 49, borderRadius: 'var(--r-sm)', width: '100%' }}>
            <select className="sort-sel" style={{ width: '100%' }} value={depositMethod} onChange={e => setDepositMethod(e.target.value)}>
              <option value="card">Card</option>
              <option value="bank_transfer">Bank transfer</option>
            </select>
            <Icon name="chevdown" size={15} className="muted sort-chev" />
          </div>
        </div>
        <button className="btn btn-primary btn-sm" type="submit" disabled={busy}>{busy ? 'Processing…' : 'Deposit'}</button>
      </form>
      <div className="acct-panel">
        <h3 style={{ marginBottom: 12 }}>Recent transactions</h3>
        {txs.length === 0 ? <p className="muted">No wallet transactions yet.</p> : txs.map((t, i) => (
          <div key={t.id || i} className="row between" style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
            <div><b>{t.description || t.type || 'Transaction'}</b><div className="muted" style={{ fontSize: 12 }}>{fmtDate(t.created_at)}</div></div>
            <b>{t.direction === 'debit' ? '−' : t.direction === 'credit' ? '+' : ''}{naira(Math.abs(Number(t.amount || 0)))}</b>
          </div>
        ))}
      </div>
    </>
  );
}

function AccountReturns() {
  const { toast } = useStore();
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const load = async () => {
    try {
      const res = await returnsApi.list({ per_page: 25 });
      setItems(Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : []);
    } catch {} finally { setLoaded(true); }
  };
  useEffect(() => { load(); }, []);

  return (
    <>
      <h1 style={{ fontSize: 26, marginBottom: 18 }}>My Returns</h1>
      {!loaded ? <OrderRowSkeleton count={3} /> : items.length === 0 ? (
        <EmptyState icon="refresh" title="No return requests" body="Return requests submitted from your orders will appear here." />
      ) : (
        <div className="order-list">
          {items.map(r => (
            <div className="order-row" key={r.id}>
              <div className="or-main">
                <div className="or-id"><b>Return #{r.id}</b><span className="badge badge-soft">{r.status || 'pending'}</span></div>
                <span className="muted" style={{ fontSize: 13 }}>Order #{r.order_id} · {r.reason || 'Return request'}</span>
              </div>
              <div className="or-actions">
                <button className="btn btn-outline btn-sm" onClick={async () => {
                  try { const d = await returnsApi.get(r.id); toast(`Return #${d.id}: ${d.status}`); }
                  catch (e) { toast(messageFrom(e)); }
                }}>Details</button>
                {['pending', 'requested'].includes(String(r.status || '').toLowerCase()) && (
                  <button className="btn btn-ghost btn-sm" style={{ color: 'var(--red)' }} onClick={async () => {
                    try { await returnsApi.cancel(r.id); toast('Return cancelled'); load(); }
                    catch (e) { toast(messageFrom(e)); }
                  }}>Cancel</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function AccountNotifications() {
  const { toast } = useStore();
  const [items, setItems] = useState([]);
  const [prefs, setPrefs] = useState({ email: true, push: true, marketing: false });

  useEffect(() => {
    notificationsApi.list({ per_page: 25 }).then(res => setItems(Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : [])).catch(() => {});
    notificationsApi.preferences().then(res => { if (res && typeof res === 'object') setPrefs(p => ({ ...p, ...res })); }).catch(() => {});
  }, []);

  const savePrefs = async (next) => {
    setPrefs(next);
    try { await notificationsApi.updatePreferences(next); toast('Notification preferences updated'); }
    catch (e) { toast(messageFrom(e)); }
  };

  return (
    <>
      <div className="row between" style={{ marginBottom: 18 }}>
        <h1 style={{ fontSize: 26 }}>Notifications</h1>
        <button className="btn btn-outline btn-sm" onClick={async () => {
          await notificationsApi.readAll().catch(() => {});
          setItems(l => l.map(x => ({ ...x, read_at: x.read_at || new Date().toISOString() })));
          toast('All marked read');
        }}>Mark all read</button>
      </div>
      <div className="acct-panel" style={{ marginBottom: 18 }}>
        <h3 style={{ marginBottom: 10 }}>Preferences</h3>
        <div className="row" style={{ gap: 18, flexWrap: 'wrap' }}>
          {Object.entries(prefs).filter(([, v]) => typeof v === 'boolean').map(([k, v]) => (
            <label key={k} className="row" style={{ gap: 8, textTransform: 'capitalize' }}>
              <input type="checkbox" checked={v} onChange={e => savePrefs({ ...prefs, [k]: e.target.checked })} />
              <span>{k.replace(/_/g, ' ')}</span>
            </label>
          ))}
        </div>
      </div>
      <div className="acct-panel">
        {items.length === 0 ? <p className="muted">No notifications yet.</p> : items.map(n => (
          <div key={n.id} className="row between" style={{ padding: '10px 0', borderBottom: '1px solid var(--border)', opacity: n.read_at ? 0.65 : 1 }}>
            <div><b>{n.title || n.data?.title || 'Notification'}</b><div className="muted" style={{ fontSize: 13 }}>{n.message || n.data?.message || ''}</div></div>
            {!n.read_at && <button className="btn btn-ghost btn-sm" onClick={async () => {
              await notificationsApi.markRead(n.id).catch(() => {});
              setItems(l => l.map(x => x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x));
            }}>Mark read</button>}
          </div>
        ))}
      </div>
    </>
  );
}

function AccountSecurity() {
  const { toast } = useStore();
  const [sessions, setSessions] = useState([]);
  const [connected, setConnected] = useState([]);
  const [pw, setPw] = useState({ current_password: '', password: '', password_confirmation: '' });
  const [busy, setBusy] = useState(false);

  const load = async () => {
    authApi.sessions().then(res => setSessions(Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : [])).catch(() => {});
    authApi.connectedAccounts().then(res => setConnected(Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : [])).catch(() => {});
  };
  useEffect(() => { load(); }, []);

  const changePass = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await authApi.changePassword(pw);
      setPw({ current_password: '', password: '', password_confirmation: '' });
      toast('Password updated');
    } catch (err) {
      toast(messageFrom(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h1 style={{ fontSize: 26, marginBottom: 18 }}>Security &amp; Sessions</h1>
      <form className="acct-panel" style={{ maxWidth: 520, marginBottom: 20, display: 'grid', gap: 12 }} onSubmit={changePass}>
        <h3>Change password</h3>
        <Field label="Current password" type="password" value={pw.current_password} onChange={v => setPw(s => ({ ...s, current_password: v }))} />
        <Field label="New password" type="password" value={pw.password} onChange={v => setPw(s => ({ ...s, password: v }))} />
        <Field label="Confirm new password" type="password" value={pw.password_confirmation} onChange={v => setPw(s => ({ ...s, password_confirmation: v }))} />
        <button className="btn btn-primary btn-sm" type="submit" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
      </form>
      <div className="acct-panel" style={{ marginBottom: 20 }}>
        <h3 style={{ marginBottom: 10 }}>Active sessions ({sessions.length})</h3>
        {sessions.length === 0 ? <p className="muted">No other active sessions.</p> : sessions.map(s => (
          <div key={s.id} className="row between" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
            <div><b>{s.device || s.user_agent || `Session #${s.id}`}</b><div className="muted" style={{ fontSize: 12 }}>{s.ip_address || ''}</div></div>
            <button className="btn btn-ghost btn-sm" style={{ color: 'var(--red)' }} onClick={async () => {
              await authApi.revokeSession(s.id).catch(() => {});
              setSessions(l => l.filter(x => x.id !== s.id));
              toast('Session revoked');
            }}>Revoke</button>
          </div>
        ))}
      </div>
      <div className="acct-panel">
        <h3 style={{ marginBottom: 10 }}>Connected social accounts</h3>
        {connected.length === 0 ? <p className="muted">No social providers linked.</p> : connected.map(c => (
          <div key={c.provider || c.platform || c.id} className="row between" style={{ padding: '8px 0' }}>
            <b style={{ textTransform: 'capitalize' }}>{c.provider || c.platform}</b>
            <button className="btn btn-ghost btn-sm" onClick={async () => {
              await authApi.disconnectAccount(c.provider || c.platform).catch(() => {});
              setConnected(l => l.filter(x => (x.provider || x.platform) !== (c.provider || c.platform)));
              toast('Account disconnected');
            }}>Disconnect</button>
          </div>
        ))}
      </div>
    </>
  );
}

export function AccountPage({ tab }) {
  const t = tab || 'dashboard';
  const map = {
    dashboard: <Dashboard />, orders: <Orders />, returns: <AccountReturns />, wallet: <AccountWallet />,
    notifications: <AccountNotifications />, security: <AccountSecurity />,
    support: <SupportTickets />, addresses: <Addresses />, payments: <Payments />,
    profile: <Profile />, referrals: <Referrals />, rewards: <MyRewards />,
  };
  return <AccountShell active={t}>{map[t] || <Dashboard />}</AccountShell>;
}

/* ---------------- WISHLIST ---------------- */
export function WishlistPage() {
  const { wish, go, toast } = useStore();
  const [sharing, setSharing] = useState(false);
  const items = wish.map(id => byId(id)).filter(Boolean);
  const shareWishlist = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      const res = await favoritesApi.share();
      const data = res?.data ?? res;
      const token = data?.token ?? data?.share_token ?? data?.code;
      const url = data?.url ?? data?.share_url ?? data?.link
        ?? (token ? `${window.location.origin}/shared-wishlist/${token}` : null);
      if (!url) { toast('Could not generate a share link'); return; }
      try { await navigator.clipboard.writeText(url); toast('Wishlist link copied'); }
      catch (e) { toast(url); }
    } catch (e) {
      toast(messageFrom(e));
    } finally {
      setSharing(false);
    }
  };
  return (
    <AccountShell active="wishlist">
      <div className="row between" style={{ marginBottom: 18, flexWrap: 'wrap', gap: 12 }}>
        <h1 style={{ fontSize: 26 }}>My wishlist <span className="muted" style={{ fontWeight: 600, fontSize: 16 }}>· {items.length} saved</span></h1>
        {items.length > 0 && <button className="btn btn-ghost btn-sm" onClick={shareWishlist} disabled={sharing}><Icon name="share" size={15} /> {sharing ? 'Sharing…' : 'Share wishlist'}</button>}
      </div>
      {items.length === 0
        ? <EmptyState icon="heart" title="Your wishlist is empty" body="Tap the heart on any product to save it here for later." action="Discover products" onAction={() => go('shop', 'all')} />
        : <div className="shop-grid">{items.map(p => <ProductCard key={p.id} product={p} />)}</div>}
    </AccountShell>
  );
}

/* ---------------- SHARED WISHLIST (public) ---------------- */
export function SharedWishlistPage({ token }) {
  const { go } = useStore();
  const [state, setState] = useState({ loaded: false, items: [], owner: null, error: false });
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!token) { if (!cancelled) setState(s => ({ ...s, loaded: true, error: true })); return; }
      try {
        const res = await sharedWishlistsApi.get(token);
        const data = res?.data ?? res;
        const rawItems = data?.items ?? data?.favorites ?? data ?? [];
        const ids = (Array.isArray(rawItems) ? rawItems : [])
          .map(f => f.product_id ?? f.product?.id ?? f.id)
          .filter(id => id != null);
        const owner = data?.owner?.name ?? data?.user?.name
          ?? ([data?.user?.first_name, data?.user?.last_name].filter(Boolean).join(' ') || null);
        if (!cancelled) setState({ loaded: true, items: ids.map(byId).filter(Boolean), owner, error: false });
      } catch (e) {
        if (!cancelled) setState({ loaded: true, items: [], owner: null, error: true });
      }
    })();
    return () => { cancelled = true; };
  }, [token]);

  if (!state.loaded) {
    return (
      <div className="page page-fade"><div className="wrap">
        <Skel width={240} height={26} style={{ marginBottom: 6 }} />
        <Skel width={120} height={14} style={{ marginBottom: 18 }} />
        <ProductGridSkeleton count={8} className="shop-grid" />
      </div></div>
    );
  }

  if (state.error) {
    return (
      <div className="page page-fade"><div className="wrap">
        <EmptyState icon="heart" title="This wishlist link isn't valid" body="It may have expired or been removed." action="Go to shop" onAction={() => go('shop', 'all')} />
      </div></div>
    );
  }

  return (
    <div className="page page-fade"><div className="wrap">
      <h1 style={{ fontSize: 26, marginBottom: 6 }}>{state.owner ? `${state.owner}'s wishlist` : 'Shared wishlist'}</h1>
      <p className="muted" style={{ marginBottom: 18 }}>{state.items.length} item{state.items.length === 1 ? '' : 's'} saved</p>
      {state.items.length === 0
        ? <EmptyState icon="heart" title="This wishlist is empty" body="Nothing has been saved here yet." action="Go to shop" onAction={() => go('shop', 'all')} />
        : <div className="shop-grid">{state.items.map(p => <ProductCard key={p.id} product={p} />)}</div>}
    </div></div>
  );
}

/* ---------------- ORDER TRACKING ---------------- */
const TRACK_STEPS = [
  ['Order confirmed', 'Your order has been received', 'check'],
  ['Processing', 'Seller is preparing your package', 'package'],
  ['Shipped', 'Package handed to courier', 'truck'],
  ['Out for delivery', 'Arriving today', 'location'],
  ['Delivered', 'Package delivered', 'shield'],
];

const STEP_INDEX = { pending_payment: 0, confirmed: 0, processing: 1, shipped: 2, in_transit: 3, delivered: 4 };

export function TrackingPage({ id }) {
  const { go } = useStore();
  const [order, setOrder] = useState(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!id) { if (!cancelled) setLoaded(true); return; }
      try {
        const res = await ordersApi.get(id);
        const raw = res?.data ?? res;
        if (!cancelled) setOrder(raw ? normalizeOrder(raw) : null);
      } catch (e) {
        if (!cancelled) setOrder(null);
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, [id]);

  if (!loaded) {
    return (
      <AccountShell active="tracking">
        <Skel width={140} height={26} style={{ marginBottom: 10 }} />
        <Skel width={220} height={14} style={{ marginBottom: 22 }} />
        <div className="track-banner card">
          <div className="track-status">
            <Skel width={26} height={26} radius={999} />
            <div style={{ flex: 1 }}>
              <Skel width={90} height={12} style={{ marginBottom: 8 }} />
              <Skel width={160} height={16} style={{ marginBottom: 6 }} />
              <Skel width={110} height={12} />
            </div>
          </div>
        </div>
      </AccountShell>
    );
  }

  if (!order) {
    return (
      <AccountShell active="tracking">
        <EmptyState icon="truck" title="No order to track" body="We couldn't find that order." action="View orders" onAction={() => go('orders')} />
      </AccountShell>
    );
  }
  const isCancelled = order.status === 'cancelled';
  const current = STEP_INDEX[order.status] ?? 0;
  // Response shape is undocumented — courier/tracking-number fields are read
  // defensively and simply hidden (not fabricated) if the order has neither.
  const courier = order.raw.tracking?.courier ?? order.raw.courier ?? order.raw.carrier ?? order.raw.delivery_partner;
  const trackingNumber = order.raw.tracking?.tracking_number ?? order.raw.tracking_number ?? order.raw.tracking_id ?? order.raw.waybill_number;
  return (
    <AccountShell active="tracking">
      <div className="row between" style={{ marginBottom: 6, flexWrap: 'wrap', gap: 10 }}>
        <h1 style={{ fontSize: 26 }}>Track order</h1>
        <button className="btn btn-ghost btn-sm" onClick={() => go('orders')}><Icon name="list" size={15} /> All orders</button>
      </div>
      <p className="muted" style={{ marginBottom: 22 }}>Order <b style={{ color: 'var(--text)' }}>{order.id}</b> · placed {fmtDate(order.date)}</p>

      <div className="track-banner card">
        <div className="track-status">
          <span className="track-ic"><Icon name={isCancelled ? 'close' : 'truck'} size={26} /></span>
          <div>
            <StatusPill status={order.status} />
            <h3 style={{ margin: '8px 0 2px' }}>{isCancelled ? 'Order cancelled' : TRACK_STEPS[current][0]}</h3>
            <p className="muted" style={{ fontSize: 13.5 }}>{order.itemCount} {order.itemCount === 1 ? 'item' : 'items'} · {naira(order.total)}</p>
          </div>
        </div>
        {(courier || trackingNumber) && (
          <div className="track-courier">
            {courier && <><small className="muted">Courier</small><b>{courier}</b></>}
            {trackingNumber && <><small className="muted" style={{ marginTop: 8 }}>Tracking ID</small><b>{trackingNumber}</b></>}
          </div>
        )}
      </div>

      {!isCancelled && (
        <div className="timeline">
          {TRACK_STEPS.map(([title, sub, ic], i) => (
            <div key={i} className={'tl-step' + (i <= current ? ' done' : '') + (i === current ? ' current' : '')}>
              <div className="tl-marker"><span className="tl-dot">{i < current ? <Icon name="check" size={14} stroke={3} /> : <Icon name={ic} size={14} />}</span>{i < TRACK_STEPS.length - 1 && <span className="tl-line" />}</div>
              <div className="tl-body">
                <b>{title}</b>
                <small className="muted">{sub}</small>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="track-help"><Icon name="headset" size={18} /><span>Having an issue with this order?</span><button className="link-btn" onClick={() => go('help', 'contact')}>Contact support</button></div>
    </AccountShell>
  );
}

/* ---------------- HELP CENTER ---------------- */
export function HelpPage({ section }) {
  const copy = usePageCopy('help');
  const { go, toast, isAuthenticated } = useStore();
  const [open, setOpen] = useState(0);
  const [faqs, setFaqs] = useState(DEFAULT_FAQS);
  useEffect(() => {
    let active = true;
    contentApi.page(HELP_FAQ_SLUG).then((entry) => {
      if (active) setFaqs(parseHelpFaq(entry));
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const [savingTicket, setSavingTicket] = useState(false);
  const startChat = () => {
    if (!isAuthenticated) { toast('Sign in to start a support chat'); go('auth', 'signin'); return; }
    setCreating(true);
  };
  const createTicket = async (data) => {
    setSavingTicket(true);
    try {
      await supportTicketsApi.create(data);
      toast('Ticket created — we’ll be in touch');
      setCreating(false);
      go('account', 'support');
    } catch (e) {
      toast(messageFrom(e));
    } finally {
      setSavingTicket(false);
    }
  };
  useEffect(() => {
    if (section === 'contact') {
      const t = setTimeout(() => { const el = document.getElementById('help-contact'); if (el) { const y = el.getBoundingClientRect().top + window.scrollY - 90; window.scrollTo({ top: y, behavior: 'smooth' }); } }, 120);
      return () => clearTimeout(t);
    }
  }, [section]);
  const cats = [
    ['package', 'Orders', copy("cats.orders-delivery"), copy("cats.track-change-or-cancel-orders")],
    ['refresh', 'Returns', copy("cats.returns-refunds"), copy("cats.return-an-item-refund-status")],
    ['card', 'Payments', copy("cats.payments"), copy("cats.methods-promo-codes-billing")],
    ['user', 'Account', copy("cats.account"), copy("cats.login-profile-security")],
    ['shield', 'Buyer', copy("cats.buyer-protection"), copy("cats.how-you-re-covered")],
    ['store', 'Selling', copy("cats.selling-on-limitra"), copy("cats.become-a-verified-seller")],
  ];
  const contact = [
    ['headset', 'live-support', 'chat-description', 'start-chat', startChat],
    ['mail', 'email-us', 'email-description', 'send-email', () => { window.location.href = 'mailto:support@limitra.com.ng'; }],
    ['phone', 'call-us', 'phone-description', 'call-now', () => { window.location.href = 'tel:+234700546487'; }],
  ];
  return (
    <div className="page page-fade">
      <div className="help-hero">
        <div className="wrap" style={{ textAlign: 'center' }}>
          <span className="badge badge-soft" style={{ marginBottom: 16 }}><Icon name="headset" size={14} />{" " + copy("help-center")}</span>
          <h1 style={{ fontSize: 38, marginBottom: 10 }}>{copy("how-can-we-help")}</h1>
          <p className="muted" style={{ fontSize: 16, marginBottom: 24 }}>{copy("search-our-knowledge-base-or-browse-popular")}</p>
          <div className="help-search">
            <Icon name="search" size={20} className="muted" />
            <input className="sb-input" placeholder={copy("placeholder.search-help-articles")} value={q} onChange={e => setQ(e.target.value)} />
            <button className="sb-btn" type="button" onClick={() => document.getElementById('help-faq')?.scrollIntoView({ behavior: 'smooth' })}>{copy("search")}</button>
          </div>
        </div>
      </div>

      <div className="wrap">
        <div className="help-cats">
          {cats.map(([ic, keyword, t, sub]) => (
            <button key={ic} className="help-cat card" onClick={() => { setQ(keyword); document.getElementById('help-faq')?.scrollIntoView({ behavior: 'smooth' }); }}>
              <span className="help-cat-ic"><Icon name={ic} size={22} /></span>
              <b>{t}</b><small className="muted">{sub}</small>
            </button>
          ))}
        </div>

        <div className="help-faq" id="help-faq">
          <h2 style={{ fontSize: 26, marginBottom: 6, textAlign: 'center' }}>{copy("frequently-asked-questions")}</h2>
          <p className="muted" style={{ textAlign: 'center', marginBottom: 30 }}>{copy("quick-answers-to-the-questions-we-hear")}</p>
          <div className="faq-list">
            {faqs.filter(([qq, a]) => !q.trim() || qq.toLowerCase().includes(q.toLowerCase()) || a.toLowerCase().includes(q.toLowerCase())).map(([qq, a], i) => (
              <div key={i} className={'faq-item' + (open === i ? ' open' : '')}>
                <button className="faq-q" onClick={() => setOpen(open === i ? -1 : i)}>
                  <span>{qq}</span>
                  <Icon name={open === i ? 'minus' : 'plus'} size={18} />
                </button>
                <div className="faq-a"><p>{a}</p></div>
              </div>
            ))}
          </div>
        </div>

        <div className="help-contact" id="help-contact">
          {contact.map(([ic, t, sub, cta, onClick]) => (
            <div key={ic} className="contact-card card">
              <span className="contact-ic"><Icon name={ic} size={22} /></span>
              <b>{copy(`contact.${t}`)}</b><small className="muted">{copy(`contact.${sub}`)}</small>
              <button className="btn btn-outline btn-sm" style={{ marginTop: 12 }} onClick={onClick}>{copy(`contact.${cta}`)}</button>
            </div>
          ))}
        </div>
      </div>
      {creating && <CreateTicketModal onClose={() => setCreating(false)} onCreate={createTicket} saving={savingTicket} />}
    </div>
  );
}
