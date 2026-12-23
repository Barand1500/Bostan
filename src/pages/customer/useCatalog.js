import { useMemo } from 'react';
import { fold } from './facts';
import { computePricing, resolveActivePriceList, sortPriceTL } from './pricing';

/*
 * Katalog hesapları (görünümden bağımsız): reyon ağacı, sayılar, reyon yüzleri, indirimli ürünler,
 * arama + reyon + marka süzgeci, sıralama, bölümler (ana sayfada kök reyonlar, alt reyonlu reyonda alt reyonlar)
 * ve seçili reyona göre markalar.
 */
const byOrder = (a, b) => ((a.sira ?? 999999) - (b.sira ?? 999999)) || a.name.localeCompare(b.name, 'tr');
export const kidsOf = (kids, id) => kids.get(id ?? null) || [];
export const ancestorsOf = (byId, id) => {
  const out = [];
  let cur = byId.get(id);
  const seen = new Set();
  while (cur && !seen.has(cur.id)) { seen.add(cur.id); out.unshift(cur); cur = cur.parentId ? byId.get(cur.parentId) : null; }
  return out;
};
export const descendantsOf = (kids, id) => {
  const out = new Set([id]);
  const walk = (x) => kidsOf(kids, x).forEach(c => { if (!out.has(c.id)) { out.add(c.id); walk(c.id); } });
  walk(id);
  return out;
};

export default function useCatalog({ categories, products, markalar, ozelFiyatlar, fiyatId, discount, order, search, catId, brands, sortBy, onlyDeals, catQuery, showOut = false, fiyatGosterim = 'birim' }) {
  const hasList = !!fiyatId;

  const { kids, catById } = useMemo(() => {
    const byId = new Map(categories.map(c => [c.id, c]));
    const k = new Map();
    categories.forEach(c => {
      const key = c.parentId ?? null;
      if (!k.has(key)) k.set(key, []);
      k.get(key).push(c);
    });
    k.forEach(list => list.sort(byOrder));
    return { kids: k, catById: byId };
  }, [categories]);

  // Stokta olmayanlar ayara göre ya hiç görünmez ya da soluk ve en sonda listelenir (indirim süzgecine girmez)
  const avail = useMemo(() => products.filter(p => p.inStock !== false), [products]);
  const base = showOut ? products : avail;
  const productById = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);

  // Her reyonun (alt reyonları dahil) ürün sayısı ve ilk üç fotoğrafı
  const { catCount, catPhotos } = useMemo(() => {
    const counts = new Map();
    const photos = new Map();
    base.forEach(p => {
      const seen = new Set();
      (p.categoryIds || []).forEach(id => {
        let cur = catById.get(id);
        while (cur && !seen.has(cur.id)) { seen.add(cur.id); cur = cur.parentId ? catById.get(cur.parentId) : null; }
      });
      seen.forEach(id => {
        counts.set(id, (counts.get(id) || 0) + 1);
        if (p.image) {
          const list = photos.get(id) || [];
          if (list.length < 3 && !list.includes(p.image)) { list.push(p.image); photos.set(id, list); }
        }
      });
    });
    return { catCount: counts, catPhotos: photos };
  }, [base, catById]);

  // Reyon araması: Türkçe harfe duyarsız; alt reyonları yoluyla bulur ("Ekol › Temizlik")
  const cq = fold(catQuery.trim());
  const catHits = useMemo(() => {
    if (!cq) return null;
    const out = [];
    const walk = (parentId, path) => kidsOf(kids, parentId).forEach(c => {
      if (!catCount.get(c.id)) return;
      if (fold(c.name).includes(cq)) out.push({ cat: c, path });
      walk(c.id, [...path, c.name]);
    });
    walk(null, []);
    return out;
  }, [cq, kids, catCount]);

  const activeCat = catId != null ? catById.get(catId) || null : null;
  const activeCatId = activeCat ? activeCat.id : null;

  // İndirimli (üstü çizili fiyatı olan) ürünler
  const dealIds = useMemo(() => {
    const out = new Set();
    for (const p of avail) {
      const { list, isCustomList } = resolveActivePriceList(p, ozelFiyatlar, hasList);
      const ozelFiyat = Array.isArray(list) && list.length > 0 ? list[0] : null;
      const pr = computePricing({ p, ozelFiyat, isCustomList, defaultList: p.fiyatlar, discount, categories, markalar, order });
      if (pr.hasDeal && pr.showCrossed) out.add(p.id);
    }
    return out;
  }, [avail, ozelFiyatlar, hasList, discount, categories, markalar, order]);
  // Hesabın tamamına indirim varsa (neredeyse her ürün indirimli) rozet ve süzgeç anlamsız: sessiz kal
  const dealsEverywhere = avail.length > 0 && dealIds.size >= avail.length * 0.8;
  const dealsOn = onlyDeals && dealIds.size > 0 && !dealsEverywhere;

  const q = fold(search.trim());
  const filtered = useMemo(() => {
    const ids = activeCatId != null ? descendantsOf(kids, activeCatId) : null;
    return base.filter(p => {
      if (q) {
        const { list } = resolveActivePriceList(p, ozelFiyatlar, hasList);
        const hit = fold(p.name).includes(q)
          || (p.stokKodu && fold(p.stokKodu).includes(q))
          || (p.barkod && fold(p.barkod).includes(q))
          || (Array.isArray(p.allBarcodes) && p.allBarcodes.some(b => fold(b).includes(q)))
          || (Array.isArray(list) && list.some(f => f.barkod && fold(f.barkod).includes(q)));
        if (!hit) return false;
      }
      if (ids && !(p.categoryIds || []).some(id => ids.has(id))) return false;
      if (brands.length && !brands.includes(p.markaId)) return false;
      return !dealsOn || dealIds.has(p.id);
    });
  }, [base, q, activeCatId, brands, kids, dealsOn, dealIds, ozelFiyatlar, hasList]);

  const sorted = useMemo(() => {
    const arr = sortBy === 'default' ? filtered : [...filtered];
    const tl = (p) => {
      const { list, isCustomList } = resolveActivePriceList(p, ozelFiyatlar, hasList);
      return sortPriceTL({ p, ozelList: list, isCustomList, defaultList: p.fiyatlar, discount, categories, markalar, order, hasFiyatTanimi: hasList, fiyatGosterim });
    };
    const t = (d) => new Date(d || 0).getTime();
    if (sortBy === 'a-z') arr.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    else if (sortBy === 'z-a') arr.sort((a, b) => b.name.localeCompare(a.name, 'tr'));
    else if (sortBy === 'price-asc') arr.sort((a, b) => tl(a) - tl(b));
    else if (sortBy === 'price-desc') arr.sort((a, b) => tl(b) - tl(a));
    else if (sortBy === 'newest') arr.sort((a, b) => t(b.createdAt) - t(a.createdAt));
    else if (sortBy === 'updated') arr.sort((a, b) => t(b.lastPriceChange || b.updatedAt) - t(a.lastPriceChange || a.updatedAt));
    // Stokta olmayanlar her sıralamada en sona
    const outs = arr.filter(p => p.inStock === false);
    return outs.length ? [...arr.filter(p => p.inStock !== false), ...outs] : arr;
  }, [filtered, sortBy, ozelFiyatlar, discount, categories, markalar, order, hasList, fiyatGosterim]);

  // Bölümler: ana sayfada kök reyonlar; alt reyonlu bir reyon seçiliyken alt reyonlar; arama / süzgeç / sıralamada tek liste
  const plain = !q && brands.length === 0 && sortBy === 'default' && !dealsOn && categories.length > 0;
  const groupParent = !plain ? undefined
    : activeCatId == null ? null
      : (kidsOf(kids, activeCatId).some(k => catCount.get(k.id)) ? activeCatId : undefined);
  const grouped = groupParent !== undefined;

  const sections = useMemo(() => {
    if (!grouped) return [{ key: 'all', cat: null, items: sorted }];
    const rank = new Map();
    const topOf = new Map();
    const walk = (parentId, top) => kidsOf(kids, parentId).forEach(c => {
      rank.set(c.id, rank.size);
      topOf.set(c.id, top ?? c.id);
      walk(c.id, top ?? c.id);
    });
    walk(groupParent, null);
    const buckets = new Map();
    const loose = [];
    sorted.forEach(p => {
      const best = (p.categoryIds || []).filter(id => rank.has(id)).sort((a, b) => rank.get(a) - rank.get(b))[0];
      if (best == null) { loose.push(p); return; }
      const top = topOf.get(best);
      if (!buckets.has(top)) buckets.set(top, []);
      buckets.get(top).push({ p, o: rank.get(best) });
    });
    const out = kidsOf(kids, groupParent)
      .filter(c => buckets.has(c.id))
      .map(c => ({ key: c.id, cat: c, items: buckets.get(c.id).sort((a, b) => (a.p.inStock === false) - (b.p.inStock === false) || a.o - b.o).map(x => x.p) }));
    if (loose.length) {
      const parent = groupParent != null ? catById.get(groupParent) : null;
      out.push({ key: 'other', cat: null, title: parent ? `Diğer ${parent.name}` : 'Diğer ürünler', items: loose });
    }
    return out;
  }, [grouped, groupParent, sorted, kids, catById]);

  // Seçili reyondaki markalar (seçilenler başta, sonra çok üründen aza)
  const brandList = useMemo(() => {
    const ids = activeCatId != null ? descendantsOf(kids, activeCatId) : null;
    const count = new Map();
    base.forEach(p => {
      if (p.markaId == null) return;
      if (ids && !(p.categoryIds || []).some(id => ids.has(id))) return;
      count.set(p.markaId, (count.get(p.markaId) || 0) + 1);
    });
    return markalar.filter(m => count.has(m.id) || brands.includes(m.id))
      .map(m => ({ ...m, count: count.get(m.id) || 0 }))
      .sort((a, b) => {
        const sa = brands.includes(a.id) ? 1 : 0;
        const sb = brands.includes(b.id) ? 1 : 0;
        if (sa !== sb) return sb - sa;
        return b.count - a.count || String(a.ad).localeCompare(String(b.ad), 'tr');
      });
  }, [markalar, base, activeCatId, kids, brands]);

  return {
    kids, catById, base, productById, catCount, catPhotos, catHits, activeCat, activeCatId,
    dealIds, dealsEverywhere, dealsOn, q, filtered, sorted, grouped, groupParent, sections, brandList,
  };
}
