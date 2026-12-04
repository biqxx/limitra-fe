'use client';

import { useId, useState } from 'react';
import { messageFrom } from '@/lib/api/errors';

export const emptyStoreApplication = {
  socialHandles: [{ platform: '', handle: '' }],
  estimatedFollowers: '',
};

export function storeAudiencePayload(form) {
  return {
    social_handles: form.socialHandles.map(({ platform, handle }) => ({
      platform: platform.trim(), handle: handle.trim(),
    })),
    estimated_followers: Number(form.estimatedFollowers),
  };
}

export function StoreApplicationResubmission({ store, api, onSubmitted }) {
  const [form, setForm] = useState(() => ({
    socialHandles: store.social_handles?.length ? store.social_handles : emptyStoreApplication.socialHandles,
    estimatedFollowers: store.estimated_followers == null ? '' : String(store.estimated_followers),
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const updated = await api.resubmitApplication(storeAudiencePayload(form));
      await onSubmitted(updated);
    } catch (failure) {
      setError(messageFrom(failure, 'Could not resubmit your application.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="panel" onSubmit={submit}>
      <h3>Resubmit your store application</h3>
      {store.moderation_notes && <p className="muted">{store.moderation_notes}</p>}
      <StoreAudienceFields form={form} onChange={(key, value) => setForm((current) => ({ ...current, [key]: value }))} />
      {error && <p role="alert" className="err-msg">{error}</p>}
      <button type="submit" className="btn btn-primary" disabled={busy} style={{ marginTop: 14 }}>
        {busy ? 'Submitting…' : 'Resubmit for review'}
      </button>
    </form>
  );
}

export function StoreAudienceFields({ form, onChange }) {
  const id = useId();
  const handles = form.socialHandles;
  const update = (index, field, value) => {
    onChange('socialHandles', handles.map((entry, i) => i === index ? { ...entry, [field]: value } : entry));
  };

  return (
    <fieldset style={{ gridColumn: '1 / -1', minWidth: 0, border: 0, padding: 0, margin: 0 }}>
      <legend style={{ fontWeight: 700 }}>Social media profiles</legend>
      <p className="muted" style={{ margin: '4px 0 12px' }}>Add at least one profile for the admin to review.</p>
      {handles.map((entry, index) => (
        <div className="form-grid" key={index} style={{ marginBottom: 14 }}>
          <div className="field">
            <label htmlFor={id + '-platform-' + index}>Platform</label>
            <input id={id + '-platform-' + index} className="input" value={entry.platform} placeholder="Instagram" required pattern=".*\S.*" maxLength={40} onChange={(event) => update(index, 'platform', event.target.value)} />
          </div>
          <div className="field">
            <label htmlFor={id + '-handle-' + index}>Handle or profile link</label>
            <input id={id + '-handle-' + index} className="input" value={entry.handle} placeholder="@yourhandle" required pattern=".*\S.*" maxLength={255} onChange={(event) => update(index, 'handle', event.target.value)} />
          </div>
          {handles.length > 1 && (
            <button type="button" className="link-btn" style={{ justifySelf: 'start' }} onClick={() => onChange('socialHandles', handles.filter((_, i) => i !== index))}>
              Remove profile {index + 1}
            </button>
          )}
        </div>
      ))}
      {handles.length < 20 && (
        <button type="button" className="btn btn-ghost" onClick={() => onChange('socialHandles', [...handles, { platform: '', handle: '' }])}>
          Add another profile
        </button>
      )}
      <div className="field" style={{ marginTop: 14 }}>
        <label htmlFor={id + '-followers'}>Total estimated followers across these profiles</label>
        <input id={id + '-followers'} className="input" type="number" inputMode="numeric" min={0} max={2147483647} step={1} placeholder="e.g. 25000" required value={form.estimatedFollowers} onChange={(event) => onChange('estimatedFollowers', event.target.value)} />
      </div>
    </fieldset>
  );
}
