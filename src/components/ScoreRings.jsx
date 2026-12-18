import './ScoreRings.css';

/**
 * Tasarım 2.0'ın imza öğesi: iç içe üç renkli halka ve ortada beyaz çekirdek.
 * Halkalar alttan başlayıp saat yönünde ilerler; uçlarında açık renkli bir "boncuk" durur.
 *
 * Renkler CSS değişkenlerinden gelir (logodan türetilir, bkz. utils/logoTheme.js):
 *   dış halka --lx-ring-2, orta halka --lx-accent, iç halka --lx-ring-3
 * Halkalar arasındaki koyu boşluk, arkadaki zeminin rengiyle çizilir: --sr-bg
 *
 * @param {number|string} size  Genişlik/yükseklik (px sayısı veya CSS değeri)
 * @param {number[]} values     Dış, orta, iç halkanın doluluk oranı (0-1)
 * @param {boolean} animate     Halkalar çizilerek gelsin mi
 * @param {number} delay        Animasyon gecikmesi (ms)
 * @param {boolean} morph       Değerler değişince yaylar ve boncuklar yeni yerine akarak gitsin mi
 * @param children              Beyaz çekirdeğin içindeki içerik (sayı, logo...)
 */
const RINGS = [
  { r: 86, cls: 'sr-ring--outer' },
  { r: 66, cls: 'sr-ring--mid' },
  { r: 46, cls: 'sr-ring--inner' },
];

export default function ScoreRings({ size = 200, values = [0.42, 0.62, 0.48], animate = false, morph = false, delay = 0, className = '', children }) {
  const dim = typeof size === 'number' ? `${size}px` : size;
  return (
    <div
      className={`sr-root${animate ? ' is-anim' : ''}${morph ? ' is-morph' : ''} ${className}`}
      style={{ width: dim, height: dim, '--sr-delay': `${delay}ms` }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 200 200">
        {RINGS.map((ring, i) => {
          const v = Math.max(0, Math.min(1, values[i] ?? 0)) * 100;
          // Yay alttan başlar, saat yönünde ilerler. Uzunluk CSS ile verilir ki değişince akarak geçebilsin.
          const arc = { cx: 100, cy: 100, r: ring.r, pathLength: 100, transform: 'rotate(90 100 100)', style: { strokeDasharray: `${v} 200` } };
          return (
            <g key={ring.cls} className={`sr-ring ${ring.cls}`} style={{ '--i': i, '--v': v }}>
              <circle className="sr-track" cx="100" cy="100" r={ring.r} />
              <circle className="sr-gap" {...arc} />
              <circle className="sr-arc" {...arc} />
              {/* Boncuk alttaki başlangıç noktasında durur, yay ucuna kadar döndürülür */}
              <g className="sr-dot-rot" style={{ transform: `rotate(${v * 3.6}deg)` }}>
                <circle className="sr-dot" cx="100" cy={100 + ring.r} r="6" />
              </g>
            </g>
          );
        })}
        <circle className="sr-core" cx="100" cy="100" r="33" />
      </svg>
      {children && <div className="sr-center">{children}</div>}
    </div>
  );
}
