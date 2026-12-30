import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useData } from '../context/DataContext';
import { useIsMobile } from './products/hooks';
import useOrders from './orders/useOrders';
import Pulse from './orders/Pulse';
import OrderRow from './orders/OrderRow';
import Receipt, { Paper } from './orders/Receipt';
import HelpSheet from './orders/HelpSheet';
import { I } from './orders/icons';
import { ago, dayKey, groupByDay, money, nf, norm, shortDay, timeOf } from './orders/helpers';
import './orders/orders.css';

const RANGES = [['today', 'Bugün'], ['7', '7 Gün'], ['30', '30 Gün'], ['all', 'Tümü']];
const RANGE_LABEL = { today: 'Bugün', 7: 'Son 7 Gün', 30: 'Son 30 Gün', all: 'Tüm Zamanlar' };

function inRange(o, range) {
  if (range === 'all') return true;
  const t = new Date();
  const days = range === 'today' ? 0 : Number(range) - 1;
  const from = new Date(t.getFullYear(), t.getMonth(), t.getDate() - days).getTime();
  return new Date(o.tarih).getTime() >= from;
}

export default function Orders({ initialOrderId = null } = {}) {
  const { products, siteSettings } = useData();
  const { orders, state, message, busy, loadedAt, fresh, arrived, clearArrived, refresh, markRead, isNew, wasNew } = useOrders();
  const wide = !useIsMobile(1079);

  const [range, setRange] = useState(initialOrderId ? 'all' : '30');
  const [day, setDay] = useState(null);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(initialOrderId);
  const [printTick, setPrintTick] = useState(0);
  const searchRef = useRef(null);
  const listRef = useRef(null);

  const imgMap = useMemo(() => new Map(products.map((p) => [p.id, p.image])), [products]);
  const imgOf = useCallback((id) => { const s = imgMap.get(id); return s && String(s).trim() ? s : ''; }, [imgMap]);
  const siteName = siteSettings?.site_adi || '';
  const logo = siteSettings?.logo || '';

  // Dönem → (isteğe bağlı) tek gün → arama
  const rangeOrders = useMemo(() => orders.filter((o) => inRange(o, range)), [orders, range]);
  const scoped = useMemo(() => (day ? orders.filter((o) => dayKey(o.tarih) === day) : rangeOrders), [orders, rangeOrders, day]);
  const list = useMemo(() => {
    const s = norm(q).trim();
    if (!s) return scoped;
    const digits = s.replace(/\D/g, '');
    return scoped.filter((o) => {
      if (norm(o.musteri?.ad).includes(s) || o.no.includes(s.replace(/^#/, ''))) return true;
      if (digits.length >= 3 && String(o.musteri?.telefon || '').replace(/\D/g, '').includes(digits)) return true;
      return o.kalemler.some((k) => norm(k.ad).includes(s) || norm(k.stokKodu).includes(s));
    });
  }, [scoped, q]);
  const groups = useMemo(() => groupByDay(list), [list]);

  const picked = sel != null ? list.find((o) => o.id === sel) : null;
  const current = wide ? (picked || list[0] || null) : picked;

  // Açık sipariş "okundu" olur (yeni noktası söner)
  useEffect(() => { if (current) markRead(current.id); }, [current, markRead]);

  // Klavye: / ara, ↑↓ (ya da j/k) siparişler arasında gez
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || e.target.isContentEditable;
      if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey) { e.preventDefault(); searchRef.current?.focus(); return; }
      if (e.key === 'Escape' && !wide) { setSel(null); return; }
      if (typing || !wide || !list.length) return;
      const dir = e.key === 'ArrowDown' || e.key === 'j' ? 1 : e.key === 'ArrowUp' || e.key === 'k' ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      const i = Math.max(0, list.findIndex((o) => o.id === current?.id));
      const nx = list[Math.min(list.length - 1, Math.max(0, i + dir))];
      setSel(nx.id);
      listRef.current?.querySelector(`[data-oid="${nx.id}"]`)?.scrollIntoView({ block: 'nearest' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [wide, list, current]);

  // Yazdır: yalnızca fiş basılır (portal + body sınıfı); afterprint gelmezse focus yedeği kilidi açar
  const print = () => setPrintTick((n) => n + 1);
  useEffect(() => {
    if (printTick === 0) return undefined;
    document.body.classList.add('or-printing');
    let closed = false;
    const done = () => {
      if (closed) return;
      closed = true;
      document.body.classList.remove('or-printing');
      setPrintTick(0);
    };
    window.addEventListener('afterprint', done, { once: true });
    let focusAttached = false;
    const t = setTimeout(() => {
      window.print();
      focusAttached = true;
      window.addEventListener('focus', done, { once: true });
    }, 80);
    return () => {
      clearTimeout(t);
      window.removeEventListener('afterprint', done);
      if (focusAttached) window.removeEventListener('focus', done);
      document.body.classList.remove('or-printing');
    };
  }, [printTick]);

  const hasMobileSheet = !wide && !!current;
  useEffect(() => {
    if (!hasMobileSheet) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [hasMobileSheet]);

  const jumpToNew = () => {
    clearArrived();
    setDay(null);
    setQ('');
    setRange('all');
    if (orders[0]) setSel(orders[0].id);
    listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const total = orders.length;
  const rangeLabel = day ? shortDay(day.replace(/-/g, '/')) : RANGE_LABEL[range];
  const filtering = !!q.trim() || !!day;
  const clearAll = () => { setQ(''); setDay(null); setRange('all'); };

  const sub = state !== 'ok'
    ? ' '
    : total === 0 ? 'Henüz sipariş gelmedi' : <>{total} sipariş <i>·</i> son sipariş {ago(orders[0].tarih)}</>;

  const body = (() => {
    if (state === 'loading') {
      return <div className="or-skel" aria-busy="true">{[0, 1, 2, 3].map((i) => <span key={i} style={{ '--i': i }} />)}</div>;
    }
    if (state !== 'ok') {
      return (
        <div className="or-empty is-error">
          <span className="or-empty-ico"><I.alert size={30} /></span>
          <h2>{state === 'nosession' ? 'Oturum Yenilenmeli' : state === 'forbidden' ? 'Yetki Yok' : 'Siparişler Getirilemedi'}</h2>
          <p>{message}</p>
          {state === 'error' && <button type="button" className="or-btn is-main" onClick={refresh}><I.refresh size={17} />Tekrar Dene</button>}
        </div>
      );
    }
    if (total === 0) {
      return (
        <div className="or-empty">
          <span className="or-empty-ico is-float"><I.inbox size={34} /><i /><i /><i /></span>
          <h2>Henüz Sipariş Yok</h2>
          <p>Müşteriler sepetlerini gönderdiğinde siparişler burada fiş fiş birikir. Yeni bir sipariş geldiğinde menüde küçük bir rozet çıkar.</p>
        </div>
      );
    }
    return (
      <div className="or-body">
        <div className="or-left">
          <Pulse orders={orders} rangeOrders={scoped} rangeLabel={rangeLabel} day={day} onDay={setDay} />
          <div className="or-list" ref={listRef}>
          {arrived > 0 && (
            <button type="button" className="or-arrived" onClick={jumpToNew}><I.up size={15} />{arrived} yeni sipariş geldi</button>
          )}
          {list.length === 0 ? (
            <div className="or-empty is-small">
              <span className="or-empty-ico"><I.search size={26} /></span>
              <h2>Eşleşen Sipariş Yok</h2>
              <p>Aramayı ya da tarih süzgecini değiştirmeyi dene.</p>
              {filtering || range !== 'all' ? <button type="button" className="or-btn" onClick={clearAll}>Hepsini Göster</button> : null}
            </div>
          ) : groups.map((g) => (
            <section key={g.key} className="or-day">
              <header className="or-day-head">
                <h2>{g.label}</h2>
                <span>{g.items.length} sipariş <i>·</i> {money(g.total)}</span>
              </header>
              <div className="or-rows">
                {g.items.map((o, i) => (
                  <OrderRow key={o.id} o={o} index={i} on={current?.id === o.id} isNew={isNew(o)} flash={fresh.includes(o.id)} imgOf={imgOf} onPick={setSel} />
                ))}
              </div>
            </section>
          ))}
          </div>
        </div>

        {wide && current && (
          <aside className="or-pane" aria-label="Sipariş fişi">
            <Receipt o={current} siteName={siteName} logo={logo} imgOf={imgOf} isNew={wasNew(current)} onPrint={print} />
          </aside>
        )}
      </div>
    );
  })();

  return (
    <div className="or-root">
      <header className="or-head">
        <div className="or-title">
          <h1>Siparişler</h1>
          <p>{sub}</p>
        </div>
        <div className="or-head-act">
          <span className="or-live" title="Sayfa her 30 saniyede kendini yeniler">
            <i className={busy ? 'is-busy' : ''} />{loadedAt ? `Güncel ${timeOf(loadedAt)}` : 'Bağlanıyor…'}
          </span>
          <button type="button" className={`or-roundbtn${busy ? ' is-busy' : ''}`} onClick={refresh} aria-label="Yenile" title="Şimdi yenile"><I.refresh size={19} /></button>
          <HelpSheet isMobile={!wide} />
        </div>
      </header>

      {state === 'ok' && total > 0 && (
        <div className="or-filter">
          <label className="or-search bx-search-notch">
            <span className="bx-fl-lbl">Ara</span>
            <I.search size={19} />
            <input ref={searchRef} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Müşteri, sipariş no, telefon, ürün veya stok kodu ara" aria-label="Sipariş ara" autoComplete="off" />
            {q ? <button type="button" className="or-clear" onClick={() => { setQ(''); searchRef.current?.focus(); }} aria-label="Aramayı temizle"><I.x size={15} /></button> : <kbd>/</kbd>}
          </label>
          <div className="or-seg" role="tablist" aria-label="Dönem">
            {RANGES.map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={range === k && !day} className={range === k && !day ? 'is-on' : ''} onClick={() => { setRange(k); setDay(null); }}>{label}</button>
            ))}
          </div>
        </div>
      )}

      {body}

      {/* Telefon / dar ekran: fiş alttan sayfa olarak açılır */}
      {!wide && current && createPortal(
        <div className="adm-layer or-layer" role="dialog" aria-modal="true" aria-label={`Sipariş ${current.no}`}>
          <div className="adm-scrim" onClick={() => setSel(null)} />
          <div className="adm-sheet or-sheet">
            <span className="adm-grip" />
            <div className="adm-sheet-head">
              <div><h2>Sipariş #{current.no}</h2><p>{current.musteri?.ad || 'Silinmiş müşteri'} · {nf(current.kalemler.length, 0)} kalem</p></div>
              <button type="button" className="adm-x" onClick={() => setSel(null)} aria-label="Kapat"><I.x size={18} /></button>
            </div>
            <div className="adm-sheet-body or-sheet-body">
              <Receipt o={current} siteName={siteName} logo={logo} imgOf={imgOf} isNew={wasNew(current)} onPrint={print} />
            </div>
          </div>
        </div>,
        document.body
      )}

      {printTick > 0 && current && createPortal(
        <div className="or-print-root"><Paper o={current} siteName={siteName} logo={logo} imgOf={imgOf} isNew={false} /></div>,
        document.body
      )}
    </div>
  );
}
