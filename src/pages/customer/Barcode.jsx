import { ean13Bars, isEan13 } from '../../utils/ean13';
import { code128Bars } from '../../utils/code128';

/*
 * Barkod çizimi: geçerli EAN-13 ise EAN-13, değilse (sipariş numarası gibi) Code 128.
 * Ölçüler modül cinsinden (viewBox); ekranda orantılı büyür, çubuklar da rakamlar da basıklaşmaz.
 *   unit:   bir modülün ekran pikseli (tam sayı olursa el terminali ekrandan daha rahat okur)
 *   height: çubuk boyu (piksel)
 *   digits: EAN-13'te paketlerin üstündeki gibi: rakamlar çubukların altında (ilk hane solda,
 *           6 + 6 hane iki yarının altında), kenar ve orta çizgiler rakamların arasına uzar.
 *           Kontrol hanesi tutmayan numara EAN-13 çizilemez (okuyucu reddeder); Code 128 çizilir,
 *           numara altında ortalanır ve aynı genişlikte EAN-13 ile aynı boyda durur.
 */
const INK = '#121a3e';
const GUARDS = [[0, 3], [45, 50], [92, 95]]; // EAN-13 kenar ve orta çizgi modülleri
const EAN_W = 113;                              // rakamlı EAN-13'ün boşluklarıyla toplam genişliği

export default function Barcode({ code, unit = 2, height = 52, digits = false, className, label }) {
  const s = String(code ?? '').trim();
  const ean = isEan13(s);
  const data = ean ? { bars: ean13Bars(s), modules: 95 } : code128Bars(s);
  if (!data) return null;

  const text = digits && ean;
  const left = text ? 11 : (ean ? 9 : 10); // rakamlıda ilk hane bu boşluğa oturur
  const right = text ? 7 : left;
  const total = data.modules + left + right;
  const k = digits && !ean ? total / EAN_W : 1;
  const barH = Math.max(12, Math.round((height / unit) * k));
  const H = barH + (digits ? 10 * k : 0);
  const isGuard = (x) => GUARDS.some(([a, b]) => x >= a && x < b);

  // Her rakam kendi 7 modüllük çubuk grubunun ortasına
  const xs = text ? [
    left - 5,
    ...[0, 1, 2, 3, 4, 5].map(i => left + 3 + i * 7 + 3.5),
    ...[0, 1, 2, 3, 4, 5].map(i => left + 50 + i * 7 + 3.5),
  ] : null;

  return (
    <svg className={className} width={total * unit} height={H * unit} viewBox={`0 0 ${total} ${H}`}
      role="img" aria-label={label || `Barkod ${s}`}>
      <rect width={total} height={H} fill="#fff" />
      <g fill={INK} shapeRendering="crispEdges">
        {data.bars.map(b => (
          <rect key={b.x} x={b.x + left} y="0" width={b.w} height={text && isGuard(b.x) ? barH + 5 : barH} />
        ))}
      </g>
      {text && (
        <text x={xs.join(' ')} y={barH + 8.6} textAnchor="middle" fill={INK}
          style={{ fontFamily: 'inherit', fontSize: 8.6, fontWeight: 600 }}>{s}</text>
      )}
      {digits && !ean && (
        <text x={total / 2} y={barH + 8.6 * k} textAnchor="middle" fill={INK}
          {...(s.length <= 16 ? { textLength: data.modules * 0.7, lengthAdjust: 'spacing' } : {})}
          style={{ fontFamily: 'inherit', fontSize: 8.6 * k, fontWeight: 600 }}>{s}</text>
      )}
    </svg>
  );
}
