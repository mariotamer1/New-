'use strict';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (c) => (c / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const cents = (v) => Math.round(Number(v || 0) * 100);
const dollars = (c) => (c / 100).toFixed(2);
const ymd = (d) => d.toLocaleDateString('en-CA');
const today = () => ymd(new Date());
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
const stamp = (s) => new Date(s.replace(' ', 'T') + 'Z');
const when = (s) => stamp(s).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(/, (?=\d+:)/, ' at ');
const shortDay = (s) => new Date(s + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

const ICONS = {
  Overview: 'M4 20h16M7 17v-6M12 17V5M17 17v-9', Sales: 'M12 3 4 7v10l8 4 8-4V7zM4 7l8 4 8-4M12 11v10',
  Products: 'M3 3h8l10 10-8 8L3 11zM8 8h.01', Inventory: 'M12 4 3 9l9 5 9-5zM3 14l9 5 9-5',
  Offers: 'M3 6h18v12H3zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M6 9v6M18 9v6', Messages: 'M4 4h16v13H9l-5 4z',
  Settings: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  Profit: 'M19 5 5 19M7 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4M17 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  plus: 'M12 5v14M5 12h14', truck: 'M2 6h11v10H2zM13 9h5l3 4v3h-8M6 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4M17 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 13v4M8 20h8',
  up: 'M12 15V4M8 8l4-4 4 4M5 14v5h14v-5',
  camera: 'M3 8h4l2-3h6l2 3h4v11H3zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7',
  bin: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', search: 'M10.5 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.500 15.500 20 20', pencil: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  eye: 'M2 12s3.500-6 10-6 10 6 10 6-3.500 6-10 6-10-6-10-6zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6', chat: 'M4 4h16v13H9l-5 4z',
};
const icon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;
const TABS = ['Overview', 'Sales', 'Products', 'Inventory', 'Offers', 'Messages', 'Settings', 'Profit'];

let shots = [], data, view = 'Overview', editing = 0, asked = null;
// Where you are, and a half-filled product, are kept so a reload of the page puts you back.
const saved = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
let draft = null;
view = saved('co-admin-view') || view;
try { draft = JSON.parse(saved('co-admin-draft')); } catch {}
if (view === 'Form' && !draft) view = 'Products';
const ui = { range: 'All time', profitRange: 'Today', breakRange: 'All time', by: 'Month', from: '', to: '', open: '', picked: new Set(), sel: new Set(), show: 'All products', pfind: '', search: '', find: '', sort: 'Cost: high to low' };

async function api(method, url, body) {
  const res = await fetch(url, { method, ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  const out = await res.json().catch(() => ({}));
  if (res.status === 401 && url !== '/api/login') signedOut();
  if (!res.ok) throw new Error(out.error || 'Something went wrong.');
  return out;
}
function toast(msg, ok) {
  const t = $('#toast');
  t.innerHTML = (ok ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg>' : '') + `<span>${esc(msg)}</span>`;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 3500);
}
function signedOut() { $('#app').hidden = true; $('#login').hidden = false; $('#dialog').close(); }
async function refresh() {
  data = await api('GET', '/api/admin/data');
  $('#login').hidden = true; $('#app').hidden = false;
  render();
}

/* ---------- shared pieces ---------- */
const couchOf = (id) => data.couches.find((c) => c.id === id);
const thumb = (c) => `<span class="thumb">${c && c.image ? `<img src="${esc(c.image)}" alt="">` : couchSVG(c?.category || 'Sofa', c?.color_hex || '#838383', '')}</span>`;
const tile = (label, value, note, attrs = '', cls = '') => `<${attrs ? 'button' : 'div'} class="tile ${cls}" ${attrs}><span>${label}</span><b>${value}</b><small>${note}</small></${attrs ? 'button' : 'div'}>`;
const panel = (title, body, side = '') => `<section class="panel"><header><h2>${title}</h2>${side}</header>${body}</section>`;
const none = (msg) => `<p class="empty">${msg}</p>`;
const chips = (key, names, cls = '') => `<div class="chips ${cls}">${names.map((n) => `<button class="${ui[key] === n ? 'on' : ''}" data-set="${key}" data-v="${n}">${n}</button>`).join('')}</div>`;
const input = (label, name, value = '', attrs = '') => `<label class="field">${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const select = (label, name, options, value) => `<label class="field">${label}<select name="${name}">${options.map((o) => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${String(v) === String(value) ? ' selected' : ''}>${esc(t)}</option>`; }).join('')}</select></label>`;
const cash = 'type="number" min="0" step="0.01" required inputmode="decimal"';
const act = (label, attrs, cls = '') => `<button type="button" class="act ${cls}" ${attrs}>${label}</button>`;

// First and last day (YYYY-MM-DD) of a named range.
function span(name) {
  const now = new Date(), back = (n) => ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
  const y = now.getFullYear();
  return {
    'Today': [back(0), back(0)], '7 days': [back(6), back(0)], '30 days': [back(29), back(0)], '90 days': [back(89), back(0)],
    'MTD': [ymd(new Date(y, now.getMonth(), 1)), back(0)], 'Year to date': [`${y}-01-01`, back(0)], 'YTD': [`${y}-01-01`, back(0)],
    'Last year': [`${y - 1}-01-01`, `${y - 1}-12-31`], 'All time': ['0000', '9999'], 'Custom': [ui.from || '0000', ui.to || '9999'],
  }[name.replace('Last 7 days', '7 days').replace('Last 30 days', '30 days')];
}
const inRange = (name, date) => { const [a, b] = span(name); return date >= a && date <= b; };
const customDates = (name) => name === 'Custom' ? `<div class="dates">${input('From', 'from', ui.from, 'type="date" data-date')}${input('To', 'to', ui.to, 'type="date" data-date')}</div>` : '';

// One entry per order; old sales without an order stand alone.
function saleGroups() {
  const groups = new Map();
  for (const s of data.sales) {
    const key = s.order_id ? 'o' + s.order_id : 's' + s.id;
    const g = groups.get(key) || { key, order: s.order_id, date: s.sold_on, lines: [], revenue: 0, cost: 0 };
    g.lines.push(s);
    g.revenue += s.price_cents * s.qty;
    g.cost += s.cost_cents * s.qty;
    groups.set(key, g);
  }
  for (const g of groups.values()) g.main = g.lines.find((l) => l.couch_id) || g.lines[0];
  return [...groups.values()];
}
const orderRow = (o) => `<button class="row" data-open="${o.id}"><span class="grow"><b>#${o.id}</b> ${esc(o.name)}${o.status === 'new' ? ' · <b>New</b>' : o.status === 'cancelled' ? ' · Cancelled' : ''}<small>${when(o.created_at)} · ${sum(o.items, (i) => i.qty)} item${sum(o.items, (i) => i.qty) === 1 ? '' : 's'} · ${o.method === 'delivery' ? 'Delivery' : 'Pickup'}</small></span><span>${money(o.total_cents)}</span>${thumb(couchOf(o.items[0]?.couch_id))}</button>`;

/* ---------- the trend chart ---------- */
// Every day, week, month or year in the chosen range, including the ones with no sales.
function timeline(dates, bucket) {
  const [from, to] = span(ui.breakRange), now = today(), all = ui.breakRange === 'All time';
  let first = from > '0000' ? from : dates[0] || now;
  let last = to < now ? to : now;
  if (dates.length && dates[dates.length - 1] > last) last = dates[dates.length - 1];
  if (first > last) first = last;
  const d = new Date(bucket(first).padEnd(10, '-01') + 'T12:00'), keys = [];
  const step = (n) => ui.by === 'Day' ? d.setDate(d.getDate() + n) : ui.by === 'Week' ? d.setDate(d.getDate() + 7 * n)
    : ui.by === 'Month' ? d.setMonth(d.getMonth() + n) : d.setFullYear(d.getFullYear() + n);
  for (const end = bucket(last); bucket(ymd(d)) <= end && keys.length < 1000; step(1)) keys.push(bucket(ymd(d)));
  // "All time" always shows at least six steps, so there is a line to read from the start.
  if (all) { step(-keys.length - 1); while (keys.length < 6) { keys.unshift(bucket(ymd(d))); step(-1); } }
  return keys;
}
const short = (cents) => { const d = cents / 100, a = Math.abs(d); return (d < 0 ? '-$' : '$') + (a >= 1000 ? Number((a / 1000).toPrecision(2)) + 'k' : Math.round(a)); };
function trend(keys, series) {
  const profit = series.map((p) => p[0] - p[1]);
  const lo = Math.min(0, ...profit), hi = Math.max(lo + 10000, ...series.flat(), ...profit);
  const n = keys.length, left = 44, width = 290, slot = width / n, bar = Math.max(1, Math.min(7, slot * .32));
  const x = (i) => left + slot * (i + .5), y = (v) => 160 - (v - lo) / (hi - lo) * 150;
  const label = (k) => ui.by === 'Year' ? k : new Date(k.padEnd(10, '-01') + 'T12:00').toLocaleDateString('en-US', ui.by === 'Month' ? { month: 'short', year: '2-digit' } : { month: 'short', day: 'numeric' });
  const every = Math.ceil(n / 5);
  const grid = [0, 1, 2, 3, 4].map((i) => { const v = lo + (hi - lo) * i / 4; return `<path class="grid" d="M${left} ${y(v)}H${left + width}"/><text x="${left - 7}" y="${y(v) + 3.5}" text-anchor="end">${short(v)}</text>`; }).join('');
  const bars = series.map((p, i) => [[p[0], 'rev', -bar], [p[1], 'exp', 0]].map(([v, cls, dx]) => v ? `<rect class="${cls}" x="${x(i) + dx}" y="${y(v)}" width="${bar}" height="${y(0) - y(v)}" rx="1.5"/>` : '').join('')).join('');
  const names = keys.map((k, i) => (n - 1 - i) % every ? '' : `<text x="${Math.min(x(i), 318)}" y="177" text-anchor="middle">${label(k)}</text>`).join('');
  const dots = n > 60 ? '' : profit.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="2.8"/>`).join('');
  return `<section class="panel trend"><header><h2>Trend</h2><small>By ${ui.by.toLowerCase()}</small></header>
    <svg viewBox="0 0 340 184" role="img" aria-label="Revenue, expenses and profit by ${ui.by.toLowerCase()}">${grid}<path class="base" d="M${left} ${y(0)}H${left + width}"/>${bars}
      <polyline points="${profit.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>${dots}${names}</svg>
    <p class="legend"><span><i class="rev"></i>Revenue</span><span><i class="exp"></i>Expenses</span><span><i class="pro"></i>Profit</span></p></section>`;
}

/* ---------- pages ---------- */
const pages = {
  Form: () => productForm(),
  Overview: () => {
    const live = data.couches.filter((c) => !c.hidden && !c.incoming && c.qty > 0).length;
    const here = data.couches.filter((c) => !c.incoming);
    const soldOut = here.filter((c) => !c.qty).length;
    const month = sum(data.sales.filter((s) => inRange('30 days', s.sold_on)), (s) => s.price_cents * s.qty);
    return ['Overview', act(icon('plus') + 'Add product', 'data-edit="0"'), `<div class="tiles">
      ${tile('Live listings', live, 'Published and in stock', 'data-go="Products"')}
      ${tile('New orders', data.summary.newOrders, `${data.orders.length} total`, 'data-go="Orders"')}
      ${tile('Units in stock', sum(here, (c) => c.qty), `${soldOut} sold out`, 'data-go="Inventory"')}
      ${tile('New offers', data.offers.length, `${data.offers.length} total`, 'data-go="Offers"')}
      ${tile('Sales · 30 days ›', money(month), 'Tap for sales breakdown', 'data-go="Breakdown"')}
      ${tile('Messages', data.summary.openLeads, 'Questions + couches to sell', 'data-go="Messages"')}</div>
      ${panel('Recent orders', data.orders.slice(0, 5).map(orderRow).join('') || none('No orders yet.'), '<button class="link" data-go="Orders">All orders</button>')}`];
  },
  Orders: () => ['Orders', act('‹ Overview', 'data-go="Overview"', 'light'),
    panel('All orders', data.orders.map(orderRow).join('') || none('No orders yet.'))],
  Breakdown: () => {
    const sales = data.sales.filter((s) => inRange(ui.breakRange, s.sold_on));
    const costs = data.expenses.filter((e) => inRange(ui.breakRange, e.spent_on));
    const points = new Map();
    const bucket = (d) => ui.by === 'Day' ? d : ui.by === 'Month' ? d.slice(0, 7) : ui.by === 'Year' ? d.slice(0, 4)
      : (() => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() - x.getDay()); return ymd(x); })();
    const add = (date, rev, exp) => { const k = bucket(date), p = points.get(k) || [0, 0]; p[0] += rev; p[1] += exp; points.set(k, p); };
    sales.forEach((s) => add(s.sold_on, s.price_cents * s.qty, s.cost_cents * s.qty));
    costs.forEach((e) => add(e.spent_on, 0, e.amount_cents));
    const keys = timeline([...sales.map((s) => s.sold_on), ...costs.map((e) => e.spent_on)].sort(), bucket);
    const series = keys.map((k) => points.get(k) || [0, 0]);
    const revenue = sum(series, (p) => p[0]), expenses = sum(series, (p) => p[1]);
    const chart = (label, value, list, color, tint, ic) => {
      const v = list.length > 1 ? list : [0, list[0] || 0], lo = Math.min(0, ...v), hi = Math.max(1, ...v);
      const line = v.map((n, i) => `${(i / (v.length - 1) * 300).toFixed(1)},${(58 - (n - lo) / (hi - lo) * 52).toFixed(1)}`).join(' ');
      return `<section class="chart" style="--c:${color};--tint:${tint}"><div class="top2"><i>${icon(ic)}</i><div><span>${label}</span><b>${value}</b></div></div>
        <svg viewBox="0 0 300 64" preserveAspectRatio="none"><polygon points="0,64 ${line} 300,64" style="fill:${tint};stroke:none"/><polyline points="${line}" vector-effect="non-scaling-stroke"/><path class="end" d="M${line.split(' ').pop()}h0" vector-effect="non-scaling-stroke"/></svg></section>`;
    };
    return ['Sales', act('‹ Overview', 'data-go="Overview"', 'light'), `
      ${chart('Revenue', money(revenue), series.map((p) => p[0]), '#6b4ef0', '#e9e5fd', 'Overview')}
      ${chart('Expenses', (expenses ? '-' : '') + money(expenses), series.map((p) => p[1]), '#e0463a', '#fde3e0', 'Inventory')}
      ${chart('Profit', money(revenue - expenses), series.map((p) => p[0] - p[1]), '#2fb45a', '#ddf3e3', 'trophy')}
      ${chips('breakRange', ['Today', 'Last 7 days', 'Last 30 days', 'MTD', 'YTD', 'Last year', 'All time', 'Custom'], 'pills')}
      ${customDates(ui.breakRange)}
      <div class="seg">${['Day', 'Week', 'Month', 'Year'].map((n) => `<button class="${ui.by === n ? 'on' : ''}" data-set="by" data-v="${n}">${n}</button>`).join('')}</div>
      ${trend(keys, series)}`];
  },
  Sales: () => ['Sales', act(icon('plus') + 'Record sale', 'data-record'), `
    ${chips('range', ['Today', '7 days', '30 days', '90 days', 'MTD', 'Year to date', 'All time'])}
    <input class="box" id="search" type="search" placeholder="Search order #, item or amount" value="${esc(ui.search)}" aria-label="Search sales">
    <div id="list">${salesList()}</div>`],
  Products: () => ['Products', act(icon('plus') + 'Add product', 'data-edit="0"'), data.couches.length ? `
    <label class="searchbox">${icon('search')}<input id="pfind" type="search" placeholder="Search title" value="${esc(ui.pfind)}" aria-label="Search products"></label>
    <div class="filterrow"><select id="show" class="box" aria-label="Which products">${['All products', 'Published', 'Hidden', 'Sold out'].map((n) => `<option${n === ui.show ? ' selected' : ''}>${n}</option>`).join('')}</select><span id="count"></span></div>
    <p class="tip">To insert a sale, check mark the box on the top right of a product</p><div id="list"></div>`
    : `<div class="panel empty">No products yet.<br><br>${act('Load sample couches', 'data-samples', 'light')}</div>`],
  Inventory: () => {
    const here = data.couches.filter((c) => !c.incoming), coming = data.couches.length - here.length;
    const missing = here.filter((c) => c.qty && !c.cost_cents).length;
    return ['Inventory', act(icon('camera') + 'Scan', 'data-scan'), `<div class="tiles">
      ${tile('Inventory value (cost)', money(sum(here, (c) => (c.cost_cents + c.prep_cents) * c.qty)), missing ? `${missing} in-stock item${missing === 1 ? '' : 's'} still need${missing === 1 ? 's' : ''} a cost` : 'What you paid, plus cleanup', '', 'pink')}
      ${tile('Retail value', money(sum(here, (c) => c.price_cents * c.qty)), 'At your website prices', '', 'green')}
      ${tile('Units in stock', sum(here, (c) => c.qty), `${here.filter((c) => c.qty).length} items in stock`)}
      <button class="tile" data-incoming>${icon('truck')}<strong>Check incoming pickups</strong><small>${coming} on the way</small></button></div>
      <div style="margin-top:14px"><input class="box" id="find" type="search" placeholder="Search by name" value="${esc(ui.find)}" aria-label="Search inventory">
      <select class="box" id="sort" aria-label="Sort">${['Cost: high to low', 'Cost: low to high', 'Price: high to low', 'Stock: high to low', 'Name: A to Z'].map((o) => `<option${o === ui.sort ? ' selected' : ''}>${o}</option>`).join('')}</select></div>
      <div id="list">${stockList()}</div>`];
  },
  Offers: () => ['Offers', '', data.offers.map((o) => {
    const c = couchOf(o.couch_id), digits = o.phone.replace(/[^\d+]/g, '');
    return `<article class="card"><div class="line"><span>Date</span><span>${when(o.created_at)}</span></div>
      <div class="line">${thumb(c)}<div style="flex:1;text-align:right"><b>${esc(o.couch_name)}</b><br><small>${c ? c.qty : 0} in stock</small></div></div>
      <div class="line"><span>List price</span><span>${money(o.list_cents)}</span></div>
      <div class="line"><span>Offer</span><b>${money(o.offer_cents)}</b><span>${Math.round(o.offer_cents / o.list_cents * 100)}% of list</span></div>
      <div class="line"><span>Customer</span><span>${esc(o.name)}<br><a href="tel:${esc(digits)}">${esc(o.phone)}</a> · <a href="sms:${esc(digits)}">Text</a></span></div>
      <div class="actions apart">${act(icon('bin') + 'Delete', `data-del="offers/${o.id}"`, 'red')}${act(icon('chat') + 'Send counter offer', `data-counter="${o.id}"`)}</div></article>`;
  }).join('') || '<div class="panel empty">No offers yet.<br>They appear here when a customer makes one on a couch.</div>'],
  Messages: () => ['Messages', '', data.leads.map((l) => `<article class="card">
    <div class="line"><span>${({ sell: 'Wants to sell', request: 'Special request' })[l.kind] || 'Question'}${l.done ? ' · answered' : ''}</span><span>${when(l.created_at)}</span></div>
    <b>${esc(l.name)}</b><br><a href="tel:${esc(l.phone)}">${esc(l.phone)}</a>${l.email ? ' · ' + esc(l.email) : ''}<p>${esc(l.message)}</p>
    ${JSON.parse(l.photos || '[]').map((p) => `<img src="${esc(p)}" alt="Photo sent with this message" style="max-width:110px;margin:8px 8px 0 0">`).join('')}
    <div class="actions apart">${act(icon('bin') + 'Delete', `data-del="leads/${l.id}"`, 'red')}${act(l.done ? 'Reopen' : 'Mark answered', `data-lead="${l.id}" data-done="${l.done ? 0 : 1}"`)}</div></article>`).join('')
    || '<div class="panel empty">No messages yet.</div>'],
  Settings: () => {
    const s = data.settings;
    return ['Settings', '', `<form class="card" data-form="settings"><p>These appear on your store.</p>
      ${input('Phone', 'phone', s.phone, 'type="tel"')}${input('Email', 'email', s.email, 'type="email"')}${input('Address', 'address', s.address)}${input('Hours', 'hours', s.hours)}
      ${input('Delivery fee ($)', 'fee', dollars(Number(s.delivery_fee_cents)), cash)}
      <p class="error" role="alert"></p><button class="act wide">Save</button></form>`];
  },
  Profit: () => {
    const list = saleGroups().filter((g) => inRange(ui.profitRange, g.date)).map((g) => ({ ...g, profit: g.revenue - g.cost }));
    const profit = sum(list, (g) => g.profit), revenue = sum(list, (g) => g.revenue);
    return ['Profit', '', `
      ${chips('profitRange', ['Today', '7 days', '30 days', '90 days', 'MTD', 'Year to date', 'All time', 'Custom'])}
      ${customDates(ui.profitRange)}
      <div class="tiles">${tile('Profit', money(profit), `${list.length} sale${list.length === 1 ? '' : 's'}`)}${tile('Margin', (revenue ? Math.round(profit / revenue * 100) : 0) + '%', 'Profit ÷ revenue')}</div>
      ${panel('Profit by sale', list.map((g) => `<div class="row"><span class="grow">${shortDay(g.date)}</span>${thumb(couchOf(g.main.couch_id))}<button class="link" ${g.order ? `data-open="${g.order}"` : ''}>${g.order ? '#' + g.order : 'Sale'}</button><span>${money(g.profit)}</span></div>`).join('') || none('No sales in this period.'))}`];
  },
};

function shownSales() {
  const q = ui.search.trim().toLowerCase().replace(/^#/, '');
  return saleGroups().filter((g) => inRange(ui.range, g.date) && (!q || String(g.order || '') === q || money(g.revenue).includes(q) || g.lines.some((l) => l.name.toLowerCase().includes(q))));
}
function salesList() {
  const list = shownSales();
  if (!list.length) return '<div class="panel empty">No sales in this period.</div>';
  return `<div class="picker"><label><input type="checkbox" id="all" ${list.every((g) => ui.picked.has(g.key)) ? 'checked' : ''}> Select all</label>
      ${ui.picked.size ? act(`Cancel selected (${ui.picked.size})`, 'data-undo', 'red') : ''}</div>
    <section class="panel"><div class="cols title"><i></i><span>Item</span><span>Date</span><span class="end">Revenue</span></div>
    ${list.map((g) => `<div class="cols"><input type="checkbox" data-pick="${g.key}" ${ui.picked.has(g.key) ? 'checked' : ''} aria-label="Select sale">
      <button class="what" data-row="${g.key}">${esc(g.main.name)}</button><span>${g.main.qty > 1 ? g.main.qty + 'x' : ''}</span>${thumb(couchOf(g.main.couch_id))}<span>${shortDay(g.date)}</span><span class="end">${money(g.revenue)}</span></div>
      ${ui.open === g.key ? `<div class="more"><div class="three ${g.revenue < g.cost ? 'loss' : ''}"><div><span>REVENUE</span><b>${money(g.revenue)}</b></div><div><span>COST</span><b>${money(g.cost)}</b></div><div><span>PROFIT</span><b>${money(g.revenue - g.cost)}</b></div></div>
        ${shortDay(g.date)} · ${g.order ? `<button class="link" data-open="${g.order}">#${g.order}</button> · ` : ''}<button class="link" data-modify="${g.main.id}">Modify</button><br>${g.lines.map((l) => esc(l.name)).join('<br>')}</div>` : ''}`).join('')}</section>`;
}
function stockList() {
  const cost = (c) => c.cost_cents + c.prep_cents;
  const sorts = { 'Cost: high to low': (a, b) => cost(b) - cost(a), 'Cost: low to high': (a, b) => cost(a) - cost(b), 'Price: high to low': (a, b) => b.price_cents - a.price_cents, 'Stock: high to low': (a, b) => b.qty - a.qty, 'Name: A to Z': (a, b) => a.name.localeCompare(b.name) };
  const list = data.couches.filter((c) => !c.incoming && c.name.toLowerCase().includes(ui.find.trim().toLowerCase())).sort(sorts[ui.sort]);
  return list.length ? `<section class="panel">${list.map((c) => `<div class="item"><div class="head">${thumb(c)}<div><b>${esc(c.name)}</b><small>${esc(c.category)} · ${esc(c.color)}</small></div><button class="link" data-edit="${c.id}">Edit</button></div>
    <div class="nums"><label>Stock<input type="number" min="0" step="1" inputmode="numeric" data-stock="${c.id}" value="${c.qty}"></label><div>Price<b>${money(c.price_cents)}</b></div>
    <label>Cost $<input type="number" min="0" step="0.01" inputmode="decimal" data-cost="${c.id}" value="${dollars(c.cost_cents)}"></label><div>Total cost<b>${money(cost(c) * c.qty)}</b></div></div></div>`).join('')}</section>`
    : '<div class="panel empty">Nothing here.</div>';
}

function render() {
  if (!pages[view]) view = 'Overview';
  if (view === 'Form' && editing && !couchOf(editing)) view = 'Products';
  if (view !== 'Form') dropDraft();
  try { localStorage.setItem('co-admin-view', view); } catch {}
  const on = view === 'Orders' || view === 'Breakdown' ? 'Overview' : view === 'Form' ? 'Products' : view;
  $('#tabs').innerHTML = TABS.map((t) => `<button class="${t === on && view !== 'Breakdown' ? 'active' : ''}" data-go="${t}">${icon(t)}${t}</button>`).join('');
  const [title, side, body] = pages[view]();
  $('#head').innerHTML = `<h1>${title}</h1>${side}`;
  $('#view').innerHTML = body;
  if (view === 'Form') { if (draft) fillForm(); drawShots(); }
  drawProducts();
}

/* ---------- pop-ups ---------- */
function open(title, html) {
  $('#dialogTitle').textContent = title;
  $('#dialogBody').innerHTML = html;
  if (!$('#dialog').open) $('#dialog').showModal();
  $('#dialog').scrollTop = 0;
}
function ask(question, yes, fn) {
  asked = fn;
  open('Are you sure?', `<p>${question}</p><div class="actions apart">${act('Keep it', 'data-shut', 'light')}${act(yes, 'data-yes', 'red')}</div>`);
}

function showOrder(id) {
  const o = data.orders.find((x) => x.id === id);
  if (!o) return;
  const next = { new: ['new', 'completed', 'cancelled'], completed: ['completed', 'cancelled'], cancelled: ['cancelled'] }[o.status];
  open(`Order #${o.id}`, `<div class="facts"><div><span>Placed</span>${when(o.created_at)}</div><div><span>Delivery</span>${o.method === 'delivery' ? 'Delivery' : 'Local pickup'}</div>
      <div><span>Payment</span>${o.method === 'delivery' ? 'Pay on delivery' : 'Pay at pickup'}</div><div><span>Total</span>${money(o.total_cents)}</div></div>
    <div class="boxed"><h4>Customer</h4><p><b>${esc(o.name)}</b></p>${o.phone ? `<p><a href="tel:${esc(o.phone)}">${esc(o.phone)}</a>${o.email ? ' · ' + esc(o.email) : ''}</p>` : ''}
      <p>${o.method === 'delivery' ? esc(o.address) : 'Local pickup'}</p>${o.note ? `<p><b>Notes:</b> ${esc(o.note)}</p>` : ''}</div>
    <div class="boxed flush">${o.items.map((i) => `<div class="row">${thumb(couchOf(i.couch_id))}<span class="grow">${esc(i.name)}<small>${i.qty} × ${money(i.price_cents)}</small></span><b>${money(i.price_cents * i.qty)}</b></div>`).join('')}</div>
    <div class="sum" style="margin-top:8px"><span>Subtotal</span><span>${money(o.total_cents - o.fee_cents)}</span></div><div class="sum"><span>Delivery</span><span>${money(o.fee_cents)}</span></div>
    <div class="sum total"><span>Total</span><span>${money(o.total_cents)}</span></div>
    <label class="field">Status<select data-status="${o.id}">${next.map((s) => `<option value="${s}"${s === o.status ? ' selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select></label>
    ${o.status === 'cancelled' ? '' : `<div class="actions">${act('Cancel order', `data-cancel="${o.id}"`, 'red')}</div>`}`);
}

/* ---------- the product list ---------- */
const sellable = (c) => c && c.qty > 0 && !c.incoming;
function productCard(c) {
  const sub = [c.category, c.condition, c.no_delivery ? 'Pick up only' : '', c.incoming ? 'On the way' : ''].filter(Boolean).join(' · ');
  const was = c.retail_cents > c.price_cents ? `<span class="was"><s>${money(c.retail_cents)}</s> · -${Math.round((1 - c.price_cents / c.retail_cents) * 100)}%</span>` : '';
  return `<article class="pcard">
    <div class="phead">${thumb(c)}<div><b>${esc(c.name)}</b><small>${esc(sub)}</small></div>
      <input type="checkbox" class="tick" data-sel="${c.id}" ${ui.sel.has(c.id) ? 'checked' : ''} ${sellable(c) ? '' : 'disabled'} aria-label="Select ${esc(c.name)}"></div>
    <div class="pbody">
      <div class="prow"><span>Price</span><b>${money(c.price_cents)}</b>${was}</div>
      <div class="prow"><span>Inventory</span><div class="qty"><button type="button" data-qty="${c.id}" data-by="-1" aria-label="One fewer" ${c.qty ? '' : 'disabled'}>−</button><b>${c.qty}</b><button type="button" data-qty="${c.id}" data-by="1" aria-label="One more">+</button></div></div>
      <div class="prow"><span>Status</span><label class="switch"><input type="checkbox" role="switch" data-pub="${c.id}" ${c.hidden ? '' : 'checked'}><i></i>${c.hidden ? 'Hidden' : 'Published'}</label></div>
      <div class="prow two"><span>Actions</span>${act(icon('pencil') + 'Edit', `data-edit="${c.id}"`, 'light')}<a class="act light" href="/#couch-${c.id}" target="_blank" data-eye="${c.id}" aria-label="View ${esc(c.name)} in the store">${icon('eye')}</a></div>
    </div></article>`;
}
function drawProducts() {
  if (!$('#pfind')) return;
  for (const id of ui.sel) if (!sellable(couchOf(id))) ui.sel.delete(id);
  const words = ui.pfind.trim().toLowerCase();
  const list = data.couches.filter((c) => (ui.show === 'Published' ? !c.hidden : ui.show === 'Hidden' ? c.hidden : ui.show === 'Sold out' ? !c.qty : true)
    && [c.name, c.category, c.condition].join(' ').toLowerCase().includes(words));
  $('#count').textContent = `${list.length} of ${data.couches.length}`;
  $('#list').innerHTML = (ui.sel.size ? `<div class="selbar"><b>${ui.sel.size} selected</b>${act('Record sale', 'data-addsale')}</div>` : '')
    + (list.map(productCard).join('') || '<div class="panel empty">No products match.</div>');
}
function addSale() {
  const list = [...ui.sel].map(couchOf).filter(sellable);
  if (!list.length) return;
  open('Add sale', `<form data-form="addsale">${list.map((c) => `<div data-line="${c.id}"><p class="what">${esc(c.name)}</p>
      <label class="field">Quantity sold<input name="q${c.id}" type="number" min="1" max="${c.qty}" step="1" inputmode="numeric" value="1" required></label>
      <label class="field">Total sold for<span class="money"><i>$</i><input name="t${c.id}" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" required></span></label></div>`).join('')}
    <p class="error" role="alert"></p><button class="act wide">Save sale</button>${act('Cancel', 'data-shut', 'light wide')}</form>`);
}
// The eye opens the public listing. A couch that is not on the store has none to show.
document.addEventListener('click', (e) => {
  const eye = e.target.closest('[data-eye]'), c = eye && couchOf(Number(eye.dataset.eye));
  if (!c || !(c.hidden || c.incoming)) return;
  e.preventDefault();
  toast('Publish it first to view it in the store.');
});

/* ---------- the product page ---------- */
if (view === 'Form') ({ editing, shots } = draft);
function keepDraft() {
  const form = view === 'Form' && $('[data-form="couch"]');
  if (!form) return;
  draft = { editing, fields: Object.fromEntries(new FormData(form)), shots };
  try { localStorage.setItem('co-admin-draft', JSON.stringify(draft)); }
  catch { try { localStorage.setItem('co-admin-draft', JSON.stringify({ ...draft, shots: [] })); } catch {} }
}
function dropDraft() {
  draft = null;
  try { localStorage.removeItem('co-admin-draft'); } catch {}
}
function fillForm() {
  for (const el of $('[data-form="couch"]').elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') el.checked = el.name in draft.fields;
    else el.value = draft.fields[el.name] ?? el.value;
  }
}
document.addEventListener('input', keepDraft);
document.addEventListener('change', keepDraft);
document.addEventListener('click', () => setTimeout(keepDraft));
const extraPhotos = (c) => (Array.isArray(c.photos) ? c.photos : JSON.parse(c.photos || '[]'));
function editCouch(id) {
  const c = couchOf(id);
  editing = c ? id : 0;
  shots = c ? [c.image, c.image2, ...extraPhotos(c)].filter(Boolean) : [];
  view = 'Form';
  dropDraft();
  $('#dialog').close();
  render();
  window.scrollTo(0, 0);
}
function productForm() {
  const c = couchOf(editing) || { qty: 1 };
  const price = (name, label, value, attrs = '') => `<label class="field">${label}<span class="money"><i>$</i><input name="${name}" type="number" min="0" step="0.01" inputmode="decimal" value="${value ? dollars(value) : ''}" ${attrs}></span></label>`;
  return [`<button class="back" data-go="Products">‹ Back</button>`, '', `<form data-form="couch">
    ${panel('Details', `<div class="body">${input('Title', 'name', c.name, 'required maxlength="100" placeholder="e.g. Beige 4-piece sectional"')}
      <label class="field">Description<textarea name="description" maxlength="1200" rows="4" placeholder="What it is, condition notes, what’s included. Start lines with • for bullet points.">${esc(c.description || '')}</textarea></label>
      ${select('Condition', 'condition', [['', 'Choose one'], ...data.conditions, ...(c.condition && !data.conditions.includes(c.condition) ? [c.condition] : [])], c.condition || '')}</div>`)}
    <section class="panel"><header><h2>Photos</h2><small>First photo is the cover. Drag to reorder.</small></header><div class="body">
      <div class="shothead"><div id="shots"></div>${act(icon('up') + 'Paste photo', 'data-paste', 'light')}</div>
      <label class="drop" id="drop">${icon('up')}<span><b>Add photos</b> — click or drop images here</span><small>JPG, PNG, WebP or HEIC-converted. Resized automatically.</small>
        <input type="file" id="file" accept="image/*" multiple></label></div></section>
    ${panel('Pricing', `<div class="body">${price('retail', 'Original / retail price', c.retail_cents)}${price('price', 'Sale price', c.price_cents, 'required')}
      ${price('delivery', 'Delivery price', c.delivery_cents || (c.id ? 0 : Number(data.settings.delivery_fee_cents)))}<p class="hint">Local pickup is always free.</p>
      <label class="check"><input type="checkbox" name="no_delivery" ${c.no_delivery ? 'checked' : ''}><span><b>Not available for delivery</b><br>The store will only show “Available for pick up”.</span></label></div>`)}
    ${panel('Inventory', `<div class="body"><label class="field" for="qty">Quantity in stock</label><div class="stepper"><button type="button" data-step="-1" aria-label="One fewer">−</button>
      <input id="qty" name="qty" type="number" min="0" max="9999" step="1" inputmode="numeric" value="${c.qty}" required><button type="button" data-step="1" aria-label="One more">+</button></div>
      ${price('cost', 'Cost <em>(per item)</em>', c.cost_cents, 'placeholder="0.00"')}</div>`)}
    <div class="formbar"><p class="error" role="alert"></p><button class="act">${c.id ? 'Save product' : 'List product'}</button><div class="pair">${act('Cancel', 'data-go="Products"', 'light')}${c.id ? act(icon('bin') + 'Delete', `data-del="couches/${c.id}"`, 'red') : ''}</div></div></form>`];
}
function drawShots() {
  $('#shots').innerHTML = shots.length ? shots.map((src, i) => `<figure data-shot="${i}"><img src="${esc(src)}" alt="Photo ${i + 1}" draggable="false"><figcaption>${i + 1}</figcaption><button type="button" data-unshot="${i}" aria-label="Remove photo ${i + 1}">✕</button></figure>`).join('') : '<p>No photos yet.</p>';
  keepDraft();
}
async function addShots(files) {
  for (const file of files) {
    if (shots.length >= 8) { toast('A couch can have up to 8 photos.'); break; }
    try { shots.push(await shrink(file)); } catch (err) { toast(err.message); }
  }
  if (view === 'Form') drawShots();
}
async function pastePhoto() {
  try {
    const files = [];
    for (const item of await navigator.clipboard.read()) {
      const type = item.types.find((t) => t.startsWith('image/'));
      if (type) files.push(await item.getType(type));
    }
    if (files.length) await addShots(files); else toast('Copy a photo first, then tap Paste photo.');
  } catch { toast('Pasting is not allowed here. Use Add photos instead.'); }
}
// The product body sent to the server. What the page does not ask about stays as it was.
function productBody(f) {
  const guess = [[/sectional/i, 'Sectional'], [/recliner/i, 'Recliner'], [/sleeper|sofa bed/i, 'Sleeper']].find(([re]) => re.test(f.name))?.[1] || 'Sofa';
  const old = couchOf(editing) || { category: guess, condition: '', color: '', color_hex: '#838383', dimensions: '', prep_cents: 0, owner: 0, incoming: 0, hidden: 0, featured: 0, is_deal: 0, is_new: 1 };
  return { ...old, name: f.name, description: f.description, condition: f.condition, price_cents: cents(f.price), retail_cents: cents(f.retail), delivery_cents: cents(f.delivery),
    no_delivery: f.no_delivery ? 1 : 0, qty: Number(f.qty), cost_cents: cents(f.cost), image: shots[0] || '', image2: shots[1] || '', photos: shots.slice(2) };
}

// Phone photos are huge, so shrink them in the browser before saving.
function shrink(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1400 / Math.max(img.width, img.height));
        const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => reject(new Error('That file is not a photo this browser can read.'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.readAsDataURL(file);
  });
}

function recordSale(id) {
  const list = data.couches.filter((c) => c.qty && !c.incoming);
  const c = list.find((x) => x.id === id) || list[0];
  if (!c) return toast('Nothing in stock to sell.');
  open('Record a sale', `<form data-form="sale">
    ${select('Couch', 'couch_id', list.map((x) => [x.id, x.name]), c.id)}
    ${input('Sold for ($ each)', 'price', dollars(c.price_cents), cash)}${input('How many', 'qty', 1, 'type="number" min="1" required')}
    ${select('Where', 'channel', ['In person', 'Facebook Marketplace', 'OfferUp', 'Craigslist', 'Phone', 'Other'])}${input('Date', 'sold_on', today(), 'type="date" required')}
    ${input('Customer (optional)', 'customer')}<p class="error" role="alert"></p><button class="act wide">Save sale</button></form>`);
}
function modifySale(id) {
  const s = data.sales.find((x) => x.id === id);
  open('Modify sale', `<p>${esc(s.name)}</p><form data-form="modify" data-id="${id}">${input('Sold for ($ each)', 'price', dollars(s.price_cents), cash)}${input('Date', 'sold_on', s.sold_on, 'type="date" required')}
    <p class="error" role="alert"></p><button class="act wide">Save</button></form>`);
}
const addExpense = () => open('Add expense', `<form data-form="expense">${input('What was it?', 'label', '', 'required')}${select('Category', 'category', ['Gas / transport', 'Storage', 'Advertising', 'Supplies', 'Rent', 'Other'])}
  ${input('Amount ($)', 'amount', '', cash)}${input('Date', 'spent_on', today(), 'type="date" required')}<p>What you paid for a couch goes on the couch itself, not here.</p><p class="error" role="alert"></p><button class="act wide">Add expense</button></form>`);
function incoming() {
  const list = data.couches.filter((c) => c.incoming);
  open('Incoming pickups', `${list.map((c) => `<div class="row">${thumb(c)}<span class="grow">${esc(c.name)}<small>${c.qty} on the way</small></span>${act('Arrived', `data-arrived="${c.id}"`)}</div>`).join('') || none('Nothing on the way.')}`);
}
function counter(id) {
  const o = data.offers.find((x) => x.id === id);
  open('Counter offer', `<p>${esc(o.couch_name)}<br>They offered ${money(o.offer_cents)} on ${money(o.list_cents)}.</p><form data-form="counter" data-id="${id}">
    ${input('Your price ($)', 'price', dollars(Math.round((o.offer_cents + o.list_cents) / 200) * 100), cash)}<p class="error" role="alert"></p><button class="act wide">Write the text</button></form>`);
}

async function send(method, url, body, done) {
  try { await api(method, url, body); await refresh(); if (done) toast(done, true); return true; }
  catch (e) { toast(e.message); await refresh().catch(() => {}); return false; }
}

/* ---------- events ---------- */
document.addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  const d = t.dataset;
  if (t.classList.contains('close') || 'shut' in d) $('#dialog').close();
  else if ('yes' in d) { $('#dialog').close(); asked(); }
  else if (d.go) { view = d.go; ui.picked.clear(); ui.sel.clear(); ui.open = ''; render(); window.scrollTo(0, 0); }
  else if (d.set) { ui[d.set] = d.v; ui.picked.clear(); render(); }
  else if (d.row) { ui.open = ui.open === d.row ? '' : d.row; $('#list').innerHTML = salesList(); }
  else if (d.open) showOrder(Number(d.open));
  else if (d.edit !== undefined) editCouch(Number(d.edit));
  else if ('addsale' in d) addSale();
  else if (d.qty) { const c = couchOf(Number(d.qty)); c.qty = Math.max(0, Math.min(9999, c.qty + Number(d.by))); drawProducts(); send('POST', `/api/admin/couches/${c.id}/stock`, { qty: c.qty }, 'Stock saved'); }
  else if ('record' in d) recordSale();
  else if (d.modify) modifySale(Number(d.modify));
  else if ('expense' in d) addExpense();
  else if (d.counter) counter(Number(d.counter));
  else if ('incoming' in d) incoming();
  else if (d.arrived) send('POST', `/api/admin/couches/${d.arrived}/stock`, { incoming: 0 }, 'Added to the store.').then(() => $('#dialog').close());
  else if ('scan' in d) $('#scan').click();
  else if (d.unshot) { shots.splice(Number(d.unshot), 1); drawShots(); }
  else if ('paste' in d) pastePhoto();
  else if (d.step) { const q = $('#qty'); q.value = Math.max(0, Math.min(9999, Number(q.value) + Number(d.step))); }
  else if ('samples' in d) send('POST', '/api/admin/samples', {}, 'Sample couches added.');
  else if (d.del) ask('Delete this? It cannot be undone.', 'Delete', () => send('DELETE', '/api/admin/' + d.del, undefined, 'Deleted.'));
  else if (d.cancel) ask('Cancel this order and put the couch back in stock?', 'Cancel order', () => send('POST', `/api/admin/orders/${d.cancel}`, { status: 'cancelled' }, 'Order cancelled.'));
  else if ('undo' in d) ask('Cancel the selected sales and put the couches back in stock?', 'Cancel sales', async () => {
    const chosen = saleGroups().filter((g) => ui.picked.has(g.key));
    ui.picked.clear();
    for (const g of chosen) await send(g.order ? 'POST' : 'DELETE', g.order ? `/api/admin/orders/${g.order}` : `/api/admin/sales/${g.main.id}`, g.order ? { status: 'cancelled' } : undefined, 'Cancelled.');
  });
  else if (d.lead) send('POST', `/api/admin/leads/${d.lead}`, { done: d.done === '1' });
  else if (t.id === 'logout') api('POST', '/api/logout', {}).then(() => { view = 'Overview'; dropDraft(); try { localStorage.removeItem('co-admin-view'); } catch {} signedOut(); });
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'pfind') { ui.pfind = e.target.value; drawProducts(); }
  else if (e.target.id === 'search') { ui.search = e.target.value; ui.picked.clear(); $('#list').innerHTML = salesList(); }
  else if (e.target.id === 'find') { ui.find = e.target.value; $('#list').innerHTML = stockList(); }
});

document.addEventListener('change', async (e) => {
  const t = e.target, d = t.dataset;
  if (d.sel) { ui.sel[t.checked ? 'add' : 'delete'](Number(d.sel)); drawProducts(); }
  else if (d.pub) send('POST', `/api/admin/couches/${d.pub}/stock`, { hidden: t.checked ? 0 : 1 }, t.checked ? 'Published' : 'Hidden from the store');
  else if (t.id === 'show') { ui.show = t.value; drawProducts(); }
  else if (d.pick) { ui.picked[t.checked ? 'add' : 'delete'](d.pick); $('#list').innerHTML = salesList(); }
  else if (t.id === 'all') { ui.picked = new Set(t.checked ? shownSales().map((g) => g.key) : []); $('#list').innerHTML = salesList(); }
  else if (t.id === 'sort') { ui.sort = t.value; $('#list').innerHTML = stockList(); }
  else if ('date' in d) { ui[t.name] = t.value; render(); }
  else if (d.stock) send('POST', `/api/admin/couches/${d.stock}/stock`, { qty: Number(t.value) }, 'Stock saved.');
  else if (d.cost) send('POST', `/api/admin/couches/${d.cost}/stock`, { cost_cents: cents(t.value) }, 'Cost saved.');
  else if (d.status) { if (await send('POST', `/api/admin/orders/${d.status}`, { status: t.value, sold_on: today() }, 'Order updated.')) showOrder(Number(d.status)); }
  else if (t.name === 'couch_id') t.form.price.value = dollars(couchOf(Number(t.value)).price_cents);
  else if (t.id === 'file' || t.id === 'scan') {
    const files = [...t.files];
    t.value = '';
    if (!files.length) return;
    if (view !== 'Form') editCouch(0);
    await addShots(files);
  }
});

// Photos dropped or pasted onto the product page.
document.addEventListener('dragover', (e) => { if (view === 'Form') e.preventDefault(); });
document.addEventListener('drop', (e) => { if (view === 'Form') { e.preventDefault(); addShots([...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'))); } });
document.addEventListener('paste', (e) => { const files = [...(e.clipboardData?.files || [])]; if (view === 'Form' && files.length) { e.preventDefault(); addShots(files); } });

// Drag a photo onto another to move it there. A copy follows the finger or mouse.
// Pointer events, because the browser's own drag and drop does not work with a finger.
let held = null;
const under = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest('#shots figure');
function letGo() {
  if (!held) return;
  held.ghost.remove();
  held = null;
  drawShots();
}
document.addEventListener('pointerdown', (e) => {
  const f = e.target.closest('[data-shot]');
  if (!f || e.target.closest('button') || held) return;
  e.preventDefault();
  const box = f.getBoundingClientRect(), ghost = f.cloneNode(true);
  ghost.removeAttribute('data-shot');
  ghost.className = 'ghost';
  ghost.style.cssText = `width:${box.width}px;left:${box.left}px;top:${box.top}px`;
  document.body.append(ghost);
  f.classList.add('held');
  held = { from: Number(f.dataset.shot), ghost, dx: e.clientX - box.left, dy: e.clientY - box.top };
});
document.addEventListener('pointermove', (e) => {
  if (!held) return;
  held.ghost.style.left = e.clientX - held.dx + 'px';
  held.ghost.style.top = e.clientY - held.dy + 'px';
  const over = under(e);
  for (const f of document.querySelectorAll('#shots figure')) f.classList.toggle('over', f === over && Number(f.dataset.shot) !== held.from);
  if (e.clientY < 220) window.scrollBy(0, -12);
  else if (e.clientY > window.innerHeight - 170) window.scrollBy(0, 12);
});
document.addEventListener('pointerup', (e) => {
  if (!held) return;
  const over = under(e);
  if (over) shots.splice(Number(over.dataset.shot), 0, shots.splice(held.from, 1)[0]);
  letGo();
});
document.addEventListener('pointercancel', letGo);

document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target, kind = form.dataset.form;
  const f = Object.fromEntries(new FormData(form));
  const error = form.querySelector('.error'), button = form.querySelector('button:not([type="button"])');
  button.disabled = true;
  try {
    if (kind === 'login') {
      await api('POST', '/api/login', f);
      form.reset(); error.textContent = '';
    } else if (kind === 'couch') {
      const made = !editing;
      await api(editing ? 'PUT' : 'POST', '/api/admin/couches' + (editing ? '/' + editing : ''), productBody(f));
      // Only leave the form if it is still the page you are on; a slow save must not pull you off another one.
      if (form.isConnected) { view = 'Products'; dropDraft(); window.scrollTo(0, 0); }
      toast(made ? 'Product created' : 'Changes saved', true);
    } else if (kind === 'addsale') {
      // Each couch leaves the pop-up once it is saved, so trying again cannot record it twice.
      for (const line of form.querySelectorAll('[data-line]')) {
        const id = Number(line.dataset.line);
        await api('POST', '/api/admin/sales', { couch_id: id, qty: Number(f['q' + id]), total_cents: cents(f['t' + id]), sold_on: today(), channel: 'In person' });
        ui.sel.delete(id);
        line.remove();
      }
      $('#dialog').close(); toast('Sale saved', true);
    } else if (kind === 'sale') {
      await api('POST', '/api/admin/sales', { ...f, couch_id: Number(f.couch_id), qty: Number(f.qty), price_cents: cents(f.price) });
      $('#dialog').close(); toast('Sale recorded', true);
    } else if (kind === 'modify') {
      await api('PUT', `/api/admin/sales/${form.dataset.id}`, { price_cents: cents(f.price), sold_on: f.sold_on });
      $('#dialog').close(); toast('Sale updated', true);
    } else if (kind === 'expense') {
      await api('POST', '/api/admin/expenses', { ...f, amount_cents: cents(f.amount) });
      $('#dialog').close(); toast('Expense added', true);
    } else if (kind === 'counter') {
      const o = data.offers.find((x) => x.id === Number(form.dataset.id));
      const text = `Hi ${o.name}, thanks for your offer on the ${o.couch_name}. I can do ${money(cents(f.price))}. - Couch Outlet by Jack`;
      $('#dialogBody').innerHTML = `<p>${esc(text)}</p><a class="act wide" href="sms:${esc(o.phone.replace(/[^\d+]/g, ''))}?&body=${encodeURIComponent(text)}">Open in Messages</a>`;
      return;
    } else {
      await api('PUT', '/api/admin/settings', { ...f, delivery_fee_cents: cents(f.fee) });
      toast('Saved', true);
    }
    await refresh();
  } catch (err) {
    if (error) error.textContent = err.message; else toast(err.message);
  } finally {
    button.disabled = false;
  }
});

refresh().catch(signedOut);
