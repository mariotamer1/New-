const test = require('node:test');
const assert = require('node:assert');
const { createApp } = require('../server.js');

async function start() {
  const server = createApp({ dbFile: ':memory:', password: 'test-password' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, {
      method, headers: { cookie, ...(body && { 'content-type': 'application/json' }) },
      body: body && JSON.stringify(body),
    });
    cookie = res.headers.get('set-cookie')?.split(';')[0] || cookie;
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  return { server, base, call };
}
const couch = { name: 'Test', category: 'Sofa', condition: 'Good', price_cents: 50000, cost_cents: 20000, prep_cents: 3000, qty: 2 };

test('stock, checkout and profit stay consistent', async () => {
  const { server, call } = await start();
  try {
    assert.equal((await call('GET', '/api/admin/data')).status, 401);
    assert.equal((await call('POST', '/api/admin/couches', couch)).status, 401);
    assert.equal((await call('POST', '/api/login', { password: 'nope' })).status, 401);
    assert.equal((await call('POST', '/api/login', { password: 'test-password' })).status, 200);
    const { id } = (await call('POST', '/api/admin/couches', couch)).body;

    const shop = (await call('GET', '/api/catalog')).body.couches[0];
    assert.ok(!('cost_cents' in shop), 'cost must never reach the public store');

    const buyer = { name: 'A', phone: '1', items: [{ id, qty: 1 }] };
    const order = await call('POST', '/api/orders', { ...buyer, items: [{ id, qty: 1, price_cents: 1 }] });
    assert.equal(order.body.total_cents, 50000, 'price comes from the database');
    assert.equal((await call('POST', '/api/orders', { ...buyer, items: [{ id, qty: 2 }] })).status, 409);
    assert.equal((await call('DELETE', `/api/admin/couches/${id}`)).status, 409);

    await call('POST', `/api/admin/orders/${order.body.id}`, { status: 'completed' });
    await call('POST', '/api/admin/sales', { couch_id: id, qty: 1, price_cents: 45000 });
    await call('POST', '/api/admin/expenses', { label: 'Gas', amount_cents: 4000 });
    let data = (await call('GET', '/api/admin/data')).body;
    assert.equal(data.summary.revenue, 95000);
    assert.equal(data.summary.profit, 95000 - 46000 - 4000);
    assert.equal(data.couches[0].qty, 0);

    assert.equal(data.orders.length, 2, 'a sale made in person gets an order number too');
    assert.equal((await call('PUT', `/api/admin/sales/${data.sales[0].id}`, { price_cents: 45000 })).status, 200);

    await call('POST', `/api/admin/orders/${order.body.id}`, { status: 'cancelled' });
    data = (await call('GET', '/api/admin/data')).body;
    assert.equal(data.summary.revenue, 45000);
    assert.equal(data.couches[0].qty, 1);
  } finally { server.close(); }
});

test('offers, pickups on the way and private names', async () => {
  const { server, call } = await start();
  try {
    await call('POST', '/api/login', { password: 'test-password' });
    const { id } = (await call('POST', '/api/admin/couches', { ...couch, incoming: 1 })).body;
    assert.equal((await call('GET', '/api/catalog')).body.couches.length, 0, 'not for sale until it arrives');
    assert.equal((await call('POST', '/api/offers', { couch_id: id, offer_cents: 100, name: 'A', phone: '1' })).status, 409);
    await call('POST', `/api/admin/couches/${id}/stock`, { incoming: 0 });
    assert.equal((await call('POST', '/api/offers', { couch_id: id, offer_cents: 30000, name: 'A', phone: '1' })).status, 200);
    const data = (await call('GET', '/api/admin/data')).body;
    assert.equal(data.offers[0].list_cents, 50000);
    const shop = (await call('GET', '/api/catalog')).body.settings;
    assert.ok(!('partner_name' in shop) && !('owner_name' in shop));
    assert.equal((await call('DELETE', `/api/admin/offers/${data.offers[0].id}`)).status, 200);
  } finally { server.close(); }
});

test('product page: extra photos, retail price and delivery', async () => {
  const { server, call } = await start();
  try {
    await call('POST', '/api/login', { password: 'test-password' });
    const pic = 'data:image/jpeg;base64,AAAA';
    const { id } = (await call('POST', '/api/admin/couches', { ...couch, condition: '', retail_cents: 90000, delivery_cents: 4000, image: pic, image2: pic, photos: [pic, pic] })).body;
    const shown = (await call('GET', '/api/catalog')).body.couches[0];
    assert.equal(JSON.parse(shown.photos).length, 2);
    assert.equal(shown.retail_cents, 90000);
    const buyer = { name: 'A', phone: '1', address: 'x', method: 'delivery', items: [{ id, qty: 1 }] };
    assert.equal((await call('POST', '/api/orders', buyer)).body.total_cents, 54000);
    await call('PUT', `/api/admin/couches/${id}`, { ...couch, no_delivery: 1 });
    assert.equal((await call('POST', '/api/orders', buyer)).status, 409);
    assert.equal((await call('POST', '/api/admin/couches', { ...couch, photos: ['<script>'] })).status, 400);
    assert.equal((await call('POST', '/api/admin/couches', { ...couch, photos: Array(6).fill(pic) })).status, 200);
    assert.equal((await call('POST', '/api/admin/couches', { ...couch, photos: Array(7).fill(pic) })).status, 400);
  } finally { server.close(); }
});

test('a sale total is kept to the cent, and a couch can be hidden from the list', async () => {
  const server = createApp({ dbFile: ':memory:', password: 'test-password' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', cookie }, body: body && JSON.stringify(body) });
    cookie = res.headers.get('set-cookie')?.split(';')[0] || cookie;
    return res.json();
  };
  try {
    await call('POST', '/api/login', { password: 'test-password' });
    await call('POST', '/api/admin/couches', { name: 'Three of a kind', category: 'Sofa', price_cents: 5000, qty: 3, cost_cents: 0, prep_cents: 0 });
    let data = await call('GET', '/api/admin/data');
    const id = data.couches[0].id;
    await call('POST', '/api/admin/sales', { couch_id: id, qty: 3, total_cents: 10000, sold_on: '2026-01-02' });
    data = await call('GET', '/api/admin/data');
    assert.equal(data.sales.reduce((s, x) => s + x.price_cents * x.qty, 0), 10000);
    assert.equal(data.orders[0].total_cents, 10000);
    assert.equal(data.couches[0].qty, 0);
    await call('POST', `/api/admin/couches/${id}/stock`, { hidden: 1 });
    assert.equal((await call('GET', '/api/catalog')).couches.length, 0);
    assert.equal((await call('GET', '/api/admin/data')).couches[0].qty, 0);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test('a restart does not sign the owner out, a new password does', async () => {
  const file = require('node:path').join(require('node:fs').mkdtempSync(require('node:os').tmpdir() + '/co-'), 'db');
  const serve = async (password) => {
    const server = createApp({ dbFile: file, password });
    await new Promise((r) => server.listen(0, r));
    return { server, base: `http://127.0.0.1:${server.address().port}` };
  };
  const close = (s) => new Promise((r) => { s.server.closeAllConnections(); s.server.close(r); });
  let s = await serve('first-password');
  const res = await fetch(s.base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'first-password' }) });
  const cookie = res.headers.get('set-cookie').split(';')[0];
  for (const [password, status] of [['first-password', 200], ['second-password', 401]]) {
    await close(s);
    s = await serve(password);
    assert.equal((await fetch(s.base + '/api/admin/data', { headers: { cookie } })).status, status, password);
  }
  await close(s);
});

test('rejects bad input and hides private files', async () => {
  const { server, base, call } = await start();
  try {
    assert.equal((await call('POST', '/api/orders', { name: 'A', phone: '1', items: [] })).status, 400);
    assert.equal((await call('POST', '/api/leads', { phone: '1' })).status, 400);
    const offer = { kind: 'sell', name: 'A', phone: '1', message: 'sofa' };
    assert.equal((await call('POST', '/api/leads', { ...offer, photos: ['data:image/jpeg;base64,' + 'A'.repeat(1e5)] })).status, 200);
    assert.equal((await call('POST', '/api/leads', { ...offer, photos: ['<script>'] })).status, 400);
    for (const p of ['/server.js', '/../server.js', '/%2e%2e%2fserver.js', '/data/couch-outlet.db']) {
      assert.equal((await fetch(base + p)).status, 404, p);
    }
    for (const p of ['/', '/admin', '/app.js', '/pages.js', '/hero-poster.jpg', '/photo-hero.jpg']) assert.equal((await fetch(base + p)).status, 200, p);
    const part = await fetch(base + '/hero.mp4', { headers: { range: 'bytes=0-99' } });
    assert.equal(part.status, 206);
    assert.equal((await part.arrayBuffer()).byteLength, 100);
  } finally { server.close(); }
});
