'use client';
/* LIMITRA, Channels: where you can shop & how to connect them — ported from legacy/pages-channels.jsx */
import '@/styles/channels.css';
import { usePageCopy } from '@/lib/usePageCopy';
import { useState } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/icons/Icon';
import { SocialMark } from '@/components/ui/SocialMark';
import { useStore } from '@/components/store/StoreProvider';

/* brand glyph helper — falls back to the line-icon set for non-brand names */
function ChGlyph({ name, size = 22 }) {
  const mark = <SocialMark name={name} size={size} />;
  return mark || <Icon name={name} size={size} />;
}

/* channel definitions */


const CAP_LABELS = {
  browse:   ['eye', 'Browse products'],
  cart:     ['cart', 'Add to cart'],
  wishlist: ['heart', 'Save to wishlist'],
  buy:      ['bag', 'Buy & check out'],
  support:  ['headset', 'Customer support'],
  notify:   ['spark', 'Notifications'],
};
const CAP_ORDER = ['browse', 'cart', 'wishlist', 'buy', 'support', 'notify'];

export function ChannelsPage() {
  const copy = usePageCopy('channels');
  const CHANNELS = [
    {
      key: 'app', name: copy("channels.limitra-mobile-app"), cls: 'app', glyph: false, icon: 'phone', tag: copy("channels.does-everything"),
      blurb: copy("channels.the-complete-limitra-experience-browse-cart-wishlist"),
      caps: ['browse', 'cart', 'wishlist', 'buy', 'support', 'notify'],
      how: copy("channels.download-the-app-and-sign-in-with"),
    },
    {
      key: 'WhatsApp', name: copy("channels.whatsapp"), cls: 'whatsapp', glyph: true, tag: copy("channels.shop-support"),
      blurb: copy("channels.chat-with-elo-ai-on-whatsapp-to"),
      caps: ['browse', 'cart', 'wishlist', 'buy', 'support', 'notify'],
      how: copy("channels.send-hi-to-the-limitra-whatsapp-line"),
    },
    {
      key: 'Facebook', name: copy("channels.facebook"), cls: 'facebook', glyph: true, tag: copy("channels.shop-support-2"),
      blurb: copy("channels.message-limitra-on-facebook-and-let-elo"),
      caps: ['browse', 'cart', 'wishlist', 'buy', 'support', 'notify'],
      how: copy("channels.open-messenger-with-limitra-tap-get-started"),
    },
    {
      key: 'Instagram', name: copy("channels.instagram"), cls: 'instagram', glyph: true, tag: copy("channels.shop-support-3"),
      blurb: copy("channels.dm-us-on-instagram-to-shop-straight"),
      caps: ['browse', 'cart', 'wishlist', 'buy', 'support', 'notify'],
      how: copy("channels.send-a-dm-to-limitra-then-enter"),
    },
    {
      key: 'X', name: copy("channels.x-twitter"), cls: 'x', glyph: true, tag: copy("channels.shop-support-4"),
      blurb: copy("channels.reach-elo-ai-in-your-x-dms"),
      caps: ['browse', 'cart', 'wishlist', 'buy', 'support', 'notify'],
      how: copy("channels.dm-limitra-on-x-and-reply-with"),
    },
    {
      key: 'email', name: copy("channels.email"), cls: 'email', glyph: false, icon: 'mail', tag: copy("channels.support-alerts"),
      blurb: copy("channels.email-is-for-customer-support-questions-returns"),
      caps: ['support', 'notify'],
      how: copy("channels.email-support-limitra-com-ng-from-your"),
    },
  ];

  const { go } = useStore();
  const [active, setActive] = useState('WhatsApp');

  const steps = [
    ['user', copy("steps.sign-in-on-any-channel"), copy("steps.start-on-whichever-channel-you-like-app")],
    ['spark', copy("steps.open-profile-connected-channels"), copy("steps.from-any-signed-in-channel-head-to")],
    ['share', copy("steps.link-the-rest"), copy("steps.add-your-other-handles-and-confirm-each")],
    ['check', copy("steps.shop-seamlessly-everywhere"), copy("steps.your-cart-wishlist-orders-and-addresses-stay")],
  ];

  return (
    <div className="page page-fade">
      {/* hero */}
      <section className="ch-hero">
        <div className="wrap">
          <span className="badge badge-soft"><Icon name="share" size={14} />{" " + copy("one-account-every-channel")}</span>
          <h1>{copy("shop-limitra-wherever")}<br />{copy("you-already-are")}</h1>
          <p>{copy("discover-cart-wishlist-and-buy-through-elo")}</p>
          <div className="ch-hero-row">
            {CHANNELS.map(c => (
              <span key={c.key} className={'ch-chip ' + c.cls} title={c.name}>
                {c.glyph ? <ChGlyph name={c.key} size={18} /> : <Icon name={c.icon} size={18} />}
              </span>
            ))}
          </div>
        </div>
      </section>

      <div className="wrap">
        {/* channel cards */}
        <div className="ch-grid">
          {CHANNELS.map(c => (
            <div key={c.key} className={'ch-card ' + c.cls}>
              <div className="ch-card-head">
                <span className="ch-ic">{c.glyph ? <ChGlyph name={c.key} size={24} /> : <Icon name={c.icon} size={24} />}</span>
                <div>
                  <b>{c.name}</b>
                  <span className={'ch-tag' + (c.key === 'email' ? ' muted-tag' : '')}>{c.tag}</span>
                </div>
              </div>
              <p className="ch-blurb">{c.blurb}</p>
              <ul className="ch-caps">
                {CAP_ORDER.filter(cap => c.caps.includes(cap)).map(cap => (
                  <li key={cap}><Icon name="check" size={14} stroke={3} /> {CAP_LABELS[cap][1]}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* capability matrix */}
        <section className="ch-matrix-sec">
          <div className="aff-sec-head">
            <span className="eyebrow">{copy("at-a-glance")}</span>
            <h2>{copy("what-you-can-do-on-each-channel")}</h2>
          </div>
          <div className="ch-matrix-wrap">
            <table className="ch-matrix">
              <thead>
                <tr>
                  <th className="cm-corner">{copy("capability")}</th>
                  {CHANNELS.map(c => (
                    <th key={c.key}>
                      <span className={'cm-h ' + c.cls}>{c.glyph ? <ChGlyph name={c.key} size={18} /> : <Icon name={c.icon} size={18} />}</span>
                      <small>{c.name.replace(' (Twitter)', '').replace('Limitra ', '')}</small>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {CAP_ORDER.map(cap => (
                  <tr key={cap}>
                    <td className="cm-cap"><span><Icon name={CAP_LABELS[cap][0]} size={16} /> {CAP_LABELS[cap][1]}</span></td>
                    {CHANNELS.map(c => (
                      <td key={c.key} className="cm-cell">
                        {c.caps.includes(cap)
                          ? <span className="cm-yes"><Icon name="check" size={15} stroke={3} /></span>
                          : <span className="cm-no">,</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="ch-matrix-note"><Icon name="info" size={14} />{" " + copy("email-is-for-customer-support-and-notifications")}</p>
        </section>

        {/* how to link */}
        <section className="ch-link-sec">
          <div className="aff-sec-head">
            <span className="eyebrow">{copy("linking-channels")}</span>
            <h2>{copy("one-account-all-your-channels")}</h2>
            <p className="muted" style={{ marginTop: 10, textWrap: 'pretty' }}>{copy("sign-in-once-on-any-channel-then")}</p>
          </div>
          <div className="ch-steps">
            {steps.map(([ic, t, s], i) => (
              <div className="ch-step" key={t}>
                <span className="ch-step-num">{i + 1}</span>
                <span className="ch-step-ic"><Icon name={ic} size={20} /></span>
                <b>{t}</b>
                <p className="muted">{s}</p>
              </div>
            ))}
          </div>
        </section>

        {/* per-channel how-to */}
        <section className="ch-how-sec">
          <div className="ch-how-tabs">
            {CHANNELS.map(c => (
              <button key={c.key} className={'ch-how-tab ' + c.cls + (active === c.key ? ' on' : '')} onClick={() => setActive(c.key)}>
                {c.glyph ? <ChGlyph name={c.key} size={16} /> : <Icon name={c.icon} size={16} />}
                {c.name.replace(' (Twitter)', '')}
              </button>
            ))}
          </div>
          {CHANNELS.filter(c => c.key === active).map(c => (
            <div className="ch-how-body" key={c.key}>
              <div className="ch-how-icon"><span className={'ch-ic ' + c.cls}>{c.glyph ? <ChGlyph name={c.key} size={26} /> : <Icon name={c.icon} size={26} />}</span></div>
              <div>
                <h3>{copy("connect") + " "}{c.name}</h3>
                <details>
                  <summary>{copy("setup-instructions-for") + " "}{c.name}</summary>
                  <p className="muted">{c.how}</p>
                </details>
                <div className="ch-how-actions">
                  <Link className="btn btn-primary" href="/account/profile#connected-channels">{copy("link-in-profile-settings") + " "}<Icon name="arrowr" size={16} /></Link>
                </div>
              </div>
            </div>
          ))}
        </section>

        {/* CTA */}
        <div className="ch-cta">
          <div>
            <b>{copy("ready-to-connect-everything")}</b>
            <span className="muted">{copy("manage-every-channel-from-one-place-in")}</span>
          </div>
          <button className="btn btn-accent btn-lg" onClick={() => go('account', 'profile')}><Icon name="share" size={18} />{" " + copy("manage-channels")}</button>
        </div>
      </div>
    </div>
  );
}
