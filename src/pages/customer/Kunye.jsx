import { Ico } from './icons';
import { ean13Bars } from '../../utils/ean13';

// Ayarlar → Müşteri ekranı. Ön yüzdeki kısa bilgi sırası bağımsızdır.
const ORDER = ['kod', 'barkod', 'koli', 'gr', 'aciklama', 'stok', 'kdv', 'kdv2', 'tarih'];

const ICON = { koli: Ico.box, stok: Ico.layers, gr: Ico.scale, kod: Ico.hash, barkod: Ico.barcode, tarih: Ico.clock, kdv: Ico.percent, kdv2: Ico.percent };

/*
 * EAN-13 barkod: 95 modül + iki yanda 9'ar modül sessiz bölge = 113 modül.
 * unit: bir modülün ekran pikseli (tam sayı olursa el terminali daha rahat okur).
 */
export function Barcode({ code, unit = 2, height = 52, className }) {
  const bars = ean13Bars(code);
  if (!bars) return null;
  return (
    <svg className={className} width={113 * unit} height={height} viewBox={`0 0 113 ${height}`} preserveAspectRatio="none" shapeRendering="crispEdges" role="img" aria-label={`Barkod ${code}`}>
      <rect width="113" height={height} fill="#fff" />
      {bars.map(b => <rect key={b.x} x={b.x + 9} y="0" width={b.w} height={height} fill="#111" />)}
    </svg>
  );
}

/*
 * Ürün künyesi: yöneticinin açtığı her alan, adıyla birlikte. Kartın arka yüzünde ve telefondaki künye sayfasında kullanılır.
 * Kod ve barkoda tıklayınca panoya kopyalanır (kökteki tek dinleyici [data-copy] öğelerini yakalar).
 */
export function CardBarcode({ code, onZoom }) {
  if (!code) return null;
  return (
    <div className="cp-back-code">
      {ean13Bars(code) && (
        <button type="button" className="cp-ean" onClick={() => onZoom(code)} aria-label="Barkodu büyüt">
          <Barcode code={code} height={42} />
        </button>
      )}
      <button type="button" data-copy={code} title="Barkodu kopyala">{code} <Ico.copy size={12} /></button>
    </div>
  );
}

export default function Kunye({ facts, kdv, aciklama, barkod, onZoom, hasHeaderCode = false }) {
  const rows = facts.map(f => ({ k: f.k, label: f.label, v: f.plain || f.v, copy: f.copy }));
  if (kdv) {
    rows.push({ k: 'kdv', label: kdv.dahil ? 'KDV Dahil' : 'KDV Hariç', v: `%${kdv.rate}` });
    if (kdv.other) rows.push({ k: 'kdv2', label: kdv.dahil ? 'KDV Hariç' : 'KDV Dahil', v: kdv.other.replace(/^(hariç|dahil) /, '') });
  }
  if (aciklama) rows.push({ k: 'aciklama', label: 'Ürün Açıklaması', v: aciklama });
  rows.sort((a, b) => ORDER.indexOf(a.k) - ORDER.indexOf(b.k));
  const hasBars = !!barkod && !!ean13Bars(barkod);

  return (
    <div className="cp-kunye">
      {rows.length > 0 && (
        <dl>
          {rows.map(r => {
            const Ic = ICON[r.k] || Ico.tag;
            return (
              <div key={r.k} data-k={r.k} className={r.k === 'aciklama' ? 'cp-kunye-note' : undefined}>
                <dt><Ic size={15} stroke={1.9} />{r.label}</dt>
                <dd>
                  {r.copy
                    ? <button type="button" data-copy={r.v} title="Kopyalamak için tıklayın">{r.v}<Ico.copy size={13} /></button>
                    : r.v}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      {hasBars && (
        <button type="button" className="cp-ean" onClick={() => onZoom?.(barkod)} title="Barkodu büyüt">
          <Barcode code={barkod} unit={2} height={46} />
          <span>Barkodu Büyüt</span>
        </button>
      )}
      {rows.length === 0 && !hasBars && !hasHeaderCode && <p className="cp-kunye-empty">Bu ürün için ek bilgi yok.</p>}
    </div>
  );
}
