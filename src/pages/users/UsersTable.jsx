import { useState } from 'react';
import AddRow from './AddRow';
import Avatar from './Avatar';
import EditCell from './EditCell';
import PermSwitch from './PermSwitch';
import { I } from './icons';
import { PAGES, copyText, isSysAdmin } from './helpers';

const FIELDS = ['contact', 'username', 'password'];

function Row({ u, index, fresh, busy, edit, setEdit, shown, toggleShown, onSave, onToggle, onDelete, onCopied }) {
  const admin = isSysAdmin(u);
  const pages = u.allowedPages || [];
  const name = u.contact || u.username;
  const fields = admin ? ['password'] : FIELDS;
  const editingField = edit?.id === u.id ? edit.field : null;

  const cell = (field) => ({
    editing: editingField === field,
    onStart: () => setEdit({ id: u.id, field }),
    onCancel: () => setEdit(null),
    onSubmit: async (draft, dir, fromBlur) => {
      const err = await onSave(u, field, draft, fromBlur);
      if (err) { if (fromBlur) setEdit(null); return err; }
      const next = dir ? fields[fields.indexOf(field) + dir] : null;
      setEdit(next ? { id: u.id, field: next } : null);
      return '';
    },
  });

  const copy = async () => { if (await copyText(`Kullanıcı adı: ${u.username}\nŞifre: ${u.password || ''}`)) onCopied(name); };

  return (
    <tr className={`us-tr${admin ? ' is-admin' : ''}${fresh ? ' is-new' : ''}${busy ? ' is-busy' : ''}`} data-user={u.username} style={{ '--i': Math.min(index, 8) }}>
      <td className="us-c-name"><div className="us-cn">
        <Avatar name={name} username={u.username} admin={admin} size={36} />
        <EditCell {...cell('contact')} disabled={admin} label="Ad Soyad" value={u.contact || ''} placeholder="Ad Soyad" display={<><span className="us-t">{name}</span>{admin && <em className="us-badge">Yönetici</em>}</>} />
      </div></td>
      <td className="us-c-user">
        <EditCell {...cell('username')} disabled={admin} noSpaces label="Kullanıcı adı" value={u.username} display={<span className="us-t us-at">@{u.username}</span>} />
      </td>
      <td className="us-c-pass"><div className="us-cp">
        <EditCell {...cell('password')} label="Şifre" value={u.password || ''} placeholder="Yeni şifre" title="Şifreyi değiştirmek için tıklayın"
          display={<span className="us-t us-pw">{u.password ? (shown ? u.password : '••••••••') : <i>belirlenmiş</i>}</span>} />
        {editingField !== 'password' && (
          <span className="us-pass-tools">
            {u.password && <button type="button" className="us-mini" onClick={() => toggleShown(u.id)} title={shown ? 'Gizle' : 'Göster'} aria-label="Şifreyi göster/gizle">{shown ? <I.eyeOff size={16} /> : <I.eye size={16} />}</button>}
            {u.password && <button type="button" className="us-mini" onClick={copy} title="Giriş bilgilerini kopyala" aria-label="Giriş bilgilerini kopyala"><I.copy size={16} /></button>}
          </span>
        )}
      </div></td>
      {PAGES.map((p) => (
        <td key={p.id} className="us-c-perm">
          <PermSwitch page={p} name={name} on={admin || pages.includes(p.id)} locked={admin} busy={busy} onToggle={() => onToggle(u, p.id)} />
        </td>
      ))}
      <td className="us-c-act">
        {admin
          ? <span className="us-sys" title="Sistem yöneticisi silinemez"><I.lock size={15} /></span>
          : <button type="button" className="us-ib is-danger" title="Sil" aria-label={`${name} sil`} onClick={() => onDelete(u)}><I.trash size={18} /></button>}
      </td>
    </tr>
  );
}

/** Excel gibi tablo: üstte sürekli görünen ekleme satırı, hücreye tıkla düzenle, yetkiler tek tıkla anahtar. */
export default function UsersTable({ users, allUsers, busy, fresh, onSave, onToggle, onDelete, onAdded, onCopied }) {
  const [edit, setEdit] = useState(null);
  const [shown, setShown] = useState(() => new Set());
  const toggleShown = (id) => setShown((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="us-card">
      <table className="us-tbl">
        <colgroup>
          <col className="c-name" /><col className="c-user" /><col className="c-pass" />
          {PAGES.map((p) => <col key={p.id} className="c-perm" />)}
          <col className="c-act" />
        </colgroup>
        <thead>
          <tr className="us-th">
            <th>Ad Soyad</th>
            <th>Kullanıcı Adı</th>
            <th>Şifre</th>
            {PAGES.map((p) => { const Icon = I[p.icon]; return <th key={p.id} className="us-th-perm" title={p.hint}><Icon size={16} /><span>{p.label}</span></th>; })}
            <th />
          </tr>
          <AddRow users={allUsers} onAdded={onAdded} />
        </thead>
        <tbody>
          {users.map((u, i) => (
            <Row
              key={u.id}
              u={u}
              index={i}
              fresh={fresh === u.username}
              busy={busy.has(u.id)}
              edit={edit}
              setEdit={setEdit}
              shown={shown.has(u.id)}
              toggleShown={toggleShown}
              onSave={onSave}
              onToggle={onToggle}
              onDelete={onDelete}
              onCopied={onCopied}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
