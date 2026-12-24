import { useEffect, useState } from 'react';
import { createHelpId, registerSection, unregisterSection } from '../../utils/helpRegistry';
import { I } from './icons';
import Layer from './Layer';

const TIPS_DESKTOP = [
  { ico: 'plus', t: 'Yeni Kullanıcı Ekleme', d: 'Tablonun en üstündeki satıra Ad Soyad yazın; kullanıcı adı otomatik önerilir. Şifreyi zar simgesiyle üretebilir, Enter ile ekleyebilirsiniz.' },
  { ico: 'edit', t: 'Bilgi Değiştirme', d: 'Ad Soyad, Kullanıcı Adı veya Şifre hücresine tıklayarak doğrudan düzenleyin; Enter veya dışarı tıklama kaydeder.' },
  { ico: 'shield', t: 'Yetkileri Tek Tıkla Değiştirme', d: 'Tablodaki anahtarlar kullanıcının girebildiği sayfaları gösterir. Değişiklik anında kaydedilir ve alttaki Geri Al ile döndürülebilir.' },
  { ico: 'search', t: 'Arama ve Süzme', d: 'Arama kutusu ad ve kullanıcı adında Türkçe duyarsız arar; "/" tuşu aramaya odaklanır. Yetkisiz süzgeci hiçbir sayfaya erişemeyen hesapları bulur.' },
  { ico: 'crown', t: 'Yönetici Hesabı', d: 'Yönetici hesabı silinemez, yetkileri kısıtlanamaz ve her zaman tüm sayfalara erişir. Yalnızca şifresi değiştirilebilir.' },
  { ico: 'trash', t: 'Kullanıcı Silme', d: 'Satır sağındaki çöp kutusuna basın; onay penceresinde kimin silineceği yazılır. Silinen kişi artık panele giremez.' },
];

const TIPS_MOBILE = [
  { ico: 'plus', t: 'Yeni Kullanıcı Ekleme', d: 'Sağ alttaki + düğmesine dokunun. Ad yazdıkça kullanıcı adı önerilir; şifreyi zar simgesiyle üretebilirsiniz.' },
  { ico: 'shield', t: 'Yetkileri Tek Tıkla Değiştirme', d: 'Karttaki anahtarlara dokunarak sayfa erişimlerini açıp kapatabilirsiniz. Alttaki Geri Al ile son işlemi geri alabilirsiniz.' },
  { ico: 'key', t: 'Şifre ve Bilgi Paylaşımı', d: 'Kullanıcı kartına dokunup şifreyi görebilir veya giriş bilgilerini tek tıkla kopyalayabilirsiniz. Şifre alanını boş bırakırsanız değişmez.' },
  { ico: 'search', t: 'Arama ve Süzme', d: 'Üstteki arama kutusundan ad veya kullanıcı adı arayın; altındaki seçiciyle listeyi süzün.' },
  { ico: 'crown', t: 'Yönetici Hesabı', d: 'Yönetici hesabı silinemez ve tüm sayfalara erişir; yalnızca şifresi güncellenebilir.' },
];

export function HelpBody({ isMobile = false }) {
  const tips = isMobile ? TIPS_MOBILE : TIPS_DESKTOP;
  return (
    <div className="us-help-list">
      {tips.map(({ ico, t, d }) => {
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
export default function HelpSheet({ isMobile = false }) {
  const [open, setOpen] = useState(false);
  const [id] = useState(createHelpId);

  useEffect(() => {
    registerSection(id, 'Kullanıcı Yönetimi', <HelpBody isMobile={isMobile} />);
    return () => unregisterSection(id);
  }, [id, isMobile]);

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
      <button type="button" className="us-ib us-help-btn" onClick={() => setOpen(true)} title={isMobile ? 'Nasıl kullanılır?' : 'Nasıl kullanılır? (F1)'} aria-label="Nasıl kullanılır">
        <I.help size={20} />
      </button>
      {open && (
        <Layer variant="center" onClose={() => setOpen(false)}>
          <div className="adm-sheet us-help-sheet" role="dialog" aria-modal="true" aria-label="Kullanıcılar nasıl kullanılır?">
            <span className="adm-grip" />
            <div className="adm-sheet-head">
              <div><h2>Kullanıcılar Nasıl Kullanılır?</h2><p>Kısa bir rehber</p></div>
              <button type="button" className="adm-x" onClick={() => setOpen(false)} aria-label="Kapat"><I.x size={18} /></button>
            </div>
            <div className="adm-sheet-body"><HelpBody isMobile={isMobile} /></div>
            <div className="us-help-foot">
              {!isMobile && <span className="us-help-key"><kbd>F1</kbd> ile de açabilirsiniz</span>}
              <button type="button" className="adm-btn us-help-ok" onClick={() => setOpen(false)}>Anladım</button>
            </div>
          </div>
        </Layer>
      )}
    </>
  );
}
