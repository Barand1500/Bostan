-- BostanHub Veritabani Semasi (Database Schema) (Lütfen Ellemeyiniz)
-- Tum isimler Turkce karakter icermeden (g, u, s, i, o, c) Turkce olarak adlandirilmistir.
-- Foreign Key (Yabanci Anahtar) baglantilari mimari olarak eksiksiz kurulmustur.

-- 1. BIRIM_TANIMLARI TABLOSU (Kg, Adet, Koli vb.)
CREATE TABLE IF NOT EXISTS birim_tanimlari (
    id INT PRIMARY KEY AUTO_INCREMENT,
    birim_adi VARCHAR(50) NOT NULL UNIQUE
);

-- Varsayilan birimleri ekle
INSERT IGNORE INTO birim_tanimlari (birim_adi) VALUES ('Kg'), ('Adet'), ('Demet'), ('Kasa'), ('Paket');

-- 2. KATEGORILER TABLOSU (Meyveler, Sebzeler vb.)
CREATE TABLE IF NOT EXISTS kategoriler (
    id INT PRIMARY KEY AUTO_INCREMENT,
    kategori_adi VARCHAR(100) NOT NULL,
    ust_kategori_id INT DEFAULT NULL,
    sira INT DEFAULT 0,
    FOREIGN KEY (ust_kategori_id) REFERENCES kategoriler(id) ON DELETE SET NULL
);

-- 3. URUNLER TABLOSU (Yalnizca urune sabit kimlik ve stok alanlari)
CREATE TABLE IF NOT EXISTS urunler (
    id INT PRIMARY KEY AUTO_INCREMENT,
    urun_adi VARCHAR(255) NOT NULL,
    gorsel_yolu LONGTEXT DEFAULT NULL,
    stok_durumu BOOLEAN DEFAULT TRUE,
    marka_id INT NULL DEFAULT NULL,
    stok_kodu VARCHAR(100) NULL UNIQUE,
    stok_miktari DECIMAL(12, 3) NULL DEFAULT NULL,
    aciklama VARCHAR(500) NULL DEFAULT NULL,
    olusturma_tarihi TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    guncelleme_tarihi TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    bilgi_guncelleme_tarihi TIMESTAMP NULL DEFAULT NULL
);

-- 3b. FIYAT_TANIMLARI TABLOSU (Varsayilan, BAYI, DAGITICI...)
CREATE TABLE IF NOT EXISTS fiyat_tanimlari (
    id INT PRIMARY KEY AUTO_INCREMENT,
    ad VARCHAR(100) NOT NULL,
    varsayilan TINYINT(1) NOT NULL DEFAULT 0,
    baslangic_tarihi DATE NULL,
    bitis_tarihi DATE NULL,
    olusturma_tarihi TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3c. FIYATLAR TABLOSU (Tum birim, carpan, fiyat, KDV, iskonto, barkod, gramaj tek kaynak)
CREATE TABLE IF NOT EXISTS fiyatlar (
    id INT PRIMARY KEY AUTO_INCREMENT,
    fiyat_tanimi_id INT NULL DEFAULT NULL,
    fiyat_adi VARCHAR(100) NULL DEFAULT NULL,
    urun_id INT NOT NULL,
    birim_id INT NOT NULL,
    carpan DECIMAL(10, 4) NOT NULL DEFAULT 1,
    fiyat DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    para_birimi_id INT NOT NULL DEFAULT 1,
    kdv_oran_id INT DEFAULT NULL,
    kdv_dahil TINYINT(1) NULL DEFAULT NULL,
    iskonto_tipi ENUM('oran', 'tutar') DEFAULT NULL,
    iskonto_orani VARCHAR(100) DEFAULT NULL,
    barkod VARCHAR(100) DEFAULT NULL,
    adet_gr DECIMAL(10, 2) DEFAULT NULL,
    olusturma_tarihi TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    guncelleme_tarihi TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (urun_id) REFERENCES urunler(id) ON DELETE CASCADE,
    FOREIGN KEY (birim_id) REFERENCES birim_tanimlari(id) ON DELETE RESTRICT
);

-- 4. URUN_KATEGORI_ILISKISI (Many-to-Many)
CREATE TABLE IF NOT EXISTS urun_kategori_iliskisi (
    id INT PRIMARY KEY AUTO_INCREMENT,
    urun_id INT NOT NULL,
    kategori_id INT NOT NULL,
    FOREIGN KEY (urun_id) REFERENCES urunler(id) ON DELETE CASCADE,
    FOREIGN KEY (kategori_id) REFERENCES kategoriler(id) ON DELETE CASCADE,
    UNIQUE(urun_id, kategori_id)
);

-- 5. MUSTERILER TABLOSU
CREATE TABLE IF NOT EXISTS musteriler (
    id INT PRIMARY KEY AUTO_INCREMENT,
    ad_soyad VARCHAR(255) NOT NULL,
    vkn_tc VARCHAR(11) DEFAULT NULL UNIQUE,
    telefon VARCHAR(20) DEFAULT NULL UNIQUE,
    eposta VARCHAR(255) NOT NULL UNIQUE,
    sifre VARCHAR(255) NOT NULL,
    iskonto_orani DECIMAL(5, 2) DEFAULT 0.00,
    adres TEXT DEFAULT NULL,
    kayit_tarihi TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 6. PERSONELLER TABLOSU
CREATE TABLE IF NOT EXISTS personeller (
    id INT PRIMARY KEY AUTO_INCREMENT,
    ad_soyad VARCHAR(255) NOT NULL,
    kullanici_adi VARCHAR(100) NOT NULL UNIQUE,
    sifre VARCHAR(255) NOT NULL,
    kayit_tarihi TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 7. PERSONEL_YETKILERI
CREATE TABLE IF NOT EXISTS personel_yetkileri (
    id INT PRIMARY KEY AUTO_INCREMENT,
    personel_id INT NOT NULL,
    sayfa_adi VARCHAR(100) NOT NULL,
    FOREIGN KEY (personel_id) REFERENCES personeller(id) ON DELETE CASCADE,
    UNIQUE(personel_id, sayfa_adi)
);

-- 8. FIYAT_GECMISI
-- Hem urunler.fiyat değişimlerini hem de fiyatlar tablosu değişimlerini tutar (grafik/istatistik altyapısı)
CREATE TABLE IF NOT EXISTS fiyat_gecmisi (
    id INT PRIMARY KEY AUTO_INCREMENT,
    urun_id INT NOT NULL,
    eski_fiyat DECIMAL(10, 2) NOT NULL,
    yeni_fiyat DECIMAL(10, 2) NOT NULL,
    degisim_tarihi TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    degisim_tipi ENUM('urun_fiyati', 'fiyat_satiri') NOT NULL DEFAULT 'urun_fiyati',
    fiyat_id INT NULL DEFAULT NULL,          -- fiyatlar.id (fiyat_satiri tipi için)
    fiyat_tanimi_id INT NULL DEFAULT NULL,   -- fiyat_tanimlari.id (fiyat_satiri tipi için)
    FOREIGN KEY (urun_id) REFERENCES urunler(id) ON DELETE CASCADE
);

-- 9. KULLANICILAR TABLOSU (Lisans Bazlı Giriş İçin)
-- NOT: Şifreler düz metin olarak saklanıyor (güvenlik riski, sonradan hash'e geçilmeli)
CREATE TABLE IF NOT EXISTS kullanicilar (
    id INT PRIMARY KEY AUTO_INCREMENT,
    eposta VARCHAR(255) NOT NULL UNIQUE,
    sifre VARCHAR(255) NOT NULL COMMENT 'DÜZ METİN - GÜVENLİK RİSKİ',
    aktif BOOLEAN DEFAULT TRUE,
    ilk_giris_mi BOOLEAN DEFAULT TRUE,
    son_giris_tarihi TIMESTAMP NULL DEFAULT NULL,
    musteri_id INT NULL DEFAULT NULL COMMENT 'Panel müşteri id (opsiyonel)',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
