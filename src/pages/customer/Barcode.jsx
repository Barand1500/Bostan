import { ean13Bars, isEan13 } from '../../utils/ean13';
import { code128Bars } from '../../utils/code128';

/*
 * Barkod çizimi: geçerli EAN-13 ise EAN-13, değilse (sipariş numarası gibi) Code 128.
 * unit: bir modülün ekran pikseli (tam sayı olursa el terminali ekrandan daha rahat okur).
 */
export default function Barcode({ code, unit = 2, height = 52, className, label }) {
  const s = String(code ?? '').trim();
  const ean = isEan13(s);
  const data = ean ? { bars: ean13Bars(s), modules: 95 } : code128Bars(s);
  const quiet = ean ? 9 : 10;
  if (!data) return null;
  const total = data.modules + quiet * 2;
  return (
    <svg className={className} width={total * unit} height={height} viewBox={`0 0 ${total} ${height}`}
      preserveAspectRatio="none" shapeRendering="crispEdges" role="img" aria-label={label || `Barkod ${s}`}>
      <rect width={total} height={height} fill="#fff" />
      {data.bars.map(b => <rect key={b.x} x={b.x + quiet} y="0" width={b.w} height={height} fill="#121a3e" />)}
    </svg>
  );
}
