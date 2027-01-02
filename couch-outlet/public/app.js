'use strict';
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (c) => (c / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: c % 100 ? 2 : 0 });
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// The page holds still on the home video until it has played through and the closing button has
// appeared, so nobody scrolls past the warehouse tour before it finishes.
let lastScrollAttempt = 0;
const blockScroll = (e) => { lastScrollAttempt = Date.now(); e.preventDefault(); };
function lockScroll() {
  document.documentElement.classList.add('scroll-lock');
  document.body.classList.add('scroll-lock');
  addEventListener('wheel', blockScroll, { passive: false });
  addEventListener('touchmove', blockScroll, { passive: false });
}
// A trackpad's own momentum keeps emitting wheel ticks for a while after someone's hand leaves
// it, even though each one up to now has had its default action blocked - lifting the block
// before that momentum has actually died out let it carry the page away by itself the instant
// the block was gone, with nobody actively scrolling. So rather than lift it after a guessed
// delay, this waits for a real stretch of quiet - no wheel or touch tick at all for half a
// second - checking again if one still comes in, for as long as it takes, before ever lifting
// the block; the page is pinned back to the top first regardless, in case anything slipped
// through meanwhile.
function unlockScroll() {
  if (!document.documentElement.classList.contains('scroll-lock')) return;
  scrollTo({ top: 0, behavior: 'instant' });
  const deadline = Date.now() + 8000;
  (function waitForQuiet() {
    const quietFor = Date.now() - lastScrollAttempt;
    if (quietFor < 500 && Date.now() < deadline) return void setTimeout(waitForQuiet, 120);
    document.documentElement.classList.remove('scroll-lock');
    document.body.classList.remove('scroll-lock');
    removeEventListener('wheel', blockScroll);
    removeEventListener('touchmove', blockScroll);
    scrollTo({ top: 0, behavior: 'instant' });
  })();
}
lockScroll();
// A safety net: if the video never fires its usual events, don't trap the page shut for good.
setTimeout(unlockScroll, 15000);

let couches = [], settings = {}, category = 'All', collection = '';
const COLLECTIONS = { '': 'All couches', new: 'New Selections.', deals: 'Outlet Deals' };
let cart = [];
try { cart = JSON.parse(localStorage.getItem('co-cart')) || []; } catch {}

async function api(url, body) {
  const res = await fetch(url, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

/* ---------- opening video: plays on its own, looping with a pause between passes ---------- */
const film = $('#film');
// The closing words type themselves as soon as the view of the whole warehouse appears.
// SCENE is the second of each video where the camera is up over the whole warehouse, so check it
// whenever a video is replaced.
const SCENE = { 'hero-tall.mp4': 4.4, 'hero.mp4': 4.5 };
const letters = [];
for (const node of [...$('#typed').childNodes]) {
  if (node.nodeType !== 3) continue;
  const spans = [...node.textContent].map((ch) => {
    const span = document.createElement('span');
    span.textContent = ch;
    span.setAttribute('aria-hidden', 'true');
    return span;
  });
  letters.push(...spans);
  node.replaceWith(...spans);
}
let typing = false, typeTimer;
function type(count) {
  letters.forEach((l, i) => { l.className = i < count ? 'on' : ''; l.classList.toggle('caret-after', i === count - 1 && count < letters.length); });
  if (count < letters.length) typeTimer = setTimeout(type, 50, count + 1);
  else typeTimer = setTimeout(() => { $('#finaleBtn').classList.add('on'); unlockScroll(); }, 250);
}
// The backdrop behind the words darkens in step with the typing, fully dark by three quarters
// of the way through rather than popping in with the first letter or waiting for the last one.
function startInk() {
  $('#finale').style.setProperty('--ink', `${letters.length * 50 * .75}ms`);
  requestAnimationFrame(() => $('#finale').classList.add('ink'));
}
function words() {
  // For reduced motion the words just show, with no wait on the video's own clock.
  const there = calm ? true : film.currentTime >= SCENE[film.dataset.file];
  if (there === typing) return;
  typing = there;
  clearTimeout(typeTimer);
  $('#finale').hidden = !there;
  $('#finale').classList.remove('ink');
  $('#finaleBtn').classList.remove('on');
  letters.forEach((l) => { l.className = ''; });
  if (there && calm) { startInk(); type(letters.length); }
  else if (there) typeTimer = setTimeout(() => { startInk(); type(0); }, 60);
}
film.addEventListener('timeupdate', words);
// Upright phones get the tall video; wider screens get the widescreen one.
const tall = matchMedia('(max-aspect-ratio:4/5)');
// Bumped whenever the video itself changes, so a phone that already cached the old file
// under this same name is forced to fetch the new one instead of reusing stale bytes.
const FILM_BUILD = 'e4f2a901';
function loadFilm() {
  const file = tall.matches ? 'hero-tall.mp4' : 'hero.mp4';
  // A phone's address bar sliding away mid-scroll nudges the viewport's own height, which can
  // flip this media query back and forth with no real orientation change - skip the reload
  // when it's still the same clip, so the hero doesn't quietly restart under someone's feet.
  if (film.dataset.file === file) return;
  film.dataset.file = file;
  delete film.dataset.skipped;
  skipIntro.hidden = false;
  // The version tag alone makes a changed video a new URL, which is enough to dodge a stale
  // cache; loaded as a normal src (not fetched into a blob first), so playback can start from
  // the first bytes the network delivers instead of waiting on the whole file.
  film.poster = `${file === 'hero-tall.mp4' ? 'hero-tall.jpg' : 'hero-poster.jpg'}?v=${FILM_BUILD}`;
  film.src = `${file}?v=${FILM_BUILD}`;
  // A short pause on the poster frame before the clip starts, on phone and desktop alike.
  setTimeout(() => { if (film.dataset.file === file && !film.dataset.skipped) film.play().catch(() => {}); }, 500);
}
// "Skip intro" jumps to where the video would finish, with the closing words already written.
const skipIntro = $('#skipIntro');
film.addEventListener('ended', () => { skipIntro.hidden = true; });
skipIntro.addEventListener('click', () => {
  film.dataset.skipped = '1';
  skipIntro.hidden = true;
  film.pause();
  clearTimeout(typeTimer);
  typing = true;
  // The words wait until the last frame is actually on screen, then everything fades in together.
  let shown = false;
  const showEnd = () => {
    if (shown || !typing) return;
    shown = true;
    clearTimeout(typeTimer);
    const finale = $('#finale'), already = !finale.hidden && finale.classList.contains('ink');
    finale.hidden = false;
    letters.forEach((l) => { l.className = 'on'; });
    $('#finaleBtn').classList.add('on');
    finale.style.setProperty('--ink', '700ms');
    requestAnimationFrame(() => finale.classList.add('ink'));
    if (!already && !calm) for (const el of [$('#typed'), $('#finaleBtn')]) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: 'linear' });
    setTimeout(unlockScroll, 700);
  };
  film.addEventListener('seeked', () => requestAnimationFrame(() => requestAnimationFrame(showEnd)), { once: true });
  // Before the length is known, a start point past the end is clamped to the end once it loads.
  film.currentTime = film.duration ? film.duration - .05 : 999;
  // A video that cannot load must not leave the page held with nothing on it.
  setTimeout(showEnd, 2500);
});
tall.addEventListener('change', loadFilm);
loadFilm();

// The sofa-reveal clip and its words are scrubbed by scroll position, the same way the home
// video used to be: the clip stays paused and only ever seeks to where the scroll points, eased
// so a quick notch of scroll glides instead of jumping.
const reveal = $('#reveal');
const revealWords = $$('.reveal-words .rw');
if (reveal) {
  let revealTarget = 0, revealShown = 0, revealTicking = false, revealLast = 0;
  // The pillows are resting on the seat cushions from about 3.25s of the clip's 4s.
  const LANDING = .82;
  let revealHalfW = 0;
  // A shift of half the frame's own width, not the word's, puts exactly half of any word
  // outside the frame to start, whatever that word's length.
  // Past the point they meet (p > 1), the same scroll distance moves them only a quarter as
  // far as it did on the way in, so they keep visibly drifting onward but far more gently.
  const shapeWordProgress = (p) => (p <= 1 ? p : 1 + (p - 1) / 4);
  const paintWords = (p) => {
    const sp = shapeWordProgress(p);
    revealWords.forEach((el) => {
      const dir = Number(el.dataset.dir);
      el.style.transform = `translateX(${dir * (1 - sp) * revealHalfW}px)`;
    });
  };
  function glideReveal(now) {
    const step = revealLast ? Math.min(100, now - revealLast) : 16;
    revealLast = now;
    revealShown += (revealTarget - revealShown) * (1 - Math.exp(-step / 130));
    if (Math.abs(revealTarget - revealShown) < .0008) revealShown = revealTarget;
    // The video itself stops at the landing frame and holds there, but the words are let
    // past 1 so they keep travelling in the same direction they started in, straight through
    // the center and off the far side, instead of freezing the moment they meet.
    if (reveal.duration) reveal.currentTime = Math.min(1, revealShown) * reveal.duration * LANDING;
    paintWords(revealShown);
    revealTicking = revealShown !== revealTarget;
    if (revealTicking) requestAnimationFrame(glideReveal);
    else revealLast = 0;
  }
  function scrubReveal() {
    const stage = $('.reveal-stage');
    revealHalfW = stage.offsetWidth / 2;
    const rect = stage.getBoundingClientRect();
    const navH = $('header.nav').offsetHeight;
    // Progress starts the moment the stage's own top edge appears at the bottom of the
    // screen, and finishes exactly when the stage is fully framed - its top flush with the
    // bottom of the fixed nav, its bottom flush with the bottom of the screen (the two line
    // up because the stage's own height is set to fill exactly that space). The section is
    // never pinned, so the page keeps scrolling freely the whole time, before and after.
    const target = Math.max(1, innerHeight - navH);
    const past = innerHeight - rect.top;
    // Capped at 5, not 1: with the words moving at a quarter speed past the center point, it
    // takes 4 more units of this same raw progress to cover the same distance to the far
    // edge that the first unit covered getting to center.
    revealTarget = calm ? 1 : Math.min(5, Math.max(0, past / target));
    if (calm) { revealShown = 1; if (reveal.duration) reveal.currentTime = reveal.duration * LANDING; paintWords(1); return; }
    if (!revealTicking) { revealTicking = true; requestAnimationFrame(glideReveal); }
  }
  // iPhones only draw a seeked frame after the video has been played once.
  const wakeReveal = () => reveal.play().then(() => { reveal.pause(); removeEventListener('touchstart', wakeReveal); scrubReveal(); }).catch(() => {});
  addEventListener('touchstart', wakeReveal, { passive: true });
  reveal.addEventListener('loadedmetadata', () => { wakeReveal(); scrubReveal(); });
  addEventListener('scroll', scrubReveal, { passive: true });
  addEventListener('resize', scrubReveal);
  scrubReveal();
}

// Depth between the landing video and section 2: the two move at different speeds.
const home = $('#home');
function depth() {
  const height = home.offsetHeight;
  if (calm || !height) return;
  const p = Math.min(1, Math.max(0, scrollY / height));
  home.style.transform = p ? `translateY(${p * height * .7}px)` : '';
  home.style.setProperty('--dim', p * p * (3 - 2 * p) * .35);
  reveal.style.transform = p < 1 ? `translateY(${-(1 - p) * 35}%) scale(${1 + (1 - p) * .08})` : '';
}
addEventListener('scroll', depth, { passive: true });
addEventListener('resize', depth);
depth();

/* ---------- shop ---------- */
const picture = (c) => c.image ? `<img src="${esc(c.image)}" alt="${esc(c.name)}" loading="lazy">` : couchSVG(c.category, c.color_hex, esc(c.name));
const inCart = (id) => cart.find((l) => l.id === id);

// Line drawings for the type buttons on the New Selections page.
const TYPE_ICONS = {
  All: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>',
  Sofa: '<path d="M5 11V7h14v4M3 10a2 2 0 0 1 2 2v2h14v-2a2 2 0 1 1 2 2v3H3v-3a2 2 0 0 1 0-4M5 17v2M19 17v2"/>',
  Sectional: '<path d="M2 7h20v11h-6v-5H2zM9 7v6M16 7v6M16 13h6"/>',
  Recliner: '<path d="M5 4.5l4-1 2 7.5h6v-.5a2 2 0 0 1 4 0V17H9L7 14zM10 14h7M10 17l-1 3M19 17v3"/>',
  Sleeper: '<path d="M4 11V5h16v6M3 11h18v7H3zM3 15h18M7 11V9h4v2M13 11V9h4v2M5 18v2M19 18v2"/>',
};
const icon = (name) => (TYPE_ICONS[name] ? `<svg viewBox="0 0 24 24" aria-hidden="true">${TYPE_ICONS[name]}</svg>` : '');

// New Selections: after a choice, the photo slides up out of the way and the results take over.
function browse() {
  if (collection !== 'new') return;
  $('#shop').classList.add('browsing');
  const top = $('#shop .head').getBoundingClientRect().bottom + scrollY - $('#nav').offsetHeight;
  scrollTo({ top, behavior: 'smooth' });
}

// One listing, used on the shop page and in Featured Finds.
function card(c) {
  const full = (inCart(c.id)?.qty || 0) >= c.qty;
  const action = !c.qty ? '' : c.price_cents
    ? `<button class="tlink" data-add="${c.id}" ${full ? 'disabled' : ''}>${full ? 'In your cart' : 'Add to cart'}</button>`
    : `<button class="tlink" data-about="${c.id}">Ask about it</button>`;
  return `<article class="card">
    <a class="photo" href="#couch-${c.id}" aria-label="View ${esc(c.name)}">${picture(c)}
      ${c.qty === 0 ? '<span class="badge sold">Sold</span>' : ''}</a>
    <div class="card-body">
      <h3><a href="#couch-${c.id}">${esc(c.name)}</a></h3>
      <p class="meta">${esc(['Pre-owned', c.category, c.color].filter(Boolean).join(' · '))}</p>
      ${c.qty ? '' : '<p class="meta">Sold</p>'}
      <div class="card-actions"><span class="price">${priceText(c)}${wasPrice(c)}</span>${action}</div>
    </div></article>`;
}
// The home page's sideways row: couches still for sale, featured ones first.
function favCard(c) {
  return `<article class="card fav">
    <a class="photo" href="#couch-${c.id}" aria-label="View ${esc(c.name)}">${picture(c)}</a>
    <div class="fav-body">
      <h3><a href="#couch-${c.id}">${esc(c.name)}</a></h3>
      <p class="meta">${esc(['Pre-owned', c.category, c.color].filter(Boolean).join(' · '))}</p>
      <p class="price">${priceText(c)}${wasPrice(c)}</p>
    </div></article>`;
}
const favRow = $('#favRow');
function markFavs() {
  const room = favRow.scrollWidth - favRow.clientWidth;
  const at = room > 0 ? Math.min(1, favRow.scrollLeft / room) : 0;
  $('#favMark').style.transform = `translateX(${at * 300}%)`;
  $('.favs').classList.toggle('still', room <= 0);
}
favRow.addEventListener('scroll', markFavs, { passive: true });
addEventListener('resize', markFavs);
function renderFavs() {
  favRow.innerHTML = couches.filter((c) => c.qty && c.image).sort((a, b) => (b.featured || 0) - (a.featured || 0)).slice(0, 10).map(favCard).join('');
  $('.favs').classList.toggle('none', !favRow.firstElementChild);
  requestAnimationFrame(markFavs);
}
// Under the top picks: couch materials drift around a headline. Drag sideways to spin them, tap one
// to read about it, or lay them all out in a grid.
const MATERIALS = [
  { name: 'Chenille', photo: 'material-chenille.jpg', detail: 'detail-chenille.jpg', color: '#3b3a3c', text: 'Soft, ribbed texture.' },
  { name: 'Genuine leather', photo: 'material-leather.jpg', detail: 'detail-leather.jpg', color: '#6a3520', text: 'Smooth, natural grain.' },
  { name: 'Bouclé', photo: 'material-boucle.jpg', detail: 'detail-boucle.jpg', color: '#6f6a67', text: 'Thick, looped texture.' },
  { name: 'Velvet', photo: 'material-velvet.jpg', detail: 'detail-velvet.jpg', color: '#1d3d2b', text: 'Smooth, luxurious finish.' },
  { name: 'Linen', photo: 'material-linen.jpg', detail: 'detail-linen.jpg', color: '#cfc2ae', text: 'Natural woven texture.' },
  { name: 'Suede', photo: 'material-suede.jpg', detail: 'detail-suede.jpg', color: '#a8723f', text: 'Soft, matte finish.' },
];
(() => {
  const stage = $('#orbStage');
  let tiles = [], mode = 'ring', focus = null, phase = 0.4, spin = 0, drag = null, seen = false, frame = 0, last = 0;
  function targets(now) {
    const W = stage.clientWidth, H = stage.clientHeight, phone = W < 760;
    const w = phone ? Math.min(W * 0.42, 190) : Math.min(W * 0.19, 280), h = w * 0.56;
    for (const t of tiles) {
      const k = t.i, bob = calm ? 0 : Math.sin(now / 1400 + t.i * 1.7) * 5;
      t.el.style.width = `${w}px`;
      t.el.style.height = `${h}px`;
      let to;
      if (focus) to = { x: t.p.x, y: t.p.y, r: t.tilt, s: 0.7, o: 0 };
      else if (mode === 'grid') {
        const cols = phone ? 2 : 3, rows = Math.ceil(tiles.length / cols);
        // Fit under the heading, within what is on screen below the site header, names included.
        const hero = $('.orbit-hero'), top = 20 + hero.offsetHeight + 24;
        const room = Math.min(H, innerHeight - $('header').offsetHeight) - top - 14;
        const gw = Math.min((W - 24) / cols, w * 1.2), gh = Math.min(gw * 0.82, room / rows), row = Math.floor(k / cols);
        const inRow = row === rows - 1 ? tiles.length - row * cols : cols;
        const size = Math.min(1, (gw - 12) / w, (gh - 42) / h);
        to = { x: W / 2 + (k % cols - (inRow - 1) / 2) * gw, y: top + row * gh + (h * size) / 2, r: 0, s: size, o: 1 };
      } else {
        // A rounded rectangle around the headline, not a circle, so the middle stays clear.
        const a = phase + (k / tiles.length) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        to = {
          x: W / 2 + Math.sign(c) * Math.sqrt(Math.abs(c)) * W * (phone ? 0.4 : 0.39),
          y: H / 2 + Math.sign(s) * Math.sqrt(Math.abs(s)) * (H / 2 - h / 2 - 40) + bob,
          r: t.tilt, s: 1, o: 1,
        };
      }
      t.to = to;
      t.w = w; t.h = h;
    }
  }
  function draw(ease) {
    for (const t of tiles) {
      for (const key in t.to) t.p[key] += (t.to[key] - t.p[key]) * ease;
      t.el.style.transform = `translate(${t.p.x - t.w / 2}px,${t.p.y - t.h / 2}px) rotate(${t.p.r}deg) scale(${t.p.s})`;
      t.el.style.opacity = t.p.o;
      t.el.style.pointerEvents = t.to.o ? '' : 'none';
    }
  }
  function loop(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    if (mode === 'ring' && !focus && !drag && !calm) phase += dt * 0.12;
    if (!focus) phase += spin;
    spin *= 0.92;
    targets(now);
    draw(calm ? 1 : 1 - Math.exp(-dt * 7));
    if (seen) frame = requestAnimationFrame(loop);
  }
  const wake = () => { if (seen && !frame) frame = requestAnimationFrame(loop); };
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    if (seen) MATERIALS.forEach((m) => { ready(m.photo); ready(m.detail); });
    wake();
  }).observe(stage);

  // Both photos of a material are fetched and decoded before they are shown, so they change together.
  const loaded = new Map();
  const ready = (src) => {
    if (src && !loaded.has(src)) {
      const img = new Image();
      img.src = src;
      loaded.set(src, img.decode().catch(() => loaded.delete(src)));
    }
    return loaded.get(src);
  };
  let wanted = null;
  function step(dir) {
    if (!focus) return;
    // Quick repeated presses count from the last one asked for, not the one still on screen.
    const i = (wanted + dir + tiles.length) % tiles.length, t = tiles[i];
    wanted = i;
    Promise.all([ready(t.photo), ready(t.detail)]).then(() => {
      if (!focus || wanted !== i) return;
      open(t);
      if (!calm) $$('#orbFocus .orbit-shot, #orbName, #orbText').forEach((el) => el.animate(
        [{ opacity: 0, transform: `translateX(${dir * 36}px)` }, { opacity: 1, transform: 'none' }],
        { duration: 260, easing: 'ease-out' }));
    });
  }
  function open(t) {
    // Opening from part-way down the section: line it up first, so the photo and close button are not under the header.
    const first = t && !focus;
    if (first) stage.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    const from = first && box(t.el);
    focus = t;
    wanted = t ? t.i : null;
    stage.classList.toggle('focused', !!t);
    if (!t) return;
    $('#orbPhoto').src = t.photo;
    $('#orbPhoto').alt = `${t.name} couch`;
    $('#orbDetail').hidden = !t.detail;
    if (t.detail) {
      $('#orbDetail').src = t.detail;
      $('#orbDetail').alt = `Close-up of ${t.name.toLowerCase()} fabric`;
    }
    $('#orbName').textContent = t.name;
    $('#orbText').textContent = t.text;
    if (first && !calm) popUp(t, from);
  }
  // Where something sits inside the section, so the page scrolling at the same time does not matter.
  function box(el) {
    const r = el.getBoundingClientRect(), s = stage.getBoundingClientRect();
    return { x: r.x - s.x + r.width / 2, y: r.y - s.y + r.height / 2 };
  }
  // The tapped square grows into the big photo, then everything under it rises in, one after another.
  function popUp(t, from) {
    const photo = $('#orbPhoto'), to = box(photo), scale = (t.w * t.p.s) / photo.offsetWidth;
    t.p.o = 0;
    photo.animate([
      { transform: `translate(${from.x - to.x}px,${from.y - to.y}px) scale(${scale}) rotate(${t.p.r}deg)` },
      { transform: 'none' },
    ], { duration: 620, easing: 'cubic-bezier(.2,.85,.2,1)' });
    $$('#orbFocus > :not(#orbPhoto), #orbClose').forEach((el, i) => el.animate([
      { opacity: 0, transform: 'translateY(28px)' },
      { opacity: 1, transform: 'none' },
    ], { duration: 480, delay: 260 + i * 70, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
  }
  function setMode(next) {
    mode = next;
    stage.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    stage.classList.toggle('grid', mode === 'grid');
    $('#orbCta').textContent = mode === 'grid' ? 'Back to the circle' : 'View all';
  }
  $('#orbCta').addEventListener('click', () => setMode(mode === 'grid' ? 'ring' : 'grid'));
  $('#orbClose').addEventListener('click', () => open(null));
  $$('[data-orbstep]').forEach((b) => b.addEventListener('click', () => step(Number(b.dataset.orbstep))));
  // With a material open, a finger swiped sideways moves to the next or previous one.
  let swipe = null;
  stage.addEventListener('pointerdown', (e) => {
    swipe = focus && !e.target.closest('button,a') ? { x: e.clientX, y: e.clientY } : null;
  });
  stage.addEventListener('pointerup', (e) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.clientY - swipe.y)) step(dx < 0 ? 1 : -1);
    swipe = null;
  });
  stage.addEventListener('pointercancel', () => { swipe = null; });
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.orbit-cta,.orbit-focus,.orbit-close')) return;
    drag = { x: e.clientX, from: e.clientX, moved: false, tile: tiles.find((t) => t.el === e.target.closest('.orbit-tile')) };
  });
  addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    drag.x = e.clientX;
    if (Math.abs(e.clientX - drag.from) > 8) drag.moved = true;
    if (mode === 'ring' && !focus) { spin = dx * 0.003; phase += dx * 0.003; }
  });
  addEventListener('pointerup', () => {
    if (drag && !drag.moved && focus && drag.tile !== focus) open(null);
    else if (drag && !drag.moved && drag.tile) open(drag.tile);
    drag = null;
  });
  addEventListener('pointercancel', () => { drag = null; });
  // Keyboard: a focused photo opens with Enter or Space (a pointer tap is handled above).
  $('#orbTiles').addEventListener('click', (e) => {
    if (e.detail === 0) open(tiles.find((t) => t.el === e.target.closest('.orbit-tile')));
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && focus) open(null); });
  $('#orbTiles').innerHTML = MATERIALS.map((m) => `<button class="orbit-tile" type="button" style="background:${m.color}">${m.photo ? `<img src="${m.photo}" alt="" draggable="false" loading="lazy">` : ''}<span>${m.name}</span></button>`).join('');
  tiles = $$('.orbit-tile').map((el, i) => ({ ...MATERIALS[i], el, i, tilt: [-7, 6, -4, 8, -6, 5][i], p: { x: stage.clientWidth / 2, y: 400, r: 0, s: 0.2, o: 0 }, to: {} }));
})();
// One tile per kind of couch; a kind with none in stock leads to a special request instead.
function renderCats() {
  $('#cats').innerHTML = Object.keys(TYPE_ICONS).filter((k) => k !== 'All').map((k) => {
    const n = couches.filter((c) => c.category === k && c.qty && c.image).length;
    return `<a class="cat" href="${n ? '#shop' : '#request'}"${n ? ` data-pick="${k}"` : ''}>${icon(k)}<b>${k}s</b><span>${n ? 'Shop now' : 'Ask us for one'}</span></a>`;
  }).join('');
}
// The category tabs and sort stay tucked away until Filters is tapped, or a category is already picked.
function showFilters(open) {
  $('#shop').classList.toggle('filtering', open);
  $('#filterBtn').setAttribute('aria-expanded', open);
}
function renderShop() {
  renderFavs();
  renderCats();
  const isNew = collection === 'new';
  // New Selections always offers every type, in the same order.
  const cats = isNew ? Object.keys(TYPE_ICONS) : ['All', ...new Set(couches.map((c) => c.category))];
  $('#shop').classList.toggle('is-new', isNew);
  if (!isNew) $('#shop').classList.remove('browsing');
  $('#search').placeholder = isNew ? 'Search for sofas, sectionals, recliners...' : 'Search sofas, sectionals, recliners...';
  if (!cats.includes(category)) category = 'All';
  if (category !== 'All') showFilters(true);
  $$('.filter').forEach((b) => b.remove());
  $('#sort').insertAdjacentHTML('beforebegin', cats.map((c) => `<button class="filter${c === category ? ' active' : ''}" data-cat="${c}">${isNew ? icon(c) : ''}<span>${c}</span></button>`).join(''));
  const sort = $('#sort').value;
  const words = $('#search').value.trim().toLowerCase();
  $('#shopTitle').textContent = COLLECTIONS[collection];
  const list = couches.filter((c) => (category === 'All' || c.category === category) &&
    (!collection || c[collection === 'new' ? 'is_new' : 'is_deal']) &&
    `${c.name} ${c.color} ${c.category} ${c.condition}`.toLowerCase().includes(words));
  if (sort) list.sort((a, b) => (sort === 'low' ? 1 : -1) * (a.price_cents - b.price_cents));
  $('#grid').innerHTML = list.map(card).join('') || `<p class="empty">${words ? 'No couches match your search.' : collection ? 'Nothing here right now. Choose Shop All in the menu to see every couch.' : 'New couches are on the way. Check back soon.'}</p>`;
  renderProduct();
}

/* ---------- cart and dialogs ---------- */
const dialog = $('#dialog');
function show(html) {
  $('#dialogBody').innerHTML = html;
  if (!dialog.open) dialog.showModal();
}
function saveCart() {
  localStorage.setItem('co-cart', JSON.stringify(cart));
  const n = cart.reduce((s, l) => s + l.qty, 0);
  $$('.js-count').forEach((e) => { e.textContent = n; e.hidden = !n; });
}
// Drop anything that sold or changed since the last visit.
function trimCart() {
  cart = cart.map((l) => ({ id: l.id, qty: Math.min(l.qty, couches.find((c) => c.id === l.id)?.qty || 0) })).filter((l) => l.qty > 0);
  saveCart();
}
function add(id) {
  const c = couches.find((x) => x.id === id);
  const line = inCart(id);
  if (!c || (line?.qty || 0) >= c.qty) return;
  line ? line.qty++ : cart.push({ id, qty: 1 });
  saveCart(); renderShop(); showCart();
}
const lines = () => cart.map((l) => ({ ...l, c: couches.find((c) => c.id === l.id) })).filter((l) => l.c);
const priceText = (c) => (c.price_cents ? money(c.price_cents) : 'Ask for price');
const wasPrice = (c) => (c.price_cents && c.retail_cents > c.price_cents ? ` <s class="was">${money(c.retail_cents)}</s>` : '');
const deliveryFee = (c) => c.delivery_cents || Number(settings.delivery_fee_cents) || 0;
// One trip delivers everything, so the cart is charged its dearest delivery price once.
const cartFee = () => Math.max(0, ...lines().map((l) => deliveryFee(l.c)));
const subtotal = () => lines().reduce((s, l) => s + l.qty * l.c.price_cents, 0);

function showCart() {
  show(!cart.length ? '<h3>Your cart</h3><p>Your cart is empty.</p>' : `<h3>Your cart</h3>
    ${lines().map((l) => `<div class="line"><div>${esc(l.c.name)}${l.qty > 1 ? ' × ' + l.qty : ''}<br><button data-remove="${l.id}">Remove</button></div><b>${money(l.qty * l.c.price_cents)}</b></div>`).join('')}
    <div class="total"><span>Subtotal</span><b>${money(subtotal())}</b></div>
    <button class="btn wide" data-checkout>Check out</button>`);
}
const field = (label, name, attrs = '') => `<label class="field">${label}<input name="${name}" ${attrs}></label>`;
const contactFields = field('Name', 'name', 'required autocomplete="name"') + field('Phone', 'phone', 'type="tel" required autocomplete="tel"') + field('Email (optional)', 'email', 'type="email" autocomplete="email"');

function showCheckout() {
  const fee = cartFee(), pickupOnly = lines().some((l) => l.c.no_delivery);
  show(`<h3>Check out</h3><p>Reserve now and pay when you pick up or receive your couch.</p>
    <form data-form="order">${contactFields}
      <label class="field">How will you get it?<select name="method"><option value="pickup">I'll pick it up</option>${pickupOnly ? '' : `<option value="delivery">Deliver it${fee ? ' (+' + money(fee) + ')' : ' (ask us)'}</option>`}</select></label>
      <label class="field" id="addressField" hidden>Delivery address<input name="address" autocomplete="street-address"></label>
      <label class="field">Note (optional)<textarea name="note"></textarea></label>
      <div class="total"><span>Total</span><b id="total">${money(subtotal())}</b></div>
      <p class="note" id="feeNote" hidden>We will confirm any delivery fee with you before delivering.</p>
      <p class="error" role="alert"></p>
      <button class="btn wide">Reserve my order</button>
      <p class="note">By reserving you agree to our <a href="#terms">Terms of service</a>.</p></form>`);
}
const LEADS = {
  sell: ['Sell us your couch', 'Tell us about it. If it is a fit, we will get back to you with an offer.', 'Couch information'],
  request: ['Special request', 'Looking for something in particular? Tell us and we will keep an eye out.', 'What are you looking for?'],
  question: ['Ask a question', 'Send us a message and we will get back to you.', 'Your question'],
};
const HINTS = {
  sell: 'Include the brand, couch type and size, color, overall condition, asking price and any other details.',
  request: 'Type, color, size and budget.',
};
function leadForm(kind, message = '') {
  const sell = kind === 'sell';
  return `<form data-form="lead" data-kind="${kind}">
    ${field(sell ? 'Full name' : 'Name', 'name', 'required autocomplete="name"')}
    ${field('Phone number', 'phone', 'type="tel" required autocomplete="tel"')}
    ${field('Email address (optional)', 'email', 'type="email" autocomplete="email"')}
    <label class="field">${LEADS[kind][2]}${HINTS[kind] ? `<span class="hint">${HINTS[kind]}</span>` : ''}<textarea name="message" required>${esc(message)}</textarea></label>
    ${sell ? '<label class="field">Photos (optional, up to 3)<input type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple></label>' : ''}
    <p class="error" role="alert"></p><button class="btn wide">Send</button>
    ${sell ? '<p class="note">Sending this form does not guarantee an offer or a purchase. See our <a href="#privacy">Privacy policy</a>.</p>' : ''}</form>`;
}
function showLead(kind, message = '') {
  show(`<h3>${LEADS[kind][0]}</h3><p>${LEADS[kind][1]}</p>${leadForm(kind, message)}`);
}
// Phone photos are huge, so shrink them in the browser before sending.
function shrink(file) {
  return new Promise((resolve, reject) => {
    const fail = () => reject(new Error('That file is not a photo this browser can read.'));
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1200 / Math.max(img.width, img.height));
        const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = fail;
      img.src = reader.result;
    };
    reader.onerror = fail;
    reader.readAsDataURL(file);
  });
}

/* ---------- product page: one for every couch, at #couch-<id> ---------- */
const productId = () => Number((/^couch-(\d+)$/.exec(current) || [])[1]);
let returnTo = null; // the list a shopper came from, so the back arrow lands where they were
const line = (paths) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const PIN = '<path d="M12 21s7-5.700 7-11a7 7 0 0 0-14 0c0 5.3 7 11 7 11zM12 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z"/>';
const TRUCK = '<path d="M2 6h11v10H2zM13 9h5l3 4v3h-8M6 19a1.800 1.800 0 1 0 0-3.600 1.800 1.800 0 0 0 0 3.600zM17 19a1.800 1.800 0 1 0 0-3.600 1.800 1.800 0 0 0 0 3.600z"/>';

function renderProduct() {
  const id = productId();
  if (!id) return;
  const c = couches.find((x) => x.id === id);
  const back = `<button class="back" data-back aria-label="Back to couches">${line('<path d="M20 12H4M10 6l-6 6 6 6"/>')}</button>`;
  if (!c) {
    $('#productPage').innerHTML = `${back}<p class="empty">${couches.length ? 'This couch is no longer available.' : 'Loading…'}</p>`;
    return;
  }
  const fee = deliveryFee(c);
  const slides = [picture(c), ...[c.image2, ...JSON.parse(c.photos || '[]')].filter(Boolean)
    .map((src, i) => `<img src="${esc(src)}" alt="${esc(c.name)}, view ${i + 2}">`)];
  const at = $('#slides')?.dataset.id === String(id) ? $('#slides').scrollLeft : 0;
  const full = (inCart(c.id)?.qty || 0) >= c.qty;
  const facts = [['Condition', c.condition], ['Type', c.category], ['Color', c.color], ['Size', c.dimensions], ['Availability', c.qty ? 'Available' : 'Sold']]
    .filter((f) => f[1]).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
  $('#productPage').innerHTML = `${back}
    <p class="perks">${c.no_delivery ? `<span>${line(PIN)}Available for pick up</span>` : `<span>${line(PIN)}Free pickup</span><span>${line(TRUCK)}${fee ? 'Delivery ' + money(fee) : 'Delivery available, ask us'}</span>`}</p>
    <div class="gallery">
      <div class="pslides" id="slides" data-id="${c.id}">${slides.map((x) => `<div class="pslide">${x}</div>`).join('')}</div>
      ${slides.length > 1 ? `<button class="turn prev" data-turn="-1" aria-label="Previous photo">‹</button><button class="turn next" data-turn="1" aria-label="Next photo">›</button>
      <div class="pdots">${slides.map((x, i) => `<i${i ? '' : ' class="on"'}></i>`).join('')}</div>` : ''}
    </div>
    <div class="info">
      <h1>${esc(c.name)}</h1>
      <p class="price">${priceText(c)}${wasPrice(c)}</p>
      <p class="meta">${esc(['Pre-owned', c.category, c.color].filter(Boolean).join(' · '))}</p>
      ${c.price_cents || !c.qty ? `<button class="btn" data-add="${c.id}" ${full || !c.qty ? 'disabled' : ''}>${c.qty === 0 ? 'Sold' : full ? 'In your cart' : 'Add to cart'}</button>` : ''}
      ${c.qty && c.price_cents ? `<button class="tlink" data-offer="${c.id}">Make an offer</button>` : ''}
      <button class="tlink" data-about="${c.id}">Ask us about this couch</button>
      ${c.description ? `<h2>Description</h2><p class="about-couch">${esc(c.description)}</p>` : ''}
      <h2>Details</h2><dl class="facts">${facts}</dl>
    </div>`;
  const track = $('#slides');
  const mark = () => $$('.pdots i').forEach((d, i) => d.classList.toggle('on', i === Math.round(track.scrollLeft / track.clientWidth)));
  track.addEventListener('scroll', mark, { passive: true });
  if (at) { track.scrollLeft = at; mark(); }
}

function makeOffer(id) {
  const c = couches.find((x) => x.id === id);
  if (!c) return;
  show(`<h3>Make an offer</h3><p>${esc(c.name)}, listed at ${money(c.price_cents)}.</p><form data-form="offer" data-id="${c.id}">
    ${field('Your offer ($)', 'offer', 'type="number" min="1" step="1" inputmode="numeric" required')}
    ${field('Name', 'name', 'required autocomplete="name"')}${field('Phone number', 'phone', 'type="tel" required autocomplete="tel"')}
    <p class="error" role="alert"></p><button class="btn wide">Send offer</button>
    <p class="note">An offer does not hold the couch. See our <a href="#privacy">Privacy policy</a>.</p></form>`);
}

// Contact form for one couch, with the shop's phone number underneath.
function askAbout(id) {
  const c = couches.find((x) => x.id === id);
  if (!c) return;
  const call = settings.phone ? `<a href="tel:${esc(settings.phone.replace(/[^\d+]/g, ''))}">${esc(settings.phone)}</a>` : 'phone number coming soon';
  show(`<h3>Ask us about this couch</h3><p>${esc(c.name)}</p>${leadForm('question', `I'm interested in ${c.name}. `)}
    <p class="call">Or call us: ${call}</p>`);
}

/* ---------- pages: each menu choice is its own page, chosen by the #name in the address ---------- */
const PAGES = {
  shop: ['shop', ''], new: ['shop', 'new'], deals: ['shop', 'deals'],
  how: ['how'], visit: ['visit'], about: ['about'], contact: ['contact'], sell: ['form', 'sell'], request: ['form', 'request'],
  ...Object.fromEntries(Object.keys(PAGE_TEXT).map((k) => [k, ['info', k]])),
};
let current = location.hash.slice(1);
function go(name) {
  current = name;
  // Keeps the Back button working where the browser allows it.
  try { history.pushState(null, '', name ? '#' + name : location.pathname + location.search); } catch {}
  route();
}
let lastRoutedView = null;
function route() {
  const name = current;
  const [view, option] = productId() ? ['product'] : PAGES[name] || ['home'];
  const back = returnTo && returnTo.name === name ? returnTo : null;
  // A stray click on the logo, or any other link back to a view already on screen, used to
  // snap the scroll straight back to its top regardless - which on the home view (long, with
  // the hero and the reveal clip both inside it) looked exactly like the site had reset itself.
  // Only actually jump the scroll when the view is genuinely changing.
  const changingView = view !== lastRoutedView;
  lastRoutedView = view;
  $$('[data-view]').forEach((el) => { el.hidden = el.dataset.view !== view; });
  if (dialog.open) dialog.close();
  if (view === 'shop') {
    collection = option; category = 'All'; $('#search').value = '';
    showFilters(false);
    $('#shop').classList.remove('browsing');
    if (back) { category = back.category; $('#search').value = back.words; $('#sort').value = back.sort; }
    renderShop();
    if (back && back.browsing) $('#shop').classList.add('browsing');
  }
  if (view === 'product') renderProduct();
  if (view === 'form') $('#formPage').innerHTML = `<div class="formgrid"><div class="intro">
    <h1>${LEADS[option][0]}</h1><p>${LEADS[option][1]}</p>${option === 'sell' ? '<img src="photo-sell.jpg" alt="The back of a beige sectional">' : ''}</div>${leadForm(option)}</div>`;
  if (view === 'info') $('#infoPage').innerHTML = `<h1>${PAGE_TEXT[option][0]}</h1>${PAGE_TEXT[option][1]}`;
  if (changingView || back) scrollTo({ top: back ? back.y : 0, behavior: 'instant' });
  onScroll();
  watchRises();
}

document.addEventListener('click', (e) => {
  let t = e.target.closest('button, a');
  // Tapping anywhere else on a listing opens it too.
  if (!t) t = e.target.closest('.card')?.querySelector('a.photo');
  if (e.target === dialog) return dialog.close();
  if (!e.target.closest('#nav')) closeMenu();
  if (!t) return;
  const d = t.dataset;
  const link = t.getAttribute('href');
  if (d.consent) return onConsent(d.consent);
  if (link && link.startsWith('#')) {
    e.preventDefault();
    if (!link.startsWith('#couch-')) returnTo = null;
    else if (!productId()) returnTo = { name: current, category, y: scrollY, browsing: $('#shop').classList.contains('browsing'), words: $('#search').value, sort: $('#sort').value };
    go(link.slice(1));
    if (d.pick) { category = d.pick; renderShop(); }
  }
  if (t.classList.contains('close')) dialog.close();
  else if (t.classList.contains('js-cart')) showCart();
  else if (t.classList.contains('js-ask')) showLead('question');
  else if (d.add) add(Number(d.add));
  else if (d.about) askAbout(Number(d.about));
  else if (d.offer) makeOffer(Number(d.offer));
  else if ('back' in d) go(returnTo ? returnTo.name : 'shop');
  else if (d.turn) $('#slides').scrollBy({ left: Number(d.turn) * $('#slides').clientWidth, behavior: 'smooth' });
  else if (d.remove) { cart = cart.filter((l) => l.id !== Number(d.remove)); saveCart(); renderShop(); showCart(); }
  else if ('checkout' in d) showCheckout();
  else if (d.cat) { category = d.cat; renderShop(); browse(); }
  if (t.closest('#links') && t.id !== 'catToggle') closeMenu();
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'sort') { renderShop(); return browse(); }
  if (e.target.name !== 'method') return;
  const delivery = e.target.value === 'delivery';
  $('#addressField').hidden = !delivery;
  $('#feeNote').hidden = !delivery || cartFee() > 0;
  $('#addressField input').required = delivery;
  $('#total').textContent = money(subtotal() + (delivery ? cartFee() : 0));
});
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target, button = form.querySelector('button'), error = form.querySelector('.error');
  if (!form.dataset.form) return;
  const data = Object.fromEntries(new FormData(form));
  button.disabled = true; error.textContent = '';
  try {
    if (form.dataset.form === 'order') {
      const order = await api('/api/orders', { ...data, items: cart });
      cart = []; saveCart();
      show(`<h3>Reserved. Thank you!</h3><p>Your order number is <b>#${order.id}</b> and the total is <b>${money(order.total_cents)}</b>. We will call you to arrange the rest.</p>`);
      await load();
    } else if (form.dataset.form === 'offer') {
      await api('/api/offers', { couch_id: Number(form.dataset.id), offer_cents: Math.round(Number(data.offer) * 100), name: data.name, phone: data.phone });
      show('<h3>Offer sent</h3><p>Thank you. We will get back to you.</p>');
    } else {
      const files = [...(form.querySelector('[type=file]')?.files || [])];
      if (files.length > 3) throw new Error('Please attach no more than 3 photos.');
      const photos = await Promise.all(files.map(shrink));
      await api('/api/leads', { ...data, photos, kind: form.dataset.kind });
      form.reset(); button.disabled = false;
      show('<h3>Message sent</h3><p>Thank you. We will be in touch.</p>');
    }
  } catch (err) {
    error.textContent = err.message;
    button.disabled = false;
  }
});

/* ---------- cookie choices: nothing optional runs until it is allowed ---------- */
let consent = null;
try { consent = JSON.parse(localStorage.getItem('co-consent')); } catch {}
function choose(next) {
  consent = next;
  try { localStorage.setItem('co-consent', JSON.stringify(next)); } catch {}
  $('#consent').hidden = true;
  renderContact();
}
function consentSettings() {
  $('#consent').hidden = false;
  $('#consentForm').hidden = false;
  $('#consentMore').hidden = true;
  $('#consentSave').hidden = false;
  for (const box of $$('#consentForm input[name]')) box.checked = Boolean(consent?.[box.name]);
}
function onConsent(what) {
  if (what === 'settings') return consentSettings();
  const all = what === 'all';
  const pick = (name) => (what === 'save' ? $(`#consentForm [name=${name}]`).checked : all);
  choose({ maps: pick('maps'), analytics: pick('analytics'), marketing: pick('marketing') });
}
// The cookie notice waits 10 seconds so it does not cover the opening video.
setTimeout(() => { if (!consent) $('#consent').hidden = false; }, 10000);

/* ---------- contact details come from the admin settings ---------- */
function renderContact() {
  const rows = [['Phone', settings.phone], ['Email', settings.email], ['Location', settings.address], ['Hours', settings.hours]].filter((r) => r[1]);
  $('#rows').innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><span>${esc(v)}</span></div>`).join('') || '<div><span>Phone and location coming soon. Send us a message below.</span></div>';
  if (settings.phone) $$('.js-call').forEach((a) => { a.href = 'tel:' + settings.phone.replace(/[^\d+]/g, ''); a.hidden = false; });
  $('#visitRows').innerHTML = $('#rows').innerHTML;
  if (!settings.address) return;
  const q = encodeURIComponent(settings.address);
  $$('#directions, #visitDirections').forEach((a) => { a.href = 'https://maps.google.com/?q=' + q; a.hidden = false; });
  $('#mapBox').innerHTML = consent?.maps
    ? `<iframe class="map" title="Store location" loading="lazy" src="https://maps.google.com/maps?q=${q}&z=15&output=embed"></iframe>`
    : '<div class="map-off"><p>The map is off until you allow maps.</p><button class="tlink" data-consent="settings">Cookie settings</button></div>';
}

async function load() {
  try {
    ({ couches, settings } = await api('/api/catalog'));
    trimCart(); renderShop(); renderContact();
  } catch {
    $('#grid').innerHTML = '<p class="empty">We could not load the couches. Please refresh the page.</p>';
  }
}

/* ---------- gentle rise-in as the lower sections and pages scroll into view ---------- */
const riser = !calm && 'IntersectionObserver' in window && new IntersectionObserver((seen) => {
  seen.filter((e) => e.isIntersecting).forEach((e, i) => {
    e.target.style.transitionDelay = `${Math.min(i, 4) * 80}ms`;
    e.target.classList.add('in');
    riser.unobserve(e.target);
  });
}, { threshold: .12 });
function watchRises() {
  if (!riser) return;
  $$('.sec h2, .sec .cat, .flow li, .tile, .faq details, .closing .wrap, .pill, .sell-band>div, .why>h2, .why dl>div, .read>*, .story>*, #visit .narrow').forEach((el) => {
    if (el.classList.contains('rise')) return;
    el.classList.add('rise');
    riser.observe(el);
  });
}

/* ---------- page behaviour ---------- */
$('#year').textContent = new Date().getFullYear();
function openCategories(open) {
  $('#catMenu').hidden = !open;
  $('#catToggle').setAttribute('aria-expanded', open);
}
function setMenu(open) {
  $('#links').classList.toggle('open', open);
  $('#scrim').classList.toggle('open', open);
  document.documentElement.classList.toggle('menu-open', open);
  $('#toggle').setAttribute('aria-expanded', open);
}
function closeMenu() {
  setMenu(false);
  openCategories(false);
}
$('#toggle').addEventListener('click', () => setMenu(true));
$('#menuClose').addEventListener('click', closeMenu);
$('#scrim').addEventListener('click', closeMenu);
$('#catToggle').addEventListener('click', () => openCategories($('#catMenu').hidden));
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
$('#search').addEventListener('input', renderShop);
$('#filterBtn').addEventListener('click', () => showFilters(!$('#shop').classList.contains('filtering')));
$('#searchBtn').addEventListener('click', () => {
  if ((PAGES[current] || [])[0] !== 'shop') go('shop');
  $('#search').scrollIntoView({ block: 'center', behavior: 'instant' });
  $('#search').focus({ preventScroll: true });
});
$$('[data-art]').forEach((el) => { el.innerHTML = couchSVG(el.dataset.art, el.dataset.color, el.dataset.art); });

// The strip behind the search turns solid once it reaches the header.
const onScroll = () => {
  const strip = $('#shop .searchstrip');
  strip.classList.toggle('stuck', strip.getBoundingClientRect().top <= $('#nav').offsetHeight + 1);
};
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', onScroll);
const fromAddress = () => { current = location.hash.slice(1); route(); };
addEventListener('hashchange', fromAddress);
addEventListener('popstate', fromAddress);
route();


saveCart();
const loading = load();

/* ---------- stay put through a reload ---------- */
// A phone or an app viewer can reload a page by itself. Where the visitor was is noted as they go,
// and a reload within a few minutes returns there without replaying the home video.
const SPOT = 'co-spot';
function saveSpot() {
  // While the intro still holds the page there is nothing worth noting yet.
  if (document.documentElement.classList.contains('scroll-lock')) return;
  try { localStorage.setItem(SPOT, JSON.stringify({ page: current, y: Math.round(scrollY), at: Date.now() })); } catch {}
}
let spot = null;
try { spot = JSON.parse(localStorage.getItem(SPOT)); } catch {}
const asked = location.hash.slice(1);
const resume = spot && Date.now() - spot.at < 10 * 60e3 && (spot.page || spot.y > innerHeight / 2) && (!asked || asked === spot.page);
if (resume) {
  document.documentElement.classList.remove('scroll-lock');
  document.body.classList.remove('scroll-lock');
  removeEventListener('wheel', blockScroll);
  removeEventListener('touchmove', blockScroll);
  skipIntro.click();
  try { history.scrollRestoration = 'manual'; } catch {}
  current = spot.page;
  try { history.replaceState(null, '', current ? '#' + current : location.pathname + location.search); } catch {}
  route();
  loading.then(() => {
    // Twice: once when the couches are in, once after their pictures have taken up their room.
    let moved = false;
    const stop = () => { moved = true; };
    addEventListener('touchstart', stop, { once: true, passive: true });
    addEventListener('wheel', stop, { once: true, passive: true });
    const back = () => { if (!moved) scrollTo({ top: spot.y, behavior: 'instant' }); };
    requestAnimationFrame(back);
    setTimeout(back, 500);
  });
}
setInterval(saveSpot, 700);
addEventListener('pagehide', saveSpot);

// Footer sections fold away on phones and stay open on wider screens.
const wideFoot = matchMedia('(min-width:860px)');
const footer = () => $$('.foot details').forEach((d) => { d.open = wideFoot.matches; });
wideFoot.addEventListener('change', footer);
footer();
