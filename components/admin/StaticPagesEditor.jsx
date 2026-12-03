'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { adminContentApi } from '@/lib/api/endpoints';
import { messageFrom } from '@/lib/api/errors';
import { parsePageCopy, POLICY_PAGES, STATIC_COPY_PAGES } from '@/lib/staticPages';
import { useAdminToast } from './AdminToastContext';

const pages = [...POLICY_PAGES, ...STATIC_COPY_PAGES];
const fieldName = (key) => key.replaceAll('.', ' · ').replaceAll('-', ' ');

export function StaticPagesEditor({ canManage }) {
  const [selected, setSelected] = useState(pages[0].id);
  const page = pages.find((item) => item.id === selected);

  return (
    <div className="panel" style={{ padding: 18 }}>
      <label className="adm-field">
        <span>Page</span>
        <select aria-label="Static page" value={selected} onChange={(event) => setSelected(event.target.value)}>
          <optgroup label="Policies">{POLICY_PAGES.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</optgroup>
          <optgroup label="Page copy">{STATIC_COPY_PAGES.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</optgroup>
        </select>
      </label>
      <PageEditor key={page.id} page={page} canManage={canManage} />
    </div>
  );
}

function PageEditor({ page, canManage }) {
  const toast = useAdminToast();
  const [entry, setEntry] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let active = true;
    adminContentApi.list({ slug: page.slug, per_page: 1 }).then(({ items }) => {
      if (!active) return;
      const existing = items.find((item) => item.slug === page.slug) ?? null;
      setEntry(existing);
      setDraft(page.fields
        ? parsePageCopy(page.id, existing)
        : { title: existing?.title ?? page.title, body: existing?.body ?? '' });
    }).catch((reason) => { if (active) setError(messageFrom(reason)); });
    return () => { active = false; };
  }, [page, attempt]);

  async function publish(event) {
    event.preventDefault();
    if (!canManage || saving) return;
    const data = page.fields
      ? { title: page.title, body: JSON.stringify(draft) }
      : { title: draft.title.trim(), body: draft.body.trim() };
    if (!data.title || !data.body) {
      setError('Enter the page title and content.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const payload = { ...data, status: 'published', change_summary: `Published ${page.title}` };
      const saved = entry
        ? await adminContentApi.update(entry.id, payload)
        : await adminContentApi.create({ slug: page.slug, ...payload });
      setEntry(saved);
      toast(`${page.title} published`);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSaving(false);
    }
  }

  if (!draft) {
    return error ? <div role="alert">
      <p>{error}</p>
      <button type="button" className="adm-btn ghost" onClick={() => { setError(''); setAttempt((value) => value + 1); }}>Retry</button>
    </div> : <p role="status">Loading page content…</p>;
  }

  const term = query.trim().toLowerCase();
  const fields = Object.entries(page.fields ?? {}).filter(([key, value]) =>
    !term || `${fieldName(key)} ${value} ${draft[key] ?? ''}`.toLowerCase().includes(term)
  );
  const updateField = (key, value) => setDraft((current) => ({ ...current, [key]: value }));

  return (
    <form onSubmit={publish} style={{ marginTop: 18 }}>
      <div className="row between" style={{ gap: 12 }}>
        <h2>{page.title}</h2>
        {(page.fields || entry?.status === 'published') && <Link href={page.path} target="_blank" rel="noopener">View page</Link>}
      </div>
      {page.fields && (
        <label className="adm-field"><span>Find text</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      )}
      <fieldset disabled={!canManage || saving} style={{ border: 0, padding: 0, margin: '16px 0 0', minWidth: 0 }}>
        {page.fields ? (
          fields.length ? fields.map(([key, value]) => (
            <label className="adm-field" key={key}>
              <span>{fieldName(key)}</span>
              <textarea aria-label={fieldName(key)} rows={value.length > 100 ? 3 : 1} value={draft[key] ?? value} onChange={(event) => updateField(key, event.target.value)} />
            </label>
          )) : <p>No text matches your search.</p>
        ) : (
          <>
            <label className="adm-field"><span>Title</span><input required maxLength={255} value={draft.title} onChange={(event) => updateField('title', event.target.value)} /></label>
            <label className="adm-field"><span>Page content</span><textarea required rows={16} value={draft.body} onChange={(event) => updateField('body', event.target.value)} /></label>
          </>
        )}
        {canManage && <button className="adm-btn primary" type="submit">{saving ? 'Publishing…' : 'Save & Publish'}</button>}
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
