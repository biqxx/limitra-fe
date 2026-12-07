'use client';
/* LIMITRA shared Modal, AddressForm, CardForm, Dropdown — ported from legacy/forms.jsx.
   Field (originally in legacy/pages-cart.jsx, reused by pages-account.jsx) lives here too. */
import { useState, useEffect, useRef } from 'react';
import { Icon } from '@/components/icons/Icon';
import { cardBrand as dataCardBrand } from '@/lib/data';
import { gigApi } from '@/lib/api/endpoints';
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
    landmark: '', state: 'Lagos', postal_code: '', gig_station_id: '', gig_service_centre_id: '', latitude: null, longitude: null, is_default: false,
    ...(initial || {}),
    gig_station_id: initial?.gig_station_id ? String(initial.gig_station_id) : '',
    gig_service_centre_id: initial?.gig_service_centre_id ? String(initial.gig_service_centre_id) : '',
  }));
  const [errs, setErrs] = useState({});
  const [saving, setSaving] = useState(false);
  const [stations, setStations] = useState([]);
  const [centres, setCentres] = useState([]);
  const [locLoading, setLocLoading] = useState(false);
  const [centresLoading, setCentresLoading] = useState(false);
  const [locError, setLocError] = useState('');
  const set = (k, v) => setF(s => ({ ...s, [k]: v }));

  useEffect(() => {
    if (f.type !== 'delivery') return;
    let cancelled = false;
    setLocLoading(true);
    setLocError('');
    gigApi.stations()
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res) ? res : (res?.data || []);
        setStations(list.filter(c => c?.id != null && c?.name));
      })
      .catch((err) => {
        if (!cancelled) setLocError(messageFrom(err, 'Unable to load GIG Logistics stations.'));
      })
      .finally(() => {
        if (!cancelled) setLocLoading(false);
      });
    return () => { cancelled = true; };
  }, [f.type]);

  useEffect(() => {
    if (f.type !== 'delivery' || !f.gig_station_id) {
      setCentres([]);
      setCentresLoading(false);
      return;
    }
    let cancelled = false;
    setCentresLoading(true);
    gigApi.serviceCentres(f.gig_station_id)
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res) ? res : (res?.data || []);
        setCentres(list.filter(t => t?.id != null && t?.name));
      })
      .catch((err) => {
        if (!cancelled) setLocError(messageFrom(err, 'Unable to load GIG Logistics service centres.'));
      })
      .finally(() => {
        if (!cancelled) setCentresLoading(false);
      });
    return () => { cancelled = true; };
  }, [f.type, f.gig_station_id]);

  const onStationChange = (stationId) => {
    const selectedStation = stations.find(c => String(c.id) === String(stationId));
    setF(s => ({
      ...s,
      gig_station_id: stationId,
      gig_service_centre_id: '',
      latitude: null,
      longitude: null,
      state: selectedStation?.state_name || selectedStation?.name || s.state,
      city: selectedStation?.name || s.city,
    }));
  };

  const onCentreChange = (centreId) => {
    const selectedCentre = centres.find(t => String(t.id) === String(centreId));
    setF(s => ({
      ...s,
      gig_service_centre_id: centreId,
      latitude: selectedCentre?.latitude ?? s.latitude,
      longitude: selectedCentre?.longitude ?? s.longitude,
      city: selectedCentre?.name || s.city,
    }));
  };

  const submit = async e => {
    e.preventDefault();
    const er = {};
    if (!f.recipient_name.trim()) er.recipient_name = 'Recipient name is required';
    if (!f.phone.trim()) er.phone = 'Phone number is required';
    if (!f.line1.trim()) er.line1 = 'Street address is required';
    if (f.type === 'delivery') {
      if (!f.gig_station_id && stations.length > 0) er.gig_station_id = 'GIG Logistics station is required';
      if (stations.length === 0) {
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
      const selectedStation = stations.find(c => String(c.id) === String(f.gig_station_id));
      const selectedCentre = centres.find(t => String(t.id) === String(f.gig_service_centre_id));
      const resolvedCity = f.city?.trim() || selectedCentre?.name || selectedStation?.name || f.state || 'Lagos';
      const payload = {
        ...f,
        city: resolvedCity,
        country: 'NG',
        postal_code: f.postal_code?.trim() || null,
        gig_station_id: f.type === 'delivery' && f.gig_station_id ? Number(f.gig_station_id) : null,
        gig_service_centre_id: f.type === 'delivery' && f.gig_service_centre_id ? Number(f.gig_service_centre_id) : null,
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
        <FormAlert>GIG Logistics locations unavailable: {locError}</FormAlert>
      )}
      <div className="form-grid">
        <FSelect label="Address type" value={f.type === 'billing' ? 'Billing' : 'Delivery'} onChange={v => set('type', v === 'Billing' ? 'billing' : 'delivery')} options={['Delivery', 'Billing']} />
        <FField label="Postal code" value={f.postal_code} onChange={v => set('postal_code', v)} err={errs.postal_code} placeholder="100001" />
        <FField label="Recipient name" value={f.recipient_name} onChange={v => set('recipient_name', v)} err={errs.recipient_name} placeholder="Amina Okafor" />
        <FField label="Phone number" type="tel" value={f.phone} onChange={v => set('phone', v)} err={errs.phone} placeholder="0800 000 0000" />
        <FField label="Address line 1" span="full" value={f.line1} onChange={v => set('line1', v)} err={errs.line1} placeholder="14 Admiralty Way, Lekki Phase 1" />
        <FField label="Address line 2 (optional)" span="full" value={f.line2 || ''} onChange={v => set('line2', v)} placeholder="Apartment, suite, etc." />
        {f.type === 'delivery' && (stations.length > 0 || locLoading) ? (
          <>
            <FSelect
              label="GIG Logistics station"
              value={f.gig_station_id}
              onChange={onStationChange}
              disabled={locLoading}
              placeholder={locLoading ? 'Loading stations…' : 'Select GIG station'}
              options={stations.map(c => ({ value: String(c.id), label: `${c.name}${c.state_name ? ` (${c.state_name})` : ''}` }))}
              err={errs.gig_station_id}
            />
            <FSelect
              label="Nearest GIG service centre"
              value={f.gig_service_centre_id}
              onChange={onCentreChange}
              disabled={!f.gig_station_id || centresLoading || centres.length === 0}
              placeholder={
                !f.gig_station_id
                  ? 'Select a station first'
                  : centresLoading
                    ? 'Loading service centres…'
                    : centres.length === 0
                      ? 'No service centres (doorstep delivery available)'
                      : 'Select nearest service centre'
              }
              options={centres.map(t => ({ value: String(t.id), label: t.name }))}
              err={errs.gig_service_centre_id}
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
