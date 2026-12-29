'use client';
/* Shared chart/KPI primitives — used across Admin, Affiliate, and Store dashboards. */
import { Icon } from '@/components/icons/Icon';

export function Kpi({ ic, tint, label, val, delta, up, sub }) {
  return (
    <div className="kpi">
      <div className="kpi-top">
        <span className="kpi-ic" style={{ background: tint + '22', color: tint }}><Icon name={ic} size={19} /></span>
        {delta && <span className={'kpi-delta ' + (up ? 'up' : 'down')}>{up ? '▲' : '▼'} {delta}</span>}
      </div>
      <div className="kpi-val">{val}</div>
      <div className="kpi-label">{label}</div>
      {sub && <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 4 }}>{sub}</div>}
    </div>);
}

export function BarChart({ data, labels, alt, formatValue }) {
  const safeData = Array.isArray(data) ? data.map((v) => Number(v) || 0) : [];
  const max = Math.max(0, ...safeData.map((v) => Math.abs(v)));
  if (max === 0) return <div className="chart-empty">No data yet</div>;
  return (
    <div className="bars">
      {safeData.map((v, i) => {
        const pct = Math.max(v !== 0 ? 4 : 0, (Math.abs(v) / max) * 100);
        const title = formatValue ? formatValue(v) : String(v);
        const isNeg = v < 0;
        return (
          <div className="bar-col" key={i}>
            <div
              className={'bar' + (alt && i === safeData.length - 1 ? ' alt' : '')}
              style={{
                height: pct + '%',
                ...(isNeg ? { background: 'linear-gradient(#E5484D, rgba(229,72,77,0.55))' } : {}),
              }}
              title={`${labels?.[i] ?? ''}: ${title}`}
            />
            <small>{labels?.[i] ?? ''}</small>
          </div>
        );
      })}
    </div>);
}

function defaultCompact(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

export function Donut({ segments, centerLabel = 'visits', formatTotal }) {
  const list = (Array.isArray(segments) ? segments : []).map((x) => ({
    label: x?.label ?? '',
    v: Number(x?.v ?? x?.value ?? 0) || 0,
    c: x?.c ?? x?.color ?? '#0438B6',
    displayValue: x?.displayValue,
  }));
  const total = list.reduce((s, x) => s + x.v, 0);
  if (total === 0) return <div className="chart-empty">No data yet</div>;
  const stops = list.reduce((state, s) => {
    const start = (state.acc / total) * 360;
    const nextAcc = state.acc + s.v;
    const end = (nextAcc / total) * 360;
    return { acc: nextAcc, parts: [...state.parts, `${s.c} ${start}deg ${end}deg`] };
  }, { acc: 0, parts: [] }).parts.join(', ');
  const centerVal = formatTotal ? formatTotal(total) : defaultCompact(total);
  return (
    <div className="donut-wrap">
      <div className="donut" style={{ background: `conic-gradient(${stops})` }}>
        <div className="donut-c"><b>{centerVal}</b><small>{centerLabel}</small></div>
      </div>
      <div className="legend">
        {list.map((s, i) => (
          <div className="legend-row" key={i}>
            <span className="legend-dot" style={{ background: s.c }} />
            <span>{s.label}</span>
            <b>{s.displayValue ?? s.v.toLocaleString()}</b>
            <span className="legend-pct">{Math.round((s.v / total) * 100)}%</span>
          </div>
        ))}
      </div>
    </div>);
}

export const STATUS_CLS = {
  Pending: 'warn',
  'Pending payment': 'warn',
  Confirmed: 'info',
  Processing: 'info',
  Shipped: 'info',
  Delivered: 'ok',
  Completed: 'ok',
  'In transit': 'info',
  Cancelled: 'bad',
  Refunded: 'muted',
};
