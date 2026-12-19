import './Seal.css';

/**
 * Yuvarlak "mühür": ortada logo, çevresinde dönen yazı. Giriş ekranı ve açılış animasyonunda kullanılır.
 * Logo yoksa ortada işletme adının baş harfleri görünür.
 */
const RING = 'GÜNCEL FİYAT LİSTESİ • ÖZEL FİYATLARINIZ • ';

const initials = (name) =>
  (name || 'B').trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0)).join('').toLocaleUpperCase('tr-TR');

export default function Seal({ logo, name, size = 140, className = '', style }) {
  return (
    <div className={`bx-seal ${className}`} style={{ '--seal': `${size}px`, ...style }} aria-hidden="true">
      <svg className="bx-seal-ring" viewBox="0 0 200 200">
        <defs>
          <path id="bx-seal-path" d="M100,100 m-80,0 a80,80 0 1,1 160,0 a80,80 0 1,1 -160,0" />
        </defs>
        <text textLength="500" lengthAdjust="spacing">
          <textPath href="#bx-seal-path" textLength="500" lengthAdjust="spacing">{RING}</textPath>
        </text>
      </svg>
      <div className="bx-seal-core">
        {logo ? <img src={logo} alt="" /> : <span>{initials(name)}</span>}
      </div>
    </div>
  );
}
