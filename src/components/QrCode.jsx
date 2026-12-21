import { useMemo } from 'react';
import { qrModules, qrPath } from '../utils/qr';

/** QR kod (SVG). Okunabilirlik için hep açık zemin üstüne koyu çizilir; quiet = kenar boşluğu (modül). */
export default function QrCode({ text, quiet = 2, fg = '#171a24', bg = '#ffffff', className = '', label = 'QR kod' }) {
  const m = useMemo(() => {
    const mod = qrModules(text);
    return mod ? { n: mod.n, d: qrPath(mod.rows, quiet) } : null;
  }, [text, quiet]);
  if (!m) return null;
  const box = m.n + quiet * 2;
  return (
    <svg className={className} viewBox={`0 0 ${box} ${box}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={box} height={box} fill={bg} />
      <path d={m.d} fill={fg} />
    </svg>
  );
}
