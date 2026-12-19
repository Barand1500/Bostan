import { initialsOf, tintOf } from './helpers';
import { I } from './icons';

/** Baş harfli avatar; yönetici için vurgu renginde ve küçük taç rozetiyle */
export default function Avatar({ name, username, admin = false, size = 44 }) {
  const [bg, fg] = tintOf(username || name);
  const style = admin ? { width: size, height: size } : { width: size, height: size, background: bg, color: fg };
  return (
    <span className={`us-av${admin ? ' is-admin' : ''}`} style={{ ...style, fontSize: Math.round(size * 0.34) }} aria-hidden="true">
      {initialsOf(name || username)}
      {admin && <span className="us-av-crown"><I.crown size={12} stroke={2.2} /></span>}
    </span>
  );
}
