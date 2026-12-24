import { createContext, useContext, useState, useEffect } from 'react';
import { resolveGorselUrl } from '../utils/gorselUrl';

const API_URL = "/api"; // Production: Aynı domain üzerinden

const mapCustomerRow = (c) => ({
  id: c.id,
  name: c.ad_soyad,
  taxId: c.vkn_tc,
  phone: c.telefon,
  email: c.eposta,
  password: c.sifre,
  discount: c.iskonto_orani || '0',
  address: c.adres,
  createdAt: c.kayit_tarihi,
  fiyatTanimlariId: c.fiyat_tanimlari_id ? parseInt(c.fiyat_tanimlari_id) : null
});

const mapPriceRow = (f) => ({
  id: f.id,
  fiyat_tanimi_id: f.fiyat_tanimi_id,
  fiyat_tanimi_adi: f.fiyat_tanimi_adi || null,
  varsayilan: Number(f.varsayilan) === 1,
  urun_id: f.urun_id,
  birim_id: f.birim_id,
  birim_adi: f.birim_adi || '',
  koli_ici_adet: f.koli_ici_adet,
  carpan: parseFloat(f.carpan) > 0 ? parseFloat(f.carpan) : 1,
  fiyat: parseFloat(f.fiyat) || 0,
  para_birimi_id: f.para_birimi_id || 1,
  sembol: f.sembol || '₺',
  kisa_ad: f.kisa_ad || 'TRY',
  kur: parseFloat(f.kur) || 1,
  kur_turu: f.kur_turu || null,
  kdv_oran_id: f.kdv_oran_id || null,
  kdv_oran: f.kdv_oran != null ? parseFloat(f.kdv_oran) : null,
  kdv_dahil: f.kdv_dahil != null ? Number(f.kdv_dahil) : null,
  iskonto_tipi: f.iskonto_tipi || null,
  iskonto_orani: f.iskonto_orani != null && String(f.iskonto_orani).trim() !== '' ? String(f.iskonto_orani).trim() : null,
  barkod: f.barkod || null,
  adet_gr: f.adet_gr != null ? parseFloat(f.adet_gr) : null,
});

const mapMarkaRow = (m) => ({ ...m, gorsel: resolveGorselUrl(m.gorsel), iskontoOrani: m.iskonto_orani != null ? String(m.iskonto_orani) : null, iskontoTipi: m.iskonto_tipi || null });
const mapCategoryRow = (c) => ({ id: c.id, name: c.kategori_adi, kategori_adi: c.kategori_adi, sira: c.sira || 0, parentId: c.ust_kategori_id, iskontoOrani: c.iskonto_orani != null ? String(c.iskonto_orani) : null, iskontoTipi: c.iskonto_tipi || null });
const SETTINGS_DEFAULTS = { site_adi: 'Bostan Manav', logo: '', favicon: '', varsayilan_gorsel_tipi: 'elma', varsayilan_gorsel_url: '' };

const mapProductRow = (p) => {
  const fiyatlar = Array.isArray(p.fiyatlar) ? p.fiyatlar.map(mapPriceRow) : [];
  const primary = fiyatlar[0] || null;
  const allBarcodes = [...new Set([
    p.barkod,
    ...fiyatlar.map((f) => f.barkod),
  ].filter(Boolean))];
  return {
    id: p.id,
    name: p.urun_adi,
    price: primary ? primary.fiyat : (parseFloat(p.fiyat) || 0),
    carpan: primary ? primary.carpan : (parseFloat(p.carpan) > 0 ? parseFloat(p.carpan) : 1),
    primaryFiyatId: primary ? primary.id : (p.primary_fiyat_id || null),
    fiyatlar,
    birimId: primary ? primary.birim_id : (p.birim_id || null),
    unit: primary ? primary.birim_adi : p.birim_adi,
    koliIciAdet: p.koli_ici_adet,
    categoryIds: p.kategori_ids || [],
    image: resolveGorselUrl(p.gorsel_yolu),
    inStock: p.stok_durumu === 1 || p.stok_durumu === true,
    updatedAt: p.guncelleme_tarihi,
    lastInfoChange: p.bilgi_guncelleme_tarihi || null,
    lastPriceChange: p.son_fiyat_degisimi || p.fiyat_guncelleme_tarihi || null,
    createdAt: p.created_at || p.olusturma_tarihi || null,
    para_birimi_id: primary ? primary.para_birimi_id : (p.para_birimi_id || 1),
    pbKisaAd: primary ? primary.kisa_ad : (p.pb_kisa_ad || 'TRY'),
    pbSembol: primary ? primary.sembol : (p.pb_sembol || '₺'),
    pbKur: primary ? primary.kur : (parseFloat(p.pb_kur) || 1),
    pbKurTuru: primary ? primary.kur_turu : (p.pb_kur_turu || null),
    markaId: p.marka_id || null,
    markaAd: p.marka_ad || null,
    markaGorsel: resolveGorselUrl(p.marka_gorsel) || null,
    kdvOranId: primary ? primary.kdv_oran_id : (p.kdv_oran_id || null),
    kdvOrani: primary ? primary.kdv_oran : (p.kdv_orani !== undefined ? p.kdv_orani : null),
    kdvDahil: primary ? primary.kdv_dahil : (p.kdv_dahil !== undefined ? p.kdv_dahil : null),
    stokKodu: p.stok_kodu || null,
    barkod: primary ? primary.barkod : (p.barkod || null),
    allBarcodes,
    adetGr: primary ? primary.adet_gr : (p.adet_gr != null ? parseFloat(p.adet_gr) : null),
    stokMiktari: p.stok_miktari != null ? parseFloat(p.stok_miktari) : null,
    aciklama: p.aciklama || null,
    iskontoOrani: primary ? primary.iskonto_orani : (p.iskonto_orani != null ? String(p.iskonto_orani) : null),
    iskontoTipi: primary ? primary.iskonto_tipi : (p.iskonto_tipi || null),
  };
};

const DataContext = createContext(null);

export function DataProvider({ children }) {
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [users, setUsers] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [units, setUnits] = useState([]);
  const [markalar, setMarkalar] = useState([]);
  const [kdvOranlari, setKdvOranlari] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [apiError, setApiError] = useState(null);
  const [siteSettings, setSiteSettings] = useState(() => {
    try {
      const saved = localStorage.getItem('siteSettings');
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      return (parsed && typeof parsed === 'object') ? parsed : null;
    } catch { return null; }
  });

  // VERILERI API'DEN CEK
  useEffect(() => {
    const fetchData = async () => {
      console.log('🔄 DataContext fetchData başladı...');
      try {
        // --- Kritik veri: bunlar bitince loading kalkar ---
        console.log('📡 API istekleri gönderiliyor...');
        const [catsRes, prodsRes, unitsRes, settingsRes, markalarRes, kdvRes] = await Promise.all([
          fetch(`${API_URL}/kategoriler`),
          fetch(`${API_URL}/urunler`),
          fetch(`${API_URL}/birimler`),
          fetch(`${API_URL}/ayarlar`),
          fetch(`${API_URL}/markalar`),
          fetch(`${API_URL}/kdv-oranlari`)
        ]);

        const cats = await catsRes.json();
        const prods = await prodsRes.json();
        const brm = await unitsRes.json();
        const settings = settingsRes.ok ? await settingsRes.json() : {};
        const mrk = markalarRes.ok ? await markalarRes.json() : [];
        const kdv = kdvRes.ok ? await kdvRes.json() : [];
        setMarkalar(Array.isArray(mrk) ? mrk.map(mapMarkaRow) : []);
        setKdvOranlari(Array.isArray(kdv) ? kdv : []);
        if (settings && typeof settings === 'object') {
          const merged = { ...SETTINGS_DEFAULTS, ...settings };
          setSiteSettings(merged);
          try { localStorage.setItem('siteSettings', JSON.stringify(merged)); } catch {}
        }

        setCategories(Array.isArray(cats) ? cats.map(mapCategoryRow) : []);
        setProducts(Array.isArray(prods) ? prods.map(mapProductRow) : []);
        setUnits(Array.isArray(brm) ? brm.map(b => ({ id: b.id, name: b.birim_adi })) : []);

        // 🔍 DEBUG: API verilerini logla
        console.log('🔍 DataContext API Yüklendi:');
        console.log('  ✅ Kategoriler:', cats?.length || 0);
        console.log('  ✅ Ürünler:', prods?.length || 0);
        console.log('  ✅ Birimler:', brm?.length || 0);
        console.log('  ✅ Markalar:', mrk?.length || 0);
        if (!Array.isArray(cats) || cats.length === 0) console.error('❌ Kategoriler boş!');
        if (!Array.isArray(prods) || prods.length === 0) console.error('❌ Ürünler boş!');
        if (!Array.isArray(brm) || brm.length === 0) console.error('❌ Birimler boş!');

        // Loading bitti — kullanıcı artık sayfayı görebilir
        console.log('✅ setLoading(false) çağrılıyor...');
        setLoading(false);

        // --- İkincil veri: arkaplanda yükle (admin panel için) ---
        Promise.all([
          fetch(`${API_URL}/musteriler`),
          fetch(`${API_URL}/personeller`)
        ]).then(async ([custsRes, staffRes]) => {
          const cust = await custsRes.json();
          const staff = await staffRes.json();
          setCustomers(Array.isArray(cust) ? cust.map(mapCustomerRow) : []);
          setUsers(Array.isArray(staff) ? staff.map(s => ({ 
            id: s.id, 
            contact: s.ad_soyad, 
            username: s.kullanici_adi,
            password: s.sifre,
            allowedPages: s.yetkiler || []
          })) : []);
        }).catch(() => {});

      } catch (error) {
        console.error("❌ DataContext Veri Yükleme Hatası:");
        console.error("  - Hata Mesajı:", error.message);
        console.error("  - Stack:", error.stack);
        console.error("  - API URL:", API_URL);
        setApiError('Sunucuya bağlanılamadı. Backend\'in çalıştığından ve .env dosyasının doğru ayarlandığından emin olun.');
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const refetchCustomers = async () => {
    try {
      const res = await fetch(`${API_URL}/musteriler`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const cust = await res.json();
      setCustomers(Array.isArray(cust) ? cust.map(mapCustomerRow) : []);
    } catch { setApiError('Müşteri listesi yenilenemedi.'); }
  };

  // Başarılıysa true döner; hata olursa mevcut veri kalır ve false döner
  const refetchProducts = async () => {
    try {
      const res = await fetch(`${API_URL}/urunler`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const prods = await res.json();
      setProducts(Array.isArray(prods) ? prods.map(mapProductRow) : []);
      return true;
    } catch { return false; }
  };

  /*
   * Müşteri ekranı için bütün katalog: ürünler, reyonlar (indirimleriyle), markalar (indirimleriyle) ve ayarlar
   * (indirim öncelik sırası, görünüm). Hepsi gelirse birlikte uygulanır ve true döner; biri bile gelmezse
   * hiçbir şey değişmez ve false döner ("fiyatlar güncel" yazısı buna göre söner).
   */
  const refetchCatalog = async () => {
    try {
      const [prodsRes, catsRes, markalarRes, settingsRes] = await Promise.all([
        fetch(`${API_URL}/urunler`), fetch(`${API_URL}/kategoriler`), fetch(`${API_URL}/markalar`), fetch(`${API_URL}/ayarlar`),
      ]);
      if (![prodsRes, catsRes, markalarRes, settingsRes].every(r => r.ok)) return false;
      const [prods, cats, mrk, settings] = await Promise.all([prodsRes.json(), catsRes.json(), markalarRes.json(), settingsRes.json()]);
      if (!Array.isArray(prods) || !Array.isArray(cats) || !Array.isArray(mrk)) return false;
      setProducts(prods.map(mapProductRow));
      setCategories(cats.map(mapCategoryRow));
      setMarkalar(mrk.map(mapMarkaRow));
      if (settings && typeof settings === 'object') {
        const merged = { ...SETTINGS_DEFAULTS, ...settings };
        setSiteSettings(merged);
        try { localStorage.setItem('siteSettings', JSON.stringify(merged)); } catch { /* depolama dolu */ }
      }
      return true;
    } catch { return false; }
  };

  // CATEGORIES
  const addCategory = async (name, parentId = null) => {
    try {
      const res = await fetch(`${API_URL}/kategoriler`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kategori_adi: name, ust_kategori_id: parentId })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setCategories(prev => [...prev, { 
        id: data.id, 
        name: data.kategori_adi, 
        kategori_adi: data.kategori_adi,
        parentId: data.ust_kategori_id ? parseInt(data.ust_kategori_id) : null,
        sira: data.sira || 0
      }]);
      return { ok: true, id: data.id };
    } catch { setApiError('Kategori eklenemedi. Sunucu bağlantısını kontrol edin.'); return { ok: false }; }
  };
  const updateCategory = async (id, name, parentId = null, iskontoOrani = undefined, iskontoTipi = undefined, sira = undefined) => {
    try {
      const body = { kategori_adi: name, ust_kategori_id: parentId ? parseInt(parentId) : null };
      if (iskontoOrani !== undefined) body.iskonto_orani = iskontoOrani;
      if (iskontoTipi !== undefined) body.iskonto_tipi = iskontoTipi;
      if (sira !== undefined) body.sira = sira;
      const res = await fetch(`${API_URL}/kategoriler/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setCategories(prev => prev.map(c => {
        if (c.id !== id) return c;
        const updated = { ...c, name, kategori_adi: name, parentId: parentId ? parseInt(parentId) : null };
        if (iskontoOrani !== undefined) updated.iskontoOrani = iskontoOrani;
        if (iskontoTipi !== undefined) updated.iskontoTipi = iskontoTipi;
        if (sira !== undefined) updated.sira = sira;
        return updated;
      }));
    } catch { setApiError('Kategori güncellenemedi. Sunucu bağlantısını kontrol edin.'); }
  };
  const deleteCategory = async (id) => {
    try {
      const res = await fetch(`${API_URL}/kategoriler/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setCategories(prev => prev.filter(c => c.id !== id));
    } catch { setApiError('Kategori silinemedi. Sunucu bağlantısını kontrol edin.'); }
  };

  // USERS (STAFF)
  const addUser = async (user) => {
    try {
      const res = await fetch(`${API_URL}/personeller`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ad_soyad: user.contact,
          kullanici_adi: user.username,
          sifre: user.password,
          yetkiler: user.allowedPages
        })
      });
      if (!res.ok) {
        let errMsg = 'Personel eklenemedi.';
        try { const d = await res.json(); errMsg = d.error || errMsg; } catch {}
        setApiError(errMsg);
        return { ok: false, error: errMsg };
      }
      const data = await res.json();
      setUsers(prev => [...prev, { 
        id: data.id, 
        contact: data.ad_soyad, 
        username: data.kullanici_adi,
        password: data.sifre,
        allowedPages: data.yetkiler || []
      }]);
      return { ok: true };
    } catch (e) {
      const msg = 'Personel eklenemedi. Sunucu bağlantısını kontrol edin.';
      setApiError(msg);
      return { ok: false, error: msg };
    }
  };
  const updateUserState = (id, updates) => {
    setUsers(prev => prev.map(u => u.id === id ? { ...u, ...updates } : u));
  };
  const updateUser = async (id, updates) => {
    const current = users.find(u => u.id === id);
    const fullData = {
        ad_soyad: updates.contact !== undefined ? updates.contact : current.contact,
        kullanici_adi: updates.username !== undefined ? updates.username : current.username,
        yetkiler: updates.allowedPages !== undefined ? updates.allowedPages : current.allowedPages
    };
    // Yeni sifre gonderilmisse ekle (hash backend'de yapilir)
    if (updates.password) fullData.sifre = updates.password;
    try {
      const res = await fetch(`${API_URL}/personeller/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fullData)
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        const msg = d.error || `Personel güncellenemedi (HTTP ${res.status}).`;
        setApiError(msg);
        return { ok: false, error: msg };
      }
      setUsers(prev => prev.map(u => u.id === id ? { ...u, ...updates } : u));
      return { ok: true };
    } catch {
      const msg = 'Personel güncellenemedi. Sunucu bağlantısını kontrol edin.';
      setApiError(msg);
      return { ok: false, error: msg };
    }
  };
  const deleteUser = async (id) => {
    if (id === 1 || id === '1') return { ok: false, error: 'Yönetici silinemez.' };
    try {
      const res = await fetch(`${API_URL}/personeller/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        const msg = d.error || `Personel silinemedi (HTTP ${res.status}).`;
        setApiError(msg);
        return { ok: false, error: msg };
      }
      setUsers(prev => prev.filter(u => u.id !== id));
      return { ok: true };
    } catch {
      const msg = 'Personel silinemedi. Sunucu bağlantısını kontrol edin.';
      setApiError(msg);
      return { ok: false, error: msg };
    }
  };

  // UNITS
  const addUnit = async (name) => {
    try {
      const res = await fetch(`${API_URL}/birimler`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ birim_adi: name })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!units.some(u => u.name === data.birim_adi)) {
        setUnits(prev => [...prev, { id: data.id, name: data.birim_adi }]);
      }
    } catch { setApiError('Birim eklenemedi. Sunucu bağlantısını kontrol edin.'); }
  };
  const updateUnit = async (id, newName) => {
    try {
      const res = await fetch(`${API_URL}/birimler/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ birim_adi: newName })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setUnits(prev => prev.map(u => u.id === id ? { ...u, name: newName } : u));
    } catch { setApiError('Birim güncellenemedi. Sunucu bağlantısını kontrol edin.'); }
  };
  const deleteUnit = async (id) => {
    try {
      const res = await fetch(`${API_URL}/birimler/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setUnits(prev => prev.filter(u => u.id !== id));
    } catch { setApiError('Birim silinemedi. Sunucu bağlantısını kontrol edin.'); }
  };

  // MARKALAR
  const addMarka = async (ad, gorsel = null, gorselFile = null) => {
    try {
      let gorselDeger = gorsel;
      if (gorselFile instanceof File) {
        const uploaded = await uploadGorsel(gorselFile, 'marka');
        if (uploaded) {
          gorselDeger = uploaded;
        } else {
          gorselDeger = null;
          setApiError('Görsel yüklenemedi (maks. 5 MB).');
        }
      } else if (typeof gorselDeger === 'string' && gorselDeger.startsWith('blob:')) {
        gorselDeger = null;
      }
      const res = await fetch(`${API_URL}/markalar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ad, gorsel: gorselDeger })
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        const msg = d.error || `Marka eklenemedi (HTTP ${res.status}).`;
        setApiError(msg);
        return { ok: false, error: msg };
      }
      const data = await res.json();
      setMarkalar(prev => [...prev, { 
        id: data.id, 
        ad: data.ad, 
        gorsel: resolveGorselUrl(data.gorsel),
        sira: data.sira || 0,
        iskontoOrani: data.iskonto_orani != null ? String(data.iskonto_orani) : null,
        iskontoTipi: data.iskonto_tipi || null
      }]);
      return { ok: true, id: data.id };
    } catch {
      const msg = 'Marka eklenemedi. Sunucu bağlantısını kontrol edin.';
      setApiError(msg);
      return { ok: false, error: msg };
    }
  };
  const updateMarka = async (id, ad, gorsel, gorselFile = null, iskontoOrani = undefined, iskontoTipi = undefined, sira = undefined) => {
    const current = markalar.find(m => m.id === id);
    try {
      let gorselDeger = gorsel;
      if (gorselFile instanceof File) {
        const uploaded = await uploadGorsel(gorselFile, 'marka');
        if (uploaded) {
          gorselDeger = uploaded;
        } else {
          gorselDeger = current?.gorsel || null;
          setApiError('Görsel yüklenemedi (maks. 5 MB).');
        }
      } else if (typeof gorselDeger === 'string' && gorselDeger.startsWith('blob:')) {
        gorselDeger = current?.gorsel || null;
      }
      const body = { ad, gorsel: gorselDeger };
      if (iskontoOrani !== undefined) body.iskonto_orani = iskontoOrani;
      if (iskontoTipi !== undefined) body.iskonto_tipi = iskontoTipi;
      if (sira !== undefined) body.sira = sira;
      const res = await fetch(`${API_URL}/markalar/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        const msg = d.error || `Marka güncellenemedi (HTTP ${res.status}).`;
        setApiError(msg);
        return { ok: false, error: msg };
      }
      setMarkalar(prev => prev.map(m => {
        if (m.id !== id) return m;
        const updated = { ...m, ad, gorsel: resolveGorselUrl(gorselDeger) };
        if (iskontoOrani !== undefined) updated.iskontoOrani = iskontoOrani;
        if (iskontoTipi !== undefined) updated.iskontoTipi = iskontoTipi;
        if (sira !== undefined) updated.sira = sira;
        return updated;
      }));
      return { ok: true };
    } catch {
      const msg = 'Marka güncellenemedi. Sunucu bağlantısını kontrol edin.';
      setApiError(msg);
      return { ok: false, error: msg };
    }
  };
  const deleteMarka = async (id) => {
    try {
      const res = await fetch(`${API_URL}/markalar/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setMarkalar(prev => prev.filter(m => m.id !== id));
    } catch { setApiError('Marka silinemedi. Sunucu bağlantısını kontrol edin.'); }
  };

  // KDV ORANLARI
  const refetchKdvOranlari = async () => {
    try {
      const res = await fetch(`${API_URL}/kdv-oranlari`);
      if (!res.ok) throw new Error();
      const data = await res.json();
      setKdvOranlari(data);
    } catch {}
  };
  const addKdvOrani = async (oran) => {
    try {
      const res = await fetch(`${API_URL}/kdv-oranlari`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oran })
      });
      if (!res.ok) {
        let errMsg = 'KDV oranı eklenemedi.';
        try { const e = await res.json(); if (e?.error || e?.message) errMsg = e.error || e.message; } catch {}
        return { ok: false, error: errMsg };
      }
      const data = await res.json();
      setKdvOranlari(prev => [...prev, data]);
      return { ok: true };
    } catch { return { ok: false, error: 'Sunucuya bağlanılamadı. İnternet veya sunucu bağlantınızı kontrol edin.' }; }
  };
  const updateKdvOrani = async (id, oran) => {
    try {
      const res = await fetch(`${API_URL}/kdv-oranlari/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oran })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setKdvOranlari(prev => prev.map(k => k.id === id ? data : k));
      return { ok: true };
    } catch { setApiError('KDV oranı güncellenemedi. Sunucu bağlantısını kontrol edin.'); return { ok: false }; }
  };
  const deleteKdvOrani = async (id) => {
    try {
      const res = await fetch(`${API_URL}/kdv-oranlari/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setKdvOranlari(prev => prev.filter(k => k.id !== id));
    } catch { setApiError('KDV oranı silinemedi. Sunucu bağlantısını kontrol edin.'); }
  };

  // Görsel dosya yükleme yardımcısı
  const uploadGorsel = async (file, tip) => {
    console.log('🖼️ uploadGorsel çağrıldı - Dosya:', file.name, 'Tip:', tip);
    setUploadingImage(true);
    try {
      const form = new FormData();
      form.append('gorsel', file);
      const res = await fetch(`${API_URL}/upload/${tip}`, { method: 'POST', body: form });
      console.log('📤 Upload response status:', res.status);
      if (!res.ok) {
        console.error('❌ Upload başarısız:', res.status, res.statusText);
        return null;
      }
      const data = await res.json();
      console.log('✅ Upload başarılı:', data);
      return data.url || null;
    } finally {
      setUploadingImage(false);
    }
  };

  // PRODUCTS
  const addProduct = async (product) => {
    console.log('➕ addProduct çağrıldı - Product:', product);
    console.log('🔍 imageFile var mı?', product.imageFile instanceof File, product.imageFile);
    try {
      let gorselYolu = product.image;
      if (product.imageFile instanceof File) {
        console.log('📸 ImageFile bulundu, upload ediliyor...');
        const uploaded = await uploadGorsel(product.imageFile, 'urun');
        if (uploaded) {
          gorselYolu = uploaded;
        } else {
          gorselYolu = null;
          setApiError('Görsel yüklenemedi (maks. 5 MB).');
        }
        console.log('🖼️ Upload sonucu gorselYolu:', gorselYolu);
      } else if (typeof gorselYolu === 'string' && gorselYolu.startsWith('blob:')) {
        gorselYolu = null;
      }
      const payload = {
        urun_adi: product.name,
        fiyat: product.price,
        birim_id: product.birim_id,
        carpan: product.carpan !== undefined && product.carpan !== '' && product.carpan !== null ? product.carpan : 1,
        gorsel_yolu: gorselYolu,
        kategori_ids: product.categoryIds,
        stok_durumu: product.inStock,
        para_birimi_id: product.para_birimi_id || 1,
        marka_id: product.marka_id || null,
        kdv_orani: product.kdv_orani !== undefined ? product.kdv_orani : null,
        kdv_dahil: product.kdv_dahil !== undefined ? product.kdv_dahil : null,
        stok_kodu: product.stok_kodu || null,
        barkod: product.barkod || null,
        adet_gr: product.adet_gr !== undefined && product.adet_gr !== '' ? product.adet_gr : null,
        stok_miktari: product.stok_miktari !== undefined && product.stok_miktari !== '' ? product.stok_miktari : null,
        aciklama: product.aciklama || null,
        iskonto_orani: product.iskonto_orani !== undefined ? product.iskonto_orani : null,
        iskonto_tipi: product.iskonto_tipi || null
      };
      console.log('📦 Backend\'e gönderilen payload:', payload);
      const res = await fetch(`${API_URL}/urunler`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const msg = errData.error || 'Ürün eklenemedi.';
        setApiError(msg);
        return { ok: false, status: res.status, error: msg };
      }
      const data = await res.json();
      setProducts(prev => [...prev, mapProductRow({
        ...data,
        pb_kisa_ad: data.pb_kisa_ad || product.pbKisaAd || 'TRY',
        pb_sembol: data.pb_sembol || product.pbSembol || '₺',
        pb_kur: data.pb_kur || product.pbKur || 1,
        birim_adi: data.birim_adi || product.unit || units.find(u => u.id === data.birim_id)?.name || 'Adet',
      })]);
      return { ok: true, id: data.id };
    } catch {
      const msg = 'Ürün eklenemedi. Sunucu bağlantısını kontrol edin.';
      setApiError(msg);
      return { ok: false, error: msg };
    }
  };
  const updateProduct = async (id, updates) => {
    console.log('🔄 updateProduct çağrıldı - ID:', id, 'Updates:', updates);
    console.log('🔍 imageFile var mı?', updates.imageFile instanceof File, updates.imageFile);
    const current = products.find(p => p.id === id);
    let gorselYolu = updates.image !== undefined ? updates.image : current.image;
    let uploadFailed = false;
    if (updates.imageFile instanceof File) {
      console.log('📸 ImageFile bulundu, upload ediliyor...');
      const uploaded = await uploadGorsel(updates.imageFile, 'urun');
      if (uploaded) {
        gorselYolu = uploaded;
      } else {
        uploadFailed = true;
        gorselYolu = current.image || null;
        setApiError('Görsel yüklenemedi (maks. 5 MB).');
      }
      console.log('🖼️ Upload sonucu gorselYolu:', gorselYolu);
    } else if (typeof gorselYolu === 'string' && gorselYolu.startsWith('blob:')) {
      uploadFailed = true;
      gorselYolu = current.image || null;
    }
    const fullData = {
      urun_adi: updates.name || current.name,
      primary_fiyat_id: current.primaryFiyatId || undefined,
      fiyat: updates.price !== undefined ? updates.price : current.price,
      carpan: updates.carpan !== undefined ? updates.carpan : (current.carpan || 1),
      birim_id: updates.birim_id || current.birimId,
      ...(updates.unit !== undefined && !updates.birim_id ? { birim_adi: updates.unit } : {}),
      gorsel_yolu: gorselYolu,
      stok_durumu: updates.inStock !== undefined ? updates.inStock : current.inStock,
      kategori_ids: updates.categoryIds || current.categoryIds,
      para_birimi_id: updates.para_birimi_id !== undefined ? updates.para_birimi_id : (current.para_birimi_id || 1),
      marka_id: updates.marka_id !== undefined ? updates.marka_id : current.markaId,
      kdv_orani: updates.kdv_orani !== undefined ? updates.kdv_orani : current.kdvOrani,
      kdv_dahil: updates.kdv_dahil !== undefined ? updates.kdv_dahil : current.kdvDahil,
      stok_kodu: updates.stok_kodu !== undefined ? updates.stok_kodu : current.stokKodu,
      barkod: updates.barkod !== undefined ? updates.barkod : current.barkod,
      adet_gr: updates.adet_gr !== undefined ? updates.adet_gr : current.adetGr,
      stok_miktari: updates.stok_miktari !== undefined ? updates.stok_miktari : current.stokMiktari,
      aciklama: updates.aciklama !== undefined ? updates.aciklama : current.aciklama,
      iskonto_orani: updates.iskonto_orani !== undefined ? updates.iskonto_orani : current.iskontoOrani,
      iskonto_tipi: updates.iskonto_tipi !== undefined ? updates.iskonto_tipi : current.iskontoTipi
    };
    // Yerel durumu aninda guncelle (Sayfa yenilemeden tarihlerin degismesi icin)
    const now = new Date().toISOString();
    const infoFields = ['name', 'unit', 'birim_id', 'carpan', 'image', 'inStock', 'categoryIds', 'barkod', 'adet_gr', 'stok_miktari', 'aciklama'];
    const isInfoUpdate = infoFields.some(f => updates[f] !== undefined);
    const isPriceUpdate = updates.price !== undefined || updates.carpan !== undefined;
    // snake_case → camelCase mapping (local state uses camelCase)
    const localMapped = {};
    if (updates.birim_id !== undefined) {
      localMapped.birimId = updates.birim_id;
      const u = units.find(x => x.id === updates.birim_id);
      if (u) localMapped.unit = u.name;
    }
    if (updates.carpan !== undefined) localMapped.carpan = parseFloat(updates.carpan) > 0 ? parseFloat(updates.carpan) : 1;
    if (updates.marka_id !== undefined) {
      localMapped.markaId = updates.marka_id;
      const marka = markalar.find(m => m.id === updates.marka_id);
      localMapped.markaAd = marka?.ad || null;
      localMapped.markaGorsel = resolveGorselUrl(marka?.gorsel) || null;
    }
    if (updates.kdv_orani !== undefined) localMapped.kdvOrani = updates.kdv_orani;
    if (updates.kdv_dahil !== undefined) localMapped.kdvDahil = updates.kdv_dahil;
    if (updates.stok_kodu !== undefined) localMapped.stokKodu = updates.stok_kodu;
    if (updates.barkod !== undefined) localMapped.barkod = updates.barkod || null;
    if (updates.adet_gr !== undefined) localMapped.adetGr = updates.adet_gr != null && updates.adet_gr !== '' ? parseFloat(updates.adet_gr) : null;
    if (updates.stok_miktari !== undefined) localMapped.stokMiktari = updates.stok_miktari != null && updates.stok_miktari !== '' ? parseFloat(updates.stok_miktari) : null;
    if (updates.aciklama !== undefined) localMapped.aciklama = updates.aciklama || null;
    if (updates.iskonto_orani !== undefined) localMapped.iskontoOrani = updates.iskonto_orani;
    if (updates.iskonto_tipi !== undefined) localMapped.iskontoTipi = updates.iskonto_tipi;
    const resolvedImage = updates.imageFile instanceof File
      ? (uploadFailed ? (current.image || null) : resolveGorselUrl(gorselYolu))
      : (updates.image !== undefined ? (typeof updates.image === 'string' && updates.image.startsWith('blob:') ? (current.image || null) : resolveGorselUrl(updates.image)) : undefined);
    setProducts(prev => prev.map(p => {
      if (p.id !== id) return p;
      const next = {
        ...p,
        ...updates,
        ...(resolvedImage !== undefined ? { image: resolvedImage } : {}),
        ...localMapped,
        updatedAt: now,
        lastInfoChange: isInfoUpdate ? now : p.lastInfoChange,
        lastPriceChange: isPriceUpdate ? now : p.lastPriceChange,
        ...(updates.para_birimi_id !== undefined ? { pbSembol: updates.pbSembol || p.pbSembol } : {})
      };
      if (Array.isArray(next.fiyatlar) && next.fiyatlar.length > 0 && (isPriceUpdate || infoFields.some(f => ['unit', 'birim_id', 'carpan', 'barkod', 'adet_gr'].includes(f) && updates[f] !== undefined) || updates.kdv_orani !== undefined || updates.kdv_dahil !== undefined || updates.iskonto_orani !== undefined || updates.iskonto_tipi !== undefined)) {
        const updatedFirst = {
          ...next.fiyatlar[0],
          fiyat: next.price,
          carpan: next.carpan,
          birim_id: next.birimId,
          birim_adi: next.unit,
          kdv_oran: next.kdvOrani != null ? parseFloat(next.kdvOrani) : null,
          kdv_dahil: next.kdvDahil,
          barkod: next.barkod,
          adet_gr: next.adetGr,
          iskonto_orani: next.iskontoOrani,
          iskonto_tipi: next.iskontoTipi,
        };
        next.fiyatlar = [updatedFirst, ...next.fiyatlar.slice(1)];
        next.allBarcodes = [...new Set(next.fiyatlar.map((f) => f.barkod).filter(Boolean))];
      }
      return next;
    }));
    try {
      const res = await fetch(`${API_URL}/urunler/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fullData)
      });
      if (!res.ok) {
        // Optimistic update'i tüm satır için geri al
        setProducts(prev => prev.map(p => p.id === id ? current : p));
        if (res.status === 409) {
          return { ok: false, status: 409, error: 'Bu stok kodu zaten kullanılıyor.' };
        }
        const errData = await res.json().catch(() => ({}));
        const msg = errData.error || `Ürün güncellenemedi (HTTP ${res.status}).`;
        setApiError(msg);
        return { ok: false, status: res.status, error: msg };
      }
      if (isPriceUpdate || updates.kdv_orani !== undefined || updates.birim_id !== undefined || updates.barkod !== undefined || updates.adet_gr !== undefined || updates.iskonto_orani !== undefined || updates.iskonto_tipi !== undefined) {
        refetchProducts();
      }
      return { ok: true };
    } catch {
      setProducts(prev => prev.map(p => p.id === id ? current : p));
      const msg = 'Ürün güncellenemedi. Sunucu bağlantısını kontrol edin.';
      setApiError(msg);
      return { ok: false, error: msg };
    }
  };
  const deleteProduct = async (id) => {
    try {
      const res = await fetch(`${API_URL}/urunler/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setProducts(prev => prev.filter(p => p.id !== id));
    } catch { setApiError('Ürün silinemedi. Sunucu bağlantısını kontrol edin.'); }
  };

  // CUSTOMERS
  const addCustomer = async (customer) => {
    try {
      const res = await fetch(`${API_URL}/musteriler`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ad_soyad: customer.name,
          vkn_tc: customer.taxId,
          telefon: customer.phone,
          eposta: customer.email,
          sifre: customer.password,
          iskonto_orani: customer.discount,
          adres: customer.address,
          fiyat_tanimlari_id: customer.fiyatTanimlariId || null
        })
      });
      if (!res.ok) {
        let errMsg = 'Müşteri eklenemedi.';
        try { const d = await res.json(); errMsg = d.error || errMsg; } catch {}
        setApiError(errMsg);
        return { ok: false, error: errMsg };
      }
      const data = await res.json();
      setCustomers(prev => [...prev, { 
        id: data.id, 
        name: data.ad_soyad, 
        taxId: data.vkn_tc, 
        phone: data.telefon, 
        email: data.eposta, 
        password: data.sifre, 
        discount: data.iskonto_orani || '0', 
        address: data.adres,
        createdAt: data.kayit_tarihi || new Date().toISOString(),
        fiyatTanimlariId: data.fiyat_tanimlari_id ? parseInt(data.fiyat_tanimlari_id, 10) : null
      }]);
      return { ok: true, id: data.id };
    } catch (e) {
      const msg = e.message || 'Müşteri eklenemedi. Sunucu bağlantısını kontrol edin.';
      setApiError(msg);
      return { ok: false, error: msg };
    }
  };
  const updateCustomer = async (id, updates) => {
    const current = customers.find(c => c.id === id);
    const fullData = {
      ad_soyad: updates.name !== undefined ? updates.name : current.name,
      vkn_tc: updates.taxId !== undefined ? updates.taxId : current.taxId,
      telefon: updates.phone !== undefined ? updates.phone : current.phone,
      eposta: updates.email !== undefined ? updates.email : current.email,
      iskonto_orani: updates.discount !== undefined ? updates.discount : current.discount,
      adres: updates.address !== undefined ? updates.address : current.address,
      fiyat_tanimlari_id: updates.fiyatTanimlariId !== undefined ? updates.fiyatTanimlariId : current.fiyatTanimlariId
    };
    // Yeni sifre gonderilmisse ekle (hash backend'de yapilir)
    if (updates.password) fullData.sifre = updates.password;
    try {
      const res = await fetch(`${API_URL}/musteriler/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fullData)
      });
      if (!res.ok) {
        let errMsg = 'Müşteri güncellenemedi.';
        try { const d = await res.json(); errMsg = d.error || errMsg; } catch {}
        setApiError(errMsg);
        return { ok: false, error: errMsg };
      }
      const normalizedUpdates = updates.fiyatTanimlariId !== undefined
        ? { ...updates, fiyatTanimlariId: updates.fiyatTanimlariId ? parseInt(updates.fiyatTanimlariId, 10) : null }
        : updates;
      setCustomers(prev => prev.map(c => c.id === id ? { ...c, ...normalizedUpdates } : c));
      return { ok: true };
    } catch (e) {
      const msg = e.message || 'Müşteri güncellenemedi. Sunucu bağlantısını kontrol edin.';
      setApiError(msg);
      return { ok: false, error: msg };
    }
  };
  const deleteCustomer = async (id) => {
    try {
      const res = await fetch(`${API_URL}/musteriler/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setCustomers(prev => prev.filter(c => c.id !== id));
    } catch { setApiError('Müşteri silinemedi. Sunucu bağlantısını kontrol edin.'); }
  };

  // EXTRA PRICES - Kaldirildi (Backend yapisinda musteriler tablosu iskonto kullaniyor)

  const updateSiteSettings = async (newSettings) => {
    try {
      const res = await fetch(`${API_URL}/ayarlar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newSettings)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSiteSettings(prev => {
        const merged = { ...prev, ...newSettings };
        try { localStorage.setItem('siteSettings', JSON.stringify(merged)); } catch {}
        return merged;
      });
      return { success: true };
    } catch {
      return { success: false, error: 'Ayarlar kaydedilemedi.' };
    }
  };

  const fetchDataWrapper = async () => {
    console.log('🔄 fetchData wrapper çağrıldı (Settings için)');
    const [catsRes, prodsRes, unitsRes, settingsRes, markalarRes, kdvRes] = await Promise.all([
      fetch(`${API_URL}/kategoriler`),
      fetch(`${API_URL}/urunler`),
      fetch(`${API_URL}/birimler`),
      fetch(`${API_URL}/ayarlar`),
      fetch(`${API_URL}/markalar`),
      fetch(`${API_URL}/kdv-oranlari`)
    ]);
    const cats = await catsRes.json();
    const prods = await prodsRes.json();
    const brm = await unitsRes.json();
    const settings = settingsRes.ok ? await settingsRes.json() : {};
    const mrk = markalarRes.ok ? await markalarRes.json() : [];
    const kdv = kdvRes.ok ? await kdvRes.json() : [];
    setMarkalar(Array.isArray(mrk) ? mrk.map(m => ({ ...m, gorsel: resolveGorselUrl(m.gorsel), iskontoOrani: m.iskonto_orani != null ? String(m.iskonto_orani) : null, iskontoTipi: m.iskonto_tipi || null })) : []);
    setKdvOranlari(Array.isArray(kdv) ? kdv : []);
    if (settings && typeof settings === 'object') {
      const merged = { site_adi: 'Bostan Manav', logo: '', favicon: '', ...settings };
      setSiteSettings(merged);
      try { localStorage.setItem('siteSettings', JSON.stringify(merged)); } catch {}
    }
    setCategories(Array.isArray(cats) ? cats.map(c => ({ id: c.id, name: c.kategori_adi, kategori_adi: c.kategori_adi, sira: c.sira || 0, parentId: c.ust_kategori_id, iskontoOrani: c.iskonto_orani != null ? String(c.iskonto_orani) : null, iskontoTipi: c.iskonto_tipi || null })) : []);
    setProducts(Array.isArray(prods) ? prods.map(mapProductRow) : []);
    setUnits(Array.isArray(brm) ? brm.map(b => ({ id: b.id, name: b.birim_adi })) : []);
    console.log('✅ fetchData wrapper tamamlandı');
  };

  return (
    <DataContext.Provider value={{
      categories, addCategory, updateCategory, deleteCategory,
      products, addProduct, updateProduct, deleteProduct,
      users, addUser, updateUser, updateUserState, deleteUser,
      customers, addCustomer, updateCustomer, deleteCustomer, refetchCustomers,
      units, addUnit, updateUnit, deleteUnit,
      markalar, addMarka, updateMarka, deleteMarka,
      kdvOranlari, addKdvOrani, updateKdvOrani, deleteKdvOrani, refetchKdvOranlari,
      loading, uploadingImage, apiError, clearApiError: () => setApiError(null), refetchProducts, refetchCatalog,
      siteSettings, updateSiteSettings,
      fetchData: fetchDataWrapper
    }}>
      {children}
    </DataContext.Provider>
  );
}

export const useData = () => useContext(DataContext);
