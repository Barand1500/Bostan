import { useCallback, useEffect, useMemo, useState } from 'react';
import { useData } from '../context/DataContext';
import { kartAyarlari } from '../utils/kart';
import { parseMusteriGorunum } from '../utils/musteriGorunum';
import { computePricing, fmtNum, pickDefaultUnitRow, resolveIskontoOrder, shouldShowUnitAsMain, swatch } from './customer/pricing';
import { fold } from './settings/helpers';
import { I as SI } from './settings/icons';
import { waLink } from './orders/helpers';
import { I as OI } from './orders/icons';
import './card/card.css';

const I = { ...SI, wa: OI.wa };

const kdvText = (oran, dahil) => `%${parseFloat(oran) % 1 === 0 ? parseInt(oran) : parseFloat(oran)} KDV ${dahil ? 'dahil' : 'hariç'}`;
const bugun = () => new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

function Thumb({ p, fallback }) {
  const [broken, setBroken] = useState(false);
  const src = (!broken && p.image) || fallback;
  if (src) return <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} />;
  return <span className="kp-ph" style={{ '--sw': swatch(p.name) }} aria-hidden="true">{p.name.charAt(0).toLocaleUpperCase('tr-TR')}</span>;
}

/** Herkese açık firma kartı: firma bilgileri + güncel (genel) fiyat listesi. Giriş istemez. */
export default function CardPage() {
  const { products, categories, markalar, siteSettings } = useData();
  const k = kartAyarlari(siteSettings);
  const gorunum = useMemo(() => parseMusteriGorunum(siteSettings?.musteri_gorunum_ayarlari), [siteSettings?.musteri_gorunum_ayarlari]);
  const ad = siteSettings?.site_adi || 'Firma';
  const logo = siteSettings?.logo;
  const [q, setQ] = useState('');
  const [cat, setCat] = useState(null);

  useEffect(() => { document.title = `${ad} · Fiyat listesi`; }, [ad]);

  const order = useMemo(() => resolveIskontoOrder(siteSettings?.iskonto_sirasi), [siteSettings?.iskonto_sirasi]);
  const catMap = useMemo(() => new Map(categories.map(c => [c.id, c])), [categories]);
  const topOf = useCallback((id) => {
    let cur = catMap.get(id);
    for (let guard = 0; cur?.parentId && catMap.get(cur.parentId) && guard < 12; guard++) cur = catMap.get(cur.parentId);
    return cur || null;
  }, [catMap]);

  // Genel fiyat: ürün → kategori → marka iskontosu uygulanır; müşteriye özel hiçbir şey yok (discount = 0)
  const rows = useMemo(() => products
    .filter(p => !(k.stokGizle && !p.inStock))
    .map(p => {
      const ozelFiyat = Array.isArray(p.fiyatlar) && p.fiyatlar.length > 0
        ? pickDefaultUnitRow(p.fiyatlar, gorunum.fiyat_gosterim)
        : null;
      const pr = computePricing({ p, ozelFiyat, discount: 0, categories, markalar, order });
      const uMode = shouldShowUnitAsMain(p.fiyatlar, pr, gorunum.fiyat_gosterim);
      return { p, pr, uMode, top: p.categoryIds?.[0] ? topOf(p.categoryIds[0]) : null };
    }),
  [products, categories, markalar, order, topOf, k.stokGizle, gorunum.fiyat_gosterim]);

  const groups = useMemo(() => {
    const needle = fold(q);
    const map = new Map();
    for (const r of rows) {
      if (cat != null && (r.top?.id ?? 0) !== cat) continue;
      if (needle && !fold(`${r.p.name} ${r.p.markaAd || ''}`).includes(needle)) continue;
      const key = r.top?.id ?? 0;
      if (!map.has(key)) map.set(key, { id: key, name: r.top?.name || 'Diğer ürünler', sira: r.top?.sira ?? 1e9, items: [] });
      map.get(key).items.push(r);
    }
    const out = [...map.values()].sort((a, b) => a.sira - b.sira || a.name.localeCompare(b.name, 'tr'));
    out.forEach(g => g.items.sort((a, b) => a.p.name.localeCompare(b.p.name, 'tr')));
    return out;
  }, [rows, q, cat]);

  const chips = useMemo(() => {
    const m = new Map();
    for (const r of rows) {
      const id = r.top?.id ?? 0;
      if (!m.has(id)) m.set(id, { id, name: r.top?.name || 'Diğer', sira: r.top?.sira ?? 1e9 });
    }
    return [...m.values()].sort((a, b) => a.sira - b.sira || a.name.localeCompare(b.name, 'tr'));
  }, [rows]);

  const fallbackImg = siteSettings?.varsayilan_gorsel_tipi === 'ozel' ? siteSettings?.varsayilan_gorsel_url : '';
  const wa = (siteSettings?.siparis_whatsapp || '').trim();
  const tel = k.telefon.trim();
  const total = groups.reduce((s, g) => s + g.items.length, 0);

  if (!k.acik) {
    return (
      <main className="kp kp-closed">
        <div className="kp-card kp-closed-card">
          <span className="kp-logo">{logo ? <img src={logo} alt="" /> : <I.store size={30} />}</span>
          <h1>{ad}</h1>
          <p>Bu sayfa şu anda yayında değil.</p>
          <a className="kp-btn is-main" href="/"><I.user size={18} />Siteye git</a>
        </div>
      </main>
    );
  }

  return (
    <main className="kp">
      <header className="kp-hero kp-card">
        <span className="kp-logo">{logo ? <img src={logo} alt="" /> : <I.store size={30} />}</span>
        <h1>{ad}</h1>
        {k.tanitim && <p className="kp-lead">{k.tanitim}</p>}
        <div className="kp-actions">
          {tel && <a className="kp-btn" href={`tel:${tel.replace(/[^\d+]/g, '')}`}><I.phone size={18} />Ara</a>}
          {wa && <a className="kp-btn" href={waLink(wa, `Merhaba, fiyat listeniz hakkında bilgi almak istiyorum.`)} target="_blank" rel="noreferrer"><I.wa size={18} />WhatsApp</a>}
          {k.konum && <a className="kp-btn" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(k.konum)}`} target="_blank" rel="noreferrer"><I.pin size={18} />Konum</a>}
          <a className="kp-btn is-main" href="/"><I.user size={18} />Müşteri girişi</a>
        </div>
        {k.konum && <p className="kp-addr"><I.pin size={15} />{k.konum}</p>}
      </header>

      <section className="kp-list-head">
        <div>
          <h2>{k.fiyatGoster ? 'Güncel fiyat listesi' : 'Ürün kataloğu'}</h2>
          <p>{bugun()} itibarıyla · {total} ürün</p>
        </div>
        <button type="button" className="kp-print" onClick={() => window.print()}><I.printer size={17} />Yazdır / PDF</button>
      </section>

      <div className="kp-tools">
        <label className="kp-search bx-search-notch">
          <span className="bx-fl-lbl">Ara</span>
          <I.search size={18} />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Ürün ara…" aria-label="Ürün ara" />
          {q && <button type="button" onClick={() => setQ('')} aria-label="Aramayı temizle"><I.x size={15} /></button>}
        </label>
        {chips.length > 1 && (
          <div className="kp-chips" role="tablist" aria-label="Kategoriler">
            <button type="button" className={cat == null ? 'is-on' : ''} onClick={() => setCat(null)}>Tümü</button>
            {chips.map(c => (
              <button key={c.id} type="button" className={cat === c.id ? 'is-on' : ''} onClick={() => setCat(cat === c.id ? null : c.id)}>{c.name}</button>
            ))}
          </div>
        )}
      </div>

      {groups.length === 0 ? (
        <div className="kp-card kp-empty">
          <I.search size={26} />
          <b>{rows.length === 0 ? 'Henüz ürün yok' : 'Sonuç bulunamadı'}</b>
          <p>{rows.length === 0 ? 'Fiyat listesi hazırlanıyor.' : 'Farklı bir arama deneyin.'}</p>
        </div>
      ) : groups.map(g => (
        <section key={g.id} className="kp-group">
          <h3>{g.name}<span>{g.items.length}</span></h3>
          <ul className="kp-card kp-items">
            {g.items.map(({ p, pr, uMode }) => (
              <li key={p.id} className={p.inStock ? '' : 'is-out'}>
                <span className="kp-img"><Thumb p={p} fallback={fallbackImg} /></span>
                <div className="kp-main">
                  <b>{p.name}</b>
                  <span className="kp-meta">
                    {[p.markaAd, uMode ? `Adet (${pr.unit} ×${parseFloat(pr.carpan)})` : pr.unit].filter(Boolean).join(' · ')}
                    {!p.inStock && <em className="kp-out">Stokta yok</em>}
                  </span>
                </div>
                {k.fiyatGoster && (() => {
                  const fVal = uMode ? pr.finalUnitPrice : pr.finalPrice;
                  const cVal = uMode ? pr.crossedUnitPrice : pr.crossed;
                  return (
                    <div className="kp-price">
                      {pr.showCrossed && <s>{fmtNum(cVal)} {pr.sembol}</s>}
                      <strong>{fmtNum(fVal)} <i>{pr.sembol}</i></strong>
                      {uMode && <span className="kp-tl">{pr.unit} (×{parseFloat(pr.carpan)}) · {fmtNum(pr.finalPrice)} {pr.sembol}</span>}
                      {!pr.isTRY && <span className="kp-tl">≈ {fmtNum(fVal * pr.kur)} ₺</span>}
                      {pr.kdvOrani != null && pr.kdvDahil != null && <span className="kp-kdv">{kdvText(pr.kdvOrani, pr.kdvDahil)}</span>}
                    </div>
                  );
                })()}
              </li>
            ))}
          </ul>
        </section>
      ))}

      <footer className="kp-foot">
        {k.fiyatGoster && <p>Fiyatlar bilgi amaçlıdır ve {bugun()} tarihi itibarıyla geçerlidir; müşterilerimize özel fiyatlar giriş yapınca görünür.</p>}
        <a href="/">Sipariş vermek için müşteri girişi</a>
      </footer>
    </main>
  );
}
