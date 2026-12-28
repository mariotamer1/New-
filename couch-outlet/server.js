'use strict';
// Couch Outlet by Jack: web server, database and admin API.
// No dependencies; needs Node 22.5 or newer (built-in SQLite).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const PUBLIC = path.join(__dirname, 'public');
const CATEGORIES = ['Sofa', 'Sectional', 'Recliner', 'Sleeper'];
const CONDITIONS = ['New', 'Excellent', 'Good', 'Fair', 'Poor'];
const OLD_CONDITIONS = ['Like new', 'Very good']; // still accepted on couches saved with them
const PUBLIC_SETTINGS = ['phone', 'email', 'address', 'hours', 'delivery_fee_cents'];
// owner_name and partner_name split the Profit page; they never go to the store.
const SETTING_KEYS = [...PUBLIC_SETTINGS, 'owner_name', 'partner_name'];

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/* ---------- input helpers ---------- */
const text = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const need = (v, label, max) => {
  const s = text(v, max);
  if (!s) throw new HttpError(400, `${label} is required.`);
  return s;
};
const whole = (v, label, max = 1e9) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > max) throw new HttpError(400, `${label} must be a whole number, 0 or more.`);
  return n;
};
const day = (v) => {
  const s = text(v, 10);
  if (!s) return new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw new HttpError(400, 'Date must look like 2026-01-31.');
  return s;
};

function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS couches(
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, condition TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '', color_hex TEXT NOT NULL DEFAULT '#838383',
      dimensions TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '',
      price_cents INTEGER NOT NULL, cost_cents INTEGER NOT NULL DEFAULT 0, prep_cents INTEGER NOT NULL DEFAULT 0,
      qty INTEGER NOT NULL DEFAULT 1 CHECK(qty >= 0), featured INTEGER NOT NULL DEFAULT 0,
      is_new INTEGER NOT NULL DEFAULT 0, is_deal INTEGER NOT NULL DEFAULT 0,
      hidden INTEGER NOT NULL DEFAULT 0, image TEXT NOT NULL DEFAULT '', image2 TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS orders(
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL DEFAULT '',
      method TEXT NOT NULL, address TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
      fee_cents INTEGER NOT NULL DEFAULT 0, total_cents INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'new',
      created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS order_items(
      id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL, couch_id INTEGER NOT NULL, name TEXT NOT NULL,
      qty INTEGER NOT NULL, price_cents INTEGER NOT NULL, cost_cents INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sales(
      id INTEGER PRIMARY KEY, couch_id INTEGER, order_id INTEGER, name TEXT NOT NULL, qty INTEGER NOT NULL,
      price_cents INTEGER NOT NULL, cost_cents INTEGER NOT NULL, channel TEXT NOT NULL DEFAULT '',
      customer TEXT NOT NULL DEFAULT '', sold_on TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS expenses(
      id INTEGER PRIMARY KEY, label TEXT NOT NULL, category TEXT NOT NULL,
      amount_cents INTEGER NOT NULL, spent_on TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS leads(
      id INTEGER PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '', message TEXT NOT NULL DEFAULT '', done INTEGER NOT NULL DEFAULT 0,
      photos TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS offers(
      id INTEGER PRIMARY KEY, couch_id INTEGER NOT NULL, couch_name TEXT NOT NULL, list_cents INTEGER NOT NULL,
      offer_cents INTEGER NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  // Databases made before New Selections and Outlet Deals need the two new columns.
  const have = db.prepare('PRAGMA table_info(couches)').all().map((c) => c.name);
  for (const col of ['is_new', 'is_deal']) {
    if (!have.includes(col)) db.exec(`ALTER TABLE couches ADD COLUMN ${col} INTEGER NOT NULL DEFAULT 0`);
  }
  if (!have.includes('image2')) db.exec("ALTER TABLE couches ADD COLUMN image2 TEXT NOT NULL DEFAULT ''");
  if (!db.prepare('PRAGMA table_info(leads)').all().some((c) => c.name === 'photos')) db.exec("ALTER TABLE leads ADD COLUMN photos TEXT NOT NULL DEFAULT '[]'");
  // retail: the price new. delivery_cents 0 means the store's usual fee. photos: the third photo onwards.
  for (const col of ['retail_cents INTEGER NOT NULL DEFAULT 0', 'delivery_cents INTEGER NOT NULL DEFAULT 0', 'no_delivery INTEGER NOT NULL DEFAULT 0', "photos TEXT NOT NULL DEFAULT '[]'"]) {
    if (!db.prepare('PRAGMA table_info(couches)').all().some((c) => col.startsWith(c.name + ' '))) db.exec(`ALTER TABLE couches ADD COLUMN ${col}`);
  }
  // incoming: bought but not here yet. owner: 0 the owner, 1 the partner.
  for (const [table, col] of [['couches', 'incoming'], ['couches', 'owner'], ['sales', 'owner']]) {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} INTEGER NOT NULL DEFAULT 0`);
  }
  return db;
}

function createApp({ dbFile, password, listings = [] }) {
  if (!password || password.length < 4) throw new Error('Admin password must be at least 4 characters.');
  const db = openDb(dbFile);
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const get = (sql, ...a) => db.prepare(sql).get(...a);
  const run = (sql, ...a) => db.prepare(sql).run(...a);
  const tx = (fn) => {
    db.exec('BEGIN IMMEDIATE');
    try { const out = fn(); db.exec('COMMIT'); return out; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  const found = (row, what) => { if (!row) throw new HttpError(404, `${what} not found.`); return row; };
  const settings = () => {
    const s = { phone: '', email: '', address: '', hours: '', delivery_fee_cents: '0', owner_name: 'Jack', partner_name: 'Partner' };
    for (const r of all('SELECT * FROM settings')) s[r.key] = r.value;
    return s;
  };

  /* ---------- auth ---------- */
  // Sign-ins are kept in the database so a restart does not end them. Only a fingerprint is stored,
  // and it includes the password, so changing the password signs everyone out.
  const digest = (s) => crypto.createHash('sha256').update(s).digest();
  const cookie = (req) => (/(?:^|;\s*)co_session=([a-f0-9]+)/.exec(req.headers.cookie || '') || [])[1];
  const sessionKey = (token) => digest(`${token}\0${password}`).toString('hex');
  const signedIn = (req) => Boolean(cookie(req) && get('SELECT 1 x FROM sessions WHERE key=? AND expires>?', sessionKey(cookie(req)), Date.now()));

  const hits = new Map();
  function limit(req, bucket, max, minutes) {
    // Behind a host's proxy, the last X-Forwarded-For entry is the one the proxy added.
    const ip = process.env.TRUST_PROXY
      ? String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()
      : req.socket.remoteAddress;
    const key = `${bucket}:${ip}`, now = Date.now();
    const list = (hits.get(key) || []).filter((t) => now - t < minutes * 60000);
    if (list.length >= max) throw new HttpError(429, 'Too many tries. Please wait a few minutes.');
    list.push(now);
    hits.set(key, list);
  }

  /* ---------- couches ---------- */
  const PUBLIC_COLS = 'id,name,category,condition,color,color_hex,dimensions,description,price_cents,qty,featured,is_new,is_deal,image,image2,retail_cents,delivery_cents,no_delivery,photos';

  function couchFields(b) {
    const category = text(b.category), condition = text(b.condition);
    if (!CATEGORIES.includes(category)) throw new HttpError(400, 'Pick a category.');
    if (condition && ![...CONDITIONS, ...OLD_CONDITIONS].includes(condition)) throw new HttpError(400, 'Pick a condition.');
    const image = String(b.image || ''), image2 = String(b.image2 || '');
    const more = Array.isArray(b.photos) ? b.photos.map(String) : [];
    if (more.length > 6) throw new HttpError(400, 'A couch can have up to 8 photos.');
    for (const p of [image, image2, ...more]) {
      if (p && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p)) throw new HttpError(400, 'Photo must be a JPG, PNG or WebP.');
    }
    const hex = text(b.color_hex, 7);
    return [
      need(b.name, 'Name', 100), category, condition, text(b.color, 40),
      /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#838383',
      text(b.dimensions, 80), text(b.description, 1200),
      whole(b.price_cents, 'Price'), whole(b.cost_cents ?? 0, 'Purchase cost'), whole(b.prep_cents ?? 0, 'Cleaning and repair cost'),
      whole(b.qty, 'Quantity', 9999), b.featured ? 1 : 0, b.hidden ? 1 : 0, image, b.is_new ? 1 : 0, b.is_deal ? 1 : 0, image2,
      b.incoming ? 1 : 0, Number(b.owner) === 1 ? 1 : 0,
      whole(b.retail_cents ?? 0, 'Retail price'), whole(b.delivery_cents ?? 0, 'Delivery price'), b.no_delivery ? 1 : 0, JSON.stringify(more),
    ];
  }
  const COLS = ['name', 'category', 'condition', 'color', 'color_hex', 'dimensions', 'description',
    'price_cents', 'cost_cents', 'prep_cents', 'qty', 'featured', 'hidden', 'image', 'is_new', 'is_deal', 'image2', 'incoming', 'owner',
    'retail_cents', 'delivery_cents', 'no_delivery', 'photos'];
  const addCouch = (b) => run(`INSERT INTO couches(${COLS}) VALUES(${COLS.map(() => '?')})`, ...couchFields(b));

  // Add each listing once. The settings row remembers it, so a deleted couch stays deleted.
  for (const item of listings) {
    const key = `listing:${item.name}`;
    if (get('SELECT 1 x FROM settings WHERE key=?', key)) continue;
    addCouch(item);
    run('INSERT INTO settings(key,value) VALUES(?,?)', key, 'added');
  }

  /* ---------- orders ---------- */
  function placeOrder(b) {
    const name = need(b.name, 'Name', 100), phone = need(b.phone, 'Phone', 40);
    const method = b.method === 'delivery' ? 'delivery' : 'pickup';
    const address = method === 'delivery' ? need(b.address, 'Delivery address', 300) : '';
    if (!Array.isArray(b.items) || !b.items.length || b.items.length > 20) throw new HttpError(400, 'Your cart is empty.');
    return tx(() => {
      // One trip delivers everything, so the dearest delivery price in the cart is charged once.
      let total = 0, fee = 0;
      const lines = b.items.map((it) => {
        const qty = whole(it.qty, 'Quantity', 99);
        const c = get('SELECT * FROM couches WHERE id=? AND hidden=0 AND incoming=0', whole(it.id, 'Item'));
        if (!qty || !c) throw new HttpError(409, 'An item in your cart is no longer available.');
        if (!c.price_cents) throw new HttpError(409, `Please ask us for the price of "${c.name}".`);
        // Prices come from the database, never from the browser.
        const taken = run('UPDATE couches SET qty=qty-? WHERE id=? AND qty>=?', qty, c.id, qty);
        if (!taken.changes) throw new HttpError(409, `Sorry, "${c.name}" just sold out.`);
        total += c.price_cents * qty;
        if (method === 'delivery') {
          if (c.no_delivery) throw new HttpError(409, `"${c.name}" is pickup only.`);
          fee = Math.max(fee, c.delivery_cents || Number(settings().delivery_fee_cents) || 0);
        }
        return [c.id, c.name, qty, c.price_cents, c.cost_cents + c.prep_cents];
      });
      total += fee;
      const id = Number(run(
        'INSERT INTO orders(name,phone,email,method,address,note,fee_cents,total_cents) VALUES(?,?,?,?,?,?,?,?)',
        name, phone, text(b.email, 120), method, address, text(b.note, 600), fee, total).lastInsertRowid);
      for (const l of lines) run('INSERT INTO order_items(order_id,couch_id,name,qty,price_cents,cost_cents) VALUES(?,?,?,?,?,?)', id, ...l);
      return { id, total_cents: total };
    });
  }

  // new -> completed (money received) or cancelled (stock returns).
  // completed -> cancelled is a refund: the sale is removed and stock returns.
  function setOrderStatus(id, status, soldOn) {
    return tx(() => {
      const o = found(get('SELECT * FROM orders WHERE id=?', id), 'Order');
      const allowed = { new: ['completed', 'cancelled'], completed: ['cancelled'], cancelled: [] };
      if (!allowed[o.status].includes(status)) throw new HttpError(409, `A ${o.status} order cannot be changed to "${status}".`);
      const items = all('SELECT * FROM order_items WHERE order_id=?', id);
      if (status === 'completed') {
        const insert = (couch, label, qty, price, cost) => run(
          'INSERT INTO sales(couch_id,order_id,name,qty,price_cents,cost_cents,channel,customer,sold_on,owner) VALUES(?,?,?,?,?,?,?,?,?,?)',
          couch, id, label, qty, price, cost, 'Website', o.name, day(soldOn), get('SELECT owner FROM couches WHERE id=?', couch)?.owner || 0);
        for (const i of items) insert(i.couch_id, i.name, i.qty, i.price_cents, i.cost_cents);
        if (o.fee_cents) insert(null, 'Delivery fee', 1, o.fee_cents, 0);
      } else {
        for (const i of items) run('UPDATE couches SET qty=qty+? WHERE id=?', i.qty, i.couch_id);
        run('DELETE FROM sales WHERE order_id=?', id);
      }
      run('UPDATE orders SET status=? WHERE id=?', status, id);
    });
  }

  const summary = () => {
    const s = get('SELECT COALESCE(SUM(price_cents*qty),0) revenue, COALESCE(SUM(cost_cents*qty),0) cogs, COALESCE(SUM(CASE WHEN couch_id IS NOT NULL THEN qty ELSE 0 END),0) sold FROM sales');
    const expenses = get('SELECT COALESCE(SUM(amount_cents),0) v FROM expenses').v;
    const stock = get('SELECT COALESCE(SUM(qty),0) units, COALESCE(SUM((cost_cents+prep_cents)*qty),0) cost, COALESCE(SUM(price_cents*qty),0) retail FROM couches');
    const months = all(`
      SELECT month, SUM(revenue) revenue, SUM(cogs) cogs, SUM(expenses) expenses FROM (
        SELECT substr(sold_on,1,7) month, price_cents*qty revenue, cost_cents*qty cogs, 0 expenses FROM sales
        UNION ALL SELECT substr(spent_on,1,7), 0, 0, amount_cents FROM expenses
      ) GROUP BY month ORDER BY month DESC LIMIT 12`);
    return {
      revenue: s.revenue, cogs: s.cogs, expenses, profit: s.revenue - s.cogs - expenses, sold: s.sold,
      stock, months: months.reverse(),
      newOrders: get("SELECT COUNT(*) n FROM orders WHERE status='new'").n,
      openLeads: get('SELECT COUNT(*) n FROM leads WHERE done=0').n,
      lowStock: all('SELECT id,name,qty FROM couches WHERE qty=0 AND hidden=0'),
    };
  };

  /* ---------- routes: [method, pattern, needsAdmin, handler] ---------- */
  const routes = [
    ['GET', /^\/api\/catalog$/, false, () => ({
      couches: all(`SELECT ${PUBLIC_COLS} FROM couches WHERE hidden=0 AND incoming=0 ORDER BY qty=0, featured DESC, id DESC`),
      settings: Object.fromEntries(PUBLIC_SETTINGS.map((k) => [k, settings()[k]])),
    })],
    ['POST', /^\/api\/orders$/, false, ({ req, body }) => { limit(req, 'order', 6, 60); return placeOrder(body); }],
    ['POST', /^\/api\/leads$/, false, ({ req, body }) => {
      limit(req, 'lead', 8, 60);
      const photos = Array.isArray(body.photos) ? body.photos : [];
      if (photos.length > 3 || !photos.every((p) => typeof p === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p)))
        throw new HttpError(400, 'Attach up to 3 JPG, PNG or WebP photos.');
      run('INSERT INTO leads(kind,name,phone,email,message,photos) VALUES(?,?,?,?,?,?)',
        ['sell', 'request'].includes(body.kind) ? body.kind : 'question', need(body.name, 'Name', 100), need(body.phone, 'Phone', 40),
        text(body.email, 120), text(body.message, 1500), JSON.stringify(photos));
      return { ok: true };
    }],

    ['POST', /^\/api\/offers$/, false, ({ req, body }) => {
      limit(req, 'offer', 8, 60);
      const c = get('SELECT * FROM couches WHERE id=? AND hidden=0 AND incoming=0 AND qty>0 AND price_cents>0', whole(body.couch_id, 'Couch'));
      if (!c) throw new HttpError(409, 'That couch is no longer available.');
      const offer = whole(body.offer_cents, 'Offer');
      if (!offer) throw new HttpError(400, 'Enter your offer.');
      run('INSERT INTO offers(couch_id,couch_name,list_cents,offer_cents,name,phone) VALUES(?,?,?,?,?,?)',
        c.id, c.name, c.price_cents, offer, need(body.name, 'Name', 100), need(body.phone, 'Phone', 40));
      return { ok: true };
    }],

    ['POST', /^\/api\/login$/, false, ({ req, res, body }) => {
      limit(req, 'login', 8, 15);
      if (!crypto.timingSafeEqual(digest(String(body.password || '')), digest(password))) throw new HttpError(401, 'Wrong password.');
      const token = crypto.randomBytes(32).toString('hex');
      run('DELETE FROM sessions WHERE expires<=?', Date.now());
      run('INSERT INTO sessions(key,expires) VALUES(?,?)', sessionKey(token), Date.now() + 12 * 3600e3);
      const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
      res.setHeader('Set-Cookie', `co_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${secure}`);
      return { ok: true };
    }],
    ['POST', /^\/api\/logout$/, true, ({ req }) => { run('DELETE FROM sessions WHERE key=?', sessionKey(cookie(req))); return { ok: true }; }],

    ['GET', /^\/api\/admin\/data$/, true, () => ({
      summary: summary(),
      couches: all('SELECT * FROM couches ORDER BY id DESC'),
      orders: all('SELECT * FROM orders ORDER BY id DESC LIMIT 500').map((o) => ({ ...o, items: all('SELECT * FROM order_items WHERE order_id=?', o.id) })),
      sales: all('SELECT * FROM sales ORDER BY sold_on DESC, id DESC LIMIT 1000'),
      expenses: all('SELECT * FROM expenses ORDER BY spent_on DESC, id DESC LIMIT 1000'),
      leads: all('SELECT * FROM leads ORDER BY done, id DESC LIMIT 500'),
      offers: all('SELECT * FROM offers ORDER BY id DESC LIMIT 500'),
      settings: settings(), categories: CATEGORIES, conditions: CONDITIONS,
    })],
    ['POST', /^\/api\/admin\/couches$/, true, ({ body }) => ({ id: Number(addCouch(body).lastInsertRowid) })],
    ['PUT', /^\/api\/admin\/couches\/(\d+)$/, true, ({ id, body }) => {
      found(get('SELECT id FROM couches WHERE id=?', id), 'Couch');
      run(`UPDATE couches SET ${COLS.map((c) => c + '=?')} WHERE id=?`, ...couchFields(body), id);
      return { ok: true };
    }],
    ['DELETE', /^\/api\/admin\/couches\/(\d+)$/, true, ({ id }) => {
      if (get("SELECT 1 x FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.couch_id=? AND o.status='new'", id))
        throw new HttpError(409, 'This couch is on an open order. Complete or cancel the order first.');
      run('DELETE FROM couches WHERE id=?', id);
      return { ok: true };
    }],
    ['POST', /^\/api\/admin\/orders\/(\d+)$/, true, ({ id, body }) => { setOrderStatus(id, body.status, body.sold_on); return { ok: true }; }],
    ['POST', /^\/api\/admin\/sales$/, true, ({ body }) => tx(() => {
      // A sale made off the website (in person, Marketplace, and so on).
      const c = found(get('SELECT * FROM couches WHERE id=?', whole(body.couch_id, 'Couch')), 'Couch');
      const qty = whole(body.qty, 'Quantity', 999);
      if (!qty || !run('UPDATE couches SET qty=qty-? WHERE id=? AND qty>=?', qty, c.id, qty).changes)
        throw new HttpError(409, `Only ${c.qty} in stock.`);
      // It gets an order number like any other sale, so it can be looked up and cancelled.
      // Either a price each, or one total for the lot. A total that does not divide evenly is kept
      // to the cent by recording some of the units one cent higher.
      const total = body.total_cents === undefined ? whole(body.price_cents, 'Sale price') * qty : whole(body.total_cents, 'Sale price');
      const each = Math.floor(total / qty), extra = total - each * qty;
      const lines = [[qty - extra, each], [extra, each + 1]].filter(([n]) => n);
      const customer = text(body.customer, 100), cost = c.cost_cents + c.prep_cents;
      const order = Number(run('INSERT INTO orders(name,phone,method,note,total_cents,status) VALUES(?,?,?,?,?,?)',
        customer || 'In-person sale', '', 'pickup', 'Sold in person (added by admin)', total, 'completed').lastInsertRowid);
      for (const [n, price] of lines) {
        run('INSERT INTO order_items(order_id,couch_id,name,qty,price_cents,cost_cents) VALUES(?,?,?,?,?,?)', order, c.id, c.name, n, price, cost);
        run('INSERT INTO sales(couch_id,order_id,name,qty,price_cents,cost_cents,channel,customer,sold_on,owner) VALUES(?,?,?,?,?,?,?,?,?,?)',
          c.id, order, c.name, n, price, cost, text(body.channel, 40) || 'In person', customer, day(body.sold_on), c.owner);
      }
      return { ok: true };
    })],
    ['DELETE', /^\/api\/admin\/sales\/(\d+)$/, true, ({ id }) => tx(() => {
      const s = found(get('SELECT * FROM sales WHERE id=?', id), 'Sale');
      if (s.order_id) throw new HttpError(409, 'This sale came from a website order. Cancel the order instead.');
      run('UPDATE couches SET qty=qty+? WHERE id=?', s.qty, s.couch_id);
      run('DELETE FROM sales WHERE id=?', id);
      return { ok: true };
    })],
    ['PUT', /^\/api\/admin\/sales\/(\d+)$/, true, ({ id, body }) => tx(() => {
      const sale = found(get('SELECT * FROM sales WHERE id=?', id), 'Sale');
      const price = whole(body.price_cents, 'Sale price');
      run('UPDATE sales SET price_cents=?, sold_on=? WHERE id=?', price, body.sold_on ? day(body.sold_on) : sale.sold_on, id);
      if (sale.order_id && sale.couch_id) {
        run('UPDATE order_items SET price_cents=? WHERE order_id=? AND couch_id=? AND price_cents=?', price, sale.order_id, sale.couch_id, sale.price_cents);
        run('UPDATE orders SET total_cents=fee_cents+(SELECT SUM(price_cents*qty) FROM order_items WHERE order_id=?) WHERE id=?', sale.order_id, sale.order_id);
      }
      return { ok: true };
    })],
    ['POST', /^\/api\/admin\/couches\/(\d+)\/stock$/, true, ({ id, body }) => {
      const c = found(get('SELECT * FROM couches WHERE id=?', id), 'Couch');
      run('UPDATE couches SET qty=?, cost_cents=?, incoming=?, hidden=? WHERE id=?',
        whole(body.qty ?? c.qty, 'Quantity', 9999), whole(body.cost_cents ?? c.cost_cents, 'Cost'), (body.incoming ?? c.incoming) ? 1 : 0, (body.hidden ?? c.hidden) ? 1 : 0, id);
      return { ok: true };
    }],
    ['DELETE', /^\/api\/admin\/offers\/(\d+)$/, true, ({ id }) => { run('DELETE FROM offers WHERE id=?', id); return { ok: true }; }],
    ['DELETE', /^\/api\/admin\/leads\/(\d+)$/, true, ({ id }) => { run('DELETE FROM leads WHERE id=?', id); return { ok: true }; }],
    ['POST', /^\/api\/admin\/expenses$/, true, ({ body }) => {
      run('INSERT INTO expenses(label,category,amount_cents,spent_on) VALUES(?,?,?,?)',
        need(body.label, 'Description', 120), text(body.category, 40) || 'Other', whole(body.amount_cents, 'Amount'), day(body.spent_on));
      return { ok: true };
    }],
    ['DELETE', /^\/api\/admin\/expenses\/(\d+)$/, true, ({ id }) => { run('DELETE FROM expenses WHERE id=?', id); return { ok: true }; }],
    ['POST', /^\/api\/admin\/leads\/(\d+)$/, true, ({ id, body }) => { run('UPDATE leads SET done=? WHERE id=?', body.done ? 1 : 0, id); return { ok: true }; }],
    ['PUT', /^\/api\/admin\/settings$/, true, ({ body }) => {
      for (const k of SETTING_KEYS) {
        if (body[k] === undefined) continue;
        const v = k === 'delivery_fee_cents' ? String(whole(body[k], 'Delivery fee')) : text(body[k], 300);
        run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, v);
      }
      return { ok: true };
    }],
    ['POST', /^\/api\/admin\/samples$/, true, () => tx(() => {
      if (get('SELECT 1 x FROM couches LIMIT 1')) throw new HttpError(409, 'Samples can only be loaded into an empty inventory.');
      for (const s of require('./samples.js')) addCouch(s);
      return { ok: true };
    })],
  ];

  /* ---------- http ---------- */
  const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };

  function readBody(req, url) {
    // Requiring JSON means another website cannot post here with a plain form.
    if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new HttpError(415, 'Send JSON.');
    // Couch offers may carry a few shrunken photos.
    const max = signedIn(req) ? 12e6 : url === '/api/leads' ? 3e6 : 2e4;
    return new Promise((resolve, reject) => {
      const chunks = []; let size = 0;
      req.on('data', (c) => {
        size += c.length;
        if (size <= max) chunks.push(c);
      });
      req.on('end', () => {
        if (size > max) return reject(new HttpError(413, 'That upload is too large.'));
        try {
          const v = JSON.parse(Buffer.concat(chunks).toString() || '{}');
          resolve(v && typeof v === 'object' ? v : {});
        } catch { reject(new HttpError(400, 'Bad request.')); }
      });
      req.on('error', reject);
    });
  }

  // Video players (Safari especially) ask for a file in pieces using Range.
  function sendFile(req, res, file, type) {
    const size = fs.statSync(file).size;
    const head = { 'Content-Type': /^(text|image\/svg)/.test(type) ? `${type}; charset=utf-8` : type, 'Cache-Control': 'no-cache', 'Accept-Ranges': 'bytes' };
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    let start = 0, end = size - 1, status = 200;
    if (range && (range[1] || range[2])) {
      if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(end, Number(range[2])); }
      else start = Math.max(0, size - Number(range[2]));
      if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
      status = 206;
      head['Content-Range'] = `bytes ${start}-${end}/${size}`;
    }
    head['Content-Length'] = end - start + 1;
    res.writeHead(status, head);
    fs.createReadStream(file, { start, end }).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy',
      "default-src 'self'; media-src 'self' blob:; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-src https://maps.google.com https://www.google.com; base-uri 'none'; form-action 'self'");
    try {
      const url = new URL(req.url, 'http://x').pathname;
      if (url.startsWith('/api/')) {
        for (const [method, pattern, admin, handler] of routes) {
          const m = req.method === method && pattern.exec(url);
          if (!m) continue;
          if (admin && !signedIn(req)) throw new HttpError(401, 'Please sign in.');
          const body = method === 'POST' || method === 'PUT' ? await readBody(req, url) : {};
          const out = handler({ req, res, body, id: Number(m[1]) });
          res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
          return res.end(JSON.stringify(out));
        }
        throw new HttpError(404, 'Not found.');
      }
      const name = url === '/' ? 'index.html' : url === '/admin' ? 'admin.html' : url.slice(1);
      // Only plain file names inside public/ are served.
      const type = /^[\w-]+\.\w+$/.test(name) && TYPES[path.extname(name)];
      if (!type || !fs.existsSync(path.join(PUBLIC, name))) throw new HttpError(404, 'Page not found.');
      sendFile(req, res, path.join(PUBLIC, name), type);
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error(e);
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: status === 500 ? 'Something went wrong.' : e.message }));
    }
  });
  server.on('close', () => db.close());
  return server;
}

module.exports = { createApp };

if (require.main === module) {
  const dir = process.env.DATA_DIR || path.join(__dirname, 'data');
  fs.mkdirSync(dir, { recursive: true });
  // The owner's chosen password. It is short and easy to guess, so set ADMIN_PASSWORD when the store is online.
  const password = process.env.ADMIN_PASSWORD || 'JACK';
  const port = Number(process.env.PORT) || 3000;
  createApp({ dbFile: path.join(dir, 'couch-outlet.db'), password, listings: require('./listings.js') })
    .listen(port, () => console.log(`Store: http://localhost:${port}   Admin: http://localhost:${port}/admin`));
}
