'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { celebrityStoresApi } from '@/lib/api/endpoints';
import { Icon } from '@/components/icons/Icon';
import { CELEBRITY_TIERS, CELEBRITY_RATES, COMMISSION_CATEGORIES, STORE_ADVANTAGE, ORDERS_COUNT_YES, ORDERS_COUNT_NO } from '@/lib/creatorPrograms';
import { CreatorProgramSwitcher, PerformanceTierBlock, CommissionTable, WhichOrdersCount, ApplySection } from '@/components/pages/CreatorPrograms';

const CS_STEPS = [
  ['store', 'Create your store', 'Pick a name and claim your unique, shareable store URL in seconds.'],
  ['cart', 'Choose products', 'Pick from millions of products across every category on Limitra.'],
  ['share', 'Share your store', 'Share one link on WhatsApp, TikTok, Instagram & more.'],
  ['dollar', 'Earn', 'Get paid out when your orders are successfully delivered.'],
];

const FAQS = [
  ['How is my commission rate decided?', 'Your rate is based on your qualifying sales within a rolling 90-day period: Celebrity Partner, Premium Celebrity Partner or Celebrity Icon Partner, with the category commission applying on top. Everyone starts at the Celebrity Partner rate.'],
  ['What is the rolling 90-day window?', 'Rather than resetting quarterly, your performance is recalculated continuously using your most recent 90 days. Your tier can move up when you hit the next threshold, or down if recent activity falls below it.'],
  ['Which orders count toward my rank and earnings?', 'Only valid, successfully delivered orders from genuine customers through your approved storefront. Cancelled, refunded, returned, failed, duplicate, self-referred or fraudulent orders do not count and may be reversed.'],
  ['When is my commission paid?', 'Commission is payable only on valid qualifying orders confirmed by Limitra. Payouts may be held for review, reconciliation, fraud screening or return checks.'],
  ['Can my rank go down or my account be removed?', 'Yes. Tier is not permanent, it adjusts automatically with your rolling 90-day results. Limitra may also pause or remove partners for fraud, impersonation or other policy violations.'],
  ['Does it cost anything to join?', 'No. Applying for a Celebrity Store is free. Celebrity Stores are a selective, invite-and-apply program, not every application is approved.'],
];

export function CelebrityStoresPage() {
  const [featuredStores, setFeaturedStores] = useState([]);
  useEffect(() => {
    let active = true;
    celebrityStoresApi.list({ featured: 1, per_page: 4 })
      .then((result) => { if (active) setFeaturedStores(result?.items ?? []); })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  const scrollToApply = () => {
    const el = document.getElementById('apply');
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 90, behavior: 'smooth' });
  };

  return (
    <div className="page page-fade">
      {/* hero */}
      <section className="aff-hero aff-hero-overlap">
        <div className="wrap aff-hero-grid">
          <div className="aff-hero-copy">
            <span className="badge badge-soft"><Icon name="star" size={14} /> Limitra Celebrity Stores</span>
            <h1>Shop Your Favourite <span className="hl">Celebrity&rsquo;s Picks</span></h1>
            <p>Discover exclusive collections curated by your favourite celebrities and creators. From must-have fashion to the latest gadgets. Shop what they love all in one place.</p>
            <div className="hero-cta">
              <button className="btn btn-accent btn-lg" onClick={scrollToApply}>Become a Celebrity Store Partner <Icon name="arrowr" size={18} /></button>
              <button className="btn btn-ghost-light btn-lg" onClick={scrollToApply}>See how it works</button>
            </div>
            <div className="aff-hero-trust">
              <span><Icon name="check" size={15} stroke={3} /> Selective approval</span>
              <span><Icon name="check" size={15} stroke={3} /> Rank up</span>
              <span><Icon name="check" size={15} stroke={3} /> Earn commissions</span>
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
          <div className="aff-hero-stat"><span className="aff-hero-stat-ic"><Icon name="dollar" size={18} /></span><div><b>Higher rates</b><small>commission rates (increases with tier)</small></div></div>
          <div className="aff-hero-stat"><span className="aff-hero-stat-ic"><Icon name="refresh" size={18} /></span><div><b>Rolling 90 days</b><small>performance window</small></div></div>
          <div className="aff-hero-stat"><span className="aff-hero-stat-ic"><Icon name="check" size={18} /></span><div><b>Delivered orders</b><small>count toward your rank</small></div></div>
          <div className="aff-hero-stat"><span className="aff-hero-stat-ic"><Icon name="spark" size={18} /></span><div><b>From sale #1</b><small>start earning commissions</small></div></div>
        </div>
      </div>

      <CreatorProgramSwitcher active="celebrity" />

      {/* advantage */}
      <section className="sec" style={{ paddingTop: 8 }}>
        <div className="wrap">
          <div className="cs-advantage-box">
            <div className="aff-sec-head" style={{ maxWidth: 680 }}>
              <span className="eyebrow">The Celebrity Store advantage</span>
              <h2>More than commissions. It&rsquo;s your brand.</h2>
              <p className="muted" style={{ marginTop: 10, textWrap: 'pretty' }}>With Limitra Celebrity Stores, you get the tools, support and flexibility to turn your audience into a thriving online business. Not just a link.</p>
            </div>
            <div className="aff-perks five">
              {STORE_ADVANTAGE.map(([, t, b]) => (
                <div key={t} className="aff-perk card">
                  <span className="aff-perk-ic"><Icon name="wallet" size={20} /></span>
                  <b>{t}</b>
                  <p className="muted">{b}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <PerformanceTierBlock tiers={CELEBRITY_TIERS} />

      {/* how it works */}
      <section className="sec" style={{ paddingTop: 8 }}>
        <div className="wrap">
          <div className="aff-sec-head">
            <span className="eyebrow">How it works</span>
            <h2>From idea to income in four steps</h2>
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
      <section className="sec" id="featured-stores">
        <div className="wrap">
          <div className="sec-head">
            <div>
              <div className="eyebrow">Explore</div>
              <h2>Featured Celebrity Stores</h2>
            </div>
            <Link className="see-all" href="/celebrity-stores/explore">Explore <Icon name="arrowr" size={15} /></Link>
          </div>
          {featuredStores.length > 0 && <div className="cs-spotlight">
            {featuredStores.map((store) => (
              <Link key={store.slug} className="cs-spotlight-card" href={'/celebrity-stores/' + encodeURIComponent(store.slug)}>
                <div className="cs-spotlight-photo">
                  <img src={store.banner_url || store.logo_url || '/assets/img/hero-microstores.jpg'} alt="" />
                  <div className="cs-spotlight-caption"><b>{store.name}</b>{store.tagline && <small>{store.tagline}</small>}</div>
                </div>
              </Link>
            ))}
          </div>}
        </div>
      </section>

      <CommissionTable
        title="Celebrity Store commission rates"
        desc="You earn a percentage of the sales you generate with rates based on the product category and your current partner tier."
        categories={COMMISSION_CATEGORIES}
        columns={['Celebrity Partner', 'Premium Partner', 'Icon Partner']}
        rates={CELEBRITY_RATES}
      />

      <WhichOrdersCount yes={ORDERS_COUNT_YES} no={ORDERS_COUNT_NO} />

      <ApplySection
        title="Become a Celebrity Store Partner"
        desc="Apply to join. Start at the current category commission on your first valid delivered sale, and climb the tiers as your rolling 90-day performance grows. Fill in the form to get started."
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
            <h2>Ready to be Limitra&rsquo;s next Celebrity Partner?</h2>
            <p>It takes a few minutes to apply. Limitra handles inventory, pricing, checkout, fulfillment and returns — you just share your link and earn.</p>
            <button className="btn btn-lg" style={{ background: '#fff', color: 'var(--orange)' }} onClick={scrollToApply}>Become a Celebrity Store Partner <Icon name="arrowr" size={18} /></button>
          </div>
        </div>
      </section>
    </div>
  );
}
