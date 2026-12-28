'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/icons/Icon';
import { adminCategoriesApi, commissionRulesApi } from '@/lib/api/endpoints';
import { messageFrom } from '@/lib/api/errors';
import { useAdminToast } from './AdminToastContext';
import { AdmHead, SkeletonRows, Toggle } from './AdminShared';

const CHANNELS = [
  { key: 'affiliate', label: 'Affiliate', icon: 'share', desc: 'Tracked links, promo codes & indirect referral sales.' },
  { key: 'microstore', label: 'MicroStore', icon: 'store', desc: 'Creator-curated storefronts on Limitra.' },
  { key: 'celebrity_store', label: 'Celebrity Store', icon: 'star', desc: 'Celebrity partner storefronts & curated drops.' },
];

const naira = (v) => '₦' + Math.round(Number(v) || 0).toLocaleString('en-NG');

function formatPct(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num) ? String(num) : String(Math.round(num * 100) / 100);
}

function hydrateChannelDraft(channelData) {
  const catMap = {};
  (channelData?.category_rates || []).forEach((row) => {
    catMap[row.category_id] = formatPct(row.rate_percent);
  });

  const tiers = (channelData?.volume_tiers || []).map((t, idx) => ({
    _key: t.id ? `tier-${t.id}` : `tier-new-${idx}-${Date.now()}`,
    name: t.name || '',
    min_monthly_sales_ngn: t.min_monthly_sales_ngn != null ? String(t.min_monthly_sales_ngn) : '',
    rate_percent: t.rate_percent != null ? formatPct(t.rate_percent) : '',
  }));

  return {
    is_active: channelData?.is_active !== false,
    global_rate_percent: formatPct(channelData?.global_rate_percent ?? 0),
    tier_application_mode: channelData?.tier_application_mode === 'retroactive' ? 'retroactive' : 'marginal',
    tier_rate_behavior: channelData?.tier_rate_behavior === 'override' ? 'override' : 'additive',
    category_rates: catMap,
    volume_tiers: tiers,
  };
}

function serializeForCompare(draft, allCatIds) {
  const cats = {};
  allCatIds.forEach((id) => {
    const v = String(draft?.category_rates?.[id] ?? '').trim();
    if (v !== '') cats[id] = Number(v);
  });
  const tiers = (draft?.volume_tiers || []).map((t) => ({
    name: String(t.name || '').trim(),
    min_monthly_sales_ngn: Number(t.min_monthly_sales_ngn || 0),
    rate_percent: Number(t.rate_percent || 0),
  }));
  return JSON.stringify({
    is_active: Boolean(draft?.is_active),
    global_rate_percent: Number(draft?.global_rate_percent || 0),
    tier_application_mode: draft?.tier_application_mode || 'marginal',
    tier_rate_behavior: draft?.tier_rate_behavior || 'additive',
    category_rates: cats,
    volume_tiers: tiers,
  });
}

function computeTierExample(draft) {
  const basePct = Number(draft?.global_rate_percent || 0);
  const tiers = (draft?.volume_tiers || [])
    .map((t) => ({
      name: String(t.name || '').trim() || 'Tier',
      min: Number(t.min_monthly_sales_ngn || 0),
      rate: Number(t.rate_percent || 0),
    }))
    .filter((t) => Number.isFinite(t.min) && t.min > 0 && Number.isFinite(t.rate))
    .sort((a, b) => a.min - b.min);

  if (tiers.length === 0 || !draft?.is_active) return null;

  const first = tiers[0];
  const sampleTotal = first.min + Math.min(first.min * 0.2, 1000000);
  const effectiveTierPct = draft.tier_rate_behavior === 'override' ? first.rate : Math.min(100, basePct + first.rate);
  const belowAmount = first.min;
  const aboveAmount = sampleTotal - first.min;
  const payout = draft.tier_application_mode === 'retroactive'
    ? (sampleTotal * effectiveTierPct) / 100
    : ((belowAmount * basePct) + (aboveAmount * effectiveTierPct)) / 100;

  return {
    first,
    sampleTotal,
    basePct,
    effectiveTierPct,
    belowAmount,
    aboveAmount,
    payout,
  };
}

export function AdminCommissions() {
  const toast = useAdminToast();
  const [activeChannel, setActiveChannel] = useState('affiliate');
  const [serverRules, setServerRules] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [categories, setCategories] = useState([]);
  const [catFilter, setCatFilter] = useState('');
  const [onlyOverrides, setOnlyOverrides] = useState(false);
  const [expanded, setExpanded] = useState({});
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);

  const flatCategories = useMemo(() => {
    const out = [];
    categories.forEach((cat) => {
      out.push(cat);
      (cat.subcategories || []).forEach((sub) => out.push(sub));
    });
    return out;
  }, [categories]);

  const allCatIds = useMemo(() => flatCategories.map((c) => c.id), [flatCategories]);

  const load = useCallback(async () => {
    try {
      const [rulesRes, rawCats] = await Promise.all([
        commissionRulesApi.get(),
        adminCategoriesApi.list().catch(() => []),
      ]);
      const rules = rulesRes?.affiliate ? rulesRes : (rulesRes?.data || rulesRes || {});
      const catList = Array.isArray(rawCats) ? rawCats : rawCats?.items || rawCats?.data || [];
      setServerRules(rules);
      setCategories(catList);
      setDrafts({
        affiliate: hydrateChannelDraft(rules.affiliate),
        microstore: hydrateChannelDraft(rules.microstore),
        celebrity_store: hydrateChannelDraft(rules.celebrity_store),
      });
    } catch (error) {
      toast(messageFrom(error));
    } finally {
      setLoaded(true);
    }
  }, [toast]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const draft = drafts[activeChannel] || hydrateChannelDraft(null);
  const baseline = serverRules?.[activeChannel] ? hydrateChannelDraft(serverRules[activeChannel]) : null;
  const isDirty = useMemo(() => {
    if (!loaded || !baseline) return false;
    return serializeForCompare(draft, allCatIds) !== serializeForCompare(baseline, allCatIds);
  }, [loaded, draft, baseline, allCatIds]);

  const dirtyChannels = useMemo(() => {
    if (!loaded || !serverRules) return {};
    const out = {};
    CHANNELS.forEach(({ key }) => {
      const d = drafts[key];
      const b = serverRules[key] ? hydrateChannelDraft(serverRules[key]) : null;
      if (d && b) {
        out[key] = serializeForCompare(d, allCatIds) !== serializeForCompare(b, allCatIds);
      }
    });
    return out;
  }, [loaded, serverRules, drafts, allCatIds]);

  const updateDraft = (patch) => {
    setDrafts((prev) => ({
      ...prev,
      [activeChannel]: { ...(prev[activeChannel] || hydrateChannelDraft(null)), ...patch },
    }));
  };

  const setCatRate = (catId, val) => {
    setDrafts((prev) => {
      const cur = prev[activeChannel] || hydrateChannelDraft(null);
      return {
        ...prev,
        [activeChannel]: {
          ...cur,
          category_rates: { ...(cur.category_rates || {}), [catId]: val },
        },
      };
    });
  };

  const updateTier = (key, field, value) => {
    const next = (draft.volume_tiers || []).map((t) => (t._key === key ? { ...t, [field]: value } : t));
    updateDraft({ volume_tiers: next });
  };

  const addTier = () => {
    const next = [
      ...(draft.volume_tiers || []),
      {
        _key: `tier-new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: '',
        min_monthly_sales_ngn: '',
        rate_percent: '',
      },
    ];
    updateDraft({ volume_tiers: next });
  };

  const removeTier = (key) => {
    updateDraft({ volume_tiers: (draft.volume_tiers || []).filter((t) => t._key !== key) });
  };

  const resetActive = () => {
    if (!serverRules?.[activeChannel]) return;
    setDrafts((prev) => ({
      ...prev,
      [activeChannel]: hydrateChannelDraft(serverRules[activeChannel]),
    }));
  };

  const overrideCount = useMemo(() => {
    return allCatIds.filter((id) => String(draft.category_rates?.[id] ?? '').trim() !== '').length;
  }, [allCatIds, draft.category_rates]);

  const filteredCategories = useMemo(() => {
    const q = catFilter.trim().toLowerCase();
    return categories.filter((cat) => {
      const catVal = String(draft.category_rates?.[cat.id] ?? '').trim();
      const subs = cat.subcategories || [];
      const anySubOverride = subs.some((s) => String(draft.category_rates?.[s.id] ?? '').trim() !== '');
      if (onlyOverrides && catVal === '' && !anySubOverride) return false;
      if (!q) return true;
      if (cat.name?.toLowerCase().includes(q)) return true;
      return subs.some((s) => s.name?.toLowerCase().includes(q));
    });
  }, [categories, catFilter, onlyOverrides, draft.category_rates]);

  const tierExample = useMemo(() => computeTierExample(draft), [draft]);
  const channelMeta = CHANNELS.find((c) => c.key === activeChannel) || CHANNELS[0];
  const productOverridesCount = Number(serverRules?.[activeChannel]?.product_overrides_count ?? 0);
  const globalPct = Number(draft.global_rate_percent);
  const isCatDirty = (cat) => {
    const cur = String(draft.category_rates?.[cat.id] ?? '').trim();
    const base = String(baseline?.category_rates?.[cat.id] ?? '').trim();
    return cur !== base;
  };

  const save = async () => {
    const globalNum = Number(draft.global_rate_percent);
    if (!Number.isFinite(globalNum) || globalNum < 0 || globalNum > 100) {
      toast('Global commission rate must be between 0% and 100%.');
      return;
    }

    const tiersPayload = [];
    const seenThresholds = new Set();
    for (const tier of draft.volume_tiers || []) {
      const name = String(tier.name || '').trim();
      const threshold = Number(tier.min_monthly_sales_ngn);
      const rate = Number(tier.rate_percent);
      if (!name) {
        toast('Every volume tier needs a name.');
        return;
      }
      if (!Number.isFinite(threshold) || threshold <= 0) {
        toast(`Tier "${name}" needs a monthly sales threshold greater than ₦0.`);
        return;
      }
      if (seenThresholds.has(threshold)) {
        toast(`Duplicate monthly sales threshold: ${naira(threshold)}.`);
        return;
      }
      seenThresholds.add(threshold);
      if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
        toast(`Tier "${name}" rate must be between 0% and 100%.`);
        return;
      }
      tiersPayload.push({
        name,
        min_monthly_sales_ngn: threshold,
        rate_percent: rate,
      });
    }

    const categoryRatesPayload = [];
    for (const id of allCatIds) {
      const raw = String(draft.category_rates?.[id] ?? '').trim();
      const baseRaw = String(baseline?.category_rates?.[id] ?? '').trim();
      if (raw === baseRaw) continue;
      if (raw === '') {
        categoryRatesPayload.push({ category_id: id, rate_percent: null });
        continue;
      }
      const num = Number(raw);
      if (!Number.isFinite(num) || num < 0 || num > 100) {
        toast('Category commission overrides must be between 0% and 100%.');
        return;
      }
      categoryRatesPayload.push({ category_id: id, rate_percent: num });
    }

    setSaving(true);
    try {
      const updated = await commissionRulesApi.updateChannel(activeChannel, {
        is_active: Boolean(draft.is_active),
        global_rate_percent: globalNum,
        tier_application_mode: draft.tier_application_mode,
        tier_rate_behavior: draft.tier_rate_behavior,
        category_rates: categoryRatesPayload,
        volume_tiers: tiersPayload,
      });
      const savedChannel = updated?.channel ? updated : (updated?.data || updated);
      setServerRules((prev) => ({ ...(prev || {}), [activeChannel]: savedChannel }));
      setDrafts((prev) => ({ ...prev, [activeChannel]: hydrateChannelDraft(savedChannel) }));
      toast(`${channelMeta.label} commission rules saved.`);
    } catch (error) {
      toast(messageFrom(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <AdmHead
        title="Commissions"
        sub="Configure global rates, category overrides, and monthly volume tiers separately for Affiliates, MicroStores, and Celebrity Stores."
      >
        {isDirty && (
          <button type="button" className="adm-btn ghost" onClick={resetActive} disabled={saving}>
            <Icon name="refresh" size={14} /> Discard
          </button>
        )}
        <button className="adm-btn primary" onClick={save} disabled={saving || !isDirty}>
          <Icon name="check" size={15} /> {saving ? 'Saving…' : isDirty ? `Save ${channelMeta.label}` : 'All changes saved'}
        </button>
      </AdmHead>

      <div className="adm-filters" style={{ gap: 8, marginBottom: 16 }}>
        {CHANNELS.map((ch) => (
          <button
            key={ch.key}
            type="button"
            className={`adm-chip${activeChannel === ch.key ? ' on' : ''}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '8px 14px' }}
            onClick={() => setActiveChannel(ch.key)}
          >
            <Icon name={ch.icon} size={14} />
            <span>{ch.label}</span>
            {dirtyChannels[ch.key] && <span className="adm-pill warn" style={{ padding: '1px 6px', fontSize: 10 }}>Unsaved</span>}
          </button>
        ))}
      </div>

      {!loaded ? (
        <div className="panel" style={{ padding: 0 }}><SkeletonRows rows={6} /></div>
      ) : (
        <>
          <div className="prc-kpis">
            <div className="prc-kpi accent">
              <div className="prc-kpi-top"><span>Global Base Rate</span><Icon name={channelMeta.icon} size={15} /></div>
              <b>{draft.is_active && Number.isFinite(globalPct) ? `${globalPct}%` : 'Paused'}</b>
              <small>{channelMeta.desc}</small>
            </div>
            <div className="prc-kpi">
              <div className="prc-kpi-top"><span>Category Overrides</span><Icon name="grid" size={15} /></div>
              <b>{overrideCount}</b>
              <small>Across {flatCategories.length} categories &amp; subcategories</small>
            </div>
            <div className="prc-kpi">
              <div className="prc-kpi-top"><span>Volume Tiers</span><Icon name="star" size={15} /></div>
              <b>{(draft.volume_tiers || []).length}</b>
              <small>{draft.tier_application_mode === 'retroactive' ? 'Retroactive (all sales)' : 'Progressive (above cutoff)'}</small>
            </div>
            <div className="prc-kpi">
              <div className="prc-kpi-top"><span>Product Overrides</span><Icon name="tag" size={15} /></div>
              <b>{productOverridesCount}</b>
              <small>Set inside Product Edit drawer</small>
            </div>
          </div>

          <section className="prc-section">
            <div className="prc-sec-head">
              <div className="prc-sec-title">
                <span className="prc-sec-ic"><Icon name="dollar" size={17} /></span>
                <div>
                  <h3>{channelMeta.label} Base Rate &amp; Status</h3>
                  <small>Precedence: Product Override → Subcategory → Category → Global. Past orders stay snapshotted at the rate earned.</small>
                </div>
              </div>
              <div className="row" style={{ gap: 10 }}>
                <span className="muted" style={{ fontSize: 13 }}>{draft.is_active ? 'Channel active' : 'Channel paused'}</span>
                <Toggle checked={Boolean(draft.is_active)} onChange={(v) => updateDraft({ is_active: v })} label={`${channelMeta.label} channel active`} />
              </div>
            </div>

            <div className="prc-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
              <label className="prc-rule">
                <div className="prc-rule-head">
                  <b>Global commission rate</b>
                  <span className="adm-pill muted">Fallback</span>
                </div>
                <div className="prc-input-wrap">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={draft.global_rate_percent}
                    onChange={(e) => updateDraft({ global_rate_percent: e.target.value })}
                  />
                  <span className="prc-unit">%</span>
                </div>
                <p className="prc-rule-desc">Applied when a product has no product, subcategory, or category override.</p>
              </label>

              <label className="prc-rule">
                <div className="prc-rule-head">
                  <b>Tier rate behavior</b>
                  <span className="adm-pill info">{draft.tier_rate_behavior === 'override' ? 'Replace' : 'Add'}</span>
                </div>
                <div className="row" style={{ gap: 8, marginTop: 4 }}>
                  <button
                    type="button"
                    className={`adm-chip${draft.tier_rate_behavior === 'additive' ? ' on' : ''}`}
                    onClick={() => updateDraft({ tier_rate_behavior: 'additive' })}
                  >
                    Add bonus (+X%)
                  </button>
                  <button
                    type="button"
                    className={`adm-chip${draft.tier_rate_behavior === 'override' ? ' on' : ''}`}
                    onClick={() => updateDraft({ tier_rate_behavior: 'override' })}
                  >
                    Set fixed rate (X%)
                  </button>
                </div>
                <p className="prc-rule-desc">
                  {draft.tier_rate_behavior === 'additive'
                    ? 'Adds the tier percentage on top of the item’s base rate (e.g. 5% + 2% = 7%).'
                    : 'Replaces the item’s base rate with the tier rate once reached (e.g. set to 7%).'}
                </p>
              </label>
            </div>
          </section>

          <section className="prc-section">
            <div className="prc-sec-head">
              <div className="prc-sec-title">
                <span className="prc-sec-ic"><Icon name="star" size={17} /></span>
                <div>
                  <h3>Monthly Volume Tiers (NGN · Africa/Lagos)</h3>
                  <small>Increase commission percentage when a partner’s net paid sales in a calendar month pass a threshold.</small>
                </div>
              </div>
              <button type="button" className="adm-btn ghost" onClick={addTier}>
                <Icon name="plus" size={14} /> Add tier
              </button>
            </div>

            <div className="prc-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', marginBottom: 16 }}>
              <button
                type="button"
                className={`prc-rule${draft.tier_application_mode === 'marginal' ? ' dirty' : ''}`}
                style={{ textAlign: 'left', cursor: 'pointer' }}
                onClick={() => updateDraft({ tier_application_mode: 'marginal' })}
              >
                <div className="prc-rule-head">
                  <b>Progressive (above cutoff only)</b>
                  <span className={`adm-pill ${draft.tier_application_mode === 'marginal' ? 'info' : 'muted'}`}>
                    {draft.tier_application_mode === 'marginal' ? 'Selected' : 'Option'}
                  </span>
                </div>
                <p className="prc-rule-desc">
                  Only the sales amount earned <b>above</b> the monthly threshold receives the higher tier rate. Orders that cross the cutoff are split cleanly across brackets.
                </p>
              </button>

              <button
                type="button"
                className={`prc-rule${draft.tier_application_mode === 'retroactive' ? ' dirty' : ''}`}
                style={{ textAlign: 'left', cursor: 'pointer' }}
                onClick={() => updateDraft({ tier_application_mode: 'retroactive' })}
              >
                <div className="prc-rule-head">
                  <b>Retroactive (all sales in month)</b>
                  <span className={`adm-pill ${draft.tier_application_mode === 'retroactive' ? 'info' : 'muted'}`}>
                    {draft.tier_application_mode === 'retroactive' ? 'Selected' : 'Option'}
                  </span>
                </div>
                <p className="prc-rule-desc">
                  Once the threshold is crossed, <b>every eligible sale in that month</b> upgrades to the higher rate via an automatic tier-adjustment credit (and adjusts back if refunds drop total sales below the cutoff).
                </p>
              </button>
            </div>

            {(draft.volume_tiers || []).length === 0 ? (
              <div className="adm-note">
                <Icon name="info" size={14} /> No monthly volume tiers configured for {channelMeta.label}. All sales earn their resolved base rate.
              </div>
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Tier name</th>
                      <th>Monthly sales cutoff (₦)</th>
                      <th>{draft.tier_rate_behavior === 'override' ? 'Set rate to (%)' : 'Bonus rate (+%)'}</th>
                      <th style={{ width: 64 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {(draft.volume_tiers || []).map((tier) => (
                      <tr key={tier._key}>
                        <td>
                          <div className="prc-input-wrap">
                            <input
                              type="text"
                              placeholder="e.g. Gold Volume"
                              value={tier.name}
                              onChange={(e) => updateTier(tier._key, 'name', e.target.value)}
                            />
                          </div>
                        </td>
                        <td>
                          <div className="prc-input-wrap">
                            <input
                              type="number"
                              min="1"
                              step="1000"
                              placeholder="5000000"
                              value={tier.min_monthly_sales_ngn}
                              onChange={(e) => updateTier(tier._key, 'min_monthly_sales_ngn', e.target.value)}
                            />
                            <span className="prc-unit">₦</span>
                          </div>
                        </td>
                        <td>
                          <div className="prc-input-wrap" style={{ maxWidth: 140 }}>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.01"
                              placeholder="2"
                              value={tier.rate_percent}
                              onChange={(e) => updateTier(tier._key, 'rate_percent', e.target.value)}
                            />
                            <span className="prc-unit">%</span>
                          </div>
                        </td>
                        <td>
                          <button type="button" className="adm-btn ghost" title="Remove tier" onClick={() => removeTier(tier._key)}>
                            <Icon name="trash" size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tierExample && (
              <div className="adm-note" style={{ marginTop: 12 }}>
                <Icon name="info" size={14} />
                <span>
                  Example at <b>{naira(tierExample.sampleTotal)}</b> in monthly sales:
                  {' '}
                  {draft.tier_application_mode === 'retroactive'
                    ? `all ${naira(tierExample.sampleTotal)} earns ${formatPct(tierExample.effectiveTierPct)}% = `
                    : `${naira(tierExample.belowAmount)} @ ${formatPct(tierExample.basePct)}% + ${naira(tierExample.aboveAmount)} @ ${formatPct(tierExample.effectiveTierPct)}% = `}
                  <b>{naira(tierExample.payout)}</b>.
                </span>
              </div>
            )}
          </section>

          {categories.length > 0 && (
            <section className="prc-section">
              <div className="prc-sec-head">
                <div className="prc-sec-title">
                  <span className="prc-sec-ic"><Icon name="grid" size={17} /></span>
                  <div>
                    <h3>{channelMeta.label} Category &amp; Subcategory Overrides</h3>
                    <small>Precedence: Product Override → Subcategory → Category → Global ({Number.isFinite(globalPct) ? `${globalPct}%` : '—'}). Leave blank to inherit.</small>
                  </div>
                </div>

                <div className="prc-cat-tools">
                  <button
                    type="button"
                    className="adm-btn ghost"
                    style={{ padding: '7px 12px', fontSize: 12.5 }}
                    onClick={() => {
                      const anyOpen = filteredCategories.some((c) => (c.subcategories || []).length > 0 && expanded[c.id]);
                      if (anyOpen) {
                        setExpanded({});
                      } else {
                        const next = {};
                        filteredCategories.forEach((c) => { if ((c.subcategories || []).length > 0) next[c.id] = true; });
                        setExpanded(next);
                      }
                    }}
                  >
                    {filteredCategories.some((c) => (c.subcategories || []).length > 0 && expanded[c.id]) ? 'Collapse all' : 'Expand all'}
                  </button>
                  <button type="button" className={`adm-chip${!onlyOverrides ? ' on' : ''}`} onClick={() => setOnlyOverrides(false)}>All</button>
                  <button type="button" className={`adm-chip${onlyOverrides ? ' on' : ''}`} onClick={() => setOnlyOverrides(true)}>Overrides ({overrideCount})</button>
                  <div className="adm-mini-search">
                    <Icon name="search" size={14} />
                    <input
                      type="search"
                      value={catFilter}
                      onChange={(e) => setCatFilter(e.target.value)}
                      placeholder="Filter categories…"
                    />
                  </div>
                </div>
              </div>

              <div className="prc-cat-list">
                {filteredCategories.length === 0 ? (
                  <div className="adm-soon"><p>No categories match the current filter.</p></div>
                ) : filteredCategories.map((cat) => {
                  const catVal = String(draft.category_rates?.[cat.id] ?? '').trim();
                  const catDirty = isCatDirty(cat);
                  const subs = cat.subcategories || [];
                  const q = catFilter.trim().toLowerCase();
                  const visibleSubs = subs.filter((s) => {
                    if (onlyOverrides && String(draft.category_rates?.[s.id] ?? '').trim() === '' && catVal === '') return false;
                    if (q && !cat.name?.toLowerCase().includes(q)) return s.name?.toLowerCase().includes(q);
                    return true;
                  });
                  const isOpen = !!expanded[cat.id] || q !== '';

                  return (
                    <div key={cat.id} className="prc-cat-group">
                      <div className={`prc-cat-row${catDirty ? ' dirty' : ''}`}>
                        <div className="prc-cat-left">
                          {subs.length > 0 ? (
                            <button
                              type="button"
                              className="cat-expand"
                              aria-label={isOpen ? 'Collapse subcategories' : 'Expand subcategories'}
                              onClick={() => setExpanded((c) => ({ ...c, [cat.id]: !c[cat.id] }))}
                            >
                              <Icon name={isOpen ? 'chevdown' : 'chevright'} size={15} />
                            </button>
                          ) : <span style={{ width: 26 }} />}

                          <div className="prc-cat-name">
                            <b>{cat.name}</b>
                            {catVal !== '' ? (
                              <span className="adm-pill info">{catVal}% override</span>
                            ) : (
                              <span className="adm-pill muted">Inherits {formatPct(globalPct)}%</span>
                            )}
                            {catDirty && <span className="adm-pill warn">Modified</span>}
                            {subs.length > 0 && <small className="muted">{subs.length} subcategor{subs.length === 1 ? 'y' : 'ies'}</small>}
                          </div>
                        </div>

                        <div className="prc-cat-right">
                          <div className="prc-input-wrap prc-cat-input">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.01"
                              placeholder={formatPct(globalPct)}
                              value={draft.category_rates?.[cat.id] ?? ''}
                              onChange={(e) => setCatRate(cat.id, e.target.value)}
                            />
                            <span className="prc-unit">%</span>
                          </div>
                          {catVal !== '' && (
                            <button type="button" className="adm-btn ghost" onClick={() => setCatRate(cat.id, '')}>Clear</button>
                          )}
                        </div>
                      </div>

                      {isOpen && visibleSubs.length > 0 && (
                        <div className="prc-sub-list">
                          {visibleSubs.map((sub) => {
                            const subVal = String(draft.category_rates?.[sub.id] ?? '').trim();
                            const subDirty = isCatDirty(sub);
                            const inheritedLabel = catVal !== '' ? `Inherits ${catVal}% (category)` : `Inherits ${formatPct(globalPct)}% (global)`;
                            return (
                              <div key={sub.id} className={`prc-sub-row${subDirty ? ' dirty' : ''}`}>
                                <div className="prc-cat-left">
                                  <span className="cat-branch" aria-hidden="true" />
                                  <div className="prc-cat-name">
                                    <span style={{ fontSize: 13.5, fontWeight: 600 }}>{sub.name}</span>
                                    {subVal !== '' ? (
                                      <span className="adm-pill info">{subVal}% override</span>
                                    ) : (
                                      <span className="adm-pill muted">{inheritedLabel}</span>
                                    )}
                                    {subDirty && <span className="adm-pill warn">Modified</span>}
                                  </div>
                                </div>

                                <div className="prc-cat-right">
                                  <div className="prc-input-wrap prc-cat-input">
                                    <input
                                      type="number"
                                      min="0"
                                      max="100"
                                      step="0.01"
                                      placeholder={catVal !== '' ? catVal : formatPct(globalPct)}
                                      value={draft.category_rates?.[sub.id] ?? ''}
                                      onChange={(e) => setCatRate(sub.id, e.target.value)}
                                    />
                                    <span className="prc-unit">%</span>
                                  </div>
                                  {subVal !== '' && (
                                    <button type="button" className="adm-btn ghost" onClick={() => setCatRate(sub.id, '')}>Clear</button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {isDirty && (
            <div className="prc-savebar">
              <div className="prc-savebar-info">
                <span className="adm-pill warn">Unsaved</span>
                <span>Changes to {channelMeta.label} commission rules</span>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <button type="button" className="adm-btn ghost" onClick={resetActive} disabled={saving}>Discard</button>
                <button type="button" className="adm-btn primary" onClick={save} disabled={saving}>
                  <Icon name="check" size={15} /> {saving ? 'Saving…' : `Save ${channelMeta.label}`}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
