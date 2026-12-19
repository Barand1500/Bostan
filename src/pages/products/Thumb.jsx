import { validImg } from './helpers';

// Ürün görseli: yüklenmişse görsel, değilse sitenin varsayılan görseli
export default function Thumb({ src, settings, size = 'md', onClick, title }) {
  const real = validImg(src);
  let inner;
  if (real) inner = <img src={src} alt="" loading="lazy" decoding="async" />;
  else if (settings?.varsayilan_gorsel_tipi === 'ozel' && settings?.varsayilan_gorsel_url) inner = <img src={settings.varsayilan_gorsel_url} alt="" className="is-contain" loading="lazy" />;
  else inner = <span className="pr-thumb-emoji">{settings?.varsayilan_gorsel_tipi === 'kutu' ? '📦' : '🍎'}</span>;

  const cls = `pr-thumb is-${size}${real && onClick ? ' is-zoom' : ''}`;
  if (real && onClick) {
    return <button type="button" className={cls} onClick={onClick} title={title || 'Görseli büyüt'} aria-label="Görseli büyüt">{inner}</button>;
  }
  return <div className={cls}>{inner}</div>;
}
