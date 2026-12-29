'use client';
/* System nav group (Content/CMS, Roles & Access, Reports) — ported verbatim from
   legacy/admin-sections.jsx. `window.admToast` calls replaced with `useAdminToast()`. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HelpFaqEditor } from './HelpFaqEditor';
import { StaticPagesEditor } from './StaticPagesEditor';
import { downloadBlob } from '@/lib/download';
import { Icon } from '@/components/icons/Icon';
import { adminRolesApi, adminUsersApi, adminContentApi, adminReportsApi } from '@/lib/api/endpoints';
import { DEFAULT_HERO_SLIDES, DEFAULT_HOME_CARDS, DEFAULT_AUTH_MODAL, HERO_CONTENT_SLUG, HOME_CARDS_CONTENT_SLUG, AUTH_MODAL_CONTENT_SLUG, isVideoSlide, normalizeHeroSlide, parseHeroSlides, parseHomeCards, parseAuthModal } from '@/lib/heroSlides';
import { messageFrom } from '@/lib/api/errors';
import { useStore } from '@/components/store/StoreProvider';
import { hasPermission } from '@/lib/auth/permissions';
import { useAdminToast } from './AdminToastContext';
import { AdmHead, Pager, usePager } from './AdminShared';

const asList = res => (Array.isArray(res) ? res : res?.items || res?.data || []);

/* ---------- CMS (Content, Blog, Media, Newsletter) ---------- */
export function AdminCMS() {
  const { user } = useStore();
  const canManageCms = hasPermission(user, 'cms.manage');
  const canReadCms = hasPermission(user, 'cms.read') || canManageCms;
  const canReadMedia = hasPermission(user, 'media.read') || hasPermission(user, 'media.manage');
  const canManageMedia = hasPermission(user, 'media.manage');

  const addToast = useAdminToast();
  const [tab, setTab] = useState(canReadCms ? 'hero' : 'media');
  const [entries, setEntries] = useState([]);
  const [posts, setPosts] = useState([]);
  const [media, setMedia] = useState([]);
  const [subscribers, setSubscribers] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [revisions, setRevisions] = useState(null);
  const [heroSlides, setHeroSlides] = useState(DEFAULT_HERO_SLIDES);
  const [heroEntryId, setHeroEntryId] = useState(null);
  const [heroSaving, setHeroSaving] = useState(false);
  const [uploadingSlideIdx, setUploadingSlideIdx] = useState(null);
  const [homeCards, setHomeCards] = useState(DEFAULT_HOME_CARDS);
  const [homeCardsEntryId, setHomeCardsEntryId] = useState(null);
  const [homeCardsSaving, setHomeCardsSaving] = useState(false);
  const [uploadingCardKey, setUploadingCardKey] = useState(null);
  const [authModal, setAuthModal] = useState(DEFAULT_AUTH_MODAL);
  const [authModalEntryId, setAuthModalEntryId] = useState(null);
  const [authModalSaving, setAuthModalSaving] = useState(false);
  const [uploadingAuthImg, setUploadingAuthImg] = useState(false);

  const openRevisions = async (kind, item) => {
    try {
      const res = kind === 'blog'
        ? await adminContentApi.blogRevisions(item.id)
        : await adminContentApi.contentRevisions(item.id);
      setRevisions({ kind, item, list: asList(res) });
    } catch (e) {
      addToast(messageFrom(e));
    }
  };

  const restoreRevision = async (revId) => {
    if (!revisions) return;
    try {
      if (revisions.kind === 'blog') await adminContentApi.restoreBlogRevision(revisions.item.id, revId);
      else await adminContentApi.restoreContentRevision(revisions.item.id, revId);
      addToast('Revision restored');
      setRevisions(null);
      await load();
    } catch (e) {
      addToast(messageFrom(e));
    }
  };

  const loadedGroupsRef = useRef(new Set());

  const loadGroup = useCallback(async (group, { force = false } = {}) => {
    if (!force && loadedGroupsRef.current.has(group)) return;
    if (group === 'content' && canReadCms) {
      const cRes = await adminContentApi.list({ per_page: 50 }).catch(() => []);
      const list = asList(cRes);
      setEntries(list);
      const heroEntry = list.find(e => e.slug === HERO_CONTENT_SLUG || e.key === HERO_CONTENT_SLUG);
      if (heroEntry) {
        setHeroEntryId(heroEntry.id);
        setHeroSlides(parseHeroSlides(heroEntry));
      }
      const cardsEntry = list.find(e => e.slug === HOME_CARDS_CONTENT_SLUG || e.key === HOME_CARDS_CONTENT_SLUG);
      if (cardsEntry) {
        setHomeCardsEntryId(cardsEntry.id);
        setHomeCards(parseHomeCards(cardsEntry));
      }
      const authEntry = list.find(e => e.slug === AUTH_MODAL_CONTENT_SLUG || e.key === AUTH_MODAL_CONTENT_SLUG);
      if (authEntry) {
        setAuthModalEntryId(authEntry.id);
        setAuthModal(parseAuthModal(authEntry));
      }
      loadedGroupsRef.current.add('content');
    } else if (group === 'blog' && canReadCms) {
      const bRes = await adminContentApi.blogPosts({ per_page: 30 }).catch(() => []);
      setPosts(asList(bRes));
      loadedGroupsRef.current.add('blog');
    } else if (group === 'media' && canReadMedia) {
      const mRes = await adminContentApi.media({ per_page: 30 }).catch(() => []);
      setMedia(asList(mRes));
      loadedGroupsRef.current.add('media');
    } else if (group === 'newsletter' && canReadCms) {
      const nRes = await adminContentApi.newsletter({ per_page: 30 }).catch(() => []);
      setSubscribers(asList(nRes));
      loadedGroupsRef.current.add('newsletter');
    }
    setLoaded(true);
  }, [canReadCms, canReadMedia]);

  const groupForTab = (t) => (t === 'blog' || t === 'media' || t === 'newsletter' ? t : 'content');

  const load = useCallback(async () => {
    const grp = groupForTab(tab);
    loadedGroupsRef.current.delete(grp);
    await loadGroup(grp, { force: true });
  }, [loadGroup, tab]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadGroup(groupForTab(tab)); }, [tab, loadGroup]);

  const activeList = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const raw = tab === 'content' ? entries : tab === 'blog' ? posts : tab === 'media' ? media : subscribers;
    if (!needle) return raw;
    return raw.filter(it => JSON.stringify(it).toLowerCase().includes(needle));
  }, [entries, media, posts, q, subscribers, tab]);

  const { shown, pagerProps } = usePager(activeList, tab + q + activeList.length);

  const saveDraft = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      if (draft.kind === 'content') {
        const body = { slug: draft.key.trim() || undefined, title: draft.title.trim(), type: draft.type || 'page', body: draft.body };
        if (draft.id) await adminContentApi.update(draft.id, body);
        else await adminContentApi.create(body);
        addToast(draft.id ? 'Content updated' : 'Content created');
      } else if (draft.kind === 'blog') {
        const body = { title: draft.title.trim(), slug: draft.slug?.trim() || undefined, excerpt: draft.excerpt || undefined, content: draft.body };
        if (draft.id) await adminContentApi.updateBlogPost(draft.id, body);
        else await adminContentApi.createBlogPost(body);
        addToast(draft.id ? 'Blog post updated' : 'Blog post created');
      }
      setDraft(null);
      await load();
    } catch (err) {
      addToast(messageFrom(err));
    } finally {
      setSaving(false);
    }
  };

  const updateHeroSlide = (idx, patch) => {
    setHeroSlides(prev => prev.map((s, i) => (i === idx ? normalizeHeroSlide({ ...s, ...patch }) : s)));
  };

  const moveHeroSlide = (idx, dir) => {
    const nextIdx = idx + dir;
    setHeroSlides(prev => {
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  };

  const saveHeroSlides = async (slidesToSave = heroSlides) => {
    setHeroSaving(true);
    try {
      const payload = {
        title: 'Homepage Hero Carousel',
        slug: HERO_CONTENT_SLUG,
        status: 'published',
        body: JSON.stringify(slidesToSave),
        change_summary: 'Updated homepage hero slides',
      };
      let id = heroEntryId;
      if (id) {
        await adminContentApi.update(id, payload);
      } else {
        const created = await adminContentApi.create(payload);
        id = created?.id ?? created?.data?.id ?? null;
        if (id) setHeroEntryId(id);
      }
      if (id) await adminContentApi.publish(id).catch(() => {});
      addToast('Hero section saved & published');
      await load();
    } catch (e) {
      addToast(messageFrom(e));
    } finally {
      setHeroSaving(false);
    }
  };

  const uploadHeroMedia = async (idx, file) => {
    if (!file) return;
    setUploadingSlideIdx(idx);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', 'hero');
      fd.append('title', `Hero Slide ${idx + 1}`);
      const res = await adminContentApi.uploadMedia(fd);
      const rawUrl = res?.url || res?.data?.url || (res?.path ? `/media/${res.path}` : '');
      const uploadedUrl = rawUrl.replace(/\/storage\//, '/media/');
      if (!uploadedUrl) throw new Error('Upload succeeded but no URL was returned.');
      const isVid = /^video\//i.test(file.type) || /\.(mp4|webm|mov)$/i.test(file.name);
      const patch = isVid ? { mediaType: 'video', video: uploadedUrl } : { mediaType: 'image', img: uploadedUrl };
      const nextSlides = heroSlides.map((s, i) => (i === idx ? normalizeHeroSlide({ ...s, ...patch }) : s));
      setHeroSlides(nextSlides);
      if (canManageCms) {
        await saveHeroSlides(nextSlides);
      } else {
        addToast(isVid ? 'Video uploaded' : 'Image uploaded');
        await load();
      }
    } catch (e) {
      addToast(messageFrom(e));
    } finally {
      setUploadingSlideIdx(null);
    }
  };

  const updateHomeCard = (key, patch) => {
    setHomeCards(prev => ({ ...prev, [key]: { ...(prev[key] || DEFAULT_HOME_CARDS[key]), ...patch } }));
  };

  const saveHomeCards = async (cardsToSave = homeCards) => {
    setHomeCardsSaving(true);
    try {
      const payload = {
        title: 'Homepage Feature Cards',
        slug: HOME_CARDS_CONTENT_SLUG,
        status: 'published',
        body: JSON.stringify(cardsToSave),
        change_summary: 'Updated homepage feature cards',
      };
      let id = homeCardsEntryId;
      if (id) {
        await adminContentApi.update(id, payload);
      } else {
        const created = await adminContentApi.create(payload);
        id = created?.id ?? created?.data?.id ?? null;
        if (id) setHomeCardsEntryId(id);
      }
      if (id) await adminContentApi.publish(id).catch(() => {});
      addToast('Home cards saved & published');
      await load();
    } catch (e) {
      addToast(messageFrom(e));
    } finally {
      setHomeCardsSaving(false);
    }
  };

  const uploadHomeCardImage = async (key, file) => {
    if (!file) return;
    setUploadingCardKey(key);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', 'home-cards');
      fd.append('title', `Home Card ${key}`);
      const res = await adminContentApi.uploadMedia(fd);
      const rawUrl = res?.url || res?.data?.url || (res?.path ? `/media/${res.path}` : '');
      const uploadedUrl = rawUrl.replace(/\/storage\//, '/media/');
      if (!uploadedUrl) throw new Error('Upload succeeded but no URL was returned.');
      const nextCards = { ...homeCards, [key]: { ...(homeCards[key] || DEFAULT_HOME_CARDS[key]), img: uploadedUrl } };
      setHomeCards(nextCards);
      if (canManageCms) {
        await saveHomeCards(nextCards);
      } else {
        addToast('Card image uploaded');
        await load();
      }
    } catch (e) {
      addToast(messageFrom(e));
    } finally {
      setUploadingCardKey(null);
    }
  };

  const saveAuthModal = async (dataToSave = authModal) => {
    setAuthModalSaving(true);
    try {
      const payload = {
        title: 'Sign-In Modal Image',
        slug: AUTH_MODAL_CONTENT_SLUG,
        status: 'published',
        body: JSON.stringify(dataToSave),
        change_summary: 'Updated sign-in modal image',
      };
      let id = authModalEntryId;
      if (id) {
        await adminContentApi.update(id, payload);
      } else {
        const created = await adminContentApi.create(payload);
        id = created?.id ?? created?.data?.id ?? null;
        if (id) setAuthModalEntryId(id);
      }
      if (id) await adminContentApi.publish(id).catch(() => {});
      addToast('Sign-in image saved & published');
      await load();
    } catch (e) {
      addToast(messageFrom(e));
    } finally {
      setAuthModalSaving(false);
    }
  };

  const uploadAuthModalImage = async (file) => {
    if (!file) return;
    setUploadingAuthImg(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', 'auth');
      fd.append('title', 'Sign-In Modal Image');
      const res = await adminContentApi.uploadMedia(fd);
      const rawUrl = res?.url || res?.data?.url || (res?.path ? `/media/${res.path}` : '');
      const uploadedUrl = rawUrl.replace(/\/storage\//, '/media/');
      if (!uploadedUrl) throw new Error('Upload succeeded but no URL was returned.');
      const next = { img: uploadedUrl };
      setAuthModal(next);
      if (canManageCms) {
        await saveAuthModal(next);
      } else {
        addToast('Sign-in image uploaded');
        await load();
      }
    } catch (e) {
      addToast(messageFrom(e));
    } finally {
      setUploadingAuthImg(false);
    }
  };

  const HOME_CARD_META = [
    { key: 'trending', label: 'Hero Side · Trending Card', hasBody: false },
    { key: 'saveBig', label: 'Hero Side · Save Big Card', hasBody: false },
    { key: 'newSeason', label: 'Promo Banner · New Season Card', hasBody: true },
    { key: 'workAndPlay', label: 'Promo Banner · Work & Play Card', hasBody: true },
  ];

  return (
    <>
      <AdmHead title="Content & CMS" sub="Manage homepage hero media & copy, home cards, content blocks, blog posts, media library, and newsletter subscribers.">
        <button className="adm-btn ghost" onClick={load}><Icon name="refresh" size={14} /> Refresh</button>
        {tab === 'hero' && canManageCms && (
          <>
            <button className="adm-btn ghost" onClick={() => setHeroSlides(prev => [...prev, normalizeHeroSlide({ mediaType: 'image', img: '/assets/img/hero-fashion.jpg', eyebrow: 'New Campaign', title: ['Featured', 'Collection', '.'], body: 'Shop the latest curated arrivals.', primary: ['Shop Now', 'shop', 'all'], secondary: ['', 'shop', 'all', ''] })])}><Icon name="plus" size={15} /> Add slide</button>
            <button className="adm-btn primary" onClick={() => saveHeroSlides()} disabled={heroSaving || heroSlides.length === 0}>{heroSaving ? 'Saving…' : 'Save & Publish Hero'}</button>
          </>
        )}
        {tab === 'cards' && canManageCms && (
          <button className="adm-btn primary" onClick={() => saveHomeCards()} disabled={homeCardsSaving}>{homeCardsSaving ? 'Saving…' : 'Save & Publish Home Cards'}</button>
        )}
        {tab === 'auth' && canManageCms && (
          <button className="adm-btn primary" onClick={() => saveAuthModal()} disabled={authModalSaving}>{authModalSaving ? 'Saving…' : 'Save & Publish Sign-In Image'}</button>
        )}
        {tab === 'content' && canManageCms && (
          <button className="adm-btn primary" onClick={() => setDraft({ kind: 'content', key: '', title: '', type: 'page', body: '' })}><Icon name="plus" size={15} /> New entry</button>
        )}
        {tab === 'blog' && canManageCms && (
          <button className="adm-btn primary" onClick={() => setDraft({ kind: 'blog', title: '', slug: '', excerpt: '', body: '' })}><Icon name="plus" size={15} /> New post</button>
        )}
      </AdmHead>

      <div className="adm-filters" style={{ flexWrap: 'wrap', gap: 8 }}>
        {canReadCms && <button className={'adm-chip' + (tab === 'hero' ? ' on' : '')} onClick={() => setTab('hero')}>Hero Section ({heroSlides.length})</button>}
        {canReadCms && <button className={'adm-chip' + (tab === 'cards' ? ' on' : '')} onClick={() => setTab('cards')}>Home Cards (4)</button>}
        {canReadCms && <button className={'adm-chip' + (tab === 'auth' ? ' on' : '')} onClick={() => setTab('auth')}>Sign-In Modal</button>}
        {canReadCms && <button className={'adm-chip' + (tab === 'faq' ? ' on' : '')} onClick={() => setTab('faq')}>FAQ</button>}
        {canReadCms && <button className={'adm-chip' + (tab === 'pages' ? ' on' : '')} onClick={() => setTab('pages')}>Static pages</button>}
        {canReadCms && <button className={'adm-chip' + (tab === 'content' ? ' on' : '')} onClick={() => setTab('content')}>Content ({entries.length})</button>}
        {canReadCms && <button className={'adm-chip' + (tab === 'blog' ? ' on' : '')} onClick={() => setTab('blog')}>Blog posts ({posts.length})</button>}
        {canReadMedia && <button className={'adm-chip' + (tab === 'media' ? ' on' : '')} onClick={() => setTab('media')}>Media ({media.length})</button>}
        {canReadCms && <button className={'adm-chip' + (tab === 'newsletter' ? ' on' : '')} onClick={() => setTab('newsletter')}>Newsletter ({subscribers.length})</button>}
        {tab !== 'hero' && tab !== 'cards' && tab !== 'auth' && tab !== 'faq' && tab !== 'pages' && (
          <div className="adm-mini-search" style={{ marginLeft: 'auto' }}>
            <Icon name="search" size={15} className="muted" />
            <input placeholder="Filter items…" value={q} onChange={e => setQ(e.target.value)} />
          </div>
        )}
      </div>

      {tab === 'pages' ? (
        <StaticPagesEditor canManage={canManageCms} />
      ) : tab === 'faq' ? (
        <HelpFaqEditor canManage={canManageCms} />
      ) : tab === 'hero' ? (
        <div style={{ display: 'grid', gap: 16 }}>
          {heroSlides.map((s, idx) => (
            <div className="panel" key={idx} style={{ padding: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <b>Slide #{idx + 1}</b>
                  <span className="adm-pill muted">{isVideoSlide(s) ? 'Video' : 'Image / GIF'}</span>
                  {s.plain && <span className="adm-pill ok">Plain banner</span>}
                </div>
                <div className="adm-rowact">
                  <button title="Move up" disabled={idx === 0} onClick={() => moveHeroSlide(idx, -1)}><Icon name="chevup" size={15} /></button>
                  <button title="Move down" disabled={idx === heroSlides.length - 1} onClick={() => moveHeroSlide(idx, 1)}><Icon name="chevdown" size={15} /></button>
                  <button className="del" title="Remove slide" disabled={heroSlides.length <= 1} onClick={() => setHeroSlides(prev => prev.filter((_, i) => i !== idx))}><Icon name="trash" size={15} /></button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(200px, 260px) 1fr', gap: 16, alignItems: 'start' }}>
                <div>
                  <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border)', aspectRatio: '16/9', background: '#0b1224', marginBottom: 10 }}>
                    {isVideoSlide(s) && (s.video || s.img) ? (
                      <video src={s.video || s.img} poster={s.poster || undefined} muted autoPlay loop playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : s.img ? (
                      <img src={s.img} alt={s.alt || ''} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : null}
                  </div>
                  {canManageMedia && (
                    <label className="adm-btn ghost" style={{ width: '100%', justifyContent: 'center', cursor: 'pointer' }}>
                      <Icon name="download" size={14} /> {uploadingSlideIdx === idx ? 'Uploading…' : 'Upload Image / Video'}
                      <input type="file" accept="image/*,video/mp4,video/webm,video/quicktime" style={{ display: 'none' }} disabled={uploadingSlideIdx === idx} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) uploadHeroMedia(idx, f); }} />
                    </label>
                  )}
                </div>

                <div style={{ display: 'grid', gap: 10 }}>
                  <div className="adm-field-row">
                    <label className="adm-field">
                      <span>Media Type</span>
                      <select value={s.mediaType} onChange={e => updateHeroSlide(idx, { mediaType: e.target.value })}>
                        <option value="image">Image / GIF</option>
                        <option value="video">Video (MP4 / WebM)</option>
                      </select>
                    </label>
                    <label className="adm-field" style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 22 }}>
                      <input type="checkbox" checked={s.plain} onChange={e => updateHeroSlide(idx, { plain: e.target.checked })} style={{ width: 'auto' }} />
                      <span>Plain banner (hide text overlay)</span>
                    </label>
                  </div>

                  {s.mediaType === 'video' ? (
                    <div className="adm-field-row">
                      <label className="adm-field"><span>Video URL</span><input value={s.video} onChange={e => updateHeroSlide(idx, { video: e.target.value })} placeholder="https://.../hero.mp4" /></label>
                      <label className="adm-field"><span>Poster Image URL (optional)</span><input value={s.poster} onChange={e => updateHeroSlide(idx, { poster: e.target.value })} placeholder="https://.../poster.jpg" /></label>
                    </div>
                  ) : (
                    <label className="adm-field"><span>Image / GIF URL</span><input value={s.img} onChange={e => updateHeroSlide(idx, { img: e.target.value })} placeholder="/assets/img/hero-fashion.jpg" /></label>
                  )}

                  {!s.plain && (
                    <>
                      <div className="adm-field-row">
                        <label className="adm-field"><span>Eyebrow</span><input value={s.eyebrow} onChange={e => updateHeroSlide(idx, { eyebrow: e.target.value })} /></label>
                        <label className="adm-field"><span>Headline Part 1</span><input value={s.title?.[0] || ''} onChange={e => updateHeroSlide(idx, { title: [e.target.value, s.title?.[1] || '', s.title?.[2] || ''] })} /></label>
                        <label className="adm-field"><span>Highlighted Word</span><input value={s.title?.[1] || ''} onChange={e => updateHeroSlide(idx, { title: [s.title?.[0] || '', e.target.value, s.title?.[2] || ''] })} /></label>
                        <label className="adm-field"><span>Headline Suffix</span><input value={s.title?.[2] || ''} onChange={e => updateHeroSlide(idx, { title: [s.title?.[0] || '', s.title?.[1] || '', e.target.value] })} /></label>
                      </div>
                      <label className="adm-field"><span>Subtitle / Body</span><textarea rows={2} value={s.body} onChange={e => updateHeroSlide(idx, { body: e.target.value })} /></label>
                    </>
                  )}

                  <div className="adm-field-row">
                    <label className="adm-field"><span>Primary Button Label</span><input value={s.primary?.[0] || ''} onChange={e => updateHeroSlide(idx, { cta: e.target.value, primary: [e.target.value, s.primary?.[1] || 'shop', s.primary?.[2] ?? 'all'] })} /></label>
                    <label className="adm-field"><span>Primary Route</span><input value={s.primary?.[1] || ''} onChange={e => updateHeroSlide(idx, { route: [e.target.value, s.primary?.[2] ?? 'all'], primary: [s.primary?.[0] || '', e.target.value, s.primary?.[2] ?? 'all'] })} placeholder="shop / microstores / affiliate" /></label>
                    <label className="adm-field"><span>Primary Param</span><input value={s.primary?.[2] ?? ''} onChange={e => updateHeroSlide(idx, { route: [s.primary?.[1] || 'shop', e.target.value || null], primary: [s.primary?.[0] || '', s.primary?.[1] || 'shop', e.target.value || null] })} placeholder="all / deals / beauty" /></label>
                  </div>

                  {!s.plain && (
                    <div className="adm-field-row">
                      <label className="adm-field"><span>Secondary Button Label</span><input value={s.secondary?.[0] || ''} onChange={e => updateHeroSlide(idx, { secondary: [e.target.value, s.secondary?.[1] || 'shop', s.secondary?.[2] ?? null, s.secondary?.[3] || ''] })} placeholder="Leave blank to hide" /></label>
                      <label className="adm-field"><span>Secondary Route</span><input value={s.secondary?.[1] || ''} onChange={e => updateHeroSlide(idx, { secondary: [s.secondary?.[0] || '', e.target.value, s.secondary?.[2] ?? null, s.secondary?.[3] || ''] })} /></label>
                      <label className="adm-field"><span>Secondary Param</span><input value={s.secondary?.[2] ?? ''} onChange={e => updateHeroSlide(idx, { secondary: [s.secondary?.[0] || '', s.secondary?.[1] || 'shop', e.target.value || null, s.secondary?.[3] || ''] })} /></label>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : tab === 'cards' ? (
        <div style={{ display: 'grid', gap: 16 }}>
          {HOME_CARD_META.map(({ key, label, hasBody }) => {
            const c = homeCards[key] || DEFAULT_HOME_CARDS[key];
            return (
              <div className="panel" key={key} style={{ padding: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
                  <b>{label}</b>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(160px, 200px) 1fr', gap: 16, alignItems: 'start' }}>
                  <div>
                    <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border)', aspectRatio: '1/1', background: '#0b1224', marginBottom: 10 }}>
                      {c.img ? <img src={c.img} alt={c.title || label} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
                    </div>
                    {canManageMedia && (
                      <label className="adm-btn ghost" style={{ width: '100%', justifyContent: 'center', cursor: 'pointer' }}>
                        <Icon name="download" size={14} /> {uploadingCardKey === key ? 'Uploading…' : 'Upload Image'}
                        <input type="file" accept="image/*" style={{ display: 'none' }} disabled={uploadingCardKey === key} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) uploadHomeCardImage(key, f); }} />
                      </label>
                    )}
                  </div>
                  <div style={{ display: 'grid', gap: 10 }}>
                    <label className="adm-field"><span>Image URL</span><input value={c.img || ''} onChange={e => updateHomeCard(key, { img: e.target.value })} /></label>
                    <div className="adm-field-row">
                      <label className="adm-field"><span>Eyebrow</span><input value={c.eyebrow || ''} onChange={e => updateHomeCard(key, { eyebrow: e.target.value })} /></label>
                      <label className="adm-field"><span>Title</span><input value={c.title || ''} onChange={e => updateHomeCard(key, { title: e.target.value })} /></label>
                    </div>
                    {hasBody && (
                      <label className="adm-field"><span>Subtitle / Body</span><textarea rows={2} value={c.body || ''} onChange={e => updateHomeCard(key, { body: e.target.value })} /></label>
                    )}
                    <div className="adm-field-row">
                      <label className="adm-field"><span>CTA Label</span><input value={c.cta || ''} onChange={e => updateHomeCard(key, { cta: e.target.value })} /></label>
                      <label className="adm-field"><span>Route</span><input value={c.route || ''} onChange={e => updateHomeCard(key, { route: e.target.value })} /></label>
                      <label className="adm-field"><span>Param</span><input value={c.param ?? ''} onChange={e => updateHomeCard(key, { param: e.target.value })} /></label>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : tab === 'auth' ? (
        <div className="panel" style={{ padding: 18 }}>
          <b style={{ display: 'block', marginBottom: 14 }}>Sign-In / Sign-Up Modal Side Image</b>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 240px) 1fr', gap: 16, alignItems: 'start' }}>
            <div>
              <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border)', aspectRatio: '4/5', background: '#0b1224', marginBottom: 10 }}>
                {authModal.img ? <img src={authModal.img} alt="Sign-in modal preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
              </div>
              {canManageMedia && (
                <label className="adm-btn ghost" style={{ width: '100%', justifyContent: 'center', cursor: 'pointer' }}>
                  <Icon name="download" size={14} /> {uploadingAuthImg ? 'Uploading…' : 'Upload Image'}
                  <input type="file" accept="image/*" style={{ display: 'none' }} disabled={uploadingAuthImg} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) uploadAuthModalImage(f); }} />
                </label>
              )}
            </div>
            <div style={{ display: 'grid', gap: 10 }}>
              <label className="adm-field">
                <span>Image URL</span>
                <input value={authModal.img || ''} onChange={e => setAuthModal({ img: e.target.value })} placeholder="/assets/img/auth-aside.jpg" />
              </label>
              <small className="muted">Uploading an image saves &amp; publishes automatically, or paste a URL and click Save &amp; Publish Sign-In Image.</small>
            </div>
          </div>
        </div>
      ) : (
      <div className="panel" style={{ padding: 0 }}>
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              {tab === 'content' && <tr><th>Title / Key</th><th>Type</th><th>Status</th><th></th></tr>}
              {tab === 'blog' && <tr><th>Post</th><th>Slug</th><th>Status</th><th></th></tr>}
              {tab === 'media' && <tr><th>File</th><th>MIME / Size</th><th>URL</th><th></th></tr>}
              {tab === 'newsletter' && <tr><th>Email</th><th>Status</th><th>Subscribed</th><th></th></tr>}
            </thead>
            <tbody>
              {!loaded ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td><div className="adm-skel" style={{ width: 160, height: 13 }} /></td>
                    <td><div className="adm-skel" style={{ width: 90, height: 13 }} /></td>
                    <td><div className="adm-skel" style={{ width: 70, height: 20, borderRadius: 99 }} /></td>
                    <td><div className="adm-skel" style={{ width: 40, height: 24, borderRadius: 8, marginLeft: 'auto' }} /></td>
                  </tr>
                ))
              ) : shown.length === 0 ? (
                <tr><td colSpan={4} className="muted" style={{ textAlign: 'center', padding: 28 }}>No items found.</td></tr>
              ) : shown.map((it) => {
                if (tab === 'content') {
                  return (
                    <tr key={it.id}>
                      <td><b>{it.title || it.key}</b>{it.key && <small className="muted" style={{ display: 'block' }}>{it.key}</small>}</td>
                      <td className="muted">{it.type || 'page'}</td>
                      <td><span className={'adm-pill ' + (it.status === 'published' || it.published_at ? 'ok' : 'muted')}>{it.status || (it.published_at ? 'published' : 'draft')}</span></td>
                      <td>{canManageCms && (
                        <div className="adm-rowact">
                          <button title="Revisions" onClick={() => openRevisions('content', it)}><Icon name="clock" size={15} /></button>
                          <button title="Publish" onClick={async () => { try { await adminContentApi.publish(it.id); addToast('Published'); load(); } catch (e) { addToast(messageFrom(e)); } }}><Icon name="check" size={15} /></button>
                          <button title="Edit" onClick={() => setDraft({ kind: 'content', id: it.id, key: it.key || '', title: it.title || '', type: it.type || 'page', body: typeof it.body === 'string' ? it.body : JSON.stringify(it.body || '', null, 2) })}><Icon name="edit" size={15} /></button>
                        </div>
                      )}</td>
                    </tr>
                  );
                }
                if (tab === 'blog') {
                  return (
                    <tr key={it.id}>
                      <td><b>{it.title}</b>{it.excerpt && <small className="muted" style={{ display: 'block' }}>{it.excerpt}</small>}</td>
                      <td className="muted">{it.slug || '—'}</td>
                      <td><span className={'adm-pill ' + (it.status === 'published' || it.published_at ? 'ok' : 'muted')}>{it.status || (it.published_at ? 'published' : 'draft')}</span></td>
                      <td>{canManageCms && (
                        <div className="adm-rowact">
                          <button title="Revisions" onClick={() => openRevisions('blog', it)}><Icon name="clock" size={15} /></button>
                          <button title="Publish" onClick={async () => { try { await adminContentApi.publishBlogPost(it.id); addToast('Published'); load(); } catch (e) { addToast(messageFrom(e)); } }}><Icon name="check" size={15} /></button>
                          <button title="Edit" onClick={() => setDraft({ kind: 'blog', id: it.id, title: it.title || '', slug: it.slug || '', excerpt: it.excerpt || '', body: it.content || it.body || '' })}><Icon name="edit" size={15} /></button>
                          <button className="del" title="Delete" onClick={async () => { if (!window.confirm('Delete post?')) return; try { await adminContentApi.removeBlogPost(it.id); addToast('Deleted'); load(); } catch (e) { addToast(messageFrom(e)); } }}><Icon name="trash" size={15} /></button>
                        </div>
                      )}</td>
                    </tr>
                  );
                }
                if (tab === 'media') {
                  return (
                    <tr key={it.id}>
                      <td><b>{it.name || it.filename || `Media #${it.id}`}</b></td>
                      <td className="muted">{it.mime_type || '—'}</td>
                      <td className="muted" style={{ maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.url || it.path || '—'}</td>
                      <td>{canManageMedia && (
                        <div className="adm-rowact">
                          <button className="del" title="Delete" onClick={async () => { if (!window.confirm('Delete media item?')) return; try { await adminContentApi.removeMedia(it.id); addToast('Deleted'); load(); } catch (e) { addToast(messageFrom(e)); } }}><Icon name="trash" size={15} /></button>
                        </div>
                      )}</td>
                    </tr>
                  );
                }
                return (
                  <tr key={it.id || it.email}>
                    <td><b>{it.email}</b></td>
                    <td><span className={'adm-pill ' + (it.status === 'unsubscribed' ? 'muted' : 'ok')}>{it.status || 'subscribed'}</span></td>
                    <td className="muted">{it.created_at ? String(it.created_at).slice(0, 10) : '—'}</td>
                    <td>{canManageCms && (
                      <div className="adm-rowact">
                        <button className="del" title="Remove" onClick={async () => { try { await adminContentApi.removeSubscriber(it.id); addToast('Subscriber removed'); load(); } catch (e) { addToast(messageFrom(e)); } }}><Icon name="trash" size={15} /></button>
                      </div>
                    )}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Pager {...pagerProps} />
        </div>
      </div>
      )}

      {draft && (
        <div className="role-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setDraft(null); }}>
          <div className="role-modal">
            <div className="role-modal-h">
              <div><h3 style={{ fontSize: 18 }}>{draft.id ? 'Edit' : 'Create'} {draft.kind === 'blog' ? 'blog post' : 'content entry'}</h3></div>
              <button className="role-modal-x" onClick={() => setDraft(null)} aria-label="Close"><Icon name="close" size={18} /></button>
            </div>
            <div className="role-modal-b">
              <label className="adm-field"><span>Title</span><input value={draft.title} onChange={e => setDraft(d => ({ ...d, title: e.target.value }))} /></label>
              {draft.kind === 'content' ? (
                <div className="adm-field-row">
                  <label className="adm-field"><span>Key</span><input value={draft.key} onChange={e => setDraft(d => ({ ...d, key: e.target.value }))} placeholder="e.g. homepage_hero" /></label>
                  <label className="adm-field"><span>Type</span><input value={draft.type} onChange={e => setDraft(d => ({ ...d, type: e.target.value }))} placeholder="page / banner / faq" /></label>
                </div>
              ) : (
                <>
                  <label className="adm-field"><span>Slug (optional)</span><input value={draft.slug} onChange={e => setDraft(d => ({ ...d, slug: e.target.value }))} /></label>
                  <label className="adm-field"><span>Excerpt</span><textarea rows={2} value={draft.excerpt} onChange={e => setDraft(d => ({ ...d, excerpt: e.target.value }))} /></label>
                </>
              )}
              <label className="adm-field"><span>Body / Content</span><textarea rows={8} value={draft.body} onChange={e => setDraft(d => ({ ...d, body: e.target.value }))} /></label>
            </div>
            <div className="role-modal-f">
              <button className="adm-btn ghost" onClick={() => setDraft(null)} disabled={saving}>Cancel</button>
              <button className="adm-btn primary" onClick={saveDraft} disabled={saving || !draft.title.trim()}>{saving ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
        </div>
      )}
      {revisions && (
        <div className="role-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setRevisions(null); }}>
          <div className="role-modal">
            <div className="role-modal-h">
              <div><h3 style={{ fontSize: 18 }}>Revision history</h3><small className="muted">{revisions.item?.title || revisions.item?.key}</small></div>
              <button className="role-modal-x" onClick={() => setRevisions(null)} aria-label="Close"><Icon name="close" size={18} /></button>
            </div>
            <div className="role-modal-b" style={{ maxHeight: 380, overflowY: 'auto' }}>
              {revisions.list.length === 0 ? <p className="muted">No saved revisions yet.</p> : (
                <div className="adm-list">
                  {revisions.list.map((rev) => (
                    <div className="adm-li" key={rev.id}>
                      <div className="adm-li-main">
                        <b>Version #{rev.version || rev.id}</b>
                        <small className="muted">{rev.created_at ? String(rev.created_at).slice(0, 16).replace('T', ' ') : ''}</small>
                      </div>
                      <button className="adm-btn ghost" onClick={() => restoreRevision(rev.id)}>Restore</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="role-modal-f"><button className="adm-btn ghost" onClick={() => setRevisions(null)}>Close</button></div>
          </div>
        </div>
      )}
    </>
  );
}

/* ---------- ROLES & ACCESS ---------- */
const ROLE_COLORS = ['#0438B6', '#2F4BDB', '#1F8A5B', '#0E9BD6', '#F67208', '#7A5AE0'];

function permKey(p) {
  return typeof p === 'string' ? p : (p?.name || p?.key || p?.slug || '');
}

function RoleDrawer({ role, permissionsList, onSaved, onClose }) {
  const addToast = useAdminToast();
  const isNew = !role?.id;
  const [name, setName] = useState(role?.display_name || role?.name || '');
  const [description, setDescription] = useState(role?.description || '');
  const [selectedPerms, setSelectedPerms] = useState(() => new Set((role?.permissions || []).map(permKey)));
  const [members, setMembers] = useState([]);
  const [memberPage, setMemberPage] = useState(1);
  const [memberFilter, setMemberFilter] = useState('');
  const [memberMeta, setMemberMeta] = useState(null);
  const [memberRevision, setMemberRevision] = useState(0);
  const [loadingMembers, setLoadingMembers] = useState(!isNew);
  const [memberQuery, setMemberQuery] = useState('');
  const [userMatches, setUserMatches] = useState([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [assigningMember, setAssigningMember] = useState(false);
  const [permQuery, setPermQuery] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isNew) return;
    let active = true;
    adminRolesApi.members(role.id, { page: memberPage, q: memberFilter.trim() || undefined })
      .then(res => {
        if (!active) return;
        if (memberPage > res.meta.last_page) {
          setMemberPage(res.meta.last_page);
          return;
        }
        setMembers(asList(res));
        setMemberMeta(res.meta);
      })
      .catch(error => { if (active) addToast(messageFrom(error)); })
      .finally(() => { if (active) setLoadingMembers(false); });
    return () => { active = false; };
  }, [isNew, role?.id, memberPage, memberFilter, memberRevision, addToast]);

  useEffect(() => {
    if (isNew) return;
    const q = memberQuery.trim();
    if (q.length < 2) {
      setUserMatches([]);
      setSearchingUsers(false);
      return;
    }
    let active = true;
    setSearchingUsers(true);
    const timer = setTimeout(() => {
      adminUsersApi.list({ q, per_page: 8 })
        .then(res => {
          if (!active) return;
          const memberIds = new Set(members.map(m => m.id));
          setUserMatches(asList(res).filter(u => u && !memberIds.has(u.id)));
        })
        .catch(() => { if (active) setUserMatches([]); })
        .finally(() => { if (active) setSearchingUsers(false); });
    }, 220);
    return () => { active = false; clearTimeout(timer); };
  }, [isNew, memberQuery, members]);

  const togglePerm = (key) => {
    setSelectedPerms(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const saveRole = async () => {
    if (!name.trim()) { addToast('Enter a role name'); return; }
    const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (!/^[a-z][a-z0-9_]*$/.test(slug)) {
      addToast('Role name must start with a letter');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: isNew ? slug : (role?.name || slug),
        display_name: name.trim(),
        description: description.trim() || null,
        permissions: [...selectedPerms],
      };
      if (isNew) await adminRolesApi.create(payload);
      else await adminRolesApi.update(role.id, payload);
      addToast(isNew ? 'Role created' : `${name} updated`);
      await onSaved();
      onClose();
    } catch (error) {
      addToast(messageFrom(error));
    } finally {
      setSaving(false);
    }
  };

  const addMember = async (user) => {
    const email = memberQuery.trim();
    if ((!user?.id && !email) || isNew || assigningMember) return;
    setAssigningMember(true);
    try {
      await adminRolesApi.addMember(role.id, user?.id ? { user_id: user.id } : { email });
      setMemberPage(1);
      setMemberFilter('');
      setMemberRevision((value) => value + 1);
      setMemberQuery('');
      setUserMatches([]);
      await onSaved();
      addToast('Member added to role');
    } catch (error) {
      addToast(messageFrom(error));
    } finally {
      setAssigningMember(false);
    }
  };

  const filteredPermissions = useMemo(() => {
    const q = permQuery.trim().toLowerCase();
    if (!q) return permissionsList;
    return permissionsList.filter(p => {
      const key = permKey(p).toLowerCase();
      const label = String(p?.label || '').toLowerCase();
      return key.includes(q) || label.includes(q);
    });
  }, [permissionsList, permQuery]);

  const removeMember = async (userId) => {
    try {
      await adminRolesApi.removeMember(role.id, userId);
      setMembers(prev => prev.filter(m => m.id !== userId));
      setMemberRevision((value) => value + 1);
      await onSaved();
      addToast('Member removed');
    } catch (error) {
      addToast(messageFrom(error));
    }
  };

  return (
    <div className="role-modal-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="role-modal">
        <div className="role-modal-h">
          <div className="row" style={{ gap: 12 }}>
            <span className="kpi-ic" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}><Icon name="lock" size={18} /></span>
            <div>
              <h3 style={{ fontSize: 18 }}>{isNew ? 'Create role' : `Edit · ${formatRoleName(role.display_name || role.name)}`}</h3>
              <small className="muted">Configure permissions and assigned members</small>
            </div>
          </div>
          <button className="role-modal-x" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button>
        </div>

        <div className="role-modal-b">
          <label className="adm-field"><span>Role name</span><input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Catalog Manager" /></label>
          <label className="adm-field"><span>Description</span><input value={description} onChange={e => setDescription(e.target.value)} placeholder="Short summary of access scope" /></label>

          {!isNew && (
            <div className="adm-field">
              <div className="row between" style={{ marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
                <span>Members{memberMeta && !memberFilter ? ` (${memberMeta.total})` : ''}</span>
                <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 320 }}>
                  <div className="row" style={{ gap: 6 }}>
                    <input
                      type="email"
                      value={memberQuery}
                      onChange={e => setMemberQuery(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addMember(); } }}
                      placeholder="Search user by email…"
                      style={{ flex: 1, minWidth: 0, padding: '6px 10px', fontSize: 12.5 }}
                    />
                    <button type="button" className="adm-btn ghost" style={{ padding: '6px 10px', fontSize: 12.5 }} onClick={() => addMember()} disabled={!memberQuery.trim() || assigningMember}>
                      <Icon name="plus" size={13} /> Assign
                    </button>
                  </div>
                  {(searchingUsers || userMatches.length > 0) && memberQuery.trim().length >= 2 && (
                    <div style={{ position: 'absolute', left: 0, right: 0, top: 'calc(100% + 4px)', zIndex: 20, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, boxShadow: '0 10px 28px rgba(0,0,0,.16)', maxHeight: 220, overflowY: 'auto' }}>
                      {searchingUsers ? (
                        <div className="muted" style={{ padding: '8px 12px', fontSize: 12 }}>Searching users…</div>
                      ) : userMatches.map(u => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => addMember(u)}
                          disabled={assigningMember}
                          style={{ width: '100%', textAlign: 'left', padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 2, background: 'transparent', border: 0, borderBottom: '1px solid var(--border)', cursor: 'pointer' }}
                        >
                          <b style={{ fontSize: 12.5 }}>{u.email}</b>
                          <small className="muted">{u.name || [u.first_name, u.last_name].filter(Boolean).join(' ') || u.username || `User #${u.id}`}</small>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <input type="search" aria-label="Filter assigned members" placeholder="Filter assigned members" maxLength={100} value={memberFilter} onChange={(event) => { setMemberFilter(event.target.value); setMemberPage(1); }} />
              {loadingMembers ? (
                  <div className="role-members">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <div className="role-member" key={i}>
                        <span className="adm-skel" style={{ width: 28, height: 28, borderRadius: '50%', flex: 'none' }} />
                        <div className="role-member-info" style={{ display: 'grid', gap: 4 }}>
                          <div className="adm-skel" style={{ width: 110, height: 12 }} />
                          <div className="adm-skel" style={{ width: 140, height: 10 }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )
                : members.length === 0 ? <div className="role-members-empty">No members assigned to this role yet.</div>
                : (
                  <div className="role-members">
                    {members.map(mem => (
                      <div className="role-member" key={mem.id}>
                        <span className="adm-li-av">{String(mem.name || mem.email || 'U').slice(0, 2).toUpperCase()}</span>
                        <div className="role-member-info"><b>{mem.name || mem.username || `User #${mem.id}`}</b><small>{mem.email}</small></div>
                        <button type="button" className="role-member-x" title="Remove member" onClick={() => removeMember(mem.id)}><Icon name="trash" size={15} /></button>
                      </div>
                    ))}
                  </div>
                )}
              {memberMeta?.last_page > 1 && <Pager page={memberPage} pages={memberMeta.last_page} onPage={setMemberPage} />}
            </div>
          )}

          <div className="adm-field">
            <div className="row between" style={{ marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
              <span>Permissions ({selectedPerms.size})</span>
              <input
                type="search"
                value={permQuery}
                onChange={e => setPermQuery(e.target.value)}
                placeholder="Search permissions…"
                style={{ flex: '1 1 200px', maxWidth: 260, padding: '6px 10px', fontSize: 12.5 }}
              />
            </div>
            <div className="role-perms">
              {filteredPermissions.length === 0 ? (
                <div className="muted" style={{ padding: '12px 6px', fontSize: 12.5 }}>No permissions match &ldquo;{permQuery}&rdquo;.</div>
              ) : filteredPermissions.map(p => {
                const key = permKey(p);
                const on = selectedPerms.has(key);
                return (
                  <label key={key} className="role-perm">
                    <span>{p?.label || key}</span>
                    <button type="button" className={'toggle' + (on ? ' on' : '')} onClick={() => togglePerm(key)} aria-label={key} />
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        <div className="role-modal-f">
          <button className="adm-btn ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="adm-btn primary" onClick={saveRole} disabled={saving}>{saving ? 'Saving…' : isNew ? 'Create role' : 'Save changes'}</button>
        </div>
      </div>
    </div>
  );
}

function InviteStaffDrawer({ roles, onInvited, onClose }) {
  const addToast = useAdminToast();
  const customRoles = useMemo(() => roles.filter((r) => !r.is_system && !r.is_super_admin), [roles]);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [roleId, setRoleId] = useState(() => (customRoles[0]?.id ? String(customRoles[0].id) : ''));
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!name.trim() || !email.trim()) {
      addToast('Enter both full name and email address');
      return;
    }
    setSaving(true);
    try {
      await adminRolesApi.inviteStaff({
        email: email.trim(),
        name: name.trim(),
        role_id: roleId ? Number(roleId) : undefined,
      });
      addToast('Staff invitation sent');
      await onInvited();
      onClose();
    } catch (error) {
      addToast(messageFrom(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="adm-drawer-scrim" onClick={onClose} />
      <aside className="adm-drawer" role="dialog" aria-label="Invite staff member">
        <div className="adm-drawer-h">
          <div><h3>Invite staff member</h3><small className="muted">Send a role-scoped invitation email.</small></div>
          <button className="adm-icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        </div>
        <div className="adm-drawer-body">
          <label className="adm-field"><span>Full name</span><input value={name} onChange={e => setName(e.target.value)} placeholder="Jane Doe" /></label>
          <label className="adm-field"><span>Work email</span><input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="jane@limitra.com.ng" /></label>
          <label className="adm-field">
            <span>Assign custom role</span>
            <select value={roleId} onChange={e => setRoleId(e.target.value)}>
              <option value="">Default staff (no custom role)</option>
              {customRoles.map(r => <option key={r.id} value={r.id}>{formatRoleName(r.display_name || r.name)}</option>)}
            </select>
            <small className="muted">Invitations can only assign custom operational roles. System roles are managed after onboarding.</small>
          </label>
        </div>
        <div className="adm-drawer-f">
          <button className="adm-btn ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="adm-btn primary" onClick={submit} disabled={saving || !name.trim() || !email.trim()}>{saving ? 'Sending…' : 'Send invite'}</button>
        </div>
      </aside>
    </>
  );
}

const formatRoleName = (name) =>
  String(name || '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();

export function AdminRoles() {
  const addToast = useAdminToast();
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [edit, setEdit] = useState(null);
  const [inviting, setInviting] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [rolesRes, permsRes, invitesRes] = await Promise.all([
        adminRolesApi.list().catch(() => []),
        adminRolesApi.permissions().catch(() => []),
        adminRolesApi.invitations().catch(() => []),
      ]);
      setRoles(asList(rolesRes));
      setPermissions(asList(permsRes));
      setInvitations(asList(invitesRes));
    } catch (error) {
      addToast(messageFrom(error));
    } finally {
      setLoaded(true);
    }
  }, [addToast]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadAll(); }, [loadAll]);

  const { shown: shownInvites, pagerProps: invitePager } = usePager(invitations, invitations.length);

  const deleteRole = async (role) => {
    if (!window.confirm(`Delete role “${role.name}”?`)) return;
    try {
      await adminRolesApi.remove(role.id);
      addToast('Role deleted');
      await loadAll();
    } catch (error) {
      addToast(messageFrom(error));
    }
  };

  const resendInvite = async (inv) => {
    try {
      await adminRolesApi.resendInvite(inv.id);
      addToast(`Invitation resent to ${inv.email}`);
    } catch (error) {
      addToast(messageFrom(error));
    }
  };

  const revokeInvite = async (inv) => {
    try {
      await adminRolesApi.revokeInvite(inv.id);
      addToast('Invitation revoked');
      await loadAll();
    } catch (error) {
      addToast(messageFrom(error));
    }
  };

  return (
    <>
      <AdmHead title="Roles & Access" sub="Role-based permissions and staff invitations synced with Limitra API.">
        <button className="adm-btn ghost" onClick={() => setInviting(true)} disabled={roles.length === 0}><Icon name="mail" size={15} /> Invite staff</button>
        <button className="adm-btn primary" onClick={() => setEdit('new')}><Icon name="plus" size={15} /> Add role</button>
      </AdmHead>

      <div className="prc-kpis" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <div className="prc-kpi accent">
          <div className="prc-kpi-top"><span>Defined Roles</span><Icon name="lock" size={15} /></div>
          <b>{loaded ? roles.length : '—'}</b>
          <small>Access profiles</small>
        </div>
        <div className="prc-kpi">
          <div className="prc-kpi-top"><span>Permissions</span><Icon name="shield" size={15} /></div>
          <b>{loaded ? permissions.length : '—'}</b>
          <small>Granular capabilities</small>
        </div>
        <div className="prc-kpi">
          <div className="prc-kpi-top"><span>Staff Invitations</span><Icon name="mail" size={15} /></div>
          <b>{loaded ? invitations.length : '—'}</b>
          <small>Pending &amp; sent invites</small>
        </div>
      </div>

      {!loaded ? (
        <div className="adm-row c3" style={{ marginBottom: 20 }}>
          {Array.from({ length: 3 }).map((_, i) => (
            <div className="panel" key={i}>
              <div className="row between">
                <span className="adm-skel" style={{ width: 34, height: 34, borderRadius: 10 }} />
                <span className="adm-skel" style={{ width: 54, height: 18, borderRadius: 99 }} />
              </div>
              <div className="adm-skel" style={{ width: '60%', height: 15, margin: '14px 0 8px' }} />
              <div className="adm-skel" style={{ width: '85%', height: 12 }} />
              <div className="row between" style={{ marginTop: 14 }}>
                <div className="adm-skel" style={{ width: 70, height: 11 }} />
                <div className="adm-skel" style={{ width: 50, height: 11 }} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="adm-row c3" style={{ marginBottom: 20 }}>
          {roles.map((r, i) => {
            const color = ROLE_COLORS[i % ROLE_COLORS.length];
            const memberCount = r.users_count ?? r.members_count ?? r.members?.length ?? 0;
            const permCount = r.permissions_count ?? r.permissions?.length ?? 0;
            return (
              <div className="panel" key={r.id || r.name}>
                <div className="row between">
                  <span className="kpi-ic" style={{ background: color + '22', color }}><Icon name="lock" size={18} /></span>
                  <span className="adm-pill muted">{permCount} perm{permCount === 1 ? '' : 's'}</span>
                </div>
                <h3 style={{ margin: '12px 0 4px', fontSize: 16 }}>{formatRoleName(r.display_name || r.name)}</h3>
                <p className="muted" style={{ fontSize: 13 }}>{r.description || 'Custom access role'}</p>
                <div className="row between" style={{ marginTop: 14 }}>
                  <small className="muted" style={{ fontFamily: 'var(--font-display)', fontWeight: 600 }}>
                    {memberCount} member{memberCount === 1 ? '' : 's'}
                  </small>
                  <div className="row" style={{ gap: 10 }}>
                    <button type="button" className="link-btn" onClick={() => setEdit(r)}>Edit</button>
                    {!r.is_system && <button type="button" className="link-btn" style={{ color: 'var(--red)' }} onClick={() => deleteRole(r)}>Delete</button>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="panel" style={{ padding: 0 }}>
        <div className="panel-h" style={{ padding: '18px 20px 10px' }}>
          <h3>Staff Invitations <span className="muted" style={{ fontWeight: 400 }}>· {invitations.length}</span></h3>
        </div>
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead><tr><th>Email</th><th>Role</th><th>Status</th><th>Expires</th><th></th></tr></thead>
            <tbody>
              {shownInvites.map(inv => (
                <tr key={inv.id}>
                  <td data-label="Email"><b>{inv.email}</b>{inv.name && <small style={{ display: 'block' }} className="muted">{inv.name}</small>}</td>
                  <td data-label="Role"><span className="adm-pill info">{formatRoleName(inv.role?.display_name || inv.role?.name || inv.role_name || 'Staff')}</span></td>
                  <td data-label="Status"><span className={'adm-pill ' + (inv.accepted_at ? 'ok' : 'warn')}>{inv.accepted_at ? 'Accepted' : (inv.status || 'Pending')}</span></td>
                  <td data-label="Expires" className="muted">{inv.expires_at ? new Date(inv.expires_at).toLocaleDateString('en-NG') : '—'}</td>
                  <td data-label="Actions">
                    <div className="adm-rowact">
                      {!inv.accepted_at && <button title="Resend invite" onClick={() => resendInvite(inv)}><Icon name="refresh" size={15} /></button>}
                      <button className="del" title="Revoke invite" onClick={() => revokeInvite(inv)}><Icon name="trash" size={15} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {invitations.length === 0 && <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-faint)' }}>No staff invitations yet.</div>}
          <Pager {...invitePager} />
        </div>
      </div>

      {edit && <RoleDrawer role={edit === 'new' ? null : edit} permissionsList={permissions} onSaved={loadAll} onClose={() => setEdit(null)} />}
      {inviting && <InviteStaffDrawer roles={roles} onInvited={loadAll} onClose={() => setInviting(false)} />}
    </>
  );
}

/* ---------- REPORTS ---------- */
export function AdminReports() {
  const addToast = useAdminToast();
  const [exportsList, setExportsList] = useState([]);
  const [busyKey, setBusyKey] = useState('');
  const downloadReport = async (report) => {
    try {
      const detail = await adminReportsApi.get(report.id);
      if (!detail?.download_url) {
        addToast('This report is not ready to download.');
        return;
      }
      const file = await adminReportsApi.download(detail.download_url);
      downloadBlob(file, `report-${report.id}.${detail.report?.format || report.format || 'csv'}`);
    } catch (error) {
      addToast(messageFrom(error));
    }
  };

  const loadReports = useCallback(async () => {
    try {
      const res = await adminReportsApi.list({ per_page: 20 });
      setExportsList(asList(res));
    } catch {
      // Ignore if reports.read not granted
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadReports(); }, [loadReports]);

  const generateReport = async (type, format) => {
    const key = `${type}-${format}`;
    setBusyKey(key);
    try {
      const res = await adminReportsApi.create({ type, format });
      const created = res?.data ?? res;
      addToast(`${type} ${format.toUpperCase()} report queued`);
      if (created?.download_url) await downloadReport(created);
      await loadReports();
    } catch (err) {
      addToast(messageFrom(err));
    } finally {
      setBusyKey('');
    }
  };

  const reports = [
    ['revenue', 'Revenue report', 'Revenue, AOV, refunds', 'dollar'],
    ['orders', 'Orders report', 'All orders & statuses', 'truck'],
    ['customers', 'Customers report', 'Acquisition & retention', 'user'],
    ['affiliates', 'Affiliates report', 'Earnings & payouts', 'share'],
    ['inventory', 'Inventory report', 'Stock movements', 'package'],
  ];

  return (
    <>
      <AdmHead title="Reports & Exports" sub="Generate and download business reports">
        <button className="adm-btn ghost" onClick={loadReports}><Icon name="refresh" size={14} /> Refresh</button>
      </AdmHead>
      <div className="adm-row c3" style={{ marginBottom: 20 }}>
        {reports.map(([type, title, desc, ic]) => (
          <div className="panel" key={type}>
            <span className="kpi-ic" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}><Icon name={ic} size={18} /></span>
            <h3 style={{ margin: '12px 0 4px', fontSize: 16 }}>{title}</h3>
            <p className="muted" style={{ fontSize: 13, marginBottom: 14 }}>{desc}</p>
            <div className="row" style={{ gap: 8 }}>
              {['csv', 'xlsx'].map((fmt) => (
                <button
                  key={fmt}
                  className="adm-btn ghost"
                  style={{ flex: 1, justifyContent: 'center' }}
                  disabled={busyKey === `${type}-${fmt}`}
                  onClick={() => generateReport(type, fmt)}
                >
                  {busyKey === `${type}-${fmt}` ? '…' : fmt.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {exportsList.length > 0 && (
        <div className="panel" style={{ padding: 0 }}>
          <div className="panel-h" style={{ padding: '16px 20px 8px' }}><h3>Recent exports</h3></div>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>Report</th><th>Format</th><th>Status</th><th>Created</th><th></th></tr></thead>
              <tbody>
                {exportsList.map((rep) => (
                  <tr key={rep.id}>
                    <td><b style={{ textTransform: 'capitalize' }}>{rep.type || rep.name || 'Report'}</b></td>
                    <td className="muted" style={{ textTransform: 'uppercase' }}>{rep.format || 'csv'}</td>
                    <td><span className={'adm-pill ' + (rep.status === 'completed' || rep.status === 'ready' ? 'ok' : rep.status === 'failed' ? 'bad' : 'warn')}>{rep.status || 'queued'}</span></td>
                    <td className="muted">{rep.created_at ? new Date(rep.created_at).toLocaleString() : '—'}</td>
                    <td>
                      <div className="adm-rowact">
                        {(rep.download_url || rep.status === 'completed' || rep.status === 'ready') && (
                          <button title="Download" onClick={() => downloadReport(rep)}><Icon name="download" size={15} /></button>
                        )}
                        {rep.status === 'failed' && (
                          <button title="Retry" onClick={async () => { try { await adminReportsApi.retry(rep.id); addToast('Retrying report'); loadReports(); } catch (e) { addToast(messageFrom(e)); } }}><Icon name="refresh" size={15} /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
