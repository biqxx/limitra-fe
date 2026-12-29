'use client';
/* Admin app shell — ported from legacy/admin-app.jsx's `AdminShell` (sidebar, topbar,
   notifications, account dropdown, theme toggle, mobile collapse). Unlike the legacy version
   this is no longer a `page`/`PAGES` switch that renders `<Page />` itself — routing is real
   now, so `{children}` is the matched /admin/* route. Two mechanisms from the legacy global
   scope were replaced with real primitives (see components/admin/AdminToastContext.jsx and
   components/admin/AdminShared.jsx's `useHighlight`):
     - `window.admToast`            -> AdminToastProvider / useAdminToast()
     - `window.__admHL` (notif nav) -> `?highlight=<match>` query param, read by the
                                        destination page via useSearchParams()
   NOTE: CSS previously lived under legacy/ (per admin.html's <link> tags: styles.css,
   admin.css) but has since been relocated to /styles by another workstream. styles.css is
   already imported globally by the root app/layout.js, so only admin.css is imported here
   (same convention app/affiliate/dashboard/layout.js uses for its own admin.css + extra). */
import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import '@/styles/admin.css';
import { Icon } from '@/components/icons/Icon';
import { visibleAdminNav } from '@/components/admin/AdminShared';
import { AdminToastProvider } from '@/components/admin/AdminToastContext';
import { StoreProvider, useStore } from '@/components/store/StoreProvider';
import { adminNotificationsApi } from '@/lib/api/endpoints';
import { canAccessAdminRoute, firstPermittedAdminPath, hasAnyAdminAccess, routeKeyFromPath } from '@/lib/auth/permissions';

const pathForKey = (key) => '/admin' + (key === 'dashboard' ? '' : '/' + key);

/* /admin isn't under the (site) route group, so it has no StoreProvider of its
   own by default — this layout mounts one just for the admin tree so the route
   guard and the account menu can read the real signed-in session instead of the
   old `lim_admin` localStorage stand-in. */
export default function AdminLayout({ children }) {
  return (
    <Suspense fallback={null}>
      <StoreProvider mode="admin">
        <AdminShell>{children}</AdminShell>
      </StoreProvider>
    </Suspense>
  );
}

function AdminShell({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isAuthenticated, userResolved, logout, theme, toggleTheme } = useStore();

  /* route guard — strictly permission-based via user.permissions (authApi.me()).
     Gate on userResolved so admin renders immediately after /me without waiting
     on storefront cart/favorites/catalog state. */
  const allowedAdmin = isAuthenticated && hasAnyAdminAccess(user);
  const allowedRoute = allowedAdmin && canAccessAdminRoute(user, pathname);

  useEffect(() => {
    if (!userResolved) return;
    if (!allowedAdmin) {
      router.replace('/access-denied?need=admin');
      return;
    }
    if (!allowedRoute) {
      const fallback = firstPermittedAdminPath(user);
      if (pathname === '/admin' && fallback !== '/admin') {
        router.replace(fallback);
      } else {
        router.replace('/access-denied?need=' + encodeURIComponent(routeKeyFromPath(pathname)));
      }
    }
  }, [userResolved, allowedAdmin, allowedRoute, pathname, user, router]);

  const [collapsed, setCollapsed] = useState(false);
  const [mobOpen, setMobOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQ, setCmdQ] = useState('');
  const notifRef = useRef(null);
  useEffect(() => {
    const onGlobalKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((o) => !o);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
      }
    };
    document.addEventListener('keydown', onGlobalKey);
    return () => document.removeEventListener('keydown', onGlobalKey);
  }, []);
  useEffect(() => {
    if (!notifOpen) return;
    const onDoc = (e) => { if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setNotifOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [notifOpen]);

  const [acctOpen, setAcctOpen] = useState(false);

  const [notifs, setNotifs] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const mapNotification = (n) => {
    const sev = String(n.severity || 'info').toLowerCase();
    const tint = sev === 'error' || sev === 'critical' ? 'red' : sev === 'warning' ? 'amber' : sev === 'success' ? 'green' : 'blue';
    const ic = sev === 'error' || sev === 'critical' || sev === 'warning' ? 'alert' : 'bell';
    const actionUrl = n.action?.url || n.action?.path || null;
    return {
      id: n.id,
      title: n.title || 'Notification',
      body: n.message || '',
      time: n.created_at ? new Date(n.created_at).toLocaleString() : '',
      read: Boolean(n.read_at),
      tint,
      ic,
      url: typeof actionUrl === 'string' && actionUrl.startsWith('/') ? actionUrl : null,
    };
  };

  useEffect(() => {
    if (!allowedAdmin) return;
    let cancelled = false;
    adminNotificationsApi.list({ per_page: 20 })
      .then((res) => {
        if (cancelled) return;
        const items = Array.isArray(res?.items) ? res.items : Array.isArray(res?.data?.items) ? res.data.items : [];
        setNotifs(items.map(mapNotification));
        const uc = res?.unread_count ?? res?.data?.unread_count;
        if (typeof uc === 'number') setUnreadCount(uc);
        else setUnreadCount(items.filter((x) => !x.read_at).length);
      })
      .catch(() => {
        // Ignore 403/network errors for staff without notifications.read
      });
    return () => { cancelled = true; };
  }, [allowedAdmin]);

  const adminName = user?.username || [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.email || 'Admin';
  const primaryRole = user?.roles?.[0]?.display_name || user?.roles?.[0]?.name || user?.role || 'Staff';
  const adm = {
    name: adminName,
    role: String(primaryRole).replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    initials: adminName.slice(0, 2).toUpperCase(),
    email: user?.email || '',
  };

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
  if (!allowedAdmin || !allowedRoute) return null;

  const unread = Math.max(unreadCount, notifs.filter(n => !n.read).length);
  const counts = { orders: 0, affiliates: 0 };
  const navGroups = visibleAdminNav(user);

  const goTo = (key) => {
    const target = pathForKey(key);
    if (target !== pathname && typeof window !== 'undefined') window.dispatchEvent(new Event('lim:nav-start'));
    router.push(target);
    setMobOpen(false);
  };
  const notifClick = async (i, nf) => {
    if (!nf.read) {
      setNotifs(ns => ns.map((x, j) => j === i ? { ...x, read: true } : x));
      setUnreadCount(c => Math.max(0, c - 1));
      if (nf.id) {
        adminNotificationsApi.markRead(nf.id).catch(() => {});
      }
    }
    if (nf.url) {
      router.push(nf.url);
      setMobOpen(false);
    } else if (nf.go) {
      const target = pathForKey(nf.go);
      router.push(nf.match ? target + '?highlight=' + encodeURIComponent(nf.match) : target);
      setMobOpen(false);
    }
    setNotifOpen(false);
  };
  const markAllNotifsRead = async () => {
    setNotifs(ns => ns.map(n => ({ ...n, read: true })));
    setUnreadCount(0);
    adminNotificationsApi.markAllRead().catch(() => {});
  };
  const signOut = async () => {
    try { await logout(); } catch (e) {}
    router.push('/');
  };

  return (
    <AdminToastProvider>
      <div className={'adm' + (collapsed ? ' collapsed' : '') + (mobOpen ? ' mobopen' : '')}>
        {mobOpen && <div className="adm-scrim" onClick={() => setMobOpen(false)} />}
        <aside className="adm-side">
          <div className="adm-brand">
            <img src="/assets/logo.png" alt="Limitra" />
            <span className="adm-badge">Admin</span>
            <button className="adm-collapse-btn" onClick={() => setCollapsed(c => !c)} aria-label="Collapse sidebar" title="Collapse sidebar"><Icon name="chevleft" size={17} /></button>
          </div>
          <nav className="adm-nav">
            {navGroups.map(([grp, items]) => (
              <div key={grp}>
                <div className="adm-nav-grp">{grp}</div>
                {items.map(([key, label, ic]) => {
                  const base = pathForKey(key);
                  const on = key === 'dashboard'
                    ? pathname === base
                    : pathname === base || pathname.startsWith(base + '/');
                  return (
                    <button key={key} className={'adm-link' + (on ? ' on' : '')} onClick={() => goTo(key)} title={label}>
                      <Icon name={ic} size={18} /><span>{label}</span>
                      {counts[key] ? <span className="adm-count">{counts[key]}</span> : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </aside>

        <div className="adm-main">
          <div className="adm-top">
            <button className="adm-burger" onClick={() => { if (window.matchMedia('(max-width: 860px)').matches) setMobOpen(o => !o); else setCollapsed(c => !c); }} aria-label="Toggle menu"><Icon name="menu" size={20} /></button>
            <button type="button" className="adm-cmd-btn" onClick={() => { setCmdQ(''); setCmdOpen(true); }} title="Quick jump (Ctrl+K)">
              <Icon name="search" size={15} />
              <span>Quick jump…</span>
              <span className="adm-cmd-kbd">⌘K</span>
            </button>
            <div className="adm-top-actions">
              <Link className="adm-icon-btn" href="/" title="View store"><Icon name="store" size={19} /></Link>
              <button className="adm-icon-btn" onClick={toggleTheme} title="Theme"><Icon name={theme === 'dark' ? 'sun' : 'moon'} size={19} /></button>
              <div className="adm-notif-wrap" ref={notifRef}>
                <button className={'adm-icon-btn' + (notifOpen ? ' on' : '')} onClick={() => setNotifOpen(o => !o)} title="Notifications"><Icon name="bell" size={19} />{unread > 0 && <span className="adm-dot" />}</button>
                {notifOpen && (
                  <>
                    <div className="adm-notif-scrim" onClick={() => setNotifOpen(false)} />
                    <div className="adm-notif" role="menu">
                      <div className="adm-notif-h"><b>Notifications</b><button className="link-btn" onClick={markAllNotifsRead}>Mark all read</button></div>
                      <div className="adm-notif-list">
                        {notifs.length === 0
                          ? <div style={{ padding: '24px 20px', textAlign: 'center', color: 'var(--text-faint)', fontSize: 13.5 }}>No notifications yet.</div>
                          : notifs.map((nf, i) => (
                          <button key={i} className={'adm-notif-item' + (nf.read ? '' : ' unread')} onClick={() => notifClick(i, nf)}>
                            <span className={'adm-notif-ic ' + nf.tint}><Icon name={nf.ic} size={15} /></span>
                            <div className="adm-notif-txt"><b>{nf.title}</b><small>{nf.body}</small><span className="adm-notif-time">{nf.time}</span></div>
                            {!nf.read && <span className="adm-notif-unread" />}
                          </button>
                        ))}
                      </div>
                      <div className="adm-notif-f"><a onClick={() => { setNotifOpen(false); router.push('/admin/activity'); }} style={{ cursor: 'pointer' }}>View all activity</a></div>
                    </div>
                  </>
                )}
              </div>
              <div className="adm-acct-wrap">
                <button className="adm-avatar" onClick={() => setAcctOpen(o => !o)}>{adm.initials}</button>
                {acctOpen && (
                  <>
                    <div className="adm-notif-scrim" onClick={() => setAcctOpen(false)} />
                    <div className="adm-acct" role="menu">
                      <div className="adm-acct-head"><span className="adm-avatar" style={{ width: 42, height: 42 }}>{adm.initials}</span><div><b>{adm.name}</b><small>{adm.email}</small></div></div>
                      <div className="adm-acct-role"><span className="adm-pill info">{adm.role}</span></div>
                      <button className="adm-acct-item" onClick={() => { router.push('/admin/roles'); setAcctOpen(false); }}><Icon name="lock" size={16} /> Roles &amp; access</button>
                      <button className="adm-acct-item" onClick={() => { router.push('/admin/settings'); setAcctOpen(false); }}><Icon name="edit" size={16} /> Website settings</button>
                      <button className="adm-acct-item danger" onClick={signOut}><Icon name="lock" size={16} /> Sign out</button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="adm-body" onClick={(e) => { const go = e.target.closest('[data-go]'); if (go) goTo(go.getAttribute('data-go')); }}>
            <Suspense fallback={null}>{children}</Suspense>
          </div>
        </div>
      </div>
      {cmdOpen && (
        <div className="adm-cmd-scrim" onClick={() => setCmdOpen(false)}>
          <div className="adm-cmd" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Quick jump">
            <div className="adm-cmd-in">
              <Icon name="search" size={17} className="muted" />
              <input
                autoFocus
                placeholder="Jump to any admin screen…"
                value={cmdQ}
                onChange={(e) => setCmdQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const flat = navGroups.flatMap(([grp, items]) => items.map(([key, label, ic]) => ({ grp, key, label, ic })));
                    const match = flat.find((x) => x.label.toLowerCase().includes(cmdQ.trim().toLowerCase()) || x.grp.toLowerCase().includes(cmdQ.trim().toLowerCase()));
                    if (match) { goTo(match.key); setCmdOpen(false); }
                  }
                }}
              />
              <button type="button" className="adm-cmd-kbd" onClick={() => setCmdOpen(false)}>ESC</button>
            </div>
            <div className="adm-cmd-list">
              {navGroups
                .flatMap(([grp, items]) => items.map(([key, label, ic]) => ({ grp, key, label, ic })))
                .filter((x) => !cmdQ.trim() || x.label.toLowerCase().includes(cmdQ.trim().toLowerCase()) || x.grp.toLowerCase().includes(cmdQ.trim().toLowerCase()))
                .map((x) => (
                  <button
                    key={x.key}
                    type="button"
                    className={'adm-cmd-item' + (pathname === pathForKey(x.key) ? ' on' : '')}
                    onClick={() => { goTo(x.key); setCmdOpen(false); }}
                  >
                    <Icon name={x.ic} size={16} />
                    <span>{x.label}</span>
                    <small>{x.grp}</small>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}
    </AdminToastProvider>
  );
}
