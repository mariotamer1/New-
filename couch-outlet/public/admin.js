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
  plus: 'M12 5v14M5 12h14', camera: 'M3 8h4l2-3h6l2 3h4v11H3zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7',
  truck: 'M2 6h11v10H2zM13 9h5l3 4v3h-8M6 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4M17 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 13v4M8 20h8',
  bin: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', chat: 'M4 4h16v13H9l-5 4z',
};
const icon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;
const TABS = ['Overview', 'Sales', 'Products', 'Inventory', 'Offers', 'Messages', 'Settings', 'Profit'];

let data, view = 'Overview', photo = '', photo2 = '', editing = null, asked = null;
const ui = { range: 'All time', profitRange: 'Today', breakRange: 'All time', by: 'Month', from: '', to: '', who: 0, open: '', picked: new Set(), search: '', find: '', sort: 'Cost: high to low' };

async function api(method, url, body) {
  const res = await fetch(url, { method, ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  const out = await res.json().catch(() => ({}));
  if (res.status === 401 && url !== '/api/login') signedOut();
  if (!res.ok) throw new Error(out.error || 'Something went wrong.');
  return out;
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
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
const owners = () => [data.settings.owner_name, data.settings.partner_name];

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

/* ---------- pages ---------- */
const pages = {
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
    const series = [...points.keys()].sort().map((k) => points.get(k));
    const revenue = sum(series, (p) => p[0]), expenses = sum(series, (p) => p[1]);
    const chart = (label, value, list, color, tint, ic) => {
      const v = list.length > 1 ? list : [0, list[0] || 0], lo = Math.min(0, ...v), hi = Math.max(1, ...v);
      const line = v.map((n, i) => `${(i / (v.length - 1) * 300).toFixed(1)},${(58 - (n - lo) / (hi - lo) * 52).toFixed(1)}`).join(' ');
      return `<section class="chart" style="--c:${color};--tint:${tint}"><div class="top2"><i>${icon(ic)}</i><div><span>${label}</span><b>${value}</b></div></div>
        <svg viewBox="0 0 300 64" preserveAspectRatio="none"><polygon points="0,64 ${line} 300,64" style="fill:${tint};stroke:none"/><polyline points="${line}" vector-effect="non-scaling-stroke"/></svg></section>`;
    };
    return ['Sales', act('‹ Overview', 'data-go="Overview"', 'light'), `
      ${chart('Revenue', money(revenue), series.map((p) => p[0]), '#6b4ef0', '#e9e5fd', 'Overview')}
      ${chart('Expenses', (expenses ? '-' : '') + money(expenses), series.map((p) => p[1]), '#e0463a', '#fde3e0', 'Inventory')}
      ${chart('Profit', money(revenue - expenses), series.map((p) => p[0] - p[1]), '#2fb45a', '#ddf3e3', 'trophy')}
      ${chips('breakRange', ['Today', 'Last 7 days', 'Last 30 days', 'MTD', 'YTD', 'Last year', 'All time', 'Custom'], 'pills')}
      ${customDates(ui.breakRange)}
      <div class="seg">${['Day', 'Week', 'Month', 'Year'].map((n) => `<button class="${ui.by === n ? 'on' : ''}" data-set="by" data-v="${n}">${n}</button>`).join('')}</div>
      ${panel('Other expenses', costs.map((e) => `<div class="row"><span class="grow">${esc(e.label)}<small>${shortDay(e.spent_on)} · ${esc(e.category)}</small></span><span>${money(e.amount_cents)}</span><button class="link" data-del="expenses/${e.id}">Delete</button></div>`).join('') || none('Gas, storage, advertising and the like.'), '<button class="link" data-expense>Add expense</button>')}`];
  },
  Sales: () => ['Sales', act(icon('plus') + 'Record sale', 'data-record'), `
    ${chips('range', ['Today', '7 days', '30 days', '90 days', 'MTD', 'Year to date', 'All time'])}
    <input class="box" id="search" type="search" placeholder="Search order #, item or amount" value="${esc(ui.search)}" aria-label="Search sales">
    <div id="list">${salesList()}</div>`],
  Products: () => ['Products', act(icon('plus') + 'Add product', 'data-edit="0"'), data.couches.length ? `<section class="panel">${data.couches.map((c) => `
    <div class="item"><div class="head">${thumb(c)}<div><b>${esc(c.name)}</b><small>${money(c.price_cents)} · ${esc(c.category)} · ${c.incoming ? 'On the way' : c.hidden ? 'Hidden' : c.qty ? 'Live' : 'Sold out'}</small></div></div>
    <div class="actions">${act('Edit', `data-edit="${c.id}"`, 'light')}${c.qty && !c.incoming ? act('Record sale', `data-sell="${c.id}"`) : ''}${act('Delete', `data-del="couches/${c.id}"`, 'red')}</div></div>`).join('')}</section>`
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
      <p style="margin-top:20px">The two names on the Profit page (only you see these).</p>
      ${input('Owner', 'owner_name', s.owner_name, 'maxlength="14" required')}${input('Partner', 'partner_name', s.partner_name, 'maxlength="14" required')}
      <p class="error" role="alert"></p><button class="act wide">Save</button></form>`];
  },
  Profit: () => {
    const name = owners()[ui.who];
    const list = saleGroups().map((g) => {
      const mine = g.lines.filter((l) => l.owner === ui.who);
      return { ...g, mine: mine.length, revenue: sum(mine, (l) => l.price_cents * l.qty), profit: sum(mine, (l) => (l.price_cents - l.cost_cents) * l.qty) };
    }).filter((g) => g.mine && inRange(ui.profitRange, g.date));
    const profit = sum(list, (g) => g.profit), revenue = sum(list, (g) => g.revenue);
    return [`${esc(name)}’s profit`, `<span class="group">${owners().map((n, i) => `<button class="who ${ui.who === i ? 'on' : ''}" data-who="${i}">${esc(n)}</button>`).join('')}</span>`, `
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
  const on = view === 'Orders' || view === 'Breakdown' ? 'Overview' : view;
  $('#tabs').innerHTML = TABS.map((t) => `<button class="${t === on && view !== 'Breakdown' ? 'active' : ''}" data-go="${t}">${icon(t)}${t}</button>`).join('');
  const [title, side, body] = pages[view]();
  $('#head').innerHTML = `<h1>${title}</h1>${side}`;
  $('#view').innerHTML = body;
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

function editCouch(id, picture = '') {
  const c = couchOf(id) || { qty: 1, color_hex: '#838383', price_cents: 0, cost_cents: 0, prep_cents: 0 };
  editing = id; photo = picture || c.image || ''; photo2 = c.image2 || '';
  const check = (name, label) => `<label class="check"><input type="checkbox" name="${name}" ${c[name] ? 'checked' : ''}> ${label}</label>`;
  open(id ? 'Edit product' : 'Add product', `<form data-form="couch">
    ${input('Name', 'name', c.name, 'required maxlength="100"')}
    ${select('Category', 'category', data.categories, c.category)}${select('Condition', 'condition', data.conditions, c.condition || 'Good')}
    ${input('Asking price ($)', 'price', id ? dollars(c.price_cents) : '', cash)}${input('How many', 'qty', c.qty, 'type="number" min="0" step="1" required')}
    ${input('What you paid ($)', 'cost', dollars(c.cost_cents), cash)}${input('Cleaning and repairs ($ each)', 'prep', dollars(c.prep_cents), cash)}
    ${select('Profit goes to', 'owner', owners().map((n, i) => [i, n]), c.owner || 0)}
    ${input('Color name', 'color', c.color)}${input('Drawing color (if no photo)', 'color_hex', c.color_hex, 'type="color"')}
    ${input('Size', 'dimensions', c.dimensions, 'placeholder="86 in W × 38 in D × 34 in H"')}
    <label class="field">Description<textarea name="description">${esc(c.description)}</textarea></label>
    <label class="field">Photo<input type="file" id="file" accept="image/jpeg,image/png,image/webp"></label><div id="preview" class="preview-img">${preview(photo, 'data-nophoto')}</div>
    <label class="field">Second photo (optional)<input type="file" id="file2" accept="image/jpeg,image/png,image/webp"></label><div id="preview2" class="preview-img">${preview(photo2, 'data-nophoto2')}</div>
    ${check('incoming', 'On the way (not in the store yet)')}${check('is_new', 'Show under New Selections')}${check('is_deal', 'Show under Outlet Deals')}${check('featured', 'Feature at the top of the store')}${check('hidden', 'Hide from the store')}
    <p class="error" role="alert"></p><button class="act wide">Save product</button></form>`);
}
const preview = (src, attr) => src ? `<img src="${esc(src)}" alt="Photo preview"><button type="button" class="link" ${attr}>Remove photo</button>` : '';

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
  open('Incoming pickups', `${list.map((c) => `<div class="row">${thumb(c)}<span class="grow">${esc(c.name)}<small>${c.qty} on the way</small></span>${act('Arrived', `data-arrived="${c.id}"`)}</div>`).join('') || none('Nothing on the way. Tick “On the way” on a product you have bought but not picked up.')}`);
}
function counter(id) {
  const o = data.offers.find((x) => x.id === id);
  open('Counter offer', `<p>${esc(o.couch_name)}<br>They offered ${money(o.offer_cents)} on ${money(o.list_cents)}.</p><form data-form="counter" data-id="${id}">
    ${input('Your price ($)', 'price', dollars(Math.round((o.offer_cents + o.list_cents) / 200) * 100), cash)}<p class="error" role="alert"></p><button class="act wide">Write the text</button></form>`);
}

async function send(method, url, body, done) {
  try { await api(method, url, body); await refresh(); if (done) toast(done); return true; }
  catch (e) { toast(e.message); await refresh().catch(() => {}); return false; }
}

/* ---------- events ---------- */
document.addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  const d = t.dataset;
  if (t.classList.contains('close') || 'shut' in d) $('#dialog').close();
  else if ('yes' in d) { $('#dialog').close(); asked(); }
  else if (d.go) { view = d.go; ui.picked.clear(); ui.open = ''; render(); window.scrollTo(0, 0); }
  else if (d.set) { ui[d.set] = d.v; ui.picked.clear(); render(); }
  else if (d.who) { ui.who = Number(d.who); render(); }
  else if (d.row) { ui.open = ui.open === d.row ? '' : d.row; $('#list').innerHTML = salesList(); }
  else if (d.open) showOrder(Number(d.open));
  else if (d.edit !== undefined) editCouch(Number(d.edit));
  else if (d.sell) recordSale(Number(d.sell));
  else if ('record' in d) recordSale();
  else if (d.modify) modifySale(Number(d.modify));
  else if ('expense' in d) addExpense();
  else if (d.counter) counter(Number(d.counter));
  else if ('incoming' in d) incoming();
  else if (d.arrived) send('POST', `/api/admin/couches/${d.arrived}/stock`, { incoming: 0 }, 'Added to the store.').then(() => $('#dialog').close());
  else if ('scan' in d) $('#scan').click();
  else if ('nophoto' in d) { photo = ''; $('#preview').innerHTML = ''; $('#file').value = ''; }
  else if ('nophoto2' in d) { photo2 = ''; $('#preview2').innerHTML = ''; $('#file2').value = ''; }
  else if ('samples' in d) send('POST', '/api/admin/samples', {}, 'Sample couches added.');
  else if (d.del) ask('Delete this? It cannot be undone.', 'Delete', () => send('DELETE', '/api/admin/' + d.del, undefined, 'Deleted.'));
  else if (d.cancel) ask('Cancel this order and put the couch back in stock?', 'Cancel order', () => send('POST', `/api/admin/orders/${d.cancel}`, { status: 'cancelled' }, 'Order cancelled.'));
  else if ('undo' in d) ask('Cancel the selected sales and put the couches back in stock?', 'Cancel sales', async () => {
    const chosen = saleGroups().filter((g) => ui.picked.has(g.key));
    ui.picked.clear();
    for (const g of chosen) await send(g.order ? 'POST' : 'DELETE', g.order ? `/api/admin/orders/${g.order}` : `/api/admin/sales/${g.main.id}`, g.order ? { status: 'cancelled' } : undefined, 'Cancelled.');
  });
  else if (d.lead) send('POST', `/api/admin/leads/${d.lead}`, { done: d.done === '1' });
  else if (t.id === 'logout') api('POST', '/api/logout', {}).then(() => { view = 'Overview'; signedOut(); });
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'search') { ui.search = e.target.value; ui.picked.clear(); $('#list').innerHTML = salesList(); }
  else if (e.target.id === 'find') { ui.find = e.target.value; $('#list').innerHTML = stockList(); }
});

document.addEventListener('change', async (e) => {
  const t = e.target, d = t.dataset;
  if (d.pick) { ui.picked[t.checked ? 'add' : 'delete'](d.pick); $('#list').innerHTML = salesList(); }
  else if (t.id === 'all') { ui.picked = new Set(t.checked ? shownSales().map((g) => g.key) : []); $('#list').innerHTML = salesList(); }
  else if (t.id === 'sort') { ui.sort = t.value; $('#list').innerHTML = stockList(); }
  else if ('date' in d) { ui[t.name] = t.value; render(); }
  else if (d.stock) send('POST', `/api/admin/couches/${d.stock}/stock`, { qty: Number(t.value) }, 'Stock saved.');
  else if (d.cost) send('POST', `/api/admin/couches/${d.cost}/stock`, { cost_cents: cents(t.value) }, 'Cost saved.');
  else if (d.status) { if (await send('POST', `/api/admin/orders/${d.status}`, { status: t.value, sold_on: today() }, 'Order updated.')) showOrder(Number(d.status)); }
  else if (t.name === 'couch_id') t.form.price.value = dollars(couchOf(Number(t.value)).price_cents);
  else if (['file', 'file2', 'scan'].includes(t.id) && t.files[0]) {
    try {
      const picked = await shrink(t.files[0]);
      if (t.id === 'scan') { t.value = ''; editCouch(0, picked); }
      else if (t.id === 'file') { photo = picked; $('#preview').innerHTML = preview(photo, 'data-nophoto'); }
      else { photo2 = picked; $('#preview2').innerHTML = preview(photo2, 'data-nophoto2'); }
    } catch (err) { toast(err.message); t.value = ''; }
  }
});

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
      const body = { ...f, price_cents: cents(f.price), cost_cents: cents(f.cost), prep_cents: cents(f.prep), qty: Number(f.qty), image: photo, image2: photo2 };
      await api(editing ? 'PUT' : 'POST', '/api/admin/couches' + (editing ? '/' + editing : ''), body);
      $('#dialog').close(); toast('Saved.');
    } else if (kind === 'sale') {
      await api('POST', '/api/admin/sales', { ...f, couch_id: Number(f.couch_id), qty: Number(f.qty), price_cents: cents(f.price) });
      $('#dialog').close(); toast('Sale recorded.');
    } else if (kind === 'modify') {
      await api('PUT', `/api/admin/sales/${form.dataset.id}`, { price_cents: cents(f.price), sold_on: f.sold_on });
      $('#dialog').close(); toast('Sale updated.');
    } else if (kind === 'expense') {
      await api('POST', '/api/admin/expenses', { ...f, amount_cents: cents(f.amount) });
      $('#dialog').close(); toast('Expense added.');
    } else if (kind === 'counter') {
      const o = data.offers.find((x) => x.id === Number(form.dataset.id));
      const text = `Hi ${o.name}, thanks for your offer on the ${o.couch_name}. I can do ${money(cents(f.price))}. - Couch Outlet by Jack`;
      $('#dialogBody').innerHTML = `<p>${esc(text)}</p><a class="act wide" href="sms:${esc(o.phone.replace(/[^\d+]/g, ''))}?&body=${encodeURIComponent(text)}">Open in Messages</a>`;
      return;
    } else {
      await api('PUT', '/api/admin/settings', { ...f, delivery_fee_cents: cents(f.fee) });
      toast('Saved.');
    }
    await refresh();
  } catch (err) {
    if (error) error.textContent = err.message; else toast(err.message);
  } finally {
    button.disabled = false;
  }
});

refresh().catch(signedOut);
