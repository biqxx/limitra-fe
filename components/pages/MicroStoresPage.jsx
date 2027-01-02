'use client';
/* LIMITRA, MicroStores (public marketing/landing page) */
import { useEffect, useState } from 'react';
import { usePageCopy } from '@/lib/usePageCopy';
import { Icon } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';
import { Placeholder } from '@/components/ui/Shared';
import { microstoresApi } from '@/lib/api/endpoints';
import { MICROSTORE_TIERS, MICROSTORE_RATES, COMMISSION_CATEGORIES, STORE_ADVANTAGE, ORDERS_COUNT_YES, ORDERS_COUNT_NO } from '@/lib/creatorPrograms';
import { CreatorProgramSwitcher, PerformanceTierBlock, CommissionTable, WhichOrdersCount, ApplySection } from '@/components/pages/CreatorPrograms';

const TINTS = ['#0438B6', '#F67208', '#107A45', '#8E55E6'];

function unwrapFeaturedStores(res) {
  const raw = Array.isArray(res) ? res : (res?.data || res?.items || res?.microstores || []);
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 4).map((s, i) => ({
    slug: s.slug,
    name: s.name || 'MicroStore',
    color: s.theme_color || TINTS[i % TINTS.length],
    logoUrl: s.logo_url || null,
    products: Array.isArray(s.products) ? s.products : [],
  }));
}

export function MicroStoresPage() {
  const copy = usePageCopy('microstores');
  const [featuredStores, setFeaturedStores] = useState([]);
  useEffect(() => {
    let active = true;
    microstoresApi.list({ per_page: 4 })
      .then((res) => { if (active) setFeaturedStores(unwrapFeaturedStores(res)); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const MS_TRUST = [
    ['package', copy("ms_trust.no-inventory-required")],
    ['truck', copy("ms_trust.products-delivery-returns-handled-by-limitra")],
    ['dollar', copy("ms_trust.earn-on-delivered-sales")],
    ['spark', copy("ms_trust.ai-content-tools-for-your-store")],
  ];

  const MS_STEPS = [
    ['store', copy("ms_steps.create-your-store"), copy("ms_steps.pick-a-name-and-claim-your-unique")],
    ['cart', copy("ms_steps.choose-products"), copy("ms_steps.pick-from-millions-of-products-across-every")],
    ['share', copy("ms_steps.share-your-store"), copy("ms_steps.share-one-link-on-whatsapp-tiktok-instagram")],
    ['dollar', copy("ms_steps.earn"), copy("ms_steps.get-paid-out-when-your-orders-are")],
  ];

  const AFFILIATE_PERKS = [copy("affiliate_perks.share-a-single-product-link"), copy("affiliate_perks.earn-on-tracked-sales")];

  const STORE_PERKS = [copy("store_perks.personalized-storefront"), copy("store_perks.choose-your-niche-products"), copy("store_perks.ai-content-studio"), copy("store_perks.track-sales-earnings"), copy("store_perks.build-your-brand")];

  const FAQS = [
    [copy("faqs.how-is-my-commission-rate-decided"), copy("faqs.your-rate-is-based-on-your-qualifying")],
    [copy("faqs.what-is-the-rolling-90-day-window"), copy("faqs.rather-than-resetting-quarterly-your-performance-is")],
    [copy("faqs.which-orders-count-toward-my-rank-and"), copy("faqs.only-valid-successfully-delivered-orders-from-genuine")],
    [copy("faqs.when-is-my-commission-paid"), copy("faqs.commission-is-payable-only-on-valid-qualifying")],
    [copy("faqs.can-my-rank-go-down-or-my"), copy("faqs.yes-tier-is-not-permanent-it-adjusts")],
    [copy("faqs.does-it-cost-anything-to-join"), copy("faqs.no-the-limitra-microstores-program-is-free")],
  ];

  const { go, hasMicrostore } = useStore();
  const primaryRoute = hasMicrostore ? 'microstoreDashboard' : 'startMicrostore';
  const primaryLabel = hasMicrostore ? 'Open My MicroStore Dashboard' : copy("become-a-microstore-partner");
  const finalLabel = hasMicrostore ? 'Open My MicroStore Dashboard' : copy("become-a-microstore-partner-2");

  return (
    <div className="page page-fade">
      {/* hero */}
      <section className="ms-hero">
        <div className="wrap ms-hero-grid">
          <div className="ms-hero-copy">
            <span className="badge badge-soft">{copy("limitra-microstorestm")}</span>
            <h1>{copy("become-a-limitra")}<br /><span className="hl">{copy("microstore-partner")}</span></h1>
            <p>{copy("curate-products-share-your-own-storefront-and") + " "}<b>{copy("commissions")}</b>{" " + copy("on-valid-orders")}</p>
            <div className="hero-cta">
              <button className="btn btn-accent btn-lg" onClick={() => go(primaryRoute)}>{primaryLabel + " "}<Icon name="arrowr" size={18} /></button>
              <button className="btn btn-ghost-light btn-lg" onClick={() => go('microstoresExplore')}>{copy("explore-microstores")}</button>
            </div>
            <div className="ms-hero-trust">
              {MS_TRUST.map(([ic, label]) => (
                <span key={label}><Icon name={ic} size={16} />{label}</span>
              ))}
            </div>
            <p style={{ marginTop: 14, fontSize: 13.5, color: 'rgba(255,255,255,.88)', display: 'flex', alignItems: 'center', gap: 8, maxWidth: 460 }}>
              <Icon name="clock" size={15} style={{ color: 'var(--orange-soft)', flex: 'none' }} />
              <span>Monthly payments are made on the <b>15th</b> of every month for qualifying delivered orders.</span>
            </p>
          </div>

          <div className="ms-hero-visual">
            <img src="/assets/img/micro.png" alt="A Limitra MicroStore partner's storefront on her phone" />
          </div>
        </div>
      </section>

      <CreatorProgramSwitcher active="microstores" />

      {/* advantage */}
      <section className="sec" style={{ paddingTop: 8 }}>
        <div className="wrap">
          <div className="aff-sec-head" style={{ maxWidth: 680 }}>
            <span className="eyebrow">{copy("the-microstores-advantage")}</span>
            <h2>{copy("more-than-commissions-it-s-your-brand")}</h2>
            <p className="muted" style={{ marginTop: 10, textWrap: 'pretty' }}>{copy("with-limitra-microstores-you-get-the-tools")}</p>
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
      </section>

      <PerformanceTierBlock tiers={MICROSTORE_TIERS} />

      {/* how it works */}
      <section className="sec" style={{ paddingTop: 8 }}>
        <div className="wrap">
          <div className="aff-sec-head">
            <span className="eyebrow">{copy("how-it-works")}</span>
            <h2>{copy("from-idea-to-income-in-four-steps")}</h2>
          </div>
          <div className="aff-steps">
            {MS_STEPS.map(([ic, t, b], i) => (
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

      {/* comparison */}
      <section className="sec" style={{ paddingTop: 8 }}>
        <div className="wrap">
          <div className="aff-sec-head">
            <span className="eyebrow">{copy("two-ways-to-earn")}</span>
            <h2>{copy("affiliate") + " "}<span className="hl">{copy("vs")}</span>{" " + copy("microstore-partner-2")}</h2>
            <p className="muted" style={{ marginTop: 10, textWrap: 'pretty' }}>{copy("an-affiliate-promotes-individual-product-links-a")}</p>
          </div>
          <div className="ms-compare">
            <div className="ms-compare-card plain">
              <div className="ms-compare-top">
                <span className="ms-compare-ic"><Icon name="share" size={20} /></span>
                <div><b>{copy("affiliate-2")}</b><p>{copy("shares-a-product-link-earns-on-tracked")}</p></div>
              </div>
              <div className="ms-url-pill"><span>{copy("limitra-com-ng-product-123")}</span><Icon name="link" size={14} /></div>
              <div className="ms-check-list">
                {AFFILIATE_PERKS.map(p => <span key={p}><Icon name="check" size={13} stroke={3} /> {p}</span>)}
              </div>
            </div>

            <span className="ms-vs-badge">{copy("vs-2")}</span>

            <div className="ms-compare-card highlight">
              <div className="ms-compare-top">
                <span className="ms-compare-ic"><Icon name="store" size={20} /></span>
                <div><b>{copy("microstore-partner-3")}</b><p>{copy("operates-a-personalized-limitra-storefront-builds-an")}</p></div>
              </div>
              <div className="ms-url-pill"><span>{copy("limitra-com-ng-amara")}</span><Icon name="link" size={14} /></div>
              <div className="ms-check-list">
                {STORE_PERKS.map(p => <span key={p}><Icon name="check" size={13} stroke={3} /> {p}</span>)}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* featured microstores (live API) */}
      {featuredStores.length > 0 && (
        <section className="sec" id="featured-stores">
          <div className="wrap">
            <div className="sec-head">
              <div>
                <div className="eyebrow">{copy("explore")}</div>
                <h2>{copy("featured-microstores")}</h2>
              </div>
              <a className="see-all" onClick={() => go('microstoresExplore')} style={{ cursor: 'pointer' }}>{copy("see-all") + " "}<Icon name="arrowr" size={15} /></a>
            </div>
            <div className="ms-stores">
              {featuredStores.map(s => (
                <div key={s.slug} className="ms-store-card card">
                  <div className="ms-store-head">
                    <span className="ms-store-avatar" style={{ background: s.color }}>
                      {s.logoUrl ? <img src={s.logoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }} /> : <Icon name="store" size={18} />}
                    </span>
                    <div><b>{s.name}</b><small>limitra.com.ng/microstores/{s.slug}</small></div>
                  </div>
                  {s.products.length > 0 && (
                    <div className="ms-store-thumbs">
                      {s.products.slice(0, 4).map((p, idx) => (
                        <div key={p.id || idx} className="ms-store-thumb">
                          {p.image || p.thumbnail ? (
                            <img src={p.image || p.thumbnail} alt={p.name || ''} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }} />
                          ) : (
                            <Placeholder label={(p.name || 'Item').split(' ')[0]} product={{ tint: s.color }} />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  <button className="btn btn-outline btn-sm btn-block" onClick={() => go('microstore', s.slug)}>{copy("view-store") + " "}<Icon name="arrowr" size={14} /></button>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      <CommissionTable
        channel="microstore"
        categories={COMMISSION_CATEGORIES}
        columns={['Creator', 'Pro Creator', 'Elite Creator']}
        rates={MICROSTORE_RATES}
      />

      <WhichOrdersCount yes={ORDERS_COUNT_YES} no={ORDERS_COUNT_NO} />

      <ApplySection
        title={copy("title.become-a-microstore-partner")}
        desc={copy("desc.apply-to-join-start-at-the-current")}
        faqs={FAQS}
        apply={{
          rateNote: 'Free to join · monthly payments made on the 15th · commissions on a rolling 90-day basis.',
          termsLabel: 'MicroStores',
          program: 'microstore',
          signupRoute: 'startMicrostore',
          signupLabel: 'Create your MicroStore account',
        }}
      />

      {/* final cta */}
      <section className="sec">
        <div className="wrap">
          <div className="ms-cta">
            <h2>{copy("ready-to-become-a-microstore-partner")}</h2>
            <p>{copy("it-takes-a-few-minutes-to-set")}</p>
            <button className="btn btn-lg" style={{ background: '#fff', color: 'var(--orange)' }} onClick={() => go(primaryRoute)}>{finalLabel + " "}<Icon name="arrowr" size={18} /></button>
          </div>
        </div>
      </section>
    </div>
  );
}
