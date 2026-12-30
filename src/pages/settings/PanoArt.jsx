/* Canlı Pano kartının görseli: kamera duvarı (ana görüntü + dört küçük görüntü), mağaza içi ve müşteriler */
const PEOPLE = [
  { x: 132, y: 104, c: '#4f63e0', s: 1 },
  { x: 196, y: 86, c: '#0e9384', s: 0.8 },
  { x: 174, y: 74, c: '#d9653b', s: 0.62 },
];
const THUMB_W = 71;
const GAP = (304 - THUMB_W * 4) / 3;

function Scene({ x, y, w, h, people = [] }) {
  // Basit perspektif: zemin, arka duvar, iki yanda raflar (ürün sıraları renkli şeritler)
  const vx = x + w / 2;
  const vy = y + h * 0.42;
  const fx = (t) => x + w * t;
  const fy = (t) => y + h * t;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="#d8d3c9" />
      <polygon points={`${x},${y + h} ${x + w},${y + h} ${vx + w * 0.13},${vy} ${vx - w * 0.13},${vy}`} fill="#b9b2a4" />
      <rect x={vx - w * 0.13} y={fy(0.14)} width={w * 0.26} height={vy - fy(0.14)} fill="#e7e2d9" />
      {[0, 1].map(side => {
        const s = side ? -1 : 1;
        const ox = side ? x + w : x;
        const ix = vx - s * w * 0.15;
        const pts = `${ox},${fy(0.1)} ${ix},${fy(0.3)} ${ix},${vy + h * 0.06} ${ox},${y + h * 0.9}`;
        return (
          <g key={side}>
            <polygon points={pts} fill="#39405a" />
            {[0.28, 0.46, 0.64].map((t, i) => (
              <polygon key={t} points={`${ox},${fy(0.1) + (y + h * 0.9 - fy(0.1)) * t} ${ix},${fy(0.3) + (vy + h * 0.06 - fy(0.3)) * t} ${ix},${fy(0.3) + (vy + h * 0.06 - fy(0.3)) * (t + 0.1)} ${ox},${fy(0.1) + (y + h * 0.9 - fy(0.1)) * (t + 0.14)}`} fill={['#e9a23b', '#6fb07a', '#e2665a'][(i + side) % 3]} opacity=".9" />
            ))}
          </g>
        );
      })}
      {people.map((p, i) => (
        <g key={i} transform={`translate(${fx((p.x - 8) / 304)} ${fy((p.y - 8) / 122)}) scale(${(p.s * w) / 304})`}>
          <ellipse cx="0" cy="17" rx="9" ry="2.6" fill="rgb(0 0 0 / .18)" />
          <rect x="-6" y="-6" width="12" height="22" rx="5" fill={p.c} />
          <circle cx="0" cy="-11" r="5" fill="#f1c9a5" />
        </g>
      ))}
    </g>
  );
}

export default function PanoArt() {
  return (
    <svg viewBox="0 0 320 180" aria-hidden="true">
      <defs>
        <clipPath id="pa-main"><rect x="8" y="8" width="304" height="122" /></clipPath>
        <linearGradient id="pa-vig" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b0e18" stopOpacity="0" />
          <stop offset="1" stopColor="#0b0e18" stopOpacity=".35" />
        </linearGradient>
      </defs>
      <rect width="320" height="180" fill="#0b0e18" />
      <g clipPath="url(#pa-main)">
        <Scene x={8} y={8} w={304} h={122} people={PEOPLE} />
        <rect x="8" y="8" width="304" height="122" fill="url(#pa-vig)" />
      </g>
      {/* köşe işaretleri */}
      <g stroke="#fff" strokeOpacity=".7" strokeWidth="1.6" fill="none">
        <path d="M16 26V16h10M294 16h10v10M16 112v10h10M304 112v10h-10" />
      </g>
      <g fontSize="8" fontWeight="800" fill="#fff" letterSpacing=".8">
        <rect x="22" y="20" width="40" height="13" rx="2.5" fill="rgb(0 0 0 / .4)" />
        <circle cx="29" cy="26.5" r="2.3" fill="#fff" />
        <text x="34.5" y="29.4" fontSize="6.6">CANLI</text>
        <text x="68" y="29.4">KAM 01 · GİRİŞ</text>
      </g>
      <g>
        <rect x="118" y="86" width="44" height="12" rx="6" fill="#4f63e0" />
        <text x="140" y="94.2" fontSize="6.4" fontWeight="800" fill="#fff" textAnchor="middle" letterSpacing=".4">TAKİPTE</text>
      </g>
      {[0, 1, 2, 3].map(i => {
        const x = 8 + i * (THUMB_W + GAP);
        return (
          <g key={i}>
            <clipPath id={`pa-t${i}`}><rect x={x} y="137" width={THUMB_W} height="36" /></clipPath>
            <g clipPath={`url(#pa-t${i})`}>
              <Scene x={x - i * 6} y={137} w={THUMB_W + 12} h={36} people={i === 1 ? [PEOPLE[1]] : i === 3 ? [PEOPLE[2]] : i === 0 ? PEOPLE : []} />
              <rect x={x} y="160" width={THUMB_W} height="13" fill="rgb(6 8 16 / .62)" />
              <text x={x + 5} y="169" fontSize="6.4" fontWeight="800" fill="#fff" letterSpacing=".5">KAM 0{i + 1}</text>
            </g>
            {i === 0 && <rect x={x + 0.75} y="137.75" width={THUMB_W - 1.5} height="34.5" fill="none" stroke="#a7b1ff" strokeWidth="1.5" />}
          </g>
        );
      })}
    </svg>
  );
}
