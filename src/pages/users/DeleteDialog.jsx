import Layer from './Layer';
import Avatar from './Avatar';
import { I } from './icons';

// Silme onayı: kime ne olacağı açıkça yazılır
export default function DeleteDialog({ user, onCancel, onConfirm }) {
  const name = user.contact || user.username;
  return (
    <Layer variant="center" onClose={onCancel}>
      <div className="adm-dialog us-dialog" role="alertdialog" aria-modal="true" aria-label="Kullanıcıyı sil">
        <div className="us-dialog-av">
          <Avatar name={name} username={user.username} size={64} />
          <span className="us-dialog-x"><I.trash size={15} /></span>
        </div>
        <h3>{name} silinsin mi?</h3>
        <p>@{user.username} artık panele giriş yapamaz. Bu işlem geri alınamaz.</p>
        <div className="adm-row">
          <button type="button" className="adm-btn is-ghost" onClick={onCancel}>Vazgeç</button>
          <button type="button" className="adm-btn is-danger" onClick={onConfirm} autoFocus>Evet, sil</button>
        </div>
      </div>
    </Layer>
  );
}
