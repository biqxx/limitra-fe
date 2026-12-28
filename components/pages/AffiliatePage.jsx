'use client';
/* LIMITRA, Affiliate program (public marketing/landing page) — ported from legacy/pages-affiliate.jsx,
   later updated to a flat per-category commission model (see lib/creatorPrograms.js) and the shared
   "Choose your Creator Program" switcher (components/pages/CreatorPrograms.jsx). */
import { usePageCopy } from '@/lib/usePageCopy';
import { Icon } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';
import { AFFILIATE_RATES, COMMISSION_CATEGORIES, ORDERS_COUNT_YES, ORDERS_COUNT_NO } from '@/lib/creatorPrograms';
import { CreatorProgramSwitcher, CommissionTable, WhichOrdersCount, ApplySection } from '@/components/pages/CreatorPrograms';

export function AffiliatePage() {
  const copy = usePageCopy('affiliate');
  const scrollToApply = () => {
    const el = document.getElementById('apply');
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 90, behavior: 'smooth' });
  };

  const stats = [
    ['dollar', copy("stats.standard"), copy("stats.commission-rates")],
    ['refresh', copy("stats.rolling-90-days"), copy("stats.performance-window")],
    ['check', copy("stats.delivered-orders"), copy("stats.count-toward-your-rank")],
    ['spark', copy("stats.from-sale-1"), copy("stats.start-earning-commissions")],
  ];
  const steps = [
    ['user', copy("steps.apply-get-approved"), copy("steps.sign-up-free-and-get-approved-to")],
    ['share', copy("steps.share-your-links"), copy("steps.promote-limitra-products-to-your-audience-via")],
    ['bag', copy("steps.drive-delivered-orders"), copy("steps.only-valid-successfully-delivered-orders-from-genuine")],
    ['refresh', copy("steps.earn-commissions"), copy("steps.get-paid-for-every-qualifying-sale-made")],
  ];
  const perks = [
    ['user', copy("perks.join-affiliate"), copy("perks.earn-standard-commissions-on-every-sale-made")],
    ['refresh', copy("perks.earn-commissions"), copy("perks.get-paid-for-every-qualifying-sale-made")],
    ['grid', copy("perks.real-time-dashboard"), copy("perks.track-clicks-delivered-orders-current-rank-and")],
    ['shield', copy("perks.valid-orders-protected"), copy("perks.commission-is-confirmed-on-valid-delivered-orders")],
    ['gift', copy("perks.approved-creatives"), copy("perks.use-limitra-issued-banners-product-shots-and")],
    ['headset', copy("perks.dedicated-support"), copy("perks.a-partner-team-and-clear-program-rules")],
  ];
  const faqs = [
    [copy("faqs.how-is-my-commission-rate-decided"), copy("faqs.your-rate-is-based-on-the-number")],
    [copy("faqs.what-is-the-rolling-90-day-window"), copy("faqs.rather-than-resetting-quarterly-your-performance-is")],
    [copy("faqs.does-the-affiliate-have-a-tier-system"), copy("faqs.no-unlike-microstores-and-celebrity-stores-affiliate")],
    [copy("faqs.when-is-my-commission-paid"), copy("faqs.commission-is-payable-only-on-valid-qualifying")],
    [copy("faqs.what-s-the-requirement-for-becoming-an"), copy("faqs.just-an-approved-referral-channel-your-instagram")],
    [copy("faqs.does-it-cost-anything-to-join"), copy("faqs.no-the-limitra-affiliate-program-is-completely")],
  ];

  return (
    <div className="page page-fade">
      {/* hero */}
      <section className="aff-hero aff-hero-big-img">
        <div className="wrap aff-hero-grid">
          <div className="aff-hero-copy">
            <span className="badge badge-soft"><Icon name="spark" size={14} />{" " + copy("limitra-affiliate-program")}</span>
            <h1><span className="aff-hero-nowrap">{copy("share-what-you-love")}</span><br /><span className="hl">{copy("earn-while-you-do")}</span></h1>
            <p>{copy("turn-your-audience-into-income-recommend-nigeria") + " "}<b>{copy("commissions")}</b>{" " + copy("on-valid-delivered-orders-your-rate-is")}</p>
            <div className="hero-cta">
              <button className="btn btn-accent btn-lg" onClick={scrollToApply}>{copy("become-an-affiliate") + " "}<Icon name="arrowr" size={18} /></button>
              <button className="btn btn-ghost-light btn-lg" onClick={scrollToApply}>{copy("see-how-it-works")}</button>
            </div>
            <div className="aff-hero-trust">
              <span><Icon name="check" size={15} stroke={3} />{" " + copy("free-to-join")}</span>
              <span><Icon name="check" size={15} stroke={3} />{" " + copy("earn-from-sale-1")}</span>
              <span><Icon name="check" size={15} stroke={3} />{" " + copy("up-to-5")}</span>
            </div>
          </div>
          <div className="aff-hero-visual">
            <img src="/assets/img/affiliate-hero.png" alt="An affiliate sharing their Limitra link, earning 1-5% commission" />
          </div>
        </div>
      </section>

      {/* stats */}
      <div className="wrap">
        <div className="aff-stats">
          {stats.map(([ic, v, l]) => (
            <div key={l} className="aff-stat">
              <span className="aff-stat-ic"><Icon name={ic} size={20} /></span>
              <div><b>{v}</b><small className="muted">{l}</small></div>
            </div>
          ))}
        </div>
      </div>

      <CreatorProgramSwitcher active="affiliate" />

      {/* how it works */}
      <section className="sec" style={{ paddingTop: 8 }}>
        <div className="wrap">
          <div className="aff-sec-head">
            <span className="eyebrow">{copy("how-it-works")}</span>
            <h2>{copy("start-earning-in-four-simple-steps")}</h2>
          </div>
          <div className="aff-steps">
            {steps.map(([ic, t, b], i) => (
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

      {/* perks */}
      <section className="sec" style={{ paddingTop: 8 }}>
        <div className="wrap">
          <div className="aff-sec-head">
            <span className="eyebrow">{copy("why-join")}</span>
            <h2>{copy("everything-you-need-to-earn-more")}</h2>
          </div>
          <div className="aff-perks">
            {perks.map(([ic, t, b]) => (
              <div key={t} className="aff-perk card">
                <span className="aff-perk-ic"><Icon name={ic} size={20} /></span>
                <b>{t}</b>
                <p className="muted">{b}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <WhichOrdersCount yes={ORDERS_COUNT_YES} no={ORDERS_COUNT_NO} />

      <ApplySection
        title={copy("title.become-a-limitra-affiliate")}
        desc={copy("desc.apply-to-join-get-commissions-commission-varies")}
        faqs={faqs}
        apply={{
          rateNote: 'Free to join · up to 5% commission on a rolling 90-day basis.',
          termsLabel: 'Affiliate',
          program: 'affiliate',
          signupRoute: 'becomeAffiliate',
          signupLabel: 'Create your Affiliate account',
        }}
      />

      <CommissionTable
        channel="affiliate"
        categories={COMMISSION_CATEGORIES}
        columns={['Commissions']}
        rates={AFFILIATE_RATES}
      />
    </div>
  );
}
