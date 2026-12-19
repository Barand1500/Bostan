/*
 * Yörünge (yalnızca çok geniş masaüstü): ortada logo, etrafında yavaşça dönen iki halka.
 * Halkalarda hizmetin parçaları (fiyat, sepet, kamyon, grafik...) döner; aralarında kısa bildirimler sırayla belirir.
 * Ürün göstermez (alttaki şerit zaten gösteriyor), hizmetin akışını anlatır.
 */
const I = ({ children }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

const ICONS = {
  tag: <I><path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7a1 1 0 0 1 .7.3l7.6 7.6a1 1 0 0 1 0 1.4l-7.7 7.7a1 1 0 0 1-1.4 0L3.8 12.9a1 1 0 0 1-.3-.7z" /><circle cx="8.2" cy="8.2" r="1.3" /></I>,
  cart: <I><path d="M3 4h2.2l2 11h10.2l1.8-8H6.2" /><circle cx="9" cy="19.5" r="1.3" /><circle cx="17" cy="19.5" r="1.3" /></I>,
  truck: <I><path d="M3 6.5h11V16H3zM14 10h4l3 3v3h-7" /><circle cx="7.5" cy="17.5" r="1.8" /><circle cx="17.5" cy="17.5" r="1.8" /></I>,
  chart: <I><path d="M4 19V5M4 19h16M8 15l3.5-4 3 2.5L19 8" /></I>,
  check: <I><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.8 2.8L16 9.5" /></I>,
  percent: <I><path d="M18 6L6 18" /><circle cx="7.5" cy="7.5" r="2" /><circle cx="16.5" cy="16.5" r="2" /></I>,
  clock: <I><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></I>,
  box: <I><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M4 7.5l8 4.5 8-4.5M12 12v9" /></I>,
};

// Halka üzerindeki düğümler: açı (derece) ve simge. Yüzde konumu halka kutusuna göre hesaplanır, boyuta bağlı değildir.
const RING_1 = [{ a: 20, k: 'tag' }, { a: 140, k: 'cart' }, { a: 260, k: 'chart' }];
const RING_2 = [{ a: 70, k: 'truck' }, { a: 190, k: 'box' }, { a: 310, k: 'clock' }];

const Node = ({ a, k }) => {
  const r = (a * Math.PI) / 180;
  return (
    <span className="lx-or-node" style={{ left: `${50 + 50 * Math.sin(r)}%`, top: `${50 - 50 * Math.cos(r)}%` }}>
      <b>{ICONS[k]}</b>
    </span>
  );
};

const NOTES = [
  { cls: 'n1', ico: 'tag', t: 'Fiyatlar güncellendi', s: 'Az önce' },
  { cls: 'n2', ico: 'percent', t: 'Size özel %10 indirim', s: 'Hesabınıza tanımlandı' },
  { cls: 'n3', ico: 'check', t: 'Siparişiniz alındı', s: 'Hazırlanıyor' },
];

export default function Orbit({ logo, initial }) {
  return (
    <div className="lx-orbit" aria-hidden="true">
      <div className="lx-or-in">
        <i className="lx-or-halo" />
        <div className="lx-or-ring lx-or-r2">{RING_2.map((n) => <Node key={n.k} {...n} />)}</div>
        <div className="lx-or-ring lx-or-r1">{RING_1.map((n) => <Node key={n.k} {...n} />)}</div>
        <div className="lx-or-core">
          <span className="lx-or-logo">{logo ? <img src={logo} alt="" /> : initial}</span>
        </div>
        {NOTES.map((n) => (
          <div className={`lx-or-note ${n.cls}`} key={n.cls}>
            <span className="lx-or-note-ico">{ICONS[n.ico]}</span>
            <span><b>{n.t}</b><small>{n.s}</small></span>
          </div>
        ))}
      </div>
    </div>
  );
}
