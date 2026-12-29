'use client';
/* LIMITRA shared atoms — ported from legacy/components.jsx */
import { useState, useEffect, useRef, useId } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { Icon } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';
import { naira, CATEGORIES, REAL_IMG } from '@/lib/data';

export { REAL_IMG };

/* product image placeholder with category tint */
export function Placeholder({ product, label }) {
  const t = product?.tint || ['rgba(4,56,182,.08)', 'rgba(4,56,182,.04)'];
  return (
    <div className="ph" style={{ '--ph-a': t[0], '--ph-b': t[1] }}>
      <span>{(label || product?.shot || 'product') + '\nshot'}</span>
    </div>
  );
}

/* real-image-or-placeholder thumb */
export function Thumb({ product, src }) {
  const firstImage = product?.images?.[0];
  const image = src || (typeof firstImage === 'string' ? firstImage : firstImage?.url || firstImage?.path);
  if (image) return <img src={image} alt={product?.name || ''} loading="lazy" decoding="async" />;
  return <Placeholder product={product} />;
}

/* Generic shimmer block — the storefront-wide counterpart to Admin's
   .adm-skel/SkeletonRows (components/admin/AdminShared.jsx, styles/admin.css),
   which isn't loaded on public pages. Reuses the pre-existing (previously
   unused) .skel/@keyframes shimmer in styles/styles.css, which is loaded
   globally via app/layout.js, so any storefront page can drop this in without
   pulling in admin-only CSS. */
export function Skel({ width, height = 14, radius, style, className = '' }) {
  return (
    <div
      className={'skel ' + className}
      style={{ width, height, borderRadius: radius, ...style }}
    />
  );
}

/* A handful of shimmer lines of varying width, for simple text/paragraph
   loading states (profile fields, descriptions, etc.). */
export function SkeletonLines({ lines = 3, gap = 8 }) {
  return (
    <div style={{ display: 'grid', gap }}>
      {Array.from({ length: lines }).map((_, i) => (
        <Skel key={i} height={12} width={i === lines - 1 ? '55%' : `${85 - (i % 3) * 10}%`} />
      ))}
    </div>
  );
}

/* Mirrors ProductCard's .pcard/.thumb/.pc-body shape so a shop/related/
   wishlist grid keeps its real layout (and doesn't jump) while loading. */
export function ProductCardSkeleton() {
  return (
    <article className="pcard">
      <div className="thumb"><Skel height="100%" radius={0} style={{ position: 'absolute', inset: 0 }} /></div>
      <div className="pc-body">
        <Skel height={11} width="40%" />
        <Skel height={13} width="80%" style={{ marginTop: 6 }} />
        <Skel height={11} width="55%" style={{ marginTop: 8 }} />
        <Skel height={16} width="45%" style={{ marginTop: 8 }} />
      </div>
    </article>
  );
}

/* Drop-in grid of ProductCardSkeletons for "loading products" states — pass
   the same grid className the real grid uses (e.g. "grid-4") so spacing matches. */
export function ProductGridSkeleton({ count = 8, className = 'grid-4' }) {
  return (
    <div className={className}>
      {Array.from({ length: count }).map((_, i) => <ProductCardSkeleton key={i} />)}
    </div>
  );
}

export function Stars({ value = 0, size = 13 }) {
  return (
    <span className="stars" aria-label={value + ' stars'}>
      {[0, 1, 2, 3, 4].map(i => (
        <Icon key={i} name="star" size={size} fill={i < Math.round(value) ? 'currentColor' : 'var(--surface-3)'} />
      ))}
    </span>
  );
}

export function DiscountTimer({ endsAt, remainingSeconds, compact }) {
  const targetMs = endsAt ? new Date(endsAt).getTime() : null;
  const [secs, setSecs] = useState(null);

  useEffect(() => {
    const computeLeft = () => {
      if (targetMs && !Number.isNaN(targetMs)) return Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
      if (remainingSeconds != null) return Math.max(0, Number(remainingSeconds));
      return null;
    };
    const initId = setTimeout(() => setSecs(computeLeft()), 0);
    if (!targetMs && remainingSeconds == null) return () => clearTimeout(initId);
    const id = setInterval(() => {
      setSecs((prev) => {
        if (targetMs && !Number.isNaN(targetMs)) return Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
        return prev != null && prev > 0 ? prev - 1 : 0;
      });
    }, 1000);
    return () => { clearTimeout(initId); clearInterval(id); };
  }, [targetMs, remainingSeconds]);

  if (secs == null || secs <= 0) return null;
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  const pad = (n) => String(n).padStart(2, '0');
  const text = d > 0 ? `${d}d ${pad(h)}h ${pad(m)}m` : `${pad(h)}:${pad(m)}:${pad(s)}`;

  return (
    <span
      className="badge"
      style={{
        background: 'rgba(229, 72, 77, 0.12)',
        color: 'var(--red)',
        fontSize: compact ? 11 : 12,
        fontWeight: 700,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
      }}
    >
      <Icon name="clock" size={compact ? 11 : 13} /> {compact ? text : `Ends in ${text}`}
    </span>
  );
}

export function Price({ now, was, size }) {
  return (
    <span className="pc-price" style={size ? { fontSize: size } : null}>
      <span className="now" style={size ? { fontSize: size } : null}>{naira(now)}</span>
      {was
        ? <span className="was">{naira(was)}</span>
        : <span className="was placeholder" aria-hidden="true">&nbsp;</span>}
    </span>
  );
}

export function ProductCard({ product, compact, onOpen, onAdd }) {
  const { go, addToCart, toggleWish, wish } = useStore();
  const [quick, setQuick] = useState(false);
  if (!product) return null;
  const faved = wish.includes(product.id);
  const open = () => {
    onOpen?.(product.id);
    go('product', product.slug || product.id);
  };
  return (
    <article className="pcard" onClick={open} style={{ cursor: 'pointer' }}>
      <div className="thumb">
        <Thumb product={product} src={REAL_IMG[product.id]} />
        <div className="thumb-badges">
          {product.off > 0 && <span className="badge badge-sale">-{product.off}%</span>}
          {product.badges?.includes('new') && <span className="badge badge-new">New</span>}
          {product.badges?.includes('hot') && <span className="badge badge-hot">Hot</span>}
        </div>
        <div className="pc-actions">
          <button className={'icon-btn fav' + (faved ? ' on' : '')} title="Wishlist"
            onClick={e => { e.stopPropagation(); toggleWish(product.id); }}>
            <Icon name="heart" size={17} fill={faved ? 'currentColor' : 'none'} />
          </button>
          <button className="icon-btn" title="Quick view" onClick={e => { e.stopPropagation(); setQuick(true); }}>
            <Icon name="eye" size={17} />
          </button>
        </div>
        <button className="pc-add" title="Add to cart"
          onClick={e => { e.stopPropagation(); onAdd?.(product.id); addToCart(product); }}>
          <Icon name="plus" size={20} />
        </button>
      </div>
      <div className="pc-body">
        <span className="pc-brand">{product.brand}</span>
        <span className="pc-name">{product.name}</span>
        {!compact && (
          <span className="pc-rate"><Stars value={product.rating} /> {product.rating} · {product.reviews.toLocaleString()}</span>
        )}
        <Price now={product.price} was={product.was} />
        {(product.discountActive || product.was > product.price) && (product.discountEndsAt || product.discount_ends_at) && (
          <div style={{ marginTop: 4 }}>
            <DiscountTimer endsAt={product.discountEndsAt || product.discount_ends_at} remainingSeconds={product.discountRemainingSeconds ?? product.discount_remaining_seconds} compact />
          </div>
        )}
      </div>
      {quick && <QuickView product={product} onAdd={onAdd} onClose={() => setQuick(false)} />}
    </article>
  );
}

function productBlurb(p) {
  const cat = (CATEGORIES.find(c => c.slug === p.category) || {}).name || 'product';
  return `Authentic ${p.brand} ${p.name} — a ${cat.toLowerCase()} pick rated ${p.rating}★ by ${p.reviews.toLocaleString()} verified shoppers. Quality-checked and covered by Limitra buyer protection with fast nationwide delivery.`;
}

function QuickView({ product, onClose, onAdd }) {
  const { go, addToCart, toggleWish, wish } = useStore();
  const modalRef = useRef(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => {
    const node = modalRef.current;
    if (!node) return;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    node.querySelector('button')?.focus();
    const handleKey = (event) => {
      if (event.key === 'Escape') closeRef.current();
      if (event.key !== 'Tab') return;
      const focusable = Array.from(node.querySelectorAll('button:not([disabled]), a[href], input:not([disabled])'));
      const first = focusable[0];
      const last = focusable.at(-1);
      if (event.shiftKey && (document.activeElement === first || !node.contains(document.activeElement))) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !node.contains(document.activeElement))) {
        event.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener('keydown', handleKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  if (!product) return null;
  const faved = wish.includes(product.id);
  return createPortal(
    <div className="qv-overlay" onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}>
      <div ref={modalRef} className="qv-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={e => e.stopPropagation()}>
        <button className="qv-x" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        <div className="qv-media">
          <Thumb product={product} src={REAL_IMG[product.id]} />
          <button className={'qv-fav icon-btn fav' + (faved ? ' on' : '')} title="Wishlist" onClick={() => toggleWish(product.id)}><Icon name="heart" size={18} fill={faved ? 'currentColor' : 'none'} /></button>
          <div className="thumb-badges">
            {product.off > 0 && <span className="badge badge-sale">-{product.off}%</span>}
            {product.badges?.includes('new') && <span className="badge badge-new">New</span>}
          </div>
        </div>
        <div className="qv-info">
          <span className="pc-brand">{product.brand}</span>
          <h3 id={titleId} className="qv-name">{product.name}</h3>
          <div className="qv-rate"><Stars value={product.rating} /> <span className="muted">{product.rating} · {product.reviews.toLocaleString()} reviews</span></div>
          <Price now={product.price} was={product.was} />
          {(product.discountActive || product.was > product.price) && (product.discountEndsAt || product.discount_ends_at) && (
            <div style={{ marginTop: 6 }}>
              <DiscountTimer endsAt={product.discountEndsAt || product.discount_ends_at} remainingSeconds={product.discountRemainingSeconds ?? product.discount_remaining_seconds} />
            </div>
          )}
          <p className="qv-desc">{productBlurb(product)}</p>
          <div className="qv-actions">
            <button className="btn btn-primary" onClick={() => { onAdd?.(product.id); addToCart(product); onClose(); }}><Icon name="cart" size={17} /> Add to cart</button>
            <button className="btn btn-outline" onClick={() => { onClose(); go('product', product.slug || product.id); }}>View details</button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function QtyStepper({ value, onChange, size = 'md', min, max }) {
  const pad = size === 'sm' ? '6px' : '9px';
  return (
    <div className="row" style={{ border: '1.5px solid var(--border)', borderRadius: 'var(--r-pill)', overflow: 'hidden', background: 'var(--surface)' }}>
      <button type="button" disabled={min != null && value <= min} style={{ padding: pad + ' 12px', color: 'var(--text-muted)' }} onClick={() => onChange(value - 1)} aria-label="decrease"><Icon name="minus" size={16} /></button>
      <span style={{ minWidth: 30, textAlign: 'center', fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 15 }}>{value}</span>
      <button type="button" disabled={max != null && value >= max} style={{ padding: pad + ' 12px', color: 'var(--text-muted)' }} onClick={() => onChange(value + 1)} aria-label="increase"><Icon name="plus" size={16} /></button>
    </div>
  );
}

export function Breadcrumbs({ items }) {
  const { go } = useStore();
  return (
    <nav className="row" style={{ gap: 7, flexWrap: 'wrap', fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: 13, color: 'var(--text-muted)', padding: '20px 0 4px' }}>
      {items.map((it, i) => (
        <span key={i} className="row" style={{ gap: 7 }}>
          {i > 0 && <Icon name="chevright" size={13} style={{ color: 'var(--text-faint)' }} />}
          {it.onClick
            ? <a onClick={it.onClick} style={{ cursor: 'pointer' }} className="crumb">{it.label}</a>
            : it.to
              ? <a onClick={() => go(...it.to)} style={{ cursor: 'pointer' }} className="crumb">{it.label}</a>
              : <span style={{ color: 'var(--text)' }}>{it.label}</span>}
        </span>
      ))}
    </nav>
  );
}

export function EmptyState({ icon = 'package', title, body, action, onAction }) {
  return (
    <div style={{ textAlign: 'center', padding: '72px 20px', maxWidth: 440, margin: '0 auto' }}>
      <div style={{ width: 84, height: 84, borderRadius: '50%', background: 'var(--surface-2)', display: 'grid', placeItems: 'center', margin: '0 auto 22px', color: 'var(--text-faint)' }}>
        <Icon name={icon} size={36} stroke={1.6} />
      </div>
      <h3 style={{ fontSize: 21, marginBottom: 8 }}>{title}</h3>
      <p className="muted" style={{ marginBottom: action ? 24 : 0, textWrap: 'pretty' }}>{body}</p>
      {action && <button className="btn btn-primary" onClick={onAction}>{action}</button>}
    </div>
  );
}

export function SectionHead({ eyebrow, title, onSeeAll, seeAllHref, seeAllLabel, seeAllShort }) {
  const seeAll = <>{seeAllShort ? <><span className="sa-full">{seeAllLabel || 'See all'}</span><span className="sa-short">{seeAllShort}</span></> : (seeAllLabel || 'See all')} <Icon name="arrowr" size={15} /></>;
  return (
    <div className="sec-head">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h2>{title}</h2>
      </div>
      {seeAllHref ? <Link className="see-all" href={seeAllHref}>{seeAll}</Link>
        : onSeeAll && <a className="see-all" onClick={onSeeAll} style={{ cursor: 'pointer' }}>{seeAll}</a>}
    </div>
  );
}

export function Toasts() {
  const { toasts } = useStore();
  return (
    <div className="toast-wrap" role="status" aria-live="polite">
      {toasts.map(t => (
        <div className="toast" key={t.id}>
          <span className="tdot" style={{ background: t.kind === 'ok' ? 'var(--success)' : t.kind === 'error' ? 'var(--red)' : 'var(--accent)' }}>
            <Icon name={t.kind === 'ok' ? 'check' : t.kind === 'error' ? 'close' : 'info'} size={13} stroke={3} />
          </span>
          {t.msg}
        </div>
      ))}
    </div>
  );
}

/* simple scroll-reveal hook */
export function useReveal() {
  useEffect(() => {
    const els = document.querySelectorAll('.reveal:not(.in)');
    const io = new IntersectionObserver((es) => {
      es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.08 });
    els.forEach(el => io.observe(el));
    return () => io.disconnect();
  });
}
