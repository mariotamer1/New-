// Shared store database (Supabase). Every admin change is written here immediately,
// so all customers and devices see the same products, orders, offers and messages.
import { uid, slugify, round2, ls, resizeImage, resizeImageSizes } from './lib.js';
import { PRODUCTS, CATEGORIES } from './seed.js';

const ADMIN_EMAIL = 'admin@mlgroup.store';
const SESSION_KEY = 'ml-admin-sb';
const CUST_KEY = 'ml-cust-token';
const LOCAL_DB_KEY = 'mlgroup-db-v1';

const fromProduct = (r) => ({
  id: r.id, slug: r.slug, title: r.title, brand: r.brand || '', upc: r.upc || '', condition: r.condition,
  categoryId: r.category_id, description: r.description || '', price: Number(r.price),
  originalPrice: r.original_price == null ? null : Number(r.original_price), shipping: Number(r.shipping),
  noShipping: !!r.no_shipping, inventory: r.inventory, published: r.published, bestDeal: r.best_deal,
  images: r.images || [], heroImage: r.hero_image || null, createdAt: r.created_at, updatedAt: r.updated_at,
});
const toProduct = (p) => {
  const o = {
    slug: p.slug, title: p.title, brand: p.brand || null, upc: p.upc || null, condition: p.condition || 'New',
    category_id: p.categoryId || null, description: p.description || '', price: Number(p.price) || 0,
    original_price: p.originalPrice ? Number(p.originalPrice) : null, shipping: Number(p.shipping) || 0,
    no_shipping: !!p.noShipping, inventory: Math.max(0, parseInt(p.inventory, 10) || 0), published: p.published !== false,
    best_deal: !!p.bestDeal, images: p.images || [], updated_at: new Date().toISOString(),
  };
  if (p.id) o.id = p.id;
  return o;
};
const fromOffer = (r) => ({ id: r.id, productId: r.product_id, productTitle: r.product_title, productSlug: r.product_slug, productImage: r.product_image, listPrice: Number(r.list_price), name: r.name, phone: r.phone, amount: Number(r.amount), status: r.status, createdAt: r.created_at, counterAmount: r.counter_amount != null ? Number(r.counter_amount) : null, counterMessage: r.counter_message || '', counteredAt: r.countered_at || null, response: r.customer_response || null, respondedAt: r.responded_at || null, customerCounter: r.customer_counter != null ? Number(r.customer_counter) : null });
const fromOrder = (r) => ({ id: r.id, number: r.number, createdAt: r.created_at, status: r.status, fulfillment: r.fulfillment, payment: r.payment, customer: r.customer, address: r.address, notes: r.notes || '', items: r.items, subtotal: Number(r.subtotal), shippingTotal: Number(r.shipping_total), total: Number(r.total), customerId: r.customer_id, paidAt: r.paid_at || null, paypalCaptureId: (r.paypal && r.paypal.captureId) || null, tracking: r.tracking || null, profitOwner: r.profit_owner || 'main', lorenaShare: r.lorena_share != null ? Number(r.lorena_share) : null, stockHeld: r.stock_held !== false, paypalRefunds: r.paypal ? (r.paypal.refunds || (r.paypal.refund ? [r.paypal.refund] : [])) : [] });
const fromInquiry = (r) => ({ id: r.id, type: r.type, name: r.name, email: r.email, phone: r.phone, company: r.company, message: r.message, status: r.status, createdAt: r.created_at });

export function createSupabaseBackend(cfg) {
  const URL_ = cfg.supabaseUrl.replace(/\/$/, '');
  const KEY = cfg.supabaseKey;
  const cache = { products: [], categories: [], settings: {} };
  let session = ls.get(SESSION_KEY, null);

  async function token() {
    if (!session) return null;
    if (Date.now() / 1000 > session.expires_at - 60) {
      try {
        const r = await raw('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh_token }, { anon: true });
        saveSession(r);
      } catch { session = null; ls.del(SESSION_KEY); return null; }
    }
    return session.access_token;
  }
  function saveSession(r) {
    session = { access_token: r.access_token, refresh_token: r.refresh_token, expires_at: r.expires_at || Math.floor(Date.now() / 1000) + (r.expires_in || 3600) };
    ls.set(SESSION_KEY, session);
  }
  async function raw(method, path, body, { anon = false, headers = {}, rawBody = null } = {}) {
    const t = anon ? null : await token();
    const res = await fetch(URL_ + path, {
      method,
      headers: { apikey: KEY, Authorization: 'Bearer ' + (t || KEY), ...(rawBody ? {} : { 'Content-Type': 'application/json' }), ...headers },
      body: rawBody || (body === undefined ? undefined : JSON.stringify(body)),
    });
    const text = await res.text();
    let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!res.ok) {
      const msg = (data && (data.message || data.msg || data.error_description || data.error)) || `Request failed (${res.status})`;
      const err = new Error(msg); err.status = res.status; throw err;
    }
    return data;
  }
  const rest = (method, path, body, prefer) => raw(method, '/rest/v1/' + path, body, { headers: prefer ? { Prefer: prefer } : {} });
  const rpc = (fn, args) => raw('POST', '/rest/v1/rpc/' + fn, args || {});

  async function loadCatalog() {
    const [products, categories, settings] = await Promise.all([
      rest('GET', 'products?select=*&order=created_at.desc'),
      rest('GET', 'categories?select=*&order=sort'),
      rest('GET', 'settings?select=data&id=eq.1'),
    ]);
    cache.products = products.map(fromProduct);
    cache.categories = categories;
    cache.settings = (settings[0] && settings[0].data) || {};
  }

  async function uploadBlob(blob, name) {
    const path = `${new Date().toISOString().slice(0, 7)}/${name}`;
    await raw('POST', `/storage/v1/object/product-images/${path}`, undefined, { rawBody: blob, headers: { 'Content-Type': blob.type, 'x-upsert': 'true', 'cache-control': 'max-age=31536000' } });
    return `${URL_}/storage/v1/object/public/product-images/${path}`;
  }
  async function dataUrlToBlob(u) { return (await fetch(u)).blob(); }

  // First admin sign-in: publish whatever this browser's preview store holds
  // (the owner's earlier edits) — or the starter catalog — to the live database.
  async function firstPublish() {
    if (cache.settings.imported) return;
    let local = null;
    try {
      local = await new Promise((res) => {
        const r = indexedDB.open('mlgroup', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => { try { const g = r.result.transaction('kv').objectStore('kv').get(LOCAL_DB_KEY); g.onsuccess = () => res(g.result || null); g.onerror = () => res(null); } catch { res(null); } };
        r.onerror = () => res(null);
      });
    } catch {}
    if (!local) local = ls.get(LOCAL_DB_KEY, null);
    const products = local && local.products ? local.products : PRODUCTS;
    const categories = local && local.categories ? local.categories : CATEGORIES;
    for (const c of categories) await rest('POST', 'categories?on_conflict=id', { id: c.id, slug: slugify(c.slug || c.name), name: c.name, sort: c.sort || 0 }, 'resolution=merge-duplicates');
    const keep = new Set(categories.map((c) => c.id));
    for (const c of cache.categories) if (!keep.has(c.id)) await rest('DELETE', `categories?id=eq.${encodeURIComponent(c.id)}`);
    for (const p of products) {
      const images = [];
      for (const im of p.images || []) {
        if (/^data:/.test(im.lg || im.sm || '')) {
          const n = uid();
          images.push({ lg: await uploadBlob(await dataUrlToBlob(im.lg || im.sm), n + '.webp'), sm: await uploadBlob(await dataUrlToBlob(im.sm || im.lg), n + '-sm.webp'), alt: im.alt || '' });
        } else images.push(im);
      }
      const row = toProduct({ ...p, images });
      if (!keep.has(row.category_id)) row.category_id = null;
      row.created_at = p.createdAt || new Date().toISOString();
      await rest('POST', 'products?on_conflict=id', row, 'resolution=merge-duplicates');
    }
    const settings = { ...cache.settings, ...(local && local.settings ? local.settings : {}), imported: true };
    await rest('PATCH', 'settings?id=eq.1', { data: settings });
    await loadCatalog();
  }

  const backend = {
    kind: 'supabase',
    async init() { await loadCatalog(); },
    async reload() { await loadCatalog(); },
    catalog() { return cache; },

    async placeOrder(input) {
      const o = await rpc('place_order', { p: { ...input, createAccount: undefined, customerToken: ls.get(CUST_KEY, null) } });
      if (input.createAccount && input.createAccount.password) {
        try { ls.set(CUST_KEY, await rpc('customer_register', { p_email: input.customer.email, p_password: input.createAccount.password, p_name: input.customer.name, p_phone: input.customer.phone })); await rpc('customer_claim_order', { p_token: ls.get(CUST_KEY, null), p_order: o.id }); } catch {}
      }
      if (o.stockHeld !== false) o.items.forEach((i) => { const p = cache.products.find((x) => x.id === i.productId); if (p) p.inventory -= i.qty; });
      return o;
    },
    async getOrder(id) { try { return await rpc('get_order', { p_id: id }); } catch { return null; } },
    async submitOffer(o) { const t = ls.get(CUST_KEY, null); const args = { p_product_id: o.productId, p_name: o.name, p_phone: o.phone, p_amount: o.amount }; await (t ? rpc('submit_offer_v2', { ...args, p_token: t }) : rpc('submit_offer', args)); },
    async submitInquiry(q) { await rpc('submit_inquiry', { p: q }); },
    cancelOrder: (id) => raw('POST', '/functions/v1/paypal', { action: 'customer_cancel', orderId: id }),
    lookupOrders: (email, ref) => rpc('lookup_orders', { p_email: email, p_ref: ref }),
    // PayPal: prices come from the saved order on the server, never from the browser
    paypal: (action, orderId) => raw('POST', '/functions/v1/paypal', { action, orderId }),

    async register(d) { ls.set(CUST_KEY, await rpc('customer_register', { p_email: d.email, p_password: d.password, p_name: d.name, p_phone: d.phone || '' })); },
    async login(d) { ls.set(CUST_KEY, await rpc('customer_login', { p_email: d.email, p_password: d.password })); },
    async logout() { const t = ls.get(CUST_KEY, null); if (t) await rpc('customer_logout', { p_token: t }).catch(() => {}); ls.del(CUST_KEY); },
    // Liked products for a signed-in customer (saved to their account)
    get signedIn() { return !!ls.get(CUST_KEY, null); },
    likesGet: () => rpc('customer_likes_get', { p_token: ls.get(CUST_KEY, null) }),
    likesSet: (productId, liked) => rpc('customer_likes_set', { p_token: ls.get(CUST_KEY, null), p_product_id: productId, p_liked: liked }),
    offersGet: () => rpc('customer_offers', { p_token: ls.get(CUST_KEY, null) }),
    offerRespond: (id, accept) => rpc('customer_offer_respond', { p_token: ls.get(CUST_KEY, null), p_offer: id, p_accept: !!accept }),
    offerCounter: (id, amount) => rpc('customer_offer_counter', { p_token: ls.get(CUST_KEY, null), p_offer: id, p_amount: Number(amount) }),
    updateProfile: (d) => rpc('customer_update_profile', { p_token: ls.get(CUST_KEY, null), p_name: d.name ?? null, p_email: d.email ?? null, p_phone: d.phone ?? null, p_address: d.address ?? null }),
    async me() { const t = ls.get(CUST_KEY, null); if (!t) return null; const r = await rpc('customer_me', { p_token: t }).catch(() => null); if (!r) ls.del(CUST_KEY); return r; },

    admin: {
      async login(pw) {
        let r;
        try { r = await raw('POST', '/auth/v1/token?grant_type=password', { email: ADMIN_EMAIL, password: pw }, { anon: true }); }
        catch (e) { throw new Error(e.status === 400 ? 'That password is incorrect.' : 'Could not reach the store database. Check your connection.'); }
        saveSession(r);
        await loadCatalog();
        await firstPublish();
      },
      async logout() { try { await raw('POST', '/auth/v1/logout'); } catch {} session = null; ls.del(SESSION_KEY); await loadCatalog(); },
      async session() { return !!(await token()); },
      async changePassword(pw) { await raw('PUT', '/auth/v1/user', { password: pw }); },
      async products() { await loadCatalog(); return cache.products; },
      async saveProduct(input) {
        let slug = slugify(input.slug || input.title) || 'product';
        const taken = (s) => cache.products.some((p) => p.slug === s && p.id !== input.id);
        for (let n = 2; taken(slug); n++) slug = `${slugify(input.slug || input.title)}-${n}`;
        const row = toProduct({ ...input, slug });
        const res = input.id
          ? await rest('PATCH', `products?id=eq.${encodeURIComponent(input.id)}`, row, 'return=representation')
          : await rest('POST', 'products', row, 'return=representation');
        const p = fromProduct(res[0]);
        const i = cache.products.findIndex((x) => x.id === p.id);
        if (i >= 0) cache.products[i] = p; else cache.products.unshift(p);
        return p;
      },
      async deleteProduct(id) { await rest('DELETE', `products?id=eq.${encodeURIComponent(id)}`); cache.products = cache.products.filter((p) => p.id !== id); },
      async patchProduct(id, patch) {
        const map = { published: 'published', bestDeal: 'best_deal', noShipping: 'no_shipping', inventory: 'inventory' };
        const body = {}; Object.entries(patch).forEach(([k, v]) => { if (map[k]) body[map[k]] = v; });
        const res = await rest('PATCH', `products?id=eq.${encodeURIComponent(id)}`, body, 'return=representation');
        const p = fromProduct(res[0]); const i = cache.products.findIndex((x) => x.id === id); if (i >= 0) cache.products[i] = p; return p;
      },
      // Item costs live in an admin-only table (never readable by shoppers).
      async costs() { const rows = await rest('GET', 'product_costs?select=product_id,cost'); const m = {}; rows.forEach((r) => { if (r.cost != null) m[r.product_id] = Number(r.cost); }); return m; },
      // Incoming shipments (admin only): tracking numbers to watch.
      async shipments() { return (await rest('GET', 'shipments?select=*&order=created_at.desc')).map((r) => ({ id: r.id, tracking: r.tracking, carrier: r.carrier, label: r.label || '', status: r.status, details: r.details, delivered: r.delivered, createdAt: r.created_at })); },
      async addShipment(s) { const [r] = await rest('POST', 'shipments', { tracking: s.tracking, carrier: s.carrier || null, label: s.label || '' }, 'return=representation'); return r; },
      async updateShipment(id, patch) { await rest('PATCH', `shipments?id=eq.${encodeURIComponent(id)}`, { ...patch, updated_at: new Date().toISOString() }); },
      async deleteShipment(id) { await rest('DELETE', `shipments?id=eq.${encodeURIComponent(id)}`); },
      async setCost(id, cost) { await rest('POST', 'product_costs?on_conflict=product_id', { product_id: id, cost: cost == null ? null : Number(cost), updated_at: new Date().toISOString() }, 'resolution=merge-duplicates'); },
      // In-person sale: records the order, takes the stock (never below 0) and marks the order completed.
      async recordSale(p, qty, total, owner = 'main') {
        const [o] = await rest('POST', 'orders', { status: 'new', fulfillment: 'pickup', payment: 'pickup', customer: { name: 'In-person sale', email: '', phone: '' }, items: [{ productId: p.id, slug: p.slug, title: p.title, image: p.images[0] || null, price: round2(total / qty), qty, shipping: 0 }], subtotal: round2(total), shipping_total: 0, total: round2(total), notes: `Sold in person (added by admin) - ${qty} unit${qty === 1 ? '' : 's'} for $${round2(total).toFixed(2)}`, stock_held: false, profit_owner: owner }, 'return=representation');
        await rpc('admin_confirm_order', { p_id: o.id });
        await rest('PATCH', `orders?id=eq.${encodeURIComponent(o.id)}`, { status: 'completed' });
      },
      async adjustInventory(id, delta) {
        const n = await rpc('admin_adjust_inventory', { p_id: id, p_delta: delta });
        const p = cache.products.find((x) => x.id === id); if (p) p.inventory = n; return p;
      },
      async orders() { return (await rest('GET', 'orders?select=*&order=created_at.desc')).map(fromOrder); },
      trackShipments: (id) => raw('POST', '/functions/v1/track', { action: 'refresh', id: id || undefined }),
      refundOrder: (id, amount) => raw('POST', '/functions/v1/paypal', { action: 'refund', orderId: id, amount: amount == null ? undefined : amount }),
      // Edit a recorded sale (single-item sales can change quantity). Owner: main, lorena or both.
      async editSale(o, { qty, total, owner, lorenaShare, notes }) {
        const items = o.items.map((i, n) => (n === 0 && qty ? { ...i, qty, price: Math.round((total / qty) * 100) / 100 } : i));
        const units = items.reduce((t, i) => t + (i.qty || 1), 0);
        await rest('PATCH', `orders?id=eq.${encodeURIComponent(o.id)}`, { items, subtotal: Math.round(total * 100) / 100, total: Math.round((total + Number(o.shippingTotal || 0)) * 100) / 100, profit_owner: owner, lorena_share: owner === 'both' && lorenaShare != null ? lorenaShare : null, notes: notes != null && notes !== '' ? notes : !(o.customer && o.customer.name === 'In-person sale') ? o.notes : `Sold in person (edited by admin) - ${units} unit${units === 1 ? '' : 's'} for $${Number(total).toFixed(2)}` });
      },
      async setTracking(id, tracking) { await rest('PATCH', `orders?id=eq.${id}`, { tracking }); },
      async deleteOrder(o) {
        // An open order that took stock gives it back first.
        if (o.stockHeld !== false && ['new', 'processing', 'ready'].includes(o.status)) for (const i of o.items) await rpc('admin_adjust_inventory', { p_id: i.productId, p_delta: i.qty }).catch(() => {});
        await rest('DELETE', `orders?id=eq.${o.id}`);
        await loadCatalog();
      },
      async confirmOrder(id) { await rpc('admin_confirm_order', { p_id: id }); await loadCatalog(); },
      async updateOrder(id, patch) {
        if (patch.status === 'cancelled' && patch.restock) { await rpc('admin_cancel_order', { p_id: id, p_restock: true }); await loadCatalog(); return; }
        await rest('PATCH', `orders?id=eq.${id}`, { status: patch.status });
        await loadCatalog(); // confirming a pay-at-pickup order by status change takes stock
      },
      async offers() { return (await rest('GET', 'offers?select=*&order=created_at.desc')).map(fromOffer); },
      async deleteOffer(id) { await rest('DELETE', `offers?id=eq.${id}`); },
      async updateOffer(id, patch) { const row = {}; if (patch.status) row.status = patch.status; if ('counterAmount' in patch) row.counter_amount = patch.counterAmount; if ('counterMessage' in patch) row.counter_message = patch.counterMessage; if ('counteredAt' in patch) row.countered_at = patch.counteredAt; if ('response' in patch) { row.customer_response = patch.response; row.responded_at = null; } await rest('PATCH', `offers?id=eq.${id}`, row); },
      async inquiries() { return (await rest('GET', 'inquiries?select=*&order=created_at.desc')).map(fromInquiry); },
      async updateInquiry(id, patch) { await rest('PATCH', `inquiries?id=eq.${id}`, { status: patch.status }); },
      async deleteInquiry(id) { await rest('DELETE', `inquiries?id=eq.${id}`); },
      async saveCategory(c) {
        if (c.id) await rest('PATCH', `categories?id=eq.${encodeURIComponent(c.id)}`, { name: c.name, slug: slugify(c.slug || c.name) });
        else await rest('POST', 'categories', { name: c.name, slug: slugify(c.name), sort: cache.categories.length + 1 });
        await loadCatalog();
      },
      async deleteCategory(id) { await rest('DELETE', `categories?id=eq.${encodeURIComponent(id)}`); await loadCatalog(); },
      async reorderCategories(ids) { for (let i = 0; i < ids.length; i++) await rest('PATCH', `categories?id=eq.${encodeURIComponent(ids[i])}`, { sort: i + 1 }); await loadCatalog(); },
      async saveSettings(s) { const data = { ...cache.settings, ...s }; await rest('PATCH', 'settings?id=eq.1', { data }); cache.settings = data; },
      async uploadImage(file) {
        const [lg, sm] = await resizeImageSizes(file, [1400, 520]);
        const n = uid(); const ext = lg.type === 'image/webp' ? 'webp' : 'jpg';
        const [lgUrl, smUrl] = await Promise.all([uploadBlob(lg, `${n}.${ext}`), uploadBlob(sm, `${n}-sm.${ext}`)]);
        return { lg: lgUrl, sm: smUrl };
      },
      async removeImage() {}, // photos stay in storage so a cancelled edit never breaks a listing
    },
  };
  return backend;
}
