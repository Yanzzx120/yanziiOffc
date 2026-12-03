// Cloudflare Worker — backend order yanziioffc
// Alur: buat order (kode unik) → buyer bayar QRIS → buyer WAJIB upload bukti → admin konfirmasi → data produk
// otomatis tampil di halaman buyer (dan dikirim ke WhatsApp bila WA API diisi).
//
// Binding & variabel (Cloudflare → Worker → Settings → Bindings / Variables):
//   KV           : ORDERS                (KV Namespace)           ← wajib
//   ADMIN_KEY    (secret)  kunci rahasia admin (halaman admin.html, admin-ulasan.html & /admin/*)   ← wajib
//   HOOK_KEY     (secret)  kunci /webhook (opsional, hanya jika pakai pembaca mutasi)
//   TG_BOT_TOKEN (secret) + TG_CHAT_ID : notifikasi admin lewat Telegram (GRATIS). Bukti transfer ikut sebagai foto.
//   LOW_STOCK    (opsional) batas peringatan stok menipis, default 3. Notif Telegram dikirim saat stok ≤ batas ini.
//   ADMIN_WA     nomor admin (62…), hanya dipakai bila WA API diisi
//   WA_API_URL / WA_API_TOKEN (opsional): kirim WhatsApp otomatis ke buyer (butuh penyedia WA API). Kosong = dilewati.
//   ALLOW_ORIGIN mis. https://yanziioffc.my.id  (kosong = *)
//
// Data di KV:
//   prices            {"Capcut Pro":7000,…}         ← diisi dari admin.html (tombol Sinkron). WAJIB: harga dihitung server.
//   vouchers          {"YANZII10":{"type":"pct","v":10},…}
//   deliver:<sku>     ["email|pass","email2|pass2"]  ← stok data yang dikirim ke buyer (1 elemen = 1 unit)
//   howto:<sku>       teks cara pakai (opsional, ikut tampil di halaman buyer)
//   fmt:<sku>         akun | voucher | link | bebas  (aturan format saat menambah stok)
//   stock:<sku>       angka (hanya untuk produk tanpa data otomatis, opsional)
//   sold:<sku>        angka terjual ASLI, bertambah otomatis tiap pesanan dikonfirmasi lunas        ← BARU
//   review:<invoice>  ulasan pembeli {status: pending|approved, …}                                  ← BARU
//   sku = nama produk dalam huruf kecil dengan tanda hubung, mis. "Capcut Pro" → capcut-pro
//
// Endpoint baru:
//   GET  /stockinfo            → {stock:{sku:jumlah}, sold:{sku:jumlah}}
//   GET  /reviews              → ulasan yang SUDAH disetujui admin (nama disamarkan)
//   POST /review {id,phone,rating,text}  → kirim ulasan (invoice harus LUNAS + nomor WA cocok, 1 ulasan/invoice) → pending
//   GET  /admin/reviews        → semua ulasan (header x-admin-key)
//   POST /admin/review {id, action: approve|reject}  (header x-admin-key)

const skuOf = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

const J = (o, s, cors) => new Response(JSON.stringify(o), { status: s || 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors } });
const rupiah = n => 'Rp' + Number(n).toLocaleString('id-ID');
const rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const safeEq = (a, b) => { a = String(a || ''); b = String(b || ''); let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0; };
const isAdmin = (req, env) => !!env.ADMIN_KEY && safeEq(req.headers.get('x-admin-key'), env.ADMIN_KEY);
const jget = async (env, k, dflt) => { const v = await env.ORDERS.get(k); if (v === null) return dflt; try { return JSON.parse(v); } catch (e) { return dflt; } };

async function sendWA(env, target, message) {
  if (!env.WA_API_URL || !env.WA_API_TOKEN || !target) return false;
  try {
    const r = await fetch(env.WA_API_URL, { method: 'POST', headers: { Authorization: env.WA_API_TOKEN, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ target: String(target), message }) });
    return r.ok;
  } catch (e) { return false; }
}

async function tg(env, text, photoDataUrl) {
  if (!env.TG_BOT_TOKEN || !env.TG_CHAT_ID) return false;
  const api = 'https://api.telegram.org/bot' + env.TG_BOT_TOKEN + '/';
  try {
    if (photoDataUrl) {
      const m = /^data:(image\/[a-z+]+);base64,(.+)$/.exec(photoDataUrl); if (m) {
        const bin = atob(m[2]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        const f = new FormData(); f.append('chat_id', env.TG_CHAT_ID); f.append('caption', text.slice(0, 1000)); f.append('photo', new Blob([u8], { type: m[1] }), 'bukti.jpg');
        return (await fetch(api + 'sendPhoto', { method: 'POST', body: f })).ok;
      }
    }
    return (await fetch(api + 'sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: env.TG_CHAT_ID, text }) })).ok;
  } catch (e) { return false; }
}
const notifyAdmin = (env, text, photo) => Promise.all([tg(env, text, photo), sendWA(env, env.ADMIN_WA, text)]);

const getO = async (env, id) => { const v = await env.ORDERS.get('order:' + id); return v ? JSON.parse(v) : null; };
const putO = (env, o) => env.ORDERS.put('order:' + o.id, JSON.stringify(o), { expirationTtl: 60 * 60 * 24 * 30 });

// ---------- ulasan pembeli ----------
const maskName = n => { const p = String(n || '').trim().split(/\s+/).filter(Boolean); if (!p.length) return 'Pembeli'; const f = p[0].slice(0, 14); return p[1] ? f + ' ' + p[1][0].toUpperCase() + '.' : f; };
const normPhone = s => { s = String(s || '').replace(/\D/g, ''); if (s.startsWith('0')) s = '62' + s.slice(1); else if (s.startsWith('8')) s = '62' + s; return s; };
const cleanTxt = s => String(s || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
async function allReviews(env) {
  const keys = (await env.ORDERS.list({ prefix: 'review:', limit: 300 })).keys, out = [];
  const vals = await Promise.all(keys.map(k => env.ORDERS.get(k.name)));
  for (const v of vals) { try { if (v) out.push(JSON.parse(v)); } catch (e) {} }
  return out.sort((a, b) => b.ts - a.ts);
}

// ---------- validasi item stok (dipakai saat admin menambah data) ----------
const FORMATS = {
  akun:    { hint: 'email|password  (contoh: nama@gmail.com|katasandi123)', test: s => /^[^\s|@]+@[^\s|@]+\.[^\s|@]+\|\S.*$/.test(s) },
  voucher: { hint: 'kode voucher tanpa spasi (4–64 karakter huruf/angka/-_.)', test: s => /^[A-Za-z0-9._-]{4,64}$/.test(s) },
  link:    { hint: 'link https://… (tanpa spasi)', test: s => /^https:\/\/[^\s]+$/.test(s) },
  bebas:   { hint: 'teks bebas (satu baris)', test: () => true },
};
const PLACEHOLDER = /(^|[^a-z])(contoh|example|isi[_ ]?di[_ ]?sini|isi_|xxxx+|placeholder|test@)/i;
function validateItems(items, format, existing) {
  const fmt = FORMATS[format]; if (!fmt) return { error: 'Format tidak dikenal: ' + format };
  if (!Array.isArray(items) || !items.length) return { error: 'Tidak ada data yang dikirim' };
  if (items.length > 500) return { error: 'Maksimal 500 data sekali kirim' };
  const seen = new Set(existing || []), clean = [], errors = [];
  items.forEach((raw, i) => {
    const s = typeof raw === 'string' ? raw.trim() : '', n = i + 1;
    if (!s) return errors.push('Baris ' + n + ': kosong');
    if (s.length > 400) return errors.push('Baris ' + n + ': terlalu panjang (maks 400 karakter)');
    if (/[\u0000-\u001f\u007f]/.test(s)) return errors.push('Baris ' + n + ': ada karakter kontrol tersembunyi');
    if (PLACEHOLDER.test(s)) return errors.push('Baris ' + n + ': masih berisi teks contoh/placeholder → "' + s.slice(0, 40) + '"');
    if (!fmt.test(s)) return errors.push('Baris ' + n + ': format salah, harus ' + fmt.hint);
    if (seen.has(s)) return errors.push('Baris ' + n + ': duplikat (sudah ada di stok / di daftar yang sama)');
    seen.add(s); clean.push(s);
  });
  return errors.length ? { error: 'Ada data yang salah, tidak ada yang disimpan', errors } : { items: clean };
}

// ---------- tandai lunas → ambil data produk → simpan → kirim ----------
// Aturan keras: TANPA BUKTI TRANSFER tidak akan pernah diproses (admin maupun webhook).
// Semua-atau-tidak: data dikirim hanya bila stok cukup untuk seluruh jumlah pesanan.
async function markPaid(env, id) {
  let o = await getO(env, id); if (!o) return { code: 'not_found' };
  if (o.status === 'paid') return { code: 'ok', o };
  if (!o.proof) return { code: 'no_proof' };
  if (o.status === 'cancelled') return { code: 'cancelled' };
  const lk = 'lock:' + id;
  if (await env.ORDERS.get(lk)) return { code: 'busy' };
  await env.ORDERS.put(lk, '1', { expirationTtl: 60 });
  try {
    o = await getO(env, id); if (o.status === 'paid') return { code: 'ok', o };
    const sku = skuOf(o.item), key = 'deliver:' + sku;
    let delivery = [], rest = null, problem = '';
    const raw = await env.ORDERS.get(key);
    if (raw !== null) {
      let items; try { items = JSON.parse(raw); if (!Array.isArray(items) || items.some(x => typeof x !== 'string')) throw 0; } catch (e) { items = null; problem = 'Data stok ' + sku + ' rusak (bukan daftar teks) — kirim manual'; }
      if (items) {
        if (items.length >= o.qty) { delivery = items.slice(0, o.qty); rest = items.slice(o.qty); }
        else problem = 'Stok ' + sku + ' tidak cukup (sisa ' + items.length + ', dipesan ' + o.qty + ') — kirim manual';
      }
    } else {
      const sk = 'stock:' + sku, cur = await env.ORDERS.get(sk);
      if (cur !== null) await env.ORDERS.put(sk, String(Math.max(0, (+cur || 0) - o.qty)));
    }
    o.status = 'paid'; o.paidAt = Date.now(); o.delivery = delivery; o.dstate = delivery.length === o.qty && o.qty > 0 ? 'delivered' : 'manual';
    o.howto = o.dstate === 'delivered' ? (await env.ORDERS.get('howto:' + sku)) || '' : '';
    // 1) simpan pesanan LEBIH DULU (bila gagal di sini, stok tidak berkurang → tidak ada data hilang)
    await putO(env, o);
    await env.ORDERS.delete('pending:' + o.total);
    // hitung terjual (angka asli) — hanya sekali, karena pesanan yang sudah 'paid' keluar lebih awal di atas
    try { const sdk = 'sold:' + sku, sc = await env.ORDERS.get(sdk); await env.ORDERS.put(sdk, String((+sc || 0) + o.qty)); } catch (e) {}
    // 2) baru buang data yang sudah terkirim dari stok, lalu verifikasi
    if (rest) {
      let okw = false;
      for (let t = 0; t < 3 && !okw; t++) { await env.ORDERS.put(key, JSON.stringify(rest)); const chk = await env.ORDERS.get(key); okw = chk === JSON.stringify(rest); }
      if (!okw) await notifyAdmin(env, `⚠️ STOK PERLU DICEK\nInvoice ${o.id} sudah terkirim ${delivery.length} data, tapi stok ${sku} gagal diperbarui. Hapus manual data yang sudah terkirim agar tidak terjual dua kali.`);
      // peringatan stok menipis / habis → Telegram (batas bisa diubah lewat variabel LOW_STOCK, default 3)
      const low = Number.isFinite(+env.LOW_STOCK) && env.LOW_STOCK !== undefined && env.LOW_STOCK !== '' ? +env.LOW_STOCK : 3;
      if (okw && rest.length <= low) await notifyAdmin(env, rest.length === 0
        ? `🚫 STOK HABIS\n${o.item}: stok sudah 0. Isi ulang di admin.html → tab Stok.`
        : `⚠️ STOK MENIPIS\n${o.item}: tinggal ${rest.length}. Isi ulang di admin.html → tab Stok.`);
    }
    const head = `✅ *PEMBAYARAN DITERIMA*\nInvoice: ${o.id}\nProduk: ${o.item} x${o.qty}\nTotal: ${rupiah(o.total)}`;
    const buyerMsg = o.dstate === 'delivered'
      ? `${head}\n\n*Data pesananmu:*\n${delivery.join('\n')}${o.howto ? '\n\n' + o.howto : ''}\n\nTerima kasih sudah belanja di yanziioffc 🙏`
      : `${head}\n\nPesananmu sedang diproses admin, data dikirim secepatnya. Terima kasih 🙏`;
    o.waSent = await sendWA(env, o.phone, buyerMsg);
    if (o.waSent) await putO(env, o);
    await notifyAdmin(env, `${head}\nBuyer: ${o.name} (wa.me/${o.phone})\nStatus kirim: ${o.dstate === 'delivered' ? 'TERKIRIM OTOMATIS ke halaman buyer' : 'PERLU DIKIRIM MANUAL'}${problem ? '\n⚠️ ' + problem : ''}\n` + (o.extra || []).map(e => `${e[0]}: ${e[1]}`).join('\n'));
    return { code: 'ok', o };
  } finally { await env.ORDERS.delete(lk); }
}

async function loadPrices(env) {
  const kv = await jget(env, 'prices', null); if (kv && typeof kv === 'object') return kv;
  if (env.PRICES) { try { return JSON.parse(env.PRICES); } catch (e) {} }
  return null;
}
async function loadVouchers(env) { return (await jget(env, 'vouchers', null)) || (() => { try { return env.VOUCHERS ? JSON.parse(env.VOUCHERS) : {}; } catch (e) { return {}; } })(); }
const calcDisc = (v, sub) => !v ? 0 : v.type === 'pct' ? Math.floor(sub * v.v / 100) : Math.min(v.v, Math.max(0, sub - 1000));

async function stockOf(env, sku) {
  const dk = await env.ORDERS.get('deliver:' + sku);
  if (dk !== null) { try { return { n: JSON.parse(dk).length, kind: 'deliver' }; } catch (e) { return { n: 0, kind: 'deliver' }; } }
  const sk = await env.ORDERS.get('stock:' + sku);
  return sk !== null ? { n: +sk || 0, kind: 'counter' } : { n: Infinity, kind: 'none' };
}

const isImg = d => { const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(d || ''); if (!m) return false;
  let h; try { h = atob(m[2].slice(0, 24)); } catch (e) { return false; }
  return (m[1] === 'jpeg' && h.startsWith('\xff\xd8\xff')) || (m[1] === 'png' && h.startsWith('\x89PNG')) || (m[1] === 'webp' && h.startsWith('RIFF')); };

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname.replace(/\/+$/, '') || '/';
    const cors = { 'Access-Control-Allow-Origin': env.ALLOW_ORIGIN || '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,x-admin-key' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (!env.ORDERS) return J({ error: 'KV ORDERS belum dipasang di Worker' }, 500, cors);

    // ---- stok & terjual publik: GET /stockinfo → {stock:{sku:jumlah}, sold:{sku:jumlah}} ----
    if (path === '/stockinfo') {
      const stock = {}, sold = {};
      for (const k of (await env.ORDERS.list({ prefix: 'stock:' })).keys) stock[k.name.slice(6)] = +(await env.ORDERS.get(k.name)) || 0;
      for (const k of (await env.ORDERS.list({ prefix: 'deliver:' })).keys) { try { stock[k.name.slice(8)] = JSON.parse(await env.ORDERS.get(k.name)).length; } catch (e) { stock[k.name.slice(8)] = 0; } }
      for (const k of (await env.ORDERS.list({ prefix: 'sold:' })).keys) sold[k.name.slice(5)] = +(await env.ORDERS.get(k.name)) || 0;
      return J({ stock, sold }, 200, cors);
    }

    // ---- ulasan publik: GET /reviews (hanya yang sudah disetujui admin) ----
    if (req.method === 'GET' && path === '/reviews') {
      const list = (await allReviews(env)).filter(r => r.status === 'approved').slice(0, 60).map(r => ({ name: r.name, rating: r.rating, text: r.text, product: r.product, date: r.date }));
      return J({ reviews: list }, 200, cors);
    }

    // ---- kirim ulasan: POST /review {id, phone, rating, text} — hanya pembeli dengan pesanan LUNAS, 1 ulasan per invoice ----
    if (req.method === 'POST' && path === '/review') {
      const b = await req.json().catch(() => ({})), rid = String(b.id || '').toUpperCase(), o = /^[A-Z0-9]{6,20}$/.test(rid) ? await getO(env, rid) : null;
      if (!o || normPhone(b.phone) !== o.phone) return J({ error: 'Invoice atau nomor WhatsApp tidak cocok' }, 404, cors);
      if (o.status !== 'paid') return J({ error: 'Ulasan hanya untuk pesanan yang sudah lunas' }, 409, cors);
      if (await env.ORDERS.get('review:' + o.id)) return J({ error: 'Ulasan untuk invoice ini sudah pernah dikirim' }, 409, cors);
      const rating = Math.round(+b.rating), text = cleanTxt(b.text).slice(0, 300);
      if (!(rating >= 1 && rating <= 5)) return J({ error: 'Pilih rating 1-5 bintang' }, 400, cors);
      if (text.length < 10) return J({ error: 'Ulasan minimal 10 karakter' }, 400, cors);
      const rec = { id: o.id, name: maskName(o.name), product: o.item, rating, text, date: new Date().toISOString().slice(0, 10), status: 'pending', ts: Date.now() };
      await env.ORDERS.put('review:' + o.id, JSON.stringify(rec));
      await notifyAdmin(env, `⭐ ULASAN BARU (menunggu persetujuan)\nInvoice: ${o.id}\nProduk: ${o.item}\nRating: ${rating}/5\n"${text}"\n\nSetujui/tolak: buka admin-ulasan.html`);
      return J({ ok: true }, 200, cors);
    }

    // ---- buat order: POST / ----
    if (req.method === 'POST' && path === '/') {
      let o; try { o = await req.json(); } catch (e) { return J({ error: 'Data tidak valid' }, 400, cors); }
      if (!o || !/^[A-Z0-9]{6,20}$/.test(o.id || '') || !/^62\d{8,13}$/.test(o.phone || '') || !Number.isInteger(o.qty) || o.qty < 1 || o.qty > 99 || typeof o.item !== 'string') return J({ error: 'Data pesanan tidak valid' }, 400, cors);
      if (await getO(env, o.id)) return J({ error: 'Invoice sudah ada' }, 409, cors);
      const prices = await loadPrices(env);
      if (!prices) return J({ error: 'Toko belum siap: admin belum sinkron harga' }, 503, cors);
      const price = prices[o.item]; if (!Number.isInteger(price)) return J({ error: 'Produk tidak dikenal' }, 400, cors);
      const subtotal = price * o.qty;
      if (Math.floor(+o.subtotal) !== subtotal) return J({ error: 'Harga produk sudah berubah — muat ulang halaman lalu pesan lagi' }, 409, cors);
      let disc = 0; if (o.voucher) { const v = (await loadVouchers(env))[String(o.voucher).toUpperCase()]; if (!v) return J({ error: 'Voucher tidak valid' }, 400, cors); disc = calcDisc(v, subtotal); }
      if (subtotal - disc < 1000) return J({ error: 'Nominal tidak valid' }, 400, cors);
      const sku = skuOf(o.item), st = await stockOf(env, sku);
      if (st.n < o.qty) return J({ error: st.n <= 0 ? 'Stok habis' : 'Stok tidak cukup (sisa ' + st.n + ')' }, 409, cors);
      let unique = 0, total = 0, found = false;
      for (let i = 0; i < 99 && !found; i++) { unique = 1 + Math.floor(Math.random() * 99); total = subtotal - disc + unique; found = !(await env.ORDERS.get('pending:' + total)); }
      if (!found) return J({ error: 'Pesanan sedang ramai, coba lagi sebentar' }, 429, cors);
      const expMin = Math.min(Math.max(+o.expMinutes || 30, 10), 120), expires = Date.now() + expMin * 60000, token = rand(12);
      const extra = (Array.isArray(o.extra) ? o.extra : []).slice(0, 8).map(e => [String(e && e[0] || '').slice(0, 40), String(e && e[1] || '').slice(0, 200)]);
      const rec = { id: o.id, pid: String(o.pid || '').slice(0, 40), sku, item: o.item.slice(0, 80), qty: o.qty, name: String(o.name || '').slice(0, 60), phone: o.phone, extra, note: String(o.note || '').slice(0, 300),
        voucher: o.voucher ? String(o.voucher).toUpperCase().slice(0, 30) : '', subtotal, disc, unique, total, token, expires, status: 'pending', created: Date.now() };
      await putO(env, rec);
      await env.ORDERS.put('pending:' + total, rec.id, { expirationTtl: expMin * 60 + 60 });
      await notifyAdmin(env, `🛒 *PESANAN BARU* (belum bayar)\nInvoice: ${rec.id}\nProduk: ${rec.item} x${rec.qty}\nTotal: ${rupiah(total)}\nBuyer: ${rec.name} (wa.me/${rec.phone})`);
      return J({ total, amount: subtotal - disc, token, expires }, 200, cors);
    }

    // ---- cek status (dipolling produk.html): GET /?id=&token= ----
    if (req.method === 'GET' && path === '/') {
      const o = await getO(env, url.searchParams.get('id') || '');
      if (!o || !safeEq(o.token, url.searchParams.get('token'))) return J({ status: 'unknown' }, 404, cors);
      if (o.status === 'paid') return J({ status: 'paid', dstate: o.dstate, delivery: o.delivery || [], howto: o.howto || '', waSent: !!o.waSent, message: o.dstate === 'manual' ? 'Admin segera memproses pesananmu.' : '' }, 200, cors);
      if (o.status === 'cancelled') return J({ status: 'cancelled' }, 200, cors);
      return J({ status: Date.now() > o.expires && !o.proof ? 'expired' : 'pending', proof: !!o.proof }, 200, cors);
    }

    // ---- upload bukti transfer (WAJIB): POST /proof {id, token, image} ----
    if (req.method === 'POST' && path === '/proof') {
      const b = await req.json().catch(() => ({})), o = await getO(env, b.id || '');
      if (!o || !safeEq(o.token, b.token)) return J({ error: 'Pesanan tidak valid' }, 404, cors);
      if (o.status === 'paid' || o.status === 'cancelled') return J({ error: 'Pesanan sudah ' + (o.status === 'paid' ? 'lunas' : 'dibatalkan') }, 409, cors);
      if (typeof b.image !== 'string' || b.image.length > 2.5e6 || !isImg(b.image)) return J({ error: 'Bukti harus berupa gambar JPG/PNG/WEBP (maks ±1,8 MB)' }, 400, cors);
      await env.ORDERS.put('proof:' + o.id, b.image, { expirationTtl: 60 * 60 * 24 * 30 });
      o.proof = true; o.proofAt = Date.now(); await putO(env, o);
      await notifyAdmin(env, `💰 BUKTI TRANSFER MASUK\nInvoice: ${o.id}\nProduk: ${o.item} x${o.qty}\nTotal: ${rupiah(o.total)}\nBuyer: ${o.name} (wa.me/${o.phone})\n${o.paidDetected ? '✔ Pembayaran sudah terdeteksi otomatis\n' : ''}\nKonfirmasi lewat halaman admin.html`, b.image);
      if (o.paidDetected) { const r = await markPaid(env, o.id); return J({ ok: true, auto: r.code === 'ok' }, 200, cors); }
      return J({ ok: true }, 200, cors);
    }

    // ===================== ADMIN (header x-admin-key) =====================
    if (path.startsWith('/admin/')) {
      if (!isAdmin(req, env)) return J({ error: 'unauthorized' }, 401, cors);

      if (req.method === 'GET' && path === '/admin/orders') {
        const list = [], names = (await env.ORDERS.list({ prefix: 'order:', limit: 1000 })).keys;
        for (const k of names) { const v = await env.ORDERS.get(k.name); if (!v) continue; const o = JSON.parse(v);
          list.push({ id: o.id, item: o.item, qty: o.qty, total: o.total, name: o.name, phone: o.phone, status: o.status, proof: !!o.proof, paidDetected: !!o.paidDetected, dstate: o.dstate || '', created: o.created, expires: o.expires, extra: o.extra || [], note: o.note || '' }); }
        list.sort((a, b) => b.created - a.created);
        return J({ orders: list.slice(0, 200) }, 200, cors);
      }
      if (req.method === 'GET' && path === '/admin/proof') {
        const img = await env.ORDERS.get('proof:' + (url.searchParams.get('id') || ''));
        return img ? J({ image: img }, 200, cors) : J({ error: 'Belum ada bukti' }, 404, cors);
      }
      if (req.method === 'POST' && path === '/admin/paid') {
        const { id } = await req.json().catch(() => ({})), r = await markPaid(env, id || '');
        if (r.code === 'not_found') return J({ error: 'Pesanan tidak ada' }, 404, cors);
        if (r.code === 'no_proof') return J({ error: 'Bukti transfer belum diupload buyer — pesanan tidak bisa diproses' }, 409, cors);
        if (r.code === 'cancelled') return J({ error: 'Pesanan sudah dibatalkan' }, 409, cors);
        if (r.code === 'busy') return J({ error: 'Pesanan sedang diproses, coba lagi 1 menit' }, 409, cors);
        return J({ ok: true, dstate: r.o.dstate, delivery: r.o.dstate === 'delivered' ? r.o.delivery.length : 0 }, 200, cors);
      }
      if (req.method === 'POST' && path === '/admin/cancel') {
        const { id } = await req.json().catch(() => ({})), o = await getO(env, id || '');
        if (!o) return J({ error: 'Pesanan tidak ada' }, 404, cors);
        if (o.status === 'paid') return J({ error: 'Sudah lunas, tidak bisa dibatalkan' }, 409, cors);
        o.status = 'cancelled'; await putO(env, o); await env.ORDERS.delete('pending:' + o.total);
        return J({ ok: true }, 200, cors);
      }
      // sinkron harga & voucher dari config.js (dikirim halaman admin)
      if (req.method === 'POST' && path === '/admin/sync') {
        const b = await req.json().catch(() => ({})), p = b.prices, v = b.vouchers || {};
        if (!p || typeof p !== 'object' || !Object.keys(p).length || !Object.values(p).every(x => Number.isInteger(x) && x >= 1000)) return J({ error: 'Daftar harga tidak valid (semua harga harus bilangan bulat ≥ 1000)' }, 400, cors);
        const seen = {}; for (const n of Object.keys(p)) { const s = skuOf(n); if (!s || seen[s]) return J({ error: 'Nama produk bentrok/kosong setelah dijadikan kode: ' + n + ' ↔ ' + (seen[s] || '') }, 400, cors); seen[s] = n; }
        for (const [c, x] of Object.entries(v)) if (!x || !['pct', 'flat'].includes(x.type) || !Number.isInteger(x.v) || x.v < 1) return J({ error: 'Voucher ' + c + ' tidak valid' }, 400, cors);
        const vv = {}; for (const [c, x] of Object.entries(v)) vv[c.toUpperCase()] = { type: x.type, v: x.v };
        await env.ORDERS.put('prices', JSON.stringify(p)); await env.ORDERS.put('vouchers', JSON.stringify(vv));
        return J({ ok: true, products: Object.keys(p).length, vouchers: Object.keys(vv).length }, 200, cors);
      }
      // stok: GET /admin/stock → ringkasan, POST /admin/stock {name, add:[…], format?, howto?}
      if (req.method === 'GET' && path === '/admin/stock') {
        const out = {};
        for (const k of (await env.ORDERS.list({ prefix: 'deliver:' })).keys) { const sku = k.name.slice(8); out[sku] = { n: (await jget(env, k.name, [])).length, fmt: (await env.ORDERS.get('fmt:' + sku)) || 'bebas', howto: !!(await env.ORDERS.get('howto:' + sku)) }; }
        return J({ stock: out, formats: Object.fromEntries(Object.entries(FORMATS).map(([k, v]) => [k, v.hint])) }, 200, cors);
      }
      if (req.method === 'POST' && path === '/admin/stock') {
        const b = await req.json().catch(() => ({})), sku = skuOf(b.name || b.sku || '');
        if (!sku) return J({ error: 'Nama produk kosong' }, 400, cors);
        const prices = await loadPrices(env); if (prices && !Object.keys(prices).some(n => skuOf(n) === sku)) return J({ error: 'Produk tidak ada di daftar harga server' }, 404, cors);
        const fmt = b.format || (await env.ORDERS.get('fmt:' + sku)) || 'bebas';
        const cur = await jget(env, 'deliver:' + sku, []);
        if (b.howto !== undefined) { const h = String(b.howto).slice(0, 1500); if (h.trim()) await env.ORDERS.put('howto:' + sku, h.trim()); else await env.ORDERS.delete('howto:' + sku); }
        if (Array.isArray(b.add) && b.add.length) {
          const r = validateItems(b.add, fmt, cur); if (r.error) return J(r, 400, cors);
          const next = cur.concat(r.items); await env.ORDERS.put('deliver:' + sku, JSON.stringify(next)); await env.ORDERS.put('fmt:' + sku, fmt);
          if (await env.ORDERS.get('deliver:' + sku) !== JSON.stringify(next)) return J({ error: 'Gagal menyimpan, ulangi' }, 500, cors);
          return J({ ok: true, sku, added: r.items.length, total: next.length }, 200, cors);
        }
        return J({ ok: true, sku, total: cur.length }, 200, cors);
      }
      if (req.method === 'POST' && path === '/admin/stock/clear') {
        const b = await req.json().catch(() => ({})), sku = skuOf(b.name || b.sku || ''); if (!sku || b.confirm !== sku) return J({ error: 'Konfirmasi tidak cocok' }, 400, cors);
        await env.ORDERS.put('deliver:' + sku, '[]'); return J({ ok: true }, 200, cors);
      }
      // ulasan: GET /admin/reviews → semua (pending + approved) · POST /admin/review {id, action: approve|reject}
      if (req.method === 'GET' && path === '/admin/reviews') return J({ reviews: await allReviews(env) }, 200, cors);
      if (req.method === 'POST' && path === '/admin/review') {
        const b = await req.json().catch(() => ({})), id = String(b.id || '').toUpperCase(), v = await env.ORDERS.get('review:' + id);
        if (!v) return J({ error: 'Ulasan tidak ada' }, 404, cors);
        if (b.action === 'approve') { const r = JSON.parse(v); r.status = 'approved'; await env.ORDERS.put('review:' + id, JSON.stringify(r)); return J({ ok: true }, 200, cors); }
        if (b.action === 'reject') { await env.ORDERS.delete('review:' + id); return J({ ok: true }, 200, cors); }
        return J({ error: 'action tidak dikenal' }, 400, cors);
      }
      return J({ error: 'not found' }, 404, cors);
    }

    // ---- webhook pembaca mutasi / gateway: POST /webhook?key=HOOK_KEY  body {amount} atau {order_id} ----
    // Pembayaran terdeteksi TIDAK langsung diproses: tanpa bukti transfer pesanan ditahan, begitu bukti masuk baru diproses.
    if (req.method === 'POST' && path === '/webhook') {
      if (!env.HOOK_KEY || !safeEq(url.searchParams.get('key'), env.HOOK_KEY)) return J({ error: 'unauthorized' }, 401, cors);
      const b = await req.json().catch(() => ({}));
      const id = b.order_id || (b.amount ? await env.ORDERS.get('pending:' + Math.floor(+b.amount)) : null), o = id ? await getO(env, id) : null;
      if (!o || o.status === 'paid' || o.status === 'cancelled') return J({ ok: true, matched: false }, 200, cors);
      if (Date.now() > o.expires + 5 * 60000) return J({ ok: true, matched: false, reason: 'expired' }, 200, cors);
      if (!o.proof) { o.paidDetected = true; await putO(env, o); await notifyAdmin(env, `🔔 Pembayaran ${rupiah(o.total)} terdeteksi untuk ${o.id}, TAPI buyer belum upload bukti — ditahan sampai bukti masuk.`); return J({ ok: true, matched: true, held: 'menunggu bukti' }, 200, cors); }
      await markPaid(env, o.id); return J({ ok: true, matched: true }, 200, cors);
    }
    return J({ error: 'not found' }, 404, cors);
  }
};
