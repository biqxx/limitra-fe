'use client';
/* LIMITRA, Video content system: hub, featured, reels feed, player, product videos — ported from legacy/videos.jsx */
import { usePageCopy } from '@/lib/usePageCopy';
import { useState, useEffect, useRef } from 'react';
import { Icon } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';
import { SocialMark } from '@/components/ui/SocialMark';
import { Thumb, REAL_IMG } from '@/components/ui/Shared';
import { naira, byId } from '@/lib/data';
import { videosApi } from '@/lib/api/endpoints';
import { trackShare } from '@/components/share/Share';

/* ---- video catalog (poster images reuse existing assets; no real mp4 needed) ----
   Each: id, title, desc, cat, poster, duration, views, likes, vertical?, productIds[] */
export const VID_POSTER = {
  v1: '/assets/img/hero-tech.jpg', v2: '/assets/img/hero-audio.jpg', v3: '/assets/img/hero-fashion.jpg',
  v4: '/assets/img/hero-cosmetics.jpg', v5: '/assets/img/cat-01.jpg', v6: '/assets/img/cat-02.jpg',
  v7: '/assets/img/cat-03.jpg', v8: '/assets/img/hero-editorial.jpg', v9: '/assets/img/hero-shop3d.png',
};

export const VIDEOS = [
  { id: 'v1', title: 'Apex 14 Pro, Full Demo', desc: 'Everything the new flagship can do, in 90 seconds.', cat: 'Demos', dur: '1:32', views: 48200, likes: 3120, vertical: false, products: ['p1', 'p12'] },
  { id: 'v2', title: 'Aura Pro ANC, Unboxing', desc: 'First look at our best-selling noise-cancelling headphones.', cat: 'Unboxing', dur: '2:08', views: 31900, likes: 2740, vertical: true, products: ['p10'] },
  { id: 'v3', title: 'Styling the New Season Drop', desc: 'Three looks, three ways, fresh fashion picks.', cat: 'Lookbook', dur: '0:48', views: 64500, likes: 5210, vertical: true, products: [] },
  { id: 'v4', title: 'Glow Routine with Lumière', desc: 'A simple 4-step skincare routine our customers love.', cat: 'How-to', dur: '1:15', views: 27300, likes: 1980, vertical: true, products: [] },
  { id: 'v5', title: 'Why Shoppers Love Limitra', desc: 'Real customers share their delivery experience.', cat: 'Reviews', dur: '1:54', views: 18400, likes: 1450, vertical: false, products: [] },
  { id: 'v6', title: 'BoomBox Speaker, Sound Test', desc: 'Hear it before you buy it. Bass you can feel.', cat: 'Demos', dur: '1:02', views: 22100, likes: 1670, vertical: true, products: [] },
  { id: 'v7', title: 'Power Up, Laptop Setup Guide', desc: 'Set up your new workstation in minutes.', cat: 'How-to', dur: '3:21', views: 14800, likes: 980, vertical: false, products: [] },
  { id: 'v8', title: 'The Limitra Story', desc: 'How we became Nigeria’s premium marketplace.', cat: 'Brand', dur: '2:40', views: 39600, likes: 4100, vertical: false, products: [] },
  { id: 'v9', title: 'Flash Sale, Don’t Miss Out', desc: 'Up to 40% off this week only.', cat: 'Promo', dur: '0:30', views: 71200, likes: 6240, vertical: true, products: [] },
];

export const fmtViews = (n) => n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'K' : '' + n;
export const fmtDuration = (secs) => {
  const s = Math.max(0, Math.round(Number(secs) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
};

export function normalizeVideo(v) {
  if (!v || typeof v !== 'object') return null;
  const durSecs = Number(v.duration_seconds ?? 0);
  const rawProds = Array.isArray(v.tagged_product_ids)
    ? v.tagged_product_ids
    : Array.isArray(v.product_ids)
      ? v.product_ids
      : Array.isArray(v.products)
        ? v.products.map(p => (p && typeof p === 'object' ? p.id : p))
        : [];
  const url = String(v.url || v.video_url || '');
  const poster = String(v.thumbnail_url || v.poster_url || v.poster || VID_POSTER[v.id] || '');
  return {
    id: v.id,
    slug: v.slug || '',
    title: v.title || 'Untitled video',
    desc: v.description || v.desc || '',
    cat: v.category || v.cat || 'Demos',
    url,
    poster,
    duration_seconds: durSecs,
    dur: v.dur || fmtDuration(durSecs),
    views: Number(v.views_count ?? v.views ?? 0),
    likes: Number(v.likes_count ?? v.likes ?? 0),
    shares: Number(v.shares_count ?? v.shares ?? 0),
    is_featured: Boolean(v.is_featured),
    status: v.status || 'published',
    vertical: Boolean(v.vertical),
    products: rawProds.filter(x => x != null && x !== ''),
  };
}

function sendVideoEvent(videoId, eventType, durationWatched) {
  if (typeof videoId !== 'number') return;
  videosApi.event(videoId, {
    event_type: eventType,
    ...(durationWatched != null ? { duration_watched: Math.max(0, Math.round(durationWatched)) } : {}),
  }).catch(() => {});
}

function VideoThumbMedia({ video, className }) {
  const poster = video?.poster || VID_POSTER[video?.id];
  if (poster) {
    return <img src={poster} alt={video?.title || ''} className={className} />;
  }
  if (video?.url) {
    return <video src={video.url} muted playsInline preload="metadata" className={className} style={{ objectFit: 'cover', width: '100%', height: '100%' }} />;
  }
  return <img src="/assets/img/hero-fashion.jpg" alt={video?.title || ''} className={className} />;
}

/* ---- video player: real <video> when url exists, simulated poster fallback for legacy mocks ---- */
export function VideoStage({ video, vertical, autoplay }) {
  const [playing, setPlaying] = useState(!!autoplay);
  const [progress, setProgress] = useState(0);
  const trackedPlayRef = useRef(false);

  useEffect(() => {
    trackedPlayRef.current = false;
  }, [video?.id]);

  useEffect(() => {
    if (video?.url || !playing) return;
    const id = setInterval(() => setProgress(p => (p >= 100 ? 0 : p + 0.6)), 80);
    return () => clearInterval(id);
  }, [playing, video?.url]);

  if (video?.url) {
    return (
      <div className={'vstage' + (vertical ? ' vertical' : '')} style={{ background: '#070c18' }}>
        <video
          key={video.url}
          src={video.url}
          poster={video.poster || VID_POSTER[video.id] || undefined}
          controls
          playsInline
          autoPlay={!!autoplay}
          loop={!!vertical}
          muted={!!(vertical && autoplay)}
          onPlay={() => {
            if (!trackedPlayRef.current) {
              trackedPlayRef.current = true;
              sendVideoEvent(video.id, 'play');
            }
          }}
          onEnded={(e) => sendVideoEvent(video.id, 'complete', e.currentTarget?.duration)}
          style={{ width: '100%', height: '100%', objectFit: vertical ? 'cover' : 'contain', display: 'block' }}
        />
      </div>
    );
  }

  return (
    <div className={'vstage' + (vertical ? ' vertical' : '')} onClick={() => setPlaying(p => !p)}>
      <VideoThumbMedia video={video} className={'vstage-poster' + (playing ? ' playing' : '')} />
      <div className="vstage-scrim" />
      {!playing && <button className="vstage-play" aria-label="Play"><Icon name="play" size={30} fill="currentColor" /></button>}
      {playing && <span className="vstage-live"><Icon name="pause" size={13} fill="currentColor" /> Playing</span>}
      <div className="vstage-bar"><span style={{ width: progress + '%' }} /></div>
    </div>
  );
}

/* ---- product tag chips shown over a video ---- */
function VideoProductTags({ ids, onShop }) {
  const { addToCart, toast } = useStore();
  const prods = (ids || []).map(id => byId(id)).filter(Boolean);
  if (!prods.length) return null;
  return (
    <div className="vtags">
      {prods.map(p => (
        <div className="vtag" key={p.id}>
          <span className="vtag-thumb"><Thumb product={p} src={REAL_IMG[p.id]} /></span>
          <div className="vtag-info"><b>{p.name}</b><span>{naira(p.price)}</span></div>
          <button className="vtag-cta" onClick={() => { addToCart(p, {}, 1); toast('Added to cart'); }}><Icon name="cart" size={14} /> Shop</button>
        </div>
      ))}
    </div>
  );
}

/* ---- lightbox player for hub/featured ---- */
export function VideoModal({ video, onClose, autoplay }) {
  const { go } = useStore();
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey); document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [onClose]);
  return (
    <div className="vmodal-overlay" onMouseDown={onClose}>
      <div className="vmodal" onMouseDown={e => e.stopPropagation()}>
        <button className="vmodal-x" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        <VideoStage video={video} autoplay={autoplay} />
        <div className="vmodal-info">
          <span className="vcat-pill">{video.cat}</span>
          <h3>{video.title}</h3>
          <p className="muted">{video.desc}</p>
          <div className="vmodal-meta"><span><Icon name="eye" size={14} /> {fmtViews(video.views)} views</span><span><Icon name="heart" size={14} /> {fmtViews(video.likes)}</span><span>{video.dur}</span></div>
          <VideoProductTags ids={video.products} />
          <div className="vmodal-actions">
            <VideoShare video={video} />
          </div>
        </div>
      </div>
    </div>
  );
}

function VideoShare({ video, compact }) {
  const { toast } = useStore();
  const url = typeof window !== 'undefined' ? `${window.location.origin}/videos/${video.id}` : `https://limitra.com.ng/videos/${video.id}`;
  const msg = `Watch "${video.title}" on Limitra, ${url}`;
  const enc = encodeURIComponent;
  const opts = [
    ['whatsapp', 'WhatsApp', `https://wa.me/?text=${enc(msg)}`],
    ['facebook', 'Facebook', `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`],
    ['x', 'X', `https://twitter.com/intent/tweet?text=${enc(msg)}`],
    ['instagram', 'Instagram', 'https://www.instagram.com/', true],
    ['tiktok', 'TikTok', 'https://www.tiktok.com/', true],
  ];
  return (
    <div className="vshare">
      {opts.map(([k, label, href, copyFirst]) => (
        <button key={k} className={'vshare-btn ' + k} title={'Share on ' + label} onClick={async () => { if (copyFirst) { try { await navigator.clipboard.writeText(url); toast('Link copied, paste it in ' + label); } catch (e) {} } window.open(href, '_blank', 'noopener'); trackShare(video.id, k, 'video-share'); sendVideoEvent(video.id, 'share'); }}>
          <SocialMark name={label === 'X' ? 'X' : label} size={16} />
        </button>
      ))}
      <button className="vshare-btn copy" title="Copy link" onClick={async () => { try { await navigator.clipboard.writeText(url); } catch (e) {} sendVideoEvent(video.id, 'share'); toast('Video link copied'); }}><Icon name="copy" size={16} /></button>
    </div>
  );
}

/* ---- video card (hub grid) ---- */
function VideoCard({ video, onOpen }) {
  return (
    <button className="vcard" onClick={() => onOpen(video)}>
      <div className="vcard-thumb">
        <VideoThumbMedia video={video} />
        <span className="vcard-play"><Icon name="play" size={20} fill="currentColor" /></span>
        <span className="vcard-dur">{video.dur}</span>
        {video.products.length > 0 && <span className="vcard-shop"><Icon name="bag" size={11} /> Shoppable</span>}
      </div>
      <div className="vcard-body">
        <span className="vcat-pill sm">{video.cat}</span>
        <b>{video.title}</b>
        <small className="muted"><Icon name="eye" size={12} /> {fmtViews(video.views)} views</small>
      </div>
    </button>
  );
}

/* ---- short-form vertical reels feed ---- */
function Reel({ video, liked, onLike }) {
  const ref = useRef(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const io = new IntersectionObserver((es) => es.forEach(e => setInView(e.isIntersecting && e.intersectionRatio > 0.6)), { threshold: [0, 0.6, 1] });
    io.observe(el); return () => io.disconnect();
  }, []);
  return (
    <div className="reel" ref={ref}>
      <VideoStage video={video} vertical autoplay={inView} key={video.id + (inView ? '-on' : '-off')} />
      <div className="reel-overlay">
        <div className="reel-info">
          <span className="vcat-pill">{video.cat}</span>
          <b>{video.title}</b>
          <p>{video.desc}</p>
          <VideoProductTags ids={video.products} />
        </div>
        <div className="reel-rail">
          <button className={'reel-act' + (liked ? ' on' : '')} onClick={() => onLike(video.id)}>
            <Icon name="heart" size={24} fill={liked ? 'currentColor' : 'none'} /><small>{fmtViews(video.likes + (liked ? 1 : 0))}</small>
          </button>
          <VideoShare video={video} />
        </div>
      </div>
    </div>
  );
}

export function ReelsFeed({ onClose, startId, videos }) {
  const source = Array.isArray(videos) && videos.length ? videos : VIDEOS;
  const verticalList = source.filter(v => v.vertical);
  const reels = verticalList.length ? verticalList : source;
  const [liked, setLiked] = useState({});
  const scrollRef = useRef(null);
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey); document.body.style.overflow = 'hidden';
    // scroll to the starting reel
    const el = scrollRef.current;
    if (el && startId) {
      const i = reels.findIndex(v => v.id === startId);
      if (i > 0) el.scrollTop = el.clientHeight * i;
    }
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [onClose, reels, startId]);
  const toggleLike = (id) => {
    setLiked(l => {
      const next = !l[id];
      if (next) sendVideoEvent(id, 'like');
      return { ...l, [id]: next };
    });
  };
  return (
    <div className="reels-overlay">
      <button className="reels-x" onClick={onClose} aria-label="Close"><Icon name="close" size={22} /></button>
      <div className="reels-scroll" ref={scrollRef}>
        {reels.map(v => (
          <Reel key={v.id} video={v} liked={!!liked[v.id]} onLike={toggleLike} />
        ))}
      </div>
    </div>
  );
}

/* ---- Videos hub page ---- */
export function VideosPage() {
  const copy = usePageCopy('videos');
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cat, setCat] = useState('All');
  const [categories, setCategories] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [error, setError] = useState(false);
  const [modal, setModal] = useState(null);
  const [reels, setReels] = useState(null);

  useEffect(() => {
    let active = true;
    videosApi.list({ per_page: 24, page, category: cat === 'All' ? undefined : cat })
      .then((res) => {
        if (!active) return;
        const items = res?.items ?? res?.data?.items ?? res?.data ?? [];
        const mapped = Array.isArray(items) ? items.map(normalizeVideo).filter(Boolean) : [];
        setVideos(mapped);
        setPages(res?.pagination?.last_page ?? 1);
        setCategories(res?.categories ?? []);
      })
      .catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [cat, page]);

  const cats = ['All', ...new Set([...categories, ...videos.map(v => v.cat).filter(Boolean)])];
  const changePage = (value) => { setLoading(true); setError(false); setPage(value); };
  const reelCount = videos.filter(v => v.vertical).length || videos.length;
  return (
    <div className="page page-fade">
      <section className="vhub-hero">
        <div className="wrap">
          <span className="badge badge-soft" style={{ marginBottom: 14 }}><Icon name="video" size={14} />{" " + copy("limitra-videos")}</span>
          <h1>{copy("see-it-love-it-shop-it")}</h1>
          <p className="muted">{copy("product-demos-unboxings-reviews-and-how-to")}</p>
          <div className="vhub-cta">
            <button className="btn btn-primary btn-lg" disabled={!videos.length} onClick={() => setReels({ start: null })}><Icon name="play" size={18} fill="currentColor" />{" " + copy("watch-reels")}</button>
            <span className="vhub-reelcount">{reelCount}{" " + copy("short-videos")}</span>
          </div>
        </div>
      </section>
      <div className="wrap">
        <div className="vcat-tabs">
          {cats.map(c => <button key={c} className={'vcat-tab' + (cat === c ? ' on' : '')} onClick={() => { if (c !== cat) { setCat(c); changePage(1); } }}>{c}</button>)}
        </div>
        {loading ? (
          <div className="page-loader" style={{ minHeight: '35vh' }}><div className="page-loader-spinner" /><span>{copy("loading-videos")}</span></div>
        ) : error ? (
          <p role="alert">{copy("videos-could-not-be-loaded-refresh-the")}</p>
        ) : videos.length === 0 ? (
          <p className="muted" style={{ padding: '40px 0', textAlign: 'center' }}>{copy("no-videos-available-yet")}</p>
        ) : (
          <div className="vgrid">
            {videos.map(v => <VideoCard key={v.id} video={v} onOpen={v.vertical ? () => setReels({ start: v.id }) : setModal} />)}
          </div>
        )}
        {pages > 1 && (
          <nav className="row" style={{ gap: 12, justifyContent: 'center', margin: '20px 0' }} aria-label="Video pages">
            <button className="btn btn-outline" disabled={loading || page <= 1} onClick={() => changePage(page - 1)}>{copy("previous")}</button>
            <span>{copy("page") + " "}{page}{" " + copy("of") + " "}{pages}</span>
            <button className="btn btn-outline" disabled={loading || page >= pages} onClick={() => changePage(page + 1)}>{copy("next")}</button>
          </nav>
        )}
      </div>
      {modal && <VideoModal video={modal} onClose={() => setModal(null)} />}
      {reels && <ReelsFeed videos={videos} startId={reels.start} onClose={() => setReels(null)} />}
    </div>
  );
}

export function VideoDetail({ record }) {
  const video = normalizeVideo(record);
  return (
    <section className="wrap sec">
      <h1>{video.title}</h1>
      <VideoStage video={video} />
      {video.desc && <p>{video.desc}</p>}
      <VideoProductTags ids={video.products} />
      <VideoShare video={video} />
    </section>
  );
}

/* ---- homepage featured video ---- */
function HighlightCard({ video, onOpen }) {
  const [hover, setHover] = useState(false);
  const [prog, setProg] = useState(0);
  useEffect(() => {
    if (!hover || video.url) return;
    const id = setInterval(() => setProg(p => (p >= 100 ? 0 : p + 1.2)), 80);
    return () => clearInterval(id);
  }, [hover, video.url]);
  return (
    <button className={'vhl' + (hover ? ' playing' : '')} onClick={onOpen} onMouseEnter={() => setHover(true)} onMouseLeave={() => { setHover(false); setProg(0); }}>
      <div className="vhl-media">
        {hover && video.url ? (
          <video
            key={video.url}
            src={video.url}
            poster={video.poster || undefined}
            className="vhl-video"
            autoPlay
            muted
            loop
            playsInline
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              if (el.duration > 0) setProg((el.currentTime / el.duration) * 100);
            }}
          />
        ) : (
          <VideoThumbMedia video={video} className="vhl-img" />
        )}
        <span className="vhl-scrim" />
        {!(hover && video.url) && (
          <span className="vhl-play">{hover ? <Icon name="pause" size={16} fill="currentColor" /> : <Icon name="play" size={18} fill="currentColor" />}</span>
        )}
        <span className="vcat-pill sm vhl-cat">{video.cat}</span>
        <span className="vcard-dur">{video.dur}</span>
        {hover && <span className="vhl-bar"><span style={{ width: prog + '%' }} /></span>}
      </div>
      <div className="vhl-body">
        <b>{video.title}</b>
        <small className="muted"><Icon name="eye" size={12} /> {fmtViews(video.views)} views · <Icon name="heart" size={12} /> {fmtViews(video.likes)}</small>
      </div>
    </button>
  );
}

export function FeaturedVideo({ videos }) {
  const { go } = useStore();
  const [modal, setModal] = useState(null);
  const mainVideoRef = useRef(null);

  const list = Array.isArray(videos) ? videos : [];
  const v = list.find(x => x.is_featured) || list[0];

  useEffect(() => {
    if (!v?.url || modal || !mainVideoRef.current) return;
    mainVideoRef.current.muted = true;
    mainVideoRef.current.play().catch(() => {});
  }, [v?.url, modal]);

  if (!v) return null;
  const highlights = list.filter(x => x.id !== v.id).slice(0, 3);
  const startMainVideo = () => setModal(v);
  return (
    <section className="sec" style={{ paddingTop: 40 }}>
      <div className="wrap">
        <div className="fvideo">
          <div className="fvideo-media" onClick={startMainVideo}>
            {v.url && !modal ? (
              <video
                ref={mainVideoRef}
                key={v.url}
                src={v.url}
                poster={v.poster || undefined}
                autoPlay
                muted
                loop
                playsInline
                aria-hidden="true"
              />
            ) : (
              <>
                <VideoThumbMedia video={v} />
                <span className="fvideo-scrim" />
                <button className="fvideo-play" aria-label="Play main video" onClick={(e) => { e.stopPropagation(); startMainVideo(); }}><Icon name="play" size={34} fill="currentColor" /></button>
              </>
            )}
            <span className="vcard-dur">{v.dur}</span>
          </div>
          <div className="fvideo-body">
            <span className="eyebrow">Featured · {v.cat}</span>
            <h2>{v.title}</h2>
            <p className="muted">{v.desc || 'Watch our featured product spotlight and tap through to explore more videos.'}</p>
            <div className="fvideo-actions">
              <button className="btn btn-primary btn-lg" onClick={startMainVideo}><Icon name="play" size={18} fill="currentColor" /> Watch now</button>
              <button className="btn btn-outline btn-lg" onClick={() => go('videos')}>Browse all videos</button>
            </div>
          </div>
        </div>
        {highlights.length > 0 && (
          <div className="vhighlights">
            {highlights.map(hv => (
              <HighlightCard key={hv.id} video={hv} onOpen={() => setModal(hv)} />
            ))}
          </div>
        )}
      </div>
      {modal && <VideoModal video={modal} autoplay onClose={() => setModal(null)} />}
    </section>
  );
}
