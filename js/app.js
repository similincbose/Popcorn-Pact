/* Popcorn Pact — Movie Tracker (vanilla JS, no build step) */
'use strict';

const API = 'https://api.themoviedb.org/3';
// Pictures: on the live site they're served through our own domain (/img/… → image.tmdb.org, see vercel.json),
// so browser extensions or tracking protection that block third-party images can't hide them.
// The plain local server has no rewrite, so local development loads them from TMDB directly.
const IMG = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) ? 'https://image.tmdb.org/t/p/' : '/img/';
const KEY_STORE = 'reelmark.apiKey';
const LIB_STORE = 'reelmark.library';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const app = $('#app');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const year = (d) => (d ? d.slice(0, 4) : '—');
const fmtDate = (d) => (d ? new Date(d + 'T00:00:00').toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : 'TBA');
const fmtRuntime = (m) => (m ? `${Math.floor(m / 60)}h ${m % 60}m` : null);

/* ---------- Icons ---------- */
const I = {
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  bookmark: '<svg viewBox="0 0 24 24"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="m12 2.8 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.6l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  chevron: '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
  calendar: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  film: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4M3 12h18"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  key: '<svg viewBox="0 0 24 24"><circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M15 8l2 2"/></svg>',
  alert: '<svg viewBox="0 0 24 24"><path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/></svg>',
  trend: '<svg viewBox="0 0 24 24"><path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  grid: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>',
  rows: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/></svg>',
};

/* ---------- TMDB API ---------- */
// Where requests go, in order:
//   1. a key the visitor saved in this browser (key dialog)       → TMDB directly
//   2. a key in js/config.js (local development only, gitignored) → TMDB directly
//   3. otherwise the site's own /api/tmdb proxy (Vercel), which adds the key from
//      the TMDB_API_KEY environment variable, so the key never reaches the browser.
const BUILT_IN_KEY = (window.REELMARK_CONFIG?.tmdbKey || '').trim();
const ON_LOCALHOST = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const getKey = () => localStorage.getItem(KEY_STORE) || BUILT_IN_KEY;
const cache = new Map();

class ApiError extends Error {
  constructor(code, msg) { super(msg || code); this.code = code; }
}

async function tmdb(path, params = {}, key = getKey()) {
  const viaProxy = !key;
  const headers = { accept: 'application/json' };
  let url;
  if (viaProxy) {
    url = new URL('/api/tmdb', location.origin);
    url.searchParams.set('path', path);
  } else {
    url = new URL(API + path);
    // v4 "Read Access Token" is a JWT (starts with eyJ); v3 API key is a 32-char hex string.
    if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
    else url.searchParams.set('api_key', key);
  }
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);

  const ck = url.toString() + (headers.Authorization || '');
  if (cache.has(ck)) return cache.get(ck);
  const req = fetch(url, { headers })
    .catch(() => { throw new ApiError('NETWORK', 'Could not reach TMDB. Check your connection.'); })
    .then(async (res) => {
      if (viaProxy) {
        // No proxy here (e.g. a plain local file server) → ask for a key instead.
        if (!(res.headers.get('content-type') || '').includes('json')) throw new ApiError('NO_KEY');
        if (res.status === 500) {
          const body = await res.json().catch(() => ({}));
          if (body.code === 'MISSING_KEY' || body.code === 'INVALID_KEY') throw new ApiError('SERVER_KEY', body.error);
        }
      }
      if (res.status === 401) throw new ApiError('BAD_KEY', 'Your TMDB key was rejected.');
      if (res.status === 404) throw new ApiError('NOT_FOUND', 'Not found.');
      if (!res.ok) throw new ApiError('HTTP', `TMDB returned an error (${res.status}).`);
      return res.json();
    });
  cache.set(ck, req);
  req.catch(() => cache.delete(ck));
  return req;
}

let genreMap = null;
async function getGenres() {
  if (!genreMap) {
    const { genres } = await tmdb('/genre/movie/list');
    genreMap = new Map(genres.map((g) => [g.id, g.name]));
  }
  return genreMap;
}

/* ---------- Personal library (localStorage) ---------- */
const lib = {
  data: (() => { try { return JSON.parse(localStorage.getItem(LIB_STORE)) || {}; } catch { return {}; } })(),
  get(id) { return this.data[id]; },
  all() { return Object.values(this.data); },
  save() { localStorage.setItem(LIB_STORE, JSON.stringify(this.data)); updateCounts(); },
  snap(m) {
    return { id: m.id, title: m.title, poster_path: m.poster_path, backdrop_path: m.backdrop_path, release_date: m.release_date, vote_average: m.vote_average, genre_ids: m.genre_ids || (m.genres || []).map((g) => g.id) };
  },
  ensure(m) {
    if (!this.data[m.id]) this.data[m.id] = { ...this.snap(m), status: 'watchlist', rating: null, addedAt: Date.now(), watchedAt: null };
    return this.data[m.id];
  },
  toggleList(m) {
    if (this.data[m.id]) { delete this.data[m.id]; toast('Removed from My List'); }
    else { this.ensure(m); toast('Added to Watchlist'); }
    this.save();
  },
  toggleWatched(m) {
    const e = this.ensure(m);
    if (e.status === 'watched') { e.status = 'watchlist'; e.watchedAt = null; toast('Moved back to Watchlist'); }
    else { e.status = 'watched'; e.watchedAt = Date.now(); toast('Marked as watched'); }
    this.save();
  },
  rate(m, r) {
    const e = this.ensure(m);
    e.rating = r || null;
    if (r && e.status !== 'watched') { e.status = 'watched'; e.watchedAt = Date.now(); }
    this.save();
    toast(r ? `Rated ${r}/5 — saved as watched` : 'Rating cleared');
  },
};

/* Every movie object we've rendered, so click handlers can look it up by id. */
const seen = new Map();

function updateCounts() {
  const n = lib.all().filter((e) => e.status === 'watchlist').length;
  $$('[data-count]').forEach((el) => (el.textContent = n || ''));
}

/* ---------- UI helpers ---------- */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.innerHTML = I.check + esc(msg);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

const img = (path, size, alt, cls = '') =>
  path ? `<img src="${IMG}${size}${path}" alt="${esc(alt)}" loading="lazy" decoding="async" class="${cls}" onload="this.classList.add('loaded')">` : '';

const miniStars = (r) => (r ? `<span class="mini-stars" aria-label="Your rating ${r} of 5">${'★'.repeat(r)}</span>` : '');

function card(m) {
  seen.set(m.id, m);
  const e = lib.get(m.id);
  const status = e ? `<span class="badge-status ${e.status}">${e.status === 'watched' ? 'Watched' : 'Watchlist'}</span>` : '';
  return `<article class="card" data-card="${m.id}">
    <a href="#/movie/${m.id}" class="card-link">
      <div class="poster">
        ${m.poster_path ? img(m.poster_path, 'w342', m.title) : `<div class="no-poster"><div>${I.film}${esc(m.title)}</div></div>`}
        ${m.vote_average ? `<span class="badge-rating">${I.star}${m.vote_average.toFixed(1)}</span>` : ''}
        ${status}
      </div>
      <h3 class="card-title">${esc(m.title)}</h3>
      <p class="card-meta"><span>${year(m.release_date)}</span>${miniStars(e?.rating)}</p>
    </a>
    <button type="button" class="card-add ${e ? 'is-on' : ''}" data-action="toggle-list" data-id="${m.id}"
      aria-pressed="${!!e}" aria-label="${e ? 'Remove from' : 'Add to'} My List: ${esc(m.title)}" title="${e ? 'Remove from My List' : 'Add to Watchlist'}">
      ${e ? I.check : I.plus}
    </button>
  </article>`;
}

const skeletonCards = (n) => Array.from({ length: n }, () => '<div class="skel-card"><div class="skel"></div><div class="skel skel-line"></div><div class="skel skel-line short"></div></div>').join('');

function section(title, body, extra = '') {
  return `<section class="section"><div class="section-head"><h2>${title}</h2>${extra}</div>${body}</section>`;
}

const rowNav = `<div class="row-nav">
  <button type="button" class="icon-btn" data-action="scroll-row" data-dir="-1" aria-label="Scroll left">${I.back}</button>
  <button type="button" class="icon-btn" data-action="scroll-row" data-dir="1" aria-label="Scroll right">${I.chevron}</button></div>`;

function rowSection(title, inner, { extra = '', id = '', cls = '' } = {}) {
  return section(title, `<div class="row ${cls}"${id ? ` id="${id}"` : ''}>${inner}</div>`, `<div class="section-tools">${extra}${rowNav}</div>`);
}

const genreNames = (m, n = 2) => (m.genre_ids || []).slice(0, n).map((id) => genreMap?.get(id)).filter(Boolean).join(', ');

function rankItem(m, i) {
  seen.set(m.id, m);
  const g = genreNames(m, 1);
  return `<li><a class="rank-item" href="#/movie/${m.id}">
    <span class="rank-n">${i + 1}</span>
    <span class="rank-img">${img(m.poster_path, 'w92', m.title, 'loaded')}</span>
    <span class="rank-text"><strong>${esc(m.title)}</strong><small>${year(m.release_date)}${g ? ' · ' + esc(g) : ''}</small></span>
    <span class="rank-score">${I.star}${(m.vote_average || 0).toFixed(1)}</span>
  </a></li>`;
}

function starsHtml(m, size = '') {
  const r = lib.get(m.id)?.rating || 0;
  return `<div class="stars ${size}" role="radiogroup" aria-label="Your rating for ${esc(m.title)}">
    ${[1, 2, 3, 4, 5].map((n) => `<button type="button" role="radio" aria-checked="${n === r}" aria-label="${n} star${n > 1 ? 's' : ''}"
      class="${n <= r ? 'on' : ''}" data-action="rate" data-id="${m.id}" data-rating="${n}">${I.star}</button>`).join('')}
  </div>`;
}

function stateBlock({ icon = I.info, title, text, actions = '' }) {
  return `<div class="state"><div class="state-icon">${icon}</div><h2>${title}</h2><p>${text}</p>${actions}</div>`;
}

function errorView(err) {
  if (err.code === 'NO_KEY') return welcomeView();
  if (err.code === 'BAD_KEY') {
    return stateBlock({ icon: I.key, title: 'Your TMDB key didn’t work', text: 'TMDB rejected the key saved in this browser. Paste a valid API key or Read Access Token to continue.',
      actions: '<button class="btn btn-primary" data-action="open-key">Update API key</button>' });
  }
  if (err.code === 'SERVER_KEY') {
    return stateBlock({ icon: I.key, title: 'This site isn’t connected to TMDB yet', text: `${esc(err.message)} Set it in Vercel → Project → Settings → Environment Variables, then redeploy.`,
      actions: '<button class="btn btn-primary" data-action="retry">Try again</button><button class="btn btn-ghost" data-action="open-key">Use my own key</button>' });
  }
  if (err.code === 'NOT_FOUND') {
    return stateBlock({ icon: I.film, title: 'Movie not found', text: 'This movie may have been removed from TMDB.', actions: '<a class="btn btn-primary" href="#/">Back to Home</a>' });
  }
  return stateBlock({ icon: I.alert, title: 'Something went wrong', text: esc(err.message || 'Please try again.'),
    actions: '<button class="btn btn-primary" data-action="retry">Try again</button>' });
}

function welcomeView() {
  return `<div class="welcome">
    <div>
      <span class="eyebrow">${I.film} Your personal movie tracker</span>
      <h1 style="margin-top:14px">Every film you want to see, <em>in one place.</em></h1>
      <p>Explore trending and popular movies, search anything, build your watchlist, and rate what you’ve watched. Connect a free TMDB API key to get started.</p>
      <button class="btn btn-primary" data-action="open-key">${I.key} Connect TMDB</button>
    </div>
    <div class="feature-list">
      <div class="feature">${I.trend}<div><strong>Discover what’s hot</strong><span>Trending today, this week, popular and top rated.</span></div></div>
      <div class="feature">${I.search}<div><strong>Search &amp; filter</strong><span>Find any movie and browse by genre.</span></div></div>
      <div class="feature">${I.bookmark}<div><strong>Track your watchlist</strong><span>Save movies, mark them watched, rate them 1–5 stars.</span></div></div>
    </div>
  </div>`;
}

/* ---------- Router ---------- */
let renderToken = 0;
let loadMore = null;

function parseHash() {
  const h = location.hash.slice(1) || '/';
  const [path, qs = ''] = h.split('?');
  return { parts: path.split('/').filter(Boolean), params: new URLSearchParams(qs) };
}

async function route({ keepScroll = false } = {}) {
  const token = ++renderToken;
  loadMore = null;
  const { parts, params } = parseHash();
  const view = parts[0] || 'home';

  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === view));
  if (view !== 'search') $('#searchInput').value = '';
  if (!keepScroll) window.scrollTo(0, 0);

  const views = { home: viewHome, discover: viewDiscover, search: viewSearch, list: viewList, movie: viewMovie };
  const fn = views[view];
  if (!fn) { app.innerHTML = stateBlock({ icon: I.alert, title: 'Page not found', text: 'That page doesn’t exist.', actions: '<a class="btn btn-primary" href="#/">Go Home</a>' }); return; }


  try {
    await fn({ parts, params, isCurrent: () => token === renderToken });
  } catch (err) {
    if (token !== renderToken) return;
    console.error(err);
    app.innerHTML = errorView(err);
  }
}

const setTitle = (t) => (document.title = t ? `${t} · Popcorn Pact` : 'Popcorn Pact — Movie Tracker');

/* Paginated grid used by Search & Discover. */
async function pagedGrid({ fetchPage, isCurrent, emptyHtml, countEl }) {
  const grid = $('#grid');
  const moreWrap = $('#more');
  let page = 0, totalPages = 1;

  async function next() {
    page += 1;
    const btn = moreWrap.querySelector('button');
    if (btn) { btn.disabled = true; btn.textContent = 'Loading…'; }
    const data = await fetchPage(page);
    if (!isCurrent()) return;
    totalPages = Math.min(data.total_pages || 1, 500);
    const results = (data.results || []).filter((m) => m.title);
    if (page === 1) {
      grid.innerHTML = results.length ? '' : '';
      if (!results.length) { grid.outerHTML = emptyHtml; moreWrap.innerHTML = ''; if (countEl) countEl.textContent = ''; return; }
      if (countEl) countEl.textContent = `${(data.total_results || 0).toLocaleString()} movies`;
    }
    grid.insertAdjacentHTML('beforeend', results.map(card).join(''));
    moreWrap.innerHTML = page < totalPages ? '<button class="btn btn-secondary" data-action="more">Load more</button>' : '';
  }
  loadMore = () => next().catch((err) => { if (isCurrent()) toast(err.message); });
  await next();
}

/* ---------- Views ---------- */
const hero = { list: [], i: 0 };

function heroBody(m, i) {
  const g = genreNames(m, 3).replace(/, /g, ' · ');
  return `<span class="eyebrow">${I.trend} #${i + 1} trending this week</span>
    <h1>${esc(m.title)}</h1>
    <div class="hero-meta">
      <span class="badge-rating" style="position:static">${I.star}${m.vote_average ? m.vote_average.toFixed(1) : 'New'}</span>
      <span>${year(m.release_date)}</span>${g ? `<span>${esc(g)}</span>` : ''}
    </div>
    <p class="hero-overview">${esc(m.overview)}</p>
    <div class="hero-actions">
      <a class="btn btn-primary" href="#/movie/${m.id}">${I.info} View details</a>
      <span data-hero-btn>${heroListBtn(m)}</span>
    </div>`;
}

function setHero(i) {
  const root = $('.hero');
  if (!root || !hero.list.length) return;
  hero.i = (i + hero.list.length) % hero.list.length;
  $$('.hero-slide', root).forEach((el, n) => { el.classList.toggle('active', n === hero.i); el.setAttribute('aria-hidden', n !== hero.i); });
  $$('[data-action="hero"]', root).forEach((el) => {
    const on = Number(el.dataset.index) === hero.i;
    el.classList.toggle('active', on);
    el.setAttribute('aria-current', on);
  });
  $('#heroBody').outerHTML = `<div class="hero-body" id="heroBody">${heroBody(hero.list[hero.i], hero.i)}</div>`;
}

async function viewHome({ isCurrent }) {
  setTitle('');
  app.innerHTML = `<div class="skel skel-hero"></div>${section('Trending', `<div class="row">${skeletonCards(8)}</div>`)}`;

  const [trending, popular, topRated, upcoming, nowPlaying] = await Promise.all([
    tmdb('/trending/movie/week'),
    tmdb('/movie/popular'),
    tmdb('/movie/top_rated'),
    tmdb('/movie/upcoming'),
    tmdb('/movie/now_playing'),
    getGenres(),
  ]);
  if (!isCurrent()) return;

  const clean = (l) => l.results.filter((m) => m.title);
  const withArt = clean(trending).filter((m) => m.backdrop_path);
  hero.list = (withArt.length >= 3 ? withArt : clean(trending)).slice(0, 5);
  hero.i = 0;
  hero.list.forEach((m) => seen.set(m.id, m));
  const seeAll = (href) => `<a class="see-all" href="${href}">See all ${I.chevron}</a>`;

  app.innerHTML = `
    <section class="hero" aria-roledescription="carousel" aria-label="Featured movies">
      ${hero.list.map((m, i) => `<div class="hero-slide ${i === 0 ? 'active' : ''}" aria-hidden="${i !== 0}">
        <div class="hero-bg">${m.backdrop_path ? `<img src="${IMG}w1280${m.backdrop_path}" alt=""${i ? ' loading="lazy"' : ''}>` : ''}</div>
      </div>`).join('')}
      <div class="hero-inner">
        <div>
          <div class="hero-body" id="heroBody">${heroBody(hero.list[0], 0)}</div>
          <div class="hero-dots">${hero.list.map((m, i) => `<button type="button" class="${i === 0 ? 'active' : ''}" data-action="hero" data-index="${i}" aria-label="Show ${esc(m.title)}"></button>`).join('')}</div>
        </div>
        <div class="hero-picks-wrap">
          <p class="hero-picks-title">Trending this week</p>
          <ol class="hero-picks">
            ${hero.list.map((m, i) => `<li><button type="button" class="hero-pick ${i === 0 ? 'active' : ''}" data-action="hero" data-index="${i}" aria-current="${i === 0}">
              <span class="hero-pick-n">${String(i + 1).padStart(2, '0')}</span>
              <span class="hero-pick-img">${img(m.poster_path, 'w92', '', 'loaded')}</span>
              <span class="hero-pick-text"><strong>${esc(m.title)}</strong><small>${year(m.release_date)} · ★ ${m.vote_average ? m.vote_average.toFixed(1) : 'New'}</small></span>
            </button></li>`).join('')}
          </ol>
        </div>
      </div>
    </section>

    ${rowSection('Trending', clean(trending).map(card).join(''), { id: 'trendRow', extra: `<div class="seg" role="group" aria-label="Trending period">
        <button type="button" data-action="trend" data-window="day" aria-pressed="false">Today</button>
        <button type="button" data-action="trend" data-window="week" aria-pressed="true">This week</button>
      </div>` })}

    <div class="home-split">
      ${section('Popular now', `<div class="grid grid-popular">${clean(popular).slice(0, 12).map(card).join('')}</div>`, seeAll('#/discover?sort=popularity.desc'))}
      <aside class="section rank-panel" aria-label="Top rated movies">
        <div class="section-head"><h2>Top rated</h2>${seeAll('#/discover?sort=vote_average.desc')}</div>
        <ol class="rank-list">${clean(topRated).slice(0, 10).map(rankItem).join('')}</ol>
      </aside>
    </div>

    ${rowSection('In theaters now', clean(nowPlaying).map(card).join(''))}
    ${rowSection('Coming soon', clean(upcoming).map(card).join(''))}
  `;

  // Auto-advance is driven by the CSS progress bar finishing, so hover-pause just works.
  const heroEl = $('.hero');
  heroEl.hidden = !hero.list.length;
  heroEl.addEventListener('animationend', (e) => {
    if (e.animationName === 'heroProgress' && !matchMedia('(prefers-reduced-motion: reduce)').matches) setHero(hero.i + 1);
  });
}

function heroListBtn(m) {
  const e = lib.get(m.id);
  return `<button type="button" class="btn btn-secondary ${e ? 'is-on' : ''}" data-action="toggle-list" data-id="${m.id}" aria-pressed="${!!e}">
    ${e ? I.check + ' In My List' : I.plus + ' Watchlist'}</button>`;
}

async function viewDiscover({ params, isCurrent }) {
  setTitle('Discover');
  const genre = params.get('genre') || '';
  const sort = params.get('sort') || 'popularity.desc';
  const decade = params.get('decade') || '';
  const thisYear = new Date().getFullYear();
  const decades = Array.from({ length: 8 }, (_, i) => Math.floor(thisYear / 10) * 10 - i * 10);
  const genreLabel = genre && genreMap?.get(Number(genre));

  app.innerHTML = `
    <div class="page-head"><div><h1>${genreLabel ? esc(genreLabel) + ' movies' : 'Discover'}</h1><p>Browse movies by genre, era and rating.</p></div></div>
    <div class="browse-layout">
      <aside class="filter-panel" aria-label="Filters">
        <div class="filter-group">
          <h3><label for="sortSel">Sort by</label></h3>
          <select id="sortSel" class="select">
            ${[['popularity.desc', 'Most popular'], ['vote_average.desc', 'Highest rated'], ['primary_release_date.desc', 'Newest releases'], ['revenue.desc', 'Box office']]
              .map(([v, l]) => `<option value="${v}" ${v === sort ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
        </div>
        <div class="filter-group">
          <h3><label for="decadeSel">Release decade</label></h3>
          <select id="decadeSel" class="select">
            <option value="">Any time</option>
            ${decades.map((d) => `<option value="${d}" ${String(d) === decade ? 'selected' : ''}>${d}s</option>`).join('')}
          </select>
        </div>
        <div class="filter-group wide">
          <h3>Genre</h3>
          <div class="chips" id="genreChips" role="group" aria-label="Genres"><span class="chip">Loading…</span></div>
        </div>
        ${genre || decade ? '<div class="filter-group wide"><button type="button" class="btn btn-ghost btn-sm" data-action="clear-filters">Clear filters</button></div>' : ''}
      </aside>
      <div>
        <div class="results-bar"><span class="result-count" id="count"></span></div>
        <div class="grid" id="grid">${skeletonCards(18)}</div>
        <div class="load-more" id="more"></div>
      </div>
    </div>`;

  $('#sortSel').addEventListener('change', (e) => setDiscover({ sort: e.target.value }));
  $('#decadeSel').addEventListener('change', (e) => setDiscover({ decade: e.target.value }));
  const genres = await getGenres();
  if (!isCurrent()) return;
  $('#genreChips').innerHTML = [['', 'All genres'], ...genres].map(([id, name]) =>
    `<button type="button" class="chip" data-action="genre" data-genre="${id}" aria-pressed="${String(id) === genre}">${esc(name)}</button>`).join('');
  if (genre && genres.get(Number(genre))) { $('.page-head h1').textContent = `${genres.get(Number(genre))} movies`; setTitle(`${genres.get(Number(genre))} movies`); }

  const today = new Date().toISOString().slice(0, 10);
  let gte, lte;
  if (decade) { gte = `${decade}-01-01`; lte = `${Number(decade) + 9}-12-31`; }
  if (sort === 'primary_release_date.desc' && (!lte || lte > today)) lte = today;

  await pagedGrid({
    isCurrent,
    countEl: $('#count'),
    fetchPage: (page) => tmdb('/discover/movie', {
      page, sort_by: sort, with_genres: genre, include_adult: false,
      'vote_count.gte': sort === 'vote_average.desc' ? 300 : sort === 'popularity.desc' ? undefined : 20,
      'primary_release_date.gte': gte,
      'primary_release_date.lte': lte,
    }),
    emptyHtml: stateBlock({ icon: I.film, title: 'No movies found', text: 'Try a different genre, decade or sort order.' }),
  });
}

function setDiscover(changes) {
  const { params } = parseHash();
  for (const [k, v] of Object.entries(changes)) v ? params.set(k, v) : params.delete(k);
  const qs = params.toString();
  location.hash = '#/discover' + (qs ? '?' + qs : '');
}

async function viewSearch({ params, isCurrent }) {
  const q = (params.get('q') || '').trim();
  const input = $('#searchInput');
  if (document.activeElement !== input) input.value = q;
  setTitle(q ? `“${q}”` : 'Search');

  if (!q) {
    app.innerHTML = `<div class="page-head"><div><h1>Search</h1><p>Find any movie by title.</p></div></div>
      <form class="search" id="pageSearch" style="max-width:none;margin:0 0 30px">
        ${I.search.replace('<svg', '<svg class="search-icon"')}
        <input type="search" name="q" placeholder="Try “Dune”, “Spirited Away”, “Heat”…" aria-label="Search movies" autocomplete="off">
      </form>
      ${stateBlock({ icon: I.search, title: 'Start typing to search', text: 'Results appear as you type.' })}`;
    const f = $('#pageSearch');
    const inp = f.querySelector('input');
    if (matchMedia('(min-width: 721px)').matches) input.focus(); else inp.focus();
    inp.addEventListener('input', () => { input.value = inp.value; goSearch(inp.value); });
    f.addEventListener('submit', (e) => { e.preventDefault(); goSearch(inp.value, true); });
    return;
  }

  app.innerHTML = `
    <div class="page-head"><div><h1>Results for “${esc(q)}”</h1><p id="count"></p></div></div>
    <div class="grid" id="grid">${skeletonCards(12)}</div>
    <div class="load-more" id="more"></div>`;
  await getGenres();
  await pagedGrid({
    isCurrent,
    countEl: $('#count'),
    fetchPage: (page) => tmdb('/search/movie', { query: q, page, include_adult: false }),
    emptyHtml: stateBlock({ icon: I.search, title: 'No matches', text: `We couldn’t find any movie matching “${esc(q)}”. Check the spelling or try another title.` }),
  });
}

let searchTimer;
function goSearch(value, immediate = false) {
  clearTimeout(searchTimer);
  const run = () => {
    const q = value.trim();
    const target = '#/search' + (q ? '?q=' + encodeURIComponent(q) : '');
    if (location.hash === target) return;
    // While already on search, replace history instead of stacking an entry per keystroke.
    if (parseHash().parts[0] === 'search') { history.replaceState(null, '', target); route({ keepScroll: true }); }
    else location.hash = target;
  };
  immediate ? run() : (searchTimer = setTimeout(run, 350));
}

/* --- My List --- */
const listState = { tab: 'watchlist', sort: 'added', view: localStorage.getItem('reelmark.listView') || 'grid' };

function listRow(e) {
  if (!seen.has(e.id)) seen.set(e.id, e);
  const g = genreNames(e);
  const when = new Date(e.status === 'watched' ? e.watchedAt || e.addedAt : e.addedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const watched = e.status === 'watched';
  return `<div class="lt-row" role="row">
    <a class="lt-title" href="#/movie/${e.id}" role="cell">
      <span class="lt-img">${img(e.poster_path, 'w92', '', 'loaded')}</span>
      <span><strong>${esc(e.title)}</strong><small>${year(e.release_date)}${g ? ' · ' + esc(g) : ''}</small></span>
    </a>
    <span class="lt-tmdb" role="cell">${I.star}${e.vote_average ? e.vote_average.toFixed(1) : '–'}</span>
    <span class="lt-stars" role="cell">${starsHtml(e, 'sm')}</span>
    <span class="lt-date" role="cell">${when}</span>
    <span class="lt-actions" role="cell">
      <button type="button" class="icon-btn ${watched ? 'is-on' : ''}" data-action="toggle-watched" data-id="${e.id}" aria-pressed="${watched}"
        title="${watched ? 'Move back to Watchlist' : 'Mark as watched'}" aria-label="${watched ? 'Move back to Watchlist' : 'Mark as watched'}: ${esc(e.title)}">${I.eye}</button>
      <button type="button" class="icon-btn danger" data-action="toggle-list" data-id="${e.id}" title="Remove from My List" aria-label="Remove ${esc(e.title)} from My List">${I.trash}</button>
    </span>
  </div>`;
}

function viewList({ params } = {}) {
  const t = params?.get('tab');
  if (t === 'watched' || t === 'watchlist') listState.tab = t;
  setTitle('My List');
  const all = lib.all();
  const watchlist = all.filter((e) => e.status === 'watchlist');
  const watched = all.filter((e) => e.status === 'watched');
  const rated = watched.filter((e) => e.rating);
  const avg = rated.length ? (rated.reduce((s, e) => s + e.rating, 0) / rated.length).toFixed(1) : '–';
  const thisYear = watched.filter((e) => e.watchedAt && new Date(e.watchedAt).getFullYear() === new Date().getFullYear()).length;

  const items = (listState.tab === 'watched' ? watched : watchlist).slice();
  const sorters = {
    added: (a, b) => (b.watchedAt || b.addedAt) - (a.watchedAt || a.addedAt),
    title: (a, b) => a.title.localeCompare(b.title),
    rating: (a, b) => (b.rating || 0) - (a.rating || 0) || (b.vote_average || 0) - (a.vote_average || 0),
    release: (a, b) => (b.release_date || '').localeCompare(a.release_date || ''),
  };
  items.sort(sorters[listState.sort] || sorters.added);

  const empty = listState.tab === 'watched'
    ? stateBlock({ icon: I.eye, title: 'Nothing watched yet', text: 'Mark a movie as watched or give it a star rating and it will show up here.', actions: '<a class="btn btn-primary" href="#/">Find something to watch</a>' })
    : stateBlock({ icon: I.bookmark, title: 'Your watchlist is empty', text: 'Tap the + on any movie poster to save it for later.', actions: '<a class="btn btn-primary" href="#/discover">Discover movies</a>' });

  app.innerHTML = `
    <div class="page-head"><div><h1>My List</h1><p>Saved in this browser — no account needed.</p></div></div>
    <div class="stats">
      <div class="stat"><b>${watchlist.length}</b><span>To watch</span></div>
      <div class="stat"><b>${watched.length}</b><span>Watched</span></div>
      <div class="stat"><b>${thisYear}</b><span>Watched in ${new Date().getFullYear()}</span></div>
      <div class="stat"><b>${avg}${avg !== '–' ? '<small style="font-size:15px;color:var(--faint)">/5</small>' : ''}</b><span>Your avg. rating</span></div>
    </div>
    <div class="tabs" role="tablist">
      <button role="tab" data-action="list-tab" data-tab="watchlist" aria-selected="${listState.tab === 'watchlist'}">Watchlist <span class="n">${watchlist.length}</span></button>
      <button role="tab" data-action="list-tab" data-tab="watched" aria-selected="${listState.tab === 'watched'}">Watched <span class="n">${watched.length}</span></button>
    </div>
    ${items.length ? `
      <div class="list-tools">
        <div class="seg" role="group" aria-label="Layout">
          <button type="button" data-action="list-view" data-view="grid" aria-pressed="${listState.view === 'grid'}" aria-label="Poster grid" title="Poster grid">${I.grid}</button>
          <button type="button" data-action="list-view" data-view="table" aria-pressed="${listState.view === 'table'}" aria-label="List" title="List">${I.rows}</button>
        </div>
        <label class="visually-hidden" for="listSort">Sort</label>
        <select id="listSort" class="select">
          ${[['added', listState.tab === 'watched' ? 'Recently watched' : 'Recently added'], ['title', 'Title A–Z'], ['rating', listState.tab === 'watched' ? 'Your rating' : 'TMDB rating'], ['release', 'Release date']]
            .map(([v, l]) => `<option value="${v}" ${v === listState.sort ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
      </div>
      ${listState.view === 'table'
        ? `<div class="list-table" role="table" aria-label="${listState.tab === 'watched' ? 'Watched' : 'Watchlist'}">
            <div class="lt-row lt-head" role="row"><span role="columnheader">Title</span><span role="columnheader">TMDB</span><span role="columnheader">Your rating</span><span role="columnheader">${listState.tab === 'watched' ? 'Watched' : 'Added'}</span><span></span></div>
            ${items.map(listRow).join('')}
          </div>`
        : `<div class="grid">${items.map(card).join('')}</div>`}` : empty}`;

  $('#listSort')?.addEventListener('change', (e) => { listState.sort = e.target.value; viewList(); });
}

/* --- Movie detail --- */
async function viewMovie({ parts, isCurrent }) {
  const id = Number(parts[1]);
  if (!id) throw new ApiError('NOT_FOUND');
  app.innerHTML = `<div class="skel" style="height:46vh;margin:0 calc(var(--pad)*-1);border-radius:0"></div>`;

  const m = await tmdb(`/movie/${id}`, { append_to_response: 'credits,videos,recommendations,release_dates' });
  if (!isCurrent()) return;
  seen.set(m.id, m);
  setTitle(m.title);

  const trailer = (m.videos?.results || []).find((v) => v.site === 'YouTube' && v.type === 'Trailer' && v.official)
    || (m.videos?.results || []).find((v) => v.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser'));
  const directors = (m.credits?.crew || []).filter((c) => c.job === 'Director').map((c) => c.name);
  const writers = [...new Set((m.credits?.crew || []).filter((c) => ['Screenplay', 'Writer'].includes(c.job)).map((c) => c.name))].slice(0, 3);
  const cast = (m.credits?.cast || []).slice(0, 15);
  const recs = (m.recommendations?.results || []).filter((r) => r.title).slice(0, 18);
  const usCert = (m.release_dates?.results || []).find((r) => r.iso_3166_1 === 'US')?.release_dates.find((d) => d.certification)?.certification;
  const pct = Math.round((m.vote_average || 0) * 10);
  const money = (n) => (n ? '$' + n.toLocaleString('en-US') : '—');
  const homepage = /^https?:\/\//.test(m.homepage || '') ? m.homepage : '';
  const lang = m.original_language ? (new Intl.DisplayNames(undefined, { type: 'language' }).of(m.original_language) || m.original_language) : '';
  const facts = [
    ['Status', m.status],
    m.original_title && m.original_title !== m.title ? ['Original title', m.original_title] : null,
    ['Release date', fmtDate(m.release_date)],
    ['Runtime', fmtRuntime(m.runtime)],
    ['Original language', lang],
    ['Budget', money(m.budget)],
    ['Revenue', money(m.revenue)],
    ['Production', (m.production_companies || []).slice(0, 3).map((c) => c.name).join(', ')],
    ['Country', (m.production_countries || []).map((c) => c.name).slice(0, 3).join(', ')],
  ].filter((f) => f && f[1]);
  const ringColor = pct >= 70 ? 'var(--green)' : pct >= 50 ? 'var(--gold)' : '#ff6b6b';

  app.innerHTML = `
    <div class="detail-backdrop">
      ${m.backdrop_path ? `<img src="${IMG}w1280${m.backdrop_path}" alt="">` : ''}
      <button class="btn btn-secondary btn-sm back-btn" data-action="back">${I.back} Back</button>
    </div>
    <div class="detail">
      <div class="detail-poster">${m.poster_path ? `<img src="${IMG}w500${m.poster_path}" alt="${esc(m.title)} poster">` : `<div class="no-poster">${I.film}</div>`}</div>
      <div class="detail-head">
        <h1>${esc(m.title)} <span class="year">(${year(m.release_date)})</span></h1>
        ${m.tagline ? `<p class="tagline">${esc(m.tagline)}</p>` : ''}
        <div class="facts">
          ${usCert ? `<span class="genre-tag" style="padding:1px 8px">${esc(usCert)}</span>` : ''}
          <span>${I.calendar}${fmtDate(m.release_date)}</span>
          ${fmtRuntime(m.runtime) ? `<span>${I.clock}${fmtRuntime(m.runtime)}</span>` : ''}
          ${m.original_language ? `<span>${I.globe}${esc(new Intl.DisplayNames(undefined, { type: 'language' }).of(m.original_language) || m.original_language)}</span>` : ''}
        </div>
        <div class="genres">${(m.genres || []).map((g) => `<a class="genre-tag" href="#/discover?genre=${g.id}">${esc(g.name)}</a>`).join('')}</div>
      </div>
      <div class="detail-body">
        <div class="score-row">
          <div class="score">
            <div class="ring" style="--p:${pct};--ring-c:${ringColor}"><b>${m.vote_average ? m.vote_average.toFixed(1) : 'NR'}</b></div>
            <div><strong>TMDB score</strong><small>${(m.vote_count || 0).toLocaleString()} votes</small></div>
          </div>
          ${trailer ? `<a class="btn btn-secondary" href="https://www.youtube.com/watch?v=${encodeURIComponent(trailer.key)}" target="_blank" rel="noopener">${I.play} Watch trailer</a>` : ''}
        </div>
        <div id="trackPanel">${trackPanel(m)}</div>
        <div class="overview"><h2>Overview</h2><p>${esc(m.overview) || '<span class="muted">No overview available.</span>'}</p></div>
        ${directors.length || writers.length ? `<div class="crew">
          ${directors.length ? `<div><small>Director</small><strong>${esc(directors.join(', '))}</strong></div>` : ''}
          ${writers.length ? `<div><small>Writer${writers.length > 1 ? 's' : ''}</small><strong>${esc(writers.join(', '))}</strong></div>` : ''}
        </div>` : ''}
      </div>
      <aside class="facts-panel" aria-label="Movie details">
        <h2>Details</h2>
        <dl>${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        ${homepage ? `<a class="btn btn-secondary btn-sm" href="${esc(homepage)}" target="_blank" rel="noopener">${I.globe} Official website</a>` : ''}
      </aside>
    </div>
    ${cast.length ? rowSection('Top cast', cast.map((c) => `
      <div class="cast-card">
        <div class="cast-photo">${c.profile_path ? img(c.profile_path, 'w185', c.name, 'loaded') : `<span class="initials">${esc(c.name.split(' ').map((w) => w[0]).slice(0, 2).join(''))}</span>`}</div>
        <strong>${esc(c.name)}</strong><span>${esc(c.character)}</span>
      </div>`).join(''), { cls: 'cast' }) : ''}
    ${recs.length ? rowSection('You might also like', recs.map(card).join('')) : ''}
  `;
}

function trackPanel(m) {
  const e = lib.get(m.id);
  const r = e?.rating || 0;
  return `<div class="track-panel">
    <div class="track-actions">
      <button type="button" class="btn ${e ? 'btn-secondary is-on' : 'btn-primary'}" data-action="toggle-list" data-id="${m.id}" aria-pressed="${!!e}">
        ${e ? I.check + ' In My List' : I.plus + ' Add to Watchlist'}</button>
      <button type="button" class="btn btn-secondary ${e?.status === 'watched' ? 'is-on' : ''}" data-action="toggle-watched" data-id="${m.id}" aria-pressed="${e?.status === 'watched'}">
        ${I.eye} ${e?.status === 'watched' ? 'Watched' : 'Mark as watched'}</button>
    </div>
    <div class="your-rating">
      <span>Your rating</span>
      ${starsHtml(m)}
      ${r ? `<button type="button" class="stars-clear" data-action="rate" data-id="${m.id}" data-rating="0">Clear</button>` : ''}
    </div>
  </div>`;
}

/* Re-render the bits of the current screen that depend on a movie's library state. */
function refresh(id) {
  const m = seen.get(id) || lib.get(id);
  const view = parseHash().parts[0];
  if (view === 'list') { viewList(); return; }
  $$(`[data-card="${id}"]`).forEach((el) => {
    const fresh = document.createRange().createContextualFragment(card(m)).firstElementChild;
    fresh.style.animation = 'none';
    fresh.querySelector('img')?.classList.add('loaded');
    el.replaceWith(fresh);
  });
  const heroBtn = $('[data-hero-btn]');
  if (heroBtn && heroBtn.querySelector(`[data-id="${id}"]`)) heroBtn.innerHTML = heroListBtn(m);
  if (view === 'movie' && Number(parseHash().parts[1]) === id) $('#trackPanel').innerHTML = trackPanel(m);
}

/* ---------- Events ---------- */
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const id = Number(el.dataset.id);
  const movie = id ? seen.get(id) || lib.get(id) : null;

  switch (el.dataset.action) {
    case 'toggle-list': e.preventDefault(); lib.toggleList(movie); refresh(id); break;
    case 'toggle-watched': lib.toggleWatched(movie); refresh(id); break;
    case 'rate': lib.rate(movie, Number(el.dataset.rating)); refresh(id); break;
    case 'more': loadMore?.(); break;
    case 'genre': setDiscover({ genre: el.dataset.genre }); break;
    case 'list-tab': listState.tab = el.dataset.tab; listState.sort = 'added'; viewList(); break;
    case 'open-key': e.preventDefault(); openKeyDialog(); break;
    case 'hero': setHero(Number(el.dataset.index)); break;
    case 'scroll-row': {
      const rowEl = el.closest('.section').querySelector('.row');
      rowEl.scrollBy({ left: Number(el.dataset.dir) * rowEl.clientWidth * 0.85, behavior: 'smooth' });
      break;
    }
    case 'list-view': listState.view = el.dataset.view; localStorage.setItem('reelmark.listView', listState.view); viewList(); break;
    case 'clear-filters': setDiscover({ genre: '', decade: '' }); break;
    case 'retry': route(); break;
    case 'back': history.length > 1 ? history.back() : (location.hash = '#/'); break;
    case 'trend': {
      const w = el.dataset.window;
      $$('[data-action="trend"]').forEach((b) => b.setAttribute('aria-pressed', b === el));
      const rowEl = $('#trendRow');
      rowEl.style.opacity = '.4';
      try {
        const data = await tmdb(`/trending/movie/${w}`);
        rowEl.innerHTML = data.results.map(card).join('');
        rowEl.scrollLeft = 0;
      } catch (err) { toast(err.message); }
      rowEl.style.opacity = '';
      break;
    }
  }
});

const searchInput = $('#searchInput');
searchInput.addEventListener('input', () => goSearch(searchInput.value));
$('#searchForm').addEventListener('submit', (e) => { e.preventDefault(); goSearch(searchInput.value, true); searchInput.blur(); });
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { e.preventDefault(); searchInput.focus(); }
  if (e.key === 'Escape' && document.activeElement === searchInput) searchInput.blur();
});

/* ---------- API key dialog ---------- */
const dlg = $('#keyDialog');
function openKeyDialog() {
  $('#keyInput').value = localStorage.getItem(KEY_STORE) || '';
  $('#keyInput').placeholder = BUILT_IN_KEY ? 'Leave empty to use the site’s built-in key' : 'e.g. 1a2b3c… or eyJhbGci…';
  $('#keyRemove').textContent = BUILT_IN_KEY ? 'Use built-in key' : 'Remove key';
  $('#keyError').textContent = '';
  $('#keyRemove').hidden = !localStorage.getItem(KEY_STORE);
  dlg.showModal();
  $('#keyInput').focus();
}
$('#settingsBtn').addEventListener('click', openKeyDialog);
$('#keyCancel').addEventListener('click', () => dlg.close());
$('#keyRemove').addEventListener('click', () => {
  localStorage.removeItem(KEY_STORE);
  cache.clear(); genreMap = null;
  dlg.close(); toast(BUILT_IN_KEY ? 'Using the built-in key' : 'API key removed'); route();
});
$('#keyForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const key = $('#keyInput').value.trim();
  const btn = $('#keySave');
  if (!key) {
    if (BUILT_IN_KEY) { $('#keyRemove').click(); return; }
    $('#keyError').textContent = 'Paste your TMDB key to continue.';
    return;
  }
  btn.disabled = true; btn.textContent = 'Checking…';
  try {
    await tmdb('/configuration', {}, key);
    localStorage.setItem(KEY_STORE, key);
    cache.clear(); genreMap = null;
    dlg.close(); toast('Connected to TMDB'); route();
  } catch (err) {
    $('#keyError').textContent = err.code === 'BAD_KEY' ? 'That key was rejected by TMDB. Double-check it and try again.' : err.message;
  } finally {
    btn.disabled = false; btn.textContent = 'Save & connect';
  }
});

/* ---------- Boot ---------- */
// When the site supplies the key (config.js locally, or the Vercel proxy), visitors never need key settings.
if (BUILT_IN_KEY || !ON_LOCALHOST) {
  $('#settingsBtn').hidden = true;
  $('.footer [data-action="open-key"]')?.remove();
}
window.addEventListener('hashchange', () => route());
updateCounts();
route();
