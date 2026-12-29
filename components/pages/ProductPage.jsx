'use client';
/* LIMITRA, Product details — ported from legacy/pages-product.jsx */
import { useState, useEffect, useId, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';
import { hasAnyAdminAccess } from '@/lib/auth/permissions';
import { Thumb, REAL_IMG, Placeholder, Stars, QtyStepper, Breadcrumbs, SectionHead, ProductCard, EmptyState, DiscountTimer, Skel, SkeletonLines } from '@/components/ui/Shared';
import { ShareButton } from '@/components/share/Share';
import { VideoStage, normalizeVideo } from '@/components/video/Video';
import { CATEGORIES, naira, byId, bySlug, byCat, effectivePrice, effectiveCompareAtPrice } from '@/lib/data';
import { productsApi, reviewsApi, videosApi } from '@/lib/api/endpoints';
import { comboKey, groupsFromFlatVariants, imageMapFromFlatVariants, stockMapFromFlatVariants } from '@/lib/variants';

function optionValue(group, option) {
  if (option == null) return '';
  if (typeof option === 'string') return option;
  return group?.type === 'color'
    ? (option.name ?? option.label ?? '')
    : (option.label ?? option.name ?? '');
}

const VISIBLE_VARIATION_OPTIONS = 6;

function VariationGroup({ group, selected, productPrice, onSelect }) {
  const [expanded, setExpanded] = useState(false);
  const optionsId = useId();
  const options = group.options || [];
  const selectedLabel = optionValue(group, selected);
  const selectedIndex = options.findIndex(option => optionValue(group, option) === selectedLabel);
  const canExpand = options.length > VISIBLE_VARIATION_OPTIONS;
  let visible = options;
  if (canExpand && !expanded) {
    visible = selectedIndex >= VISIBLE_VARIATION_OPTIONS
      ? [...options.slice(0, VISIBLE_VARIATION_OPTIONS - 1), options[selectedIndex]]
      : options.slice(0, VISIBLE_VARIATION_OPTIONS);
  }

  const isColor = group.type === 'color';
  return (
    <div className="variant">
      <div className="v-label">{group.name}: <b>{selectedLabel}</b></div>
      <div id={optionsId} className={isColor ? 'swatches' : 'row'} style={{ flexWrap: 'wrap', ...(!isColor && { gap: 8 }) }}>
        {visible.map(option => {
          const label = optionValue(group, option);
          const isSelected = label !== '' && label === selectedLabel;
          const priceLabel = option.price > 0 ? naira(option.price) : '';
          const showChipPrice = priceLabel && (options.some(other => other.price && Math.abs(other.price - option.price) >= 1) || Math.abs(option.price - productPrice) >= 1);
          return isColor ? (
            <button key={label} type="button" className={'swatch' + (isSelected ? ' on' : '')} style={{ '--sw': option.hex }} title={priceLabel ? `${label} · ${priceLabel}` : label} aria-label={label} aria-pressed={isSelected} onClick={() => onSelect(group, option)}>
              <span style={{ background: option.hex }} />
            </button>
          ) : (
            <button key={label} type="button" className={'chip' + (isSelected ? ' on' : '')} aria-pressed={isSelected} onClick={() => onSelect(group, option)}>
              {label}{showChipPrice && <small className={isSelected ? '' : 'muted'} style={{ marginLeft: 5, opacity: isSelected ? 0.9 : undefined }}>{priceLabel}</small>}
            </button>
          );
        })}
      </div>
      {canExpand && (
        <button type="button" className="link-btn" style={{ display: 'block', marginTop: 10 }} aria-expanded={expanded} aria-controls={optionsId} aria-label={expanded ? `Collapse ${group.name} options` : `Show all ${options.length} ${group.name} options`} onClick={() => setExpanded(value => !value)}>
          {expanded ? 'Collapse' : `Show all (${options.length})`}
        </button>
      )}
    </div>
  );
}

function availableVariant(variant) {
  return (!variant.status || variant.status === 'active') && variant.available !== false && Number(variant.stock) > 0;
}

function computeDefaultSelected(product) {
  const groups = Array.isArray(product?.variants) ? product.variants : [];
  if (!groups.length) return {};

  const stockEntries = Object.values(product?.variantStock || {}).filter(e => e && e.attributes);
  const preferredEntry =
    stockEntries.find(e => e.is_default && availableVariant(e)) ||
    stockEntries.find(e => availableVariant(e) && e.price != null && Math.abs(Number(e.price) - Number(product?.price)) < 1) ||
    stockEntries.find(availableVariant) ||
    stockEntries.find(e => e.is_default) ||
    stockEntries[0] ||
    null;

  const next = {};
  groups.forEach(g => {
    if (!g.options?.length) return;
    const prefAttr = preferredEntry?.attributes?.[g.name];
    const matchedPref = prefAttr != null ? g.options.find(o => optionValue(g, o) === String(prefAttr)) : null;
    next[g.name] = matchedPref || g.options[0];
  });
  return next;
}

function mapProductDetails(product, registerImage = true) {
  const imageUrls = Array.isArray(product.images)
    ? product.images.map(img => (typeof img === 'string' ? img : img?.url || img?.path)).filter(Boolean)
    : [];
  // The real backend returns `variants` as a flat array of per-SKU records
  // ({sku, attributes, stock}, confirmed live via a 422 on product creation)
  // — NOT the {name,type,options} "attribute group" shape this page renders
  // (swatches/chips per dimension). Reconstruct the groups from the flat
  // records so a product with real backend variants actually shows them;
  // variantStock keeps the per-combination stock for availability checks.
  const flatVariants = Array.isArray(product.variants) ? product.variants.filter(v => v && typeof v === 'object') : [];
  const isAlreadyGrouped = flatVariants.length > 0 && Array.isArray(flatVariants[0]?.options);
  const variants = isAlreadyGrouped
    ? flatVariants
    : groupsFromFlatVariants(flatVariants, Number(product.price) || 0);
  const variantStock = isAlreadyGrouped ? (product.variantStock || {}) : stockMapFromFlatVariants(flatVariants);
  const variantImages = isAlreadyGrouped ? (product.variantImages || null) : imageMapFromFlatVariants(flatVariants);
  const specs = Array.isArray(product.specifications)
    ? product.specifications.filter(spec => spec?.name).map(spec => [spec.name, spec.value ?? ''])
    : [];

  if (registerImage && imageUrls[0]) REAL_IMG[product.id] = imageUrls[0];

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
    store: 'Limitra',
    rating: Number(product.average_rating ?? product.rating) || 0,
    reviews: Number(product.review_count ?? product.reviews_count ?? product.reviews) || 0,
    bestseller: Boolean(product.is_bestseller),
    images: imageUrls,
    specs,
    variants,
    variantStock,
    variantImages,
    rawVariants: isAlreadyGrouped ? (product.rawVariants || []) : flatVariants,
  };
}

function Gallery({ product, variantKey, activeImages, discountPct = 0 }) {
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [pos, setPos] = useState({ x: 50, y: 50 });
  const [lightbox, setLightbox] = useState(false);
  const [taggedVideo, setTaggedVideo] = useState(null);
  useEffect(() => {
    let active = true;
    videosApi.list({ product_id: product.id, per_page: 1 }).then((result) => {
      if (active) setTaggedVideo({ productId: product.id, video: normalizeVideo(result?.items?.[0]) });
    }).catch(() => {});
    return () => { active = false; };
  }, [product.id]);
  const isMobile = () => window.matchMedia('(max-width: 767px)').matches;
  const real = REAL_IMG[product.id];
  const gImgs = Array.isArray(activeImages) && activeImages.length > 0
    ? activeImages
    : (Array.isArray(product.images) && product.images.length > 0
      ? product.images
      : (real ? [real] : null));
  const angles = ['front', 'back', 'side', 'detail'];
  const thumbItems = gImgs || angles;
  const vid = taggedVideo?.productId === product.id ? taggedVideo.video : null;
  const VIDEO_TAB = 'video';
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
            {vid.poster ? <img src={vid.poster} alt="" /> : <Icon name="play" size={20} />}
          </button>
        )}
      </div>
      {active === VIDEO_TAB && vid ? (
        <div className="g-main g-video"><VideoStage video={vid} /></div>
      ) : (
        <div className={'g-main g-clickable' + (gImgs ? ' g-main-contain' : '')} onClick={() => setLightbox(true)}>
          <div className="thumb-badges">
            {(discountPct > 0 || product.off > 0) && <span className="badge badge-sale">-{discountPct || product.off}%</span>}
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

export function ProductPage({ id, initialProduct }) {
  const { go, addToCart, toggleWish, wish, catalogLoading, isAuthenticated, user, toast, trackEvent } = useStore();
  const catalogProduct = bySlug(id) || byId(id);
  const [productDetails, setProductDetails] = useState(() => initialProduct ? mapProductDetails(initialProduct, false) : null);
  const [detailLoading, setDetailLoading] = useState(() => !initialProduct);
  const product = useMemo(() => {
    if (catalogProduct && productDetails && (productDetails.id === catalogProduct.id || productDetails.slug === catalogProduct.slug)) {
      return { ...catalogProduct, ...productDetails };
    }
    if (productDetails) return productDetails;
    if (catalogProduct) {
      const isFlat = Array.isArray(catalogProduct.variants) && catalogProduct.variants.some(v => v && !Array.isArray(v.options));
      return isFlat ? {
        ...catalogProduct,
        variants: groupsFromFlatVariants(catalogProduct.variants, Number(catalogProduct.price) || 0),
        variantStock: catalogProduct.variantStock || stockMapFromFlatVariants(catalogProduct.variants),
        variantImages: catalogProduct.variantImages || imageMapFromFlatVariants(catalogProduct.variants),
      } : catalogProduct;
    }
    return null;
  }, [catalogProduct, productDetails]);
  // Variation groups are defined per-product by whoever uploaded it (admin ->
  // AdminCatalog's ProductEditDrawer) — a group only renders when the product
  // actually has one, so a plain accessory with no colour/size shows none.
  // `selected` maps group name -> the chosen option (the {name,hex} object for
  // a 'color' group, or the plain string for a 'text' group).
  const [selected, setSelected] = useState(() => computeDefaultSelected(product));
  const prevProductIdRef = useRef(product?.id ?? id ?? null);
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
      .catch(() => { })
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
    } catch { }
  };
  const [relatedRemote, setRelatedRemote] = useState([]);
  const [alternativesRemote, setAlternativesRemote] = useState([]);

  const isStaffPreview = hasAnyAdminAccess(user);

  useEffect(() => {
    if (!id) { setDetailLoading(false); return; }

    let cancelled = false;
    const hasInitialForId = Boolean(
      initialProduct &&
      (String(initialProduct.slug) === String(id) || String(initialProduct.id) === String(id))
    );

    if (hasInitialForId) {
      const mapped = mapProductDetails(initialProduct, true);
      setProductDetails(mapped);
    }

    if (!hasInitialForId || isStaffPreview) {
      setDetailLoading(!hasInitialForId);
      productsApi.get(id)
        .then(details => {
          if (!cancelled && details) setProductDetails(mapProductDetails(details));
        })
        .catch(() => { /* the safe catalog shape remains usable if detail loading fails */ })
        .finally(() => { if (!cancelled) setDetailLoading(false); });
    } else {
      setDetailLoading(false);
    }

    productsApi.related(id)
      .then(res => { if (!cancelled) setRelatedRemote((Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : []).map(product => mapProductDetails(product))); })
      .catch(() => { });
    productsApi.alternatives(id)
      .then(res => { if (!cancelled) setAlternativesRemote((Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : []).map(product => mapProductDetails(product))); })
      .catch(() => { });

    return () => { cancelled = true; };
  }, [id, initialProduct, isStaffPreview]);
  const related = relatedRemote.length > 0
    ? relatedRemote.slice(0, 5)
    : (product ? byCat(product.category).filter(p => p.id !== product.id).slice(0, 5) : []);
  const faved = !!product && wish.includes(product.id);
  const variantsSignature = (product?.variants || [])
    .map(g => `${g.name}:${(g.options || []).map(o => o.name ?? o.label).join(',')}`)
    .join('|');

  useEffect(() => {
    setQty(1);
    setTab('desc');
  }, [id]);

  useEffect(() => {
    if (!product?.id) return;
    trackEvent?.('view_item', {
      item_id: product.id,
      item_name: product.name,
      value: Number(product.price || 0),
      currency: 'NGN',
    });
  }, [product?.id, product?.name, product?.price, trackEvent]);

  useEffect(() => {
    if (!product) return;
    const groups = Array.isArray(product.variants) ? product.variants : [];
    const currentPid = product.id ?? id ?? null;
    const productChanged = prevProductIdRef.current !== currentPid;
    prevProductIdRef.current = currentPid;

    if (!groups.length) {
      setSelected({});
      return;
    }

    setSelected(prev => {
      const defaults = computeDefaultSelected(product);
      if (productChanged) return defaults;

      const next = {};
      groups.forEach(g => {
        if (!g.options?.length) return;
        const prevVal = optionValue(g, prev?.[g.name]);
        const matchedPrev = prevVal ? g.options.find(o => optionValue(g, o) === prevVal) : null;
        next[g.name] = matchedPrev || defaults[g.name] || g.options[0];
      });
      return next;
    });
  }, [id, product?.id, variantsSignature]);

  const variants = Array.isArray(product?.variants) ? product.variants : [];
  const defaultSelected = useMemo(() => computeDefaultSelected(product), [product]);
  const effectiveSelected = useMemo(() => {
    if (!variants.length) return {};
    const out = {};
    variants.forEach(g => {
      if (!g.options?.length) return;
      const curVal = optionValue(g, selected[g.name]);
      const matched = curVal ? g.options.find(o => optionValue(g, o) === curVal) : null;
      out[g.name] = matched || defaultSelected[g.name] || g.options[0];
    });
    return out;
  }, [variants, selected, defaultSelected]);
  const variantKey = JSON.stringify(effectiveSelected);
  const selectedAttributes = {};
  variants.forEach(g => {
    const sel = effectiveSelected[g.name];
    const val = optionValue(g, sel);
    if (val) selectedAttributes[g.name] = val;
  });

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
  const condition = specs.find(([name, value]) => /^condition$/i.test(name?.trim()) && value)?.[1];
  const price = effectivePrice(product, effectiveSelected);
  const exactComboRec = variants.length && Object.keys(selectedAttributes).length === variants.length
    ? product.variantStock?.[comboKey(selectedAttributes)]
    : null;
  const fallbackComboRec = !exactComboRec && product.variantStock && Object.keys(selectedAttributes).length > 0
    ? Object.values(product.variantStock).find(rec =>
        rec?.attributes && Object.entries(selectedAttributes).every(([k, v]) => rec.attributes[k] === v)
      ) || null
    : null;
  const comboStockRec = exactComboRec || fallbackComboRec;
  const compareAt = comboStockRec?.compare_at_price != null && Number(comboStockRec.compare_at_price) > 0
    ? Number(comboStockRec.compare_at_price)
    : effectiveCompareAtPrice(product, effectiveSelected);
  const hasDiscount = compareAt > price;
  const discountPct = hasDiscount
    ? (comboStockRec?.discount_percentage || product.off || Math.round(((compareAt - price) / compareAt) * 100))
    : 0;
  const comboStock = comboStockRec && comboStockRec.stock !== '' && comboStockRec.stock != null ? Number(comboStockRec.stock) : null;
  const maxQty = variants.length ? Math.max(0, comboStock ?? 0) : Math.max(0, Number(product.stock) || 0);
  const outOfStock = maxQty === 0 || (variants.length > 0 && (!comboStockRec || !availableVariant(comboStockRec)));
  const selectedQty = Math.min(qty, Math.max(1, maxQty));

    const activeVariantImages = (() => {
      const map = product.variantImages;
      if (!map) return null;
      const exact = map.byCombo?.[comboKey(selectedAttributes)];
      if (Array.isArray(exact) && exact.length) return exact;
      for (const [k, val] of Object.entries(selectedAttributes)) {
        const optImgs = map.byOption?.[`${k.toLowerCase()}:${String(val).toLowerCase()}`];
        if (Array.isArray(optImgs) && optImgs.length) return optImgs;
      }
      return null;
  })();

  const handleSelectOption = (group, option) => {
    const optValue = group.type === 'color' ? option.name : option.label;
    setQty(1);
    setSelected(curr => {
      const next = { ...curr, [group.name]: option };
      const stockMap = product.variantStock || {};
      const stockEntries = Object.values(stockMap).filter(e => e && e.attributes);
      if (!stockEntries.length || variants.length <= 1) return next;

      const candidateAttrs = {};
      variants.forEach(g => {
        const s = next[g.name];
        if (s != null) candidateAttrs[g.name] = g.type === 'color' ? s.name : s.label;
      });

      if (stockMap[comboKey(candidateAttrs)]) {
        return next;
      }

      // Snap any incompatible dimensions to the closest valid variant combination
      const matchingEntries = stockEntries.filter(e => e.attributes[group.name] === optValue);
      if (!matchingEntries.length) return next;

      let bestEntry = matchingEntries[0];
      let bestScore = -1;
      for (const entry of matchingEntries) {
        let score = availableVariant(entry) ? 1 : 0;
        for (const [k, v] of Object.entries(candidateAttrs)) {
          if (k !== group.name && entry.attributes[k] === v) score += 10;
        }
        if (score > bestScore) {
          bestScore = score;
          bestEntry = entry;
        }
      }

      const snapped = { ...next };
      variants.forEach(g => {
        const targetVal = bestEntry.attributes[g.name];
        if (targetVal == null) return;
        const foundOpt = (g.options || []).find(o => (g.type === 'color' ? o.name : o.label) === String(targetVal));
        if (foundOpt) snapped[g.name] = foundOpt;
      });
      return snapped;
    });
  };
  const buy = async (checkout) => {
    if (outOfStock) return;
    const selectedVariants = {};
    variants.forEach(g => {
      const sel = effectiveSelected[g.name];
      if (sel == null) return;
      selectedVariants[g.name] = g.type === 'color' ? { label: sel.name, hex: sel.hex } : { label: optionValue(g, sel) };
    });
    const added = await addToCart(product, {
      variants: selectedVariants,
      unitPrice: price,
      compareAtPrice: hasDiscount ? compareAt : 0,
      variantId: comboStockRec?.id ?? null,
      selectedOptions: selectedAttributes,
    }, selectedQty);
    if (checkout && added) go('cart');
  };

  return (
    <div className="page page-fade"><div className="wrap">
      <Breadcrumbs items={[{ label: 'Home', to: ['home'] }, { label: CATEGORIES.find(c => c.slug === product.category)?.name, to: ['shop', product.category] }, { label: product.brand }]} />

      <div className="pdp">
        <Gallery product={product} variantKey={variantKey} activeImages={activeVariantImages} discountPct={discountPct} />
        <div className="pdp-info">
          <div className="row between">
            <span className="pc-brand" style={{ fontSize: 13 }}>{product.brand || 'Limitra'}</span>
            <button className={'icon-btn fav' + (faved ? ' on' : '')} onClick={() => toggleWish(product.id)}><Icon name="heart" size={17} fill={faved ? 'currentColor' : 'none'} /></button>
          </div>
          <h1 style={{ fontSize: 28, margin: '8px 0 12px', lineHeight: 1.15 }}>{product.name}</h1>
          {condition && <p><strong>Condition</strong> {condition}</p>}
          <div className="row" style={{ gap: 12, marginBottom: 18, flexWrap: 'wrap' }}>
            <span className="pc-rate"><Stars value={product.rating} size={15} /> {product.rating}</span>
            <span className="muted" style={{ fontSize: 13 }}>·</span>
            <a className="link-btn" onClick={() => setTab('reviews')}>{product.reviews.toLocaleString()} reviews</a>
            <span className="muted" style={{ fontSize: 13 }}>·</span>
            <span className="row" style={{ gap: 5, color: outOfStock ? 'var(--red)' : 'var(--success)', fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 13 }}><Icon name={outOfStock ? 'info' : 'check'} size={14} stroke={3} /> {outOfStock ? 'Unavailable' : 'In stock'}</span>
          </div>

          <div className="pdp-price" style={{ flexWrap: 'wrap', gap: 10 }}>
            <span className="now">{naira(price)}</span>
            {hasDiscount && (
              <>
                <span className="was">{naira(compareAt)}</span>
                <span className="badge badge-sale">-{discountPct}%</span>
                <span className="badge badge-sale">Save {naira(compareAt - price)}</span>
              </>
            )}
            {(product.discountActive || hasDiscount) && (product.discountEndsAt || product.discount_ends_at) && (
              <DiscountTimer
                endsAt={product.discountEndsAt || product.discount_ends_at}
                remainingSeconds={product.discountRemainingSeconds ?? product.discount_remaining_seconds}
              />
            )}
          </div>

          {variants.length ? variants.map(group => (
            <VariationGroup key={group.name} group={group} selected={effectiveSelected[group.name]} productPrice={product.price} onSelect={handleSelectOption} />
          )) : (
            <div className="variant">
              <div className="v-label">Variations: <b>Standard</b></div>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="chip on" style={{ cursor: 'default' }}>Standard</button>
              </div>
            </div>
          )}

          <div className="buy-row">
            <QtyStepper value={selectedQty} min={1} max={Math.max(1, maxQty)} onChange={setQty} />
            <button className="btn btn-primary btn-lg" style={{ flex: 1 }} disabled={outOfStock} onClick={() => buy(false)}><Icon name="cart" size={18} /> Add to cart</button>
            <button className="btn btn-accent btn-lg" style={{ flex: 1 }} disabled={outOfStock} onClick={() => buy(true)}>Buy now</button>
            <ShareButton product={product} className="btn btn-outline btn-lg share-btn icon-only" compact />
          </div>
          {outOfStock && variants.length > 0
            ? <p className="stock-warn">This option is unavailable. Try another selection.</p>
            : !outOfStock && maxQty <= 5 && <p className="stock-warn"><Icon name="flame" size={14} fill="currentColor" /> Only {maxQty} left</p>}

          <div className="pdp-perks">
            {[['truck', 'Nationwide delivery', 'Tracked shipping across Nigeria'], ['refresh', '7-day returns', 'Easy return policy']].map(([ic, t, s]) => (
              <div key={t} className="perk"><span className="perk-ic"><Icon name={ic} size={18} /></span><div><b>{t}</b><small>{s}</small></div></div>
            ))}
          </div>

          {(() => {
            const affRate = Number(product.affiliateCommissionMaxRate ?? product.affiliateCommissionRate ?? 0);
            if (!(affRate > 0)) return null;
            return (
              <button className="aff-banner" onClick={() => go('affiliate')}>
                <span className="afb-logo"><img src="/assets/logo-icon.png" alt="Limitra" /></span>
                <div className="afb-copy">
                  <b>Affiliate earn for <span className="afb-brand">Limitra</span></b>
                  <span className="afb-earn">Earn up to <b>{naira(Math.round(price * affRate / 100))}</b> ({affRate}%) per sale <Icon name="info" size={13} /></span>
                  <small>Tap to learn more and earn</small>
                </div>
                <span className="afb-cta"><span className="afb-cta-ic"><Icon name="sort" size={16} /></span><span className="afb-cta-txt">View earnings<br />&amp; tools</span><Icon name="chevright" size={16} /></span>
              </button>
            );
          })()}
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
              <p>Every Limitra order ships in tamper-proof packaging and is covered by our buyer-protection guarantee. This product is sold and fulfilled by <b>Limitra</b> with verified quality inspection before dispatch.</p>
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
