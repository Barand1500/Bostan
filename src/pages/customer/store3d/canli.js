/*
 * Canlı mağaza bağlantısı (sunucu: backend/services/canliMagaza.js). three.js'ten bağımsızdır.
 * Oda durumu düz bir nesnede tutulur (createRoom): motor (peers.js) her karede okur; arayüz yalnızca kişi gelince,
 * gidince ve mesaj gelince haber alır (onChange), konum değişince React çizimi olmaz.
 * Konum yalnız değişince ve saniyede en çok 8 kez gider. Sekme arka plandayken gönderim durur;
 * bir dakikadan uzun kalırsa akış kapanır (öbürleri onu çıkmış görür), sekmeye dönünce yeniden bağlanır.
 * Sepet özeti (ürün no, miktar, birim, tutar) değişince kısa bir beklemeyle gider; sunucu onu yalnızca yöneticinin
 * Canlı Panosuna iletir, başka müşteriye göndermez.
 * Görevli sohbeti: yönetici Pano'dan yazınca room.staff dolar ({ ad, acik, l: [{ k: 'g' | 'm', m, u, t }] }); müşterinin
 * cevabı (reply) yalnız Pano'ya gider. Pano'da her kişinin sohbeti kişinin c alanındadır.
 */

export const MESAJLAR = [
  { key: 'selam', label: 'El salla', say: 'Selam!', wave: true },
  { key: 'gel', label: 'Buraya gel', say: 'Buraya gel' },
  { key: 'bak', label: 'Şuna bak', say: 'Şuna bak' },
  { key: 'tamam', label: 'Tamam', say: 'Tamam' },
  { key: 'gorusuruz', label: 'Görüşürüz', say: 'Görüşürüz', wave: true },
];
// Dans (O tuşu) da hazır mesaj gibi dolaşır ama düğmesi yoktur; u: dans numarası + 1
export const MESAJ = Object.fromEntries([...MESAJLAR, { key: 'dans', label: 'Dans', say: 'Dans ediyor', dance: true }].map(m => [m.key, m]));

// Kişinin rengi (tişört, ad etiketindeki nokta, haritadaki nokta, listedeki rozet): sunucunun verdiği görünüş numarasından
const RENKLER = ['#4f63e0', '#0e9384', '#d9653b', '#8a5cd6', '#d14f7e', '#2f8fd6', '#5b9a35', '#b7861d'];
export const renkOf = (g) => RENKLER[(Number(g) >>> 0) % RENKLER.length];
export const basHarf = (ad) => String(ad || '?').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toLocaleUpperCase('tr-TR') || '?';

const API = '/api/canli-magaza';
const CIHAZ_KEY = 'bostan_cihaz';
const SEND_MS = 125;
const KEEP_MS = 20000;
const SLEEP_MS = 60000;
const RETRY_MS = 8000;
const CART_MS = 600;

const angDiff = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
const r2 = (n) => Math.round(n * 100) / 100;
const r3 = (n) => Math.round(n * 1000) / 1000;

/** Bu tarayıcının kalıcı kimliği: aynı cihazın sekmeleri tek kişi sayılır */
function cihazId() {
  const fresh = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => (b % 36).toString(36)).join('');
  try {
    let v = localStorage.getItem(CIHAZ_KEY);
    if (!v || !/^[a-z0-9]{8,32}$/.test(v)) { v = fresh(); localStorage.setItem(CIHAZ_KEY, v); }
    return v;
  } catch {
    return fresh();
  }
}

/**
 * Oda: state 'kapali' | 'baglaniyor' | 'acik' | 'oturumsuz' (müşteri çerezi yok: çıkış yapıp yeniden girmeli) | 'kopuk' | 'uyku'.
 * people: id → { id, ad, g, x, z, r (bakış yönü), p (bakış eğimi), at, say: { m, h, u, n } }
 */
export function createRoom() {
  return { me: null, ad: '', g: 0, state: 'kapali', people: new Map(), staff: null };
}

export const SOHBET_YAZI_MAX = 280;
const CHAT_MAX = 30;
const pushChat = (c, row) => {
  c.l = [...c.l, row].slice(-CHAT_MAX); // yeni dizi: React çizimi değişikliği görsün
};

/**
 * getPose() → { x, z, r, p } ya da null; onChange(kind, data): 'state' | 'liste' | 'geldi' | 'gitti' | 'soz' |
 * 'gorevli' ({ row: yeni satır ya da null, son, ilk: sayfa açılırken geri gelen sohbet }).
 * Dönen: { send(m, { h, u }) → Promise<bool>, reply(yazı, { close }) → Promise<'ok' | 'bitti' | 'hata'>, cart(s), close() }
 */
export function connectCanli(room, { getPose, onChange }) {
  const cihaz = cihazId();
  let es = null;
  let alive = true;
  let inflight = false;
  let last = null;
  let lastAt = 0;
  let retryT = 0;
  let sleepT = 0;
  let cartSum = null;   // gönderilecek sepet özeti
  let cartSent = '';    // sunucunun bildiği son özet (aynısı yeniden gitmez)
  let cartT = 0;
  const emit = (kind, data) => onChange?.(kind, data);
  const setState = (s) => { if (room.state !== s) { room.state = s; emit('state', s); } };
  const now = () => performance.now();
  const parse = (e) => { try { return JSON.parse(e.data); } catch { return null; } };

  const clearPeople = () => {
    if (!room.people.size) return;
    room.people.clear();
    emit('liste');
  };

  function closeStream() {
    if (!es) return;
    es.close();
    es = null;
  }

  function retry() {
    if (!alive) return;
    setState('kopuk');
    clearTimeout(retryT);
    retryT = setTimeout(open, RETRY_MS);
  }

  async function open() {
    if (!alive || es) return;
    setState('baglaniyor');
    let r = null;
    try { r = await fetch(`${API}/ben`, { credentials: 'same-origin', cache: 'no-store' }); } catch { /* ağ yok */ }
    if (!alive || es) return;
    if (r?.status === 401) { setState('oturumsuz'); return; }
    if (!r?.ok) { retry(); return; }
    es = new EventSource(`${API}/akis?cihaz=${cihaz}`);
    es.addEventListener('merhaba', onHello);
    es.addEventListener('geldi', onJoin);
    es.addEventListener('k', onMove);
    es.addEventListener('soz', onSay);
    es.addEventListener('gitti', onLeave);
    es.addEventListener('gorevli', onStaff);
    es.onerror = () => {
      // Kopunca tarayıcı kendisi yeniden dener (sunucu yeniden başladı); kalıcı hata (401, 503) olursa biz deneriz
      if (es?.readyState === 2) { closeStream(); clearPeople(); retry(); } else setState('baglaniyor');
    };
  }

  function onHello(e) {
    const d = parse(e);
    if (!d) return;
    room.me = d.ben;
    room.ad = d.ad;
    room.g = d.g;
    room.people.clear();
    const t = now();
    for (const q of d.kisiler || []) room.people.set(q.id, { ...q, at: t, say: null });
    last = null; // yeni oturum: konum hemen gitsin
    cartSent = ''; // sunucu yeniden başlamış olabilir: sepet de yeniden gitsin
    const s = d.sohbet;
    room.staff = s && Array.isArray(s.l) ? { ad: s.ad, acik: !!s.acik, l: s.l.slice(-CHAT_MAX) } : null;
    setState('acik');
    emit('liste');
    if (room.staff) emit('gorevli', { row: null, son: !room.staff.acik, ilk: true });
    // Sepet hemen gider (beklemeden): Pano, girerken sepette olanı "ekledi" diye yazmasın; ilk özet girişle birlikte gelsin
    clearTimeout(cartT);
    sendCart();
  }

  function onJoin(e) {
    const d = parse(e);
    if (!d || d.id === room.me) return;
    const fresh = !room.people.has(d.id);
    room.people.set(d.id, { ...d, at: now(), say: null });
    if (fresh) emit('geldi', room.people.get(d.id));
    emit('liste');
  }

  function onMove(e) {
    const list = parse(e);
    if (!Array.isArray(list)) return;
    const t = now();
    for (const [id, x, z, r, p] of list) {
      if (id === room.me) continue;
      const q = room.people.get(id);
      if (!q) continue;
      q.x = x; q.z = z; q.r = r; q.p = p; q.at = t;
    }
  }

  function onSay(e) {
    const d = parse(e);
    if (!d || d.id === room.me || !MESAJ[d.m]) return;
    const q = room.people.get(d.id);
    if (!q) return;
    q.say = { m: d.m, h: d.h || null, u: d.u ?? null, n: (q.say?.n || 0) + 1 };
    emit('soz', { kisi: q, m: d.m, bana: !!d.h && d.h === room.me, h: d.h || null, u: d.u ?? null });
  }

  function onStaff(e) {
    const d = parse(e);
    if (!d) return;
    const prev = room.staff;
    const c = { ad: d.ad || prev?.ad || '', acik: !d.son, l: prev?.l || [] };
    let row = null;
    if (!d.son && (d.m || d.u)) {
      row = { k: 'g', t: d.t, ...(d.m ? { m: d.m } : {}), ...(d.u ? { u: d.u } : {}) };
      pushChat(c, row);
    }
    room.staff = c;
    emit('gorevli', { row, son: !!d.son, ilk: false });
  }

  function onLeave(e) {
    const d = parse(e);
    const q = d && room.people.get(d.id);
    if (!q) return;
    room.people.delete(d.id);
    emit('gitti', q);
    emit('liste');
  }

  async function postRaw(body) {
    try {
      const r = await fetch(`${API}/durum`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cihaz, ...body }),
      });
      if (r.status === 401) { closeStream(); clearPeople(); setState('oturumsuz'); }
      return r;
    } catch {
      return null;
    }
  }
  const post = async (body) => !!(await postRaw(body))?.ok;

  // Konum: yalnız değişince (3 cm, ~1 derece) ya da 20 saniyede bir; önceki istek bitmeden yenisi gitmez.
  // force: sekme gizlenirken son konum beklemeden gider (öbürleri yarım adımda donmuş görmesin)
  function sendPose(force = false) {
    if (!es || room.state !== 'acik' || (inflight && !force) || (document.hidden && !force)) return;
    const p = getPose();
    if (!p) return;
    const t = now();
    const r = angDiff(0, p.r);
    const moved = !last || Math.hypot(p.x - last.x, p.z - last.z) > 0.03 || Math.abs(angDiff(last.r, r)) > 0.02 || Math.abs(p.p - last.p) > 0.03;
    if (!moved && t - lastAt < KEEP_MS) return;
    inflight = true;
    const sent = { x: p.x, z: p.z, r, p: p.p };
    post({ k: [r2(p.x), r2(p.z), r3(r), r3(p.p)] }).then((ok) => {
      inflight = false;
      if (ok) { last = sent; lastAt = t; }
    });
  }
  const sendT = setInterval(() => sendPose(), SEND_MS);

  function sendCart() {
    if (!es || room.state !== 'acik' || !cartSum) return;
    const body = JSON.stringify(cartSum);
    if (body === cartSent) return;
    post({ s: cartSum }).then((ok) => { if (ok) cartSent = body; });
  }
  function queueCart() {
    clearTimeout(cartT);
    cartT = setTimeout(sendCart, CART_MS);
  }

  const onVis = () => {
    clearTimeout(sleepT);
    if (document.hidden) {
      sendPose(true);
      sleepT = setTimeout(() => { if (!document.hidden) return; closeStream(); clearPeople(); setState('uyku'); }, SLEEP_MS);
    } else if (!es && (room.state === 'uyku' || room.state === 'kopuk')) {
      clearTimeout(retryT);
      open();
    }
  };
  document.addEventListener('visibilitychange', onVis);
  open();

  return {
    send(m, { h = null, u = null } = {}) {
      if (!es || room.state !== 'acik' || !MESAJ[m]) return Promise.resolve(false);
      return post({ m, ...(h ? { h } : {}), ...(Number.isInteger(u) ? { u } : {}) });
    },
    /**
     * Görevliye cevap (yalnız Pano görür); close: sohbeti kapatır (görevli ayrılır). Yazı ekranda hemen görünür,
     * gönderilemezse geri alınır. 'bitti': görevli o arada ayrılmış.
     */
    async reply(text, { close = false } = {}) {
      const m = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, SOHBET_YAZI_MAX) : '';
      if (!es || room.state !== 'acik' || !room.staff?.acik || (!m && !close)) return 'hata';
      const c = room.staff;
      const row = m ? { k: 'm', m, t: Date.now(), mine: true } : null;
      if (row) pushChat(c, row);
      if (close) c.acik = false;
      emit('gorevli', { row, son: close, ilk: false, mine: true });
      const r = await postRaw({ ...(m ? { y: m } : {}), ...(close ? { yk: true } : {}) });
      if (r?.ok) return 'ok';
      if (row) c.l = c.l.filter(x => x !== row);
      if (r?.status === 409) c.acik = false;
      else if (close) c.acik = true;
      emit('gorevli', { row: null, son: !c.acik, ilk: false, mine: true });
      return r?.status === 409 ? 'bitti' : 'hata';
    },
    /** Sepet özeti: { t: toplam, l: [[ürün no, miktar, birim, tutar], ...] } */
    cart(s) {
      cartSum = s;
      queueCart();
    },
    close() {
      alive = false;
      clearInterval(sendT);
      clearTimeout(cartT);
      clearTimeout(retryT);
      clearTimeout(sleepT);
      document.removeEventListener('visibilitychange', onVis);
      closeStream();
      room.people.clear();
      room.me = null;
      room.staff = null;
      room.state = 'kapali';
    },
  };
}

/**
 * Canlı Pano (yönetici): mağazadakileri izleme akışı. Oda createRoom ile aynı biçimde dolar (peers.js aynen çizer);
 * kişide ayrıca mid (müşteri no), t (geliş zamanı, sunucu saati) ve s (sepet özeti) bulunur. Yönetici mağazada görünmez.
 * onChange(kind, data): 'state' | 'liste' | 'geldi' | 'gitti' | 'soz' | 'sepet' ({ kisi, once: önceki sepet }) |
 * 'sohbet' ({ kisi, row: yeni satır ya da null, son, kim: 'g' görevli | 'm' müşteri }). Sohbet kişinin c alanındadır.
 * state: 'baglaniyor' | 'acik' | 'kopuk' (yeniden denenir) | 'yetkisiz' (yönetici oturumu yok ya da süresi dolmuş).
 */
export function connectPano(room, { onChange }) {
  let es = null;
  let alive = true;
  let retryT = 0;
  let skew = 0; // sunucu saati - tarayıcı saati (geliş zamanı "x dk önce" doğru çıksın)
  const emit = (kind, data) => onChange?.(kind, data);
  const setState = (s) => { if (room.state !== s) { room.state = s; emit('state', s); } };
  const parse = (e) => { try { return JSON.parse(e.data); } catch { return null; } };
  const now = () => performance.now();
  room.skew = () => skew;

  // Yönetici oturumu var mı (akış açmadan): 204 evet, 401/403 hayır, başka her şey "sunucuya ulaşılamadı"
  async function probe() {
    try {
      const r = await fetch(`${API}/izle?yokla=1`, { credentials: 'same-origin', cache: 'no-store' });
      return r.status === 401 || r.status === 403 ? 'yetkisiz' : r.ok ? 'ok' : 'kopuk';
    } catch {
      return 'kopuk';
    }
  }
  function later() {
    setState('kopuk');
    clearTimeout(retryT);
    retryT = setTimeout(open, RETRY_MS / 2);
  }

  async function open() {
    if (!alive || es) return;
    setState('baglaniyor');
    const p = await probe();
    if (!alive || es) return;
    if (p === 'yetkisiz') { setState('yetkisiz'); return; }
    if (p !== 'ok') { later(); return; }
    es = new EventSource(`${API}/izle`);
    es.addEventListener('merhaba', (e) => {
      const d = parse(e);
      if (!d) return;
      if (typeof d.saat === 'number') skew = d.saat - Date.now();
      room.people.clear();
      const t = now();
      for (const q of d.kisiler || []) room.people.set(q.id, { ...q, at: t, say: null });
      setState('acik');
      emit('liste');
    });
    es.addEventListener('geldi', (e) => {
      const d = parse(e);
      if (!d) return;
      const fresh = !room.people.has(d.id);
      room.people.set(d.id, { ...room.people.get(d.id), ...d, at: now(), say: null });
      if (fresh) emit('geldi', room.people.get(d.id));
      emit('liste');
    });
    es.addEventListener('k', (e) => {
      const list = parse(e);
      if (!Array.isArray(list)) return;
      const t = now();
      for (const [id, x, z, r, p] of list) {
        const q = room.people.get(id);
        if (q) { q.x = x; q.z = z; q.r = r; q.p = p; q.at = t; }
      }
    });
    es.addEventListener('soz', (e) => {
      const d = parse(e);
      const q = d && room.people.get(d.id);
      if (!q || !MESAJ[d.m]) return;
      q.say = { m: d.m, h: d.h || null, u: d.u ?? null, n: (q.say?.n || 0) + 1 };
      emit('soz', { kisi: q, m: d.m, h: d.h || null, u: d.u ?? null });
    });
    es.addEventListener('sepet', (e) => {
      const d = parse(e);
      const q = d && room.people.get(d.id);
      if (!q || !d.s) return;
      const once = q.s || null;
      q.s = d.s;
      emit('sepet', { kisi: q, once });
    });
    es.addEventListener('gitti', (e) => {
      const d = parse(e);
      const q = d && room.people.get(d.id);
      if (!q) return;
      room.people.delete(d.id);
      emit('gitti', q);
      emit('liste');
    });
    // Görevli sohbeti: başka bir Pano'dan (ya da bu Pano'dan) yazılan ve müşterinin cevabı
    const onChat = (kim) => (e) => {
      const d = parse(e);
      const q = d && room.people.get(d.id);
      if (!q) return;
      const c = { ad: d.ad || q.c?.ad || '', acik: !d.son, l: q.c?.l || [] };
      if (kim === 'm' && !d.son && !q.c) return; // sohbet bilinmiyorsa (eski akış) cevap yok sayılır
      let row = null;
      if (!d.son && (d.m || d.u)) {
        row = { k: kim, t: d.t, ...(d.m ? { m: d.m } : {}), ...(d.u ? { u: d.u } : {}) };
        pushChat(c, row);
      }
      q.c = c;
      emit('sohbet', { kisi: q, row, son: !!d.son, kim });
    };
    es.addEventListener('gorevli', onChat('g'));
    es.addEventListener('yanit', onChat('m'));
    es.onerror = () => {
      // Kopunca tarayıcı kendisi yeniden dener; kalıcı hatada (403, 503) yoklayıp biz deneriz
      if (es?.readyState !== 2) { setState('baglaniyor'); return; }
      es.close();
      es = null;
      room.people.clear();
      emit('liste');
      later(); // hemen değil: sunucu dolu (503) ise art arda denenmesin
    };
  }
  open();

  return {
    retry() { clearTimeout(retryT); if (!es) open(); },
    /**
     * Görevli olarak yaz: { m?: yazı, u?: ürün no, son?: true }. Dönen: 'ok' | 'gitti' (müşteri çıkmış) | 'bekle' | 'hata'.
     * Satır, sunucu yayınlayınca (gorevli olayı) sohbete düşer; Pano'nun kendi yazısı da aynı yoldan gelir.
     */
    async talk(id, { m = null, u = null, son = false } = {}) {
      const body = son ? { id, son: true } : { id, ...(m ? { m: String(m).replace(/\s+/g, ' ').trim().slice(0, SOHBET_YAZI_MAX) } : {}), ...(Number.isInteger(u) ? { u } : {}) };
      try {
        const r = await fetch(`${API}/gorevli`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        if (r.ok) return 'ok';
        if (r.status === 404) return 'gitti';
        if (r.status === 429) return 'bekle';
        if (r.status === 401 || r.status === 403) setState('yetkisiz');
        return 'hata';
      } catch {
        return 'hata';
      }
    },
    close() {
      alive = false;
      clearTimeout(retryT);
      es?.close();
      es = null;
      room.people.clear();
      room.state = 'kapali';
    },
  };
}
