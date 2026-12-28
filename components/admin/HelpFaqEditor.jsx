'use client';

import { useEffect, useState } from 'react';
import { adminContentApi } from '@/lib/api/endpoints';
import { messageFrom } from '@/lib/api/errors';
import { HELP_FAQ_SLUG, parseHelpFaq } from '@/lib/helpFaq';
import { useAdminToast } from './AdminToastContext';

export function HelpFaqEditor({ canManage }) {
  const addToast = useAdminToast();
  const [entry, setEntry] = useState(null);
  const [items, setItems] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    adminContentApi.list({ slug: HELP_FAQ_SLUG, per_page: 1 }).then(({ items: entries }) => {
      if (!active) return;
      const faq = entries.find((item) => item.slug === HELP_FAQ_SLUG);
      setEntry(faq ?? null);
      setItems(parseHelpFaq(faq));
    }).catch((error) => {
      if (active) setLoadError(messageFrom(error));
    });
    return () => { active = false; };
  }, [loadAttempt]);

  async function publish(event) {
    event.preventDefault();
    const questions = items.map((item) => item.map((part) => part.trim()));
    if (questions.some(([question, answer]) => !question || !answer)) {
      addToast('Every FAQ needs a question and an answer.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: 'Help Center FAQ',
        slug: HELP_FAQ_SLUG,
        body: JSON.stringify(questions),
        status: 'published',
        change_summary: 'Updated Help Center FAQ',
      };
      const saved = entry
        ? await adminContentApi.update(entry.id, payload)
        : await adminContentApi.create(payload);
      setEntry(saved);
      setItems(questions);
      addToast('FAQ published');
    } catch (error) {
      addToast(messageFrom(error));
    } finally {
      setSaving(false);
    }
  }

  function edit(index, field, value) {
    setItems((current) => current.map((item, row) =>
      row === index ? item.map((text, column) => column === field ? value : text) : item
    ));
  }

  if (loadError) {
    return <div className="panel" style={{ padding: 18 }}>
      <p role="alert">{loadError}</p>
      <button className="adm-btn ghost" onClick={() => { setLoadError(''); setLoadAttempt((attempt) => attempt + 1); }}>Retry</button>
    </div>;
  }
  if (!items) return <p role="status">Loading FAQ…</p>;

  return (
    <form className="panel" style={{ padding: 18 }} onSubmit={publish}>
      <h2>Help Center FAQ</h2>
      <fieldset disabled={!canManage || saving} style={{ border: 0, padding: 0, margin: '16px 0 0', minWidth: 0 }}>
        {items.map(([question, answer], index) => (
          <div key={index} style={{ display: 'grid', gap: 8, marginBottom: 20 }}>
            <label className="adm-field"><span>Question {index + 1}</span><input required value={question} onChange={(event) => edit(index, 0, event.target.value)} /></label>
            <label className="adm-field"><span>Answer {index + 1}</span><textarea required rows={3} value={answer} onChange={(event) => edit(index, 1, event.target.value)} /></label>
            {canManage && <button type="button" className="adm-btn ghost" aria-label={`Remove question ${index + 1}`} onClick={() => setItems((current) => current.filter((_, row) => row !== index))} style={{ justifySelf: 'start' }}>Remove</button>}
          </div>
        ))}
        {canManage && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="adm-btn ghost" onClick={() => setItems((current) => [...current, ['', '']])}>Add question</button>
            <button type="submit" className="adm-btn primary">{saving ? 'Publishing…' : 'Save & Publish FAQ'}</button>
          </div>
        )}
      </fieldset>
    </form>
  );
}
