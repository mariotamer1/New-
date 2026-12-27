'use strict';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (c) => (c / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const cents = (v) => Math.round(Number(v || 0) * 100);
const dollars = (c) => (c / 100).toFixed(2);
const today = () => new Date().toLocaleDateString('en-CA');

let data, tab = 'Dashboard', photo = '', photo2 = '', editing = null;
const TABS = ['Dashboard', 'Inventory', 'Orders', 'Sales', 'Expenses', 'Messages', 'Settings'];

async function api(method, url, body) {
  const res = await fetch(url, { method, ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  const out = await res.json().catch(() => ({}));
  if (res.status === 401 && url !== '/api/login') { signedOut(); }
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

const table = (heads, rows, empty) => rows.length
  ? `<div class="scroll"><table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
  : `<p>${empty}</p>`;
const stat = (label, value, neg) => `<div class="stat${neg ? ' neg' : ''}"><span>${label}</span><b>${value}</b></div>`;
const btn = (label, attrs, cls = '') => `<button class="small ${cls}" ${attrs}>${label}</button>`;
const input = (label, name, value = '', attrs = '') => `<label class="field">${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const select = (label, name, options, value) => `<label class="field">${label}<select name="${name}">${options.map((o) => `<option${o === value ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
const cash = 'type="number" min="0" step="0.01" required inputmode="decimal"';

const views = {
  Dashboard() {
    const s = data.summary;
    return `<div class="stats">
        ${stat('Profit', money(s.profit), s.profit < 0)}${stat('Sales', money(s.revenue))}${stat('Cost of couches sold', money(s.cogs))}${stat('Other expenses', money(s.expenses))}
        ${stat('Couches sold', s.sold)}${stat('Couches in stock', s.stock.units)}${stat('Money tied up in stock', money(s.stock.cost))}${stat('Stock at asking price', money(s.stock.retail))}
        ${stat('New orders', s.newOrders)}${stat('Unanswered messages', s.openLeads)}</div>
      <h3>By month</h3>
      ${table(['Month', 'Sales', 'Couch cost', 'Expenses', 'Profit'], s.months.map((m) => `<tr><td>${m.month}</td><td class="num">${money(m.revenue)}</td><td class="num">${money(m.cogs)}</td><td class="num">${money(m.expenses)}</td><td class="num"><b>${money(m.revenue - m.cogs - m.expenses)}</b></td></tr>`), 'Your monthly profit appears here after your first sale.')}
      ${s.lowStock.length ? `<h3>Sold out</h3><p>${s.lowStock.map((c) => esc(c.name)).join(', ')}</p>` : ''}`;
  },
  Inventory() {
    return `<div class="bar"><button class="btn btn-dark" data-edit="0">Add a couch</button>
        ${data.couches.length ? '' : '<button class="btn btn-line" data-samples>Load sample couches</button>'}</div>
      ${table(['', 'Couch', 'In stock', 'Price', 'Your cost', 'Profit each', ''], data.couches.map((c) => {
        const cost = c.cost_cents + c.prep_cents;
        return `<tr><td><span class="thumb">${c.image ? `<img src="${esc(c.image)}" alt="">` : couchSVG(c.category, c.color_hex, '')}</span></td>
          <td><b>${esc(c.name)}</b><br>${esc(c.category)} · ${esc(c.condition)}${c.hidden ? ' · hidden' : ''}</td>
          <td class="num">${c.qty}</td><td class="num">${money(c.price_cents)}</td><td class="num">${money(cost)}</td><td class="num">${money(c.price_cents - cost)}</td>
          <td>${btn('Edit', `data-edit="${c.id}"`)}${c.qty ? btn('Record sale', `data-sell="${c.id}"`) : ''}${btn('Delete', `data-del="couches/${c.id}"`, 'danger')}</td></tr>`;
      }), 'No couches yet. Add your first one.')}`;
  },
  Orders() {
    return table(['Order', 'Customer', 'Items', 'Total', 'Status', ''], data.orders.map((o) => `<tr>
      <td>#${o.id}<br>${o.created_at.slice(0, 10)}</td>
      <td><b>${esc(o.name)}</b><br>${esc(o.phone)}<br>${esc(o.email)}<br>${o.method === 'delivery' ? 'Deliver to ' + esc(o.address) : 'Pickup'}${o.note ? '<br><i>' + esc(o.note) + '</i>' : ''}</td>
      <td>${o.items.map((i) => esc(i.name) + (i.qty > 1 ? ' × ' + i.qty : '')).join('<br>')}</td>
      <td class="num">${money(o.total_cents)}</td><td><span class="status ${o.status}">${o.status}</span></td>
      <td>${o.status === 'new' ? btn('Paid and complete', `data-order="${o.id}" data-status="completed"`) : ''}
        ${o.status !== 'cancelled' ? btn(o.status === 'new' ? 'Cancel' : 'Refund', `data-order="${o.id}" data-status="cancelled"`, 'danger') : ''}</td></tr>`), 'No orders yet.');
  },
  Sales() {
    return `<p class="bar">To record a sale made in person, open Inventory and press “Record sale”.</p>
      ${data.sales.length ? '<div class="bar"><button class="small" data-csv="sales">Download spreadsheet (CSV)</button></div>' : ''}
      ${table(['Date', 'Item', 'Qty', 'Sold for', 'Profit', 'Where', 'Customer', ''], data.sales.map((s) => `<tr>
        <td>${s.sold_on}</td><td>${esc(s.name)}</td><td class="num">${s.qty}</td><td class="num">${money(s.price_cents * s.qty)}</td><td class="num">${money((s.price_cents - s.cost_cents) * s.qty)}</td>
        <td>${esc(s.channel)}</td><td>${esc(s.customer)}</td><td>${s.order_id ? 'Order #' + s.order_id : btn('Undo', `data-del="sales/${s.id}"`, 'danger')}</td></tr>`), 'No sales yet.')}`;
  },
  Expenses() {
    return `<form class="inline" data-form="expense"><div class="two">
        ${input('What was it?', 'label', '', 'required')}${select('Category', 'category', ['Gas / transport', 'Storage', 'Advertising', 'Supplies', 'Rent', 'Other'])}
        ${input('Amount ($)', 'amount', '', cash)}${input('Date', 'spent_on', today(), 'type="date" required')}</div>
        <p class="meta" style="margin-top:10px">Purchase and cleaning costs belong on the couch itself, so do not add them again here.</p>
        <button class="btn btn-dark">Add expense</button></form>
      <h3>All expenses</h3>
      ${data.expenses.length ? '<div class="bar"><button class="small" data-csv="expenses">Download spreadsheet (CSV)</button></div>' : ''}
      ${table(['Date', 'Description', 'Category', 'Amount', ''], data.expenses.map((e) => `<tr><td>${e.spent_on}</td><td>${esc(e.label)}</td><td>${esc(e.category)}</td><td class="num">${money(e.amount_cents)}</td><td>${btn('Delete', `data-del="expenses/${e.id}"`, 'danger')}</td></tr>`), 'No expenses yet.')}`;
  },
  Messages() {
    return table(['Date', 'Type', 'From', 'Message', ''], data.leads.map((l) => `<tr>
      <td>${l.created_at.slice(0, 10)}</td><td>${({ sell: 'Wants to sell', request: 'Special request' })[l.kind] || 'Question'}</td>
      <td><b>${esc(l.name)}</b><br>${esc(l.phone)}<br>${esc(l.email)}</td><td>${esc(l.message)}<br>${JSON.parse(l.photos || '[]').map((p) => `<img src="${esc(p)}" alt="Photo sent with this message" style="max-width:120px;margin:6px 6px 0 0">`).join('')}</td>
      <td>${btn(l.done ? 'Reopen' : 'Mark answered', `data-lead="${l.id}" data-done="${l.done ? 0 : 1}"`)}</td></tr>`), 'No messages yet.');
  },
  Settings() {
    const s = data.settings;
    return `<form class="inline" data-form="settings"><p class="meta" style="margin-top:12px">These appear on your store.</p>
      ${input('Phone', 'phone', s.phone, 'type="tel"')}${input('Email', 'email', s.email, 'type="email"')}${input('Address', 'address', s.address)}${input('Hours', 'hours', s.hours)}
      ${input('Delivery fee ($)', 'fee', dollars(Number(s.delivery_fee_cents)), cash)}
      <button class="btn btn-dark">Save</button></form>`;
  },
};

function render() {
  $('#tabs').innerHTML = TABS.map((t) => `<button class="${t === tab ? 'active' : ''}" data-tab="${t}">${t}</button>`).join('');
  $('#view').innerHTML = `<h2>${tab}</h2>${views[tab]()}`;
}

function open(html) { $('#dialogBody').innerHTML = html; if (!$('#dialog').open) $('#dialog').showModal(); }

function editCouch(id) {
  const c = data.couches.find((x) => x.id === id) || { qty: 1, color_hex: '#838383', price_cents: 0, cost_cents: 0, prep_cents: 0 };
  editing = id; photo = c.image || ''; photo2 = c.image2 || '';
  open(`<h3>${id ? 'Edit couch' : 'Add a couch'}</h3><form data-form="couch">
    ${input('Name', 'name', c.name, 'required maxlength="100"')}
    <div class="two">${select('Category', 'category', data.categories, c.category)}${select('Condition', 'condition', data.conditions, c.condition)}
      ${input('Asking price ($)', 'price', id ? dollars(c.price_cents) : '', cash)}${input('How many', 'qty', c.qty, 'type="number" min="0" step="1" required')}
      ${input('What you paid ($)', 'cost', dollars(c.cost_cents), cash)}${input('Cleaning and repairs ($ each)', 'prep', dollars(c.prep_cents), cash)}
      ${input('Color name', 'color', c.color)}${input('Drawing color (if no photo)', 'color_hex', c.color_hex, 'type="color"')}</div>
    ${input('Size', 'dimensions', c.dimensions, 'placeholder="86 in W × 38 in D × 34 in H"')}
    <label class="field">Description<textarea name="description">${esc(c.description)}</textarea></label>
    <label class="field">Photo<input type="file" id="file" accept="image/jpeg,image/png,image/webp"></label>
    <div id="preview">${preview()}</div>
    <label class="field">Second photo (optional)<input type="file" id="file2" accept="image/jpeg,image/png,image/webp"></label>
    <div id="preview2">${preview2()}</div>
    <label class="check"><input type="checkbox" name="is_new" ${c.is_new ? 'checked' : ''}> Show under New Selections</label>
    <label class="check"><input type="checkbox" name="is_deal" ${c.is_deal ? 'checked' : ''}> Show under Outlet Deals</label>
    <label class="check"><input type="checkbox" name="featured" ${c.featured ? 'checked' : ''}> Feature at the top of the store</label>
    <label class="check"><input type="checkbox" name="hidden" ${c.hidden ? 'checked' : ''}> Hide from the store</label>
    <p class="error" role="alert"></p><button class="btn btn-dark wide">Save couch</button></form>`);
}
const preview = () => photo ? `<img src="${esc(photo)}" alt="Photo preview" style="margin-top:10px;max-height:160px">${btn('Remove photo', 'type="button" data-nophoto')}` : '';

const preview2 = () => photo2 ? `<img src="${esc(photo2)}" alt="Second photo preview" style="margin-top:10px;max-height:160px">${btn('Remove second photo', 'type="button" data-nophoto2')}` : '';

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
  const c = data.couches.find((x) => x.id === id);
  open(`<h3>Record a sale</h3><p>${esc(c.name)}</p><form data-form="sale" data-id="${id}">
    <div class="two">${input('Sold for ($ each)', 'price', dollars(c.price_cents), cash)}${input('How many', 'qty', 1, `type="number" min="1" max="${c.qty}" required`)}
    ${select('Where', 'channel', ['In person', 'Facebook Marketplace', 'OfferUp', 'Craigslist', 'Phone', 'Other'])}${input('Date', 'sold_on', today(), 'type="date" required')}</div>
    ${input('Customer (optional)', 'customer')}<p class="error" role="alert"></p><button class="btn btn-dark wide">Save sale</button></form>`);
}

function csv(name) {
  const cols = name === 'sales' ? ['sold_on', 'name', 'qty', 'price_cents', 'cost_cents', 'channel', 'customer'] : ['spent_on', 'label', 'category', 'amount_cents'];
  const cell = (k, v) => {
    if (k.endsWith('_cents')) return dollars(v);
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stops spreadsheets running it as a formula
    return `"${s.replace(/"/g, '""')}"`;
  };
  const body = [cols.map((c) => c.replace('_cents', '')).join(','), ...data[name].map((r) => cols.map((k) => cell(k, r[k])).join(','))].join('\n');
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([body], { type: 'text/csv' })), download: `couch-outlet-${name}-${today()}.csv` });
  a.click();
  URL.revokeObjectURL(a.href);
}

async function act(fn, done) {
  try { await fn(); await refresh(); if (done) toast(done); }
  catch (e) { toast(e.message); }
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  const d = t.dataset;
  if (t.classList.contains('close')) $('#dialog').close();
  else if (d.tab) { tab = d.tab; render(); }
  else if (d.edit !== undefined) editCouch(Number(d.edit));
  else if (d.sell) recordSale(Number(d.sell));
  else if (d.csv) csv(d.csv);
  else if ('nophoto' in d) { photo = ''; $('#preview').innerHTML = ''; $('#file').value = ''; }
  else if ('nophoto2' in d) { photo2 = ''; $('#preview2').innerHTML = ''; $('#file2').value = ''; }
  else if ('samples' in d) act(() => api('POST', '/api/admin/samples', {}), 'Sample couches added.');
  else if (d.del) { if (confirm('Delete this? It cannot be undone.')) act(() => api('DELETE', '/api/admin/' + d.del), 'Deleted.'); }
  else if (d.order) {
    if (d.status === 'cancelled' && !confirm('Cancel this order and put the couches back in stock?')) return;
    act(() => api('POST', `/api/admin/orders/${d.order}`, { status: d.status }), 'Order updated.');
  } else if (d.lead) act(() => api('POST', `/api/admin/leads/${d.lead}`, { done: d.done === '1' }));
  else if (t.id === 'logout') api('POST', '/api/logout', {}).then(signedOut);
});

document.addEventListener('change', async (e) => {
  const id = e.target.id;
  if ((id !== 'file' && id !== 'file2') || !e.target.files[0]) return;
  try {
    const picked = await shrink(e.target.files[0]);
    if (id === 'file') { photo = picked; $('#preview').innerHTML = preview(); }
    else { photo2 = picked; $('#preview2').innerHTML = preview2(); }
  }
  catch (err) { toast(err.message); e.target.value = ''; }
});

document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const f = Object.fromEntries(new FormData(form));
  const error = form.querySelector('.error'), button = form.querySelector('button:not([type="button"])');
  button.disabled = true;
  try {
    if (form.dataset.form === 'login') {
      await api('POST', '/api/login', f);
      form.reset(); error.textContent = '';
    } else if (form.dataset.form === 'couch') {
      const body = { ...f, price_cents: cents(f.price), cost_cents: cents(f.cost), prep_cents: cents(f.prep), qty: Number(f.qty), image: photo, image2: photo2 };
      await api(editing ? 'PUT' : 'POST', '/api/admin/couches' + (editing ? '/' + editing : ''), body);
      $('#dialog').close(); toast('Couch saved.');
    } else if (form.dataset.form === 'sale') {
      await api('POST', '/api/admin/sales', { ...f, couch_id: Number(form.dataset.id), qty: Number(f.qty), price_cents: cents(f.price) });
      $('#dialog').close(); toast('Sale recorded.');
    } else if (form.dataset.form === 'expense') {
      await api('POST', '/api/admin/expenses', { ...f, amount_cents: cents(f.amount) });
      toast('Expense added.');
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
