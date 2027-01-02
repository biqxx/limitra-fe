'use client';

import { useEffect, useState } from 'react';
import { Icon } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';
import { profileApi } from '@/lib/api/endpoints';
import { fieldErrorsFrom, messageFrom } from '@/lib/api/errors';
import { ApiError } from '@/lib/api/client';

const DISMISS_KEY = 'lim_store_phone_prompt_dismissed';

export function normalizePhone(raw) {
  return String(raw || '').trim().replace(/[\s().-]+/g, '');
}

export function isValidPhone(raw) {
  return /^\+?[0-9]{7,15}$/.test(normalizePhone(raw));
}

export function StoreOwnerPhoneGate() {
  const { user, isAuthenticated, userResolved, hasMicrostore, hasCelebrityStore, refreshUser, toast } = useStore();
  const [dismissed, setDismissed] = useState(false);
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const isStoreOwner = Boolean(
    hasMicrostore
    || hasCelebrityStore
    || user?.linked_roles?.microstore_owner
    || user?.linked_roles?.celebrity_store_owner
  );
  const hasPhone = Boolean(String(user?.phone || user?.profile?.phone || '').trim());

  useEffect(() => {
    if (!isAuthenticated) {
      try { sessionStorage.removeItem(DISMISS_KEY); } catch {}
      setDismissed(false);
      setPhone('');
      setError('');
      return;
    }
    try {
      setDismissed(sessionStorage.getItem(DISMISS_KEY) === '1');
    } catch {}
  }, [isAuthenticated]);

  useEffect(() => {
    const reopen = () => {
      try { sessionStorage.removeItem(DISMISS_KEY); } catch {}
      setDismissed(false);
      setError('');
    };
    window.addEventListener('lim:open-store-phone-prompt', reopen);
    return () => window.removeEventListener('lim:open-store-phone-prompt', reopen);
  }, []);

  if (!userResolved || !isAuthenticated || !isStoreOwner || hasPhone || dismissed) {
    return null;
  }

  const remindLater = () => {
    try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch {}
    setDismissed(true);
  };

  const save = async (event) => {
    event.preventDefault();
    const normalized = normalizePhone(phone);
    if (!isValidPhone(normalized)) {
      setError('Enter a valid phone number (7 to 15 digits, e.g. +2348012345678).');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await profileApi.update({ phone: normalized });
      await refreshUser();
      try { sessionStorage.removeItem(DISMISS_KEY); } catch {}
      toast('Phone number saved');
    } catch (err) {
      const fe = err instanceof ApiError && err.status === 422 ? fieldErrorsFrom(err) : {};
      setError(fe.phone || messageFrom(err, 'Could not save your phone number.'));
    } finally {
      setSaving(false);
    }
  };

  const storeLabel = hasMicrostore && hasCelebrityStore
    ? 'MicroStore & Celebrity Store'
    : hasCelebrityStore
      ? 'Celebrity Store'
      : 'MicroStore';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="store-owner-phone-title"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(10, 15, 30, 0.58)',
        display: 'grid',
        placeItems: 'center',
        padding: 16,
      }}
    >
      <form
        className="card"
        onSubmit={save}
        style={{
          width: '100%',
          maxWidth: 440,
          padding: 26,
          background: 'var(--surface)',
          boxShadow: 'var(--shadow-lg, 0 20px 50px rgba(0,0,0,.22))',
        }}
      >
        <div className="row between" style={{ alignItems: 'flex-start', gap: 12, marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                background: 'var(--primary-soft)',
                color: 'var(--primary)',
                display: 'grid',
                placeItems: 'center',
                flex: 'none',
              }}
            >
              <Icon name="phone" size={19} />
            </span>
            <div>
              <h3 id="store-owner-phone-title" style={{ fontSize: 19, margin: 0 }}>Add your phone number</h3>
              <small className="muted">{storeLabel} partner account</small>
            </div>
          </div>
          <button
            type="button"
            onClick={remindLater}
            aria-label="Remind me later"
            style={{ background: 'none', border: 0, color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5, marginBottom: 16 }}>
          Please add a reachable phone number for your {storeLabel}. We use this for order updates, payout verification, and partner support.
        </p>

        <div className="field">
          <label htmlFor="store-owner-phone-input">Phone number</label>
          <input
            id="store-owner-phone-input"
            className={'input' + (error ? ' err' : '')}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="e.g. +234 801 234 5678"
            value={phone}
            onChange={(e) => { setPhone(e.target.value); if (error) setError(''); }}
            disabled={saving}
            autoFocus
            required
          />
          {error && <span className="err-msg">{error}</span>}
        </div>

        <div style={{ display: 'flex', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
          <button type="submit" className="btn btn-primary" disabled={saving} style={{ flex: 1 }}>
            {saving ? 'Saving…' : 'Save phone number'}
          </button>
          <button type="button" className="btn btn-ghost" disabled={saving} onClick={remindLater}>
            Remind me later
          </button>
        </div>
      </form>
    </div>
  );
}
