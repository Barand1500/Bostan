import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useData } from '../context/DataContext';
import Toolbar from './products/Toolbar';
import ProductTable from './products/ProductTable';
import ProductCard from './products/ProductCard';
import { useIsMobile } from './products/hooks';
import Pagination from './products/Pagination';
import { PAGE_SIZES } from './products/helpers';
import { Skeleton, EmptyState } from './products/ListStates';
import PriceListView from './products/PriceListView';
import usePriceList from './products/usePriceList';
import ProductDrawer from './products/ProductDrawer';
import ManageModal from './products/ManageModal';
import ExcelImportModal from './products/ExcelImportModal';
import ExcelExportModal from './products/ExcelExportModal';
import BulkActions from './products/BulkActions';
import { ConfirmDialog, NewPriceListDialog, Lightbox, Toast } from './products/dialogs';
import { buildCategoryIndex, foldTr } from './products/helpers';
import './products/products.css';

// Masaüstü: üstteki ekleme satırının ürün adı hücresine git
const focusAddRow = () => {
  const el = document.querySelector('[data-add="name"]');
  if (!el) return;
  window.scrollTo({ top: 0, behavior: 'smooth' });
  el.focus({ preventScroll: true });
};

const DEFAULT_CURRENCY = [{ id: 1, ad: 'Türk Lirası', kisa_ad: 'TRY', sembol: '₺' }];

export default function Products({ initialFilter = null } = {}) {
  const {
    categories, products, units, markalar, kdvOranlari, siteSettings,
    updateProduct, deleteProduct, refetchProducts, uploadingImage,
  } = useData();

  const [paraBirimleri, setParaBirimleri] = useState(DEFAULT_CURRENCY);
  const [priceLists, setPriceLists] = useState([]);
  const [activeTab, setActiveTab] = useState('standart');

  const [search, setSearch] = useState(initialFilter?.search || '');
  const [catFilter, setCatFilter] = useState(null);
  const [brandFilter, setBrandFilter] = useState(null);
  const [status, setStatus] = useState(initialFilter?.status || 'all');
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(() => {
    const saved = parseInt(localStorage.getItem('products_pageSize'), 10);
    return PAGE_SIZES.includes(saved) ? saved : 10;
  });

  const [drawer, setDrawer] = useState(null); // null kapalı · { product: null } yeni · { product } düzenle
  const [manage, setManage] = useState(null); // 'categories' | 'units' | 'markalar' | 'kdv'
  const [excelOpen, setExcelOpen] = useState(false);
  const [excelExportOpen, setExcelExportOpen] = useState(false);
  const [newListOpen, setNewListOpen] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [zoom, setZoom] = useState(null);
  const [toast, setToast] = useState(null);

  const [flashAfter, setFlashAfter] = useState(null);
  const isMobile = useIsMobile();
  const searchRef = useRef(null);
  const imgInputRef = useRef(null);
  const imgTarget = useRef(null);
  const flashTimer = useRef(null);
  const toastTimer = useRef(null);
  const priceList = usePriceList(activeTab);

  // Para birimleri ve fiyat listeleri (tanımlar)
  useEffect(() => {
    fetch('/api/para-birimleri').then((r) => (r.ok ? r.json() : null)).then((data) => {
      if (Array.isArray(data) && data.length > 0) setParaBirimleri(data);
    }).catch(() => {});
    fetch('/api/fiyat-tanimlari').then((r) => (r.ok ? r.json() : [])).then((data) => {
      if (Array.isArray(data)) setPriceLists(data);
    }).catch(() => {});
    return () => { clearTimeout(toastTimer.current); clearTimeout(flashTimer.current); };
  }, []);

  // "/" tuşu aramaya odaklanır, "N" yeni ürün satırına odaklanır
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented) return;
      if ((e.key !== '/' && e.key !== 'n' && e.key !== 'N') || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.closest('[role="gridcell"], [role="dialog"], [role="alertdialog"], .pr-layer, .pr-pop'))) return;
      e.preventDefault();
      if (e.key === '/') searchRef.current?.focus();
      else if (activeTab !== 'standart') { setActiveTab('standart'); requestAnimationFrame(() => requestAnimationFrame(focusAddRow)); }
      else focusAddRow();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [activeTab]);

  const notify = useCallback((msg, kind = 'ok') => {
    clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), msg, kind });
    toastTimer.current = setTimeout(() => setToast(null), kind === 'warn' ? 4800 : 3200);
  }, []);

  const catIndex = useMemo(() => buildCategoryIndex(categories), [categories]);

  // Kategori başına ürün sayısı (üst kategoriler alt kategorilerin ürünlerini de sayar)
  const catCounts = useMemo(() => {
    const counts = new Map();
    products.forEach((p) => {
      const seen = new Set();
      (p.categoryIds || []).forEach((cid) => {
        let cur = catIndex.byId.get(cid);
        let guard = 0;
        while (cur && !seen.has(cur.id) && guard++ < 9) {
          seen.add(cur.id);
          cur = cur.parentId ? catIndex.byId.get(cur.parentId) : null;
        }
      });
      seen.forEach((id) => counts.set(id, (counts.get(id) || 0) + 1));
    });
    return counts;
  }, [products, catIndex]);

  const brandCounts = useMemo(() => {
    const counts = new Map();
    products.forEach((p) => {
      const k = p.markaId != null ? p.markaId : '__none__';
      counts.set(k, (counts.get(k) || 0) + 1);
    });
    return counts;
  }, [products]);

  const filtered = useMemo(() => {
    const s = foldTr(search.trim());
    const catSet = catFilter != null ? catIndex.descendants(catFilter) : null;
    return products
      .filter((p) => {
        if (status === 'in' && !p.inStock) return false;
        if (status === 'out' && p.inStock) return false;
        if (status === 'zero' && Number(p.price || 0) > 0) return false;
        if (brandFilter != null) {
          const bk = p.markaId != null ? p.markaId : '__none__';
          if (bk !== brandFilter) return false;
        }
        if (catSet && !(p.categoryIds || []).some((id) => catSet.has(id))) return false;
        if (!s) return true;
        return foldTr(p.name).includes(s)
          || foldTr(p.stokKodu).includes(s)
          || foldTr(p.barkod).includes(s)
          || (Array.isArray(p.allBarcodes) && p.allBarcodes.some((b) => foldTr(b).includes(s)))
          || foldTr(p.markaAd).includes(s);
      })
      .sort((a, b) => b.id - a.id);
  }, [products, search, catFilter, brandFilter, status, catIndex]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(() => filtered.slice((safePage - 1) * pageSize, safePage * pageSize), [filtered, safePage, pageSize]);
  const outCount = useMemo(() => products.filter((p) => !p.inStock).length, [products]);

  const onSearch = (v) => { setSearch(v); setPage(1); };
  const onCat = (id) => { setCatFilter(id); setPage(1); };
  const onBrand = (id) => { setBrandFilter(id); setPage(1); };
  const onStatus = (v) => { setStatus(v); setPage(1); };
  const clearFilters = () => { setSearch(''); setCatFilter(null); setBrandFilter(null); setStatus('all'); setPage(1); };

  const toggleSelect = useCallback((id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleSelectPage = useCallback(() => {
    setSelectedIds((prev) => {
      const allOn = paged.length > 0 && paged.every((p) => prev.has(p.id));
      const next = new Set(prev);
      if (allOn) paged.forEach((p) => next.delete(p.id));
      else paged.forEach((p) => next.add(p.id));
      return next;
    });
  }, [paged]);

  const selectAllFiltered = useCallback(() => {
    setSelectedIds(new Set(filtered.map((p) => p.id)));
  }, [filtered]);

  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);

  const selectedProducts = useMemo(() => {
    if (selectedIds.size === 0) return [];
    return products.filter((p) => selectedIds.has(p.id));
  }, [products, selectedIds]);

  const onBulkDone = useCallback(async (msg) => {
    await refetchProducts();
    setSelectedIds(new Set());
    if (msg) notify(msg);
  }, [refetchProducts, notify]);
  const onPageSize = (n) => { setPageSize(n); localStorage.setItem('products_pageSize', n); setPage(1); };
  const goPage = (n) => { setPage(n); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  const onAdded = useCallback((prevMax, warning) => {
    setPage(1);
    setFlashAfter(prevMax);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlashAfter(null), 3200);
    if (warning) notify(`Ürün eklendi. ${warning}`, 'warn');
    else notify('Ürün eklendi.');
  }, [notify]);
  const flashId = useMemo(() => {
    if (flashAfter == null) return null;
    const top = products.reduce((m, p) => Math.max(m, p.id), 0);
    return top > flashAfter ? top : null;
  }, [flashAfter, products]);

  const pickImage = useCallback((id) => { imgTarget.current = id; imgInputRef.current?.click(); }, []);
  const onImageChosen = (e) => {
    const file = e.target.files[0];
    const id = imgTarget.current;
    e.target.value = '';
    if (!file || id == null) return;
    updateProduct(id, { imageFile: file, image: URL.createObjectURL(file) });
  };

  const addNew = () => {
    if (isMobile) { setDrawer({ product: null }); return; }
    if (!isStandard) { setActiveTab('standart'); requestAnimationFrame(() => requestAnimationFrame(focusAddRow)); }
    else focusAddRow();
  };

  const openProduct = useCallback((p) => setDrawer({ product: p }), []);
  const toggleStock = useCallback((p, v) => { updateProduct(p.id, { inStock: v }); }, [updateProduct]);
  const updateRow = useCallback((p, patch) => updateProduct(p.id, patch), [updateProduct]);
    const zoomImg = useCallback((src) => setZoom(src), []);

  const askDeleteProduct = useCallback((p) => setConfirm({
    title: 'Ürünü silmek istiyor musunuz?',
    message: <><strong>{p.name}</strong> kalıcı olarak silinecek.</>,
    onConfirm: () => { deleteProduct(p.id); setDrawer(null); },
  }), [deleteProduct]);

  const askConfirm = useCallback((message, onConfirm) => setConfirm({ title: 'Silmek istiyor musunuz?', message, onConfirm }), []);

  const defaultList = priceLists.find((t) => Number(t.varsayilan) === 1);
  const customLists = priceLists.filter((t) => Number(t.varsayilan) !== 1);
  const defaultListId = defaultList?.id || 'varsayilan';
  const activeList = customLists.find((t) => t.id === activeTab);
  const isStandard = activeTab === 'standart' || !activeList;
  const emptyKind = products.length === 0 ? 'none' : 'filtered';

  return (
    <div className="pr-page">
      <Toolbar
        isMobile={isMobile}
        total={products.length}
        outCount={outCount}
        search={search}
        onSearch={onSearch}
        searchRef={searchRef}
        priceLists={customLists}
        activeTab={isStandard ? 'standart' : activeTab}
        onTab={(t) => { setActiveTab(t); setPage(1); }}
        onNewList={() => setNewListOpen(true)}
        catIndex={catIndex}
        catCounts={catCounts}
        catFilter={catFilter}
        onCat={onCat}
        markalar={markalar}
        brandCounts={brandCounts}
        brandFilter={brandFilter}
        onBrand={onBrand}
        status={status}
        onStatus={onStatus}
        counts={{ categories: categories.length, units: units.length, markalar: markalar.length, kdv: kdvOranlari.length }}
        onAdd={addNew}
        onImport={() => setExcelOpen(true)}
        onExport={() => setExcelExportOpen(true)}
        onManage={setManage}
      />

      <section className="pr-card" aria-live="polite">
        {isStandard ? (
          isMobile ? (
            filtered.length === 0 ? (
              <EmptyState kind={emptyKind} onAdd={addNew} onImport={() => setExcelOpen(true)} onClear={clearFilters} />
            ) : (
              <>
                {selectedIds.size > 0 && (
                  <div className="pr-m-selbar" role="status">
                    <span><b>{selectedIds.size}</b> ürün seçili</span>
                    <div className="pr-m-selbar-acts">
                      <button type="button" onClick={toggleSelectPage}>
                        {paged.every((p) => selectedIds.has(p.id)) ? 'Sayfayı Kaldır' : `Sayfayı Seç (${paged.length})`}
                      </button>
                      {filtered.length > selectedIds.size && (
                        <button type="button" onClick={selectAllFiltered}>
                          Tümünü Seç ({filtered.length})
                        </button>
                      )}
                      <button type="button" className="is-mute" onClick={clearSelection}>Temizle</button>
                    </div>
                  </div>
                )}
                <div className="pr-cardlist">
                  {paged.map((p, i) => (
                    <ProductCard key={p.id} p={p} index={i} selected={selectedIds.has(p.id)} onToggleSelect={toggleSelect} catById={catIndex.byId} settings={siteSettings} onOpen={openProduct} onToggleStock={toggleStock} onZoom={zoomImg} />
                  ))}
                </div>
              </>
            )
          ) : (
            <>
              <ProductTable
                rows={paged}
                totalFiltered={filtered.length}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelect}
                onToggleSelectPage={toggleSelectPage}
                onSelectAllFiltered={selectAllFiltered}
                onClearSelection={clearSelection}
                flashId={flashId}
                showAdd
                defaultListId={defaultListId}
                paraBirimleri={paraBirimleri}
                catIndex={catIndex}
                kdvOranlari={kdvOranlari}
                units={units}
                markalar={markalar}
                settings={siteSettings}
                onUpdate={updateRow}
                onToggleStock={toggleStock}
                onDelete={askDeleteProduct}
                onZoom={zoomImg}
                onPickImage={pickImage}
                onAdded={onAdded}
                onPriceRowsChanged={refetchProducts}
                onAskDelete={askConfirm}
                notify={notify}
              />
              {filtered.length === 0 && <EmptyState kind={emptyKind} onAdd={addNew} onImport={() => setExcelOpen(true)} onClear={clearFilters} />}
            </>
          )
        ) : filtered.length === 0 ? (
          priceList.loading ? <Skeleton rows={5} /> : <EmptyState kind={emptyKind} onAdd={addNew} onImport={() => setExcelOpen(true)} onClear={clearFilters} />
        ) : (
          <PriceListView
            products={paged}
            listId={activeList.id}
            listName={activeList.ad}
            state={priceList}
            paraBirimleri={paraBirimleri}
            settings={siteSettings}
            onAskDelete={askConfirm}
            notify={notify}
            onZoom={zoomImg}
          />
        )}
        {filtered.length > 0 && (
          <Pagination page={safePage} totalPages={totalPages} pageSize={pageSize} total={filtered.length} onPage={goPage} onPageSize={onPageSize} />
        )}
      </section>
      <input ref={imgInputRef} type="file" hidden accept="image/*" onChange={onImageChosen} />


      {isMobile && drawer && (
        <ProductDrawer
          key={drawer.product?.id ?? 'new'}
          product={drawer.product ? (products.find((x) => x.id === drawer.product.id) || drawer.product) : null}
          defaultListId={defaultListId}
          paraBirimleri={paraBirimleri}
          catIndex={catIndex}
          onClose={() => setDrawer(null)}
          onDelete={askDeleteProduct}
          onPriceRowsChanged={refetchProducts}
          onAskDelete={askConfirm}
          notify={notify}
          onSaved={(isNew) => notify(isNew ? 'Ürün eklendi.' : 'Değişiklikler kaydedildi.')}
        />
      )}
      {manage && <ManageModal type={manage} catIndex={catIndex} onClose={() => setManage(null)} askConfirm={askConfirm} />}
      {excelOpen && <ExcelImportModal onClose={() => setExcelOpen(false)} />}
      {excelExportOpen && (
        <ExcelExportModal
          allProducts={products}
          catIndex={catIndex}
          markalar={markalar}
          priceLists={customLists}
          activeTab={isStandard ? 'standart' : activeTab}
          activePriceMap={isStandard ? null : priceList.map}
          onClose={() => setExcelExportOpen(false)}
          notify={notify}
        />
      )}
      {newListOpen && (
        <NewPriceListDialog
          onClose={() => setNewListOpen(false)}
          onCreated={(fresh) => {
            const prevIds = new Set(priceLists.map((t) => t.id));
            const created = fresh.find((t) => !prevIds.has(t.id));
            setPriceLists(fresh);
            setNewListOpen(false);
            if (created) setActiveTab(created.id);
            notify('Fiyat listesi oluşturuldu.');
          }}
        />
      )}
      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          message={confirm.message}
          onCancel={() => setConfirm(null)}
          onConfirm={() => { confirm.onConfirm(); setConfirm(null); }}
        />
      )}
      {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
      <Toast toast={toast} />
      {isStandard && (
        <BulkActions
          selectedProducts={selectedProducts}
          priceLists={customLists}
          activeTab={isStandard ? 'standart' : activeTab}
          markalar={markalar}
          catIndex={catIndex}
          onClear={clearSelection}
          onDone={onBulkDone}
          notify={notify}
        />
      )}
      {uploadingImage && <div className="pr-uploading" role="status"><i /> Görsel yükleniyor…</div>}
    </div>
  );
}
