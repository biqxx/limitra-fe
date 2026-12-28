'use client';
import '@/styles/affiliate.css';
import '@/styles/creator-programs.css';
import { usePageCopy } from '@/lib/usePageCopy';
import { POLICY_PATHS } from '@/lib/policyRoutes';
/* Shared building blocks for Limitra's three "creator program" marketing pages
   (AffiliatePage.jsx, MicroStoresPage.jsx, CelebrityStoresPage.jsx) — the
   program-switcher cards, the 90-day performance-tier block, the per-category
   commission-rate table, the "which orders count" block, and the apply
   form + FAQ section. Keeping these in one place means the three pages stay
   visually and numerically consistent instead of drifting copies. */
import { useEffect, useState } from 'react';
import { StoreAudienceFields, emptyStoreApplication, storeAudiencePayload } from '@/components/forms/StoreAudienceFields';
import Link from 'next/link';
import { Icon, Logo } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';
import { affiliateApi, myMicrostoreApi, myCelebrityStoreApi, publicCommissionsApi } from '@/lib/api/endpoints';
import { messageFrom } from '@/lib/api/errors';
import { CREATOR_PROGRAMS } from '@/lib/creatorPrograms';

export function CreatorProgramSwitcher({ active }) {
  const copy = usePageCopy('creator-program-sections');
  const { go } = useStore();
  return (
    <section className="sec" style={{ paddingBottom: 8 }}>
      <div className="wrap">
        <div className="aff-sec-head">
          <span className="eyebrow">{copy("switcher.three-ways-to-earn-one-limitra")}</span>
          <h2>{copy("switcher.choose-your") + " "}<span className="hl">{copy("switcher.creator-program")}</span></h2>
          <p className="muted" style={{ marginTop: 10, textWrap: 'pretty' }}>{copy("switcher.whether-you-are-sharing-products-building-your")}</p>
        </div>
        <div className="cp-switch">
          {CREATOR_PROGRAMS.map(p => (
            <div key={p.key} className={'cp-card card' + (active === p.key ? ' on' : '') + (p.dark ? ' dark' : '')}>
              <img className="cp-card-photo" src={p.photo} alt="" aria-hidden="true" style={p.photoPosition ? { objectPosition: p.photoPosition } : undefined} />
              <div className="cp-card-head">
                <Logo height={18} white={p.dark} />
                <b>{copy(`programs.${p.key}-name`)}</b>
                <small>{copy(`programs.${p.key}-tagline`)}</small>
              </div>
              <p className="cp-card-desc">{copy(`programs.${p.key}-desc`)}</p>
              {p.ribbon && <span className="cp-card-ribbon">{copy(`programs.${p.key}-ribbon`)}</span>}
              <div className="cp-card-stats">
                <div className="cp-card-min"><Icon name="user" size={18} /><div><small>{copy("switcher.minimum")}</small><b>{p.minValue}</b><small>{copy(`programs.${p.key}-minSub`)}</small></div></div>
                <ul className="cp-card-list">
                  {p.bullets.map((bullet, index) => <li key={bullet}><Icon name="check" size={13} stroke={3} /> {copy(`programs.${p.key}-bullet-${index + 1}`)}</li>)}
                </ul>
              </div>
              <button className="btn btn-accent btn-block btn-sm" onClick={() => go(p.route)}>{copy(`programs.${p.key}-cta`)} <Icon name="arrowr" size={14} /></button>
              <span className="cp-card-foot">{copy(`programs.${p.key}-footer`)}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function PerformanceTierBlock({ eyebrow: eyebrowProp, title: titleProp, desc, tiers }) {
  const copy = usePageCopy('creator-program-sections');
  const eyebrow = eyebrowProp ?? copy("tiers.your-performance-every-90-days");
  const title = titleProp ?? copy("tiers.every-90-days-is-a-new-opportunity");
  return (
    <section className="sec" style={{ paddingTop: 8 }}>
      <div className="wrap">
        <div className="aff-sec-head">
          <span className="eyebrow">{eyebrow}</span>
          <h2>{title}</h2>
          {desc && <p className="muted" style={{ marginTop: 10, textWrap: 'pretty' }}>{desc}</p>}
        </div>
        <div className={'aff-tiers' + (tiers.length === 5 ? ' five' : '')}>
          {tiers.map(t => (
            <div key={t.key} className={'aff-tier card' + (t.featured ? ' featured' : '')}>
              {t.tag && <span className="aff-tier-tag">{t.tag}</span>}
              <span className="aff-tier-name">{t.name}</span>
              <span className="aff-tier-range" style={{ marginTop: 10 }}><b>{t.range}</b><small>{copy("tiers.qualifying-sales-90-days")}</small></span>
              <p className="muted aff-tier-sub">{t.sub}{t.sub2 && <><br />{t.sub2}</>}</p>
            </div>
          ))}
        </div>
        <p className="muted" style={{ textAlign: 'center', marginTop: 22, fontSize: 13.5, maxWidth: 640, marginInline: 'auto', textWrap: 'pretty' }}>{copy("tiers.it-s-a-rolling-90-day-window") + " "}</p>
      </div>
    </section>
  );
}

export function CommissionTable({ title: titleProp, desc: descProp, categories, columns, rates, channel }) {
  const copy = usePageCopy('creator-program-sections');
  const title = titleProp ?? copy("commission.different-products-different-rates");
  const desc = descProp ?? copy("commission.you-earn-a-percentage-of-the-sales");
  const [liveData, setLiveData] = useState(null);

  useEffect(() => {
    if (!channel) return undefined;
    let active = true;
    publicCommissionsApi.rates()
      .then((res) => {
        if (!active) return;
        const entry = res?.[channel] || res?.data?.[channel] || null;
        if (entry) setLiveData(entry);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [channel]);

  const tiers = Array.isArray(liveData?.volume_tiers) ? liveData.volume_tiers : [];
  const basePct = liveData?.global_rate_percent != null ? Number(liveData.global_rate_percent) : null;
  const formatLiveRate = (pct, tier) => {
    if (!tier) return `${pct}%`;
    return liveData.tier_rate_behavior === 'override'
      ? `${tier.rate_percent}%`
      : `${Math.min(100, Math.round((pct + Number(tier.rate_percent)) * 100) / 100)}%`;
  };
  const liveColumns = liveData
    ? ['Base Rate', ...tiers.map((t) => `${t.name} (₦${Number(t.min_monthly_sales_ngn).toLocaleString('en-NG')}+/mo)`)]
    : null;
  const liveRows = liveData
    ? [
        { label: 'All other categories (Global default)', pct: basePct ?? 0 },
        ...(liveData.category_rates || []).map((r) => ({ label: r.category_name, pct: Number(r.rate_percent) })),
      ]
    : null;

  return (
    <section className="sec" style={{ paddingTop: 8 }}>
      <div className="wrap">
        <div className="cp-rate-card card">
          <span className="eyebrow">{copy("commission.commission-rates-by-product-category")}</span>
          <h2 style={{ marginTop: 6 }}>{title}</h2>
          <p className="muted" style={{ marginTop: 8, marginBottom: 20, textWrap: 'pretty' }}>
            {desc}{" " + copy("commission.all-commissions-are-subject-to-product-level")}
            {liveData && tiers.length > 0 && (
              <>
                {' '}Monthly volume tiers apply {liveData.tier_application_mode === 'retroactive' ? 'retroactively to all eligible sales in the month once reached' : 'progressively to sales above each monthly cutoff'}.
              </>
            )}
          </p>
          <div className="cp-rate-table-wrap">
            <table className="cp-rate-table">
              <thead>
                <tr>
                  <th>{copy("commission.product-category")}</th>
                  {(liveColumns || columns).map((c) => <th key={c}>{c}</th>)}
                </tr>
              </thead>
              <tbody>
                {liveRows ? (
                  liveRows.map((row) => (
                    <tr key={row.label}>
                      <td>{row.label}</td>
                      <td>{row.pct}%</td>
                      {tiers.map((t) => <td key={t.id || t.name}>{formatLiveRate(row.pct, t)}</td>)}
                    </tr>
                  ))
                ) : (
                  categories.map((cat) => {
                    const r = rates[cat];
                    const vals = Array.isArray(r) ? r : [r];
                    return <tr key={cat}><td>{cat}</td>{vals.map((v, i) => <td key={i}>{v}</td>)}</tr>;
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}

export function WhichOrdersCount({ yes, no }) {
  const copy = usePageCopy('creator-program-sections');
  return (
    <section className="sec" style={{ paddingTop: 8 }}>
      <div className="wrap">
        <div className="aff-sec-head">
          <span className="eyebrow">{copy("orders.fair-transparent")}</span>
          <h2>{copy("orders.which-orders-count")}</h2>
        </div>
        <div className="aff-counts">
          <div className="count-card card yes">
            <div className="count-head"><span className="count-ic ok"><Icon name="check" size={18} stroke={3} /></span><b>{copy("orders.orders-that-count")}</b></div>
            <ul>{yes.map((item, index) => <li key={item}><Icon name="check" size={16} stroke={3} /> {copy(`orders.included-${index + 1}`)}</li>)}</ul>
          </div>
          <div className="count-card card no">
            <div className="count-head"><span className="count-ic bad"><Icon name="close" size={18} stroke={3} /></span><b>{copy("orders.orders-that-don-t-count")}</b></div>
            <ul>{no.map((item, index) => <li key={item}><Icon name="close" size={16} stroke={2.5} /> {copy(`orders.excluded-${index + 1}`)}</li>)}</ul>
          </div>
        </div>
      </div>
    </section>
  );
}

function CreatorField({ label, value, onChange, err, placeholder, type = 'text', full }) {
  return (
    <div className="field" style={{ gridColumn: full ? '1 / -1' : 'auto' }}>
      <label>{label}</label>
      <input className={'input' + (err ? ' err' : '')} type={type} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} />
      {err && <span className="err-msg">{err}</span>}
    </div>
  );
}

function StoreQuickCreate({ program }) {
  const { go, toast } = useStore();
  const isCelebrity = program === 'celebrity';
  const label = isCelebrity ? 'Celebrity Store' : 'Microstore';
  const [f, setF] = useState({ name: '', tagline: '', ...emptyStoreApplication });
  const [err, setErr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const set = (key, value) => setF((current) => ({ ...current, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    if (!f.name.trim()) { setErr('Enter a store name'); return; }
    setErr('');
    setSubmitting(true);
    try {
      const api = isCelebrity ? myCelebrityStoreApi : myMicrostoreApi;
      await api.create({ name: f.name.trim(), tagline: f.tagline.trim() || undefined, ...storeAudiencePayload(f) });
      setSubmitted(true);
    } catch (error) {
      toast(messageFrom(error, 'Could not submit your store application'));
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="aff-success card">
        <div className="success-check" style={{ width: 64, height: 64, marginBottom: 16 }}><Icon name="check" size={30} stroke={3} /></div>
        <h3 style={{ fontSize: 22 }}>{label} application submitted</h3>
        <p className="muted">Your storefront will become public after an admin approves it.</p>
        <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => go(isCelebrity ? 'celebrityStoreDashboard' : 'microstoreDashboard')}>Go to dashboard</button>
      </div>
    );
  }

  return (
    <form className="aff-form card" onSubmit={submit}>
      <h3 style={{ fontSize: 22, marginBottom: 12 }}>Apply for a {label}</h3>
      <div className="form-grid">
        <CreatorField label="Store name" full value={f.name} onChange={(value) => set('name', value)} err={err} />
        <CreatorField label="Tagline (optional)" full value={f.tagline} onChange={(value) => set('tagline', value)} />
        <StoreAudienceFields form={f} onChange={set} />
      </div>
      <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={submitting} style={{ marginTop: 18 }}>
        {submitting ? 'Submitting…' : 'Submit application'}
      </button>
    </form>
  );
}

export function CreatorApplyForm({ rateNote: rateNoteProp, termsLabel = 'Affiliate', signupRoute, signupLabel: signupLabelProp, program = 'affiliate' }) {
  const copy = usePageCopy('creator-program-sections');
  const rateNote = rateNoteProp ?? copy("form.free-to-join-earn-commissions-on-a");
  const signupLabel = signupLabelProp ?? copy("form.create-your-account");
  const { go, toast, isAuthenticated } = useStore();
  const [f, setF] = useState({ name: '', email: '', channel: 'instagram', handle: '', audience: '10k-50k', about: '' });
  const [errs, setErrs] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [appStatus, setAppStatus] = useState(null);

  useEffect(() => {
    if (!isAuthenticated || program !== 'affiliate') return;
    let active = true;
    affiliateApi.applicationStatus()
      .then((res) => { if (active && res && (res.status || res.application)) setAppStatus(res.application || res); })
      .catch(() => {});
    return () => { active = false; };
  }, [isAuthenticated, program]);

  // Anonymous visitors don't get the apply form at all — joining a program
  // starts from its own dedicated signup flow (CreatorSignup.jsx), which
  // creates the account and submits the application in one go, instead of
  // faking a success here with nothing ever reaching the backend.
  if (!isAuthenticated && signupRoute) {
    return (
      <div className="aff-form card" style={{ textAlign: 'center' }}>
        <h3 style={{ fontSize: 22, marginBottom: 8 }}>{copy("form.ready-to-join")}</h3>
        <p className="muted" style={{ marginBottom: 20 }}>{rateNote}</p>
        <button className="btn btn-primary btn-block btn-lg" onClick={() => go(signupRoute)}>{signupLabel} <Icon name="arrowr" size={18} /></button>
        <p className="muted" style={{ fontSize: 13, marginTop: 14 }}>{copy("form.already-applied") + " "}<a className="link-btn" onClick={() => go('auth', 'signin')}>{copy("form.sign-in")}</a>{" " + copy("form.to-check-your-status") + " "}</p>
      </div>
    );
  }

  // Already signed in: MicroStore creation is instant and self-service
  // (no `applications` endpoint for it, unlike Affiliate) — skip straight
  // to a focused create form instead of the affiliate-shaped fields below.
  if (isAuthenticated && program === 'microstore') return <StoreQuickCreate program="microstore" />;

  // Celebrity Store creation is instant and self-service (no `applications`
  // endpoint for it, same as MicroStore) — skip straight to a focused create
  // form instead of the affiliate-shaped fields below.
  if (isAuthenticated && program === 'celebrity') return <StoreQuickCreate program="celebrity" />;

  const submit = async (e) => {
    e.preventDefault();
    const er = {};
    if (!f.name.trim()) er.name = 'Enter your full name';
    if (!/^\S+@\S+\.\S+$/.test(f.email)) er.email = 'Enter a valid email';
    if (!f.handle.trim()) er.handle = 'Add your channel / page link';
    setErrs(er);
    if (Object.keys(er).length) return;
    setSubmitting(true);
    try {
      const handle = f.handle.trim();
      const res = await affiliateApi.apply({
        promotion_channels: [f.channel],
        website_url: handle ? (/^https?:\/\//i.test(handle) ? handle : `https://${handle}`) : undefined,
        notes: f.about.trim() || undefined,
      });
      setAppStatus(res?.application || res);
      toast('Application submitted!');
    } catch (err) {
      toast(messageFrom(err, 'Could not submit application'));
    } finally {
      setSubmitting(false);
    }
  };

  if (appStatus) {
    return (
      <div className="aff-success card">
        <div className="success-check" style={{ width: 64, height: 64, marginBottom: 16 }}><Icon name="clock" size={30} /></div>
        <h3 style={{ fontSize: 22 }}>{copy("form.application") + " "}{appStatus.status || 'received'}</h3>
        <p className="muted" style={{ marginTop: 8 }}>
          {appStatus.status === 'approved'
            ? 'Your creator application has been approved. Head to your Affiliate Dashboard to start sharing links.'
            : appStatus.status === 'rejected'
              ? 'Your application was declined.'
              : 'We have your application on file and our team is reviewing it.'}
        </p>
        {appStatus.status === 'approved' && (
          <Link href="/affiliate/dashboard" className="btn btn-primary" style={{ marginTop: 14 }}>{copy("form.open-affiliate-dashboard")}</Link>
        )}
        {appStatus.status === 'rejected' && (
          <button type="button" className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => setAppStatus(null)}>{copy("form.apply-again")}</button>
        )}
      </div>
    );
  }

  return (
    <form className="aff-form card" onSubmit={submit}>
      <h3 style={{ fontSize: 22, marginBottom: 4 }}>{copy("form.apply-to-the-program")}</h3>
      <p className="muted" style={{ fontSize: 14, marginBottom: 20 }}>{rateNote}</p>
      <div className="form-grid">
        <CreatorField label={copy("form.full-name")} value={f.name} onChange={v => setF(s => ({ ...s, name: v }))} err={errs.name} placeholder={copy("form.lucy-limitra")} />
        <CreatorField label={copy("form.email-address")} type="email" value={f.email} onChange={v => setF(s => ({ ...s, email: v }))} err={errs.email} placeholder={copy("form.you-email-com")} />
        <div className="field">
          <label>{copy("form.main-channel")}</label>
          <div className="sort-wrap" style={{ height: 49, borderRadius: 'var(--r-sm)', width: '100%' }}>
            <select className="sort-sel" style={{ width: '100%' }} value={f.channel} onChange={e => setF(s => ({ ...s, channel: e.target.value }))}>
              {['Instagram', 'TikTok', 'YouTube', 'X / Twitter', 'Blog / Website', 'WhatsApp / Telegram'].map(c => <option key={c}>{c}</option>)}
            </select>
            <Icon name="chevdown" size={15} className="muted sort-chev" />
          </div>
        </div>
        <div className="field">
          <label>{copy("form.audience-size")}</label>
          <div className="sort-wrap" style={{ height: 49, borderRadius: 'var(--r-sm)', width: '100%' }}>
            <select className="sort-sel" style={{ width: '100%' }} value={f.audience} onChange={e => setF(s => ({ ...s, audience: e.target.value }))}>
              {['Under 10k', '10k-50k', '50k-250k', '250k+'].map(c => <option key={c}>{c}</option>)}
            </select>
            <Icon name="chevdown" size={15} className="muted sort-chev" />
          </div>
        </div>
        <CreatorField label={copy("form.channel-page-link")} full value={f.handle} onChange={v => setF(s => ({ ...s, handle: v }))} err={errs.handle} placeholder={copy("form.instagram-com-yourhandle")} />
        <div className="field" style={{ gridColumn: '1 / -1' }}>
          <label>{copy("form.tell-us-about-your-audience") + " "}<span className="muted" style={{ fontWeight: 400 }}>{copy("form.optional")}</span></label>
          <textarea className="input" rows={3} style={{ resize: 'vertical', fontFamily: 'inherit' }} value={f.about} placeholder={copy("form.who-follows-you-and-what-do-they")} onChange={e => setF(s => ({ ...s, about: e.target.value }))} />
        </div>
      </div>
      <button className="btn btn-primary btn-block btn-lg" type="submit" style={{ marginTop: 18 }}>{copy("form.submit-application") + " "}<Icon name="arrowr" size={18} /></button>
      <p className="muted" style={{ fontSize: 12, textAlign: 'center', marginTop: 12 }}>{copy("form.by-applying-you-agree-to-the") + " "}{termsLabel} <Link href={POLICY_PATHS.terms} className="link-btn" style={{ display: 'inline' }}>{copy("form.terms")}</Link>.</p>
    </form>
  );
}

export function ApplySection({ id = 'apply', eyebrow: eyebrowProp, title, desc, faqs, apply }) {
  const copy = usePageCopy('creator-program-sections');
  const eyebrow = eyebrowProp ?? copy("apply.join-today");
  const [openF, setOpenF] = useState(0);
  return (
    <section className="sec" id={id} style={{ paddingTop: 8 }}>
      <div className="wrap aff-apply-grid">
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h2 style={{ fontSize: 32, margin: '6px 0 16px' }}>{title}</h2>
          <p className="muted" style={{ fontSize: 16, marginBottom: 26, maxWidth: 440, textWrap: 'pretty' }}>{desc}</p>
          <div className="faq-list" style={{ maxWidth: 480 }}>
            {faqs.map(([qq, a], i) => (
              <div key={i} className={'faq-item' + (openF === i ? ' open' : '')}>
                <button className="faq-q" onClick={() => setOpenF(openF === i ? -1 : i)}><span>{qq}</span><Icon name={openF === i ? 'minus' : 'plus'} size={18} /></button>
                <div className="faq-a"><p>{a}</p></div>
              </div>
            ))}
          </div>
        </div>
        <div className="aff-apply-form"><CreatorApplyForm {...apply} /></div>
      </div>
    </section>
  );
}
