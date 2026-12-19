import { I } from './icons';

function Tip({ icon, title, children }) {
  const Ico = I[icon];
  return (
    <div className="pr-help-tip">
      <span className="pr-help-ico"><Ico size={19} /></span>
      <div><b>{title}</b><p>{children}</p></div>
    </div>
  );
}

// Sayfa yardımı (masaüstü)
export function PageHelp() {
  return (
    <div className="pr-help">
      <Tip icon="plus" title="Yeni ürün eklemek">Tablonun en üstündeki <strong>mavi tonlu satıra</strong> yazın: ad ve fiyat yeterlidir. <strong>Enter</strong> ekler, <strong>Tab</strong> sonraki kutuya geçer, <strong>Esc</strong> satırı temizler. Eklenince imleç ilk kutuya döner ve yeni ürün listede kısa süre parlar.</Tip>
      <Tip icon="pencil" title="Ürünü değiştirmek">Değiştirmek istediğiniz hücreye <strong>tıklayın</strong> (ya da ok tuşlarıyla gidip yazmaya başlayın), <strong>Enter</strong> kaydeder ve bir alt satıra iner, <strong>Esc</strong> vazgeçer. KDV, birim, kategori, marka ve iskonto hücreleri küçük bir liste açar.</Tip>
      <Tip icon="check" title="Stok durumu">Satırın sağındaki anahtara tıklayarak ürünü <strong>Var</strong> / <strong>Yok</strong> yapabilirsiniz. Stokta olmayan ürünler müşteri ekranında soluk görünür.</Tip>
      <Tip icon="sliders" title="Kategori, birim, marka, KDV">Üstteki <strong>Düzenle</strong> menüsünden bu tanımları ekleyin, değiştirin ya da silin.</Tip>
      <Tip icon="upload" title="Excel&apos;den yükleme">Hazır bir fiyat listeniz varsa <strong>Excel&apos;den yükle</strong> ile topluca aktarın. Aynı stok kodlu ürünler güncellenir, yeniler eklenir.</Tip>
      <Tip icon="layers" title="Fiyat listeleri">Üstteki sekmelerle <strong>Varsayılan</strong> fiyatlar ile ek fiyat listeleri arasında geçiş yapın; <strong>+</strong> ile yeni liste oluşturun.</Tip>
      <Tip icon="search" title="Klavye kısayolları">Klavyede <strong>/</strong> tuşu aramaya, <strong>N</strong> tuşu yeni ürün satırına hemen odaklanır; ok tuşlarıyla hücreler arasında gezinirsiniz. Aramak için ürün adı, stok kodu, barkod ya da marka yazabilirsiniz.</Tip>
    </div>
  );
}

// Sayfa yardımı (telefon)
export function PageHelpMobile() {
  return (
    <div className="pr-help">
      <Tip icon="plus" title="Yeni ürün">Sağ alttaki <strong>+</strong> düğmesine dokunun, formu doldurup <strong>Kaydet</strong>&apos;e basın.</Tip>
      <Tip icon="pencil" title="Ürünü düzenlemek">Ürün kartına dokunun, alttan açılan sayfada değiştirip <strong>Kaydet</strong>&apos;e basın. Silmek için aynı sayfadaki çöp kutusunu kullanın.</Tip>
      <Tip icon="check" title="Stok durumu">Kartın sağındaki anahtara dokunarak ürünü <strong>Var</strong> / <strong>Yok</strong> yapın.</Tip>
      <Tip icon="sliders" title="Kategori, birim, marka, KDV">Üstteki <strong>Düzenle</strong> menüsünden yönetin.</Tip>
    </div>
  );
}

// Bölüm yardımı (liste kartı yanındaki yardım düğmesi ve F1)
export function SectionHelp() {
  return <PageHelp />;
}
