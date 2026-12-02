export const HERO_CONTENT_SLUG = 'home-hero';

export const DEFAULT_HERO_SLIDES = [
  {
    plain: true,
    mediaType: 'image',
    alt: 'Limitra Black Friday — up to 50% off, shop now',
    cta: 'Shop Now',
    route: ['shop', 'deals'],
    img: '/assets/img/hero-blackfriday.gif',
    video: '',
    poster: '',
    eyebrow: '',
    title: ['', '', ''],
    body: '',
    primary: ['Shop Now', 'shop', 'deals'],
    secondary: ['', 'shop', 'all', ''],
  },
  {
    plain: false,
    mediaType: 'image',
    eyebrow: 'Welcome to Limitra',
    title: ['Where taste meets', 'commerce', '.'],
    body: 'Discover curated products and exclusive drops or apply to launch your own brand, or celebrity microstore.',
    primary: ['Shop Now', 'shop', 'all'],
    secondary: ['Become an Affiliate', 'affiliate', null, 'user'],
    img: '/assets/img/hero-fashion.jpg',
    video: '',
    poster: '',
  },
  {
    plain: false,
    mediaType: 'image',
    eyebrow: 'Curated Essentials',
    title: ['Luxury & Everyday', 'Icons', ', Vetted for You.'],
    body: 'Discover authentic skincare, signature scents, and lifestyle staples handpicked by voices you trust.',
    primary: ['Beauty and Care', 'shop', 'beauty'],
    secondary: ['Top Picks', 'shop', 'all', 'star'],
    img: '/assets/img/hero-cosmetics.jpg',
    video: '',
    poster: '',
  },
  {
    plain: false,
    mediaType: 'image',
    eyebrow: 'For Creators & Brands',
    title: ['Your Taste. Your', 'Storefront', '. No Friction'],
    body: 'Launch a custom microstore in minutes, curate your favorite gear or sell your own line with seamless local payments and delivery.',
    primary: ['See Microstores', 'microstores'],
    secondary: ['How it works', 'microstores', null, 'gear'],
    img: '/assets/img/hero-microstores.jpg',
    video: '',
    poster: '',
  },
];

export function isVideoSlide(slide) {
  if (!slide) return false;
  if (slide.mediaType === 'video' || slide.video) return true;
  return /\.(mp4|webm|mov)(\?|$)/i.test(slide.img || '');
}

export function normalizeHeroSlide(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const title = Array.isArray(s.title)
    ? [String(s.title[0] ?? ''), String(s.title[1] ?? ''), String(s.title[2] ?? '')]
    : [String(s.title ?? ''), '', ''];
  const primary = Array.isArray(s.primary)
    ? [String(s.primary[0] ?? 'Shop Now'), String(s.primary[1] ?? 'shop'), s.primary[2] ?? 'all']
    : [String(s.cta ?? 'Shop Now'), String(s.route?.[0] ?? 'shop'), s.route?.[1] ?? 'all'];
  const secondary = Array.isArray(s.secondary)
    ? [String(s.secondary[0] ?? ''), String(s.secondary[1] ?? 'shop'), s.secondary[2] ?? null, String(s.secondary[3] ?? '')]
    : ['', 'shop', null, ''];

  return {
    plain: Boolean(s.plain),
    mediaType: isVideoSlide(s) ? 'video' : 'image',
    img: String(s.img ?? ''),
    video: String(s.video ?? ''),
    poster: String(s.poster ?? ''),
    alt: String(s.alt ?? ''),
    pos: s.pos ? String(s.pos) : '',
    eyebrow: String(s.eyebrow ?? ''),
    title,
    body: String(s.body ?? ''),
    cta: String(s.cta ?? primary[0] ?? 'Shop Now'),
    route: Array.isArray(s.route) ? s.route : [primary[1], primary[2]],
    primary,
    secondary,
    offer: Array.isArray(s.offer) && s.offer.length === 3 ? s.offer : null,
  };
}

export function parseHeroSlides(entryOrBody) {
  if (!entryOrBody) return DEFAULT_HERO_SLIDES;
  let raw = entryOrBody?.body !== undefined ? entryOrBody.body : entryOrBody;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return DEFAULT_HERO_SLIDES;
    }
  }
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.slides) ? raw.slides : null;
  if (!list || list.length === 0) return DEFAULT_HERO_SLIDES;
  const normalized = list
    .map(normalizeHeroSlide)
    .filter((s) => Boolean(s.img || s.video));
  return normalized.length > 0 ? normalized : DEFAULT_HERO_SLIDES;
}

export const HOME_CARDS_CONTENT_SLUG = 'home-cards';

export const DEFAULT_HOME_CARDS = {
  trending: {
    eyebrow: 'Trending',
    title: 'Latest phones',
    cta: 'Explore',
    route: 'shop',
    param: 'phones',
    cls: 'tone-primary',
    img: '/assets/img/ip17-orange-front.webp',
  },
  saveBig: {
    eyebrow: 'Save big',
    title: 'Beauty deals',
    cta: 'Shop deals',
    route: 'shop',
    param: 'beauty',
    cls: 'tone-navy',
    img: '/assets/img/hero-cosmetics.jpg',
  },
  newSeason: {
    eyebrow: 'New season',
    title: 'Sound that moves you',
    body: 'Premium ANC headphones & earbuds from ₦64,000',
    cta: 'Shop audio',
    route: 'shop',
    param: 'electronics',
    img: '/assets/img/hero-audio.jpg',
  },
  workAndPlay: {
    eyebrow: 'Work & play',
    title: 'Power up your setup',
    body: 'Laptops, monitors & desktops with student deals',
    cta: 'Shop computing',
    route: 'shop',
    param: 'computing',
    img: '/assets/img/hero-tech.jpg',
  },
};

export function parseHomeCards(entryOrBody) {
  if (!entryOrBody) return DEFAULT_HOME_CARDS;
  let raw = entryOrBody?.body !== undefined ? entryOrBody.body : entryOrBody;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return DEFAULT_HOME_CARDS;
    }
  }
  if (!raw || typeof raw !== 'object') return DEFAULT_HOME_CARDS;
  const out = {};
  Object.keys(DEFAULT_HOME_CARDS).forEach((key) => {
    const def = DEFAULT_HOME_CARDS[key];
    const src = raw[key] && typeof raw[key] === 'object' ? raw[key] : {};
    out[key] = { ...def, ...src, img: String(src.img || def.img) };
  });
  return out;
}

export const AUTH_MODAL_CONTENT_SLUG = 'auth-modal';

export const DEFAULT_AUTH_MODAL = {
  img: '/assets/img/auth-aside.jpg',
};

export function parseAuthModal(entryOrBody) {
  if (!entryOrBody) return DEFAULT_AUTH_MODAL;
  let raw = entryOrBody?.body !== undefined ? entryOrBody.body : entryOrBody;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return DEFAULT_AUTH_MODAL;
    }
  }
  if (!raw || typeof raw !== 'object') return DEFAULT_AUTH_MODAL;
  return {
    img: String(raw.img || DEFAULT_AUTH_MODAL.img),
  };
}
