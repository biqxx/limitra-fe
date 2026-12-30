'use client';
/* Admin Overview & Sales Intelligence Analytics — wired to /admin/dashboard, /admin/orders, and /analytics/*. */
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/icons/Icon';
import { Thumb, REAL_IMG } from '@/components/ui/Shared';
import { useStore } from '@/components/store/StoreProvider';
import { naira } from '@/lib/data';
import { adminAnalyticsApi, adminOrdersApi, adminSystemApi } from '@/lib/api/endpoints';
import { Kpi, BarChart, Donut, STATUS_CLS } from '@/components/charts/Charts';
import { EmptyState } from './AdminShared';

function fmtPct(v) {
  const n = Number(v) || 0;
  return `${Math.abs(n).toFixed(1)}%`;
}

function localYmd(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function fmtDateRange(preset) {
  const now = new Date();
  const to = localYmd(now);
  if (preset === 'This Month') {
    const from = localYmd(new Date(now.getFullYear(), now.getMonth(), 1));
    return { from, to };
  }
  if (preset === '7 Days') {
    return { from: localYmd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)), to };
  }
  if (preset === '90 Days') {
    return { from: localYmd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 89)), to };
  }
  if (preset === 'This Year') {
    const from = localYmd(new Date(now.getFullYear(), 0, 1));
    return { from, to };
  }
  if (preset === 'All Time') {
    return { from: '2024-01-01', to };
  }
  return { from: localYmd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29)), to };
}

function overviewRangeParams(range) {
  const now = new Date();
  const to = localYmd(now);
  if (range === 'week') {
    return { from: localYmd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)), to, group_by: 'day' };
  }
  if (range === 'year') {
    return { from: localYmd(new Date(now.getFullYear(), 0, 1)), to, group_by: 'month' };
  }
  return { from: localYmd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29)), to, group_by: 'day' };
}

function shortPeriodLabel(raw) {
  const s = String(raw ?? '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.slice(5);
  if (/^\d{4}-\d{2}$/.test(s)) return s.slice(2);
  return s.slice(0, 8);
}

function RevenueProfitChart({ salesData, range, onRange }) {
  const [metric, setMetric] = useState('revenue');
  const series = Array.isArray(salesData?.chart) ? salesData.chart
    : Array.isArray(salesData?.series) ? salesData.series : [];

  const cur = useMemo(() => {
    if (series.length === 0) return { data: [], labels: [] };
    return {
      data: series.map((pt) => Number(
        metric === 'profit'
          ? (pt.profit ?? 0)
          : (pt.revenue ?? pt.orders_revenue ?? pt.total ?? pt.value ?? pt.amount ?? 0)
      )),
      labels: series.map((pt, i) => shortPeriodLabel(pt.label ?? pt.period ?? pt.date ?? i + 1)),
    };
  }, [series, metric]);

  const sum = cur.data.reduce((a, b) => a + b, 0);

  return (
    <div className="panel">
      <div className="panel-h" style={{ flexWrap: 'wrap' }}>
        <div className="row" style={{ gap: 10, alignItems: 'center' }}>
          <h3>{metric === 'profit' ? 'Profit' : 'Revenue'}</h3>
          <span className={'adm-pill ' + (metric === 'profit' ? 'ok' : 'info')}>{naira(sum)}</span>
        </div>
        <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="seg">
            <button className={metric === 'revenue' ? 'on' : ''} onClick={() => setMetric('revenue')}>Revenue</button>
            <button className={metric === 'profit' ? 'on' : ''} onClick={() => setMetric('profit')}>Profit</button>
          </div>
          <div className="seg">
            {['week', 'month', 'year'].map((r) => (
              <button key={r} className={range === r ? 'on' : ''} onClick={() => onRange(r)}>
                {r[0].toUpperCase() + r.slice(1)}
              </button>
            ))}
          </div>
        </div>
      </div>
      <BarChart data={cur.data} labels={cur.labels} alt={metric === 'profit'} formatValue={naira} />
    </div>
  );
}

export function AdminOverview() {
  useStore();
  const router = useRouter();
  const [dash, setDash] = useState(null);
  const [orders, setOrders] = useState([]);
  const [traffic, setTraffic] = useState([]);
  const [salesRange, setSalesRange] = useState('month');
  const [salesData, setSalesData] = useState(null);

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      adminSystemApi.dashboard(),
      adminOrdersApi.list({ per_page: 6 }),
      adminAnalyticsApi.traffic(),
    ]).then(([dRes, oRes, tRes]) => {
      if (cancelled) return;
      if (dRes.status === 'fulfilled') setDash(dRes.value?.data ?? dRes.value);
      if (oRes.status === 'fulfilled') {
        const list = oRes.value?.items ?? oRes.value?.data?.items ?? oRes.value?.data ?? [];
        if (Array.isArray(list)) setOrders(list);
      }
      if (tRes.status === 'fulfilled') {
        const tData = tRes.value?.data ?? tRes.value;
        const rawSegs = Array.isArray(tData?.sources) ? tData.sources : Array.isArray(tData?.channels) ? tData.channels : [];
        const colors = ['#0438B6', '#F67208', '#1F8A5B', '#7A5AE0', '#D6247C'];
        setTraffic(rawSegs.slice(0, 5).map((s, idx) => ({
          label: s.source || s.channel || s.name || `Source ${idx + 1}`,
          value: Number(s.sessions ?? s.count ?? s.visits ?? s.value ?? 0),
          color: colors[idx % colors.length],
        })));
      }
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    adminAnalyticsApi.sales(overviewRangeParams(salesRange))
      .then((res) => { if (!cancelled) setSalesData(res?.data ?? res); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [salesRange]);

  const m = dash?.metrics ?? dash ?? {};
  const mtd = dash?.this_month ?? {};

  const revenue = Number(m.total_revenue ?? 0);
  const profit = Number(m.total_profit ?? 0);
  const netProfit = Number(m.net_profit ?? profit);
  const grossMargin = Number(m.gross_margin_pct ?? 0);
  const totalOrders = Number(m.total_orders ?? 0);
  const paidOrders = Number(m.paid_orders ?? 0);
  const totalCustomers = Number(m.total_customers ?? 0);
  const newCustomersMtd = Number(m.new_customers_this_month ?? mtd.new_customers ?? 0);
  const totalProducts = Number(m.total_products ?? m.active_products ?? 0);
  const activeProducts = Number(m.active_products ?? 0);
  const draftProducts = Number(m.draft_products ?? 0);
  const pending = Number(m.pending_orders ?? 0);
  const completed = Number(m.completed_orders ?? 0);
  const fulfilmentRate = Number(m.fulfilment_rate_pct ?? 0);
  const partnerSales = Number(m.partner_sales ?? m.affiliate_sales ?? 0);

  const mtdRev = Number(mtd.revenue ?? 0);
  const mtdOrders = Number(mtd.orders ?? 0);

  const kpis = [
    {
      ic: 'dollar', tint: '#1F8A5B', label: 'Total Revenue',
      val: dash ? naira(revenue) : '—',
      delta: mtd.revenue_change_pct ? fmtPct(mtd.revenue_change_pct) : '',
      up: Number(mtd.revenue_change_pct ?? 0) >= 0,
      sub: dash ? `This month: ${naira(mtdRev)}` : '',
    },
    {
      ic: 'wallet', tint: '#0E9F6E', label: 'Total Profit',
      val: dash ? naira(profit) : '—',
      delta: grossMargin !== 0 ? `${Math.abs(grossMargin).toFixed(1)}% margin` : '',
      up: profit >= 0 && grossMargin >= 0,
      sub: dash ? `Net profit: ${naira(netProfit)}` : '',
    },
    {
      ic: 'truck', tint: '#0438B6', label: 'Total Orders',
      val: dash ? totalOrders.toLocaleString() : '—',
      delta: mtd.orders_change_pct ? fmtPct(mtd.orders_change_pct) : '',
      up: Number(mtd.orders_change_pct ?? 0) >= 0,
      sub: dash ? `${paidOrders} paid · ${mtdOrders} this month` : '',
    },
    {
      ic: 'user', tint: '#7A5AE0', label: 'Total Customers',
      val: dash ? totalCustomers.toLocaleString() : '—',
      delta: newCustomersMtd > 0 ? `+${newCustomersMtd} mo` : '',
      up: true,
      sub: dash ? `${newCustomersMtd} joined this month` : '',
    },
    {
      ic: 'bag', tint: '#F67208', label: 'Total Products',
      val: dash ? totalProducts.toLocaleString() : '—',
      delta: '',
      up: true,
      sub: dash ? `${activeProducts.toLocaleString()} active · ${draftProducts.toLocaleString()} draft` : '',
    },
    {
      ic: 'clock', tint: '#F5A623', label: 'Pending Orders',
      val: dash ? pending.toLocaleString() : '—',
      delta: '',
      up: false,
      sub: 'Awaiting fulfilment',
    },
    {
      ic: 'check', tint: '#1F8A5B', label: 'Completed Orders',
      val: dash ? completed.toLocaleString() : '—',
      delta: fulfilmentRate > 0 ? `${fulfilmentRate}%` : '',
      up: true,
      sub: dash ? `${fulfilmentRate}% fulfilment rate` : '',
    },
    {
      ic: 'share', tint: '#0E9BD6', label: 'Partner & Affiliate Sales',
      val: dash ? naira(partnerSales) : '—',
      delta: '',
      up: true,
      sub: 'Affiliates & Creator Stores',
    },
  ];

  const topProducts = Array.isArray(dash?.top_selling_products) ? dash.top_selling_products : [];

  return (
    <>
      <div className="adm-h"><div><h1>Dashboard</h1><p>Welcome back, here’s how Limitra is performing today.</p></div>
        <div className="adm-h-actions">
          <button className="adm-btn ghost" onClick={() => router.push('/admin/analytics')}><Icon name="spark" size={15} /> Full analytics</button>
          <button className="adm-btn ghost" onClick={() => router.push('/admin/reports')}><Icon name="download" size={15} /> Export</button>
          <button className="adm-btn primary" onClick={() => router.push('/admin/products')}><Icon name="plus" size={15} /> Add product</button>
        </div>
      </div>
      <div className="kpi-grid">{kpis.map((k, i) => <Kpi key={i} {...k} />)}</div>
      <div className="adm-row c2">
        <RevenueProfitChart salesData={salesData} range={salesRange} onRange={setSalesRange} />
        <div className="panel">
          <div className="panel-h"><h3>Traffic sources</h3></div>
          <Donut segments={traffic} centerLabel="sessions" />
        </div>
      </div>
      <div className="adm-row c2">
        <div className="panel">
          <div className="panel-h"><h3>Recent orders</h3><button className="adm-btn ghost" onClick={() => router.push('/admin/orders')} style={{ cursor: 'pointer' }}>View all</button></div>
          <div className="adm-table-wrap"><table className="adm-table"><thead><tr><th>Order</th><th>Customer</th><th>Status</th><th>Total</th></tr></thead>
            <tbody>{orders.slice(0, 6).map((o) => {
              const st = String(o.status || 'pending');
              const stLabel = st.charAt(0).toUpperCase() + st.slice(1).replace(/_/g, ' ');
              const cust = o.customer_name || o.customer?.name || o.user?.username || o.user?.email || 'Customer';
              return (
                <tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => router.push('/admin/orders')}>
                  <td data-label="Order"><b style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 13.5 }}>{o.order_number || o.number || `#${o.id}`}</b></td>
                  <td data-label="Customer">
                    <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                      <span className="adm-li-av" style={{ width: 28, height: 28, fontSize: 11 }}>{String(cust).slice(0, 2).toUpperCase()}</span>
                      <span>{cust}</span>
                    </div>
                  </td>
                  <td data-label="Status"><span className={'adm-pill ' + (STATUS_CLS[stLabel] || 'muted')}>{stLabel}</span></td>
                  <td data-label="Total"><b>{naira(Number(o.order_total ?? (Number(o.total ?? o.total_amount ?? 0) + Number(o.credit_total ?? 0))))}</b></td>
                </tr>
              );
            })}</tbody>
          </table>{orders.length === 0 && <EmptyState icon="truck" title="No orders yet" description="New customer orders will appear here as soon as they are placed." />}</div>
        </div>
        <div className="panel">
          <div className="panel-h"><h3>Top selling products</h3><button className="adm-btn ghost" onClick={() => router.push('/admin/analytics')} style={{ cursor: 'pointer' }}>Details</button></div>
          <div className="adm-list">
            {topProducts.length === 0
              ? <div style={{ padding: '18px 4px', textAlign: 'center', color: 'var(--text-faint)' }}>{dash ? 'No sales recorded yet.' : 'Loading top products…'}</div>
              : topProducts.map((p, idx) => (
                <div className="adm-li" key={p.product_id || idx}>
                  <span className="adm-prod-thumb"><Thumb product={{ id: p.product_id, name: p.name }} src={p.image || REAL_IMG[p.product_id]} /></span>
                  <div className="adm-li-main">
                    <b style={{ fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</b>
                    <small>
                      {p.units_sold > 0
                        ? `${p.units_sold.toLocaleString()} sold · Profit ${naira(Number(p.profit || 0))}`
                        : `${(p.reviews || 0).toLocaleString()} reviews · ${Number(p.rating || 0).toFixed(1)}★`}
                    </small>
                  </div>
                  <b style={{ fontFamily: 'var(--font-display)' }}>{naira(Number(p.units_sold > 0 ? p.revenue : p.price))}</b>
                </div>
              ))}
          </div>
        </div>
      </div>
    </>
  );
}

/* ==================== FULL SALES & GROWTH ANALYTICS ==================== */
const RANGE_PRESETS = ['This Month', '7 Days', '30 Days', '90 Days', 'This Year', 'All Time'];

function MetricRow({ label, value, muted, bold, accent }) {
  return (
    <div className="row between" style={{ padding: '9px 0', borderBottom: '1px solid var(--border)', fontSize: 13.5 }}>
      <span style={{ color: muted ? 'var(--text-faint)' : 'var(--text-muted)', fontWeight: bold ? 700 : 500 }}>{label}</span>
      <b style={{ fontFamily: 'var(--font-display)', color: accent || 'var(--text)', fontWeight: bold ? 700 : 600 }}>{value}</b>
    </div>
  );
}

export function AdminAnalytics() {
  const [range, setRange] = useState('This Month');
  const [gran, setGran] = useState('Daily');
  const [chartMetric, setChartMetric] = useState('revenue');
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState(null);
  const [sales, setSales] = useState(null);
  const [customers, setCustomers] = useState(null);
  const [prodStats, setProdStats] = useState(null);
  const [conv, setConv] = useState(null);
  const [traffic, setTraffic] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const { from, to } = fmtDateRange(range);
    const group_by = gran === 'Daily' ? 'day' : gran === 'Monthly' ? 'month' : 'week';

    Promise.allSettled([
      adminAnalyticsApi.overview({ from, to, group_by }),
      adminAnalyticsApi.sales({ from, to, group_by }),
      adminAnalyticsApi.customers({ from, to }),
      adminAnalyticsApi.products({ from, to }),
      adminAnalyticsApi.conversion({ from, to }),
      adminAnalyticsApi.traffic({ from, to }),
    ]).then(([oRes, sRes, cRes, pRes, cvRes, trRes]) => {
      if (cancelled) return;
      if (oRes.status === 'fulfilled') setOverview(oRes.value?.data ?? oRes.value);
      if (sRes.status === 'fulfilled') setSales(sRes.value?.data ?? sRes.value);
      if (cRes.status === 'fulfilled') setCustomers(cRes.value?.data ?? cRes.value);
      if (pRes.status === 'fulfilled') setProdStats(pRes.value?.data ?? pRes.value);
      if (cvRes.status === 'fulfilled') setConv(cvRes.value?.data ?? cvRes.value);
      if (trRes.status === 'fulfilled') setTraffic(trRes.value?.data ?? trRes.value);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [gran, range]);

  const mtd = overview?.this_month ?? {};
  const mtdTrends = mtd.trends ?? {};
  const sSum = sales?.summary ?? {};
  const oSum = overview?.summary ?? {};
  const cSum = customers?.summary ?? {};
  const rates = conv?.rates ?? {};
  const funnel = Array.isArray(conv?.funnel) ? conv.funnel : [];
  const channels = Array.isArray(sales?.channels) ? sales.channels : [];
  const categories = Array.isArray(sales?.categories) ? sales.categories : Array.isArray(prodStats?.categories) ? prodStats.categories : [];
  const payHealth = sales?.payment_health ?? {};
  const pipeline = sales?.pipeline ?? {};

  const series = Array.isArray(sales?.chart) ? sales.chart : Array.isArray(overview?.chart) ? overview.chart : [];
  const chartData = useMemo(() => {
    if (series.length === 0) return { data: [], labels: [] };
    return {
      data: series.map((pt) => Number(
        chartMetric === 'profit'
          ? (pt.profit ?? 0)
          : chartMetric === 'orders'
            ? (pt.orders_placed ?? 0)
            : (pt.revenue ?? pt.orders_revenue ?? 0)
      )),
      labels: series.map((pt, i) => shortPeriodLabel(pt.period ?? pt.date ?? i + 1)),
    };
  }, [series, chartMetric]);

  const custSegments = useMemo(() => {
    const nb = Number(cSum.new_buyers ?? 0);
    const rb = Number(cSum.returning_users ?? 0);
    if (nb === 0 && rb === 0) return [];
    return [
      { label: 'New buyers', value: nb, color: '#0438B6' },
      { label: 'Returning buyers', value: rb, color: '#1F8A5B' },
    ];
  }, [cSum.new_buyers, cSum.returning_users]);

  const trafficSegments = useMemo(() => {
    const raw = Array.isArray(traffic?.sources) ? traffic.sources : [];
    const colors = ['#0438B6', '#F67208', '#1F8A5B', '#7A5AE0', '#D6247C'];
    return raw.slice(0, 5).map((s, idx) => ({
      label: s.source || `Source ${idx + 1}`,
      value: Number(s.sessions ?? s.count ?? 0),
      color: colors[idx % colors.length],
    }));
  }, [traffic]);

  const topSelling = Array.isArray(prodStats?.top_selling) ? prodStats.top_selling : [];
  const mostProfitable = Array.isArray(prodStats?.most_profitable) ? prodStats.most_profitable : [];
  const mostViewed = Array.isArray(prodStats?.most_viewed) ? prodStats.most_viewed : [];
  const wishlisted = Array.isArray(prodStats?.wishlist_counts) ? prodStats.wishlist_counts : [];
  const lowPerf = Array.isArray(prodStats?.low_performing) ? prodStats.low_performing : [];
  const stockoutRisk = Array.isArray(prodStats?.stockout_risk) ? prodStats.stockout_risk : [];
  const vipCustomers = Array.isArray(customers?.top_clv_customers) ? customers.top_clv_customers : [];

  const renderRankedList = (list, emptyMsg, mode) => {
    if (list.length === 0) return <EmptyState icon="bag" title={emptyMsg} />;
    const metricOf = (x) => {
      if (mode === 'profit') return Math.max(0, Number(x.profit ?? 0));
      if (mode === 'views') return Number(x.views ?? x.view_count ?? 0);
      if (mode === 'wishlist') return Number(x.favourites ?? 0);
      if (mode === 'stock') return Number(x.stock ?? 0);
      return Number(x.units_sold ?? x.total_sold ?? 0);
    };
    const maxVal = Math.max(1, ...list.slice(0, 6).map(metricOf));
    return list.slice(0, 6).map((item, idx) => {
      const mVal = metricOf(item);
      const pct = Math.min(100, Math.round((mVal / maxVal) * 100));
      return (
        <div className="adm-li" key={item.product_id || item.id || idx} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
          <div className="row between" style={{ gap: 10 }}>
            <div className="adm-li-main" style={{ minWidth: 0 }}>
              <b style={{ fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'block' }}>
                {item.name || `Product #${item.product_id || idx + 1}`}
              </b>
              <small className="muted">
                {mode === 'sales' && `${Number(item.units_sold ?? 0)} sold · Profit ${naira(Number(item.profit ?? 0))} (${Number(item.margin_pct ?? 0)}%)`}
                {mode === 'profit' && `${Number(item.margin_pct ?? 0)}% margin · ${Number(item.units_sold ?? 0)} sold · Rev ${naira(Number(item.revenue ?? 0))}`}
                {mode === 'views' && `${Number(item.views ?? item.view_count ?? 0).toLocaleString()} views · ${Number(item.buyers ?? 0)} buyers (${Number(item.conversion_rate ?? 0)}% conv)`}
                {mode === 'wishlist' && `${Number(item.favourites ?? 0).toLocaleString()} saves · ${naira(Number(item.price ?? 0))}`}
                {mode === 'stock' && `0 sold in period · ${Number(item.stock ?? 0)} in stock · ${naira(Number(item.price ?? 0))}`}
              </small>
            </div>
            <b style={{ fontFamily: 'var(--font-display)', flex: 'none' }}>
              {mode === 'sales' && naira(Number(item.revenue ?? 0))}
              {mode === 'profit' && naira(Number(item.profit ?? 0))}
              {mode === 'views' && `${Number(item.conversion_rate ?? 0)}%`}
              {mode === 'wishlist' && `${Number(item.favourites ?? 0)} ♥`}
              {mode === 'stock' && `${Number(item.stock ?? 0)} left`}
            </b>
          </div>
          {mVal > 0 && (
            <div style={{ height: 4, borderRadius: 99, background: 'var(--surface-2)', overflow: 'hidden' }}>
              <div style={{ width: `${pct}%`, height: '100%', background: mode === 'profit' ? '#1F8A5B' : 'var(--primary)', borderRadius: 99 }} />
            </div>
          )}
        </div>
      );
    });
  };

  return (
    <>
      <div className="adm-h">
        <div>
          <h1>Sales &amp; Growth Analytics</h1>
          <p>Executive P&amp;L, profit margins, channel attribution, customer spend, and product intelligence.</p>
        </div>
        <div className="adm-h-actions" style={{ flexWrap: 'wrap' }}>
          <div className="seg" style={{ display: 'flex', gap: 4, background: 'var(--surface-2)', borderRadius: 'var(--r-pill)', padding: 3, flexWrap: 'wrap' }}>
            {RANGE_PRESETS.map((r) => (
              <button
                key={r}
                className={'adm-chip' + (range === r ? ' on' : '')}
                style={{ background: range === r ? '' : 'transparent', border: 'none' }}
                onClick={() => setRange(r)}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* SECTION 1: THIS MONTH EXECUTIVE SNAPSHOT (ALWAYS VISIBLE) */}
      <div style={{ marginBottom: 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <h3 style={{ fontSize: 14, textTransform: 'uppercase', letterSpacing: '.05em', color: 'var(--text-faint)' }}>
          This Month Snapshot (Month-to-Date vs. Last Month)
        </h3>
        {!loading && (
          <small className="muted">
            Projected month-end: <b>{naira(Number(mtd.projected_revenue ?? 0))}</b> rev · <b>{naira(Number(mtd.projected_profit ?? 0))}</b> profit
          </small>
        )}
      </div>
      <div className="kpi-grid">
        <Kpi
          ic="dollar" tint="#1F8A5B" label="Revenue This Month"
          val={loading && !overview ? '—' : naira(Number(mtd.revenue ?? 0))}
          delta={mtdTrends.revenue?.change_percent ? fmtPct(mtdTrends.revenue.change_percent) : ''}
          up={(mtdTrends.revenue?.change_percent ?? 0) >= 0}
          sub={`Daily avg: ${naira(Number(mtd.daily_avg_revenue ?? 0))}`}
        />
        <Kpi
          ic="wallet" tint="#0E9F6E" label="Profit This Month"
          val={loading && !overview ? '—' : naira(Number(mtd.profit ?? 0))}
          delta={mtd.gross_margin_pct ? `${Math.abs(Number(mtd.gross_margin_pct)).toFixed(1)}% margin` : ''}
          up={Number(mtd.profit ?? 0) >= 0 && Number(mtd.gross_margin_pct ?? 0) >= 0}
          sub={`Net MTD: ${naira(Number(mtd.net_profit ?? 0))}`}
        />
        <Kpi
          ic="cart" tint="#0438B6" label="Sales This Month"
          val={loading && !overview ? '—' : `${Number(mtd.orders ?? 0).toLocaleString()} orders`}
          delta={mtdTrends.orders?.change_percent ? fmtPct(mtdTrends.orders.change_percent) : ''}
          up={(mtdTrends.orders?.change_percent ?? 0) >= 0}
          sub={`${Number(mtd.units_sold ?? 0).toLocaleString()} units sold`}
        />
        <Kpi
          ic="user" tint="#7A5AE0" label="Customers This Month"
          val={loading && !overview ? '—' : `+${Number(mtd.new_customers ?? 0).toLocaleString()}`}
          delta={mtdTrends.new_customers?.change_percent ? fmtPct(mtdTrends.new_customers.change_percent) : ''}
          up={(mtdTrends.new_customers?.change_percent ?? 0) >= 0}
          sub={`Total customers: ${Number(mtd.total_customers ?? cSum.total_customers ?? 0).toLocaleString()}`}
        />
      </div>

      {/* SECTION 2: SELECTED RANGE P&L & UNIT ECONOMICS */}
      <div style={{ marginBottom: 8 }}>
        <h3 style={{ fontSize: 14, textTransform: 'uppercase', letterSpacing: '.05em', color: 'var(--text-faint)' }}>
          Financial Performance &amp; Unit Economics ({range})
        </h3>
      </div>
      <div className="kpi-grid">
        <Kpi
          ic="dollar" tint="#1F8A5B" label={`Gross Profit (${range})`}
          val={loading && !sales ? '—' : naira(Number(sSum.gross_profit ?? 0))}
          delta={sSum.gross_margin_pct ? `${Math.abs(Number(sSum.gross_margin_pct)).toFixed(1)}%` : ''}
          up={Number(sSum.gross_profit ?? 0) >= 0 && Number(sSum.gross_margin_pct ?? 0) >= 0}
          sub={`Net Profit: ${naira(Number(sSum.net_profit ?? 0))} (${Number(sSum.net_margin_pct ?? 0).toFixed(1)}%)`}
        />
        <Kpi
          ic="card" tint="#0438B6" label="Customer Avg Spending"
          val={loading && !customers ? '—' : naira(Number(cSum.customer_avg_spending ?? sSum.customer_avg_spending ?? 0))}
          delta=""
          up
          sub={`Avg order value: ${naira(Number(sSum.aov ?? oSum.aov ?? 0))}`}
        />
        <Kpi
          ic="spark" tint="#0E9BD6" label="Avg Profit / Order"
          val={loading && !sales ? '—' : naira(Number(sSum.avg_profit_per_order ?? 0))}
          delta=""
          up={Number(sSum.avg_profit_per_order ?? 0) >= 0}
          sub={`Basket size: ${Number(sSum.avg_items_per_order ?? 0)} items/order`}
        />
        <Kpi
          ic="eye" tint="#F67208" label="Visit → Order Conv."
          val={loading && !conv ? '—' : `${Number(rates.visit_to_order ?? oSum.conversion_rate ?? 0)}%`}
          delta=""
          up={Number(rates.visit_to_order ?? 0) > 0}
          sub={`Rev/visitor: ${naira(Number(sSum.revenue_per_visit ?? 0))}`}
        />
      </div>

      {/* REVENUE / PROFIT CHART + P&L WATERFALL */}
      <div className="adm-row c2">
        <div className="panel">
          <div className="panel-h" style={{ flexWrap: 'wrap' }}>
            <h3>Performance over time</h3>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <div className="seg">
                {[['revenue', 'Revenue'], ['profit', 'Profit'], ['orders', 'Orders']].map(([k, lbl]) => (
                  <button key={k} className={chartMetric === k ? 'on' : ''} onClick={() => setChartMetric(k)}>{lbl}</button>
                ))}
              </div>
              <div className="seg">
                {['Daily', 'Weekly', 'Monthly'].map((g) => (
                  <button key={g} className={gran === g ? 'on' : ''} onClick={() => setGran(g)}>{g}</button>
                ))}
              </div>
            </div>
          </div>
          <BarChart
            key={gran + range + chartMetric}
            data={chartData.data}
            labels={chartData.labels}
            alt={chartMetric === 'profit'}
            formatValue={chartMetric === 'orders' ? (v) => `${v} orders` : naira}
          />
        </div>

        <div className="panel">
          <div className="panel-h">
            <h3>Profit &amp; Loss Breakdown</h3>
            <span className="adm-pill muted">{Number(sSum.cost_coverage_pct ?? 0)}% COGS tracked</span>
          </div>
          <MetricRow label="Gross Item Sales" value={naira(Number(sSum.gross_sales ?? 0))} />
          <MetricRow label={`Discounts (${Number(sSum.discount_orders ?? 0)} orders · ${Number(sSum.discount_rate_pct ?? 0)}%)`} value={`-${naira(Number(sSum.discounts ?? 0))}`} muted />
          <MetricRow label="Net Item Revenue" value={naira(Number(sSum.net_item_revenue ?? 0))} bold />
          <MetricRow label="Cost of Goods Sold (Landed COGS)" value={`-${naira(Number(sSum.cogs ?? 0))}`} accent="#E5484D" />
          <MetricRow label={`Gross Profit (${Number(sSum.gross_margin_pct ?? 0).toFixed(1)}% margin)`} value={naira(Number(sSum.gross_profit ?? 0))} bold accent={Number(sSum.gross_profit ?? 0) >= 0 ? '#1F8A5B' : '#E5484D'} />
          <MetricRow label={`Refunds Deducted (${Number(sSum.refunded_orders ?? 0)} · ${Number(sSum.return_rate_pct ?? 0)}%)`} value={`-${naira(Number(sSum.refunds_deducted ?? sSum.refunds_amount ?? 0))}`} muted />
          <MetricRow label="Partner & Affiliate Commissions" value={`-${naira(Number(sSum.total_commissions ?? 0))}`} muted />
          <MetricRow label={`Net Profit (${Number(sSum.net_margin_pct ?? 0).toFixed(1)}% net margin)`} value={naira(Number(sSum.net_profit ?? 0))} bold accent={Number(sSum.net_profit ?? 0) >= 0 ? '#0E9F6E' : '#E5484D'} />
          <MetricRow label="Shipping Fees Collected" value={naira(Number(sSum.shipping_revenue ?? 0))} muted />
        </div>
      </div>

      {/* SECTION 3: CHANNELS, PAYMENT HEALTH & FULFILMENT PIPELINE */}
      <div className="adm-row c2">
        <div className="panel">
          <div className="panel-h"><h3>Sales by Channel</h3><small className="muted">Direct vs. Creators &amp; Affiliates</small></div>
          <div className="adm-table-wrap">
            <table className="adm-table" style={{ minWidth: 460 }}>
              <thead><tr><th>Channel</th><th>Orders</th><th>Revenue</th><th>Share</th><th>Commissions</th><th>Net Profit</th></tr></thead>
              <tbody>
                {channels.map((ch) => (
                  <tr key={ch.key}>
                    <td><b>{ch.channel}</b></td>
                    <td>{Number(ch.orders ?? 0).toLocaleString()}</td>
                    <td><b>{naira(Number(ch.revenue ?? 0))}</b></td>
                    <td><span className="adm-pill info">{Number(ch.share_pct ?? 0)}%</span></td>
                    <td className="muted">{naira(Number(ch.commissions ?? 0))}</td>
                    <td><b style={{ color: Number(ch.profit ?? 0) >= 0 ? 'var(--success)' : 'var(--red)' }}>{naira(Number(ch.profit ?? 0))}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel">
          <div className="panel-h"><h3>Payment &amp; Fulfilment Health</h3></div>
          <MetricRow label="Payment Success Rate" value={`${Number(payHealth.success_rate_pct ?? 0)}%`} accent="#1F8A5B" bold />
          <MetricRow
            label={`Failed / Abandoned Payments (${Number(payHealth.failed_count ?? 0)})`}
            value={naira(Number(payHealth.failed_value ?? 0))}
            accent={Number(payHealth.failed_count ?? 0) > 0 ? '#E5484D' : undefined}
          />
          <MetricRow label="Order Fulfilment Rate" value={`${Number(pipeline.fulfilment_rate_pct ?? 0)}%`} />
          <MetricRow label="Order Cancellation Rate" value={`${Number(pipeline.cancellation_rate_pct ?? 0)}%`} muted />
          {Array.isArray(payHealth.methods) && payHealth.methods.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <small className="muted" style={{ display: 'block', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Payment Methods</small>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {payHealth.methods.map((pm) => (
                  <span key={pm.method} className="adm-pill info" style={{ textTransform: 'capitalize' }}>
                    {pm.method.replace(/_/g, ' ')}: {pm.orders} ({naira(Number(pm.revenue ?? 0))})
                  </span>
                ))}
              </div>
            </div>
          )}
          {pipeline.statuses && Object.keys(pipeline.statuses).length > 0 && (
            <div style={{ marginTop: 14 }}>
              <small className="muted" style={{ display: 'block', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Order Pipeline</small>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {Object.entries(pipeline.statuses).map(([st, cnt]) => {
                  const lbl = st.charAt(0).toUpperCase() + st.slice(1).replace(/_/g, ' ');
                  return <span key={st} className={'adm-pill ' + (STATUS_CLS[lbl] || 'muted')}>{lbl}: {cnt}</span>;
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* SECTION 4: PRODUCT & CATEGORY INTELLIGENCE */}
      <div className="adm-row c3">
        <div className="panel">
          <div className="panel-h"><h3>Top Selling Products</h3></div>
          <div className="adm-list">{renderRankedList(topSelling, 'No paid sales in this period.', 'sales')}</div>
        </div>
        <div className="panel">
          <div className="panel-h"><h3>Most Profitable Products</h3></div>
          <div className="adm-list">{renderRankedList(mostProfitable, 'No profit data in this period.', 'profit')}</div>
        </div>
        <div className="panel">
          <div className="panel-h"><h3>Top Categories</h3></div>
          <div className="adm-list">
            {categories.length === 0
              ? <EmptyState icon="bag" title="No category sales yet." />
              : categories.slice(0, 6).map((cat, idx) => (
                <div className="adm-li" key={cat.category_id || idx} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                  <div className="row between" style={{ gap: 10 }}>
                    <div className="adm-li-main">
                      <b style={{ fontSize: 13.5 }}>{cat.name}</b>
                      <small className="muted">{cat.units_sold} units · Profit {naira(Number(cat.profit ?? 0))} ({Number(cat.margin_pct ?? 0)}%)</small>
                    </div>
                    <b>{naira(Number(cat.revenue ?? 0))}</b>
                  </div>
                  <div style={{ height: 4, borderRadius: 99, background: 'var(--surface-2)', overflow: 'hidden' }}>
                    <div style={{ width: `${Math.min(100, Number(cat.share_pct ?? 0))}%`, height: '100%', background: '#7A5AE0', borderRadius: 99 }} />
                  </div>
                </div>
              ))}
          </div>
        </div>
      </div>

      <div className="adm-row c3">
        <div className="panel">
          <div className="panel-h"><h3>Most Viewed &amp; Conversion</h3></div>
          <div className="adm-list">{renderRankedList(mostViewed, 'No product views yet.', 'views')}</div>
        </div>
        <div className="panel">
          <div className="panel-h"><h3>Most Wishlisted (Demand)</h3></div>
          <div className="adm-list">{renderRankedList(wishlisted, 'No wishlist activity yet.', 'wishlist')}</div>
        </div>
        <div className="panel">
          <div className="panel-h">
            <h3>{stockoutRisk.length > 0 ? 'Low-Stock Bestsellers' : 'Zero-Sale Inventory'}</h3>
          </div>
          <div className="adm-list">
            {stockoutRisk.length > 0
              ? renderRankedList(stockoutRisk, 'All bestsellers well stocked.', 'sales')
              : renderRankedList(lowPerf, 'No unsold inventory.', 'stock')}
          </div>
        </div>
      </div>

      {/* SECTION 5: CUSTOMER INTELLIGENCE & VIP LEADERBOARD */}
      <div className="adm-row c2">
        <div className="panel">
          <div className="panel-h"><h3>Top VIP Customers (Lifetime Spend)</h3><span className="adm-pill info">Activation: {Number(cSum.buyer_activation_rate ?? 0)}%</span></div>
          <div className="adm-table-wrap">
            <table className="adm-table" style={{ minWidth: 480 }}>
              <thead><tr><th>Customer</th><th>Orders</th><th>Lifetime Spend</th><th>Avg Order</th><th>Last Order</th></tr></thead>
              <tbody>
                {vipCustomers.map((c) => (
                  <tr key={c.user_id}>
                    <td>
                      <b>{c.name}</b>
                      {c.email && <small className="muted" style={{ display: 'block' }}>{c.email}</small>}
                    </td>
                    <td>{c.orders_count}</td>
                    <td><b>{naira(Number(c.lifetime_value ?? 0))}</b></td>
                    <td>{naira(Number(c.avg_order_value ?? 0))}</td>
                    <td className="muted">{c.last_order_at ? String(c.last_order_at).slice(0, 10) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {vipCustomers.length === 0 && <EmptyState icon="user" title="No paying customers yet" description="Top spending customers will appear here once paid orders come in." />}
          </div>
        </div>

        <div className="panel">
          <div className="panel-h"><h3>Customer Retention &amp; Spend</h3></div>
          <Donut segments={custSegments} centerLabel="buyers" />
          <div style={{ marginTop: 16 }}>
            <MetricRow label="Total Customers (All Time)" value={Number(cSum.total_customers ?? 0).toLocaleString()} bold />
            <MetricRow label={`New Signups (${range})`} value={Number(cSum.new_users ?? 0).toLocaleString()} />
            <MetricRow label="Repeat Purchase Rate" value={`${Number(cSum.repeat_rate ?? 0)}%`} accent="#1F8A5B" />
            <MetricRow label="Orders per Paying Customer" value={`${Number(cSum.orders_per_buyer ?? 0)}x`} />
            <MetricRow label="New vs. Returning Revenue" value={`${naira(Number(cSum.new_buyer_revenue ?? 0))} / ${naira(Number(cSum.returning_buyer_revenue ?? 0))}`} muted />
          </div>
        </div>
      </div>

      {/* SECTION 6: CONVERSION FUNNEL & TRAFFIC SOURCES */}
      <div className="adm-row c2">
        <div className="panel">
          <div className="panel-h">
            <h3>Shopping Conversion Funnel</h3>
            <span className="adm-pill warn">Cart abandonment: {Number(rates.cart_abandonment_rate ?? 0)}%</span>
          </div>
          {funnel.length === 0
            ? <EmptyState icon="eye" title="No funnel data yet" />
            : (
              <div style={{ display: 'grid', gap: 12 }}>
                {funnel.map((step) => {
                  const width = Math.max(step.count > 0 ? 4 : 0, Math.min(100, Number(step.rate ?? 0)));
                  return (
                    <div key={step.stage}>
                      <div className="row between" style={{ fontSize: 13.5, marginBottom: 4 }}>
                        <b>{step.stage}</b>
                        <span><b>{Number(step.count ?? 0).toLocaleString()}</b> <small className="muted">({Number(step.rate ?? 0)}%)</small></span>
                      </div>
                      <div style={{ height: 8, borderRadius: 99, background: 'var(--surface-2)', overflow: 'hidden' }}>
                        <div style={{ width: `${width}%`, height: '100%', background: 'linear-gradient(90deg, var(--primary), #0E9BD6)', borderRadius: 99 }} />
                      </div>
                    </div>
                  );
                })}
                <div className="row" style={{ gap: 12, marginTop: 6, flexWrap: 'wrap' }}>
                  <span className="adm-pill info">Add-to-cart: {Number(rates.add_to_cart_rate ?? 0)}%</span>
                  <span className="adm-pill ok">Checkout completion: {Number(rates.checkout_completion_rate ?? 0)}%</span>
                  <span className="adm-pill muted">Wishlist → Order: {Number(rates.favourite_to_order ?? 0)}%</span>
                </div>
              </div>
            )}
        </div>

        <div className="panel">
          <div className="panel-h"><h3>Traffic Sources ({range})</h3></div>
          <Donut segments={trafficSegments} centerLabel="sessions" />
        </div>
      </div>
    </>
  );
}
