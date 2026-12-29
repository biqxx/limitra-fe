'use client';
/* LIMITRA shared Modal, AddressForm, CardForm, Dropdown — ported from legacy/forms.jsx.
   Field (originally in legacy/pages-cart.jsx, reused by pages-account.jsx) lives here too. */
import { useState, useEffect, useRef } from 'react';
import { Icon } from '@/components/icons/Icon';
import { cardBrand as dataCardBrand } from '@/lib/data';
import { gigApi, redstarApi, deliveryApi } from '@/lib/api/endpoints';
import { fieldErrorsFrom, messageFrom } from '@/lib/api/errors';

export const NG_STATES = [
  'Abia', 'Abuja (FCT)', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno',
  'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'Gombe', 'Imo', 'Jigawa', 'Kaduna',
  'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos', 'Nasarawa', 'Niger', 'Ogun', 'Ondo',
  'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto', 'Taraba', 'Yobe', 'Zamfara',
];

export function Modal({ title, sub, onClose, children, width = 520 }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [onClose]);
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: width }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div><h3>{title}</h3>{sub && <p className="muted" style={{ fontSize: 13.5, marginTop: 2 }}>{sub}</p>}</div>
          <button className="modal-x" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/* form-level failure banner (e.g. "Invalid credentials") — distinct from a
   field's own err-msg, which stays inline under that field. */
export function FormAlert({ children }) {
  if (!children) return null;
  return (
    <div className="form-alert" role="alert">
      <Icon name="close" size={14} />
      <span>{children}</span>
    </div>
  );
}

export function FField({ label, value, onChange, err, placeholder, type = 'text', span }) {
  return (
    <div className="field" style={{ gridColumn: span === 'full' ? '1 / -1' : 'auto' }}>
      <label>{label}</label>
      <input className={'input' + (err ? ' err' : '')} type={type} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} />
      {err && <span className="err-msg">{err}</span>}
    </div>
  );
}

/* originally legacy/pages-cart.jsx's Field, reused as-is by pages-account.jsx */
export function Field({ label, value, onChange, err, placeholder, type = 'text', min, half, full }) {
  return (
    <div className="field" style={{ gridColumn: full ? '1 / -1' : half ? 'auto' : '1 / -1' }}>
      <label>{label}</label>
      <input className={'input' + (err ? ' err' : '')} type={type} min={min} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} />
      {err && <span className="err-msg">{err}</span>}
    </div>
  );
}

export function FSelect({ label, value, onChange, options, span, err, disabled, placeholder }) {
  return (
    <div className="field" style={{ gridColumn: span === 'full' ? '1 / -1' : 'auto' }}>
      <label>{label}</label>
      <div className={'sort-wrap' + (err ? ' err' : '')} style={{ height: 49, borderRadius: 'var(--r-sm)', width: '100%' }}>
        <select className="sort-sel" style={{ width: '100%' }} value={value} onChange={e => onChange(e.target.value)} disabled={disabled}>
          {placeholder != null && <option value="">{placeholder}</option>}
          {options.map((o) => {
            const val = typeof o === 'object' ? o.value : o;
            const lbl = typeof o === 'object' ? o.label : o;
            return <option key={val} value={val}>{lbl}</option>;
          })}
        </select>
        <Icon name="chevdown" size={15} className="muted sort-chev" />
      </div>
      {err && <span className="err-msg">{err}</span>}
    </div>
  );
}

function CheckRow({ checked, onChange, children }) {
  return (
    <label className="check" style={{ marginTop: 4 }}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span className="cbox"><Icon name="check" size={12} stroke={3} /></span>
      {children}
    </label>
  );
}

export function AddressForm({ initial, onSave, onCancel }) {
  // Field names/requirements here are what the live API actually validates
  // against, confirmed by a real 422 response — NOT what POST/PUT /addresses
  // document (address_line_1, no recipient_name/phone): that documented
  // schema turned out to be stale and the backend rejects it outright. This
  // matches what PATCH /addresses/{id} documents instead. country must be a
  // 2-letter ISO code ("NG"), also undocumented but confirmed live.
  const [f, setF] = useState(() => ({
    type: 'delivery', recipient_name: '', phone: '', line1: '', line2: '', city: '',
    landmark: '', state: 'Lagos', postal_code: '',
    redstar_city_code: '', redstar_town_id: '',
    gig_station_id: '', gig_service_centre_id: '', latitude: null, longitude: null, is_default: false,
    ...(initial || {}),
    redstar_city_code: initial?.redstar_city_code ? String(initial.redstar_city_code) : '',
    redstar_town_id: initial?.redstar_town_id ? String(initial.redstar_town_id) : '',
    gig_station_id: initial?.gig_station_id ? String(initial.gig_station_id) : '',
    gig_service_centre_id: initial?.gig_service_centre_id ? String(initial.gig_service_centre_id) : '',
  }));
  const [errs, setErrs] = useState({});
  const [saving, setSaving] = useState(false);
  const [carrier, setCarrier] = useState(() => (
    initial?.redstar_city_code ? 'redstar' : 'gig'
  ));
  const [rsCities, setRsCities] = useState([]);
  const [rsTowns, setRsTowns] = useState([]);
  const [stations, setStations] = useState([]);
  const [locLoading, setLocLoading] = useState(false);
  const [townsLoading, setTownsLoading] = useState(false);
  const [locError, setLocError] = useState('');
  const [geoQuery, setGeoQuery] = useState('');
  const [geoSuggestions, setGeoSuggestions] = useState([]);
  const [geoConfigured, setGeoConfigured] = useState(null);
  const [geoOpen, setGeoOpen] = useState(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [geoMsg, setGeoMsg] = useState('');
  const geoBoxRef = useRef(null);
  const sessionTokenRef = useRef('');
  const nextSessionToken = () => {
    const tok = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    sessionTokenRef.current = tok;
    return tok;
  };
  const set = (k, v) => setF(s => ({ ...s, [k]: v }));
  const setManual = (k, v) => setF(s => ({
    ...s,
    [k]: v,
    ...(k === 'line1' || k === 'city' ? { latitude: null, longitude: null } : {}),
  }));

  useEffect(() => {
    const onDoc = (e) => {
      if (geoBoxRef.current && !geoBoxRef.current.contains(e.target)) setGeoOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setGeoOpen(false); };
    document.addEventListener('mousedown', onDoc);
    window.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); window.removeEventListener('keydown', onKey); };
  }, []);

  useEffect(() => {
    if (f.type !== 'delivery') return;
    let cancelled = false;
    setLocLoading(true);
    setLocError('');
    Promise.allSettled([redstarApi.cities(), gigApi.stations()])
      .then(([rsResult, gigResult]) => {
        if (cancelled) return;
        const rawRs = rsResult.status === 'fulfilled'
          ? (Array.isArray(rsResult.value) ? rsResult.value : (rsResult.value?.data || []))
          : [];
        const validRs = rawRs
          .filter(c => c?.abbr && c?.name)
          .sort((a, b) => String(a.name).localeCompare(String(b.name)));

        const rawGig = gigResult.status === 'fulfilled'
          ? (Array.isArray(gigResult.value) ? gigResult.value : (gigResult.value?.data || []))
          : [];
        const validGig = rawGig.filter(c => c?.id != null && c?.name);

        setRsCities(validRs);
        setStations(validGig);

        if (validRs.length > 0 && validGig.length === 0) {
          setCarrier('redstar');
        } else if (validGig.length > 0 && validRs.length === 0) {
          setCarrier('gig');
        } else if (validRs.length === 0 && validGig.length === 0) {
          const rsMsg = rsResult.status === 'rejected' ? messageFrom(rsResult.reason, '') : '';
          const gigMsg = gigResult.status === 'rejected' ? messageFrom(gigResult.reason, '') : '';
          setLocError(rsMsg || gigMsg || 'Unable to load delivery locations.');
        }
      })
      .finally(() => {
        if (!cancelled) setLocLoading(false);
      });
    return () => { cancelled = true; };
  }, [f.type]);

  useEffect(() => {
    if (f.type !== 'delivery' || carrier !== 'redstar' || !f.redstar_city_code) {
      setRsTowns([]);
      setTownsLoading(false);
      return;
    }
    let cancelled = false;
    setTownsLoading(true);
    redstarApi.towns(f.redstar_city_code)
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res) ? res : (res?.data || []);
        const valid = list
          .filter(t => t?.id != null && t?.name)
          .sort((a, b) => String(a.name).localeCompare(String(b.name)));
        setRsTowns(valid);
        setErrs(prev => (prev.redstar_town_id && prev.redstar_town_id.startsWith('Unable to load') ? { ...prev, redstar_town_id: undefined } : prev));
      })
      .catch((err) => {
        if (!cancelled) {
          setRsTowns([]);
          setErrs(prev => ({ ...prev, redstar_town_id: messageFrom(err, 'Unable to load delivery towns.') }));
        }
      })
      .finally(() => {
        if (!cancelled) setTownsLoading(false);
      });
    return () => { cancelled = true; };
  }, [f.type, carrier, f.redstar_city_code]);

  useEffect(() => {
    if (f.type !== 'delivery' || carrier !== 'gig') return;
    const q = geoQuery.trim();
    if (q.length < 3 || geoConfigured === false) {
      setGeoSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      const token = sessionTokenRef.current || nextSessionToken();
      const selectedStation = stations.find(s => String(s.id) === String(f.gig_station_id));
      deliveryApi.addressSuggestions({
        q,
        session_token: token,
        state: selectedStation?.state_name || undefined,
      })
        .then((res) => {
          if (cancelled) return;
          const payload = res?.data ?? res;
          if (payload?.configured === false) {
            setGeoConfigured(false);
            setGeoSuggestions([]);
            setGeoOpen(false);
            return;
          }
          setGeoConfigured(true);
          const list = Array.isArray(payload?.suggestions) ? payload.suggestions : [];
          setGeoSuggestions(list);
          setGeoOpen(list.length > 0);
        })
        .catch(() => {
          if (!cancelled) setGeoSuggestions([]);
        });
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [geoQuery, f.type, carrier, f.gig_station_id, geoConfigured, stations]);

  const applyPlaceDetails = (details) => {
    if (!details) return;
    setF(s => ({
      ...s,
      line1: details.line1 || s.line1,
      city: details.city || s.city,
      state: details.state || s.state,
      postal_code: details.postal_code || s.postal_code,
      gig_station_id: details.matched_station_id ? String(details.matched_station_id) : s.gig_station_id,
      gig_service_centre_id: '',
      latitude: details.latitude ?? s.latitude,
      longitude: details.longitude ?? s.longitude,
    }));
  };

  const selectSuggestion = async (suggestion) => {
    if (!suggestion?.place_id) return;
    setGeoOpen(false);
    setGeoBusy(true);
    setGeoMsg('');
    try {
      const token = sessionTokenRef.current || undefined;
      const res = await deliveryApi.placeDetails({ place_id: suggestion.place_id, session_token: token });
      const details = res?.data ?? res;
      applyPlaceDetails(details);
      setGeoQuery(details?.formatted_address || suggestion.description || '');
      setGeoMsg('Address pinned from Google Maps.');
      sessionTokenRef.current = '';
    } catch (err) {
      setGeoMsg(messageFrom(err, 'Could not load coordinates for that address.'));
    } finally {
      setGeoBusy(false);
    }
  };

  const useCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoMsg('Location access is not supported by this browser.');
      return;
    }
    setGpsBusy(true);
    setGeoMsg('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        try {
          const res = await deliveryApi.geocode({ latitude: lat, longitude: lng });
          const details = res?.data ?? res;
          applyPlaceDetails({ ...details, latitude: details?.latitude ?? lat, longitude: details?.longitude ?? lng });
          setGeoMsg('Current GPS location pinned.');
        } catch (err) {
          setGeoMsg(messageFrom(err, 'Could not confirm your GPS coordinates are inside Nigeria.'));
        } finally {
          setGpsBusy(false);
        }
      },
      (err) => {
        setGpsBusy(false);
        setGeoMsg(err?.code === 1 ? 'Location permission denied. Enter your address manually.' : 'Unable to get your current location.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };

  const onRedStarCityChange = (cityCode) => {
    const selectedCity = rsCities.find(c => String(c.abbr) === String(cityCode));
    setF(s => ({
      ...s,
      redstar_city_code: cityCode,
      redstar_town_id: '',
      state: selectedCity?.name || s.state,
      city: '',
    }));
  };

  const onRedStarTownChange = (townId) => {
    const selectedTown = rsTowns.find(t => String(t.id) === String(townId));
    setF(s => ({
      ...s,
      redstar_town_id: townId,
      city: selectedTown?.name || s.city,
    }));
  };

  const onStationChange = (stationId) => {
    const selectedStation = stations.find(c => String(c.id) === String(stationId));
    setF(s => ({
      ...s,
      gig_station_id: stationId,
      gig_service_centre_id: '',
      latitude: null,
      longitude: null,
      state: selectedStation?.state_name || selectedStation?.name || s.state,
    }));
  };

  const submit = async e => {
    e.preventDefault();
    const er = {};
    if (!f.recipient_name.trim()) er.recipient_name = 'Recipient name is required';
    if (!f.phone.trim()) er.phone = 'Phone number is required';
    if (!f.line1.trim()) er.line1 = 'Street address is required';
    const useRedStar = f.type === 'delivery' && carrier === 'redstar' && rsCities.length > 0;
    const useGig = f.type === 'delivery' && carrier === 'gig' && stations.length > 0;
    if (f.type === 'delivery') {
      if (useRedStar) {
        if (!f.redstar_city_code) er.redstar_city_code = 'Delivery city is required';
        if (!f.redstar_town_id) er.redstar_town_id = 'Delivery town is required';
      } else if (useGig) {
        if (!f.gig_station_id) er.gig_station_id = 'Select your state / GIG delivery hub';
        if (!f.city.trim()) er.city = 'City / area / LGA is required';
      } else {
        if (!f.city.trim()) er.city = 'City is required';
        if (!f.state.trim()) er.state = 'State is required';
      }
    } else {
      if (!f.city.trim()) er.city = 'City is required';
      if (!f.state.trim()) er.state = 'State is required';
    }
    setErrs(er);
    if (Object.keys(er).length) return;
    setSaving(true);
    try {
      const selectedRsCity = rsCities.find(c => String(c.abbr) === String(f.redstar_city_code));
      const selectedRsTown = rsTowns.find(t => String(t.id) === String(f.redstar_town_id));
      const selectedStation = stations.find(c => String(c.id) === String(f.gig_station_id));
      const resolvedCity = useRedStar
        ? (selectedRsTown?.name || f.city?.trim() || selectedRsCity?.name || 'Lagos')
        : (f.city?.trim() || selectedStation?.name || f.state || 'Lagos');
      const resolvedState = useRedStar
        ? (selectedRsCity?.name || f.state)
        : (useGig ? (selectedStation?.state_name || selectedStation?.name || f.state) : f.state);
      const hasPinnedCoords = f.latitude != null && f.longitude != null && Number.isFinite(Number(f.latitude)) && Number.isFinite(Number(f.longitude));
      const payload = {
        ...f,
        city: resolvedCity,
        state: resolvedState,
        country: 'NG',
        postal_code: f.postal_code?.trim() || null,
        redstar_city_code: useRedStar ? f.redstar_city_code : null,
        redstar_town_id: useRedStar && f.redstar_town_id ? Number(f.redstar_town_id) : null,
        gig_station_id: useGig && f.gig_station_id ? Number(f.gig_station_id) : null,
        gig_service_centre_id: null,
        latitude: useGig && hasPinnedCoords ? Number(f.latitude) : null,
        longitude: useGig && hasPinnedCoords ? Number(f.longitude) : null,
      };
      await onSave(payload);
    } catch (err) {
      setErrs(fieldErrorsFrom(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <form onSubmit={submit}>
      {f.type === 'delivery' && locError && (
        <FormAlert>Delivery locations unavailable: {locError}</FormAlert>
      )}
      <div className="form-grid">
        <FSelect label="Address type" value={f.type === 'billing' ? 'Billing' : 'Delivery'} onChange={v => set('type', v === 'Billing' ? 'billing' : 'delivery')} options={['Delivery', 'Billing']} />
        <FField label="Postal code" value={f.postal_code} onChange={v => set('postal_code', v)} err={errs.postal_code} placeholder="100001" />
        <FField label="Recipient name" value={f.recipient_name} onChange={v => set('recipient_name', v)} err={errs.recipient_name} placeholder="Amina Okafor" />
        <FField label="Phone number" type="tel" value={f.phone} onChange={v => set('phone', v)} err={errs.phone} placeholder="0800 000 0000" />
        {f.type === 'delivery' && carrier === 'gig' && (
          <div className="field addr-suggest-wrap" ref={geoBoxRef}>
            <label>{geoConfigured === false ? 'Pin your delivery location (optional)' : 'Find address or pin location'}</label>
            <div className="addr-suggest-row">
              {geoConfigured !== false && (
                <input
                  className="input"
                  type="text"
                  value={geoQuery}
                  onFocus={() => { if (geoSuggestions.length > 0) setGeoOpen(true); }}
                  onChange={e => setGeoQuery(e.target.value)}
                  placeholder="Search street, estate, or area in Nigeria…"
                  autoComplete="off"
                />
              )}
              <button
                type="button"
                className="btn btn-outline addr-pin-btn"
                onClick={useCurrentLocation}
                disabled={gpsBusy || geoBusy}
              >
                <Icon name="location" size={15} /> {gpsBusy ? 'Locating…' : 'Use my location'}
              </button>
            </div>
            {geoOpen && geoSuggestions.length > 0 && (
              <div className="addr-suggest-list" role="listbox">
                {geoSuggestions.map(s => (
                  <button type="button" key={s.place_id} className="addr-suggest-item" onClick={() => selectSuggestion(s)}>
                    <b>{s.main_text || s.description}</b>
                    {s.secondary_text && <small>{s.secondary_text}</small>}
                  </button>
                ))}
              </div>
            )}
            <div className="addr-pin-row">
              {f.latitude != null && f.longitude != null && Number.isFinite(Number(f.latitude)) && Number.isFinite(Number(f.longitude)) ? (
                <>
                  <span className="addr-pin-chip">
                    <Icon name="check" size={12} stroke={3} /> Location pinned ({Number(f.latitude).toFixed(4)}, {Number(f.longitude).toFixed(4)})
                  </span>
                  <button type="button" className="link-btn" style={{ fontSize: 12 }} onClick={() => { setF(s => ({ ...s, latitude: null, longitude: null })); setGeoMsg(''); }}>
                    Clear pin
                  </button>
                </>
              ) : (
                <small className="muted">We’ll automatically locate your coordinates from the address you enter below.</small>
              )}
            </div>
            {geoMsg && <small className="muted" style={{ display: 'block', marginTop: 4 }}>{geoMsg}</small>}
          </div>
        )}
        <FField label="Address line 1" span="full" value={f.line1} onChange={v => setManual('line1', v)} err={errs.line1} placeholder="14 Admiralty Way, Lekki Phase 1" />
        <FField label="Address line 2 (optional)" span="full" value={f.line2 || ''} onChange={v => set('line2', v)} placeholder="Apartment, suite, etc." />
        {f.type === 'delivery' && rsCities.length > 0 && stations.length > 0 && (
          <FSelect
            span="full"
            label="Delivery carrier"
            value={carrier}
            onChange={setCarrier}
            options={[
              { value: 'redstar', label: 'Red Star Express' },
              { value: 'gig', label: 'GIG Logistics' },
            ]}
          />
        )}
        {f.type === 'delivery' && locLoading ? (
          <>
            <FSelect
              label="State / Delivery hub"
              value=""
              onChange={() => {}}
              disabled
              placeholder="Loading delivery locations…"
              options={[]}
            />
            <FField label="City / Area / LGA" value={f.city} onChange={v => setManual('city', v)} err={errs.city} placeholder="e.g. Lekki, Ikeja, Wuse II" />
          </>
        ) : f.type === 'delivery' && carrier === 'redstar' && rsCities.length > 0 ? (
          <>
            <FSelect
              label="Delivery city"
              value={f.redstar_city_code}
              onChange={onRedStarCityChange}
              disabled={locLoading}
              placeholder={locLoading ? 'Loading cities…' : 'Select delivery city'}
              options={rsCities.map(c => ({ value: String(c.abbr), label: c.name }))}
              err={errs.redstar_city_code}
            />
            <FSelect
              label="Delivery town"
              value={f.redstar_town_id}
              onChange={onRedStarTownChange}
              disabled={!f.redstar_city_code || townsLoading || rsTowns.length === 0}
              placeholder={
                !f.redstar_city_code
                  ? 'Select a city first'
                  : townsLoading
                    ? 'Loading delivery towns…'
                    : 'Select delivery town'
              }
              options={rsTowns.map(t => ({ value: String(t.id), label: t.name }))}
              err={errs.redstar_town_id}
            />
          </>
        ) : f.type === 'delivery' && carrier === 'gig' && stations.length > 0 ? (
          <>
            <FSelect
              label="State / Delivery hub"
              value={f.gig_station_id}
              onChange={onStationChange}
              disabled={locLoading}
              placeholder={locLoading ? 'Loading stations…' : 'Select state / hub'}
              options={stations.map(c => ({ value: String(c.id), label: `${c.name}${c.state_name ? ` (${c.state_name})` : ''}` }))}
              err={errs.gig_station_id}
            />
            <FField
              label="City / Area / LGA"
              value={f.city}
              onChange={v => setManual('city', v)}
              err={errs.city}
              placeholder="e.g. Lekki Phase 1, Ikeja, Wuse II"
            />
          </>
        ) : (
          <>
            <FField label="City" value={f.city} onChange={v => set('city', v)} err={errs.city} placeholder="Lagos" />
            <FSelect label="State" value={f.state} onChange={v => set('state', v)} options={NG_STATES} />
          </>
        )}
        <FField label="Landmark (optional)" span="full" value={f.landmark || ''} onChange={v => set('landmark', v)} placeholder="Near ..." />
      </div>
      <CheckRow checked={!!f.is_default} onChange={v => set('is_default', v)}>Set as default address</CheckRow>
      <div className="modal-foot">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : (f.id ? 'Save changes' : 'Add address')}</button>
      </div>
    </form>
  );
}



/* card brand chip — detects brand from a card object or PAN; reuses .card-chip styles */
export function CardBrandMark({ brand, number }) {
  const b = brand || dataCardBrand(number);
  const cls = b === 'Visa' ? 'visa' : b === 'Mastercard' ? 'mc' : b === 'Verve' ? 'verve' : 'other';
  return <span className={'card-chip ' + cls}>{b}</span>;
}

/* custom styled dropdown (trigger + floating option menu, like the account popover) */
export function Dropdown({ value, options, onChange, icon, getIcon, getMeta, placeholder, width }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = e => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    window.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); window.removeEventListener('keydown', onKey); };
  }, [open]);
  const norm = options.map(o => (typeof o === 'string' ? { value: o, label: o } : o));
  const cur = norm.find(o => o.value === value) || norm[0] || { label: placeholder || '' };
  return (
    <div className={'dd' + (open ? ' open' : '')} ref={ref} style={width ? { width } : null}>
      <button type="button" className="dd-trigger" onClick={() => setOpen(o => !o)} aria-haspopup="listbox" aria-expanded={open}>
        {icon && <Icon name={icon} size={17} className="dd-lead" />}
        <span className="dd-value">{cur.label}</span>
        <Icon name="chevdown" size={16} className="dd-chev" />
      </button>
      {open && (
        <div className="dd-menu" role="listbox">
          {norm.map(o => (
            <button type="button" key={o.value} role="option" aria-selected={o.value === value}
              className={'dd-opt' + (o.value === value ? ' on' : '')}
              onClick={() => { onChange(o.value); setOpen(false); }}>
              {getIcon && <span className="dd-opt-ic"><Icon name={getIcon(o.value)} size={15} /></span>}
              <span className="dd-opt-label">{o.label}</span>
              {getMeta && getMeta(o.value) != null && <span className="dd-opt-meta">{getMeta(o.value)}</span>}
              {o.value === value && <Icon name="check" size={15} stroke={3} className="dd-opt-check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
