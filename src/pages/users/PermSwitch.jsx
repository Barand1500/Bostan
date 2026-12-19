import { I } from './icons';

/**
 * Tek bir sayfa yetkisi anahtarı. Masaüstünde yalnızca anahtar (sütun başlığı etiketi taşır),
 * telefonda simge + etiket + anahtar şeklinde çip olarak görünür.
 */
export default function PermSwitch({ page, name, on, locked = false, busy = false, onToggle }) {
  const Icon = I[page.icon];
  const title = locked
    ? 'Yönetici her zaman tüm sayfalara erişir'
    : `${name} · ${page.label}: ${on ? 'erişimi kapat' : 'erişim ver'}`;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${name} · ${page.label}`}
      title={title}
      disabled={locked || busy}
      className={`us-perm${on ? ' is-on' : ''}${locked ? ' is-locked' : ''}`}
      onClick={(e) => { e.stopPropagation(); onToggle?.(); }}
    >
      <span className="us-perm-l"><Icon size={16} />{page.label}</span>
      <span className="us-sw"><i>{locked && <I.lock size={10} stroke={2.6} />}</i></span>
    </button>
  );
}
