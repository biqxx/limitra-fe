'use client';
/* LIMITRA, About Us — ported from legacy/pages-about.jsx */
import '@/styles/about.css';
import { usePageCopy } from '@/lib/usePageCopy';
import { Icon } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';

export function AboutPage() {
  const copy = usePageCopy('about');
  const { go } = useStore();

  const stats = [
    ['package', copy("stats.2m"), copy("stats.products-delivered")],
    ['user', copy("stats.850k"), copy("stats.happy-customers")],
    ['store', copy("stats.12k"), copy("stats.verified-sellers")],
    ['truck', copy("stats.36"), copy("stats.states-covered")],
  ];

  const values = [
    ['shield', copy("values.trust-authenticity"), copy("values.every-seller-is-verified-and-products-are")],
    ['truck', copy("values.reliable-delivery"), copy("values.fast-tracked-nationwide-delivery-with-clear-timelines")],
    ['headset', copy("values.customer-obsession"), copy("values.real-support-across-every-channel-whatsapp-app")],
    ['tag', copy("values.fair-pricing"), copy("values.competitive-prices-members-only-deals-and-rewards")],
  ];

  const milestones = [
    [copy("milestones.2026"), copy("milestones.limitra-is-founded"), copy("milestones.started-with-a-simple-goal-make-quality")],
    [copy("milestones.2026-2"), copy("milestones.marketplace-launch"), copy("milestones.opened-our-doors-to-verified-sellers-across")],
    [copy("milestones.2027"), copy("milestones.going-nationwide"), copy("milestones.expanding-delivery-to-all-36-states-with")],
    [copy("milestones.next"), copy("milestones.the-road-ahead"), copy("milestones.building-the-most-loved-shopping-experience-in")],
  ];

  const team = [
    [copy("team.saint-john"), copy("team.founder-ceo"), copy("team.sj")],
    [copy("team.chinedu-okeke"), copy("team.chief-technology-officer"), copy("team.co")],
    [copy("team.fatima-yusuf"), copy("team.head-of-operations"), copy("team.fy")],
    [copy("team.tomiwa-adeyemi"), copy("team.head-of-growth"), copy("team.ta")],
  ];

  return (
    <div className="page page-fade">
      {/* hero */}
      <section className="about-hero">
        <div className="wrap">
          <span className="badge badge-soft"><Icon name="spark" size={14} />{" " + copy("our-story")}</span>
          <h1>{copy("shopping-you-can-trust")}<br />{copy("delivered-across-nigeria")}</h1>
          <p>{copy("limitra-is-a-premium-marketplace-built-to")}</p>
          <div className="hero-cta">
            <button className="btn btn-primary btn-lg" onClick={() => go('shop', 'all')}>{copy("start-shopping") + " "}<Icon name="arrowr" size={18} /></button>
            <button className="btn btn-outline btn-lg" onClick={() => go('careers')}>{copy("join-the-team")}</button>
          </div>
        </div>
      </section>

      <div className="wrap">
        {/* stats */}
        <div className="about-stats">
          {stats.map(([ic, v, l]) => (
            <div key={l} className="about-stat">
              <span className="about-stat-ic"><Icon name={ic} size={20} /></span>
              <div><b>{v}</b><small className="muted">{l}</small></div>
            </div>
          ))}
        </div>

        {/* mission */}
        <section className="about-mission">
          <div className="am-copy">
            <span className="eyebrow">{copy("our-mission")}</span>
            <h2>{copy("make-quality-products-accessible-to-everyone")}</h2>
            <p className="muted">{copy("we-believe-shopping-online-should-feel-effortless")}</p>
            <p className="muted">{copy("no-fakes-no-inflated-prices-no-guesswork")}</p>
          </div>
          <div className="am-art" aria-hidden="true"><span className="ph-label">{copy("brand-lifestyle-image")}</span></div>
        </section>

        {/* values */}
        <section className="about-sec">
          <div className="about-head">
            <span className="eyebrow">{copy("what-we-stand-for")}</span>
            <h2>{copy("our-values")}</h2>
          </div>
          <div className="about-values">
            {values.map(([ic, t, b]) => (
              <div key={t} className="about-value">
                <span className="av-ic"><Icon name={ic} size={22} /></span>
                <b>{t}</b>
                <p className="muted">{b}</p>
              </div>
            ))}
          </div>
        </section>

        {/* timeline */}
        <section className="about-sec">
          <div className="about-head">
            <span className="eyebrow">{copy("our-journey")}</span>
            <h2>{copy("how-far-we-ve-come")}</h2>
          </div>
          <div className="about-timeline">
            {milestones.map(([yr, t, b]) => (
              <div key={t} className="about-ms">
                <div className="ams-year">{yr}</div>
                <div className="ams-body"><b>{t}</b><p className="muted">{b}</p></div>
              </div>
            ))}
          </div>
        </section>

        {/* team */}
        <section className="about-sec">
          <div className="about-head">
            <span className="eyebrow">{copy("the-people")}</span>
            <h2>{copy("meet-the-team")}</h2>
          </div>
          <div className="about-team">
            {team.map(([n, role, initials]) => (
              <div key={n} className="about-member">
                <span className="am-avatar">{initials}</span>
                <b>{n}</b>
                <small className="muted">{role}</small>
              </div>
            ))}
          </div>
        </section>

        {/* CTA */}
        <div className="about-cta">
          <div>
            <b>{copy("ready-to-experience-limitra")}</b>
            <span className="muted">{copy("join-hundreds-of-thousands-shopping-smarter-every")}</span>
          </div>
          <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
            <button className="btn btn-primary btn-lg" onClick={() => go('shop', 'all')}>{copy("shop-now") + " "}<Icon name="arrowr" size={18} /></button>
            <button className="btn btn-outline btn-lg" onClick={() => go('help', 'contact')}>{copy("contact-us")}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
