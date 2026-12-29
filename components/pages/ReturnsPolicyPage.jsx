'use client';

import '@/styles/policy.css';
import { Fragment, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePageCopy } from '@/lib/usePageCopy';
import { Icon } from '@/components/icons/Icon';

const SECTIONS = [
  { id: 'overview', num: '01', label: 'Overview & requests' },
  { id: 'what-can-i-return', num: '02', label: 'What can I return?' },
  { id: 'sending-back', num: '03', label: 'Sending an item back' },
  { id: 'cancellations', num: '04', label: 'Cancellations & delivery' },
  { id: 'refunds', num: '05', label: 'How refunds work' },
];

const RICH_TOKEN_RE = /(support@limitra\.com\.ng|fccpc\.gov\.ng|limitra\.com\.ng)/g;

function renderPolicyText(text) {
  if (!text) return null;
  const parts = String(text).split(RICH_TOKEN_RE);
  return parts.map((part, idx) => {
    if (part === 'support@limitra.com.ng') {
      return (
        <a key={idx} className="pol-link" href="mailto:support@limitra.com.ng">
          {part}
        </a>
      );
    }
    if (part === 'fccpc.gov.ng') {
      return (
        <a key={idx} className="pol-link" href="https://fccpc.gov.ng" target="_blank" rel="noopener noreferrer">
          {part}
        </a>
      );
    }
    if (part === 'limitra.com.ng') {
      return (
        <Link key={idx} className="pol-link" href="/">
          {part}
        </Link>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

export function ReturnsPolicyPage() {
  const copy = usePageCopy('returns-and-refunds');
  const [activeId, setActiveId] = useState(SECTIONS[0].id);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const elements = SECTIONS.map((s) => document.getElementById(s.id)).filter(Boolean);
    if (!elements.length) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target?.id) setActiveId(visible[0].target.id);
      },
      { rootMargin: '-110px 0px -65% 0px', threshold: 0 }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const situations = [
    {
      reason: copy('situations.row-1-reason'),
      request: copy('situations.row-1-request'),
      shipping: copy('situations.row-1-shipping'),
      tone: 'customer',
    },
    {
      reason: copy('situations.row-2-reason'),
      request: copy('situations.row-2-request'),
      shipping: copy('situations.row-2-shipping'),
      tone: 'free',
    },
    {
      reason: copy('situations.row-3-reason'),
      request: copy('situations.row-3-request'),
      shipping: copy('situations.row-3-shipping'),
      tone: 'free',
    },
    {
      reason: copy('situations.row-4-reason'),
      request: copy('situations.row-4-request'),
      shipping: copy('situations.row-4-shipping'),
      tone: 'none',
    },
  ];

  const requestSteps = [
    [copy('how-to-request.step-1-title'), copy('how-to-request.step-1-body')],
    [copy('how-to-request.step-2-title'), copy('how-to-request.step-2-body')],
    [copy('how-to-request.step-3-title'), copy('how-to-request.step-3-body')],
  ];

  const conditionRows = [
    [copy('conditions.row-1-product'), copy('conditions.row-1-check')],
    [copy('conditions.row-2-product'), copy('conditions.row-2-check')],
    [copy('conditions.row-3-product'), copy('conditions.row-3-check')],
    [copy('conditions.row-4-product'), copy('conditions.row-4-check')],
    [copy('conditions.row-5-product'), copy('conditions.row-5-check')],
    [copy('conditions.row-6-product'), copy('conditions.row-6-check')],
  ];

  const sendingSteps = [
    [copy('sending.step-1-title'), copy('sending.step-1-body')],
    [copy('sending.step-2-title'), copy('sending.step-2-body')],
    [copy('sending.step-3-title'), copy('sending.step-3-body')],
  ];

  const cancellationPoints = [
    [copy('cancellations.before-dispatch-label'), copy('cancellations.before-dispatch-body')],
    [copy('cancellations.after-dispatch-label'), copy('cancellations.after-dispatch-body')],
    [copy('cancellations.limitra-cancels-label'), copy('cancellations.limitra-cancels-body')],
    [copy('cancellations.preorders-label'), copy('cancellations.preorders-body')],
  ];

  const deliveryIssueRows = [
    [copy('delivery-issues.row-1-situation'), copy('delivery-issues.row-1-action')],
    [copy('delivery-issues.row-2-situation'), copy('delivery-issues.row-2-action')],
    [copy('delivery-issues.row-3-situation'), copy('delivery-issues.row-3-action')],
  ];

  return (
    <div className="page page-fade">
      {/* Hero */}
      <section className="pol-hero">
        <div className="wrap">
          <nav className="pol-crumbs" aria-label="Breadcrumb">
            <Link href="/">Home</Link>
            <Icon name="chevright" size={13} />
            <span aria-current="page">{copy('hero.title')}</span>
          </nav>
          <div className="pol-hero-inner">
            <div className="pol-hero-top">
              <span className="badge badge-soft">
                <Icon name="refresh" size={14} /> {copy('hero.eyebrow')}
              </span>
              <span className="pol-hero-meta">
                {copy('meta.entity')} · {copy('meta.updated')}
              </span>
            </div>
            <h1>{copy('hero.title')}</h1>
            <p className="pol-hero-lead">{renderPolicyText(copy('hero.lead'))}</p>
            <p className="pol-hero-scope">{renderPolicyText(copy('hero.scope'))}</p>
            <div className="pol-highlights">
              <span className="pol-pill"><Icon name="clock" size={14} /> {copy('hero.highlight-1')}</span>
              <span className="pol-pill"><Icon name="shield" size={14} /> {copy('hero.highlight-2')}</span>
              <span className="pol-pill"><Icon name="check" size={14} /> {copy('hero.highlight-3')}</span>
              <span className="pol-pill"><Icon name="truck" size={14} /> {copy('hero.highlight-4')}</span>
            </div>
          </div>
        </div>
      </section>

      <div className="wrap">
        {/* Mobile quick-jump navigation */}
        <nav className="pol-mob-nav" aria-label="Policy sections">
          {SECTIONS.map((sec) => (
            <a
              key={sec.id}
              href={`#${sec.id}`}
              className={'pol-mob-pill' + (activeId === sec.id ? ' active' : '')}
              onClick={() => setActiveId(sec.id)}
            >
              {sec.label}
            </a>
          ))}
        </nav>

        <div className="pol-layout">
          {/* Sticky sidebar TOC (desktop) */}
          <aside className="pol-toc" aria-label="On this page">
            <div className="pol-toc-label">On this page</div>
            <ul className="pol-toc-list">
              {SECTIONS.map((sec) => (
                <li key={sec.id}>
                  <a
                    href={`#${sec.id}`}
                    className={'pol-toc-link' + (activeId === sec.id ? ' active' : '')}
                    onClick={() => setActiveId(sec.id)}
                  >
                    <span className="pol-toc-num">{sec.num}</span>
                    <span>{sec.label}</span>
                  </a>
                </li>
              ))}
            </ul>
            <div className="pol-toc-meta">
              Need to start a request? Email{' '}
              <a href="mailto:support@limitra.com.ng">support@limitra.com.ng</a>
            </div>
          </aside>

          {/* Main policy sections */}
          <div className="pol-main">
            {/* 01: Overview & How to request */}
            <section className="pol-section" id="overview">
              <span className="pol-eyebrow">{copy('hero.eyebrow')}</span>
              <h2>{copy('situations.heading')}</h2>

              <div className="pol-table-wrap">
                <table className="pol-table">
                  <thead>
                    <tr>
                      <th>{copy('situations.col-reason')}</th>
                      <th>{copy('situations.col-request')}</th>
                      <th>{copy('situations.col-shipping')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {situations.map((row, idx) => (
                      <tr key={idx}>
                        <td>{row.reason}</td>
                        <td data-label={copy('situations.col-request')}>{row.request}</td>
                        <td data-label={copy('situations.col-shipping')}>
                          <span className={'pol-ship-badge ' + row.tone}>{row.shipping}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h3>{copy('how-to-request.heading')}</h3>
              <ol className="pol-steps">
                {requestSteps.map(([title, body], idx) => (
                  <li key={idx} className="pol-step">
                    <span className="pol-step-num">{idx + 1}</span>
                    <div className="pol-step-text">
                      <strong>{title}</strong> {renderPolicyText(body)}
                    </div>
                  </li>
                ))}
              </ol>

              <div className="pol-callout">
                <div className="pol-callout-head">
                  <Icon name="clock" size={16} />
                  <span>{copy('count-days.title')}</span>
                </div>
                <p>{renderPolicyText(copy('count-days.body'))}</p>
              </div>
            </section>

            {/* 02: Product conditions */}
            <section className="pol-section" id="what-can-i-return">
              <span className="pol-eyebrow">{copy('conditions.eyebrow')}</span>
              <h2>{copy('conditions.heading')}</h2>
              <p className="pol-lead">{copy('conditions.lead')}</p>
              <p className="pol-p">{copy('conditions.intro')}</p>

              <h3>{copy('conditions.table-heading')}</h3>
              <div className="pol-table-wrap">
                <table className="pol-table">
                  <thead>
                    <tr>
                      <th>{copy('conditions.col-product')}</th>
                      <th>{copy('conditions.col-check')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {conditionRows.map(([product, check], idx) => (
                      <tr key={idx}>
                        <td>{product}</td>
                        <td data-label={copy('conditions.col-check')}>{check}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h3>{copy('faulty.heading')}</h3>
              <p className="pol-p">{copy('faulty.p1')}</p>
              <p className="pol-p">{copy('faulty.p2')}</p>
              <p className="pol-p">{copy('faulty.p3')}</p>
            </section>

            {/* 03: Return instructions */}
            <section className="pol-section" id="sending-back">
              <span className="pol-eyebrow">{copy('sending.eyebrow')}</span>
              <h2>{copy('sending.heading')}</h2>
              <p className="pol-lead">{copy('sending.lead')}</p>

              <ol className="pol-steps">
                {sendingSteps.map(([title, body], idx) => (
                  <li key={idx} className="pol-step">
                    <span className="pol-step-num">{idx + 1}</span>
                    <div className="pol-step-text">
                      <strong>{title}</strong> {renderPolicyText(body)}
                    </div>
                  </li>
                ))}
              </ol>

              <h3>{copy('shipping-costs.heading')}</h3>
              <div className="pol-points">
                <p className="pol-point">
                  <strong>{copy('shipping-costs.change-of-mind-label')}</strong>{' '}
                  {copy('shipping-costs.change-of-mind-body')}
                </p>
                <p className="pol-point">
                  <strong>{copy('shipping-costs.fault-label')}</strong>{' '}
                  {copy('shipping-costs.fault-body')}
                </p>
              </div>

              <h3>{copy('parcel-arrives.heading')}</h3>
              <p className="pol-p">{copy('parcel-arrives.body')}</p>

              <h3>{copy('exchanges.heading')}</h3>
              <p className="pol-p">{copy('exchanges.p1')}</p>
              <p className="pol-p">{copy('exchanges.p2')}</p>

              <div className="pol-callout">
                <div className="pol-callout-head">
                  <Icon name="shield" size={16} />
                  <span>{copy('safety.title')}</span>
                </div>
                <p>{copy('safety.body')}</p>
              </div>
            </section>

            {/* 04: Cancellations & delivery issues */}
            <section className="pol-section" id="cancellations">
              <span className="pol-eyebrow">{copy('cancellations.eyebrow')}</span>
              <h2>{copy('cancellations.heading')}</h2>
              <p className="pol-lead">{renderPolicyText(copy('cancellations.lead'))}</p>

              <h3>{copy('cancellations.sub-heading')}</h3>
              <div className="pol-points">
                {cancellationPoints.map(([label, body], idx) => (
                  <p key={idx} className="pol-point">
                    <strong>{label}</strong> {body}
                  </p>
                ))}
              </div>

              <h3>{copy('delivery-issues.heading')}</h3>
              <div className="pol-table-wrap">
                <table className="pol-table">
                  <thead>
                    <tr>
                      <th>{copy('delivery-issues.col-situation')}</th>
                      <th>{copy('delivery-issues.col-action')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {deliveryIssueRows.map(([situation, action], idx) => (
                      <tr key={idx}>
                        <td>{situation}</td>
                        <td data-label={copy('delivery-issues.col-action')}>{action}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="pol-callout">
                <div className="pol-callout-head">
                  <Icon name="info" size={16} />
                  <span>{copy('debited.title')}</span>
                </div>
                <p>{renderPolicyText(copy('debited.body'))}</p>
              </div>
            </section>

            {/* 05: Payments and support — How refunds work */}
            <section className="pol-section" id="refunds">
              <span className="pol-eyebrow">{copy('refunds.eyebrow')}</span>
              <h2>{copy('refunds.heading')}</h2>
              <p className="pol-lead">{copy('refunds.lead')}</p>
              <p className="pol-p">{copy('refunds.intro')}</p>

              <h3>{copy('refunds.amount-heading')}</h3>
              <div className="pol-points">
                <p className="pol-point">
                  <strong>{copy('refunds.item-price-label')}</strong>{' '}
                  {copy('refunds.item-price-body')}
                </p>
                <p className="pol-point">
                  <strong>{copy('refunds.delivery-fees-label')}</strong>{' '}
                  {copy('refunds.delivery-fees-body')}
                </p>
              </div>

              <div className="pol-callout">
                <div className="pol-callout-head">
                  <Icon name="wallet" size={16} />
                  <span>{copy('refunds.example-title')}</span>
                </div>
                <p>{copy('refunds.example-body')}</p>
              </div>

              <h3>{copy('refunds.where-heading')}</h3>
              <p className="pol-p">{copy('refunds.where-p1')}</p>
              <p className="pol-p">{copy('refunds.where-p2')}</p>

              <h3>{copy('disputes.heading')}</h3>
              <p className="pol-p">{renderPolicyText(copy('disputes.p1'))}</p>
              <p className="pol-legal-note">{copy('disputes.p2')}</p>
            </section>

            {/* CTA */}
            <div className="pol-cta">
              <div>
                <b>{copy('cta.title')}</b>
                <span className="muted">{copy('cta.subtitle')}</span>
              </div>
              <div className="pol-cta-actions">
                <a className="btn btn-primary" href="mailto:support@limitra.com.ng">
                  <Icon name="mail" size={16} /> {copy('cta.email-button')}
                </a>
                <Link className="btn btn-outline" href="/account/returns">
                  <Icon name="refresh" size={16} /> {copy('cta.returns-button')}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
