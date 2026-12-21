import { useCallback, useEffect, useRef, useState } from 'react';

/* Siparişleri çeker, 30 sn'de bir sessizce yeniler; yeni gelenleri ve "görülmemiş" olanları takip eder. */
const SEEN_KEY = 'bx-orders-seen';
const POLL_MS = 30000;

export const readSeen = () => { try { const v = localStorage.getItem(SEEN_KEY); return v == null ? null : parseInt(v, 10) || 0; } catch { return null; } };
export const writeSeen = (id) => {
  try { localStorage.setItem(SEEN_KEY, String(id)); } catch { /* depolama kapalı */ }
  window.dispatchEvent(new CustomEvent('bx-orders-seen', { detail: id }));
};

export default function useOrders() {
  const [orders, setOrders] = useState([]);
  const [state, setState] = useState('loading'); // loading | ok | error | nosession | forbidden
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadedAt, setLoadedAt] = useState(null);
  const [fresh, setFresh] = useState([]);        // bu oturumda yeni gelen siparişlerin numaraları (parlama için)
  const [arrived, setArrived] = useState(0);     // "↑ 2 yeni sipariş" etiketi
  const [read, setRead] = useState(() => new Set());
  // Sayfa açıldığı andaki "son görülen" numara: bundan büyükler "yeni" sayılır
  const [seenAtOpen] = useState(() => readSeen());
  const maxRef = useRef(0);
  const firstRef = useRef(true);

  const load = useCallback(async (silent = false) => {
    if (!silent) setBusy(true);
    try {
      const r = await fetch('/api/siparisler?limit=500');
      if (r.status === 401) { setState('nosession'); setMessage('Oturum yenilenmeli: çıkış yapıp tekrar giriş yapın.'); return; }
      if (r.status === 403) { setState('forbidden'); setMessage('Siparişleri görme yetkiniz yok.'); return; }
      if (!r.ok) throw new Error('http');
      const list = await r.json();
      if (!Array.isArray(list)) throw new Error('shape');
      const top = list.reduce((m, o) => Math.max(m, o.id), 0);
      if (!firstRef.current && top > maxRef.current) {
        const ids = list.filter((o) => o.id > maxRef.current).map((o) => o.id);
        setFresh((f) => [...f, ...ids]);
        setArrived((n) => n + ids.length);
      }
      firstRef.current = false;
      maxRef.current = Math.max(maxRef.current, top);
      setOrders(list);
      setState('ok');
      setLoadedAt(new Date());
    } catch {
      if (!silent || firstRef.current) { setState('error'); setMessage('Siparişler getirilemedi. Bağlantıyı kontrol edip tekrar deneyin.'); }
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ilk yükleme
    load(false);
    const t = setInterval(() => { if (!document.hidden) load(true); }, POLL_MS);
    const onVis = () => { if (!document.hidden) load(true); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); };
  }, [load]);

  // Sayfadan çıkarken en son numarayı "görüldü" say → menü rozeti söner
  useEffect(() => () => { if (maxRef.current > 0) writeSeen(maxRef.current); }, []);

  const markRead = useCallback((id) => setRead((s) => (s.has(id) ? s : new Set(s).add(id))), []);
  const isNew = useCallback((o) => seenAtOpen != null && o.id > seenAtOpen && !read.has(o.id), [seenAtOpen, read]);
  const wasNew = useCallback((o) => seenAtOpen != null && o.id > seenAtOpen, [seenAtOpen]);

  return { orders, state, message, busy, loadedAt, fresh, arrived, clearArrived: () => setArrived(0), refresh: () => load(false), markRead, isNew, wasNew };
}

/** Menü rozeti: sayfa dışındayken kaç yeni sipariş var (yetkisi yoksa sessizce 0) */
export function useOrderBadge(enabled, active) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    let stop = false;
    let timer = 0;
    const tick = async () => {
      if (stop || document.hidden) return;
      const seen = readSeen();
      try {
        const r = await fetch(`/api/siparisler/yeni?after=${seen ?? 0}`);
        if (r.status === 401 || r.status === 403) { stop = true; return; }
        if (!r.ok) return;
        const d = await r.json();
        if (seen == null) { writeSeen(d.son); setCount(0); } // ilk kez: geçmiş siparişler "yeni" sayılmaz
        else setCount(d.yeni || 0);
      } catch { /* ağ yok: sonra tekrar */ }
    };
    tick();
    timer = setInterval(tick, 45000);
    const onSeen = () => setCount(0);
    window.addEventListener('bx-orders-seen', onSeen);
    return () => { stop = true; clearInterval(timer); window.removeEventListener('bx-orders-seen', onSeen); };
  }, [enabled]);
  return active === 'orders' ? 0 : count;
}
