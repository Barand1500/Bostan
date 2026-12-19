import { avatarTone, initials } from './helpers';

export default function Avatar({ c, size = 'lg' }) {
  return <span className={`cu-av cu-av-${size}`} style={avatarTone(c.id ?? c.name)} aria-hidden="true">{initials(c.name)}</span>;
}
