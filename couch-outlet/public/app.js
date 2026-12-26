'use strict';
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (c) => (c / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: c % 100 ? 2 : 0 });
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

let couches = [], settings = {}, category = 'All', collection = '';
const COLLECTIONS = { '': 'On the floor now.', new: 'New Selections.', deals: 'Outlet Deals.' };
let cart = [];
try { cart = JSON.parse(localStorage.getItem('co-cart')) || []; } catch {}

async function api(url, body) {
  const res = await fetch(url, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

/* ---------- opening video: scrolling plays it forward and back ---------- */
const film = $('#film');
const FPS = 96; // hero.mp4 has in-between frames so slow scrolling stays smooth
let target = 0, shownAt = 0, ticking = false, last = 0;

// Ease toward the scroll position so wheel notches and swipes glide instead of jumping.
function glide(now) {
  const step = last ? Math.min(100, now - last) : 16;
  last = now;
  shownAt += (target - shownAt) * (1 - Math.exp(-step / 130)); // same speed on any screen
  if (Math.abs(target - shownAt) < .0005) shownAt = target;
  let settled = shownAt === target;
  if (film.duration) {
    // Aim for the middle of a frame and only seek when the frame changes.
    const frame = Math.min(Math.round(film.duration * FPS) - 1, Math.floor(shownAt * film.duration * FPS));
    if (Math.floor(film.currentTime * FPS) !== frame) {
      settled = false;
      if (!film.seeking) film.currentTime = (frame + .5) / FPS;
    }
  }
  ticking = !settled;
  if (ticking) requestAnimationFrame(glide);
  else last = 0;
}
// Words over the video. The invitation shows outside the door; once inside, a reminder
// appears after 3 seconds without scrolling, until the closing view of the whole showroom.
// Times are seconds into each video, so check them whenever a video is replaced.
const CUES = { 'hero-tall.mp4': { inside: 1.2, overview: 5.85 }, 'hero.mp4': { inside: .75, overview: 3.8 } };
let idle = false, idleTimer;
function words() {
  const { inside, overview } = CUES[film.dataset.file];
  const at = film.currentTime; // follow the picture that is actually on screen
  $('#stepIn').classList.toggle('off', at >= inside);
  $('#keepGoing').classList.toggle('off', !(idle && at >= inside && at < overview));
}
function restartIdle() {
  idle = false;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { idle = true; words(); }, 3000);
  words();
}
function scrub() {
  const track = $('#track');
  // The last stretch holds the final frame still (about a second of scrolling), so the page does not rush on.
  const room = track.offsetHeight - innerHeight - innerHeight * 1.3;
  target = calm || room <= 0 ? 0 : Math.min(1, Math.max(0, -track.getBoundingClientRect().top / room));
  if (!ticking) { ticking = true; requestAnimationFrame(glide); }
  restartIdle();
}
// iPhones only draw seeked frames after the video has been started once.
const wake = () => film.play().then(() => {
  film.pause();
  removeEventListener('touchstart', wake);
  scrub();
}).catch(() => {});
addEventListener('touchstart', wake, { passive: true });
film.addEventListener('timeupdate', words);
film.addEventListener('seeked', words);
film.addEventListener('loadedmetadata', () => { wake(); scrub(); });
// Upright phones get the tall video; wider screens get the widescreen one.
const tall = matchMedia('(max-aspect-ratio:4/5)');
function loadFilm() {
  const file = tall.matches ? 'hero-tall.mp4' : 'hero.mp4';
  film.dataset.file = file;
  film.poster = tall.matches ? 'hero-tall.jpg' : 'hero-poster.jpg';
  // Download the whole video first, so scrolling never waits on the network.
  // The phone may be turned while it downloads, so only use it if it is still the right one.
  const use = (src) => { if (film.dataset.file === file) film.src = src; };
  fetch(file)
    .then((r) => (r.ok ? r.blob() : Promise.reject()))
    .then((blob) => use(URL.createObjectURL(blob)))
    .catch(() => use(file));
}
tall.addEventListener('change', loadFilm);
loadFilm();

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

function renderShop() {
  const isNew = collection === 'new';
  // New Selections always offers every type, in the same order.
  const cats = isNew ? Object.keys(TYPE_ICONS) : ['All', ...new Set(couches.map((c) => c.category))];
  $('#shop').classList.toggle('is-new', isNew);
  if (!isNew) $('#shop').classList.remove('browsing');
  $('#search').placeholder = isNew ? 'Search for sofas, sectionals, recliners...' : 'Search by name, color or type';
  if (!cats.includes(category)) category = 'All';
  $$('.filter').forEach((b) => b.remove());
  $('#sort').insertAdjacentHTML('beforebegin', cats.map((c) => `<button class="filter${c === category ? ' active' : ''}" data-cat="${c}">${isNew ? icon(c) : ''}<span>${c}</span></button>`).join(''));
  const sort = $('#sort').value;
  const words = $('#search').value.trim().toLowerCase();
  $('#shopTitle').textContent = COLLECTIONS[collection];
  const list = couches.filter((c) => (category === 'All' || c.category === category) &&
    (!collection || c[collection === 'new' ? 'is_new' : 'is_deal']) &&
    `${c.name} ${c.color} ${c.category} ${c.condition}`.toLowerCase().includes(words));
  if (sort) list.sort((a, b) => (sort === 'low' ? 1 : -1) * (a.price_cents - b.price_cents));
  $('#grid').innerHTML = list.map((c) => {
    const full = (inCart(c.id)?.qty || 0) >= c.qty;
    return `<article class="card">
      <a class="photo" href="#couch-${c.id}" aria-label="View ${esc(c.name)}">${picture(c)}
        ${c.qty === 0 ? '<span class="badge sold">Sold</span>' : c.featured ? '<span class="badge">Featured</span>' : ''}</a>
      <div class="card-body">
        <h3><a href="#couch-${c.id}">${esc(c.name)}</a></h3>
        <p class="meta">${esc([c.category, c.color].filter(Boolean).join(' · '))}</p>
        <div class="card-actions"><span class="price">${priceText(c)}</span>
          ${c.price_cents || !c.qty ? `<button class="btn btn-dark" data-add="${c.id}" ${full ? 'disabled' : ''}>${c.qty === 0 ? 'Sold' : full ? 'In cart' : 'Add to cart'}</button>` : `<button class="btn btn-dark" data-about="${c.id}">Ask about it</button>`}</div>
      </div></article>`;
  }).join('') || `<p class="empty">${words ? 'No couches match your search.' : collection ? 'Nothing here right now. Choose View All in the menu to see every couch.' : 'New couches are on the way. Check back soon.'}</p>`;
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
  $$('.js-count').forEach((e) => { e.textContent = n; });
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
const subtotal = () => lines().reduce((s, l) => s + l.qty * l.c.price_cents, 0);

function showCart() {
  show(!cart.length ? '<h3>Your cart</h3><p>Your cart is empty.</p>' : `<h3>Your cart</h3>
    ${lines().map((l) => `<div class="line"><div>${esc(l.c.name)}${l.qty > 1 ? ' × ' + l.qty : ''}<br><button data-remove="${l.id}">Remove</button></div><b>${money(l.qty * l.c.price_cents)}</b></div>`).join('')}
    <div class="total"><span>Subtotal</span><b>${money(subtotal())}</b></div>
    <button class="btn btn-gold wide" data-checkout>Check out</button>`);
}
const field = (label, name, attrs = '') => `<label class="field">${label}<input name="${name}" ${attrs}></label>`;
const contactFields = field('Name', 'name', 'required autocomplete="name"') + field('Phone', 'phone', 'type="tel" required autocomplete="tel"') + field('Email (optional)', 'email', 'type="email" autocomplete="email"');

function showCheckout() {
  const fee = Number(settings.delivery_fee_cents) || 0;
  show(`<h3>Check out</h3><p>Reserve now and pay when you pick up or receive your couch.</p>
    <form data-form="order">${contactFields}
      <label class="field">How will you get it?<select name="method"><option value="pickup">I'll pick it up</option><option value="delivery">Deliver it${fee ? ' (+' + money(fee) + ')' : ''}</option></select></label>
      <label class="field" id="addressField" hidden>Delivery address<input name="address" autocomplete="street-address"></label>
      <label class="field">Note (optional)<textarea name="note"></textarea></label>
      <div class="total"><span>Total</span><b id="total">${money(subtotal())}</b></div>
      <p class="error" role="alert"></p>
      <button class="btn btn-gold wide">Reserve my order</button></form>`);
}
const LEADS = {
  sell: ['Sell your couch to us', 'Tell us about it and we will get back to you with an offer.', 'Brand, size, color, condition and the price you have in mind'],
  request: ['Special request', 'Looking for something in particular? Tell us and we will keep an eye out.', 'Type, color, size and budget'],
  question: ['Ask a question', 'Send us a message and we will get back to you.', 'Your question'],
};
const leadForm = (kind, message = '') => `<form data-form="lead" data-kind="${kind}">${contactFields}
      <label class="field">${LEADS[kind][2]}<textarea name="message" required>${esc(message)}</textarea></label>
      <p class="error" role="alert"></p><button class="btn btn-gold wide">Send</button></form>`;
function showLead(kind, message = '') {
  show(`<h3>${LEADS[kind][0]}</h3><p>${LEADS[kind][1]}</p>${leadForm(kind, message)}`);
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
  const fee = Number(settings.delivery_fee_cents) || 0;
  const slides = [picture(c)];
  if (c.image2) slides.push(`<img src="${esc(c.image2)}" alt="${esc(c.name)}, second view">`);
  const at = $('#slides')?.dataset.id === String(id) ? $('#slides').scrollLeft : 0;
  const full = (inCart(c.id)?.qty || 0) >= c.qty;
  $('#productPage').innerHTML = `${back}
    <p class="perks"><span>${line(PIN)}Free pickup</span><span>${line(TRUCK)}${fee ? 'Delivery ' + money(fee) : 'Free delivery'}</span></p>
    <div class="gallery">
      <div class="pslides" id="slides" data-id="${c.id}">${slides.map((x) => `<div class="pslide">${x}</div>`).join('')}</div>
      ${slides.length > 1 ? `<button class="turn prev" data-turn="-1" aria-label="Previous photo">‹</button><button class="turn next" data-turn="1" aria-label="Next photo">›</button>
      <div class="pdots">${slides.map((x, i) => `<i${i ? '' : ' class="on"'}></i>`).join('')}</div>` : ''}
    </div>
    <h2>${esc(c.name)}</h2>
    <p class="price">${priceText(c)}</p>
    <p class="meta">${esc([c.category, c.color, c.dimensions].filter(Boolean).join(' · '))}</p>
    ${c.price_cents || !c.qty ? `<button class="btn btn-dark wide" data-add="${c.id}" ${full ? 'disabled' : ''}>${c.qty === 0 ? 'Sold' : full ? 'In your cart' : 'Add to cart'}</button>` : ''}
    <button class="btn btn-line wide" data-about="${c.id}">Ask us about this couch</button>
    ${c.description ? `<h3>Description</h3><p class="about-couch">${esc(c.description)}</p>` : ''}`;
  const track = $('#slides');
  const mark = () => $$('.pdots i').forEach((d, i) => d.classList.toggle('on', i === Math.round(track.scrollLeft / track.clientWidth)));
  track.addEventListener('scroll', mark, { passive: true });
  if (at) { track.scrollLeft = at; mark(); }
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
  about: ['about'], sell: ['form', 'sell'], request: ['form', 'request'],
};
let current = location.hash.slice(1);
function go(name) {
  current = name;
  // Keeps the Back button working where the browser allows it.
  try { history.pushState(null, '', name ? '#' + name : location.pathname + location.search); } catch {}
  route();
}
function route() {
  const name = current;
  const [view, option] = productId() ? ['product'] : PAGES[name] || ['home'];
  const back = returnTo && returnTo.name === name ? returnTo : null;
  $$('[data-view]').forEach((el) => { el.hidden = el.dataset.view !== view; });
  if (dialog.open) dialog.close();
  if (view === 'shop') {
    collection = option; category = 'All'; $('#search').value = '';
    $('#shop').classList.remove('browsing');
    if (back) { category = back.category; $('#search').value = back.words; $('#sort').value = back.sort; }
    renderShop();
    if (back && back.browsing) $('#shop').classList.add('browsing');
  }
  if (view === 'product') renderProduct();
  if (view === 'form') $('#formPage').innerHTML = `<h2>${LEADS[option][0]}</h2><p>${LEADS[option][1]}</p>${leadForm(option)}`;
  // Sections of the home page (How It Works, Contact) scroll into place.
  const section = view === 'home' && name && document.getElementById(name);
  if (section) section.scrollIntoView({ behavior: 'instant' });
  else scrollTo({ top: back ? back.y : 0, behavior: 'instant' });
  onScroll();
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
  if (link && link.startsWith('#')) {
    e.preventDefault();
    if (!link.startsWith('#couch-')) returnTo = null;
    else if (!productId()) returnTo = { name: current, category, y: scrollY, browsing: $('#shop').classList.contains('browsing'), words: $('#search').value, sort: $('#sort').value };
    go(link.slice(1));
  }
  if (t.classList.contains('close')) dialog.close();
  else if (t.classList.contains('js-cart')) showCart();
  else if (t.classList.contains('js-ask')) showLead('question');
  else if (d.add) add(Number(d.add));
  else if (d.about) askAbout(Number(d.about));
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
  $('#addressField input').required = delivery;
  $('#total').textContent = money(subtotal() + (delivery ? Number(settings.delivery_fee_cents) || 0 : 0));
});
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target, button = form.querySelector('button'), error = form.querySelector('.error');
  const data = Object.fromEntries(new FormData(form));
  button.disabled = true; error.textContent = '';
  try {
    if (form.dataset.form === 'order') {
      const order = await api('/api/orders', { ...data, items: cart });
      cart = []; saveCart();
      show(`<h3>Reserved. Thank you!</h3><p>Your order number is <b>#${order.id}</b> and the total is <b>${money(order.total_cents)}</b>. We will call you to arrange the rest.</p>`);
      await load();
    } else {
      await api('/api/leads', { ...data, kind: form.dataset.kind });
      form.reset(); button.disabled = false;
      show('<h3>Message sent</h3><p>Thank you. We will be in touch.</p>');
    }
  } catch (err) {
    error.textContent = err.message;
    button.disabled = false;
  }
});

/* ---------- contact details come from the admin settings ---------- */
function renderContact() {
  const rows = [['Phone', settings.phone], ['Email', settings.email], ['Location', settings.address], ['Hours', settings.hours]].filter((r) => r[1]);
  $('#rows').innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><span>${esc(v)}</span></div>`).join('') || '<div><span>Contact details coming soon.</span></div>';
  if (settings.phone) $$('.js-call').forEach((a) => { a.href = 'tel:' + settings.phone.replace(/[^\d+]/g, ''); a.hidden = false; });
  if (settings.address) {
    const q = encodeURIComponent(settings.address);
    $('#directions').href = 'https://maps.google.com/?q=' + q; $('#directions').hidden = false;
    $('#mapBox').innerHTML = `<iframe class="map" title="Store location" loading="lazy" src="https://maps.google.com/maps?q=${q}&z=15&output=embed"></iframe>`;
  }
}

async function load() {
  try {
    ({ couches, settings } = await api('/api/catalog'));
    trimCart(); renderShop(); renderContact();
  } catch {
    $('#grid').innerHTML = '<p class="empty">We could not load the couches. Please refresh the page.</p>';
  }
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
$('#searchBtn').addEventListener('click', () => {
  if ((PAGES[current] || [])[0] !== 'shop') go('shop');
  $('#search').scrollIntoView({ block: 'center', behavior: 'instant' });
  $('#search').focus({ preventScroll: true });
});
$$('[data-art]').forEach((el) => { el.innerHTML = couchSVG(el.dataset.art, el.dataset.color, el.dataset.art); });

const onScroll = () => { $('#nav').classList.toggle('scrolled', scrollY > 40);
  // Keep the home screen clean: floating buttons appear after it.
  document.body.classList.toggle('at-home', $('#home').getBoundingClientRect().bottom > innerHeight * .5);
  scrub(); };
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', onScroll);
const fromAddress = () => { current = location.hash.slice(1); route(); };
addEventListener('hashchange', fromAddress);
addEventListener('popstate', fromAddress);
route();

const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { threshold: .1 });
$$('.reveal').forEach((el) => io.observe(el));

const carousel = $('#carousel');
const slideAt = () => Math.round(carousel.scrollLeft / carousel.clientWidth);
const goTo = (i) => carousel.scrollTo({ left: ((i + carousel.children.length) % carousel.children.length) * carousel.clientWidth, behavior: 'smooth' });
$('#dots').innerHTML = [...carousel.children].map((_, i) => `<button aria-label="Slide ${i + 1}" data-slide="${i}"></button>`).join('');
const dots = () => $$('#dots button').forEach((d, i) => d.classList.toggle('active', i === slideAt()));
$('#dots').addEventListener('click', (e) => { if (e.target.dataset.slide) goTo(Number(e.target.dataset.slide)); });
$('#prev').addEventListener('click', () => goTo(slideAt() - 1));
$('#next').addEventListener('click', () => goTo(slideAt() + 1));
carousel.addEventListener('scroll', dots, { passive: true });
dots();

$$('.services .service').forEach((card) => {
  if (calm) return;
  card.addEventListener('mousemove', (e) => {
    const r = card.getBoundingClientRect();
    card.style.transform = `perspective(900px) rotateX(${((e.clientY - r.top) / r.height - .5) * -5}deg) rotateY(${((e.clientX - r.left) / r.width - .5) * 5}deg)`;
  });
  card.addEventListener('mouseleave', () => { card.style.transform = ''; });
});

saveCart();
load();
