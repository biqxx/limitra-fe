'use client';
import { usePageCopy } from '@/lib/usePageCopy';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { celebrityStoresApi } from '@/lib/api/endpoints';
import { Icon } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';
import { CELEBRITY_TIERS, CELEBRITY_RATES, COMMISSION_CATEGORIES, STORE_ADVANTAGE, ORDERS_COUNT_YES, ORDERS_COUNT_NO } from '@/lib/creatorPrograms';
import { CreatorProgramSwitcher, PerformanceTierBlock, CommissionTable, WhichOrdersCount, ApplySection } from '@/components/pages/CreatorPrograms';





export function CelebrityStoresPage() {
  const copy = usePageCopy('celebrity-stores');
  const CS_STEPS = [
    ['store', copy("cs_steps.create-your-store"), copy("cs_steps.pick-a-name-and-claim-your-unique")],
    ['cart', copy("cs_steps.choose-products"), copy("cs_steps.pick-from-millions-of-products-across-every")],
    ['share', copy("cs_steps.share-your-store"), copy("cs_steps.share-one-link-on-whatsapp-tiktok-instagram")],
    ['dollar', copy("cs_steps.earn"), copy("cs_steps.get-paid-out-when-your-orders-are")],
  ];

  const FAQS = [
    [copy("faqs.how-is-my-commission-rate-decided"), copy("faqs.your-rate-is-based-on-your-qualifying")],
    [copy("faqs.what-is-the-rolling-90-day-window"), copy("faqs.rather-than-resetting-quarterly-your-performance-is")],
    [copy("faqs.which-orders-count-toward-my-rank-and"), copy("faqs.only-valid-successfully-delivered-orders-from-genuine")],
    [copy("faqs.when-is-my-commission-paid"), copy("faqs.commission-is-payable-only-on-valid-qualifying")],
    [copy("faqs.can-my-rank-go-down-or-my"), copy("faqs.yes-tier-is-not-permanent-it-adjusts")],
    [copy("faqs.does-it-cost-anything-to-join"), copy("faqs.no-applying-for-a-celebrity-store-is")],
  ];

  const { go, hasCelebrityStore } = useStore();
  const primaryRoute = hasCelebrityStore ? 'celebrityStoreDashboard' : 'becomeCelebrity';
  const primaryLabel = hasCelebrityStore ? 'Open My Celebrity Store Dashboard' : copy("become-a-celebrity-store-partner");
  const finalLabel = hasCelebrityStore ? 'Open My Celebrity Store Dashboard' : copy("become-a-celebrity-store-partner-2");

  const [featuredStores, setFeaturedStores] = useState([]);
  useEffect(() => {
    let active = true;
    celebrityStoresApi.list({ featured: 1, per_page: 4 })
      .then((result) => {
        const items = result?.items ?? [];
        if (items.length > 0) {
          if (active) setFeaturedStores(items);
          return null;
        }
        return celebrityStoresApi.list({ per_page: 4 });
      })
      .then((fallback) => {
        if (active && fallback) setFeaturedStores(fallback?.items ?? []);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  const scrollToHow = () => {
    const el = document.getElementById('how-it-works');
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 90, behavior: 'smooth' });
  };

  return (
    <div className="page page-fade">
      {/* hero */}
      <section className="aff-hero aff-hero-overlap">
        <div className="wrap aff-hero-grid">
          <div className="aff-hero-copy">
            <span className="badge badge-soft"><Icon name="star" size={14} />{" " + copy("limitra-celebrity-stores")}</span>
            <h1>{copy("shop-your-favourite") + " "}<span className="hl">{copy("celebrity-s-picks")}</span></h1>
            <p>{copy("discover-exclusive-collections-curated-by-your-favourite")}</p>
            <div className="hero-cta">
              <button className="btn btn-accent btn-lg" onClick={() => go(primaryRoute)}>{primaryLabel + " "}<Icon name="arrowr" size={18} /></button>
              <button className="btn btn-ghost-light btn-lg" onClick={scrollToHow}>{copy("see-how-it-works")}</button>
            </div>
            <div className="aff-hero-trust">
              <span><Icon name="check" size={15} stroke={3} />{" " + copy("selective-approval")}</span>
              <span><Icon name="check" size={15} stroke={3} />{" " + copy("rank-up")}</span>
              <span><Icon name="check" size={15} stroke={3} />{" " + copy("earn-commissions")}</span>
            </div>
          </div>
          <div className="aff-hero-visual">
            <img src="/assets/img/celebrity-hero.png" alt="Celebrity partners shopping their own curated Limitra stores" />
          </div>
        </div>
      </section>
      {/* Outside .aff-hero deliberately — that section has overflow:hidden
          (for its decorative glow), which would clip this card's overlap
          into the section below if it were a descendant instead. */}
      <div className="wrap aff-hero-stats-wrap">
        <div className="aff-hero-stats">
          <div className="aff-hero-stat"><span className="aff-hero-stat-ic"><Icon name="dollar" size={18} /></span><div><b>{copy("higher-rates")}</b><small>{copy("commission-rates-increases-with-tier")}</small></div></div>
          <div className="aff-hero-stat"><span className="aff-hero-stat-ic"><Icon name="refresh" size={18} /></span><div><b>{copy("rolling-90-days")}</b><small>{copy("performance-window")}</small></div></div>
          <div className="aff-hero-stat"><span className="aff-hero-stat-ic"><Icon name="check" size={18} /></span><div><b>{copy("delivered-orders")}</b><small>{copy("count-toward-your-rank")}</small></div></div>
          <div className="aff-hero-stat"><span className="aff-hero-stat-ic"><Icon name="spark" size={18} /></span><div><b>{copy("from-sale-1")}</b><small>{copy("start-earning-commissions")}</small></div></div>
        </div>
      </div>

      <CreatorProgramSwitcher active="celebrity" />

      {/* advantage */}
      <section className="sec" style={{ paddingTop: 8 }}>
        <div className="wrap">
          <div className="cs-advantage-box">
            <div className="aff-sec-head" style={{ maxWidth: 680 }}>
              <span className="eyebrow">{copy("the-celebrity-store-advantage")}</span>
              <h2>{copy("more-than-commissions-it-s-your-brand")}</h2>
              <p className="muted" style={{ marginTop: 10, textWrap: 'pretty' }}>{copy("with-limitra-celebrity-stores-you-get-the")}</p>
            </div>
            <div className="aff-perks five">
              {STORE_ADVANTAGE.map(([ic, t], index) => (
                <div key={t} className="aff-perk card">
                  <span className="aff-perk-ic"><Icon name={ic} size={20} /></span>
                  <b>{copy(`advantages.title-${index + 1}`)}</b>
                  <p className="muted">{copy(`advantages.description-${index + 1}`)}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <PerformanceTierBlock tiers={CELEBRITY_TIERS} />

      {/* how it works */}
      <section className="sec" id="how-it-works" style={{ paddingTop: 8 }}>
        <div className="wrap">
          <div className="aff-sec-head">
            <span className="eyebrow">{copy("how-it-works")}</span>
            <h2>{copy("from-idea-to-income-in-four-steps")}</h2>
          </div>
          <div className="aff-steps">
            {CS_STEPS.map(([ic, t, b], i) => (
              <div key={t} className="aff-step">
                <span className="aff-step-num">{i + 1}</span>
                <span className="aff-step-ic"><Icon name={ic} size={22} /></span>
                <b>{t}</b>
                <p className="muted">{b}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* featured celebrity stores */}
      {featuredStores.length > 0 && (
        <section className="sec" id="featured-stores">
          <div className="wrap">
            <div className="sec-head">
              <div>
                <div className="eyebrow">{copy("explore")}</div>
                <h2>{copy("featured-celebrity-stores")}</h2>
              </div>
              <Link className="see-all" href="/celebrity-stores/explore">{copy("explore-2") + " "}<Icon name="arrowr" size={15} /></Link>
            </div>
            <div className="cs-spotlight">
              {featuredStores.map((store) => (
                <Link key={store.slug} className="cs-spotlight-card" href={'/celebrity-stores/' + encodeURIComponent(store.slug)}>
                  <div className="cs-spotlight-photo">
                    <img src={store.banner_url || store.logo_url || '/assets/img/hero-microstores.jpg'} alt="" />
                    <div className="cs-spotlight-caption"><b>{store.name}</b>{store.tagline && <small>{store.tagline}</small>}</div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <CommissionTable
        channel="celebrity_store"
        title={copy("title.celebrity-store-commission-rates")}
        desc={copy("desc.you-earn-a-percentage-of-the-sales")}
        categories={COMMISSION_CATEGORIES}
        columns={['Celebrity Partner', 'Premium Partner', 'Icon Partner']}
        rates={CELEBRITY_RATES}
      />

      <WhichOrdersCount yes={ORDERS_COUNT_YES} no={ORDERS_COUNT_NO} />

      <ApplySection
        title={copy("title.become-a-celebrity-store-partner")}
        desc={copy("desc.apply-to-join-start-at-the-current")}
        faqs={FAQS}
        apply={{
          rateNote: 'Free to join · commissions on a rolling 90-day basis.',
          termsLabel: 'Celebrity Store',
          program: 'celebrity',
          signupRoute: 'becomeCelebrity',
          signupLabel: 'Create your Celebrity Store account',
        }}
      />

      {/* final cta */}
      <section className="sec">
        <div className="wrap">
          <div className="ms-cta">
            <h2>{copy("ready-to-be-limitra-s-next-celebrity")}</h2>
            <p>{copy("it-takes-a-few-minutes-to-apply")}</p>
            <button className="btn btn-lg" style={{ background: '#fff', color: 'var(--orange)' }} onClick={() => go(primaryRoute)}>{finalLabel + " "}<Icon name="arrowr" size={18} /></button>
          </div>
        </div>
      </section>
    </div>
  );
}
