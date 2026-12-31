/*
 * Canlı Pano (yönetici): 3D Mağaza'yı tavandaki güvenlik kameralarından izleme; sağda mağazadakiler, yerleri ve sepetleri.
 * Konuş: yönetici bir müşteriye görevli olarak yazar; müşterinin mağazasında bir görevli yanına yürüyüp söyler, cevabı
 * buraya düşer. Pano'nun kamerasında da aynı görevli o kişinin yanına yürür.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Store3D from '../customer/store3d/Store3D';
import { MESAJ, SOHBET_YAZI_MAX, connectPano, createRoom, renkOf } from '../customer/store3d/canli';
import { Ico } from '../customer/icons';
import { placeName } from '../customer/store3d/layout';
import { I } from './icons';
import './canli-pano.css';

const NO_CART = {};
const NO_LINES = [];
const NO_SUM = { total: 0, count: 0 };
const noop = () => {};
const LOG_MAX = 80;
const MERGE_MS = 12000; // aynı ürüne art arda basılan + tek satırda birleşir
// Görevli olarak hazır sözler (düğmede kısa ad, müşteriye tam cümle)
const TALK_QUICK = [
  { label: 'Hoş geldiniz', m: 'Hoş geldiniz! Yardımcı olabileceğim bir şey var mı?' },
  { label: 'Yardım teklif et', m: 'Aradığınız ürünü bulamadıysanız söyleyin, hemen yardımcı olayım.' },
  { label: 'Toplu alım', m: 'Sepetinizdeki ürünlerde toplu alım için size özel fiyat çalışabiliriz.' },
  { label: 'Teşekkür', m: 'Siparişiniz için teşekkür ederiz, hemen hazırlamaya başlıyoruz.' },
];
const PROD_MAX = 6;
const fold = (s) => String(s || '').toLocaleLowerCase('tr-TR');

const tl = (n) => (Number(n) || 0).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' });
const qtyText = (q) => (Number.isInteger(q) ? String(q) : q.toLocaleString('tr-TR', { maximumFractionDigits: 3 }));
const two = (n) => String(n).padStart(2, '0');
const hhmm = (d) => `${two(d.getHours())}:${two(d.getMinutes())}`;
const camNo = (n) => `KAM ${two(n)}`;

function since(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return 'az önce';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} dk`;
  return `${Math.floor(m / 60)} sa ${m % 60} dk`;
}

/** İki sepet özeti arasındaki fark: eklenen ve çıkan satırlar [pid, miktar, birim] */
function cartDiff(before, after) {
  const key = (l) => `${l[0]}|${l[2]}`;
  const prev = new Map((before?.l || []).map(l => [key(l), l]));
  const added = [];
  const removed = [];
  for (const l of after?.l || []) {
    const p = prev.get(key(l));
    const d = Math.round((l[1] - (p ? p[1] : 0)) * 1000) / 1000;
    if (d > 0) added.push([l[0], d, l[2]]);
    else if (d < 0) removed.push([l[0], -d, l[2]]);
    prev.delete(key(l));
  }
  for (const l of prev.values()) removed.push([l[0], l[1], l[2]]);
  return { added, removed };
}

export default function CanliPano({ config, store, names, onClose }) {
  const [room] = useState(createRoom);
  const [eng, setEng] = useState(null);
  const [state, setState] = useState('baglaniyor');
  const [, bump] = useReducer(x => x + 1, 0);
  const [log, setLog] = useState([]);
  const [cam, setCam] = useState(0);
  const [follow, setFollowId] = useState(null);
  const [dome, setDome] = useState(null); // takipte ana görüntüdeki tavan kamerası { n, label }
  const [open, setOpen] = useState(null);
  const [chatId, setChatId] = useState(null); // görevli olarak konuşulan kişi
  const [draft, setDraft] = useState('');
  const [prodQ, setProdQ] = useState(null); // ürün öner araması (null: kapalı)
  const [chatErr, setChatErr] = useState('');
  const [unread, setUnread] = useState({}); // kişi → okunmamış cevap sayısı
  const chatListRef = useRef(null);
  const chatIdRef = useRef(null);
  const [now, setNow] = useState(() => new Date());
  const [mobile] = useState(() => window.matchMedia('(max-width: 900px)').matches);
  const mainRef = useRef(null);
  const thumbRefs = useRef([]);
  const connRef = useRef(null);
  const street = config.tip === 'manav';
  const canliOn = config.goster?.canli !== false;

  const nameOf = useCallback((pid) => names.get(pid)?.name || `Ürün #${pid}`, [names]);
  const nameOfRef = useRef(nameOf);
  const engRef = useRef(null);
  useEffect(() => { nameOfRef.current = nameOf; }, [nameOf]);

  /* ---------- Akış: kişiler, sepetler, olay günlüğü ---------- */
  const addLog = useCallback((e) => {
    setLog(list => {
      const last = list[0];
      // Aynı kişi aynı ürünü kısa sürede birkaç kez eklediyse tek satır
      if (e.kind === 'add' && last?.kind === 'add' && last.who === e.who && last.key === e.key && e.at - last.at < MERGE_MS) {
        return [{ ...last, qty: Math.round((last.qty + e.qty) * 1000) / 1000, at: e.at }, ...list.slice(1)];
      }
      return [{ id: `${e.at}-${Math.random().toString(36).slice(2, 7)}`, ...e }, ...list].slice(0, LOG_MAX);
    });
  }, []);
  const onEvent = useCallback((kind, d) => {
    const at = Date.now();
    if (kind === 'state') { setState(d); return; }
    if (kind === 'liste') { bump(); return; }
    if (kind === 'geldi') { addLog({ kind: 'in', at, who: d.id, ad: d.ad, g: d.g }); return; }
    if (kind === 'gitti') {
      addLog({ kind: 'out', at, who: d.id, ad: d.ad, g: d.g, left: d.s?.l?.length || 0, sum: d.s?.t || 0 });
      return;
    }
    if (kind === 'soz') {
      const m = MESAJ[d.m];
      if (m) addLog({ kind: 'say', at, who: d.kisi.id, ad: d.kisi.ad, g: d.kisi.g, text: m.say });
      return;
    }
    if (kind === 'sohbet') {
      const q = d.kisi;
      const base = { at, who: q.id, ad: q.ad, g: q.g };
      const e3 = engRef.current;
      if (d.kim === 'g') {
        // Görevli: Pano'nun kamerasında da o kişinin yanına yürür
        if (d.son) e3?.staff?.leave();
        else if (e3?.staff) {
          e3.staff.come(() => e3.peers?.where(q.id) ?? null, { ad: q.c?.ad });
          if (d.row) e3.staff.say(d.row.m || (d.row.u != null ? `Size bunu önerebilirim: ${nameOfRef.current(d.row.u)}` : ''));
        }
        if (d.son) addLog({ ...base, kind: 'chatEnd', by: 'g' });
        else if (d.row) addLog({ ...base, kind: 'staff', text: d.row.m || '', pid: d.row.u ?? null, staff: q.c?.ad || '' });
      } else {
        if (d.son) { e3?.staff?.leave(); addLog({ ...base, kind: 'chatEnd', by: 'm' }); }
        else if (d.row) addLog({ ...base, kind: 'reply', text: d.row.m });
        if (d.row && chatIdRef.current !== q.id) setUnread(u => ({ ...u, [q.id]: (u[q.id] || 0) + 1 }));
      }
      bump();
      return;
    }
    if (kind === 'sepet') {
      const q = d.kisi;
      const base = { at, who: q.id, ad: q.ad, g: q.g };
      // Sipariş: son sipariş numarası değişti (önceki sepetin tutarı gönderilen siparişin tutarıdır)
      if (d.once && q.s.o && q.s.o !== d.once.o) addLog({ ...base, kind: 'order', no: q.s.o, sum: d.once.t || 0, n: d.once.l?.length || 0 });
      else if (d.once) {
        const { added, removed } = cartDiff(d.once, q.s);
        if (added.length === 1) addLog({ ...base, kind: 'add', key: `${added[0][0]}|${added[0][2]}`, pid: added[0][0], qty: added[0][1], unit: added[0][2] });
        else if (added.length > 1) addLog({ ...base, kind: 'addMany', n: added.length });
        if (removed.length === 1) addLog({ ...base, kind: 'rm', pid: removed[0][0], qty: removed[0][1], unit: removed[0][2], all: !q.s.l.length });
        else if (removed.length > 1) addLog({ ...base, kind: 'rmMany', n: removed.length, all: !q.s.l.length });
      }
      bump();
    }
  }, [addLog]);
  useEffect(() => {
    const c = connectPano(room, { onChange: (k, d) => onEvent(k, d) });
    connRef.current = c;
    return () => { c.close(); connRef.current = null; };
  }, [room, onEvent]);

  // Saat (OSD), "x dk önce" ve kişilerin yeri saniyede bir
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => { engRef.current = eng; }, [eng]);
  useEffect(() => { chatIdRef.current = chatId; }, [chatId]);
  // Pano açıldığında sürmekte olan bir sohbet varsa görevli o kişinin yanındadır (en son konuşulan)
  useEffect(() => {
    if (!eng?.staff || state !== 'acik') return;
    let last = null;
    for (const q of room.people.values()) {
      const t = q.c?.acik ? q.c.l.at(-1)?.t || 0 : -1;
      if (t >= 0 && (!last || t > last.t)) last = { q, t };
    }
    if (last) eng.staff.come(() => eng.peers?.where(last.q.id) ?? null, { ad: last.q.c.ad });
  }, [eng, state, room]);

  /* ---------- Görevli sohbeti ---------- */
  const openChat = useCallback((id) => {
    setChatId(id);
    setChatErr('');
    setProdQ(null);
    setUnread(u => (u[id] ? { ...u, [id]: 0 } : u));
    eng?.watch?.setFollow(id); // kamera da onu izlesin: görevlinin yanına gidişi görünür
  }, [eng]);
  const talk = async (payload) => {
    const c = connRef.current;
    if (!c || !chatId) return;
    setChatErr('');
    const r = await c.talk(chatId, payload);
    if (r === 'ok') { if (!payload.son) { setDraft(''); setProdQ(null); } return; }
    setChatErr(r === 'gitti' ? 'Müşteri mağazadan çıkmış.' : r === 'bekle' ? 'Biraz bekleyip yeniden gönderin.' : 'Gönderilemedi. Bağlantıyı kontrol edin.');
  };
  const prodHits = useMemo(() => {
    const q = fold(prodQ).trim();
    if (!q) return [];
    // Önce bir kelimesi aranan sözle başlayanlar ("bal" → BAL KAVANOZ), sonra içinde geçenler (ABALI)
    const head = [];
    const mid = [];
    for (const [pid, p] of names) {
      const n = fold(p?.name);
      const i = n.indexOf(q);
      if (i < 0) continue;
      if (i === 0 || /[\s(/&.,-]/.test(n[i - 1])) head.push([pid, p]); else if (mid.length < PROD_MAX) mid.push([pid, p]);
      if (head.length >= PROD_MAX) break;
    }
    return [...head, ...mid].slice(0, PROD_MAX);
  }, [prodQ, names]);

  /* ---------- Kameralar ---------- */
  const cams = useMemo(() => eng?.watch?.cams.map(c => ({ n: c.n, label: c.label })) || [], [eng]);
  useEffect(() => {
    const w = eng?.watch;
    if (!w) return undefined;
    w.setViews(mainRef.current, mobile ? [] : thumbRefs.current);
    return w.listen((k, v) => {
      if (k === 'cam') setCam(v);
      else if (k === 'follow') setFollowId(v);
      else if (k === 'dome') setDome(v);
    });
  }, [eng, mobile]);
  const pickCam = useCallback((i) => eng?.watch?.select(i), [eng]);
  const setFollow = useCallback((id) => {
    const w = eng?.watch;
    if (!w) return;
    w.setFollow(id);
  }, [eng]);

  // Ana görüntüde birine tıklayınca kamera onu takip eder; üstüne gelince imleç değişir
  const onMainMove = (e) => {
    const id = eng?.watch?.pick(e.clientX, e.clientY) ?? null;
    eng?.peers?.hover(id);
    e.currentTarget.style.cursor = id ? 'pointer' : '';
  };
  const onMainClick = (e) => {
    const id = eng?.watch?.pick(e.clientX, e.clientY);
    if (id) { setFollow(id); setOpen(id); }
  };

  // Klavye: 1-4 kamera, Esc önce takibi bırakır sonra kapatır
  const keyRef = useRef(null);
  useEffect(() => { keyRef.current = { pickCam, follow, setFollow, onClose, n: cams.length }; });
  useEffect(() => {
    const h = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = keyRef.current;
      const n = Number(e.key);
      if (n >= 1 && n <= k.n) { e.preventDefault(); k.pickCam(n - 1); }
      else if (e.key === 'Escape') { e.preventDefault(); if (k.follow) k.setFollow(null); else k.onClose(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  /* ---------- Liste ---------- */
  const skew = room.skew ? room.skew() : 0;
  const people = [...room.people.values()].sort((a, b) => (a.t || 0) - (b.t || 0));
  const layout = eng?.layout;
  const where = (q) => (layout ? placeName(layout, q.x, q.z) : '');
  const totals = people.reduce((s, q) => ({ items: s.items + (q.s?.l?.length || 0), sum: s.sum + (q.s?.t || 0), carts: s.carts + (q.s?.l?.length ? 1 : 0) }), { items: 0, sum: 0, carts: 0 });
  const followed = follow ? room.people.get(follow) : null;
  const chatP = chatId ? room.people.get(chatId) : null;
  const chatRows = chatP?.c?.l || NO_LINES;
  const chatOpen = !!chatP?.c?.acik;
  // Konuşulan kişi çıkınca panel açık kalır ("çıktı" yazar); yeni satırda liste aşağı kayar
  useEffect(() => {
    const el = chatListRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chatRows, chatId]);
  const live = state === 'acik';
  const stateLabel = { acik: 'Canlı', baglaniyor: 'Bağlanıyor', kopuk: 'Bağlantı koptu', yetkisiz: 'Oturum yok', kapali: 'Kapalı' }[state] || 'Bağlanıyor';
  const dateText = `${two(now.getDate())}.${two(now.getMonth() + 1)}.${now.getFullYear()}`;
  const timeText = `${hhmm(now)}:${two(now.getSeconds())}`;
  const cur = dome || cams[cam];

  const logText = (e) => {
    const u = e.unit ? ` ${e.unit.toLocaleLowerCase('tr-TR')}` : '';
    switch (e.kind) {
      case 'in': return street ? 'çarşıya girdi' : 'mağazaya girdi';
      case 'out': return e.left ? `ayrıldı · sepetinde ${e.left} kalem, ${tl(e.sum)}` : 'ayrıldı';
      case 'say': return `“${e.text}”`;
      case 'add': return <>sepete ekledi: <b>{nameOf(e.pid)}</b> · {qtyText(e.qty)}{u}</>;
      case 'addMany': return `sepete ${e.n} ürün ekledi`;
      case 'rm': return e.all ? <>sepetini boşalttı (<b>{nameOf(e.pid)}</b>)</> : <>sepetten çıkardı: <b>{nameOf(e.pid)}</b> · {qtyText(e.qty)}{u}</>;
      case 'rmMany': return e.all ? `sepetini boşalttı (${e.n} ürün)` : `sepetten ${e.n} ürün çıkardı`;
      case 'order': return <>sipariş gönderdi · <b>{tl(e.sum)}</b>{e.n ? `, ${e.n} kalem` : ''}</>;
      case 'staff': return <>· Görevli{e.staff ? ` ${e.staff}` : ''}: {e.text ? `“${e.text}”` : ''}{e.pid != null && <>{e.text ? ' · ' : ''}Öneri: <b>{nameOf(e.pid)}</b></>}</>;
      case 'reply': return <>görevliye: “{e.text}”</>;
      case 'chatEnd': return e.by === 'm' ? 'görevliyle sohbeti bitirdi' : 'ile sohbet bitti';
      default: return '';
    }
  };

  const emptyMsg = !canliOn
    ? { t: street ? 'Canlı Çarşı kapalı' : 'Canlı Mağaza kapalı', d: `Müşteriler Pano'ya düşmez. 3D Mağaza ayarlarında Sahne Öğeleri'nden “${street ? 'Canlı Çarşı' : 'Canlı Mağaza'}” anahtarını açın.` }
    : state === 'yetkisiz'
      ? { t: 'Oturum bulunamadı', d: 'Yönetici oturumunuzun süresi dolmuş olabilir. Sayfayı yenileyip yeniden giriş yapın.' }
      : !config.acik
        ? { t: '3D Mağaza müşterilere kapalı', d: 'Müşteriler mağazaya giremediği için kimse görünmez. 3D Mağaza ayarlarından Müşteri Erişimi\'ni açın.' }
        : { t: street ? 'Çarşı şu an boş' : 'Mağaza şu an boş', d: `Bir müşteri 3D ${street ? 'Çarşı' : 'Mağaza'}'ya girdiğinde burada görünür; kameralarda da onu görürsünüz.` };

  return createPortal(
    <div className={`cpn${mobile ? ' is-mobile' : ''}`} role="dialog" aria-modal="true" aria-label="Canlı Pano">
      <header className="cpn-top">
        <button type="button" className="cpn-back" onClick={onClose} aria-label="Ayarlara dön"><I.back size={18} /><span>Ayarlar</span></button>
        <div className="cpn-title">
          <b>Canlı Pano</b>
          <span className={`cpn-state is-${state}`} role="status"><i />{stateLabel}</span>
        </div>
        <dl className="cpn-stats" aria-label="Özet">
          <div><dt>{street ? 'Çarşıda' : 'Mağazada'}</dt><dd>{people.length} <small>kişi</small></dd></div>
          <div><dt>Dolu sepet</dt><dd>{totals.carts}</dd></div>
          <div className="is-sum"><dt>Sepetlerde</dt><dd>{tl(totals.sum)}</dd></div>
        </dl>
        {state === 'kopuk' && <button type="button" className="cpn-retry" onClick={() => connRef.current?.retry()}><I.refresh size={15} />Yeniden bağlan</button>}
      </header>

      <div className="cpn-body">
        <section className="cpn-wall" aria-label="Kameralar">
          <div className="cpn-stage">
            <Store3D
              watchRoom={room} onEngine={setEng} config={config}
              products={store.products} kids={store.kids} catById={store.catById} ozelFiyatlar={NO_CART} listOn={false} pricing={store.pricing}
              cart={NO_CART} cartLines={NO_LINES} cartSum={NO_SUM} cartCount={0} onQty={noop}
              onOpenCart={noop} onOpenProduct={noop} onClose={noop}
              siteName={store.siteName} logo={store.logo} reduced={store.reduced}
            />
            <div className="cpn-grid">
              <div className="cpn-main" ref={mainRef} onPointerMove={onMainMove} onPointerLeave={() => eng?.peers?.hover(null)} onClick={onMainClick}>
                <span className="cpn-frame" aria-hidden="true" />
                <div className="cpn-osd is-tl">
                  <span className={`cpn-rec${live ? ' is-on' : ''}`}><i />{live ? 'CANLI' : stateLabel.toLocaleUpperCase('tr-TR')}</span>
                  {cur && <b>{camNo(cur.n)}</b>}
                  {cur && <span>{cur.label.toLocaleUpperCase('tr-TR')}</span>}
                </div>
                <div className="cpn-osd is-tr" aria-hidden="true"><span>{dateText}</span><b>{timeText}</b></div>
                {followed ? (
                  <div className="cpn-follow">
                    <i style={{ background: renkOf(followed.g) }} />
                    <span>TAKİP</span><b>{followed.ad}</b>
                    <button type="button" onClick={(e) => { e.stopPropagation(); setFollow(null); }}>Bırak{!mobile && <kbd>Esc</kbd>}</button>
                  </div>
                ) : people.length > 0 && <p className="cpn-hint">{mobile ? 'Takip için birine dokunun' : 'Takip etmek için birine tıklayın · 1–4 kamera değiştirir'}</p>}
              </div>
              {!mobile && (
                <div className="cpn-thumbs" role="radiogroup" aria-label="Kamera seç">
                  {cams.map((c, i) => (
                    <button key={c.n} type="button" role="radio" aria-checked={cam === i && !dome} ref={el => { thumbRefs.current[i] = el; }} className={`cpn-thumb${cam === i && !dome ? ' is-on' : ''}`} onClick={() => pickCam(i)}>
                      <span className="cpn-thumb-osd"><b>{camNo(c.n)}</b>{c.label}</span>
                      <kbd>{c.n}</kbd>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          {mobile && cams.length > 0 && (
            <div className="cpn-chips" role="radiogroup" aria-label="Kamera seç">
              {cams.map((c, i) => (
                <button key={c.n} type="button" role="radio" aria-checked={cam === i && !dome} className={cam === i && !dome ? 'is-on' : ''} onClick={() => pickCam(i)}>
                  <b>{c.n}</b>{c.label}
                </button>
              ))}
            </div>
          )}
        </section>

        <aside className="cpn-side">
          {chatId ? (
            <section className="cpn-sec is-chat" aria-label="Görevli olarak konuş">
              <header className="cpn-chat-head">
                <button type="button" className="cpn-chat-back" onClick={() => setChatId(null)} aria-label={street ? 'Çarşıdakilere dön' : 'Mağazadakilere dön'}><I.back size={16} /></button>
                <i className="cpn-dot" style={{ '--c': chatP ? renkOf(chatP.g) : 'var(--pn-mute-2)' }} />
                <span className="cpn-chat-who">
                  <b>{chatP?.ad || 'Müşteri'}</b>
                  <small>{chatP ? `${where(chatP)}${chatP.s?.l?.length ? ` · sepette ${tl(chatP.s.t)}` : ''}` : (street ? 'Çarşıdan çıktı' : 'Mağazadan çıktı')}</small>
                </span>
                {chatOpen && <button type="button" className="cpn-chat-end" onClick={() => talk({ son: true })}>Bitir</button>}
              </header>
              <ol className="cpn-chat-list" ref={chatListRef}>
                {chatRows.length === 0 && (
                  <li className="cpn-chat-intro">
                    <b>Görevli olarak yazın</b>
                    <p>Yazdığınız, müşterinin mağazasında yanına gelen görevlinin ağzından çıkar. Cevabı burada görürsünüz.</p>
                  </li>
                )}
                {chatRows.map((r, i) => {
                  const p = r.u != null ? names.get(r.u) : null;
                  return (
                    <li key={`${r.t}-${i}`} className={r.k === 'g' ? 'is-me' : ''}>
                      {r.m && <p>{r.m}</p>}
                      {r.u != null && (
                        <span className="cpn-chat-prod">
                          <span className="cpn-cart-img">{p?.image ? <img src={p.image} alt="" loading="lazy" /> : <I.box size={15} />}</span>
                          <b>{p?.name || `Ürün #${r.u}`}</b>
                        </span>
                      )}
                      <time>{hhmm(new Date(r.t - skew))}</time>
                    </li>
                  );
                })}
                {chatP && chatP.c && !chatOpen && <li className="cpn-chat-note">Sohbet bitti. Yeniden yazarsanız görevli yine yanına gider.</li>}
              </ol>
              {chatP ? (
                <div className="cpn-chat-compose">
                  <div className="cpn-chat-quick">
                    {TALK_QUICK.map(t => <button key={t.label} type="button" onClick={() => talk({ m: t.m })} title={t.m}>{t.label}</button>)}
                    <button type="button" className={prodQ != null ? 'is-on' : ''} onClick={() => setProdQ(prodQ == null ? '' : null)} aria-expanded={prodQ != null}><I.box size={14} />Ürün öner</button>
                  </div>
                  {prodQ != null && (
                    <div className="cpn-chat-prods">
                      <input autoFocus value={prodQ} onChange={(e) => setProdQ(e.target.value)} placeholder="Ürün adı yazın" aria-label="Önerilecek ürünü ara" />
                      {prodHits.length > 0 && (
                        <ul>
                          {prodHits.map(([pid, p]) => (
                            <li key={pid}>
                              <button type="button" onClick={() => talk({ u: pid, m: draft.trim() || null })}>
                                <span className="cpn-cart-img">{p.image ? <img src={p.image} alt="" loading="lazy" /> : <I.box size={15} />}</span>
                                <span>{p.name}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {prodQ.trim() && !prodHits.length && <p>Bu adla ürün yok.</p>}
                    </div>
                  )}
                  <form className="cpn-chat-form" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) talk({ m: draft }); }}>
                    <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={SOHBET_YAZI_MAX} placeholder="Görevli olarak yazın" aria-label="Görevli olarak mesaj" />
                    <button type="submit" disabled={!draft.trim()} aria-label="Gönder"><Ico.send size={16} /></button>
                  </form>
                  {chatErr && <p className="cpn-chat-err" role="alert">{chatErr}</p>}
                </div>
              ) : <p className="cpn-chat-gone">Müşteri {street ? 'çarşıdan' : 'mağazadan'} çıktığı için mesaj gönderilemez.</p>}
            </section>
          ) : (
          <section className="cpn-sec">
            <h2>{street ? 'Çarşıdakiler' : 'Mağazadakiler'}<em>{people.length}</em></h2>
            {people.length ? (
              <ul className="cpn-people">
                {people.map(q => {
                  const lines = q.s?.l || [];
                  const isOpen = open === q.id;
                  const isFollow = follow === q.id;
                  return (
                    <li key={q.id} className={`cpn-p${isOpen ? ' is-open' : ''}${isFollow ? ' is-follow' : ''}`} style={{ '--c': renkOf(q.g) }}>
                      <div className="cpn-p-head">
                        <button type="button" className="cpn-p-hit" onClick={() => setOpen(isOpen ? null : q.id)} aria-expanded={isOpen}>
                          <i className="cpn-dot" />
                          <span className="cpn-p-txt">
                            <b>{q.ad}</b>
                            <small>{where(q)}{q.t ? ` · ${since(now.getTime() + skew - q.t)}` : ''}</small>
                          </span>
                          <span className="cpn-p-cart">
                            {lines.length ? <><b>{tl(q.s.t)}</b><small>{lines.length} kalem</small></> : <small>Sepet boş</small>}
                          </span>
                        </button>
                        <button type="button" className={`cpn-p-cam${isFollow ? ' is-on' : ''}`} onClick={() => setFollow(isFollow ? null : q.id)} aria-pressed={isFollow} title={isFollow ? 'Takibi bırak' : 'Kamerayla takip et'}>
                          <I.eye size={17} /><span>{isFollow ? 'Takipte' : 'Takip'}</span>
                        </button>
                        <button type="button" className={`cpn-p-cam is-talk${q.c?.acik ? ' is-live' : ''}`} onClick={() => openChat(q.id)} title="Görevli olarak konuş" aria-label={`Konuş: ${q.ad}${unread[q.id] ? `, ${unread[q.id]} yeni mesaj` : ''}`}>
                          <I.msg size={16} /><span>Konuş</span>
                          {unread[q.id] > 0 && <em>{unread[q.id]}</em>}
                        </button>
                      </div>
                      {isOpen && (
                        <div className="cpn-cart">
                          {lines.length ? (
                            <ul>
                              {lines.map(l => {
                                const p = names.get(l[0]);
                                return (
                                  <li key={`${l[0]}|${l[2]}`}>
                                    <span className="cpn-cart-img">{p?.image ? <img src={p.image} alt="" loading="lazy" /> : <I.box size={16} />}</span>
                                    <span className="cpn-cart-name">{p?.name || `Ürün #${l[0]}`}</span>
                                    <span className="cpn-cart-q">{qtyText(l[1])} {l[2]}</span>
                                    <b>{tl(l[3])}</b>
                                  </li>
                                );
                              })}
                            </ul>
                          ) : <p className="cpn-cart-empty">Sepetinde henüz ürün yok.</p>}
                          {lines.length > 0 && <div className="cpn-cart-sum"><span>Toplam <small>KDV dahil</small></span><b>{tl(q.s.t)}</b></div>}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="cpn-empty">
                <span className="cpn-empty-ico"><I.users size={22} /></span>
                <b>{emptyMsg.t}</b>
                <p>{emptyMsg.d}</p>
              </div>
            )}
          </section>
          )}

          <section className="cpn-sec is-log">
            <h2>Olaylar{log.length > 0 && <em>{log.length}</em>}</h2>
            {log.length ? (
              <ol className="cpn-log" aria-live="polite">
                {log.map(e => (
                  <li key={e.id} className={`is-${e.kind}`}>
                    <time>{hhmm(new Date(e.at))}</time>
                    <i style={{ background: renkOf(e.g) }} />
                    <p><b>{e.ad}</b> {logText(e)}</p>
                  </li>
                ))}
              </ol>
            ) : <p className="cpn-log-empty">Pano açıkken olanlar burada akar: girenler, sepete eklenenler, gönderilen siparişler.</p>}
          </section>
        </aside>
      </div>
    </div>,
    document.body,
  );
}
