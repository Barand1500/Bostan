import { useEffect, useState } from 'react';
import { createHelpId, registerSection, unregisterSection } from '../../utils/helpRegistry';
import { I } from './icons';
import Layer from './Layer';

const TIPS = [
  { ico: 'plus', t: 'Yeni kullanıcı ekleme', d: '"Yeni kullanıcı" düğmesine basın. Ad yazdıkça kullanıcı adı otomatik önerilir; şifreyi zar simgesiyle güvenli biçimde üretebilirsiniz. Hazır yetki şablonlarından biri tek tıkla uygulanır.' },
  { ico: 'shield', t: 'Yetkileri tek tıkla değiştirme', d: 'Listedeki anahtarlar kullanıcının hangi sayfalara girebileceğini gösterir. Anahtara basmanız yeterli; değişiklik anında kaydedilir ve alttaki "Geri al" ile döndürülebilir.' },
  { ico: 'key', t: 'Şifre ve giriş bilgileri', d: 'Kullanıcıyı açıp şifreyi göz simgesiyle görebilir, "Bilgileri kopyala" ile kullanıcı adı ve şifreyi tek seferde ilgili kişiye iletebilirsiniz. Şifre alanını boş bırakırsanız şifre değişmez.' },
  { ico: 'search', t: 'Arama ve süzme', d: 'Arama kutusu ad ve kullanıcı adında anında arar; "/" tuşu aramaya odaklanır. "Yetkisiz" süzgeci hiçbir sayfaya erişemeyen hesapları bulur.' },
  { ico: 'crown', t: 'Yönetici hesabı', d: 'Yönetici hesabı silinemez, yetkileri kısıtlanamaz ve her zaman tüm sayfalara erişir. Yalnızca şifresi değiştirilebilir.' },
  { ico: 'trash', t: 'Kullanıcı silme', d: 'Kullanıcı satırındaki çöp kutusuna basın; onay penceresinde kimin silineceği yazılır. Silinen kişi artık panele giremez.' },
];

export function HelpBody() {
  return (
    <div className="us-help-list">
      {TIPS.map(({ ico, t, d }) => {
        const Icon = I[ico];
        return (
          <div key={t} className="us-help-item">
            <span className="us-help-ico"><Icon size={18} /></span>
            <div><b>{t}</b><p>{d}</p></div>
          </div>
        );
      })}
    </div>
  );
}

/** Sayfa yardımı: üst menüdeki yardım düğmesi (openPageHelp), F1 listesi ve sayfa içi düğme. */
export default function HelpSheet() {
  const [open, setOpen] = useState(false);
  const [id] = useState(createHelpId);

  useEffect(() => {
    registerSection(id, 'Kullanıcı Yönetimi', <HelpBody />);
    return () => unregisterSection(id);
  }, [id]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('pageHelpAvailable', { detail: true }));
    const onOpen = () => setOpen(true);
    window.addEventListener('openPageHelp', onOpen);
    return () => {
      window.dispatchEvent(new CustomEvent('pageHelpAvailable', { detail: false }));
      window.removeEventListener('openPageHelp', onOpen);
    };
  }, []);

  return (
    <>
      <button type="button" className="us-ib us-help-btn" onClick={() => setOpen(true)} title="Nasıl kullanılır? (F1)" aria-label="Nasıl kullanılır">
        <I.help size={20} />
      </button>
      {open && (
        <Layer variant="sheet" onClose={() => setOpen(false)}>
          <div className="adm-sheet us-help-sheet" role="dialog" aria-modal="true" aria-label="Nasıl kullanılır">
            <span className="adm-grip" />
            <div className="adm-sheet-head">
              <div><h2>Kullanıcılar nasıl kullanılır?</h2><p>Kısa bir rehber</p></div>
              <button type="button" className="adm-x" onClick={() => setOpen(false)} aria-label="Kapat"><I.x size={18} /></button>
            </div>
            <div className="adm-sheet-body"><HelpBody /></div>
          </div>
        </Layer>
      )}
    </>
  );
}
