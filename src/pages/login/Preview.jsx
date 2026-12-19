import { IcoCheck, IcoTag } from './icons';

/*
 * Masaüstü sol tarafındaki süs: soyut bir fiyat listesi kartı ve üzerinde süzülen iki küçük bildirim.
 * Sektörden bağımsızdır (gerçek ürün/metin yok); yalnızca ürünün ne yaptığını anlatır.
 */
export default function Preview({ logo, siteName }) {
  return (
    <div className="lx-pv" aria-hidden="true">
      <div className="lx-pv-card">
        <div className="lx-pv-head">
          <span className="lx-pv-logo">{logo ? <img src={logo} alt="" /> : siteName.charAt(0).toLocaleUpperCase('tr-TR')}</span>
          <b>Fiyat listeniz</b>
          <em><i /> Güncel</em>
        </div>
        {[0, 1, 2].map((i) => (
          <div className="lx-pv-row" style={{ '--i': i }} key={i}>
            <span className="lx-pv-thumb"><IcoTag size={16} /></span>
            <span className="lx-pv-lines"><i /><i /></span>
            <span className="lx-pv-price" />
          </div>
        ))}
      </div>

      <div className="lx-pv-chip lx-pv-chip-a">
        <span className="lx-pv-ok"><IcoCheck size={15} stroke={3} /></span>
        <div><b>Siparişiniz alındı</b><small>Hazırlanıyor</small></div>
      </div>
      <div className="lx-pv-chip lx-pv-chip-b">
        <span className="lx-pv-tag"><IcoTag size={15} /></span>
        <b>Size özel fiyat</b>
      </div>
    </div>
  );
}
