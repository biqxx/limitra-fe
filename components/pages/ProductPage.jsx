'use client';
/* LIMITRA, Product details — ported from legacy/pages-product.jsx */
import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';
import { Thumb, REAL_IMG, Placeholder, Stars, QtyStepper, Breadcrumbs, SectionHead, ProductCard, EmptyState, DiscountTimer, Skel, SkeletonLines } from '@/components/ui/Shared';
import { ShareButton } from '@/components/share/Share';
import { VideoStage, VID_POSTER, VIDEOS } from '@/components/video/Video';
import { CATEGORIES, naira, byId, bySlug, byCat, effectivePrice } from '@/lib/data';
import { productsApi, reviewsApi } from '@/lib/api/endpoints';
import { comboKey, groupsFromFlatVariants, imageMapFromFlatVariants, stockMapFromFlatVariants } from '@/lib/variants';

function mapProductDetails(product) {
  const imageUrls = Array.isArray(product.images)
    ? product.images.map(img => (typeof img === 'string' ? img : img?.url || img?.path)).filter(Boolean)
    : [];
  const imageUrl = imageUrls[0];
  // The real backend returns `variants` as a flat array of per-SKU records
  // ({sku, attributes, stock}, confirmed live via a 422 on product creation)
  // — NOT the {name,type,options} "attribute group" shape this page renders
  // (swatches/chips per dimension). Reconstruct the groups from the flat
  // records so a product with real backend variants actually shows them;
  // variantStock keeps the per-combination stock for availability checks.
  const flatVariants = Array.isArray(product.variants) ? product.variants.filter(v => v && typeof v === 'object') : [];
  const variants = groupsFromFlatVariants(flatVariants);
  const variantStock = stockMapFromFlatVariants(flatVariants);
  const variantImages = imageMapFromFlatVariants(flatVariants);
  const specs = Array.isArray(product.specifications)
    ? product.specifications.filter(spec => spec?.name).map(spec => [spec.name, spec.value ?? ''])
    : [];

  if (imageUrl) REAL_IMG[product.id] = imageUrl;

  return {
    id: product.id,
    slug: product.slug || String(product.id),
    name: product.name,
    brand: product.brand || '',
    category: product.category?.slug || 'all',
    price: Number(product.price) || 0,
    was: Number(product.compare_at_price) || 0,
    off: Number(product.discount_percentage) || 0,
    discountActive: Boolean(product.discount_active),
    discountStartsAt: product.discount_starts_at || null,
    discountEndsAt: product.discount_ends_at || null,
    discountRemainingSeconds: product.discount_remaining_seconds != null ? Number(product.discount_remaining_seconds) : null,
    stock: Number(product.stock) || 0,
    desc: product.description || '',
    description: product.description || '',
    store: product.creator?.name || product.creator?.username || 'Limitra',
    rating: Number(product.average_rating ?? product.rating) || 0,
    reviews: Number(product.review_count ?? product.reviews_count ?? product.reviews) || 0,
    bestseller: Boolean(product.is_bestseller),
    images: imageUrls,
    specs,
    variants,
    variantStock,
    variantImages,
  };
}

function Gallery({ product, variantKey, activeImages }) {
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [pos, setPos] = useState({ x: 50, y: 50 });
  const [lightbox, setLightbox] = useState(false);
  const isMobile = () => window.matchMedia('(max-width: 767px)').matches;
  const real = REAL_IMG[product.id];
  const gImgs = Array.isArray(activeImages) && activeImages.length > 0
    ? activeImages
    : (Array.isArray(product.images) && product.images.length > 0
      ? product.images
      : (real ? [real] : null));
  const angles = ['front', 'back', 'side', 'detail'];
  const thumbItems = gImgs || angles;
  const vid = (VIDEOS || []).find(v => (v.products || []).includes(product.id));
  const VIDEO_TAB = thumbItems.length; // index for the video view
  useEffect(() => { setActive(0); }, [variantKey]);
  useEffect(() => { if (active >= thumbItems.length) setActive(0); }, [thumbItems.length, active]);
  const move = e => {
    if (isMobile()) return;
    const r = e.currentTarget.getBoundingClientRect();
    setPos({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
  };
  useEffect(() => {
    if (!lightbox) return;
    const onKey = e => { if (e.key === 'Escape') setLightbox(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [lightbox]);
  return (
    <div className="gallery">
      <div className="g-thumbs">
        {thumbItems.map((item, i) => (
          <button key={i} className={'g-thumb' + (active === i ? ' on' : '')} onClick={() => setActive(i)}>
            {gImgs ? <img src={item} alt="" /> : <Placeholder product={product} label={item} />}
          </button>
        ))}
        {vid && (
          <button className={'g-thumb video-thumb' + (active === VIDEO_TAB ? ' on' : '')} onClick={() => setActive(VIDEO_TAB)} aria-label="Watch video">
            <img src={VID_POSTER[vid.id]} alt="Video demo" />
          </button>
        )}
      </div>
      {active === VIDEO_TAB && vid ? (
        <div className="g-main g-video"><VideoStage video={vid} /></div>
      ) : (
      <div className={'g-main g-clickable' + (gImgs ? ' g-main-contain' : '')} onClick={() => setLightbox(true)}>
        <div className="thumb-badges">
          {product.off > 0 && <span className="badge badge-sale">-{product.off}%</span>}
          {product.badges?.includes('new') && <span className="badge badge-new">New</span>}
        </div>
        {gImgs
          ? <img src={gImgs[active] || gImgs[0]} alt={product.name} className="g-img g-img-contain" />
          : <div className="g-img"><Placeholder product={product} label={angles[active] || angles[0]} /></div>}
        <span className="g-zoom-hint"><Icon name="zoom" size={15} /> Tap to view</span>
      </div>
      )}
      {lightbox && createPortal((
        <div className="g-lightbox" onClick={() => setLightbox(false)}>
          <button className="g-lightbox-x" onClick={() => setLightbox(false)} aria-label="Close"><Icon name="close" size={22} /></button>
          <div className="g-lightbox-img" onClick={e => e.stopPropagation()}>
            {gImgs
              ? <img src={gImgs[active] || gImgs[0]} alt={product.name} />
              : <Placeholder product={product} label={angles[active] || angles[0]} />}
          </div>
          <div className="g-lightbox-thumbs" onClick={e => e.stopPropagation()}>
            {thumbItems.map((item, i) => (
              <button key={i} className={'g-thumb' + (active === i ? ' on' : '')} onClick={() => setActive(i)}>
                {gImgs ? <img src={item} alt="" /> : <Placeholder product={product} label={item} />}
              </button>
            ))}
          </div>
        </div>
      ), document.body)}
    </div>
  );
}

function ReviewBreakdown({ product }) {
  return (
    <div className="rev-summary">
      <div className="rev-score">
        <span className="rs-num">{product.rating}</span>
        <Stars value={product.rating} size={18} />
        <small className="muted">{product.reviews.toLocaleString()} reviews</small>
      </div>
    </div>
  );
}

export function ProductPage({ id }) {
  const { go, addToCart, toggleWish, wish, catalogLoading, isAuthenticated, toast } = useStore();
  const catalogProduct = bySlug(id) || byId(id);
  const [productDetails, setProductDetails] = useState(null);
  const [detailLoading, setDetailLoading] = useState(true);
  const product = useMemo(() => {
    if (catalogProduct && productDetails && (productDetails.id === catalogProduct.id || productDetails.slug === catalogProduct.slug)) {
      return { ...catalogProduct, ...productDetails };
    }
    return productDetails || catalogProduct || null;
  }, [catalogProduct, productDetails]);
  // Variation groups are defined per-product by whoever uploaded it (admin ->
  // AdminCatalog's ProductEditDrawer) — a group only renders when the product
  // actually has one, so a plain accessory with no colour/size shows none.
  // `selected` maps group name -> the chosen option (the {name,hex} object for
  // a 'color' group, or the plain string for a 'text' group).
  const [selected, setSelected] = useState({});
  const [qty, setQty] = useState(1);
  const [tab, setTab] = useState('desc');
  const [reviewsList, setReviewsList] = useState([]);
  const [reviewsLoaded, setReviewsLoaded] = useState(false);
  const [revDraft, setRevDraft] = useState({ rating: 5, title: '', comment: '' });
  const [revSaving, setRevSaving] = useState(false);

  useEffect(() => {
    if (tab !== 'reviews' || !product?.id) return;
    let cancelled = false;
    reviewsApi.list(product.id, { per_page: 20 })
      .then((res) => {
        if (cancelled) return;
        const items = res?.items ?? res?.data?.items ?? res?.data ?? [];
        setReviewsList(Array.isArray(items) ? items : []);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setReviewsLoaded(true); });
    return () => { cancelled = true; };
  }, [tab, product?.id]);

  const submitReview = async (e) => {
    e.preventDefault();
    if (!revDraft.comment.trim()) { toast('Write a short review first', 'error'); return; }
    setRevSaving(true);
    try {
      const created = await reviewsApi.create(product.id, {
        rating: Number(revDraft.rating) || 5,
        title: revDraft.title.trim() || undefined,
        comment: revDraft.comment.trim(),
      });
      const item = created?.data ?? created;
      if (item) setReviewsList((prev) => [item, ...prev]);
      setRevDraft({ rating: 5, title: '', comment: '' });
      toast('Review submitted!');
    } catch (err) {
      toast(err?.message || 'Could not submit review', 'error');
    } finally {
      setRevSaving(false);
    }
  };

  const markHelpful = async (revId) => {
    try {
      await reviewsApi.helpful(revId);
      setReviewsList((prev) => prev.map((r) => (r.id === revId ? { ...r, helpful_count: Number(r.helpful_count || 0) + 1 } : r)));
    } catch {}
  };
  const [relatedRemote, setRelatedRemote] = useState([]);
  const [alternativesRemote, setAlternativesRemote] = useState([]);

  useEffect(() => {
    if (!id) { setDetailLoading(false); return; }

    let cancelled = false;
    setDetailLoading(true);
    productsApi.get(id)
      .then(details => {
        if (!cancelled && details) setProductDetails(mapProductDetails(details));
      })
      .catch(() => { /* the safe catalog shape remains usable if detail loading fails */ })
      .finally(() => { if (!cancelled) setDetailLoading(false); });

    productsApi.related(id)
      .then(res => { if (!cancelled) setRelatedRemote((Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : []).map(mapProductDetails)); })
      .catch(() => {});
    productsApi.alternatives(id)
      .then(res => { if (!cancelled) setAlternativesRemote((Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : []).map(mapProductDetails)); })
      .catch(() => {});

    return () => { cancelled = true; };
  }, [id]);
  const related = relatedRemote.length > 0
    ? relatedRemote.slice(0, 5)
    : (product ? byCat(product.category).filter(p => p.id !== product.id).slice(0, 5) : []);
  const faved = !!product && wish.includes(product.id);
  useEffect(() => {
    if (!product) return;
    const defaults = {};
    (product.variants || []).forEach(g => { if (g.options?.length) defaults[g.name] = g.options[0]; });
    setSelected(defaults);
    setQty(1);
    setTab('desc');
    // `product.variants` only arrives once the async productsApi.get(id) detail
    // fetch resolves (see mapProductDetails) — product?.id is unchanged when that
    // happens, so it must be its own dependency or the real variants never get a
    // default selection and every swatch/chip shows as unselected until clicked.
  }, [id, product?.id, product?.variants?.length]);

  if (!product && (catalogLoading || detailLoading)) {
    return (
      <div className="page page-fade"><div className="wrap">
        <Breadcrumbs items={[{ label: 'Home', to: ['home'] }, { label: 'Product' }]} />
        <div className="pdp">
          <Skel height={420} radius={12} />
          <div>
            <Skel width="40%" height={13} style={{ marginBottom: 10 }} />
            <Skel width="75%" height={28} style={{ marginBottom: 16 }} />
            <Skel width="35%" height={22} style={{ marginBottom: 20 }} />
            <SkeletonLines lines={3} />
          </div>
        </div>
      </div></div>
    );
  }

  if (!product) {
    return (
      <div className="page page-fade"><div className="wrap">
        <Breadcrumbs items={[{ label: 'Home', to: ['home'] }, { label: 'Product' }]} />
        <EmptyState icon="package" title="Product not found" body="This product may have been removed or is not yet published." action="Back to shop" onAction={() => go('shop', 'all')} />
      </div></div>
    );
  }

  const specs = Array.isArray(product.specs) ? product.specs : [];
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const variantKey = JSON.stringify(selected);
  const price = effectivePrice(product, selected);
  // Real per-combination stock (e.g. "Red / 256GB" sold out while "Blue / 256GB"
  // isn't) only exists once every group has a selection — falls back to the
  // product's overall stock otherwise, same as before this existed.
  const selectedAttributes = {};
  variants.forEach(g => {
    const sel = selected[g.name];
    if (sel != null) selectedAttributes[g.name] = g.type === 'color' ? sel.name : sel.label;
  });
  const comboStockRec = variants.length && Object.keys(selectedAttributes).length === variants.length
    ? product.variantStock?.[comboKey(selectedAttributes)]
    : null;
  const comboStock = comboStockRec ? Number(comboStockRec.stock) || 0 : null;
  const comboOutOfStock = comboStock != null && comboStock <= 0;
  const outOfStock = comboOutOfStock || (!variants.length && product.stock <= 0);

  const activeVariantImages = useMemo(() => {
    const map = product.variantImages;
    if (!map) return null;
    const exact = map.byCombo?.[comboKey(selectedAttributes)];
    if (Array.isArray(exact) && exact.length) return exact;
    for (const [k, val] of Object.entries(selectedAttributes)) {
      const optImgs = map.byOption?.[`${k.toLowerCase()}:${String(val).toLowerCase()}`];
      if (Array.isArray(optImgs) && optImgs.length) return optImgs;
    }
    return null;
  }, [product.variantImages, variantKey]);
  const buy = async (checkout) => {
    const selectedVariants = {};
    variants.forEach(g => {
      const sel = selected[g.name];
      if (sel == null) return;
      selectedVariants[g.name] = g.type === 'color' ? { label: sel.name, hex: sel.hex } : { label: sel.label };
    });
    await addToCart(product, {
      variants: selectedVariants,
      unitPrice: price,
      variantId: comboStockRec?.id ?? null,
      selectedOptions: selectedAttributes,
    }, qty);
    if (checkout) go('cart');
  };

  return (
    <div className="page page-fade"><div className="wrap">
      <Breadcrumbs items={[{ label: 'Home', to: ['home'] }, { label: CATEGORIES.find(c => c.slug === product.category)?.name, to: ['shop', product.category] }, { label: product.brand }]} />

      <div className="pdp">
        <Gallery product={product} variantKey={variantKey} activeImages={activeVariantImages} />
        <div className="pdp-info">
          <div className="row between">
            <span className="pc-brand" style={{ fontSize: 13 }}>{product.brand} · <span style={{ color: 'var(--text-muted)' }}>{product.store}</span></span>
            <button className={'icon-btn fav' + (faved ? ' on' : '')} onClick={() => toggleWish(product.id)}><Icon name="heart" size={17} fill={faved ? 'currentColor' : 'none'} /></button>
          </div>
          <h1 style={{ fontSize: 28, margin: '8px 0 12px', lineHeight: 1.15 }}>{product.name}</h1>
          <div className="row" style={{ gap: 12, marginBottom: 18, flexWrap: 'wrap' }}>
            <span className="pc-rate"><Stars value={product.rating} size={15} /> {product.rating}</span>
            <span className="muted" style={{ fontSize: 13 }}>·</span>
            <a className="link-btn" onClick={() => setTab('reviews')}>{product.reviews.toLocaleString()} reviews</a>
            <span className="muted" style={{ fontSize: 13 }}>·</span>
            <span className="row" style={{ gap: 5, color: comboOutOfStock ? 'var(--red)' : 'var(--success)', fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 13 }}><Icon name="check" size={14} stroke={3} /> {comboOutOfStock ? 'Out of stock for this option' : product.stock > 0 ? 'In stock' : 'Out of stock'}</span>
          </div>

          <div className="pdp-price" style={{ flexWrap: 'wrap', gap: 10 }}>
            <span className="now">{naira(price)}</span>
            {product.was > price && (
              <>
                <span className="was">{naira(product.was)}</span>
                <span className="badge badge-sale">-{product.off || Math.round(((product.was - price) / product.was) * 100)}%</span>
                <span className="badge badge-sale">Save {naira(product.was - price)}</span>
              </>
            )}
            {(product.discountEndsAt || product.discount_ends_at) && (
              <DiscountTimer
                endsAt={product.discountEndsAt || product.discount_ends_at}
                remainingSeconds={product.discountRemainingSeconds ?? product.discount_remaining_seconds}
              />
            )}
          </div>

          {variants.length ? variants.map(g => (
            <div className="variant" key={g.name}>
              {g.type === 'color' ? (
                <>
                  <div className="v-label">{g.name}: <b>{selected[g.name]?.name}</b></div>
                  <div className="swatches">
                    {g.options.map(c => (
                      <button key={c.name} className={'swatch' + (selected[g.name]?.name === c.name ? ' on' : '')} style={{ '--sw': c.hex }} title={c.price > 0 ? `${c.name} · ${naira(c.price)}` : c.name} onClick={() => setSelected(s => ({ ...s, [g.name]: c }))}>
                        <span style={{ background: c.hex }} />
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <div className="v-label">{g.name}</div>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    {g.options.map((o, oi) => (
                      <button key={oi} className={'chip' + (selected[g.name] === o ? ' on' : '')} onClick={() => setSelected(s => ({ ...s, [g.name]: o }))}>
                        {o.label}{o.price > 0 && <small className="muted" style={{ marginLeft: 5 }}>{naira(o.price)}</small>}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )) : (
            <div className="variant">
              <div className="v-label">Variations</div>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <button className="chip" disabled style={{ opacity: .55, cursor: 'not-allowed' }}>Standard</button>
              </div>
            </div>
          )}

          <div className="buy-row">
            <QtyStepper value={qty} onChange={q => setQty(Math.max(1, q))} />
            <button className="btn btn-primary btn-lg" style={{ flex: 1 }} disabled={outOfStock} onClick={() => buy(false)}><Icon name="cart" size={18} /> Add to cart</button>
            <button className="btn btn-accent btn-lg" style={{ flex: 1 }} disabled={outOfStock} onClick={() => buy(true)}>Buy now</button>
            <ShareButton product={product} className="btn btn-outline btn-lg share-btn icon-only" compact />
          </div>
          {comboOutOfStock
            ? <p className="stock-warn"><Icon name="flame" size={14} fill="currentColor" /> That option is out of stock — try a different selection above.</p>
            : comboStock != null && comboStock <= 5
              ? <p className="stock-warn"><Icon name="flame" size={14} fill="currentColor" /> Only {comboStock} left for this option, order soon</p>
              : product.stock <= 5 && <p className="stock-warn"><Icon name="flame" size={14} fill="currentColor" /> Only {product.stock} left, order soon</p>}

          <div className="pdp-perks">
            {[['truck', 'Free delivery', 'Nationwide in 10–14 days'], ['refresh', '7-day returns', 'No questions asked']].map(([ic, t, s]) => (
              <div key={t} className="perk"><span className="perk-ic"><Icon name={ic} size={18} /></span><div><b>{t}</b><small>{s}</small></div></div>
            ))}
          </div>

          <button className="aff-banner" onClick={() => go('affiliate')}>
            <span className="afb-logo"><img src="/assets/logo-icon.png" alt="Limitra" /></span>
            <div className="afb-copy">
              <b>Affiliate earn for <span className="afb-brand">Limitra</span></b>
              <span className="afb-earn">Earn up to <b>{naira(Math.round(price * 0.15))}</b> per sale <Icon name="info" size={13} /></span>
              <small>Tap to learn more and earn</small>
            </div>
            <span className="afb-cta"><span className="afb-cta-ic"><Icon name="sort" size={16} /></span><span className="afb-cta-txt">View earnings<br />&amp; tools</span><Icon name="chevright" size={16} /></span>
          </button>
        </div>
      </div>

      <div className="pdp-tabs">
        <div className="tab-bar">
          {[['desc', 'Description'], ['specs', 'Specifications'], ['reviews', 'Reviews (' + product.reviews.toLocaleString() + ')']].map(([k, l]) => (
            <button key={k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>

        <div className="tab-body">
          {tab === 'desc' && (
            <div className="prose">
              <p>{product.desc}</p>
              <p>Every Limitra order ships in tamper-proof packaging and is covered by our buyer-protection guarantee. This product is sold by <b>{product.store}</b>, a verified Limitra seller with a 98% positive rating.</p>
              <ul className="feat-list">
                <li><Icon name="check" size={16} stroke={3} /> Inspected & quality-checked before dispatch</li>
                <li><Icon name="check" size={16} stroke={3} /> Secure card &amp; bank transfer payments</li>
              </ul>
            </div>
          )}
          {tab === 'specs' && (
            <table className="spec-table">
              <tbody>
                {specs.map(([k, v]) => (
                  <tr key={k}><td>{k}</td><td>{v}</td></tr>
                ))}
                {specs.length === 0 && <tr><td colSpan={2}>No specifications have been added yet.</td></tr>}
              </tbody>
            </table>
          )}
          {tab === 'reviews' && (
            <div className="reviews">
              <ReviewBreakdown product={product} />
              {isAuthenticated ? (
                <form className="card" onSubmit={submitReview} style={{ padding: 18, marginBottom: 18 }}>
                  <h4 style={{ marginBottom: 10 }}>Write a review</h4>
                  <div className="row" style={{ gap: 8, marginBottom: 10 }}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} type="button" className={'chip' + (revDraft.rating >= n ? ' on' : '')} onClick={() => setRevDraft((s) => ({ ...s, rating: n }))}>{n} ★</button>
                    ))}
                  </div>
                  <input className="input" style={{ marginBottom: 10 }} placeholder="Headline (optional)" value={revDraft.title} onChange={(e) => setRevDraft((s) => ({ ...s, title: e.target.value }))} />
                  <textarea className="input" rows={3} style={{ marginBottom: 10 }} placeholder="Share your experience with this product…" value={revDraft.comment} onChange={(e) => setRevDraft((s) => ({ ...s, comment: e.target.value }))} />
                  <button type="submit" className="btn btn-primary btn-sm" disabled={revSaving}>{revSaving ? 'Submitting…' : 'Submit review'}</button>
                </form>
              ) : (
                <p className="muted" style={{ marginBottom: 14, fontSize: 13.5 }}><button type="button" className="link-btn" style={{ display: 'inline' }} onClick={() => go('auth', 'signin')}>Sign in</button> to leave a verified review.</p>
              )}
              {!reviewsLoaded ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="card" style={{ padding: 16 }}>
                      <Skel width={160} height={13} style={{ marginBottom: 8 }} />
                      <SkeletonLines lines={2} />
                    </div>
                  ))}
                </div>
              ) : reviewsList.length === 0 ? (
                <EmptyState icon="star" title="No reviews yet" body="Be the first to share your thoughts on this product." />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {reviewsList.map((r) => (
                    <div key={r.id} className="card" style={{ padding: 16 }}>
                      <div className="row between" style={{ marginBottom: 6 }}>
                        <div><b>{r.author_name || r.user?.username || 'Verified buyer'}</b> · <span style={{ color: 'var(--gold)' }}>{'★'.repeat(Number(r.rating || 5))}</span></div>
                        <small className="muted">{r.created_at ? new Date(r.created_at).toLocaleDateString() : ''}</small>
                      </div>
                      {r.title && <div style={{ fontWeight: 600, marginBottom: 4 }}>{r.title}</div>}
                      <p className="muted" style={{ fontSize: 14 }}>{r.comment || r.body}</p>
                      <div className="row" style={{ marginTop: 10 }}>
                        <button type="button" className="link-btn" onClick={() => markHelpful(r.id)}>Helpful ({r.helpful_count || 0})</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>

      <section className="sec"><div className="wrap">
        <SectionHead eyebrow="You may also like" title="Related products" onSeeAll={() => go('shop', product.category)} />
        <div className="grid-prod">{related.map(p => <ProductCard key={p.id} product={p} />)}</div>
      </div></section>
      {alternativesRemote.length > 0 && (
        <section className="sec" style={{ paddingTop: 0 }}><div className="wrap">
          <SectionHead eyebrow="Similar picks" title="Alternative options" />
          <div className="grid-prod">{alternativesRemote.slice(0, 5).map(p => <ProductCard key={p.id} product={p} />)}</div>
        </div></section>
      )}

      <div className="pdp-stickybar">
        <ShareButton product={product} className="psb-share" compact />
        <button className="btn btn-primary psb-cart" disabled={outOfStock} onClick={() => buy(false)}><Icon name="cart" size={18} /> Add to cart</button>
        <button className="btn btn-accent psb-buy" disabled={outOfStock} onClick={() => buy(true)}>Buy now</button>
      </div>
    </div>
  );
}
