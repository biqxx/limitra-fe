'use client';
/* LIMITRA, Homepage — ported from legacy/pages-home.jsx */
import { Fragment, useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { routeFor } from '@/lib/routes';
import { Icon } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';
import { SectionHead, ProductCard, Thumb, REAL_IMG, Placeholder, useReveal } from '@/components/ui/Shared';
import { SocialMark } from '@/components/ui/SocialMark';
import { CAT_ICON } from '@/components/chrome/Chrome';
import { FeaturedVideo, normalizeVideo } from '@/components/video/Video';
import { StoreCard, normalizeStore } from '@/components/pages/MicroStoresDirectory';
import { celebrityStoresApi, contentApi, microstoresApi } from '@/lib/api/endpoints';
import { PRODUCTS, CATEGORIES, naira, byId, slugify } from '@/lib/data';
import { CAT_TINTS, bannerColorFor, mapStorefrontProduct } from '@/lib/productMapper';
import { DEFAULT_HERO_SLIDES, DEFAULT_HOME_CARDS, HERO_CONTENT_SLUG, HOME_CARDS_CONTENT_SLUG, isVideoSlide, parseHeroSlides, parseHomeCards } from '@/lib/heroSlides';
import { DEALS_CONTENT_SLUG, DEFAULT_DEALS, hasProductDiscount, isExpiringWithinDays, parseDeals } from '@/lib/dealsContent';

export function Countdown({ hours = 8 }) {
  const [t, setT] = useState(hours * 3600 + 1423);
  useEffect(() => {const id = setInterval(() => setT((x) => x > 0 ? x - 1 : 0), 1000);return () => clearInterval(id);}, []);
  const h = String(Math.floor(t / 3600)).padStart(2, '0');
  const m = String(Math.floor(t % 3600 / 60)).padStart(2, '0');
  const s = String(t % 60).padStart(2, '0');
  return (
    <div className="countdown">
      {[h, m, s].map((u, i) =>
      <Fragment key={i}>
          {i > 0 && <span className="cd-sep">:</span>}
          <span className="cd-unit">{u}</span>
        </Fragment>
      )}
    </div>);

}

const HERO_TRUST = [
['check', 'Verified Products'],
['headset', '24/7 Support'],
['refresh', 'Easy Returns'],
['truck', 'Fast Delivery'],
['tag', 'Best Prices']];

function HeroMedia({ slide, alt, priority = false }) {
  const style = slide.pos ? { objectPosition: slide.pos } : null;
  if (isVideoSlide(slide)) {
    return (
      <video
        className="hero-bg"
        src={slide.video || slide.img}
        poster={slide.poster || undefined}
        autoPlay
        muted
        loop
        playsInline
        style={style}
      />
    );
  }
  return (
    <img
      className="hero-bg"
      src={slide.img}
      alt={alt || ''}
      style={style}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
    />
  );
}

function HeroSlide({ slide, showChips, showStats, priority = false }) {
  const { go } = useStore();
  // A finished banner graphic (logo/headline already baked into the image,
  // e.g. a seasonal campaign asset) — skip the usual eyebrow/h1/body text
  // overlay instead of duplicating what the image already shows, but the
  // CTA button itself isn't part of the image, so that's still real markup.
  if (slide.plain) {
    const ctaLabel = slide.cta || slide.primary?.[0];
    const ctaRoute = slide.route || (slide.primary ? [slide.primary[1], slide.primary[2]] : null);
    return (
      <div className="hero">
        <HeroMedia slide={slide} alt={slide.alt || ''} priority={priority} />
        {ctaLabel && ctaRoute?.[0] && (
          <div className="hero-plain-cta">
            <button className="btn btn-primary btn-lg" onClick={() => go(ctaRoute[0], ctaRoute[1])}>{ctaLabel} <Icon name="arrowr" size={18} /></button>
          </div>
        )}
      </div>
    );
  }
  const [secLabel, secRoute, secParam, secIcon] = slide.secondary || [];
  return (
    <div className="hero">
      <HeroMedia slide={slide} alt={(slide.title || []).join(' ')} priority={priority} />
      <span className="hero-scrim" />
      <div className="hero-overlay">
        <div className="hero-copy" style={{ width: "560px", maxWidth: "100%" }}>
          {slide.eyebrow && <span className="hero-eyebrow">{slide.eyebrow}</span>}
          <h1 style={{ width: "600px", maxWidth: "100%" }}>{slide.title?.[0] || ''}<br /><span className="hl">{slide.title?.[1] || ''}</span>{slide.title?.[2] || ''}</h1>
          {slide.body && <p className="hero-sub">{slide.body}</p>}
          {showStats &&
          <div className="hero-inline-trust">
              {HERO_TRUST.slice(0, 3).map(([ic, label]) =>
            <span className="hit-item" key={label}><span className="hit-ic"><Icon name={ic} size={15} /></span>{label}</span>
            )}
            </div>
          }
          <div className="hero-cta">
            {slide.primary?.[0] && <button className="btn btn-primary btn-lg" onClick={() => go(slide.primary[1], slide.primary[2])}>{slide.primary[0]} <Icon name="arrowr" size={18} /></button>}
            {secLabel && <button className="btn btn-ghost-light btn-lg" onClick={() => go(secRoute, secParam)}>{secIcon && <Icon name={secIcon} size={17} />} {secLabel}</button>}
          </div>
        </div>
        {showChips && slide.offer &&
        <div className="hero-offer">
            <small>{slide.offer[0]}</small>
            <b>{slide.offer[1]}</b>
            <small>{slide.offer[2]}</small>
          </div>
        }
      </div>
    </div>);

}

function HeroSidePanel({ tile }) {
  const { go } = useStore();
  return (
    <button className={'hero-tile ' + tile.cls} onClick={() => go(tile.route, tile.param)}>
      <span className="hero-tile-eyebrow">{tile.eyebrow}</span>
      <b className="hero-tile-title">{tile.title}</b>
      <span className="hero-tile-cta">{tile.cta} <Icon name="arrowr" size={14} /></span>
      <span className={'hero-tile-art' + (tile.img ? ' has-img' : '')} aria-hidden="true">
        {tile.img ? <img src={tile.img} alt="" loading="lazy" decoding="async" /> : null}
      </span>
    </button>);

}

const HERO_TILES = [
{ eyebrow: 'New Season', title: 'Fashion edit', cta: 'Shop now', route: 'shop', param: 'womens', cls: 'tone-accent', ph: 'fashion shot', img: '/assets/img/hero-fashion.jpg' },
{ eyebrow: 'Best Sellers', title: 'Top picks', cta: 'Shop now', route: 'shop', param: 'all', cls: 'tone-navy', ph: 'bestseller shot', img: '/assets/img/celebrity-spotlight-product-1.jpg' },
{ eyebrow: 'Trending', title: 'Latest phones', cta: 'Explore', route: 'shop', param: 'phones', cls: 'tone-primary', ph: 'phone shot', img: '/assets/img/ip17-orange-front.webp' },
{ eyebrow: 'Save big', title: 'Beauty deals', cta: 'Shop deals', route: 'shop', param: 'beauty', cls: 'tone-navy', ph: 'beauty shot', img: '/assets/img/hero-cosmetics.jpg' }];


export function HeroGrid({ cards, heroSlides = null }) {
  const trendingCard = cards ? (cards.trending || DEFAULT_HOME_CARDS.trending) : { ...DEFAULT_HOME_CARDS.trending, img: '' };
  const saveBigCard = cards ? (cards.saveBig || DEFAULT_HOME_CARDS.saveBig) : { ...DEFAULT_HOME_CARDS.saveBig, img: '' };
  return (
    <div className="hero-grid hero-grid-2">
      <HeroCarousel initialSlides={heroSlides} />
      <div className="hero-grid-col">
        <HeroSidePanel tile={trendingCard} />
        <HeroSidePanel tile={saveBigCard} />
      </div>
    </div>);

}

/* Dropped legacy/tweaks.jsx (dev-tooling panel, postMessage'd to a host editor) —
   these are the TWEAK_DEFAULTS values it used to feed HeroCarousel via window.useLimTweaks(). */
const HERO_TWEAKS = { heroAutoplay: true, heroSpeed: 5, heroTransition: 'slide', heroArrows: true, heroDots: true, heroChips: true, heroStats: true };

export function HeroCarousel({ initialSlides = null }) {
  const t = HERO_TWEAKS;
  const [slides, setSlides] = useState(() => (Array.isArray(initialSlides) && initialSlides.length ? initialSlides : DEFAULT_HERO_SLIDES));
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (Array.isArray(initialSlides) && initialSlides.length) {
      setSlides(initialSlides);
      setI((cur) => (cur >= initialSlides.length ? 0 : cur));
      return;
    }
    let active = true;
    contentApi.page(HERO_CONTENT_SLUG).then((entry) => {
      if (!active || !entry) return;
      const parsed = parseHeroSlides(entry);
      setSlides(parsed);
      setI((cur) => (cur >= parsed.length ? 0 : cur));
    }).catch(() => {});
    return () => { active = false; };
  }, [initialSlides]);

  const goTo = (n, d) => {setDir(d != null ? d : n > i ? 1 : -1);setI((n + slides.length) % slides.length);};
  const next = () => goTo(i + 1, 1);
  const prev = () => goTo(i - 1, -1);

  /* touch swipe (mobile) */
  const touch = useRef({ x: 0, y: 0, active: false });
  const onTouchStart = (e) => {const t0 = e.touches[0];touch.current = { x: t0.clientX, y: t0.clientY, active: true };setPaused(true);};
  const onTouchMove = (e) => {
    if (!touch.current.active) return;
    const t0 = e.touches[0];
    if (Math.abs(t0.clientX - touch.current.x) > Math.abs(t0.clientY - touch.current.y) + 6) e.preventDefault();
  };
  const onTouchEnd = (e) => {
    if (!touch.current.active) return;
    const dx = e.changedTouches[0].clientX - touch.current.x;
    const dy = e.changedTouches[0].clientY - touch.current.y;
    touch.current.active = false;
    setPaused(false);
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {dx < 0 ? next() : prev();}
  };

  useEffect(() => {
    if (!t.heroAutoplay || paused) return;
    const id = setInterval(() => setI((x) => (x + 1) % slides.length), Math.max(2, t.heroSpeed) * 1000);
    return () => clearInterval(id);
  }, [t.heroAutoplay, t.heroSpeed, paused, slides.length]);

  return (
    <div className={'hero-carousel mode-' + t.heroTransition} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="hero-banner">
        <div className="hero-viewport" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
          <div className="hero-slide-anim" key={i} style={{ '--dir': dir }}>
            <HeroSlide slide={slides[i]} showChips={t.heroChips} showStats={t.heroStats} priority={i === 0} />
          </div>
        </div>

        {t.heroArrows && slides.length > 1 &&
        <Fragment>
            <button className="hero-arrow edge left" onClick={prev} aria-label="Previous slide"><Icon name="chevleft" size={22} /></button>
            <button className="hero-arrow edge right" onClick={next} aria-label="Next slide"><Icon name="chevright" size={22} /></button>
          </Fragment>
        }

        {t.heroDots && slides.length > 1 &&
        <div className="hero-dots">
            {slides.map((_, n) =>
          <button key={n} className={'hero-dot' + (n === i ? ' on' : '')} onClick={() => goTo(n)} aria-label={'Go to slide ' + (n + 1)}>
                {n === i && t.heroAutoplay && !paused && <span className="hero-dot-fill" style={{ animationDuration: Math.max(2, t.heroSpeed) + 's' }} />}
              </button>
          )}
          </div>
        }
      </div>
    </div>);

}

export function OurMicrostores({ microstores = [] }) {
  const list = (Array.isArray(microstores) ? microstores : []).filter((store) => store?.slug).slice(0, 8);
  if (list.length === 0) return null;
  return (
    <section className="sec" style={{ paddingTop: 40 }}>
      <div className="wrap">
        <SectionHead eyebrow="Curated Shops" title="Our Microstores" seeAllHref={routeFor('microstoresExplore')} seeAllLabel="Explore all" seeAllShort="All" />
        <div className="ms-home-grid">
          {list.map((m) => {
            const pic = m.banner_url || m.logo_url || '/assets/img/hero-microstores.jpg';
            const initial = String(m.name || 'M').trim().slice(0, 1).toUpperCase();
            return (
              <Link
                key={m.id || m.slug}
                className="ms-home-card reveal"
                style={m.theme_color && !m.banner_url && !m.logo_url ? { background: `linear-gradient(135deg, ${m.theme_color}, var(--navy-700))` } : undefined}
                href={routeFor('microstore', [encodeURIComponent(m.slug)])}
              >
                <img src={pic} alt={m.name || 'Microstore'} loading="lazy" decoding="async" />
                <span className="ms-home-scrim" />
                <span className="ms-home-meta">
                  <span className="ms-home-av">
                    {m.logo_url ? <img src={m.logo_url} alt="" loading="lazy" decoding="async" /> : initial}
                  </span>
                  <b>{m.name}</b>
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function FeaturedCelebrityStores({ stores = [] }) {
  const list = (Array.isArray(stores) ? stores : [])
    .filter((store) => store?.slug)
    .slice(0, 8)
    .map((store, i) => normalizeStore(store, i, true));
  if (list.length === 0) return null;
  return (
    <section className="sec" style={{ paddingTop: 40 }}>
      <div className="wrap">
        <SectionHead
          eyebrow="Explore"
          title="Featured Celebrity Stores"
          seeAllHref={routeFor('celebrityStoresExplore')}
          seeAllLabel="Explore all"
          seeAllShort="All"
        />
        <div className="cs-home-grid">
          {list.map((store) => (
            <StoreCard key={store.slug} store={store} celebrity source="home" />
          ))}
        </div>
      </div>
    </section>
  );
}

function CategoryStrip({ categories = null }) {
  const { go } = useStore();
  const stripRef = useRef(null);
  const list = useMemo(() => {
    const raw = Array.isArray(categories) && categories.length > 0 ? categories : CATEGORIES;
    return raw.map((c, i) => {
      const slug = c.slug || slugify(c.name) || `category-${c.id}`;
      const customBanner = bannerColorFor(c.bannerColor ?? c.banner_color);
      return {
        id: c.id ?? slug,
        slug,
        name: c.name,
        icon: c.icon || CAT_ICON[slug] || 'grid',
        image: c.image?.url || (typeof c.image === 'string' ? c.image : null) || c.image_url || null,
        count: Number(c.count ?? c.products_count ?? c.product_count ?? 0) || 0,
        bg: customBanner?.bg || c.tint?.[1] || CAT_TINTS[i % CAT_TINTS.length][1],
        glow: customBanner?.tint?.[0] || c.tint?.[0] || CAT_TINTS[i % CAT_TINTS.length][0],
        accent: customBanner?.accent || c.bannerAccent || null,
      };
    });
  }, [categories]);

  if (list.length === 0) return null;

  const nudge = (dir) => {
    const el = stripRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(260, Math.round(el.clientWidth * 0.72)), behavior: 'smooth' });
  };

  return (
    <section className="sec" style={{ paddingTop: 36 }}>
      <div className="wrap">
        <SectionHead
          eyebrow="Browse departments"
          title="Shop by category"
          onSeeAll={() => go('shop', 'all')}
          seeAllLabel="All categories"
          seeAllShort="All"
        />
        <div className="cat-strip-wrap">
          <button type="button" className="cat-strip-arrow left" onClick={() => nudge(-1)} aria-label="Scroll categories left">
            <Icon name="chevleft" size={18} />
          </button>
          <div className="cat-strip" ref={stripRef}>
            {list.map((c) => (
              <Link
                key={c.slug}
                href={routeFor('shop', [c.slug])}
                className="cat-tile reveal"
                style={{
                  '--cat-bg': c.bg,
                  '--cat-glow': c.glow,
                  ...(c.accent ? { '--cat-accent': c.accent } : {}),
                }}
              >
                <span className={'cat-tile-visual' + (c.image ? ' has-img' : '')}>
                  {c.image ? (
                    <img src={c.image} alt={c.name} loading="lazy" decoding="async" />
                  ) : (
                    <span className="cat-tile-ic">
                      <Icon name={c.icon} size={26} stroke={1.9} />
                    </span>
                  )}
                </span>
                <span className="cat-tile-body">
                  <b>{c.name}</b>
                  <small>{c.count > 0 ? `${c.count.toLocaleString()} items` : 'Explore'}</small>
                </span>
              </Link>
            ))}
          </div>
          <button type="button" className="cat-strip-arrow right" onClick={() => nudge(1)} aria-label="Scroll categories right">
            <Icon name="chevright" size={18} />
          </button>
        </div>
      </div>
    </section>
  );
}

function FlashDeals({ dealsConfig = DEFAULT_DEALS, items = null }) {
  const { go } = useStore();
  const railRef = useRef(null);
  const flashDeal = (dealsConfig || []).find((d) => d.id === 'flash-sales' || d.slug === 'flash-sales');
  const isDisabled = Boolean(flashDeal && flashDeal.active === false);
  let deals = [];
  if (!isDisabled) {
    if (Array.isArray(items)) {
      deals = items.slice(0, 6);
    } else {
      const seen = new Set();
      const flashProducts = [];
      (flashDeal?.productIds || []).forEach((id) => {
        const p = byId(id);
        if (p && hasProductDiscount(p) && !seen.has(p.id)) {
          seen.add(p.id);
          flashProducts.push(p);
        }
      });
      PRODUCTS.filter((p) => isExpiringWithinDays(p, 3)).forEach((p) => {
        if (!seen.has(p.id)) {
          seen.add(p.id);
          flashProducts.push(p);
        }
      });
      const discounted = PRODUCTS.filter(hasProductDiscount);
      deals = (flashProducts.length > 0 ? flashProducts : discounted).slice(0, 6);
    }
  }
  const dealsCount = deals.length;

  useEffect(() => {
    const el = railRef.current;
    if (!el || dealsCount <= 1 || typeof window === 'undefined') return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const SPEED_PX_PER_SEC = 28;
    const RESUME_DELAY_MS = 1200;
    const END_PAUSE_MS = 900;

    let rafId = 0;
    let resumeTimer = null;
    let endTimer = null;
    let paused = false;
    let pointerDown = false;
    let hovered = false;
    let resetting = false;
    let lastTs = 0;
    let pos = el.scrollLeft;
    let lastAutoLeft = el.scrollLeft;

    const clearResume = () => {
      if (resumeTimer) { clearTimeout(resumeTimer); resumeTimer = null; }
    };
    const clearEnd = () => {
      if (endTimer) { clearTimeout(endTimer); endTimer = null; }
    };

    const scheduleResume = () => {
      clearResume();
      resumeTimer = setTimeout(() => {
        resumeTimer = null;
        if (pointerDown || hovered) return;
        pos = el.scrollLeft;
        lastAutoLeft = el.scrollLeft;
        lastTs = 0;
        paused = false;
      }, RESUME_DELAY_MS);
    };

    const pauseAndResumeLater = () => {
      paused = true;
      resetting = false;
      clearEnd();
      scheduleResume();
    };

    const onPointerDown = () => {
      pointerDown = true;
      paused = true;
      resetting = false;
      clearEnd();
      clearResume();
    };

    const onPointerUp = () => {
      if (!pointerDown) return;
      pointerDown = false;
      scheduleResume();
    };

    const onRailScroll = () => {
      if (resetting) {
        if (el.scrollLeft <= 2) {
          resetting = false;
          pos = 0;
          lastAutoLeft = 0;
          lastTs = 0;
        }
        return;
      }
      if (Math.abs(el.scrollLeft - lastAutoLeft) > 2) {
        pos = el.scrollLeft;
        lastAutoLeft = el.scrollLeft;
        pauseAndResumeLater();
      }
    };

    const onPointerEnter = (e) => {
      if (e.pointerType !== 'mouse') return;
      hovered = true;
      paused = true;
      clearResume();
    };

    const onPointerLeave = (e) => {
      if (e.pointerType !== 'mouse') return;
      hovered = false;
      scheduleResume();
    };

    const tick = (ts) => {
      if (!paused && !resetting && !document.hidden) {
        const maxScroll = el.scrollWidth - el.clientWidth;
        if (maxScroll > 2) {
          if (lastTs === 0) {
            lastTs = ts;
            pos = el.scrollLeft;
          } else {
            const dt = Math.min((ts - lastTs) / 1000, 0.05);
            lastTs = ts;
            pos += SPEED_PX_PER_SEC * dt;
            if (pos >= maxScroll) {
              pos = maxScroll;
              lastAutoLeft = pos;
              el.scrollLeft = pos;
              resetting = true;
              clearEnd();
              endTimer = setTimeout(() => {
                endTimer = null;
                if (!paused) {
                  el.scrollTo({ left: 0, behavior: 'smooth' });
                  endTimer = setTimeout(() => {
                    endTimer = null;
                    if (resetting) {
                      resetting = false;
                      pos = el.scrollLeft;
                      lastAutoLeft = pos;
                      lastTs = 0;
                    }
                  }, 700);
                } else {
                  resetting = false;
                }
              }, END_PAUSE_MS);
            } else {
              lastAutoLeft = pos;
              el.scrollLeft = pos;
            }
          }
        }
      } else {
        lastTs = 0;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    window.addEventListener('touchstart', onPointerDown, { passive: true });
    window.addEventListener('touchend', onPointerUp, { passive: true });
    window.addEventListener('touchcancel', onPointerUp, { passive: true });
    window.addEventListener('scroll', pauseAndResumeLater, { passive: true });
    window.addEventListener('wheel', pauseAndResumeLater, { passive: true });
    el.addEventListener('scroll', onRailScroll, { passive: true });
    el.addEventListener('pointerenter', onPointerEnter);
    el.addEventListener('pointerleave', onPointerLeave);

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      clearResume();
      clearEnd();
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('touchend', onPointerUp);
      window.removeEventListener('touchcancel', onPointerUp);
      window.removeEventListener('scroll', pauseAndResumeLater);
      window.removeEventListener('wheel', pauseAndResumeLater);
      el.removeEventListener('scroll', onRailScroll);
      el.removeEventListener('pointerenter', onPointerEnter);
      el.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [dealsCount]);

  if (isDisabled || dealsCount === 0) return null;
  return (
    <section className="sec">
      <div className="wrap">
        <div className="flash-band reveal">
          <div className="flash-head">
            <div className="row" style={{ gap: 14 }}>
              <span className="flash-ic"><Icon name="flame" size={24} fill="currentColor" /></span>
              <div>
                <h2 style={{ color: '#fff', fontSize: 26 }}>Flash Deals</h2>
                <p style={{ color: 'rgba(255,255,255,.8)', fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: 13 }}>Ends in</p>
              </div>
              <Countdown />
            </div>
            <button className="btn flash-see-top" style={{ background: 'rgba(255,255,255,.16)', color: '#fff' }} onClick={() => go('shop', 'deals')}>See all <Icon name="arrowr" size={16} /></button>
          </div>
          <div className="rail flash-rail" ref={railRef}>
            {deals.map((p) => <div key={p.id} className="flash-rail-item"><ProductCard product={p} /></div>)}
          </div>
          <button className="btn flash-see-bottom" style={{ background: 'rgba(255,255,255,.16)', color: '#fff' }} onClick={() => go('shop', 'deals')}>See all deals <Icon name="arrowr" size={16} /></button>
        </div>
      </div>
    </section>);

}

export function ImageShowcase() {
  const { go } = useStore();
  const slides = [
    { img: '/assets/img/hero-fashion.jpg', eyebrow: 'New season', title: 'Fashion that moves with you', cta: 'Shop fashion', route: 'shop', param: 'womens' },
    { img: '/assets/img/hero-cosmetics.jpg', eyebrow: 'Beauty', title: 'Glow that speaks for itself', cta: 'Shop cosmetics', route: 'shop', param: 'beauty' },
    { img: '/assets/img/hero-tech.jpg', eyebrow: 'Work & play', title: 'Premium tech, smarter prices', cta: 'Shop electronics', route: 'shop', param: 'electronics' },
    { img: '/assets/img/hero-audio.jpg', eyebrow: 'New season · audio', title: 'Sound that moves you', cta: 'Shop audio', route: 'shop', param: 'electronics' },
  ];
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const n = slides.length;
  const go2 = (x) => setI((x + n) % n);
  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => setI(x => (x + 1) % n), 5000);
    return () => clearInterval(id);
  }, [paused, n]);
  const s = slides[i];
  const touch = useRef(null);
  const onTouchStart = (e) => { touch.current = e.touches[0].clientX; };
  const onTouchEnd = (e) => {
    if (touch.current == null) return;
    const dx = e.changedTouches[0].clientX - touch.current;
    if (Math.abs(dx) > 45) go2(dx < 0 ? i + 1 : i - 1);
    touch.current = null;
  };
  return (
    <section className="sec">
      <div className="wrap">
        <div className="showcase" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          {slides.map((sl, x) => (
            <div key={x} className={'showcase-slide' + (x === i ? ' on' : '')} style={{ backgroundImage: `url('${sl.img}')` }} aria-hidden={x !== i} />
          ))}
          <div className="showcase-scrim" />
          <div className="showcase-copy">
            <h2>{s.title}</h2>
            <button className="btn btn-primary btn-lg" onClick={() => go(s.route, s.param)}>{s.cta} <Icon name="arrowr" size={18} /></button>
          </div>
          <button className="showcase-arrow left" onClick={() => go2(i - 1)} aria-label="Previous"><Icon name="chevleft" size={22} /></button>
          <button className="showcase-arrow right" onClick={() => go2(i + 1)} aria-label="Next"><Icon name="chevright" size={22} /></button>
          <div className="showcase-dots">
            {slides.map((_, x) => <button key={x} className={'showcase-dot' + (x === i ? ' on' : '')} onClick={() => go2(x)} aria-label={'Slide ' + (x + 1)}>{x === i && !paused && <span className="showcase-dot-fill" style={{ animationDuration: '5s' }} />}</button>)}
          </div>
        </div>
      </div>
    </section>
  );
}

function PromoBanners({ cards }) {
  const { go } = useStore();
  const newSeason = cards ? (cards.newSeason || DEFAULT_HOME_CARDS.newSeason) : { ...DEFAULT_HOME_CARDS.newSeason, img: '' };
  const workAndPlay = cards ? (cards.workAndPlay || DEFAULT_HOME_CARDS.workAndPlay) : { ...DEFAULT_HOME_CARDS.workAndPlay, img: '' };
  return (
    <section className="sec" style={{ paddingTop: 8 }}>
      <div className="wrap promo-2">
        <div className="promo-card navy reveal" onClick={() => go(newSeason.route || 'shop', newSeason.param || 'electronics')}>
          <div>
            <span className="eyebrow" style={{ color: 'var(--orange-soft)' }}>{newSeason.eyebrow}</span>
            <h3>{newSeason.title}</h3>
            <p>{newSeason.body}</p>
            <span className="promo-link">{newSeason.cta} <Icon name="arrowr" size={15} /></span>
          </div>
          <div className="promo-ph">{newSeason.img ? <img src={newSeason.img} alt={newSeason.title || 'New season'} loading="lazy" decoding="async" /> : null}</div>
        </div>
        <div className="promo-card orange reveal" onClick={() => go(workAndPlay.route || 'shop', workAndPlay.param || 'computing')}>
          <div>
            <span className="eyebrow" style={{ color: '#fff', opacity: .85 }}>{workAndPlay.eyebrow}</span>
            <h3>{workAndPlay.title}</h3>
            <p>{workAndPlay.body}</p>
            <span className="promo-link">{workAndPlay.cta} <Icon name="arrowr" size={15} /></span>
          </div>
          <div className="promo-ph">{workAndPlay.img ? <img src={workAndPlay.img} alt={workAndPlay.title || 'Work and play'} loading="lazy" decoding="async" /> : null}</div>
        </div>
      </div>
    </section>);

}

function ProductRow({ eyebrow, title, items, cat }) {
  const { go } = useStore();
  if (items.length === 0) return null;
  return (
    <section className="sec">
      <div className="wrap">
        <SectionHead eyebrow={eyebrow} title={title} onSeeAll={() => go('shop', cat || 'all')} />
        <div className="grid-prod new-arrivals-grid">
          {items.map((p) => <div key={p.id} className="reveal"><ProductCard product={p} /></div>)}
        </div>
      </div>
    </section>);

}

function WhyLimitra() {
  const feats = [
  ['shield', 'Buyer protection', 'Shop with confidence. Eligible issues are resolved fairly.'],
  ['truck', 'Delivery duration', 'Free nationwide delivery for eligible products.'],
  ['refresh', 'Easy Returns', 'Returns accepted only for eligible issues under Limitra’s return policy.'],
  ['headset', '24/7 support', 'Real humans, ready to help any time you need.']];

  return (
    <section className="sec">
      <div className="wrap why-grid">
        {feats.map(([ic, t, b]) =>
        <div key={t} className="why-card reveal">
            <span className="why-ic"><Icon name={ic} size={22} /></span>
            <div><b>{t}</b><p className="muted">{b}</p></div>
          </div>
        )}
      </div>
    </section>);

}

function buildCatsById(catList) {
  const catsById = {};
  (Array.isArray(catList) ? catList : []).forEach((c, i) => {
    const slug = c.slug || slugify(c.name) || `category-${c.id}`;
    catsById[c.id] = {
      id: c.id,
      slug,
      name: c.name,
      count: c.products_count ?? c.product_count ?? c.count ?? 0,
      tint: CAT_TINTS[i % CAT_TINTS.length],
    };
  });
  return catsById;
}

function dedupeRawProducts(lists) {
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const p of list) {
      if (!p || p.id == null || seen.has(p.id)) continue;
      seen.add(p.id);
      out.push(p);
    }
  }
  return out;
}

function parseHomePayload(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const fullCats = Array.isArray(payload.full_categories) ? payload.full_categories : [];
  const catsById = buildCatsById(fullCats);
  const mapList = (list) => (Array.isArray(list) ? list.map((p) => mapStorefrontProduct(p, catsById)) : null);

  const rawCatalog = dedupeRawProducts([
    payload.flash_deals,
    payload.top_picks,
    payload.trending_products,
    payload.new_arrivals,
    payload.featured_products,
    payload.catalog_products,
  ]);
  const mappedAll = rawCatalog.map((p) => mapStorefrontProduct(p, catsById));

  const explicitFlash = mapList(payload.flash_deals);
  const explicitTopPicks = mapList(payload.top_picks);
  const explicitTrending = mapList(payload.trending_products);
  const explicitArrivals = mapList(payload.new_arrivals);

  const fallbackFlash = mappedAll.filter(hasProductDiscount).slice(0, 6);
  const flashIdSet = new Set((explicitFlash ?? fallbackFlash).map((p) => p.id));
  const fallbackTopPicks = mappedAll.filter((p) => !flashIdSet.has(p.id)).slice(0, 10);
  const fallbackTrending = mappedAll.filter((p) => p.bestseller).slice(0, 5);
  const newTagged = mappedAll.filter((p) => p.badges.includes('new'));
  const seenNew = new Set(newTagged.map((p) => p.id));
  const fallbackArrivals = newTagged.concat(mappedAll.filter((p) => !seenNew.has(p.id))).slice(0, 10);

  return {
    hasConsolidated: Array.isArray(payload.full_categories),
    heroSlides: payload.hero_slides ? parseHeroSlides(payload.hero_slides) : DEFAULT_HERO_SLIDES,
    homeCards: payload.home_cards ? parseHomeCards(payload.home_cards) : DEFAULT_HOME_CARDS,
    dealsConfig: payload.deals_offers ? parseDeals(payload.deals_offers) : DEFAULT_DEALS,
    videos: Array.isArray(payload.featured_videos) ? payload.featured_videos.map(normalizeVideo).filter(Boolean) : [],
    microstores: Array.isArray(payload.microstores) ? payload.microstores.slice(0, 8) : [],
    celebrityStores: Array.isArray(payload.celebrity_stores) ? payload.celebrity_stores.slice(0, 8) : [],
    fullCategories: fullCats,
    rawCatalog,
    flashDeals: explicitFlash ?? fallbackFlash,
    topPicks: (explicitTopPicks && explicitTopPicks.length > 0 ? explicitTopPicks : fallbackTopPicks).slice(0, 10),
    trending: (explicitTrending ?? fallbackTrending).slice(0, 5),
    arrivals: (explicitArrivals ?? fallbackArrivals).slice(0, 10),
  };
}

export function HomePage({ initialData = null }) {
  useReveal();
  const { catalogLoading, catalogVersion, loadCatalog, hydrateCatalog } = useStore();
  const initialParsed = useMemo(() => parseHomePayload(initialData), [initialData]);

  const [homeReady, setHomeReady] = useState(Boolean(initialParsed));
  const [heroSlides, setHeroSlides] = useState(() => initialParsed?.heroSlides || DEFAULT_HERO_SLIDES);
  const [homeCards, setHomeCards] = useState(() => initialParsed?.homeCards || DEFAULT_HOME_CARDS);
  const [dealsConfig, setDealsConfig] = useState(() => initialParsed?.dealsConfig || DEFAULT_DEALS);
  const [videos, setVideos] = useState(() => initialParsed?.videos || []);
  const [microstores, setMicrostores] = useState(() => initialParsed?.microstores || []);
  const [celebrityStores, setCelebrityStores] = useState(() => initialParsed?.celebrityStores || []);
  const [flashDealsItems, setFlashDealsItems] = useState(() => initialParsed?.flashDeals ?? null);
  const [homeCategories, setHomeCategories] = useState(() => initialParsed?.fullCategories || []);
  const [topPicksItems, setTopPicksItems] = useState(() => initialParsed?.topPicks ?? null);
  const [trendingItems, setTrendingItems] = useState(() => initialParsed?.trending ?? null);
  const [arrivalItems, setArrivalItems] = useState(() => initialParsed?.arrivals ?? null);

  // Hydrate StoreProvider (Header nav categories, MegaMenu, SearchBar, EloAI)
  // from the server-provided /home payload with zero extra client API requests.
  useEffect(() => {
    if (!initialParsed) return;
    if (initialParsed.fullCategories.length > 0 || initialParsed.rawCatalog.length > 0) {
      hydrateCatalog(initialParsed.fullCategories, initialParsed.rawCatalog);
    } else {
      loadCatalog();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Client-side fallback only when SSR had no initialData (e.g. backend offline during ISR)
  useEffect(() => {
    if (initialParsed) return;
    let active = true;
    contentApi.home()
      .then(async (homeRes) => {
        if (!active) return;
        const parsed = parseHomePayload(homeRes);
        if (parsed?.hasConsolidated) {
          setHeroSlides(parsed.heroSlides);
          setHomeCards(parsed.homeCards);
          setDealsConfig(parsed.dealsConfig);
          setVideos(parsed.videos);
          setMicrostores(parsed.microstores);
          setCelebrityStores(parsed.celebrityStores);
          setHomeCategories(parsed.fullCategories);
          setFlashDealsItems(parsed.flashDeals);
          setTopPicksItems(parsed.topPicks);
          setTrendingItems(parsed.trending);
          setArrivalItems(parsed.arrivals);
          hydrateCatalog(parsed.fullCategories, parsed.rawCatalog);
          setHomeReady(true);
          return;
        }
        // Legacy backend fallback (before consolidated /home is deployed)
        const [heroRes, cardsRes, dealsRes, storesRes, celebRes] = await Promise.allSettled([
          contentApi.page(HERO_CONTENT_SLUG),
          contentApi.page(HOME_CARDS_CONTENT_SLUG),
          contentApi.page(DEALS_CONTENT_SLUG),
          microstoresApi.list({ per_page: 8 }),
          celebrityStoresApi.list({ per_page: 8 }),
          loadCatalog(),
        ]);
        if (!active) return;
        if (heroRes.status === 'fulfilled' && heroRes.value) setHeroSlides(parseHeroSlides(heroRes.value));
        setHomeCards(cardsRes.status === 'fulfilled' && cardsRes.value ? parseHomeCards(cardsRes.value) : DEFAULT_HOME_CARDS);
        if (dealsRes.status === 'fulfilled' && dealsRes.value) setDealsConfig(parseDeals(dealsRes.value));
        if (Array.isArray(homeRes?.featured_videos)) setVideos(homeRes.featured_videos.map(normalizeVideo).filter(Boolean));
        if (storesRes.status === 'fulfilled' && storesRes.value) {
          const rawStores = storesRes.value?.items ?? storesRes.value?.data?.items ?? storesRes.value?.data ?? [];
          setMicrostores(Array.isArray(rawStores) ? rawStores.slice(0, 8) : []);
        }
        if (celebRes.status === 'fulfilled' && celebRes.value) {
          const rawCeleb = celebRes.value?.items ?? celebRes.value?.data?.items ?? celebRes.value?.data ?? [];
          setCelebrityStores(Array.isArray(rawCeleb) ? rawCeleb.slice(0, 8) : []);
        }
        setHomeReady(true);
      })
      .catch(() => {
        if (!active) return;
        loadCatalog();
        setHomeReady(true);
      });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!homeReady || (!initialParsed && flashDealsItems === null && catalogLoading)) {
    return (
      <div className="page-loader" role="status" aria-live="polite">
        <div className="page-loader-spinner" />
        <span>Loading Limitra…</span>
      </div>
    );
  }

  void catalogVersion;
  const topPicks = topPicksItems ?? PRODUCTS.slice(0, 10);
  const topPickIds = new Set(topPicks.map((p) => p.id));
  const trending = (trendingItems ?? PRODUCTS.filter((p) => p.bestseller).slice(0, 5)).filter((p) => !topPickIds.has(p.id));
  const newTagged = PRODUCTS.filter((p) => p.badges.includes('new'));
  const arrivalsSeen = new Set(newTagged.map((p) => p.id));
  const arrivals = arrivalItems ?? newTagged.concat(PRODUCTS.filter((p) => !arrivalsSeen.has(p.id))).slice(0, 10);
  return (
    <div className="page-fade">
      <div className="wrap" style={{ paddingTop: 28 }}><HeroGrid cards={homeCards} heroSlides={heroSlides} /></div>
      <CategoryStrip categories={homeCategories} />
      <OurMicrostores microstores={microstores} />
      <FlashDeals dealsConfig={dealsConfig} items={flashDealsItems} />
      <ProductRow eyebrow="Curated for you" title="Top picks" items={topPicks} cat="top-picks" />
      <FeaturedCelebrityStores stores={celebrityStores} />
      <ProductRow eyebrow="Best sellers" title="Trending this week" items={trending} cat="trending" />
      <PromoBanners cards={homeCards} />
      <ProductRow eyebrow="Just landed" title="New arrivals" items={arrivals} cat="new" />
      <ImageShowcase />
      <FeaturedVideo videos={videos} />
      <WhyLimitra />
    </div>);

}

function PromoteModal({ data, onClose }) {
  const { toast, go, user, referral } = useStore();
  const { p, pct, earn } = data;
  const [copied, setCopied] = useState(false);
  const refCode = user?.affiliate_code || user?.referral_code || referral?.code || '';
  const url = `https://limitra.com.ng/product/${p.slug || p.id}${refCode ? `?ref=${encodeURIComponent(refCode)}` : ''}`;
  const msg = `Check out ${p.name} on Limitra — ${naira(p.price)}`;
  const enc = encodeURIComponent;
  const copy = async () => {try {await navigator.clipboard.writeText(url);} catch (e) {}setCopied(true);toast('Referral link copied');setTimeout(() => setCopied(false), 1800);};
  useEffect(() => {const k = (e) => {if (e.key === 'Escape') onClose();};window.addEventListener('keydown', k);document.body.style.overflow = 'hidden';return () => {window.removeEventListener('keydown', k);document.body.style.overflow = '';};}, [onClose]);
  const targets = [
  ['whatsapp', 'WhatsApp', `https://wa.me/?text=${enc(msg + ' ' + url)}`, false],
  ['facebook', 'Facebook', `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`, false],
  ['x', 'X', `https://twitter.com/intent/tweet?text=${enc(msg)}&url=${enc(url)}`, false],
  ['instagram', 'Instagram', 'https://www.instagram.com/', true],
  ['tiktok', 'TikTok', 'https://www.tiktok.com/', true]];

  return createPortal(
    <div className="qv-overlay" onClick={(e) => {e.stopPropagation();if (e.target === e.currentTarget) onClose();}}>
      <div className="promote-modal" onClick={(e) => e.stopPropagation()}>
        <button className="qv-x" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        <div className="promote-head">
          <span className="promote-thumb"><Thumb product={p} src={REAL_IMG[p.id]} /></span>
          <div><span className="pc-brand" style={{ fontSize: 11 }}>{p.brand}</span><b className="promote-name">{p.name}</b><div className="promote-earn"><Icon name="dollar" size={14} /> Earn {naira(earn)} <small>· {pct}% commission</small></div></div>
        </div>
        <div className="promote-link-label">Your referral link</div>
        <div className="promote-copy">
          <input readOnly value={url} onFocus={(e) => e.target.select()} />
          <button className="btn btn-primary btn-sm" onClick={copy}><Icon name={copied ? 'check' : 'copy'} size={15} stroke={copied ? 3 : 2} /> {copied ? 'Copied' : 'Copy'}</button>
        </div>
        <div className="promote-share-label">Share to</div>
        <div className="promote-share">
          {targets.map(([cls, label, href, copyFirst]) =>
          <button key={cls} className={'aff-share-btn ' + cls} title={'Share on ' + label} onClick={async () => {if (copyFirst) {try {await navigator.clipboard.writeText(url);toast('Link copied — paste it in ' + label);} catch (e) {}}window.open(href, '_blank', 'noopener,noreferrer');}}>
              <SocialMark name={label === 'X' ? 'X' : label} size={16} />
            </button>
          )}
        </div>
        <p className="promote-foot"><Icon name="info" size={13} /> Not an affiliate yet? <a onClick={() => {onClose();go('affiliate');}}>Join the program</a> to start earning.</p>
      </div>
    </div>,
    document.body
  );
}
