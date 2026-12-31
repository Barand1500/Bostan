import { useCallback, useEffect, useMemo, useState } from 'react';
import { useData } from '../context/DataContext';
import { parseMagaza3d } from '../utils/magaza3d';
import { ago, money, nf, short, shortDay } from './orders/helpers';
import { I as OI } from './orders/icons';
import { A } from '../components/admin/icons';
import './dashboard/dashboard.css';

const THRESH_KEY = 'bostan_dash_stock_thresh';
const THRESH_OPTS = [5, 10, 20];

const MODUL_LABELS = {
  urun: 'Ürün',
  fiyat: 'Fiyat',
  siparis: 'Sipariş',
  stok: 'Stok',
  musteri: 'Müşteri',
  ayar: 'Ayar',
  personel: 'Personel',
  kategori: 'Kategori',
  marka: 'Marka',
};

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Günaydın';
  if (h < 18) return 'İyi günler';
  return 'İyi akşamlar';
}

function pctDelta(cur, prev) {
  const c = Number(cur) || 0;
  const p = Number(prev) || 0;
  if (p <= 0) return c > 0 ? { dir: 'up', text: 'Yeni' } : { dir: 'flat', text: '—' };
  const pct = Math.round(((c - p) / p) * 100);
  if (pct > 0) return { dir: 'up', text: `+%${pct}` };
  if (pct < 0) return { dir: 'down', text: `%${pct}` };
  return { dir: 'flat', text: '%0' };
}

function todayLong() {
  return new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function fmtQtyNum(n) {
  return Number(n).toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 3 });
}

export default function Dashboard({ session, onNavigate }) {
  const { products, customers, siteSettings, updateProduct } = useData();
  const isAdmin = session?.role === 'admin';
  const allowed = useMemo(() => new Set(session?.allowedPages || []), [session?.allowedPages]);

  const canOrders = isAdmin || allowed.has('orders');
  const canProducts = isAdmin || allowed.has('products');
  const canCustomers = isAdmin || allowed.has('customers');
  const canLogs = isAdmin;

  const m3d = useMemo(() => parseMagaza3d(siteSettings?.magaza3d_ayarlari), [siteSettings?.magaza3d_ayarlari]);

  const [period, setPeriod] = useState('month'); // month | 30d | all
  const [chartMode, setChartMode] = useState('total'); // total | count
  const [rankTab, setRankTab] = useState('customers'); // customers | products
  const [stockTab, setStockTab] = useState('critical'); // critical | out
  const [thresh, setThresh] = useState(() => {
    const saved = parseInt(localStorage.getItem(THRESH_KEY), 10);
    return THRESH_OPTS.includes(saved) ? saved : 5;
  });

  const [data, setData] = useState(null);
  const [liveStore, setLiveStore] = useState(null); // { visitors, names } — SSE ile anlık
  const [rates, setRates] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [editStock, setEditStock] = useState(null); // { id, val }
  const [editPrice, setEditPrice] = useState(null); // { id, val }
  const [savingStock, setSavingStock] = useState(false);
  const [toast, setToast] = useState('');

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 2800);
  }, []);

  const fetchDashboard = useCallback(async (p) => {
    try {
      const r = await fetch(`/api/dashboard?period=${encodeURIComponent(p)}`, { credentials: 'include' });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErr(r.status === 404
          ? 'Özet servisi henüz yüklenmemiş. Backend sunucusunu yeniden başlatın.'
          : (body.error || 'Özet verileri alınamadı.'));
      } else {
        setData(body);
        setErr('');
      }
    } catch {
      setErr('Sunucuya ulaşılamadı.');
    }
  }, []);

  const handleRefresh = useCallback(async () => {
    setBusy(true);
    try {
      await fetchDashboard(period);
    } finally {
      setBusy(false);
    }
  }, [fetchDashboard, period]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        const r = await fetch(`/api/dashboard?period=${encodeURIComponent(period)}`, { credentials: 'include' });
        const body = await r.json().catch(() => ({}));
        if (!active) return;
        if (!r.ok) {
          setErr(r.status === 404
            ? 'Özet servisi henüz yüklenmemiş. Backend sunucusunu yeniden başlatın.'
            : (body.error || 'Özet verileri alınamadı.'));
        } else { setData(body); setErr(''); }
      } catch {
        if (active) setErr('Sunucuya ulaşılamadı.');
      }
    };
    run();
    const t = setInterval(run, 60000);
    return () => { active = false; clearInterval(t); };
  }, [period]);

  useEffect(() => {
    if (!m3d.acik) return undefined;
    const es = new EventSource('/api/dashboard/canli-magaza', { withCredentials: true });
    es.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(ev.data);
        if (parsed && typeof parsed.visitors === 'number') setLiveStore(parsed);
      } catch { /* */ }
    };
    return () => es.close();
  }, [m3d.acik]);

  useEffect(() => {
    fetch('/api/para-birimleri')
      .then((r) => (r.ok ? r.json() : []))
      .then((arr) => {
        if (Array.isArray(arr)) setRates(arr.filter((x) => x.kisa_ad && x.kisa_ad !== 'TRY'));
      })
      .catch(() => {});
  }, []);

  const changeThresh = (n) => {
    setThresh(n);
    try { localStorage.setItem(THRESH_KEY, String(n)); } catch { /* */ }
  };

  // Stok ve katalog özetleri (DataContext'ten anlık — stok/fiyat güncellenince hemen yenilenir)
  const stockStats = useMemo(() => {
    if (!canProducts) return null;
    const out = [];
    const critical = [];
    const zeroPrice = [];
    for (const p of products) {
      const hasQty = p.stokMiktari != null && Number.isFinite(p.stokMiktari);
      if (!p.inStock || (hasQty && p.stokMiktari <= 0)) {
        out.push(p);
      } else if (hasQty && p.stokMiktari > 0 && p.stokMiktari <= thresh) {
        critical.push(p);
      }
      if (!(p.price > 0)) zeroPrice.push(p);
    }
    critical.sort((a, b) => (a.stokMiktari ?? 0) - (b.stokMiktari ?? 0));
    out.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr'));
    zeroPrice.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr'));
    return { total: products.length, out, critical, zeroPrice };
  }, [products, thresh, canProducts]);

  const saveQuickPrice = async (p) => {
    if (!editPrice || editPrice.id !== p.id) return;
    const num = parseFloat(String(editPrice.val).replace(',', '.'));
    if (!Number.isFinite(num) || num <= 0) {
      showToast('Geçerli bir pozitif fiyat girin.');
      return;
    }
    setSavingStock(true);
    try {
      await updateProduct(p.id, { price: num });
      setEditPrice(null);
      showToast(`${p.name}: fiyat ${money(num)} olarak güncellendi.`);
    } catch {
      showToast('Fiyat güncellenemedi.');
    } finally {
      setSavingStock(false);
    }
  };

  const saveQuickStock = async (p) => {
    if (!editStock || editStock.id !== p.id) return;
    const num = parseFloat(String(editStock.val).replace(',', '.'));
    if (!Number.isFinite(num) || num < 0) {
      showToast('Geçerli bir stok miktarı girin.');
      return;
    }
    setSavingStock(true);
    try {
      await updateProduct(p.id, { stokMiktari: num, inStock: num > 0 });
      setEditStock(null);
      showToast(`${p.name}: stok ${num} olarak güncellendi.`);
    } catch {
      showToast('Stok güncellenemedi.');
    } finally {
      setSavingStock(false);
    }
  };

  const ord = canOrders ? data?.orders : null;
  const daily = ord?.daily || [];
  const dailyMax = Math.max(1, ...daily.map((d) => (chartMode === 'total' ? d.total : d.count)));
  const todayDelta = ord ? pctDelta(ord.today.total, ord.yesterday.total) : null;
  const monthDelta = ord ? pctDelta(ord.thisMonth.total, ord.lastMonth.total) : null;
  const avgBasket = ord && ord.thisMonth.count > 0 ? ord.thisMonth.total / ord.thisMonth.count : 0;

  const rankItems = useMemo(() => {
    if (!ord) return [];
    return rankTab === 'customers' ? (ord.topCustomers || []) : (ord.topProducts || []);
  }, [ord, rankTab]);
  const rankMax = Math.max(1, ...rankItems.map((x) => x.total || 0));

  const stockList = stockTab === 'critical'
    ? (stockStats?.critical || [])
    : stockTab === 'out'
      ? (stockStats?.out || [])
      : (stockStats?.zeroPrice || []);
  const firstName = (session?.contact || session?.username || '').trim().split(/\s+/)[0];
  const hasAnySection = canOrders || canProducts || canCustomers || canLogs;

  return (
    <div className="db-root">
      <header className="db-head">
        <div className="db-title">
          <h1>{greeting()}{firstName ? `, ${firstName}` : ''}</h1>
          <p>{todayLong()}</p>
        </div>

        <div className="db-head-act">
          {m3d.acik && (() => {
            const liveCount = liveStore?.visitors ?? data?.liveStore?.visitors ?? 0;
            const liveNames = liveStore?.names || [];
            const liveTitle = liveNames.length > 0
              ? `Şu an 3D Mağazada: ${liveNames.join(', ')}`
              : '3D Mağazada şu an gezen müşteri sayısı (anlık)';
            return (
              <span className={`db-pill${liveCount > 0 ? ' is-live' : ''}`} title={liveTitle}>
                <i className={`db-dot${liveCount > 0 ? '' : ' is-idle'}`} />
                <small>3D Mağaza</small>
                <b>{liveCount} canlı</b>
              </span>
            );
          })()}
          {rates.slice(0, 2).map((pb) => (
            <span key={pb.id} className="db-pill" title={`${pb.ad} kuru`}>
              <small>{pb.sembol} {pb.kisa_ad}</small>
              <b>{Number(pb.kur).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺</b>
            </span>
          ))}
          <button
            type="button"
            className={`db-refresh${busy ? ' is-busy' : ''}`}
            onClick={handleRefresh}
            title="Verileri yenile"
            aria-label="Yenile"
          >
            <OI.refresh size={17} />
          </button>
        </div>
      </header>

      {err && (
        <div className="adm-note is-err" role="alert">
          <A.alert size={18} />
          <span>{err}</span>
        </div>
      )}

      {!hasAnySection ? (
        <section className="db-card">
          <div className="db-empty">
            <b>Özet için yetkili modül bulunmuyor</b>
            Yöneticiniz size Ürünler, Siparişler veya Müşteriler yetkisi verdiğinde ilgili özet kartları burada otomatik görünür.
          </div>
        </section>
      ) : (
        <>
          {/* 1. KPI ŞERİDİ */}
          <section className="db-kpis" aria-label="Temel göstergeler">
            {canOrders && (
              <button type="button" className="db-kpi is-click" onClick={() => onNavigate?.('orders')}>
                <div className="db-kpi-top">
                  <span className="db-kpi-lbl">Bugün</span>
                  <span className="db-kpi-ico"><A.receipt size={18} /></span>
                </div>
                <div className="db-kpi-val">
                  {ord ? money(ord.today.total) : '—'}
                </div>
                <div className="db-kpi-foot">
                  <span><b>{ord ? nf(ord.today.count, 0) : '—'}</b> sipariş</span>
                  {todayDelta && (
                    <span className={`db-delta is-${todayDelta.dir}`} title={`Dün: ${money(ord.yesterday.total)}`}>
                      {todayDelta.text} dün
                    </span>
                  )}
                </div>
              </button>
            )}

            {canOrders && (
              <button type="button" className="db-kpi is-click" onClick={() => onNavigate?.('orders')}>
                <div className="db-kpi-top">
                  <span className="db-kpi-lbl">Bu Ay</span>
                  <span className="db-kpi-ico is-ok"><OI.bag size={18} /></span>
                </div>
                <div className="db-kpi-val">
                  {ord ? short(Math.round(ord.thisMonth.total)) : '—'}<em>₺</em>
                </div>
                <div className="db-kpi-foot">
                  <span><b>{ord ? nf(ord.thisMonth.count, 0) : '—'}</b> sipariş · ort. {ord ? short(Math.round(avgBasket)) : '—'} ₺</span>
                  {monthDelta && (
                    <span className={`db-delta is-${monthDelta.dir}`} title={`Geçen ay: ${money(ord.lastMonth.total)}`}>
                      {monthDelta.text}
                    </span>
                  )}
                </div>
              </button>
            )}

            {canProducts && stockStats && (
              <button
                type="button"
                className="db-kpi is-click"
                onClick={() => onNavigate?.('products', { page: 'products', status: 'out' })}
              >
                <div className="db-kpi-top">
                  <span className="db-kpi-lbl">Stok Uyarısı</span>
                  <span className={`db-kpi-ico ${stockStats.out.length > 0 ? 'is-bad' : stockStats.critical.length > 0 ? 'is-warn' : 'is-ok'}`}>
                    <A.box size={18} />
                  </span>
                </div>
                <div className="db-kpi-val">
                  {nf(stockStats.out.length + stockStats.critical.length, 0)}<em>ürün</em>
                </div>
                <div className="db-kpi-foot">
                  <span><b>{nf(stockStats.out.length, 0)}</b> stokta yok</span>
                  <span><b>{nf(stockStats.critical.length, 0)}</b> kritik (≤ {thresh})</span>
                </div>
              </button>
            )}

            {(canCustomers || canProducts) && (
              <button
                type="button"
                className="db-kpi is-click"
                onClick={() => onNavigate?.(canCustomers ? 'customers' : 'products')}
              >
                <div className="db-kpi-top">
                  <span className="db-kpi-lbl">{canCustomers ? 'Müşteri & Katalog' : 'Katalog'}</span>
                  <span className="db-kpi-ico"><A.users size={18} /></span>
                </div>
                <div className="db-kpi-val">
                  {canCustomers ? <>{nf(customers.length, 0)}<em>müşteri</em></> : <>{nf(stockStats?.total || 0, 0)}<em>ürün</em></>}
                </div>
                <div className="db-kpi-foot">
                  {canCustomers && canOrders && (
                    <span>Bu ay <b>{ord ? nf(ord.thisMonth.activeCustomers, 0) : '—'}</b> aktif</span>
                  )}
                  {canProducts && stockStats && (
                    <span>
                      <b>{nf(stockStats.total, 0)}</b> ürün
                      {stockStats.zeroPrice.length > 0 && ` · ${stockStats.zeroPrice.length} fiyatsız`}
                    </span>
                  )}
                </div>
              </button>
            )}
          </section>

          {/* 2. ORTA BÖLÜM: 14 GÜNLÜK GRAFİK + KRİTİK/BİTEN STOKLAR */}
          {(canOrders || canProducts) && (
            <section className={`db-grid${!(canOrders && canProducts) ? ' is-single' : ''}`}>
              {canOrders && (
                <div className="db-card">
                  <div className="db-card-head">
                    <div>
                      <h2>Son 14 Gün</h2>
                      <p className="db-card-sub">Günlük {chartMode === 'total' ? 'ciro (₺)' : 'sipariş adedi'} dağılımı</p>
                    </div>
                    <div className="db-seg" role="tablist" aria-label="Grafik ölçütü">
                      <button type="button" role="tab" aria-selected={chartMode === 'total'} className={chartMode === 'total' ? 'is-on' : ''} onClick={() => setChartMode('total')}>Ciro ₺</button>
                      <button type="button" role="tab" aria-selected={chartMode === 'count'} className={chartMode === 'count' ? 'is-on' : ''} onClick={() => setChartMode('count')}>Sipariş</button>
                    </div>
                  </div>

                  <div className="db-chart">
                    <div className="db-bars" role="img" aria-label="Son 14 gün sipariş grafiği">
                      {daily.map((d, idx) => {
                        const val = chartMode === 'total' ? d.total : d.count;
                        const r = val > 0 ? Math.max(0.12, val / dailyMax) : 0.04;
                        const isToday = idx === daily.length - 1;
                        const dayNum = d.date.slice(8, 10);
                        return (
                          <div key={d.date} className={`db-bar${val === 0 ? ' is-zero' : ''}${isToday ? ' is-today' : ''}`} style={{ '--r': r }}>
                            <i className="db-bar-fill" />
                            <span className="db-bar-lbl">{dayNum}</span>
                            <span className="db-bar-tip">
                              <b>{shortDay(d.date.replace(/-/g, '/'))}</b>
                              {d.count} sipariş · {money(d.total)}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {ord?.channels && (
                      <div className="db-channels">
                        <span>Son 30 gün kanal dağılımı</span>
                        <div className="db-ch-list">
                          <span className="db-ch-item">
                            <i className="db-ch-dot is-wa" />
                            WhatsApp: {ord.channels.whatsapp.count} ({short(Math.round(ord.channels.whatsapp.total))} ₺)
                          </span>
                          <span className="db-ch-item">
                            <i className="db-ch-dot is-mail" />
                            E-posta: {ord.channels.eposta.count} ({short(Math.round(ord.channels.eposta.total))} ₺)
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {canProducts && stockStats && (
                <div className="db-card" id="db-stock-card">
                  <div className="db-card-head">
                    <div>
                      <h2>Stok & Fiyat Takibi</h2>
                      <p className="db-card-sub">
                        {stockTab === 'zero'
                          ? 'Fiyat Gir butonuna tıklayıp anında fiyat tanımlayabilirsiniz'
                          : 'Stok değerine tıklayıp anında güncelleyebilirsiniz'}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="db-link-btn"
                      onClick={() => onNavigate?.('products', { page: 'products', status: stockTab === 'out' ? 'out' : stockTab === 'zero' ? 'zero' : 'all' })}
                    >
                      Ürünler <A.chev size={14} />
                    </button>
                  </div>

                  <div className="db-stock-tools">
                    <div className="db-seg" role="tablist" aria-label="Stok ve fiyat sekmesi">
                      <button type="button" role="tab" aria-selected={stockTab === 'critical'} className={stockTab === 'critical' ? 'is-on' : ''} onClick={() => setStockTab('critical')}>
                        Kritik <b>{stockStats.critical.length}</b>
                      </button>
                      <button type="button" role="tab" aria-selected={stockTab === 'out'} className={stockTab === 'out' ? 'is-on' : ''} onClick={() => setStockTab('out')}>
                        Stokta Yok <b>{stockStats.out.length}</b>
                      </button>
                      <button type="button" role="tab" aria-selected={stockTab === 'zero'} className={stockTab === 'zero' ? 'is-on' : ''} onClick={() => setStockTab('zero')}>
                        Fiyatsız <b>{stockStats.zeroPrice.length}</b>
                      </button>
                    </div>

                    {stockTab === 'critical' && (
                      <div className="db-thresh" aria-label="Kritik stok eşiği">
                        <span>Eşik:</span>
                        {THRESH_OPTS.map((n) => (
                          <button key={n} type="button" className={thresh === n ? 'is-on' : ''} onClick={() => changeThresh(n)}>≤{n}</button>
                        ))}
                      </div>
                    )}
                  </div>

                  {stockList.length === 0 ? (
                    <div className="db-empty">
                      <b>
                        {stockTab === 'critical'
                          ? 'Kritik stokta ürün yok'
                          : stockTab === 'out'
                            ? 'Stokta olmayan ürün yok'
                            : 'Fiyatsız ürün yok'}
                      </b>
                      {stockTab === 'critical'
                        ? `Stok miktarı 1 ile ${thresh} arasında olan ürün bulunmuyor.`
                        : stockTab === 'out'
                          ? 'Tüm ürünler şu an stokta görünüyor.'
                          : 'Tüm ürünlerin fiyatı tanımlı.'}
                    </div>
                  ) : (
                    <div className="db-list">
                      {stockList.slice(0, stockTab === 'zero' ? 12 : 7).map((p) => {
                        const isEditingS = stockTab !== 'zero' && editStock?.id === p.id;
                        const isEditingP = stockTab === 'zero' && editPrice?.id === p.id;
                        return (
                          <div key={p.id} className="db-stock-row">
                            <div className="db-stock-info">
                              <b title={p.name}>{p.name}</b>
                              <small>{[p.stokKodu, p.markaAd, p.unit].filter(Boolean).join(' · ') || '—'}</small>
                            </div>

                            {stockTab === 'zero' ? (
                              isEditingP ? (
                                <div className="db-stock-edit">
                                  <input
                                    type="number"
                                    min="0.01"
                                    step="any"
                                    autoFocus
                                    value={editPrice.val}
                                    onChange={(e) => setEditPrice({ id: p.id, val: e.target.value })}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') saveQuickPrice(p);
                                      if (e.key === 'Escape') setEditPrice(null);
                                    }}
                                    placeholder="0,00"
                                    aria-label="Yeni fiyat"
                                  />
                                  <button type="button" disabled={savingStock} onClick={() => saveQuickPrice(p)} title="Kaydet">
                                    <A.check size={15} />
                                  </button>
                                  <button type="button" className="is-cancel" disabled={savingStock} onClick={() => setEditPrice(null)} title="Vazgeç">
                                    <A.x size={14} />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  className="db-stock-qty is-warn"
                                  onClick={() => setEditPrice({ id: p.id, val: '' })}
                                  title="Hızlı fiyat gir"
                                >
                                  Fiyat Gir
                                </button>
                              )
                            ) : isEditingS ? (
                              <div className="db-stock-edit">
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  autoFocus
                                  value={editStock.val}
                                  onChange={(e) => setEditStock({ id: p.id, val: e.target.value })}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') saveQuickStock(p);
                                    if (e.key === 'Escape') setEditStock(null);
                                  }}
                                  aria-label="Yeni stok miktarı"
                                />
                                <button type="button" disabled={savingStock} onClick={() => saveQuickStock(p)} title="Kaydet">
                                  <A.check size={15} />
                                </button>
                                <button type="button" className="is-cancel" disabled={savingStock} onClick={() => setEditStock(null)} title="Vazgeç">
                                  <A.x size={14} />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                className={`db-stock-qty ${!p.inStock || (p.stokMiktari ?? 0) <= 0 ? 'is-bad' : 'is-warn'}`}
                                onClick={() => setEditStock({ id: p.id, val: p.stokMiktari != null ? String(p.stokMiktari) : '0' })}
                                title="Stok miktarını hızlı güncelle"
                              >
                                {p.stokMiktari != null
                                  ? `${fmtQtyNum(p.stokMiktari)} ${p.unit || 'adet'}`
                                  : 'Stok Yok'}
                              </button>
                            )}

                            <button
                              type="button"
                              className="db-stock-go"
                              onClick={() => onNavigate?.('products', { page: 'products', search: p.stokKodu || p.name })}
                              title="Ürünler sayfasında aç"
                              aria-label="Ürünler sayfasında aç"
                            >
                              <A.chev size={16} />
                            </button>
                          </div>
                        );
                      })}
                      {stockList.length > (stockTab === 'zero' ? 12 : 7) && (
                        <button
                          type="button"
                          className="db-link-btn"
                          style={{ alignSelf: 'center', marginTop: 4 }}
                          onClick={() => onNavigate?.('products', { page: 'products', status: stockTab === 'out' ? 'out' : stockTab === 'zero' ? 'zero' : 'all' })}
                        >
                          +{stockList.length - (stockTab === 'zero' ? 12 : 7)} ürün daha gör
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 3. ALT BÖLÜM: SON SİPARİŞLER + EN ÇOK SİPARİŞ VEREN MÜŞTERİLER / EN ÇOK SATAN ÜRÜNLER */}
          {canOrders && (
            <section className="db-grid-even">
              <div className="db-card">
                <div className="db-card-head">
                  <div>
                    <h2>Son Siparişler</h2>
                    <p className="db-card-sub">Fişi görmek için siparişe tıklayın</p>
                  </div>
                  <button type="button" className="db-link-btn" onClick={() => onNavigate?.('orders')}>
                    Tümü <A.chev size={14} />
                  </button>
                </div>

                {!ord || ord.recent.length === 0 ? (
                  <div className="db-empty">
                    <b>Henüz sipariş yok</b>
                    Müşteriler sepet gönderdiğinde son siparişler burada listelenir.
                  </div>
                ) : (
                  <div className="db-list">
                    {ord.recent.slice(0, 6).map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        className="db-ord-row"
                        onClick={() => onNavigate?.('orders', { page: 'orders', orderId: o.id })}
                      >
                        <span className={`db-ord-ch${o.kanal === 'whatsapp' ? ' is-wa' : ''}`} title={o.kanal === 'whatsapp' ? 'WhatsApp' : 'E-posta'}>
                          {o.kanal === 'whatsapp' ? <OI.wa size={17} /> : <A.mail size={16} />}
                        </span>
                        <span className="db-ord-main">
                          <b>{o.musteriAd}</b>
                          <small>#{o.no} · {o.kalemSayisi} kalem · {ago(o.tarih)}</small>
                        </span>
                        <span className="db-ord-amt">
                          <b>{money(o.toplam)}</b>
                          <small>{o.kanal === 'whatsapp' ? 'WhatsApp' : 'E-posta'}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="db-card">
                <div className="db-card-head">
                  <div className="db-seg" role="tablist" aria-label="Sıralama türü">
                    <button type="button" role="tab" aria-selected={rankTab === 'customers'} className={rankTab === 'customers' ? 'is-on' : ''} onClick={() => setRankTab('customers')}>
                      En Çok Sipariş Verenler
                    </button>
                    <button type="button" role="tab" aria-selected={rankTab === 'products'} className={rankTab === 'products' ? 'is-on' : ''} onClick={() => setRankTab('products')}>
                      En Çok Satan Ürünler
                    </button>
                  </div>
                  <div className="db-seg" role="tablist" aria-label="Dönem">
                    <button type="button" role="tab" aria-selected={period === 'month'} className={period === 'month' ? 'is-on' : ''} onClick={() => setPeriod('month')}>Bu Ay</button>
                    <button type="button" role="tab" aria-selected={period === '30d'} className={period === '30d' ? 'is-on' : ''} onClick={() => setPeriod('30d')}>30G</button>
                    <button type="button" role="tab" aria-selected={period === 'all'} className={period === 'all' ? 'is-on' : ''} onClick={() => setPeriod('all')}>Tümü</button>
                  </div>
                </div>

                {rankItems.length === 0 ? (
                  <div className="db-empty">
                    <b>Bu dönemde veri yok</b>
                    Farklı bir dönem seçebilir veya sipariş geldikçe buradan takip edebilirsiniz.
                  </div>
                ) : (
                  <div className="db-list">
                    {rankItems.slice(0, 6).map((item, idx) => (
                      <div key={rankTab === 'customers' ? `c-${item.musteriId}` : `p-${item.urunId || item.ad}`} className="db-rank-row">
                        <div className="db-rank-top">
                          <span className={`db-rank-no${idx < 3 ? ' is-top' : ''}`}>{idx + 1}</span>
                          <span className="db-rank-name" title={item.ad}>{item.ad}</span>
                          <span className="db-rank-meta">
                            {rankTab === 'customers'
                              ? `${item.count} sipariş`
                              : `${fmtQtyNum(item.qty)} ad · ${item.orders} sip.`}
                          </span>
                          <span className="db-rank-val">{short(Math.round(item.total))} ₺</span>
                        </div>
                        <div className="db-rank-bar">
                          <i style={{ '--p': Math.max(0.05, (item.total || 0) / rankMax) }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* 4. SON İŞLEM GEÇMİŞİ (YALNIZCA YÖNETİCİ) */}
          {canLogs && data?.recentLogs && data.recentLogs.length > 0 && (
            <section className="db-card">
              <div className="db-card-head">
                <div>
                  <h2>Son İşlem Geçmişi</h2>
                  <p className="db-card-sub">Paneldeki son hareketler (sadece yöneticilere görünür)</p>
                </div>
                <button type="button" className="db-link-btn" onClick={() => onNavigate?.('settings')}>
                  Ayarlar › Loglar <A.chev size={14} />
                </button>
              </div>
              <div className="db-logs">
                {data.recentLogs.slice(0, 6).map((l) => (
                  <div key={l.id} className="db-log-row">
                    <span className="db-log-tag">{MODUL_LABELS[l.modul] || l.modul}</span>
                    <div className="db-log-txt">
                      <b>{l.ozet}</b>
                      <small>{l.kullanici_adi} · {ago(l.tarih)}</small>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {toast && <div className="db-toast" role="status">{toast}</div>}
    </div>
  );
}
