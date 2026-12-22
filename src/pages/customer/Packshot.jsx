import { useState } from 'react';
import { cachedTrim, measureTrim, trimStyle } from './trim';
import { monogram } from './facts';

/*
 * Ürün görseli: rafta tabanından duran paket.
 *   Sıra: ürünün fotoğrafı → yöneticinin varsayılan görseli → çizim (koli ya da elma).
 *   Beyaz zeminli fotoğraf ölçülür; ürün tabanından rafa oturur ve hep aynı boyda görünür.
 *   Fotoğrafı olmayan ürün rafta boşluk bırakmaz: adının baş harfleriyle bir koli çizilir.
 */
const TINTS = [
  ['#dfe6fb', '#c4d0f5', '#eef2fe', '#a7b7ef'],
  ['#e2e9f6', '#c8d5ee', '#f1f5fc', '#a9bbe1'],
  ['#e1e3fa', '#c7cbf2', '#f0f1fe', '#a9aeec'],
  ['#dce8f8', '#c0d4f0', '#eef4fd', '#9bb9e5'],
];
const hash = (s) => [...String(s || '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

function PackArt({ kind, name }) {
  const [front, side, top, tape] = TINTS[hash(name) % TINTS.length];
  const mono = monogram(name);
  if (kind === 'elma') {
    return (
      <svg className="cp-art" viewBox="0 0 200 220" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
        <path d="M100 74c-14-15-38-18-55-6-18 13-25 38-18 66 7 29 25 58 47 58 11 0 16-6 26-6s15 6 26 6c22 0 40-29 47-58 7-28 0-53-18-66-17-12-41-9-55 6Z" fill={front} />
        <path d="M100 74c-14-15-38-18-55-6-18 13-25 38-18 66 7 29 25 58 47 58 11 0 16-6 26-6" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="5" strokeLinecap="round" transform="translate(9 6) scale(.9)" />
        <path d="M100 74c0-16 6-30 20-40" fill="none" stroke={tape} strokeWidth="7" strokeLinecap="round" />
        <path d="M106 50c10-15 29-20 42-15-6 15-26 23-42 15Z" fill={side} />
        <text x="100" y="146" textAnchor="middle" fontSize="30" fontWeight="800" fill="#2f3fb8" fillOpacity=".55">{mono}</text>
      </svg>
    );
  }
  return (
    <svg className="cp-art" viewBox="0 0 200 220" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <path d="M24 84 128 98v108L24 192Z" fill={front} />
      <path d="m128 98 48-20v108l-48 20Z" fill={side} />
      <path d="m24 84 48-20 104 14-48 20Z" fill={top} />
      <path d="m68 90 16 2 48-20-16-2Z" fill={tape} />
      <path d="m68 90 16 2v26l-16-2Z" fill={tape} />
      <path d="m40 126 72 10v36l-72-10Z" fill="#fff" fillOpacity=".92" />
      <text x="76" y="158" textAnchor="middle" fontSize="24" fontWeight="800" fill="#2f3fb8" transform="skewY(7.7) translate(0 -10)">{mono}</text>
    </svg>
  );
}

export default function Packshot({ src, dv, name, className = '', eager = false }) {
  const [stage, setStage] = useState(0); // 0: ürünün fotoğrafı · 1: varsayılan görsel · 2: çizim
  const own = stage === 0 && !!src;
  const url = own ? src : (stage < 2 && dv?.url) || '';
  const [trim, setTrim] = useState(() => ({ url, box: url ? cachedTrim(url) : null }));
  // Görsel değişince (varsayılana düşünce) ölçüm o görsele göre yenilenir
  if (trim.url !== url) setTrim({ url, box: url ? cachedTrim(url) : null });
  const cls = `cp-shot${className ? ` ${className}` : ''}`;

  if (!url) return <span className={`${cls} is-art`}><PackArt kind={dv?.kind} name={name} /></span>;

  const box = trim.url === url ? trim.box : undefined;
  const style = trimStyle(box);
  const photo = !!box && box.white === false;
  return (
    <span className={`${cls}${style ? ' is-fit' : ''}${photo ? ' is-photo' : ''}`} style={style || undefined}>
      <img
        src={url}
        alt=""
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        draggable="false"
        onLoad={(e) => {
          if (box !== undefined) return;
          const u = url;
          measureTrim(e.currentTarget, (b) => setTrim(t => (t.url === u ? { url: u, box: b } : t)));
        }}
        onError={() => setStage(own && dv?.url ? 1 : 2)}
      />
    </span>
  );
}
