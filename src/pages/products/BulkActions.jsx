import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import Layer from './Layer';
import { I } from './icons';
import { fmtMoney, foldTr, sanitizeDecimal } from './helpers';

async function runBulk(action, ids, payload = {}) {
  const res = await fetch('/api/urunler/toplu-islem', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ action, ids, payload }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Toplu işlem başarısız oldu.');
  return data;
}

function calcPreviewPrice(oldVal, direction, type, numVal, round) {
  const old = Number(oldVal) || 0;
  if (!(old > 0) || !(numVal > 0)) return old;
  const delta = type === 'percent' ? old * (numVal / 100) : numVal;
  const raw = direction === 'inc' ? old + delta : Math.max(0, old - delta);
  return round === 'int' ? Math.round(raw) : Math.round(raw * 100) / 100;
}

export default function BulkActions({
  selectedProducts,
  priceLists = [],
  activeTab = 'standart',
  markalar = [],
  catIndex,
  onClear,
  onDone,
  notify,
}) {
  const [modal, setModal] = useState(null); // 'price' | 'brand' | 'category' | 'delete'
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  // Fiyat modalı state
  const [direction, setDirection] = useState('inc'); // inc | dec
  const [priceType, setPriceType] = useState('percent'); // percent | amount
  const [priceVal, setPriceVal] = useState('');
  const [roundMode, setRoundMode] = useState('2dec'); // 2dec | int
  const [targetList, setTargetList] = useState('default'); // default | all | <id>

  // Marka modalı state
  const [brandQ, setBrandQ] = useState('');
  const [pickedBrand, setPickedBrand] = useState(null); // marka id | '__none__'

  // Kategori modalı state
  const [catQ, setCatQ] = useState('');
  const [catMode, setCatMode] = useState('add'); // add | replace
  const [pickedCats, setPickedCats] = useState(() => new Set());

  const ids = useMemo(() => selectedProducts.map((p) => p.id), [selectedProducts]);
  const count = ids.length;

  const previewItems = useMemo(() => {
    const num = parseFloat(String(priceVal).replace(',', '.'));
    return selectedProducts
      .filter((p) => p.price > 0)
      .slice(0, 3)
      .map((p) => ({
        id: p.id,
        name: p.name,
        sembol: p.pbSembol || '₺',
        oldPrice: p.price,
        newPrice: Number.isFinite(num) && num > 0 ? calcPreviewPrice(p.price, direction, priceType, num, roundMode) : p.price,
      }));
  }, [selectedProducts, priceVal, direction, priceType, roundMode]);

  const filteredBrands = useMemo(() => {
    const s = foldTr(brandQ.trim());
    const list = [...markalar].sort((a, b) => String(a.ad || '').localeCompare(String(b.ad || ''), 'tr'));
    return s ? list.filter((m) => foldTr(m.ad || '').includes(s)) : list;
  }, [markalar, brandQ]);

  const filteredCats = useMemo(() => {
    const s = foldTr(catQ.trim());
    const flat = catIndex?.flat || [];
    return s ? flat.filter((c) => foldTr(c.path).includes(s)) : flat;
  }, [catIndex, catQ]);

  if (count === 0) return null;

  const closeModal = () => {
    if (busy) return;
    setModal(null);
    setErr('');
  };

  const openPrice = () => {
    setDirection('inc');
    setPriceType('percent');
    setPriceVal('');
    setRoundMode('2dec');
    setTargetList(activeTab && activeTab !== 'standart' ? String(activeTab) : 'default');
    setErr('');
    setModal('price');
  };

  const openBrand = () => {
    setBrandQ('');
    setPickedBrand(null);
    setErr('');
    setModal('brand');
  };

  const openCategory = () => {
    setCatQ('');
    setCatMode('add');
    setPickedCats(new Set());
    setErr('');
    setModal('category');
  };

  const doStock = async (inStock) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await runBulk('stock', ids, { inStock });
      await onDone?.(res.message);
    } catch (e) {
      notify?.(e.message, 'warn');
    } finally {
      setBusy(false);
    }
  };

  const submitPrice = async () => {
    const num = parseFloat(String(priceVal).replace(',', '.'));
    if (!Number.isFinite(num) || num <= 0) {
      setErr('Geçerli bir pozitif değer girin.');
      return;
    }
    if (direction === 'dec' && priceType === 'percent' && num >= 100) {
      setErr('İndirim oranı %100\'den küçük olmalıdır.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const listId = targetList === 'all' ? 'all' : (targetList === 'default' ? 'default' : Number(targetList));
      const res = await runBulk('price', ids, { direction, type: priceType, value: num, round: roundMode, listId });
      setModal(null);
      await onDone?.(res.message);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const submitBrand = async () => {
    if (pickedBrand == null) {
      setErr('Bir marka seçin veya "Markasız yap" seçeneğini işaretleyin.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const markaId = pickedBrand === '__none__' ? null : Number(pickedBrand);
      const res = await runBulk('brand', ids, { markaId });
      setModal(null);
      await onDone?.(res.message);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const submitCategory = async () => {
    if (catMode === 'add' && pickedCats.size === 0) {
      setErr('En az 1 kategori seçmelisiniz.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const res = await runBulk('category', ids, { mode: catMode, categoryIds: [...pickedCats] });
      setModal(null);
      await onDone?.(res.message);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const submitDelete = async () => {
    setBusy(true);
    setErr('');
    try {
      const res = await runBulk('delete', ids, {});
      setModal(null);
      await onDone?.(res.message);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {createPortal(
        <div className="pr-bulkbar" role="region" aria-label="Toplu işlemler">
          <div className="pr-bulk-count">
            <b>{count}</b>
            <span>seçili</span>
          </div>
          <div className="pr-bulk-acts">
            <button type="button" className="pr-bulk-btn is-accent" onClick={openPrice} disabled={busy}>
              <I.percent size={15} /><span>Zam / İndirim</span>
            </button>
            <button type="button" className="pr-bulk-btn" onClick={() => doStock(true)} disabled={busy}>
              <I.check size={15} /><span>Stokta Var</span>
            </button>
            <button type="button" className="pr-bulk-btn" onClick={() => doStock(false)} disabled={busy}>
              <I.x size={15} /><span>Stokta Yok</span>
            </button>
            <button type="button" className="pr-bulk-btn" onClick={openBrand} disabled={busy}>
              <I.tag size={15} /><span>Marka</span>
            </button>
            <button type="button" className="pr-bulk-btn" onClick={openCategory} disabled={busy}>
              <I.folder size={15} /><span>Kategori</span>
            </button>
            <button type="button" className="pr-bulk-btn is-danger" onClick={() => { setErr(''); setModal('delete'); }} disabled={busy}>
              <I.trash size={15} /><span>Sil</span>
            </button>
          </div>
          <button type="button" className="pr-bulk-clear" onClick={onClear} disabled={busy} title="Seçimi temizle" aria-label="Seçimi temizle">
            <I.x size={16} />
          </button>
        </div>,
        document.body
      )}

      {/* TOPLU FİYAT GÜNCELLEME MODALI */}
      {modal === 'price' && (
        <Layer onClose={closeModal} center>
          <div className="adm-sheet pr-sheet is-sm" role="dialog" aria-modal="true" aria-label="Toplu Fiyat Güncelle">
            <div className="adm-grip" />
            <div className="adm-sheet-head">
              <span className="pr-sheet-ico"><I.percent size={22} /></span>
              <div>
                <h2>Toplu Zam / İndirim</h2>
                <p>{count} seçili ürünün liste fiyatını güncelle</p>
              </div>
              <button type="button" className="adm-x" onClick={closeModal} aria-label="Kapat" disabled={busy}><I.x size={18} /></button>
            </div>
            <div className="adm-sheet-body pr-bulk-body">
              <div className="pr-bulk-row2">
                <div className="pr-seg is-fill" role="group" aria-label="İşlem yönü">
                  <button type="button" className={direction === 'inc' ? 'is-on' : ''} onClick={() => setDirection('inc')}>+ Zam</button>
                  <button type="button" className={direction === 'dec' ? 'is-on' : ''} onClick={() => setDirection('dec')}>− İndirim</button>
                </div>
                <div className="pr-seg is-fill" role="group" aria-label="Hesaplama türü">
                  <button type="button" className={priceType === 'percent' ? 'is-on' : ''} onClick={() => setPriceType('percent')}>% Yüzde</button>
                  <button type="button" className={priceType === 'amount' ? 'is-on' : ''} onClick={() => setPriceType('amount')}>₺ Tutar</button>
                </div>
              </div>

              <div className="adm-field">
                <span>{priceType === 'percent' ? 'Oran (%)' : 'Tutar (₺)'}</span>
                <input
                  autoFocus
                  inputMode="decimal"
                  value={priceVal}
                  onChange={(e) => setPriceVal(sanitizeDecimal(e.target.value))}
                  onKeyDown={(e) => { if (e.key === 'Enter') submitPrice(); }}
                  placeholder={priceType === 'percent' ? 'Örn. 10' : 'Örn. 5'}
                />
              </div>

              <div className="pr-bulk-optrow">
                <span className="pr-ex-lbl">Yuvarlama</span>
                <div className="pr-seg is-sm" role="group" aria-label="Yuvarlama">
                  <button type="button" className={roundMode === '2dec' ? 'is-on' : ''} onClick={() => setRoundMode('2dec')}>Kuruşlu (0,01)</button>
                  <button type="button" className={roundMode === 'int' ? 'is-on' : ''} onClick={() => setRoundMode('int')}>Tam TL</button>
                </div>
              </div>

              {priceLists.length > 0 && (
                <div className="pr-bulk-optrow">
                  <span className="pr-ex-lbl">Fiyat Listesi</span>
                  <div className="pr-ex-pills" role="radiogroup" aria-label="Hedef fiyat listesi">
                    <button type="button" className={`pr-ex-pill${targetList === 'default' ? ' is-on' : ''}`} onClick={() => setTargetList('default')}>Varsayılan</button>
                    {priceLists.map((l) => (
                      <button key={l.id} type="button" className={`pr-ex-pill${targetList === String(l.id) ? ' is-on' : ''}`} onClick={() => setTargetList(String(l.id))}>{l.ad}</button>
                    ))}
                    <button type="button" className={`pr-ex-pill${targetList === 'all' ? ' is-on' : ''}`} onClick={() => setTargetList('all')}>Tüm Listeler</button>
                  </div>
                </div>
              )}

              {previewItems.length > 0 && (
                <div className="pr-bulk-preview">
                  <span className="pr-ex-lbl">Önizleme</span>
                  {previewItems.map((it) => (
                    <div key={it.id} className="pr-bulk-prevrow">
                      <b title={it.name}>{it.name}</b>
                      <span>
                        <s>{fmtMoney(it.oldPrice, it.sembol)}</s>
                        <i>→</i>
                        <strong>{fmtMoney(it.newPrice, it.sembol)}</strong>
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {err && <div className="adm-note is-err" role="alert"><I.alert size={17} />{err}</div>}

              <div className="adm-row">
                <button type="button" className="adm-btn is-ghost" onClick={closeModal} disabled={busy}>Vazgeç</button>
                <button type="button" className="adm-btn" onClick={submitPrice} disabled={busy || !priceVal}>
                  {busy ? 'Uygulanıyor…' : `${count} Ürüne Uygula`}
                </button>
              </div>
            </div>
          </div>
        </Layer>
      )}

      {/* TOPLU MARKA MODALI */}
      {modal === 'brand' && (
        <Layer onClose={closeModal} center>
          <div className="adm-sheet pr-sheet is-sm" role="dialog" aria-modal="true" aria-label="Toplu Marka Değiştir">
            <div className="adm-grip" />
            <div className="adm-sheet-head">
              <span className="pr-sheet-ico"><I.tag size={22} /></span>
              <div>
                <h2>Toplu Marka Değiştir</h2>
                <p>{count} seçili ürüne marka ata</p>
              </div>
              <button type="button" className="adm-x" onClick={closeModal} aria-label="Kapat" disabled={busy}><I.x size={18} /></button>
            </div>
            <div className="adm-sheet-body pr-bulk-body">
              <div className="pr-catpick-search">
                <I.search size={15} />
                <input autoFocus value={brandQ} onChange={(e) => setBrandQ(e.target.value)} placeholder="Marka ara…" aria-label="Marka ara" />
              </div>
              <div className="pr-bulk-picklist">
                <button
                  type="button"
                  className={`pr-opt${pickedBrand === '__none__' ? ' is-on' : ''}`}
                  onClick={() => setPickedBrand('__none__')}
                >
                  <span>Markasız yap (kaldır)</span>
                  {pickedBrand === '__none__' && <I.check size={15} className="pr-opt-chk" />}
                </button>
                {filteredBrands.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`pr-opt${pickedBrand === m.id ? ' is-on' : ''}`}
                    onClick={() => setPickedBrand(m.id)}
                  >
                    <span>{m.ad}</span>
                    {pickedBrand === m.id && <I.check size={15} className="pr-opt-chk" />}
                  </button>
                ))}
              </div>
              {err && <div className="adm-note is-err" role="alert"><I.alert size={17} />{err}</div>}
              <div className="adm-row">
                <button type="button" className="adm-btn is-ghost" onClick={closeModal} disabled={busy}>Vazgeç</button>
                <button type="button" className="adm-btn" onClick={submitBrand} disabled={busy || pickedBrand == null}>
                  {busy ? 'Kaydediliyor…' : 'Markayı Uygula'}
                </button>
              </div>
            </div>
          </div>
        </Layer>
      )}

      {/* TOPLU KATEGORİ MODALI */}
      {modal === 'category' && (
        <Layer onClose={closeModal} center>
          <div className="adm-sheet pr-sheet is-sm" role="dialog" aria-modal="true" aria-label="Toplu Kategori">
            <div className="adm-grip" />
            <div className="adm-sheet-head">
              <span className="pr-sheet-ico"><I.folder size={22} /></span>
              <div>
                <h2>Toplu Kategori</h2>
                <p>{count} seçili ürünün kategorilerini düzenle</p>
              </div>
              <button type="button" className="adm-x" onClick={closeModal} aria-label="Kapat" disabled={busy}><I.x size={18} /></button>
            </div>
            <div className="adm-sheet-body pr-bulk-body">
              <div className="pr-seg is-fill" role="group" aria-label="Kategori işlem modu">
                <button type="button" className={catMode === 'add' ? 'is-on' : ''} onClick={() => setCatMode('add')}>Mevcutlara Ekle</button>
                <button type="button" className={catMode === 'replace' ? 'is-on' : ''} onClick={() => setCatMode('replace')}>Kategorileri Değiştir</button>
              </div>
              <div className="pr-catpick-search">
                <I.search size={15} />
                <input autoFocus value={catQ} onChange={(e) => setCatQ(e.target.value)} placeholder="Kategori ara…" aria-label="Kategori ara" />
              </div>
              <div className="pr-bulk-picklist">
                {filteredCats.map((c) => {
                  const on = pickedCats.has(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={`pr-catpick-item${on ? ' is-on' : ''}`}
                      style={{ paddingLeft: catQ.trim() ? 12 : 12 + c.level * 16 }}
                      onClick={() => setPickedCats((prev) => {
                        const n = new Set(prev);
                        if (n.has(c.id)) n.delete(c.id);
                        else n.add(c.id);
                        return n;
                      })}
                    >
                      <span className="pr-check">{on && <I.check size={13} stroke={3} />}</span>
                      <span className="pr-catpick-name">{catQ.trim() ? c.path : c.name}</span>
                    </button>
                  );
                })}
              </div>
              {err && <div className="adm-note is-err" role="alert"><I.alert size={17} />{err}</div>}
              <div className="adm-row">
                <button type="button" className="adm-btn is-ghost" onClick={closeModal} disabled={busy}>Vazgeç</button>
                <button type="button" className="adm-btn" onClick={submitCategory} disabled={busy || (catMode === 'add' && pickedCats.size === 0)}>
                  {busy ? 'Kaydediliyor…' : 'Kategorileri Uygula'}
                </button>
              </div>
            </div>
          </div>
        </Layer>
      )}

      {/* TOPLU SİLME ONAY MODALI */}
      {modal === 'delete' && (
        <Layer onClose={closeModal} center>
          <div className="adm-dialog" role="alertdialog" aria-modal="true" aria-label="Toplu Silme Onayı">
            <span className="adm-dialog-ico"><I.trash size={26} /></span>
            <h3>{count} ürün silinsin mi?</h3>
            <p>Seçili <b>{count}</b> ürün ve tüm fiyat satırları kalıcı olarak silinecek. Bu işlem geri alınamaz.</p>
            {err && <div className="adm-note is-err" style={{ marginBottom: 14 }} role="alert"><I.alert size={17} />{err}</div>}
            <div className="adm-row">
              <button type="button" className="adm-btn is-ghost" onClick={closeModal} disabled={busy}>Vazgeç</button>
              <button type="button" className="adm-btn is-danger" onClick={submitDelete} disabled={busy}>
                {busy ? 'Siliniyor…' : `${count} Ürünü Sil`}
              </button>
            </div>
          </div>
        </Layer>
      )}
    </>
  );
}
