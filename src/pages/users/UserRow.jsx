import Avatar from './Avatar';
import PermSwitch from './PermSwitch';
import { I } from './icons';
import { PAGES, isSysAdmin } from './helpers';

export default function UserRow({ user, index, isNew, busy, onToggle, onEdit, onDelete }) {
  const admin = isSysAdmin(user);
  const pages = user.allowedPages || [];
  const name = user.contact || user.username;
  const count = PAGES.filter((p) => pages.includes(p.id)).length;

  return (
    <article
      className={`us-row${admin ? ' is-admin' : ''}${isNew ? ' is-new' : ''}${busy ? ' is-busy' : ''}`}
      data-user={user.username}
      style={{ '--i': Math.min(index, 9) }}
      onClick={() => onEdit(user)}
    >
      <div className="us-who">
        <Avatar name={name} username={user.username} admin={admin} size={46} />
        <div className="us-who-t">
          <b className="us-name">
            <span>{name}</span>
            {admin && <em className="us-badge">Yönetici</em>}
          </b>
          <span className="us-sub">
            @{user.username}
            <i aria-hidden="true">·</i>
            {admin
              ? 'Tüm sayfalar'
              : count === 0
                ? <span className="is-warn">Hiçbir sayfaya erişemiyor</span>
                : `${count} / ${PAGES.length} sayfa`}
          </span>
        </div>
      </div>

      <div className="us-perms">
        {PAGES.map((p) => (
          <PermSwitch
            key={p.id}
            page={p}
            name={name}
            on={admin || pages.includes(p.id)}
            locked={admin}
            busy={busy}
            onToggle={() => onToggle(user, p.id)}
          />
        ))}
      </div>

      <div className="us-acts">
        <button type="button" className="us-ib" title={admin ? 'Şifreyi değiştir' : 'Düzenle'} aria-label={`${name} düzenle`} onClick={(e) => { e.stopPropagation(); onEdit(user); }}>
          {admin ? <I.key size={18} /> : <I.edit size={18} />}
        </button>
        {!admin && (
          <button type="button" className="us-ib is-danger" title="Sil" aria-label={`${name} sil`} onClick={(e) => { e.stopPropagation(); onDelete(user); }}>
            <I.trash size={18} />
          </button>
        )}
      </div>
    </article>
  );
}
