'use client';
/* LIMITRA, Cart & Checkout flow — ported from legacy/pages-cart.jsx */
import { Fragment, useState, useEffect, useCallback, useRef, useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import { Icon } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';
import { Modal, AddressForm, Field } from '@/components/forms/Shared';
import { Thumb, REAL_IMG, QtyStepper, Breadcrumbs, EmptyState, Skel } from '@/components/ui/Shared';
import { naira, byId, unitPriceOf } from '@/lib/data';
import { ordersApi, checkoutApi, paymentsApi, promotionsApi, deliveryApi, pickupLocationsApi, gigApi } from '@/lib/api/endpoints';
import { messageFrom } from '@/lib/api/errors';
import { isPaid, paymentFailed, paymentRedirect, startOrderPayment } from '@/lib/orderPayment';
import { usePaymentSocket } from '@/lib/usePaymentSocket';
import { storeSourcesForCart, storeAttributionSession } from '@/lib/storeAttribution';

// Real payment_method values the backend accepts (POST /checkout/quote) — the
// UI's own radio values (card/transfer) map to these at submit time.
const PAYMENT_METHOD_API = { card: 'card', transfer: 'bank_transfer' };

const SHIP_FEE = 3500;
const FREE_SHIP = 150000;

/* Shimmer rows matching .radio-cards/.radio-card's shape — reused for both
   the delivery-method and pickup-location loading states below. */
function RadioCardSkeleton({ count = 2 }) {
  return (
    <div className="radio-cards">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="radio-card" style={{ cursor: 'default' }}>
          <Skel width={18} height={18} radius={999} />
          <div style={{ flex: 1 }}>
            <Skel width="45%" height={14} style={{ marginBottom: 6 }} />
            <Skel width="30%" height={11} />
          </div>
          <Skel width={50} height={13} />
        </div>
      ))}
    </div>
  );
}

// Pickup only reliably works today when every pickup location is shown
// regardless of delivery-zone matching (zone/method admin config is still
// being set up and GET /delivery/options often comes back empty) — so it's
// offered as its own always-visible option alongside whatever real options
// /delivery/options returns, not gated behind one of those options being a
// zone-matched pickup method.
const PICKUP_METHOD_VALUE = '__pickup__';
function promoDiscount(promo, sub) {
  if (!promo) return 0;
  const amount = Number(promo.amount ?? 0);
  if (amount > 0) return Math.min(sub, Math.round(amount));
  const pct = Number(promo.pct ?? 0);
  if (pct > 0) return Math.round(sub * pct);
  return 0;
}

export function OrderSummary({ items, promo, ship, children, cta, onCta, ctaIcon, useCredit, onToggleCredit }) {
  const { walletBalance } = useStore();
  const sub = items.reduce((s, it) => s + unitPriceOf(it, byId(it.id) || it.product) * it.qty, 0);
  const disc = promoDiscount(promo, sub);
  const shipping = promo?.freeShipping ? 0 : (ship == null ? 0 : ship);
  const beforeCredit = Math.max(0, sub - disc) + shipping;
  const credit = useCredit ? Math.min(walletBalance, beforeCredit) : 0;
  const total = beforeCredit - credit;
  return (
    <aside className="summary card">
      <h3>Order summary</h3>
      <div className="sum-row"><span className="muted">Subtotal ({items.reduce((s, i) => s + i.qty, 0)} items)</span><b>{naira(sub)}</b></div>
      {disc > 0 && <div className="sum-row"><span className="muted">Discount <span className="badge badge-soft" style={{ marginLeft: 4 }}>{promo.code}</span></span><b style={{ color: 'var(--success)' }}>−{naira(disc)}</b></div>}
      <div className="sum-row"><span className="muted">Delivery</span>{ship == null ? <span className="muted">Calculated at checkout</span> : shipping === 0 ? <b style={{ color: 'var(--success)' }}>Free</b> : <b>{naira(shipping)}</b>}</div>
      {children}
      {walletBalance > 0 && onToggleCredit && (
        <label className="credit-row">
          <input type="checkbox" checked={!!useCredit} onChange={e => onToggleCredit(e.target.checked)} />
          <span className="cbox"><Icon name="check" size={12} stroke={3} /></span>
          <span className="credit-label"><span className="credit-label-main">Apply Lim Cash <img src="/assets/limcash.png" alt="" className="limcash-ic sm" /></span><small className="muted">{naira(walletBalance)} available</small></span>
          {credit > 0 && <b style={{ color: 'var(--success)' }}>−{naira(credit)}</b>}
        </label>
      )}
      <div className="sum-total"><span>Total</span><span>{naira(total)}</span></div>
      {ship != null && shipping > 0 && (FREE_SHIP - (sub - disc)) > 0 && (
        <p className="ship-hint"><Icon name="truck" size={14} /> Add {naira(FREE_SHIP - (sub - disc))} more to qualify for free-shipping promos</p>
      )}
      {ship != null && shipping === 0 && (
        <p className="ship-hint ship-hint-free"><Icon name="truck" size={14} /> Free delivery applied to this order</p>
      )}
      {cta && <button className="btn btn-primary btn-block btn-lg" onClick={() => onCta(total, credit)} style={{ marginTop: 16 }}>{ctaIcon && <Icon name={ctaIcon} size={18} />}{cta}</button>}
      <div className="sum-trust"><span><Icon name="lock" size={14} /> Secure checkout</span><span><Icon name="shield" size={14} /> Buyer protection</span></div>
    </aside>
  );
}

function PromoBox({ promo, setPromo, cartId }) {
  const [code, setCode] = useState(promo?.code || '');
  const [err, setErr] = useState('');
  const [checking, setChecking] = useState(false);
  const apply = async () => {
    const c = code.trim().toUpperCase();
    if (!c) return;
    if (!cartId) { setErr('Sign in to apply a promo code'); return; }
    setChecking(true);
    try {
      const res = await promotionsApi.validate(c, cartId);
      const amount = Number(res?.discount_amount ?? res?.discount ?? 0);
      const rawPct = Number(res?.discount_percentage ?? res?.percentage ?? res?.pct ?? 0);
      const pct = rawPct > 1 ? rawPct / 100 : rawPct;
      const freeShipping = Boolean(res?.free_shipping || res?.type === 'free_shipping');
      setPromo({
        code: res?.code || c,
        name: res?.name || '',
        type: res?.type || '',
        amount,
        pct,
        freeShipping,
      });
      setCode(res?.code || c);
      setErr('');
    } catch (e) {
      setErr(messageFrom(e));
      setPromo(null);
    } finally {
      setChecking(false);
    }
  };
  const remove = () => {
    setPromo(null);
    setCode('');
    setErr('');
  };
  return (
    <div className="promo-box">
      <div className="v-label" style={{ marginBottom: 8 }}>Promo code</div>
      <div className="row" style={{ gap: 8 }}>
        <input
          className={'input' + (err ? ' err' : '')}
          placeholder="Enter code"
          value={code}
          onChange={e => { setCode(e.target.value); setErr(''); }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); apply(); } }}
        />
        <button type="button" className="btn btn-ghost" disabled={checking} onClick={apply} style={{ flex: 'none' }}>{checking ? 'Checking…' : 'Apply'}</button>
      </div>
      {err && <span className="err-msg" style={{ marginTop: 6, display: 'block' }}>{err}</span>}
      {promo && (
        <div className="row between" style={{ gap: 8, marginTop: 8 }}>
          <span className="row" style={{ gap: 6, color: 'var(--success)', fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 13 }}>
            <Icon name="check" size={14} stroke={3} />
            {promo.code} applied
            {promo.amount > 0 ? ` (−${naira(promo.amount)})` : promo.freeShipping ? ' (Free delivery)' : ''}
          </span>
          <button type="button" className="link-btn" style={{ fontSize: 12 }} onClick={remove}>Remove</button>
        </div>
      )}
    </div>
  );
}

const subscribeCredit = (cb) => {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('storage', cb);
  window.addEventListener('lim:credit-change', cb);
  return () => {
    window.removeEventListener('storage', cb);
    window.removeEventListener('lim:credit-change', cb);
  };
};
const getCreditSnapshot = () => {
  try { return localStorage.getItem('lim_use_credit') === '1'; } catch (e) { return false; }
};
function useCreditToggle() {
  const useCredit = useSyncExternalStore(subscribeCredit, getCreditSnapshot, () => false);
  const setUseCredit = useCallback((v) => {
    try { localStorage.setItem('lim_use_credit', v ? '1' : '0'); } catch (e) {}
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('lim:credit-change'));
  }, []);
  return [useCredit, setUseCredit];
}

export function CartPage() {
  const { cart, setQty, removeItem, clearCart, go, toast, cartId, promo, setPromo } = useStore();
  const [useCredit, toggleCredit] = useCreditToggle();

  if (cart.length === 0) {
    return (
      <div className="page page-fade"><div className="wrap">
        <Breadcrumbs items={[{ label: 'Home', to: ['home'] }, { label: 'Cart' }]} />
        <EmptyState icon="cart" title="Your cart is empty" body="Looks like you haven’t added anything yet. Explore the store and find something you’ll love." action="Start shopping" onAction={() => go('shop', 'all')} />
      </div></div>
    );
  }

  return (
    <div className="page page-fade"><div className="wrap">
      <Breadcrumbs items={[{ label: 'Home', to: ['home'] }, { label: 'Shopping cart' }]} />
      <div className="row between" style={{ margin: '8px 0 24px', flexWrap: 'wrap', gap: 12 }}>
        <h1 style={{ fontSize: 30 }}>Shopping cart <span className="muted" style={{ fontWeight: 600, fontSize: 18 }}>· {cart.length} {cart.length === 1 ? 'item' : 'items'}</span></h1>
        <button className="link-btn" onClick={() => { clearCart(); toast('Cart cleared'); }}>Clear cart</button>
      </div>

      <div className="cart-layout">
        <div className="cart-items">
          {cart.map(it => {
            const p = byId(it.id) || it.product;
            if (!p) {
              return (
                <div className="cart-item" key={it.key}>
                  <div className="ci-thumb"><Thumb product={null} /></div>
                  <div className="ci-info">
                    <span className="pc-brand">Unavailable</span>
                    <h4>This product has been removed</h4>
                    <div className="ci-meta">
                      <span className="row" style={{ gap: 5, color: 'var(--red)' }}><Icon name="info" size={13} /> No longer available</span>
                    </div>
                    <div className="ci-bottom">
                      <button className="ci-remove" onClick={() => { removeItem(it.key); toast('Removed from cart'); }}><Icon name="trash" size={16} /> Remove</button>
                    </div>
                  </div>
                  <div className="ci-price">
                    <b>{it.unitPrice ? naira(it.unitPrice * it.qty) : '—'}</b>
                  </div>
                </div>
              );
            }
            return (
              <div className="cart-item" key={it.key}>
                <div className="ci-thumb" onClick={() => go('product', p.slug || p.id)}><Thumb product={p} src={REAL_IMG[p.id]} /></div>
                <div className="ci-info">
                  <span className="pc-brand">{p.brand}</span>
                  <h4 onClick={() => go('product', p.slug || p.id)} style={{ cursor: 'pointer' }}>{p.name}</h4>
                  <div className="ci-meta">
                    {Object.entries(it.variants || {}).map(([g, v]) => (
                      <span className="ci-tag" key={g}>{v.hex && <i style={{ background: v.hex }} />}{v.label}</span>
                    ))}
                    <span className="row" style={{ gap: 5, color: 'var(--success)' }}><Icon name="check" size={13} stroke={3} /> In stock</span>
                  </div>
                  <div className="ci-bottom">
                    <QtyStepper value={it.qty} onChange={q => setQty(it.key, q)} />
                    <button className="ci-remove" onClick={() => { removeItem(it.key); toast('Removed from cart'); }}><Icon name="trash" size={16} /> Remove</button>
                  </div>
                </div>
                <div className="ci-price">
                  {(() => {
                    const unit = unitPriceOf(it, p);
                    const wasUnit = Number(it.compareAtPrice) > unit ? Number(it.compareAtPrice) : p.was;
                    const onSale = wasUnit > unit;
                    return (
                      <>
                        {onSale ? <small className="ci-was">{naira(wasUnit * it.qty)}</small> : null}
                        <b className={onSale ? 'sale' : ''}>{naira(unit * it.qty)}</b>
                        {onSale ? <small className="ci-save">Save {naira((wasUnit - unit) * it.qty)}</small> : (it.qty > 1 ? <small className="muted">{naira(unit)} each</small> : null)}
                      </>
                    );
                  })()}
                </div>
              </div>
            );
          })}
          <button className="btn btn-ghost" onClick={() => go('shop', 'all')} style={{ marginTop: 8 }}><Icon name="chevleft" size={16} /> Continue shopping</button>
        </div>

        <OrderSummary items={cart} promo={promo} cta="Proceed to checkout" ctaIcon="lock" onCta={() => go('checkout')} useCredit={useCredit} onToggleCredit={toggleCredit}>
          <PromoBox promo={promo} setPromo={setPromo} cartId={cartId} />
        </OrderSummary>
      </div>
    </div></div>
  );
}

/* ---------------- CHECKOUT ---------------- */
const STEPS = [['Shipping', 'location'], ['Payment', 'card'], ['Review', 'check']];

function Stepper({ step }) {
  return (
    <div className="stepper">
      {STEPS.map(([label, ic], i) => (
        <Fragment key={i}>
          <div className={'step' + (i === step ? ' active' : '') + (i < step ? ' done' : '')}>
            <span className="step-dot">{i < step ? <Icon name="check" size={16} stroke={3} /> : <Icon name={ic} size={16} />}</span>
            <span className="step-label">{label}</span>
          </div>
          {i < STEPS.length - 1 && <span className={'step-line' + (i < step ? ' done' : '')} />}
        </Fragment>
      ))}
    </div>
  );
}

export function CheckoutPage() {
  const { cart, cartTotal, cartId, refreshCart, go, toast, addresses, saveAddress, walletBalance, promo, user, isAuthenticated, cards, trackEvent } = useStore();
  const checkoutTrackedRef = useRef(false);
  useEffect(() => {
    if (!checkoutTrackedRef.current && cart.length > 0) {
      checkoutTrackedRef.current = true;
      trackEvent?.('begin_checkout', { value: Number(cartTotal || 0), items_count: cart.length, currency: 'NGN' });
    }
  }, [cart.length, cartTotal, trackEvent]);
  const searchParams = useSearchParams();
  const [step, setStep] = useState(0);
  const [orderId, setOrderId] = useState(null);
  const [paymentPending, setPaymentPending] = useState(false);
  const [orderPublicId, setOrderPublicId] = useState(null);
  const [transferInfo, setTransferInfo] = useState(null); // real bank_transfer details, once we have them
  const [placing, setPlacing] = useState(false);
  const placingRef = useRef(false);
  const [resolvingReturn, setResolvingReturn] = useState(false);
  const [placeError, setPlaceError] = useState('');
  const makeIdemKey = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
  const [idemKey, setIdemKey] = useState(makeIdemKey);
  const [useCredit, setUseCredit] = useCreditToggle();
  const homeAddresses = addresses.filter(a => a.label !== 'GIG Pickup');
  const displayAddresses = homeAddresses.length > 0 ? homeAddresses : addresses;
  const primaryAddr = displayAddresses.find(a => a.is_default) || displayAddresses[0];
  const [deliveryMode, setDeliveryMode] = useState('home'); // 'home' | 'pickup'
  const [selAddr, setSelAddr] = useState(primaryAddr ? primaryAddr.id : null);
  const [email, setEmail] = useState(user?.email || '');
  useEffect(() => { if (user?.email) setEmail(e => e || user.email); }, [user]);
  const [pickupStations, setPickupStations] = useState([]);
  const [pickupStationsLoading, setPickupStationsLoading] = useState(false);
  const [pickupStationsError, setPickupStationsError] = useState('');
  const [pickupStationId, setPickupStationId] = useState('');
  const [pickupCentres, setPickupCentres] = useState([]);
  const [pickupCentresLoading, setPickupCentresLoading] = useState(false);
  const [pickupCentresError, setPickupCentresError] = useState('');
  const [pickupCentreId, setPickupCentreId] = useState('');
  const [pickupCentreQuery, setPickupCentreQuery] = useState('');
  const [pickupRecipientName, setPickupRecipientName] = useState(user?.name || primaryAddr?.recipient_name || '');
  const [pickupRecipientPhone, setPickupRecipientPhone] = useState(user?.phone || primaryAddr?.phone || '');
  useEffect(() => {
    if (user?.name || primaryAddr?.recipient_name) setPickupRecipientName(v => v || user?.name || primaryAddr?.recipient_name || '');
    if (user?.phone || primaryAddr?.phone) setPickupRecipientPhone(v => v || user?.phone || primaryAddr?.phone || '');
  }, [user?.name, user?.phone, primaryAddr?.recipient_name, primaryAddr?.phone]);
  const [method, setMethod] = useState(null);
  const [deliveryRetry, setDeliveryRetry] = useState(0);
  const [deliveryOptions, setDeliveryOptions] = useState([]);
  const [deliveryLoading, setDeliveryLoading] = useState(false);
  const [deliveryError, setDeliveryError] = useState('');
  const [pickupLocations, setPickupLocations] = useState([]);
  const [pickupLoading, setPickupLoading] = useState(false);
  const [pickupError, setPickupError] = useState('');
  const [selectedPickup, setSelectedPickup] = useState(null);
  const [payMethod, setPayMethod] = useState('card');
  const [savedCardId, setSavedCardId] = useState('');
  const usableCards = cards.filter(card => card.reusable && !card.is_expired && card.provider === 'paystack');
  const selectedSavedCard = usableCards.find(card => String(card.id) === savedCardId);
  const [addrModal, setAddrModal] = useState(false);
  const [errs, setErrs] = useState({});

  const activeAddr = addresses.find(a => a.id === selAddr);
  const selectedPickupStation = pickupStations.find(s => String(s.id) === String(pickupStationId));
  const selectedPickupCentre = pickupCentres.find(c => String(c.id) === String(pickupCentreId));
  const filteredPickupCentres = pickupCentreQuery.trim()
    ? pickupCentres.filter(c => `${c.name} ${c.address || ''}`.toLowerCase().includes(pickupCentreQuery.trim().toLowerCase()))
    : pickupCentres;
  const selectedOption = deliveryOptions.find(o => o.value === method && !o.disabled);
  const isGigPickup = deliveryMode === 'pickup' || (selectedOption?.carrier === 'gig' && selectedOption.pickupType === 1);
  const isPickupMode = isGigPickup || !!selectedOption?.isPickup;
  const needsPickupLocation = deliveryMode === 'home' && isPickupMode && !isGigPickup;

  useEffect(() => { window.scrollTo({ top: 0 }); }, [step]);

  useEffect(() => {
    if (displayAddresses.length === 0) return;
    if (selAddr != null && displayAddresses.some(a => a.id === selAddr)) return;
    const fallback = displayAddresses.find(a => a.is_default) || displayAddresses[0];
    if (fallback) setSelAddr(fallback.id);
  }, [addresses, selAddr]);

  // Load GIG stations once when customer switches to Pickup mode
  useEffect(() => {
    if (deliveryMode !== 'pickup' || pickupStations.length > 0) return;
    let cancelled = false;
    setPickupStationsLoading(true);
    setPickupStationsError('');
    gigApi.stations()
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res) ? res : (res?.data || []);
        const valid = list.filter(s => s?.id != null && s?.name);
        setPickupStations(valid);
        setPickupStationId(prev => prev || (activeAddr?.gig_station_id ? String(activeAddr.gig_station_id) : ''));
      })
      .catch((e) => {
        if (!cancelled) setPickupStationsError(messageFrom(e, 'Unable to load GIG Logistics stations.'));
      })
      .finally(() => {
        if (!cancelled) setPickupStationsLoading(false);
      });
    return () => { cancelled = true; };
  }, [deliveryMode, pickupStations.length, activeAddr?.gig_station_id]);

  // Load GIG service centres whenever the selected pickup station changes
  useEffect(() => {
    if (deliveryMode !== 'pickup' || !pickupStationId) {
      setPickupCentres([]);
      setPickupCentreId('');
      setPickupCentresError('');
      return;
    }
    let cancelled = false;
    setPickupCentresLoading(true);
    setPickupCentresError('');
    gigApi.serviceCentres(pickupStationId)
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res) ? res : (res?.data || []);
        const valid = list.filter(c => c?.id != null && c?.name);
        setPickupCentres(valid);
        setPickupCentreId(prev => (prev && valid.some(c => String(c.id) === String(prev))) ? prev : '');
      })
      .catch((e) => {
        if (!cancelled) {
          setPickupCentres([]);
          setPickupCentresError(messageFrom(e, 'Unable to load GIG Logistics service centres.'));
        }
      })
      .finally(() => {
        if (!cancelled) setPickupCentresLoading(false);
      });
    return () => { cancelled = true; };
  }, [deliveryMode, pickupStationId]);

  // Fetch live delivery fees for either Home Delivery (selected address) or GIG Service Centre Pickup
  useEffect(() => {
    if (!cartId) return;
    if (deliveryMode === 'home' && !selAddr) return;
    if (deliveryMode === 'pickup' && (!pickupStationId || !pickupCentreId)) {
      setDeliveryOptions([]);
      setMethod(null);
      setDeliveryError('');
      setDeliveryLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      setDeliveryLoading(true);
      setDeliveryOptions([]);
      setDeliveryError('');
      try {
        const params = deliveryMode === 'pickup'
          ? {
              cart_id: cartId,
              pickup_type: 1,
              gig_station_id: Number(pickupStationId),
              gig_service_centre_id: Number(pickupCentreId),
              country: 'NG',
              state: selectedPickupStation?.state_name || selectedPickupStation?.name || undefined,
              city: selectedPickupCentre?.name || undefined,
            }
          : {
              cart_id: cartId,
              address_id: selAddr || undefined,
              pickup_type: 0,
              country: activeAddr?.country || 'NG',
              state: activeAddr?.state || undefined,
              city: activeAddr?.city || undefined,
              redstar_city_code: activeAddr?.redstar_city_code || undefined,
              redstar_town_id: activeAddr?.redstar_town_id || undefined,
            };
        const res = await deliveryApi.options(params);
        let list = Array.isArray(res) ? res
          : (res?.data ?? res?.options ?? res?.items ?? res?.delivery_options ?? res?.methods ?? res?.results ?? res?.list ?? []);
        if (!Array.isArray(list)) list = [];
        if (list.length && list.every(x => Array.isArray(x?.methods))) list = list.flatMap(z => z.methods);
        const normalized = list.map(o => {
          const code = String(o.code ?? o.method ?? o.slug ?? o.key ?? o.id ?? o.name ?? '');
          const pickupType = o.pickup_type == null ? null : Number(o.pickup_type);
          const name = o.name ?? o.label ?? o.title ?? 'Delivery option';
          const label = o.carrier === 'gig' && pickupType != null
            ? name + (pickupType === 1 ? ' - Service centre pickup' : ' - Home delivery') : name;
          return {
            code,
            value: code && (pickupType == null ? code : code + ':' + pickupType),
            label,
            carrier: o.carrier,
            pickupType,
            sub: o.description ?? o.eta ?? o.duration ?? o.delivery_time ?? '',
            fee: Number(o.fee ?? o.price ?? o.amount ?? o.cost ?? 0),
            disabled: o.available === false || o.is_available === false || !!o.disabled,
            isPickup: o.carrier === 'gig' && pickupType != null ? pickupType === 1
              : !!(o.type === 'pickup' || o.requires_pickup_location || o.is_pickup || /pickup|collect/i.test(label)),
          };
        }).filter(o => o.value);
        if (cancelled) return;
        if (normalized.length === 0) console.warn('[delivery] GET /delivery/options returned no usable options — raw response:', res);
        setDeliveryOptions(normalized);
        setMethod(prev => {
          if (prev && normalized.some(o => o.value === prev && !o.disabled)) return prev;
          return normalized.find(o => !o.disabled)?.value ?? null;
        });
      } catch (e) {
        if (!cancelled) {
          setDeliveryOptions([]);
          setMethod(null);
          setDeliveryError(messageFrom(e));
        }
      } finally {
        if (!cancelled) setDeliveryLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [cartId, deliveryMode, selAddr, activeAddr?.country, activeAddr?.state, activeAddr?.city, activeAddr?.gig_station_id, activeAddr?.gig_service_centre_id, activeAddr?.latitude, activeAddr?.longitude, activeAddr?.redstar_city_code, activeAddr?.redstar_town_id, pickupStationId, pickupCentreId, selectedPickupStation?.state_name, selectedPickupStation?.name, selectedPickupCentre?.name, deliveryRetry]);

  useEffect(() => {
    if (!needsPickupLocation) return;
    let cancelled = false;
    (async () => {
      setPickupLoading(true);
      setPickupError('');
      try {
        const pickupParams = selectedOption?.carrier === 'redstar' && activeAddr?.redstar_city_code
          ? { city_code: activeAddr.redstar_city_code }
          : (activeAddr?.gig_station_id ? { station_id: activeAddr.gig_station_id } : undefined);
        const res = await pickupLocationsApi.list(pickupParams);
        let list = Array.isArray(res) ? res
          : (res?.data ?? res?.locations ?? res?.items ?? res?.options ?? res?.results ?? res?.list ?? []);
        if (!Array.isArray(list)) list = [];
        const normalized = list.filter(o => o.active !== false).map(o => ({
          id: o.id ?? o.code ?? o.slug ?? o.key,
          name: o.name ?? o.label ?? o.title ?? 'Pickup location',
          address: o.line1 ?? o.address ?? o.description ?? [o.city, o.state].filter(Boolean).join(', '),
        })).filter(o => o.id != null);
        if (cancelled) return;
        if (normalized.length === 0) console.warn('[pickup] GET /pickup-locations returned no usable locations — raw response:', res);
        setPickupLocations(normalized);
        setSelectedPickup(prev => (prev && normalized.some(o => o.id === prev)) ? prev : (normalized[0]?.id ?? null));
      } catch (e) {
        if (!cancelled) setPickupError(messageFrom(e));
      } finally {
        if (!cancelled) setPickupLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [needsPickupLocation, selectedOption?.carrier, activeAddr?.gig_station_id, activeAddr?.redstar_city_code]);

  // Returning from a payment gateway's hosted page (card/bank_transfer
  // redirect via `callback_url`). The exact query param a gateway appends
  // isn't documented anywhere in this app — `reference`/`trxref` (Paystack)
  // and `transaction_id`/`tx_ref` (Flutterwave) are checked defensively
  // since either is plausible. The order itself already exists (created
  // before the redirect); this only confirms whether payment succeeded.
  useEffect(() => {
    const ref = searchParams.get('reference') || searchParams.get('trxref') || searchParams.get('transaction_id') || searchParams.get('tx_ref');
    if (!ref) return;
    const retOrderId = searchParams.get('order_id');
    (async () => {
      setResolvingReturn(true);
      try {
        const status = await paymentsApi.statusByReference(ref);
        const raw = String(status?.status ?? '').toLowerCase();
        setOrderId(status?.order_id || retOrderId);
        setPaymentPending(!isPaid(raw));
        if (paymentFailed(raw)) setPlaceError('Payment failed. You can retry from My orders.');
      } catch (e) {
        setPlaceError(messageFrom(e));
      } finally {
        setResolvingReturn(false);
      }
    })();
  }, [searchParams]);

  if (resolvingReturn) {
    return (
      <div className="page page-fade"><div className="wrap">
        <EmptyState icon="lock" title="Confirming your payment…" body="This only takes a moment." />
      </div></div>
    );
  }

  if (!isAuthenticated && !orderId) {
    return (
      <div className="page page-fade"><div className="wrap">
        <EmptyState icon="user" title="Sign in to check out" body="Orders are tied to your account — sign in to continue." action="Sign in" onAction={() => { try { sessionStorage.setItem('limitra.auth.returnTo', 'checkout'); } catch {} go('auth', 'signin'); }} />
      </div></div>
    );
  }

  if (cart.length === 0 && !orderId) {
    return (
      <div className="page page-fade"><div className="wrap">
        <EmptyState icon="cart" title="Nothing to check out" body="Your cart is empty. Add a few products first." action="Browse products" onAction={() => go('shop', 'all')} />
      </div></div>
    );
  }

  const addNewAddress = async (d) => { const created = await saveAddress(d); setSelAddr(created.id); setAddrModal(false); };

  const validateShip = () => {
    const e = {};
    if (deliveryMode === 'pickup') {
      if (!pickupRecipientName.trim()) e.pickupName = 'Enter the recipient name';
      if (!pickupRecipientPhone.trim()) e.pickupPhone = 'Enter a phone number for pickup notifications';
      if (!pickupStationId) e.pickupStation = 'Select a state / GIG station';
      if (!pickupCentreId) e.pickupCentre = 'Select a GIG service centre';
    } else {
      if (!activeAddr) e.addr = 'Select or add a delivery address';
      if (needsPickupLocation && !selectedPickup) e.pickup = 'Select a pickup location';
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) e.email = 'Enter a valid email';
    if (deliveryLoading || !selectedOption) e.method = 'Select an available delivery method';
    setErrs(e); return Object.keys(e).length === 0;
  };

  const next = () => {
    if (step === 0 && !validateShip()) return;
    setStep(s => s + 1);
  };

  async function payOrder(order, savedCardId) {
    setPlaceError('');
    setTransferInfo(null);
    if (order.payment_status === 'paid') {
      setPaymentPending(false);
      return;
    }

    const payment = await startOrderPayment(order, savedCardId);
    if (paymentRedirect(payment)) return;
    setPaymentPending(!isPaid(payment.status));
    if (paymentFailed(payment.status)) {
      setPlaceError(payment.failure_message || 'Payment failed. You can retry this order.');
    }
    if (payment.account_number) {
      setTransferInfo({
        bank: payment.bank_name,
        account: payment.account_number,
        name: payment.account_name,
        amount: payment.amount,
        reference: payment.reference,
      });
    }
  }

  async function retryOrderPayment() {
    if (placingRef.current || placing || !orderId) return;
    placingRef.current = true;
    setPlacing(true);
    setPlaceError('');
    try {
      await payOrder(await ordersApi.get(orderId));
    } catch (error) {
      setPlaceError(messageFrom(error));
    } finally {
      placingRef.current = false;
      setPlacing(false);
    }
  }

  const placeOrder = async () => {
    if (placingRef.current || placing || deliveryLoading || !selectedOption) return;
    placingRef.current = true;
    setPlacing(true);
    setPlaceError('');
    const apiMethod = PAYMENT_METHOD_API[payMethod];
    try {
      const quotePayload = deliveryMode === 'pickup'
        ? {
            cart_id: cartId,
            address_id: selAddr || undefined,
            delivery_method: selectedOption.code,
            pickup_type: 1,
            gig_station_id: Number(pickupStationId),
            gig_service_centre_id: Number(pickupCentreId),
            recipient_name: pickupRecipientName.trim(),
            recipient_phone: pickupRecipientPhone.trim(),
            payment_method: apiMethod,
            promotion_code: promo?.code || undefined,
            use_wallet_credit: useCredit || undefined,
          }
        : {
            cart_id: cartId,
            address_id: selAddr,
            delivery_method: selectedOption.code,
            pickup_type: selectedOption?.carrier === 'gig' ? 0 : undefined,
            pickup_location_id: needsPickupLocation ? selectedPickup || undefined : undefined,
            payment_method: apiMethod,
            promotion_code: promo?.code || undefined,
            use_wallet_credit: useCredit || undefined,
          };
      const quote = await checkoutApi.quote(quotePayload);
      const quoteId = quote?.quote_id ?? quote?.id ?? quote?.data?.quote_id ?? quote?.data?.id;
      const order = await ordersApi.create({
        quote_id: quoteId,
        payment_method: apiMethod,
        contact_email: email,
        microstore_sources: storeSourcesForCart(cart),
        microstore_session_id: storeAttributionSession(),
      }, idemKey);
      if (!order?.id) throw new Error('The order response is missing its identifier.');
      setOrderId(order.id);
      setOrderPublicId(order.public_id);
      setPaymentPending(order.payment_status !== 'paid');
      if (order.payment_status === 'paid') {
        trackEvent?.('purchase', { transaction_id: order.public_id || order.id, value: Number(order.total_amount ?? order.total ?? cartTotal ?? 0), currency: 'NGN' });
      }
      refreshCart().catch(() => {});
      await payOrder(order, selectedSavedCard?.id);
    } catch (err) {
      setPlaceError(messageFrom(err));
      setIdemKey(makeIdemKey());
    } finally {
      placingRef.current = false;
      setPlacing(false);
    }
  };

  async function checkOrderPaymentStatus() {
    if (!orderId) return;
    try {
      const latest = await ordersApi.get(orderId);
      if (latest?.payment_status === 'paid') {
        setPaymentPending(false);
        setTransferInfo(null);
        setPlaceError('');
        trackEvent?.('purchase', { transaction_id: latest.public_id || orderPublicId || orderId, value: Number(latest.total_amount ?? latest.total ?? cartTotal ?? 0), currency: 'NGN' });
      }
    } catch {}
  }

  if (orderId) return <OrderSuccess orderId={orderId} trackingId={orderPublicId ?? orderId} email={email} eta={isPickupMode ? 'Ready for pickup' : selectedOption?.sub} pending={paymentPending} transferInfo={transferInfo} paymentError={placeError} paying={placing} onPay={retryOrderPayment} onStatusCheck={checkOrderPaymentStatus} />;

  const shipFee = selectedOption?.fee ?? 0;
  const methodLabel = selectedOption ? `${selectedOption.label}${selectedOption.sub ? ' · ' + selectedOption.sub : ''}${shipFee === 0 ? ' (Free)' : ''}` : '';

  return (
    <div className="page page-fade"><div className="wrap page-narrow">
      <Breadcrumbs items={[{ label: 'Home', to: ['home'] }, { label: 'Cart', to: ['cart'] }, { label: 'Checkout' }]} />
      <h1 style={{ fontSize: 28, margin: '6px 0 26px' }}>Checkout</h1>
      <Stepper step={step} />

      <div className="checkout-layout">
        <div className="checkout-main">
          {step === 0 && (
            <div className="co-card card">
              <h3 className="co-h">How would you like to receive your order?</h3>
              <div className="co-mode-grid">
                <label className={'radio-card' + (deliveryMode === 'home' ? ' on' : '')}>
                  <input type="radio" name="dmode" checked={deliveryMode === 'home'} onChange={() => { setDeliveryMode('home'); setErrs({}); }} />
                  <span className="rc-radio" />
                  <span className="rc-ic"><Icon name="truck" size={19} /></span>
                  <div className="rc-body"><b>Home delivery</b><small>Delivered to your doorstep</small></div>
                </label>
                <label className={'radio-card' + (deliveryMode === 'pickup' ? ' on' : '')}>
                  <input type="radio" name="dmode" checked={deliveryMode === 'pickup'} onChange={() => { setDeliveryMode('pickup'); setErrs({}); }} />
                  <span className="rc-radio" />
                  <span className="rc-ic"><Icon name="store" size={19} /></span>
                  <div className="rc-body"><b>Pickup at GIG centre</b><small>Choose a GIG service station near you</small></div>
                </label>
              </div>

              {deliveryMode === 'home' ? (
                <>
                  <div className="row between" style={{ marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
                    <h4 className="co-sub" style={{ margin: 0 }}>Delivery address</h4>
                    <button className="btn btn-ghost btn-sm" onClick={() => setAddrModal(true)}><Icon name="plus" size={15} /> Add new address</button>
                  </div>
                  {errs.addr && <span className="err-msg" style={{ marginBottom: 10, display: 'block' }}>{errs.addr}</span>}
                  {displayAddresses.length === 0 ? (
                    <button className="addr-add" onClick={() => setAddrModal(true)} style={{ width: '100%', minHeight: 120 }}><Icon name="plus" size={24} /><span>Add a delivery address</span></button>
                  ) : (
                    <div className="addr-select">
                      {displayAddresses.map(a => (
                        <label key={a.id} className={'addr-pick' + (selAddr === a.id ? ' on' : '')}>
                          <input type="radio" name="addr" checked={selAddr === a.id} onChange={() => setSelAddr(a.id)} />
                          <span className="rc-radio" />
                          <div className="ap-body">
                            <div className="row" style={{ gap: 8 }}><b>{a.recipient_name || (a.type === 'billing' ? 'Billing address' : 'Delivery address')}</b>{a.is_default && <span className="badge badge-soft" style={{ fontSize: 10 }}>Default</span>}</div>
                            {a.phone && <p className="muted" style={{ fontSize: 12.5 }}>{a.phone}</p>}
                            <p className="muted">{[a.line1 ?? a.address_line_1, a.line2 ?? a.address_line_2].filter(Boolean).join(', ')}, {a.city}{a.state ? ', ' + a.state : ''}</p>
                            {a.landmark && <p className="muted" style={{ fontSize: 12.5 }}>Near {a.landmark}</p>}
                          </div>
                          <button type="button" className="ap-edit" onClick={(e) => { e.preventDefault(); setSelAddr(a.id); setAddrModal('edit-' + a.id); }} title="Edit"><Icon name="edit" size={15} /></button>
                        </label>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div style={{ marginTop: 4 }}>
                  <h4 className="co-sub" style={{ marginTop: 0 }}>Pickup details</h4>
                  <div className="form-grid" style={{ marginBottom: 14 }}>
                    <Field label="Recipient name" half value={pickupRecipientName} onChange={setPickupRecipientName} err={errs.pickupName} placeholder="Full name for pickup" />
                    <Field label="Phone number" half type="tel" value={pickupRecipientPhone} onChange={setPickupRecipientPhone} err={errs.pickupPhone} placeholder="0800 000 0000" />
                  </div>

                  <div className="field" style={{ marginBottom: 12 }}>
                    <label>State / GIG Logistics station</label>
                    <div className={'sort-wrap' + (errs.pickupStation ? ' err' : '')} style={{ height: 49, borderRadius: 'var(--r-sm)', width: '100%' }}>
                      <select
                        className="sort-sel"
                        style={{ width: '100%' }}
                        value={pickupStationId}
                        disabled={pickupStationsLoading}
                        onChange={(e) => { setPickupStationId(e.target.value); setPickupCentreId(''); setPickupCentreQuery(''); }}
                      >
                        <option value="">{pickupStationsLoading ? 'Loading stations…' : 'Select state / GIG station'}</option>
                        {pickupStations.map(s => (
                          <option key={s.id} value={String(s.id)}>{s.name}{s.state_name ? ` (${s.state_name})` : ''}</option>
                        ))}
                      </select>
                      <Icon name="chevdown" size={15} className="muted sort-chev" />
                    </div>
                    {errs.pickupStation && <span className="err-msg">{errs.pickupStation}</span>}
                    {pickupStationsError && <span className="err-msg">{pickupStationsError}</span>}
                  </div>

                  {pickupStationId && (
                    <div style={{ marginTop: 12 }}>
                      <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Select GIG service centre</label>
                      {errs.pickupCentre && <span className="err-msg" style={{ marginBottom: 8, display: 'block' }}>{errs.pickupCentre}</span>}
                      {pickupCentresLoading ? (
                        <RadioCardSkeleton count={3} />
                      ) : pickupCentresError ? (
                        <div className="co-note" style={{ color: 'var(--danger)' }}><Icon name="info" size={17} />{pickupCentresError}</div>
                      ) : pickupCentres.length === 0 ? (
                        <p className="muted">No GIG service centres available for this station. Try Home delivery instead.</p>
                      ) : (
                        <>
                          {pickupCentres.length > 5 && (
                            <input
                              className="input"
                              type="search"
                              value={pickupCentreQuery}
                              onChange={(e) => setPickupCentreQuery(e.target.value)}
                              placeholder={`Search ${pickupCentres.length} centres by area or street…`}
                            />
                          )}
                          <div className="radio-cards pickup-centre-list">
                            {filteredPickupCentres.map(c => (
                              <label key={c.id} className={'radio-card' + (String(pickupCentreId) === String(c.id) ? ' on' : '')}>
                                <input type="radio" name="gig-centre" checked={String(pickupCentreId) === String(c.id)} onChange={() => setPickupCentreId(String(c.id))} />
                                <span className="rc-radio" />
                                <div className="rc-body"><b>{c.name}</b>{c.address && <small>{c.address}</small>}</div>
                              </label>
                            ))}
                            {filteredPickupCentres.length === 0 && (
                              <p className="muted" style={{ padding: '10px 4px' }}>No service centres match “{pickupCentreQuery}”.</p>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              <h4 className="co-sub">Contact email</h4>
              <Field label="Order updates will be sent here" full value={email} onChange={setEmail} err={errs.email} placeholder="you@email.com" />

              <h4 className="co-sub">{deliveryMode === 'pickup' ? 'Pickup fee' : 'Delivery method'}</h4>
              {errs.method && <span className="err-msg" style={{ marginBottom: 10, display: 'block' }}>{errs.method}</span>}
              {(deliveryLoading || (deliveryMode === 'home' && !selAddr && displayAddresses.length > 0)) && <div style={{ marginBottom: 10 }}><RadioCardSkeleton count={deliveryMode === 'pickup' ? 1 : 2} /></div>}
              {deliveryError && (
                <div className="co-note" style={{ color: 'var(--danger)', marginBottom: 10 }}>
                  <Icon name="info" size={17} />{deliveryError}
                  <button type="button" className="link-btn" onClick={() => setDeliveryRetry((attempt) => attempt + 1)}>Retry</button>
                </div>
              )}
              {deliveryMode === 'pickup' && (!pickupStationId || !pickupCentreId) ? (
                <p className="muted">Choose a state and GIG service centre above to see the pickup fee.</p>
              ) : deliveryMode === 'home' && activeAddr && !deliveryOptions.length && !activeAddr.gig_station_id && !(activeAddr.redstar_city_code && activeAddr.redstar_town_id) && !deliveryLoading && !deliveryError ? (
                <div className="co-note" style={{ marginBottom: 10 }}>
                  <Icon name="info" size={17} />
                  <span>Update this saved address with a supported delivery location.</span>
                  <button type="button" className="link-btn" onClick={() => setAddrModal('edit-' + activeAddr.id)} style={{ marginLeft: 8 }}>Update address</button>
                </div>
              ) : deliveryOptions.length === 0 && !deliveryLoading ? (
                <p className="muted">{deliveryMode === 'pickup' ? 'Pickup fee could not be calculated for this centre.' : 'No delivery options are available for this address.'}</p>
              ) : (
                <div className="radio-cards">
                  {deliveryOptions.map(o => (
                    <label key={o.value} className={'radio-card' + (method === o.value ? ' on' : '') + (o.disabled ? ' disabled' : '')}>
                      <input type="radio" name="ship" checked={method === o.value} disabled={o.disabled} onChange={() => !o.disabled && setMethod(o.value)} />
                      <span className="rc-radio" />
                      <div className="rc-body"><b>{o.label}</b>{o.sub && <small>{o.sub}</small>}</div>
                      {o.disabled ? <span className="rc-soon">Unavailable</span> : <span className="rc-price">{o.fee === 0 ? 'Free' : naira(o.fee)}</span>}
                    </label>
                  ))}
                </div>
              )}

              {needsPickupLocation && (
                <div style={{ marginTop: 16 }}>
                  <h4 className="co-sub">Pickup location</h4>
                  {errs.pickup && <span className="err-msg" style={{ marginBottom: 10, display: 'block' }}>{errs.pickup}</span>}
                  {pickupLoading ? (
                    <RadioCardSkeleton count={3} />
                  ) : pickupError ? (
                    <div className="co-note" style={{ color: 'var(--danger)' }}>
                      <Icon name="info" size={17} />{pickupError}
                    </div>
                  ) : pickupLocations.length === 0 ? (
                    <p className="muted">No pickup locations are available for this address.</p>
                  ) : (
                    <div className="radio-cards">
                      {pickupLocations.map(p => (
                        <label key={p.id} className={'radio-card' + (selectedPickup === p.id ? ' on' : '')}>
                          <input type="radio" name="pickup" checked={selectedPickup === p.id} onChange={() => setSelectedPickup(p.id)} />
                          <span className="rc-radio" />
                          <div className="rc-body"><b>{p.name}</b>{p.address && <small>{p.address}</small>}</div>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {step === 1 && (
            <div className="co-card card">
              <h3 className="co-h">Payment method</h3>
              <div className="radio-cards">
                {[['card', 'card', 'Credit / Debit card', 'Visa, Mastercard, Verve'], ['transfer', 'dollar', 'Bank transfer', 'Pay by direct bank transfer']].map(([val, ic, t, sub]) => (
                  <label key={val} className={'radio-card' + (payMethod === val ? ' on' : '')}>
                    <input type="radio" name="pay" checked={payMethod === val} onChange={() => setPayMethod(val)} />
                    <span className="rc-radio" />
                    <span className="rc-ic"><Icon name={ic} size={19} /></span>
                    <div className="rc-body"><b>{t}</b><small>{sub}</small></div>
                  </label>
                ))}
              </div>

              {payMethod === 'card' && (
                <>
                  {usableCards.length > 0 && (
                    <label className="co-note" style={{ marginTop: 18 }}>
                      <span>Card to charge</span>
                      <select value={selectedSavedCard ? savedCardId : ''} onChange={event => setSavedCardId(event.target.value)}>
                        <option value="">Enter a card on the secure payment page</option>
                        {usableCards.map(card => <option key={card.id} value={card.id}>{card.brand} ending in {card.last}</option>)}
                      </select>
                    </label>
                  )}
                  {!selectedSavedCard && <div className="co-note" style={{ marginTop: 18 }}><Icon name="lock" size={17} />You can enter your card details on the secure payment page.</div>}
                  {selectedSavedCard && <p className="co-note">Placing the order authorizes charging the saved card ending in {selectedSavedCard.last}.</p>}
                </>
              )}
              {payMethod === 'transfer' && (
                <div className="co-note" style={{ marginTop: 18 }}><Icon name="info" size={17} />You’ll get the account details to transfer to once you place your order.</div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="co-card card">
              <h3 className="co-h">Review your order</h3>
              <div className="review-block">
                <div className="rb-head"><span><Icon name={deliveryMode === 'pickup' ? 'store' : 'location'} size={16} /> {deliveryMode === 'pickup' ? 'Pickup at GIG service centre' : 'Delivery to'}</span><button className="link-btn" onClick={() => setStep(0)}>Edit</button></div>
                {deliveryMode === 'pickup' ? (
                  <p>
                    <b>{pickupRecipientName}</b>{pickupRecipientPhone && <> · {pickupRecipientPhone}</>}<br />
                    <b>{selectedPickupCentre?.name || 'Selected GIG centre'}</b>
                    {selectedPickupCentre?.address ? <><br />{selectedPickupCentre.address}</> : null}
                    {selectedPickupStation?.state_name || selectedPickupStation?.name ? <>, {selectedPickupStation.state_name || selectedPickupStation.name}</> : null}<br />
                    {email}
                  </p>
                ) : activeAddr && (
                  <p><b>{activeAddr.recipient_name || (activeAddr.type === 'billing' ? 'Billing address' : 'Delivery address')}</b>{activeAddr.phone && <> · {activeAddr.phone}</>}<br />{[activeAddr.line1 ?? activeAddr.address_line_1, activeAddr.line2 ?? activeAddr.address_line_2].filter(Boolean).join(', ')}, {activeAddr.city}{activeAddr.state ? ', ' + activeAddr.state : ''}<br />{email}</p>
                )}
                <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>{methodLabel}</div>
                {needsPickupLocation && (() => { const p = pickupLocations.find(l => l.id === selectedPickup); return p ? <div className="muted" style={{ fontSize: 13 }}>Pickup at: <b>{p.name}</b>{p.address ? ` — ${p.address}` : ''}</div> : null; })()}
              </div>
              <div className="review-block">
                <div className="rb-head"><span><Icon name="card" size={16} /> Payment</span><button className="link-btn" onClick={() => setStep(1)}>Edit</button></div>
                <p>{payMethod === 'transfer' ? 'Bank transfer' : selectedSavedCard ? 'Charge saved card ending in ' + selectedSavedCard.last : 'Credit / Debit card'}</p>
              </div>
              <div className="review-block">
                <div className="rb-head"><span><Icon name="bag" size={16} /> {cart.reduce((s, i) => s + i.qty, 0)} items</span><button className="link-btn" onClick={() => go('cart')}>Edit cart</button></div>
                <div className="review-items">
                  {cart.map(it => { const p = byId(it.id) || it.product; return (
                    <div className="rev-item" key={it.key}>
                      <div className="rev-item-thumb"><Thumb product={p} src={p ? REAL_IMG[p.id] : null} /></div>
                      <span className="rev-item-name">{p ? p.name : 'Unavailable product'}<small className="muted"> × {it.qty}</small></span>
                      <b>{p ? naira(unitPriceOf(it, p) * it.qty) : (it.unitPrice ? naira(it.unitPrice * it.qty) : '—')}</b>
                    </div>
                  ); })}
                </div>
              </div>
              {(() => {
                const disc = promoDiscount(promo, cartTotal);
                const effShip = promo?.freeShipping ? 0 : shipFee;
                const beforeCredit = Math.max(0, cartTotal - disc) + effShip;
                const credit = useCredit ? Math.min(walletBalance, beforeCredit) : 0;
                const total = beforeCredit - credit;
                return (
                  <div className="review-block review-totals">
                    <div className="rb-head"><span><Icon name="dollar" size={16} /> Order total</span></div>
                    <div className="rev-tot-row"><span className="muted">Subtotal</span><b>{naira(cartTotal)}</b></div>
                    {disc > 0 && <div className="rev-tot-row"><span className="muted">Discount <span className="badge badge-soft" style={{ marginLeft: 4 }}>{promo.code}</span></span><b style={{ color: 'var(--success)' }}>−{naira(disc)}</b></div>}
                    <div className="rev-tot-row"><span className="muted">Delivery</span>{effShip === 0 ? <b style={{ color: 'var(--success)' }}>Free</b> : <b>{naira(effShip)}</b>}</div>
                    {credit > 0 && <div className="rev-tot-row"><span className="muted"><img src="/assets/limcash.png" alt="" className="limcash-ic sm" /> Lim Cash applied</span><b style={{ color: 'var(--success)' }}>−{naira(credit)}</b></div>}
                    <div className="rev-tot-row rev-tot-grand"><span>Total</span><b>{naira(total)}</b></div>
                  </div>
                );
              })()}
            </div>
          )}

          {placeError && <span className="err-msg" style={{ display: 'block', marginBottom: 12 }}>{placeError}</span>}
          <div className="co-nav">
            <button className="btn btn-ghost" onClick={() => step === 0 ? go('cart') : setStep(s => s - 1)}><Icon name="chevleft" size={16} /> {step === 0 ? 'Back to cart' : 'Back'}</button>
            {step < 2
              ? <button className="btn btn-primary btn-lg" disabled={deliveryLoading} onClick={next}>Continue <Icon name="arrowr" size={17} /></button>
              : <button className="btn btn-accent btn-lg" disabled={placing || deliveryLoading || !selectedOption} onClick={placeOrder}><Icon name="lock" size={17} /> {placing ? 'Placing order…' : 'Place order'}</button>}
          </div>
        </div>

        <OrderSummary items={cart} promo={promo} ship={shipFee} useCredit={useCredit} onToggleCredit={setUseCredit} />
      </div>

      {addrModal && (
        <Modal title={typeof addrModal === 'string' && addrModal.startsWith('edit-') ? 'Edit address' : 'Add a new address'} sub="Where should we deliver your order?" onClose={() => setAddrModal(false)}>
          <AddressForm
            initial={typeof addrModal === 'string' && addrModal.startsWith('edit-') ? addresses.find(a => String(a.id) === addrModal.slice(5)) : null}
            onSave={async (d) => { if (d.id) { await saveAddress(d); setSelAddr(d.id); setAddrModal(false); } else { await addNewAddress(d); } }}
            onCancel={() => setAddrModal(false)} />
        </Modal>
      )}
    </div></div>
  );
}

export function OrderSuccess({ orderId, trackingId = orderId, email, eta, pending, transferInfo, paymentError, paying, onPay, onStatusCheck }) {
  const { go, toast } = useStore();
  const [copied, setCopied] = useState('');
  usePaymentSocket(Boolean(pending && orderId && onStatusCheck), (payload) => {
    if (!payload) {
      onStatusCheck?.();
      return;
    }
    if (payload.kind !== 'order') return;
    if (
      String(payload.order_id) === String(orderId)
      || String(payload.order_number) === String(orderId)
      || String(payload.order_number) === String(trackingId)
    ) {
      onStatusCheck?.();
    }
  }, 15000);
  eta = eta || 'Delivery timing will be confirmed on your order page';
  const copy = (txt, key) => { navigator.clipboard?.writeText(txt); setCopied(key); toast('Copied'); setTimeout(() => setCopied(''), 1600); };
  return (
    <div className="page page-fade"><div className="wrap">
      <div className="success-screen">
        <div className="success-check"><Icon name={pending ? 'info' : 'check'} size={48} stroke={3} /></div>
        <h1>{pending ? (paymentError ? 'Order placed — payment incomplete' : 'Order placed — awaiting payment') : 'Order confirmed!'}</h1>
        <p className="muted">{pending
          ? (transferInfo
            ? 'We’ll process your order as soon as your bank transfer is confirmed.'
            : 'Your order is reserved — click Continue payment below to complete payment with Paystack.')
          : <>Thank you for your order. A confirmation has been sent to <b>{email || 'your email'}</b>.</>}</p>
        {paymentError && <p role="alert">{paymentError}</p>}
        {pending && transferInfo && (
          <div className="success-card card" style={{ textAlign: 'left', marginBottom: 16 }}>
            <p className="muted" style={{ marginBottom: 10 }}>Transfer the exact amount to:</p>
            <div className="xfer-rows">
              {[['Bank', transferInfo.bank, 'bank'], ['Account number', transferInfo.account, 'acct'], ['Account name', transferInfo.name, 'name'], ['Amount', transferInfo.amount != null ? naira(Number(transferInfo.amount)) : null, 'amt'], ['Reference', transferInfo.reference, 'ref']]
                .filter(([, value]) => value)
                .map(([label, value, key]) => (
                  <div className="xfer-row" key={key}>
                    <span className="muted">{label}</span>
                    <div className="xfer-val">
                      <b className={key === 'acct' ? 'mono lg' : ''}>{value}</b>
                      <button className="xfer-copy" onClick={() => copy(value, key)} aria-label={'Copy ' + label}>
                        <Icon name={copied === key ? 'check' : 'copy'} size={14} />
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}
        <div className="success-card card">
          <div className="row between"><span className="muted">Order number</span><b style={{ fontFamily: 'var(--font-display)', fontSize: 17 }}>{orderId}</b></div>
          {!pending && <div className="row between" style={{ marginTop: 12 }}><span className="muted">Estimated delivery</span><b style={{ color: 'var(--success)' }}>{eta}</b></div>}
        </div>
        <div className="row" style={{ gap: 12, justifyContent: 'center', marginTop: 26, flexWrap: 'wrap' }}>
          {pending && onPay && <button className="btn btn-primary btn-lg" disabled={paying} onClick={onPay}>{paying ? 'Checking payment…' : 'Continue payment'}</button>}
          {pending
            ? <button className="btn btn-primary btn-lg" onClick={() => go('orders')}>My orders</button>
            : <button className="btn btn-primary btn-lg" onClick={() => go('tracking', trackingId)}><Icon name="truck" size={18} /> Track order</button>}
          <button className="btn btn-outline btn-lg" onClick={() => go('shop', 'all')}>Continue shopping</button>
        </div>
      </div>
    </div></div>
  );
}
