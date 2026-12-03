'use client';
/* Engagement nav group (Spin & Win, Videos) — wired to /admin/reward-campaigns and /admin/videos. */
import { useEffect, useState } from 'react';
import { Icon } from '@/components/icons/Icon';
import { Thumb, REAL_IMG } from '@/components/ui/Shared';
import { useStore } from '@/components/store/StoreProvider';
import { naira, PRODUCTS } from '@/lib/data';
import { Kpi } from '@/components/charts/Charts';
import { adminRewardCampaignsApi, adminVideosApi, adminContentApi } from '@/lib/api/endpoints';
import { messageFrom } from '@/lib/api/errors';
import { VID_POSTER, fmtViews, fmtDuration, normalizeVideo } from '@/components/video/Video';
import { useAdminToast } from './AdminToastContext';
import { AdmHead, Pager, Toggle, AdmSelect } from './AdminShared';

/* ---------- SPIN & WIN ---------- */
export function AdminSpin() {
  const addToast = useAdminToast();
  const PALETTE = ['#0438B6', '#2F4BDB', '#F67208', '#7A5AE0', '#1F8A5B', '#0E9BD6', '#D6247C', '#F5A623', '#E5484D', '#0EA5A5'];
  const [campaignId, setCampaignId] = useState(null);
  const [campaignActive, setCampaignActive] = useState(true);
  const [expiryDays, setExpiryDays] = useState(7);
  const [prizes, setPrizes] = useState([
    { name: '5% OFF', weight: 35, color: '#0438B6' },
    { name: '10% OFF', weight: 25, color: '#2F4BDB' },
    { name: '₦5,000', weight: 15, color: '#F67208' },
    { name: '20% OFF', weight: 8, color: '#7A5AE0' },
    { name: '₦1,000', weight: 10, color: '#1F8A5B' },
    { name: '₦2,500', weight: 5, color: '#0E9BD6' },
    { name: 'Free Shipping', weight: 0, color: '#D6247C' },
    { name: 'Mystery Gift', weight: 2, color: '#F5A623' },
  ]);
  const [stats, setStats] = useState({ spins: 0, coupons: 0, redeemed: 0, revenue: 0 });
  const [saving, setSaving] = useState(false);
  const [swatch, setSwatch] = useState(-1);
  const upd = (i, k, v) => setPrizes(ps => ps.map((p, j) => j === i ? { ...p, [k]: v } : p));
  const total = prizes.reduce((s, p) => s + (Number(p.weight) || 0), 0);
  const t = (m) => addToast(m);

  useEffect(() => {
    let cancelled = false;
    adminRewardCampaignsApi.list({ per_page: 20 })
      .then((res) => {
        if (cancelled) return;
        const list = res?.items ?? res?.data?.items ?? res?.data ?? [];
        const active = Array.isArray(list) ? (list.find((c) => c.is_active) || list[0]) : null;
        if (!active) return;
        setCampaignId(active.id);
        setCampaignActive(active.is_active !== false);
        if (active.expiry_days != null) setExpiryDays(Number(active.expiry_days));
        if (Array.isArray(active.prizes) && active.prizes.length > 0) {
          setPrizes(active.prizes.map((p, idx) => ({
            name: p.name || p.label || `Reward ${idx + 1}`,
            weight: Number(p.weight ?? p.probability ?? 0),
            color: p.color || PALETTE[idx % PALETTE.length],
          })));
        }
        setStats({
          spins: Number(active.spins_count ?? active.total_spins ?? 0),
          coupons: Number(active.coupons_generated ?? active.wins_count ?? 0),
          redeemed: Number(active.coupons_redeemed ?? 0),
          revenue: Number(active.revenue_attributed ?? 0),
        });
      })
      .catch(() => { });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveRewards = async () => {
    setSaving(true);
    try {
      const payload = {
        name: 'Spin & Win',
        is_active: campaignActive,
        expiry_days: Number(expiryDays) || 7,
        prizes: prizes.map((p) => ({ name: p.name, weight: Number(p.weight) || 0, color: p.color })),
      };
      if (campaignId) {
        await adminRewardCampaignsApi.update(campaignId, payload);
      } else {
        const created = await adminRewardCampaignsApi.create(payload);
        setCampaignId(created?.id ?? created?.data?.id ?? null);
      }
      t('Reward configuration saved');
    } catch (err) {
      t(messageFrom(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <AdmHead title="Spin & Win" sub="Signup roulette rewards & probabilities">
        <button className="adm-btn ghost" onClick={() => setPrizes(ps => [...ps, { name: 'New reward', weight: 0, color: PALETTE[ps.length % PALETTE.length] }])}><Icon name="plus" size={15} /> Add reward</button>
      </AdmHead>
      <div className="kpi-grid">
        <Kpi ic="gift" tint="#F67208" label="Total spins" val={String(stats.spins)} delta="" up />
        <Kpi ic="tag" tint="#0438B6" label="Coupons generated" val={String(stats.coupons)} delta="" up />
        <Kpi ic="check" tint="#1F8A5B" label="Coupons redeemed" val={String(stats.redeemed)} delta="" up />
        <Kpi ic="dollar" tint="#7A5AE0" label="Revenue attributed" val={naira(stats.revenue)} delta="" up />
      </div>
      <div className="adm-row c2">
        <div className="panel"><div className="panel-h"><h3>Reward probabilities</h3><span className={'muted' + (total !== 100 ? ' warn-text' : '')} style={{ fontSize: 12.5, fontWeight: 700, color: total !== 100 ? 'var(--gold)' : 'var(--success)' }}>{total}% total</span></div>
          <div className="cfg-grid">{prizes.map((p, i) => (
            <div className="cfg-row" key={i}>
              <div className="cfg-sw-wrap">
                <button className="cfg-sw" style={{ background: p.color }} onClick={() => setSwatch(swatch === i ? -1 : i)} aria-label="Change colour" />
                {swatch === i && (
                  <>
                    <div className="cfg-sw-scrim" onClick={() => setSwatch(-1)} />
                    <div className="cfg-sw-pop">{PALETTE.map(c => <button key={c} className={'cfg-sw-opt' + (p.color === c ? ' on' : '')} style={{ background: c }} onClick={() => { upd(i, 'color', c); setSwatch(-1); }} />)}</div>
                  </>
                )}
              </div>
              <input className="cfg-name" value={p.name} onChange={e => upd(i, 'name', e.target.value)} placeholder="Reward name" />
              <input className="cfg-val" type="number" min="0" value={p.weight} onChange={e => upd(i, 'weight', e.target.value)} />
              <span className="pct-tag">%</span>
              <button className="cfg-del" onClick={() => setPrizes(ps => ps.filter((_, j) => j !== i))} aria-label="Remove reward"><Icon name="trash" size={14} /></button>
            </div>
          ))}</div>
          <button className="adm-btn primary" style={{ marginTop: 14 }} disabled={saving} onClick={saveRewards}>{saving ? 'Saving…' : 'Save rewards'}</button>
        </div>
        <div className="panel"><div className="panel-h"><h3>Settings &amp; Preview</h3></div>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
            <div style={{ position: 'relative', width: 148, height: 148 }}>
              <div
                style={{
                  width: 148,
                  height: 148,
                  borderRadius: '50%',
                  border: '4px solid var(--surface)',
                  boxShadow: 'var(--shadow-sm)',
                  background: total > 0
                    ? `conic-gradient(${prizes.reduce((acc, p) => {
                      const w = Math.max(0, Number(p.weight) || 0);
                      const start = (acc.sum / total) * 360;
                      const end = ((acc.sum + w) / total) * 360;
                      return { sum: acc.sum + w, parts: [...acc.parts, `${p.color || '#0438B6'} ${start}deg ${end}deg`] };
                    }, { sum: 0, parts: [] }).parts.join(', ')})`
                    : 'var(--surface-2)',
                }}
              />
              <div style={{ position: 'absolute', inset: 46, borderRadius: '50%', background: 'var(--surface)', border: '2px solid var(--border)', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 12 }}>
                {prizes.length} slices
              </div>
            </div>
          </div>
          <div className="adm-list">
            <div className="adm-li"><div className="adm-li-main"><b>Wheel enabled</b><small>Show on signup</small></div><Toggle checked={campaignActive} onChange={setCampaignActive} /></div>
            <div className="adm-li"><div className="adm-li-main"><b>Coupon expiry</b><small>Days valid after win</small></div><input type="number" min="1" style={{ width: 70, textAlign: 'center', padding: 7, border: '1.5px solid var(--border)', borderRadius: 8, background: 'var(--surface)' }} value={expiryDays} onChange={e => setExpiryDays(Number(e.target.value) || 7)} /></div>
            <div className="adm-li"><div className="adm-li-main"><b>One spin per account</b><small>Anti-abuse lock</small></div><Toggle defaultOn locked /></div>
          </div>
        </div>
      </div>
    </>
  );
}

/* ---------- VIDEOS ---------- */
export function AdminVideos() {
  const addToast = useAdminToast();
  useStore();
  const [videos, setVideos] = useState([]);
  const [edit, setEdit] = useState(null);
  const [assign, setAssign] = useState(null);
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [pagination, setPagination] = useState(null);
  const [totals, setTotals] = useState({});
  const [revision, setRevision] = useState(0);
  const t = (m) => addToast(m);

  useEffect(() => {
    let active = true;
    adminVideosApi.list({ page, per_page: perPage }).then((res) => {
      if (!active) return;
      if (page > res.pagination.last_page) {
        setPage(res.pagination.last_page);
        return;
      }
      setVideos(res.items.map(normalizeVideo).filter(Boolean));
      setPagination(res.pagination);
      setTotals(res.totals ?? {});
    }).catch((err) => {
      if (active) addToast(messageFrom(err));
    });
    return () => { active = false; };
  }, [addToast, page, perPage, revision]);

  const reloadVideos = () => setRevision((current) => current + 1);

  const uploadMediaFile = async (file, title) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('folder', 'videos');
    if (title) fd.append('title', title);
    const res = await adminContentApi.uploadMedia(fd);
    const rawUrl = res?.url || res?.data?.url || (res?.path ? `/media/${res.path}` : '');
    const cleanUrl = String(rawUrl).replace(/\/storage\//, '/media/');
    if (!cleanUrl) throw new Error('Upload succeeded but no URL was returned.');
    return cleanUrl;
  };

  const saveVideo = async (draft) => {
    if (!draft.title?.trim()) { t('Enter a video title'); return; }
    setSaving(true);
    try {
      let videoUrl = String(draft.url || '').trim();
      if (draft._videoFileObj) {
        videoUrl = await uploadMediaFile(draft._videoFileObj, draft.title);
      }
      if (!videoUrl) {
        t('Upload a video file or enter a video URL');
        setSaving(false);
        return;
      }

      let thumbUrl = String(draft.poster || '').trim();
      if (draft._thumbFileObj) {
        thumbUrl = await uploadMediaFile(draft._thumbFileObj, `${draft.title} Thumbnail`);
      }

      const payload = {
        title: draft.title.trim(),
        description: String(draft.description ?? draft.desc ?? '').trim() || null,
        ...(draft._new || videoUrl !== edit.url ? { url: videoUrl } : {}),
        ...(draft._new || thumbUrl !== edit.poster ? { thumbnail_url: thumbUrl || null } : {}),
        category: draft.cat || 'Demos',
        duration_seconds: Math.max(0, Math.round(Number(draft.duration_seconds) || 0)),
        ...(draft.is_featured && !edit.is_featured ? { is_featured: true } : {}),
        ...(draft._new || draft.status !== edit.status ? { status: draft.status } : {}),
      };
      if (draft._new) await adminVideosApi.create(payload);
      else await adminVideosApi.update(draft.id, payload);
      t(draft._new ? 'Video created' : 'Video updated');
      setEdit(null);
      if (draft._new) setPage(1);
      reloadVideos();
    } catch (err) {
      t(messageFrom(err));
    } finally {
      setSaving(false);
    }
  };

  const updateVisibility = async (video, changes, message) => {
    setSaving(true);
    try {
      const updated = normalizeVideo(await adminVideosApi.update(video.id, changes));
      if (updated) {
        setVideos((items) => items.map((item) => {
          if (item.id === updated.id) return updated;
          return updated.is_featured ? { ...item, is_featured: false } : item;
        }));
      }
      reloadVideos();
      t(message);
    } catch (err) {
      t(messageFrom(err));
    } finally {
      setSaving(false);
    }
  };

  const deleteVideo = async (v) => {
    if (!window.confirm(`Delete "${v.title}"?`)) return;
    try {
      await adminVideosApi.remove(v.id);
      t('Video deleted');
      reloadVideos();
    } catch (err) {
      t(messageFrom(err));
    }
  };

  const saveTags = async (ids) => {
    try {
      await adminVideosApi.update(assign.id, { tagged_product_ids: ids.map(Number).filter(Boolean) });
      t(ids.length + ' product(s) tagged to ' + assign.title);
      setAssign(null);
      reloadVideos();
    } catch (err) {
      t(messageFrom(err));
    }
  };

  return (
    <>
      <AdmHead title="Videos" sub={`${pagination?.total ?? 0} videos · demos, reviews, reels`}>
        <button className="adm-btn primary" onClick={() => setEdit({ _new: true, title: '', description: '', cat: 'Demos', duration_seconds: 0, dur: '0:00', url: '', poster: '', is_featured: false, status: 'published' })}>
          <Icon name="plus" size={15} /> Upload video
        </button>
      </AdmHead>
      <div className="kpi-grid">
        <Kpi ic="eye" tint="#0438B6" label="Total views" val={fmtViews(totals.views ?? 0)} delta="" up />
        <Kpi ic="heart" tint="#E5484D" label="Total likes" val={fmtViews(totals.likes ?? 0)} delta="" up />
        <Kpi ic="share" tint="#F67208" label="Total shares" val={fmtViews(totals.shares ?? 0)} delta="" up />
        <Kpi ic="video" tint="#1F8A5B" label="Published" val={`${totals.published ?? 0} / ${pagination?.total ?? 0}`} delta="" up />
      </div>
      <div className="panel" style={{ padding: 0 }}>
        <div className="adm-table-wrap"><table className="adm-table">
          <thead><tr><th>Video</th><th>Category</th><th>Views</th><th>Shoppable</th><th>Status</th><th></th></tr></thead>
          <tbody>{videos.length === 0 ? (
            <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 28 }}>No videos uploaded yet. Click &ldquo;Upload video&rdquo; to add one.</td></tr>
          ) : videos.map(v => (
            <tr key={v.id}>
              <td>
                <div className="adm-prod">
                  <span className="adm-prod-thumb">
                    {v.poster ? <img src={v.poster} alt="" /> : v.url ? <video src={v.url} muted preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
                  </span>
                  <div>
                    <b>{v.title}</b>
                    <small>{v.dur || fmtDuration(v.duration_seconds)}{v.is_featured ? ' · Main' : ''}</small>
                  </div>
                </div>
              </td>
              <td>{v.cat}</td>
              <td>{fmtViews(v.views)}</td>
              <td>{v.products?.length ? <span className="adm-pill ok">{v.products.length} tagged</span> : <span className="adm-pill muted">None</span>}</td>
              <td>
                <span className={'adm-pill ' + (v.status === 'published' ? 'ok' : 'muted')}>{v.status === 'published' ? 'Live' : 'Draft'}</span>
                {v.is_featured && <span className="adm-pill" style={{ marginLeft: 6, background: 'var(--accent-soft)', color: 'var(--accent)' }}>Main</span>}
              </td>
              <td>
                <div className="adm-rowact">
                  <button
                    aria-label={v.is_featured ? 'Main homepage video' : 'Set main'}
                    title={v.is_featured ? 'Main homepage video' : 'Set as main homepage video'}
                    disabled={saving || v.is_featured}
                    style={v.is_featured ? { color: '#F59E0B', opacity: 1 } : undefined}
                    onClick={() => !v.is_featured && updateVisibility(v, { is_featured: true, status: 'published' }, 'Main video updated')}
                  ><Icon name="star" size={15} fill={v.is_featured ? 'currentColor' : 'none'} /></button>
                  <button
                    aria-label={v.status === 'published' ? 'Unpublish' : 'Publish'}
                    title={v.status === 'published' ? 'Unpublish' : 'Publish'}
                    disabled={saving}
                    onClick={() => v.status === 'published'
                      ? updateVisibility(v, { status: 'draft' }, 'Video unpublished')
                      : updateVisibility(v, { status: 'published' }, 'Video published')}
                  ><Icon name={v.status === 'published' ? 'pause' : 'check'} size={15} /></button>
                  <button title="Edit" onClick={() => setEdit({ ...v })}><Icon name="edit" size={15} /></button>
                  <button title="Assign products" onClick={() => setAssign({ ...v, products: [...(v.products || [])] })}><Icon name="bag" size={15} /></button>
                  <button className="del" title="Delete" onClick={() => deleteVideo(v)}><Icon name="trash" size={15} /></button>
                </div>
              </td>
            </tr>
          ))}</tbody>
        </table><Pager page={page} pages={pagination?.last_page ?? 1} total={pagination?.total ?? 0} perPage={perPage} onPage={setPage} onPerPage={(size) => { setPage(1); setPerPage(size); }} /></div>
      </div>
      {edit && <VideoEditDrawer draft={edit} saving={saving} onClose={() => setEdit(null)} onSave={saveVideo} />}
      {assign && <VideoAssignModal draft={assign} onClose={() => setAssign(null)} onSave={saveTags} />}
    </>
  );
}

/* module-scope, mirrors the legacy `window.ADMIN_VIDEO_CATS` mutable global */
let ADMIN_VIDEO_CATS = ['Demos', 'Unboxing', 'Reviews', 'How-to', 'Lookbook', 'Brand', 'Promo'];

function VideoEditDrawer({ draft, saving, onClose, onSave }) {
  const addToast = useAdminToast();
  const [f, setF] = useState(draft);
  const [, vforce] = useState(0);
  const set = (k, v) => setF(s => ({ ...s, [k]: v }));
  const addVCat = (name) => {
    if (!ADMIN_VIDEO_CATS.includes(name)) ADMIN_VIDEO_CATS.push(name);
    set('cat', name); vforce(n => n + 1);
    addToast('Category “' + name + '” added');
  };
  const onPickVideo = (fl) => {
    if (!fl) return;
    const baseName = fl.name.replace(/\.[^.]+$/, '');
    setF(s => ({ ...s, _videoFile: fl.name, _videoFileObj: fl, title: s.title || baseName }));
    const objUrl = URL.createObjectURL(fl);
    const vid = document.createElement('video');
    vid.preload = 'auto';
    vid.muted = true;
    vid.playsInline = true;
    let captured = false;

    const cleanup = () => URL.revokeObjectURL(objUrl);

    const captureFrame = () => {
      if (captured) return;
      const vw = vid.videoWidth || 0;
      const vh = vid.videoHeight || 0;
      if (!vw || !vh) { cleanup(); return; }
      captured = true;
      const maxW = 960;
      const scale = vw > maxW ? maxW / vw : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vw * scale));
      canvas.height = Math.max(1, Math.round(vh * scale));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          cleanup();
          if (!blob) return;
          const thumbFile = new File([blob], `${baseName || 'video'}-thumb.jpg`, { type: 'image/jpeg' });
          const previewUrl = URL.createObjectURL(blob);
          setF(s => (s._manualThumb
            ? s
            : { ...s, _thumbFile: thumbFile.name, _thumbFileObj: thumbFile, _thumbPreview: previewUrl, _autoThumb: true }
          ));
        }, 'image/jpeg', 0.85);
      } else {
        cleanup();
      }
    };

    vid.onloadedmetadata = () => {
      const secs = Math.round(vid.duration || 0);
      if (secs > 0) setF(s => ({ ...s, duration_seconds: secs, dur: fmtDuration(secs) }));
      const seekTo = vid.duration && Number.isFinite(vid.duration) ? Math.min(1, vid.duration * 0.25) : 0;
      if (seekTo > 0) {
        try { vid.currentTime = seekTo; } catch { captureFrame(); }
      }
    };
    vid.onseeked = captureFrame;
    vid.onloadeddata = () => {
      if (!vid.duration || vid.currentTime === 0) captureFrame();
    };
    vid.onerror = cleanup;
    vid.src = objUrl;
    addToast('Video attached · generating thumbnail…');
  };
  return (
    <div className="role-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }}>
      <div className="role-modal">
        <div className="role-modal-h">
          <div className="row" style={{ gap: 12 }}>
            <span className="kpi-ic" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}><Icon name="video" size={18} /></span>
            <div><h3 style={{ fontSize: 18 }}>{f._new ? 'Upload video' : 'Edit video'}</h3><small className="muted">Video file, thumbnail & visibility</small></div>
          </div>
          <button className="role-modal-x" onClick={onClose} disabled={saving} aria-label="Close"><Icon name="close" size={18} /></button>
        </div>
        <div className="role-modal-b">
          <label className="adm-img-drop" style={{ height: 140 }}>
            {f._videoFile ? (
              <span className="adm-img-empty"><Icon name="check" size={26} stroke={3} /><b>{f._videoFile}</b><small>Ready to upload on save</small></span>
            ) : f.url ? (
              <span className="adm-img-empty"><Icon name="video" size={26} /><b>Video attached</b><small>{f.url}</small></span>
            ) : (
              <span className="adm-img-empty"><Icon name="video" size={26} /><b>Upload video file</b><small>MP4, MOV or WEBM · up to 50MB</small></span>
            )}
            <input type="file" accept="video/mp4,video/quicktime,video/webm" hidden onChange={(e) => { onPickVideo(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          <label className="adm-field"><span>Video URL</span><input value={f.url || ''} onChange={e => set('url', e.target.value)} placeholder="https://... (auto-filled when file is uploaded)" /></label>
          <div className="adm-field-row">
            <label className="adm-field"><span>Thumbnail URL (optional)</span><input value={f.poster || ''} onChange={e => set('poster', e.target.value)} placeholder="https://.../poster.jpg" /></label>
            <label className="adm-field">
              <span>Upload Thumbnail</span>
              <label className="adm-btn ghost" style={{ justifyContent: 'center', cursor: 'pointer', marginTop: 2 }}>
                <Icon name="download" size={14} /> {f._thumbFile ? (f._autoThumb ? `Auto: ${f._thumbFile}` : f._thumbFile) : 'Choose image'}
                <input type="file" accept="image/*" hidden onChange={(e) => { const fl = e.target.files?.[0]; if (fl) setF(s => ({ ...s, _thumbFile: fl.name, _thumbFileObj: fl, _thumbPreview: URL.createObjectURL(fl), _manualThumb: true, _autoThumb: false })); e.target.value = ''; }} />
              </label>
            </label>
          </div>
          {(f._thumbPreview || f.poster) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <img src={f._thumbPreview || f.poster} alt="Thumbnail preview" style={{ width: 72, height: 48, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)' }} />
              <small className="muted">{f._autoThumb ? 'Auto-generated thumbnail from video (will upload on save)' : 'Thumbnail preview'}</small>
            </div>
          )}
          <label className="adm-field"><span>Title</span><input value={f.title} onChange={e => set('title', e.target.value)} placeholder="Video title" /></label>
          <label className="adm-field"><span>Description</span><textarea rows={3} value={f.description ?? f.desc ?? ''} onChange={e => set('description', e.target.value)} placeholder="Short description shown with the video" /></label>
          <div className="adm-field-row">
            <label className="adm-field"><span>Category</span>
              <AdmSelect value={f.cat} options={ADMIN_VIDEO_CATS} onChange={v => set('cat', v)} creatable onCreate={addVCat} />
            </label>
            <label className="adm-field"><span>Duration (seconds)</span><input type="number" min="0" value={f.duration_seconds ?? 0} onChange={e => set('duration_seconds', e.target.value)} /></label>
          </div>
          <div className="adm-li" style={{ padding: '4px 0' }}><div className="adm-li-main"><b>Main homepage video</b><small>Setting a video as main also publishes it</small></div><Toggle label="Main homepage video" checked={f.status === 'published' && Boolean(f.is_featured)} disabled={saving || (draft.is_featured && f.is_featured)} onChange={(main) => setF((current) => ({ ...current, is_featured: main, status: main ? 'published' : current.status }))} /></div>
          <div className="adm-li" style={{ padding: '4px 0' }}><div className="adm-li-main"><b>Published</b><small>Visible on storefront</small></div><Toggle label="Published" checked={f.status === 'published'} disabled={saving} onChange={(published) => setF((current) => ({ ...current, status: published ? 'published' : 'draft', is_featured: published && current.is_featured }))} /></div>
        </div>
        <div className="role-modal-f">
          <button className="adm-btn ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="adm-btn primary" onClick={() => onSave(f)} disabled={saving}>{saving ? 'Saving…' : f._new ? 'Upload & Save' : 'Save changes'}</button>
        </div>
      </div>
    </div>
  );
}

function VideoAssignModal({ draft, onClose, onSave }) {
  const [sel, setSel] = useState(draft.products || []);
  const [q, setQ] = useState('');
  const list = PRODUCTS.filter(p => !q || p.name.toLowerCase().includes(q.toLowerCase())).slice(0, 30);
  const toggle = (id) => setSel(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  return (
    <>
      <div className="adm-drawer-scrim" onClick={onClose} />
      <div className="adm-modal" role="dialog" aria-label="Assign products">
        <div className="adm-drawer-h"><h3>Tag products · {draft.title}</h3><button className="adm-icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button></div>
        <div className="adm-drawer-body" style={{ paddingTop: 14 }}>
          <div className="adm-mini-search" style={{ marginBottom: 12 }}><Icon name="search" size={16} className="muted" /><input placeholder="Search products to tag…" value={q} onChange={e => setQ(e.target.value)} /></div>
          <div className="adm-assign-list">
            {list.map(p => (
              <button key={p.id} className={'adm-assign-row' + (sel.includes(p.id) ? ' on' : '')} onClick={() => toggle(p.id)}>
                <span className="adm-prod-thumb"><Thumb product={p} src={REAL_IMG[p.id]} /></span>
                <div className="adm-assign-info"><b>{p.name.split(',')[0]}</b><small>{naira(p.price)}</small></div>
                <span className="adm-assign-check">{sel.includes(p.id) && <Icon name="check" size={14} stroke={3} />}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="adm-drawer-f"><span className="muted" style={{ flex: 1, fontSize: 13, fontFamily: 'var(--font-display)', fontWeight: 600 }}>{sel.length} selected</span><button className="adm-btn ghost" onClick={onClose}>Cancel</button><button className="adm-btn primary" onClick={() => onSave(sel)}>Save tags</button></div>
      </div>
    </>
  );
}

// AdminElo moved to its own file (components/admin/AdminElo.jsx) — it needs
// real API wiring (conversations/knowledge base/settings) substantial enough
// to no longer fit this shared-mock-sections file.
