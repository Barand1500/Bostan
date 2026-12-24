/* Ayarlar bölümlerinin tanımı: gezgin, arama ve yardım bunu kullanır */

export const GROUPS = [
  { id: 'magaza', title: 'Mağaza' },
  { id: 'fiyat', title: 'Fiyatlandırma' },
  { id: 'katalog', title: 'Katalog' },
  { id: 'sistem', title: 'Sistem' },
];

export const SECTIONS = [
  { id: 'firma',    group: 'magaza',  icon: 'store',    title: 'Firma ve Marka',          desc: 'Ad, logo, favicon',
    words: ['site adı', 'isim', 'logo', 'favicon', 'simge', 'ikon', 'varsayılan ürün görseli', 'resim', 'sıfırla', 'kimlik'] },
  { id: 'musteri',  group: 'magaza',  icon: 'layout',   title: 'Müşteri Ekranı',          desc: 'Ürün kartında görünen bilgiler',
    words: ['görünüm', 'ürün kartı', 'gösterim', 'portal', 'liste', '3d', 'mağaza', 'yürü'] },
  { id: 'siparis',  group: 'magaza',  icon: 'cart',     title: 'Sipariş Kanalları',       desc: 'E-posta, WhatsApp, sepet notu',
    words: ['sipariş', 'sepet', 'mail', 'e-posta', 'eposta', 'whatsapp', 'telefon', 'not', 'bildirim'] },
  { id: 'kart',     group: 'magaza',  icon: 'qr',       title: 'Firma Kartı ve QR',       desc: 'Herkese açık sayfa, QR kod',
    words: ['kart', 'vizit', 'kartvizit', 'qr', 'karekod', 'herkese açık', 'paylaş', 'bağlantı', 'link', 'adres', 'site adresi', 'alan adı', 'domain', 'fiyat listesi', 'katalog'] },
  { id: 'para',     group: 'fiyat',   icon: 'coins',    title: 'Para Birimleri ve Kurlar', desc: 'Döviz, TCMB kuru',
    words: ['döviz', 'kur', 'dolar', 'euro', 'tcmb', 'usd', 'eur', 'tl', 'para birimi', 'sterlin'] },
  { id: 'fiyat',    group: 'fiyat',   icon: 'tag',      title: 'Fiyat Tanımları',         desc: 'Toptan, bayi gibi fiyat grupları',
    words: ['fiyat tipi', 'fiyat listesi', 'toptan', 'bayi', 'vip', 'tarih', 'grup'] },
  { id: 'iskonto',  group: 'fiyat',   icon: 'layers',   title: 'İndirim Öncelik Sırası',  desc: 'Hangi iskonto önce uygulanır',
    words: ['iskonto', 'indirim', 'öncelik', 'sıra', 'oran'] },
  { id: 'kategori', group: 'katalog', icon: 'folder',   title: 'Kategoriler',             desc: 'Ağaç, alt kategori, sıralama',
    words: ['kategori', 'alt kategori', 'üst kategori', 'grup', 'sırala', 'ağaç'] },
  { id: 'marka',    group: 'katalog', icon: 'bookmark', title: 'Markalar',                desc: 'Marka listesi ve logolar',
    words: ['marka', 'logo', 'üretici', 'sırala'] },
  { id: 'gorsel',   group: 'sistem',  icon: 'image',    title: 'Görsel Saklama',          desc: 'Veritabanı veya dosya sistemi',
    words: ['görsel', 'resim', 'fotoğraf', 'saklama', 'depolama', 'dosya', 'veritabanı', 'taşı', 'migrasyon'] },
  { id: 'yedek',    group: 'sistem',  icon: 'database', title: 'Yedekleme',               desc: 'SQL yedeği al / geri yükle',
    words: ['yedek', 'yedekle', 'geri yükle', 'sql', 'indir', 'restore', 'backup'] },
  { id: 'lisans',   group: 'sistem',  icon: 'shield',   title: 'Lisans',                  desc: 'Durum ve anahtar', adminOnly: true, lazy: true,
    words: ['lisans', 'anahtar', 'key', 'süre', 'demo', 'güvenlik', 'kullanıcı limiti'] },
];

/** Arama dizini: bölüm başlıkları + alan düzeyinde girdiler (anchor = sayfadaki öğe kimliği) */
export const FIELD_INDEX = [
  { section: 'firma', label: 'Site Adı', anchor: 'st-f-siteadi' },
  { section: 'firma', label: 'Logo', anchor: 'st-f-logo' },
  { section: 'firma', label: 'Favicon', anchor: 'st-f-favicon' },
  { section: 'firma', label: 'Varsayılan Ürün Görseli', anchor: 'st-f-varsayilan' },
  { section: 'firma', label: 'Kimliği Varsayılana Sıfırla', anchor: 'st-f-sifirla' },
  { section: 'musteri', label: 'Stok Kodu Göster', anchor: 'st-f-gor-stok_kodu' },
  { section: 'musteri', label: 'Barkod Göster', anchor: 'st-f-gor-barkod' },
  { section: 'musteri', label: 'Koli İçi Adet Göster', anchor: 'st-f-gor-koli_ici_adet' },
  { section: 'musteri', label: 'Gramaj Göster', anchor: 'st-f-gor-adet_gr' },
  { section: 'musteri', label: 'Ürün Açıklaması Göster', anchor: 'st-f-gor-aciklama' },
  { section: 'musteri', label: 'Stok Miktarı Göster', anchor: 'st-f-gor-stok_miktari' },
  { section: 'musteri', label: 'KDV Oranı Göster', anchor: 'st-f-gor-kdv' },
  { section: 'musteri', label: 'Son Güncelleme Tarihi Göster', anchor: 'st-f-gor-son_guncelleme' },
  { section: 'musteri', label: '3D Mağaza Açık / Kapalı', anchor: 'st-f-gor-magaza3d' },
  { section: 'siparis', label: 'Sipariş E-postası', anchor: 'st-f-eposta' },
  { section: 'siparis', label: 'WhatsApp Numarası', anchor: 'st-f-whatsapp' },
  { section: 'siparis', label: 'Sepet Notu', anchor: 'st-f-not' },
  { section: 'kart', label: 'Firma Sayfası Açık / Kapalı', anchor: 'st-f-kartacik' },
  { section: 'kart', label: 'Site Adresi (QR için)', anchor: 'st-f-kartadres' },
  { section: 'kart', label: 'Tanıtım Yazısı', anchor: 'st-f-karttanitim' },
  { section: 'kart', label: 'QR Kodu İndir', anchor: 'st-f-kartqr' },
  { section: 'para', label: 'Kurları TCMB\'den Güncelle', anchor: 'st-f-kurguncelle' },
  { section: 'fiyat', label: 'Yeni Fiyat Tanımı Ekle', anchor: 'st-f-fiyatekle' },
  { section: 'iskonto', label: 'İskonto Öncelik Sırası', anchor: 'st-f-iskonto' },
  { section: 'kategori', label: 'Yeni Kategori Ekle', anchor: 'st-f-kategoriekle' },
  { section: 'kategori', label: 'Kategori Sıralaması', anchor: 'st-f-siralama' },
  { section: 'marka', label: 'Yeni Marka Ekle', anchor: 'st-f-markaekle' },
  { section: 'marka', label: 'Marka Sıralaması', anchor: 'st-f-markasira' },
  { section: 'gorsel', label: 'Görsel Saklama Yöntemi', anchor: 'st-f-saklama' },
  { section: 'yedek', label: 'SQL Yedeği İndir', anchor: 'st-f-yedekindir' },
  { section: 'yedek', label: 'Yedekten Geri Yükle', anchor: 'st-f-yedekyukle' },
  { section: 'lisans', label: 'Lisans Anahtarı', anchor: 'st-f-lisansanahtar' },
];

/* Yardım içeriği (sayfa yardımı, bölüm yardımı ve F1 listesi aynı kaynaktan beslenir) */
export const HELP = {
  firma: [
    { ico: 'store', t: 'Site adı', d: 'Yükleme ekranında, üst menüde ve tarayıcı sekmesinde görünür. Değişiklik tüm kullanıcılar için geçerlidir.' },
    { ico: 'image', t: 'Logo ve favicon', d: 'Görseli kutuya sürükleyin ya da seçin. Logo en fazla 500 KB, favicon 200 KB olabilir; büyük görseller kendiliğinden küçültülür. Üstteki önizleme sonucu hemen gösterir.' },
    { ico: 'package', t: 'Varsayılan ürün görseli', d: 'Resmi olmayan ürünlerde gösterilecek simge ya da kendi yüklediğiniz görsel.' },
    { ico: 'refresh', t: 'Sıfırlama', d: 'Tehlikeli bölgedeki düğme ad, logo ve favicon\'u ilk haline döndürür. Geri alınamaz.' },
  ],
  musteri: [
    { ico: 'eye', t: 'Bilgileri aç / kapat', d: 'Müşteri portalında ürün kartlarında ve listede hangi ek bilgilerin görüneceğini seçin. İsim, fiyat, birim ve görsel her zaman görünür.' },
    { ico: 'layout', t: 'Canlı önizleme', d: 'Örnek kart, seçimlerinizi anında yansıtır. Kaydet\'e basana kadar müşteriler değişikliği görmez.' },
  ],
  siparis: [
    { ico: 'mail', t: 'E-posta', d: 'Sipariş tablo halinde bu adres(ler)e gelir. Birden fazla adresi virgülle ayırabilirsiniz; e-postayı yanıtlarsanız cevap müşteriye gider.' },
    { ico: 'phone', t: 'WhatsApp', d: 'Müşterinin WhatsApp\'ında sipariş listesi bu numaraya hazır mesaj olarak açılır. Boş bırakırsanız seçenek gösterilmez.' },
    { ico: 'note', t: 'Sepet notu', d: 'Sepette müşteriye gösterilen kısa bilgi (örn. teslimat saati). İsteğe bağlıdır.' },
  ],
  kart: [
    { ico: 'qr', t: 'Firma kartı nedir?', d: 'Herkese açık, giriş istemeyen sade bir sayfadır: firma bilgileriniz ve güncel fiyat listesi. QR kodu okutan ya da bağlantıyı açan herkes görür.' },
    { ico: 'globe', t: 'Site adresi', d: 'Müşterilerin siteye girdiği tam adrestir (örn. siparis.firma.com). QR kod bu adrese göre üretilir; adres sonradan değişirse basılı QR\'ları yenilemeniz gerekir.' },
    { ico: 'tag', t: 'Hangi fiyatlar görünür?', d: 'Yalnızca genel fiyatlar: ürün, kategori ve marka iskontoları uygulanır; müşteriye özel fiyatlar ve müşteri iskontosu hiçbir zaman görünmez.' },
    { ico: 'eye', t: 'Aç / kapat', d: 'Sayfa kapalıyken bağlantı "yayında değil" mesajı gösterir. Fiyatları gizleyip yalnızca katalog olarak da yayınlayabilirsiniz.' },
    { ico: 'printer', t: 'QR\'ı kullanma', d: 'PNG olarak indirip fatura, poşet, araç ya da vitrine koyabilir; "Kartı yazdır" ile hazır A5 kart çıktısı alabilirsiniz.' },
  ],
  para: [
    { ico: 'coins', t: 'Para birimi ekleme', d: '"Ekle" ile ad, kısa ad (USD) ve sembol girin. Kur tipini TCMB (otomatik) seçerseniz güncel kur kendiliğinden gelir.' },
    { ico: 'globe', t: 'Manuel ya da TCMB', d: 'Manuel kurda değeri kendiniz yazarsınız. TCMB seçerseniz kur otomatik güncellenir; Alış/Satış ve Efektif türlerinden birini seçebilirsiniz.' },
    { ico: 'refresh', t: 'Kur güncelleme', d: '"Kurları güncelle" tüm TCMB kurlarını tek seferde çeker; satırdaki yenile düğmesi yalnızca o birimi günceller.' },
    { ico: 'trash', t: 'Silme', d: 'Bir para birimi silinirse onunla etiketli ürünlerin fiyatları Türk Lirası\'na döner.' },
  ],
  fiyat: [
    { ico: 'tag', t: 'Fiyat tanımı nedir?', d: 'Müşterilere uygulanan fiyat grubudur: "Toptan", "Bayi", "VIP" gibi. Müşteriler sayfasından müşterilere atanır.' },
    { ico: 'calendar', t: 'Geçerlilik tarihi', d: 'Başlangıç ve bitiş isteğe bağlıdır. Rozet; aktif, yakında, süresi doldu ya da süresiz olduğunu gösterir.' },
    { ico: 'trash', t: 'Silme', d: 'Silinen tanıma atanmış müşterilerin fiyat tipi otomatik temizlenir.' },
  ],
  iskonto: [
    { ico: 'layers', t: 'Sıralama mantığı', d: 'Bir ürüne birden fazla iskonto tanımlıysa sistem listeyi yukarıdan aşağıya tarar; ilk bulunan iskonto uygulanır.' },
    { ico: 'star', t: 'Sabit ilk sıra', d: 'Müşteriye atanmış özel fiyat listesi her zaman en yüksek önceliktedir ve sıralamanın dışındadır.' },
    { ico: 'warn', t: 'Önemli', d: 'Kaydettiğiniz sıralama müşteri portalındaki tüm fiyat görüntülemelerini anında etkiler; kaydetmeden önce onay istenir.' },
  ],
  kategori: [
    { ico: 'plus', t: 'Ekleme', d: 'Adı yazıp Ekle\'ye basın. Alt kategori için üst kategoriyi seçin ya da satırdaki + düğmesini kullanın.' },
    { ico: 'sort', t: 'Sıralama', d: 'Aynı seviyedeki kategorileri oklarla (masaüstünde sürükleyerek) sıralayın. Sıralama değişince alttaki çubuktan kaydedin.' },
    { ico: 'edit', t: 'Düzenleme', d: 'Kalem düğmesiyle ad ve üst kategori değiştirilir. Silince ürünler etkilenmez, yalnızca bağlantı kopar.' },
  ],
  marka: [
    { ico: 'plus', t: 'Ekleme', d: 'Marka adını yazın; isterseniz soldaki kutuya logo yükleyin. Logolar müşteri ekranında görünür.' },
    { ico: 'sort', t: 'Sıralama', d: 'Oklarla (masaüstünde sürükleyerek) sıralayın; sonra alttaki çubuktan kaydedin.' },
  ],
  gorsel: [
    { ico: 'database', t: 'Veritabanı', d: 'Görseller veritabanına yazılır. Kurulum gerektirmez ama çok görselde veritabanı büyür.' },
    { ico: 'folder', t: 'Dosya sistemi', d: 'Görseller sunucudaki uploads klasörüne kaydedilir; veritabanı küçük kalır, sayfalar hızlanır.' },
    { ico: 'refresh', t: 'Yöntem değiştirme', d: 'Geçerken "görselleri taşı" seçeneğiyle eski görseller yeni yere aktarılır.' },
  ],
  yedek: [
    { ico: 'download', t: 'SQL yedeği', d: 'Tüm tablolar, görseller ve veriler tek bir .sql dosyasına indirilir. Düzenli almanız önerilir.' },
    { ico: 'upload', t: 'Geri yükleme', d: 'Daha önce aldığınız yedeği yükleyebilirsiniz. Mevcut veriler silinip yedekle değiştirilir; geri alınamaz, yönetici hesabı korunur.' },
  ],
  lisans: [
    { ico: 'shield', t: 'Lisans durumu', d: 'Lisansın geçerlilik, süre ve paket bilgileri burada görünür. "Durumu yenile" lisans sunucusundan güncel durumu çeker.' },
    { ico: 'key', t: 'Lisans anahtarı', d: 'Yeni anahtar kaydedilmeden önce doğrulanır; geçersiz anahtar kaydedilmez.' },
  ],
};
