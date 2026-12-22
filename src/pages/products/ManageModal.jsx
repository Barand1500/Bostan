import { useMemo, useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import Layer from './Layer';
import { SelectDropdown } from './cells';
import { I } from './icons';
import { foldTr, iskontoLabel, sanitizeDecimal, sanitizeIskonto } from './helpers';

const META = {
  categories: { title: 'Kategoriler', icon: 'folder', fieldLabel: 'Kategori Adı', placeholder: 'Yeni Kategori Adı', empty: 'Henüz kategori eklenmemiş.' },
  units: { title: 'Birim Tanımları', icon: 'ruler', fieldLabel: 'Birim Adı', placeholder: 'Yeni Birim (kg, adet, koli…)', empty: 'Henüz birim tanımı eklenmemiş.' },
  markalar: { title: 'Markalar', icon: 'tag', fieldLabel: 'Marka Adı', placeholder: 'Yeni Marka Adı', empty: 'Henüz marka eklenmemiş.' },
  kdv: { title: 'KDV Oranları', icon: 'percent', fieldLabel: 'KDV Oranı (%)', placeholder: 'Oran (%)', empty: 'Henüz KDV oranı eklenmemiş.' },
};

// İskonto rozeti: tıkla → küçük düzenleyici
function IskontoEdit({ orani, tipi, onSave }) {
  const [draft, setDraft] = useState(null);
  const label = iskontoLabel(orani, tipi);

  const commit = () => {
    if (!draft) return;
    const str = draft.orani.trim() || null;
    onSave(str, str ? draft.tipi : null);
    setDraft(null);
  };

  if (!draft) {
    return (
      <button type="button" className={`pr-iskpill${label ? ' is-set' : ''}`} title="İskonto — değiştirmek için tıklayın" onClick={() => setDraft({ tipi: tipi || 'oran', orani: orani != null ? String(orani) : '' })}>
        <I.percent size={13} /> {label ? label.text : 'İskonto'}
      </button>
    );
  }
  return (
    <div
      className="pr-iskedit"
      onBlur={(e) => {
        if (e.relatedTarget && (e.currentTarget.contains(e.relatedTarget) || e.relatedTarget.closest?.('.pr-pop'))) return;
        commit();
      }}
    >
      <SelectDropdown
        className="is-sm"
        minWidth={110}
        value={draft.tipi}
        onChange={(v) => setDraft((p) => ({ ...p, tipi: v }))}
        options={[{ value: 'oran', label: '%' }, { value: 'tutar', label: '₺' }]}
        ariaLabel="İskonto türü"
      />
      <input
        autoFocus
        value={draft.orani}
        placeholder="0"
        aria-label="İskonto değeri"
        onChange={(e) => setDraft((p) => ({ ...p, orani: sanitizeIskonto(e.target.value) }))}
        onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setDraft(null); }}
      />
      <button type="button" className="pr-iskok" onMouseDown={(e) => e.preventDefault()} onClick={commit} aria-label="Kaydet"><I.check size={14} stroke={2.6} /></button>
    </div>
  );
}

// Ad / değer için satır içi yeniden adlandırma
function InlineName({ value, display, type = 'text', onSave, className = '' }) {
  const [draft, setDraft] = useState(null);
  const commit = () => {
    const v = (draft ?? '').toString().trim();
    setDraft(null);
    if (v && v !== String(value)) onSave(v);
  };
  if (draft == null) {
    return (
      <button type="button" className={`pr-iname ${className}`} onClick={() => setDraft(String(value))} title="Adı değiştirmek için tıklayın">
        <span>{display ?? value}</span><I.pencil size={14} />
      </button>
    );
  }
  return (
    <input
      autoFocus
      className="pr-iinput"
      type="text"
      inputMode={type === 'number' ? 'decimal' : undefined}
      value={draft}
      onChange={(e) => setDraft(type === 'number' ? sanitizeDecimal(e.target.value) : e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setDraft(null); }}
    />
  );
}

export default function ManageModal({ type, catIndex, onClose, askConfirm }) {
  const {
    categories, units, markalar, kdvOranlari,
    addCategory, updateCategory, deleteCategory,
    addUnit, updateUnit, deleteUnit,
    addMarka, updateMarka, deleteMarka,
    addKdvOrani, updateKdvOrani, deleteKdvOrani, refetchKdvOranlari,
  } = useData();
  const meta = META[type];
  const Ico = I[meta.icon];

  const [input, setInput] = useState('');
  const [parent, setParent] = useState('');
  const [editingCatId, setEditingCatId] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [brandImg, setBrandImg] = useState(null);
  const [brandFile, setBrandFile] = useState(null);
  const fileRef = useRef(null);

  const count = { categories: categories.length, units: units.length, markalar: markalar.length, kdv: kdvOranlari.length }[type];

  const submit = async (e) => {
    e?.preventDefault();
    setError('');
    if (type === 'kdv') {
      const oran = parseFloat(input);
      if (isNaN(oran) || oran < 0 || oran > 100) { setError('Lütfen 0-100 arasında geçerli bir oran girin.'); return; }
      if (kdvOranlari.some((k) => parseFloat(k.oran) === oran)) { setError(`%${oran} oranı zaten mevcut.`); return; }
      const result = await addKdvOrani(oran);
      if (result?.ok) { await refetchKdvOranlari(); setInput(''); } else setError(result?.error || 'KDV oranı eklenemedi.');
      return;
    }
    const name = input.trim();
    if (!name) return;
    if (type === 'units') {
      if (units.some((u) => u.name.toLowerCase() === name.toLowerCase())) { setError(`"${name}" adlı birim zaten mevcut.`); return; }
      addUnit(name);
    } else if (type === 'categories') {
      if (editingCatId) {
        await updateCategory(editingCatId, name, parent || null);
        setEditingCatId(null);
      } else {
        const dup = categories.some((c) => c.name.toLowerCase() === name.toLowerCase() && (c.parentId || null) === (parent ? parseInt(parent) : null));
        if (dup) { setError(`"${name}" adlı kategori zaten mevcut.`); return; }
        addCategory(name, parent || null);
      }
    } else if (type === 'markalar') {
      if (markalar.some((m) => m.ad.toLowerCase() === name.toLowerCase())) { setError(`"${name}" adlı marka zaten mevcut.`); return; }
      addMarka(name, brandImg, brandFile);
      setBrandImg(null);
      setBrandFile(null);
    }
    setInput('');
  };

  const startEditCat = (c) => { setInput(c.name); setParent(c.parentId ? String(c.parentId) : ''); setEditingCatId(c.id); setError(''); };
  const cancelEditCat = () => { setEditingCatId(null); setInput(''); setParent(''); setError(''); };

  const pickBrandImg = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setBrandFile(file);
    setBrandImg(URL.createObjectURL(file));
    e.target.value = '';
  };

  const needle = foldTr(q.trim());
  const list = useMemo(() => {
    if (type === 'units') return units.filter((u) => foldTr(u.name).includes(needle));
    if (type === 'markalar') return markalar.filter((m) => foldTr(m.ad).includes(needle)).sort((a, b) => ((a.sira ?? 0) - (b.sira ?? 0)) || a.ad.localeCompare(b.ad, 'tr'));
    if (type === 'kdv') return kdvOranlari;
    if (!needle) return catIndex.flat;
    return catIndex.flat.filter((c) => foldTr(c.path).includes(needle));
  }, [type, units, markalar, kdvOranlari, catIndex, needle]);

  const showSearch = type !== 'kdv' && count > 7;

  return (
    <Layer onClose={onClose}>
      <div className="adm-sheet pr-sheet is-manage" role="dialog" aria-modal="true" aria-label={meta.title}>
        <div className="adm-grip" />
        <div className="adm-sheet-head">
          <span className="pr-sheet-ico"><Ico size={22} /></span>
          <div><h2>{meta.title}</h2><p>{count} kayıt</p></div>
          <button type="button" className="adm-x" onClick={onClose} aria-label="Kapat"><I.x size={18} /></button>
        </div>

        <form className="pr-manage-add" onSubmit={submit}>
          {type === 'categories' && editingCatId && (
            <div className="pr-editing"><I.pencil size={15} /> <span>Düzenleniyor: <b>{categories.find((c) => c.id === editingCatId)?.name}</b></span>
              <button type="button" onClick={cancelEditCat} aria-label="Düzenlemeyi bırak"><I.x size={14} /></button></div>
          )}
          <div className="pr-manage-row">
            {type === 'markalar' && (
              <>
                <input ref={fileRef} type="file" hidden accept="image/*" onChange={pickBrandImg} />
                <button type="button" className={`pr-brandtile${brandImg ? ' has-img' : ''}`} onClick={() => (brandImg ? (setBrandImg(null), setBrandFile(null)) : fileRef.current?.click())} title={brandImg ? 'Görseli kaldır' : 'Marka görseli ekle'}>
                  {brandImg ? <img src={brandImg} alt="" /> : <I.camera size={20} />}
                </button>
              </>
            )}
            <label className="bx-fl pr-manage-in">
              <span className="bx-fl-lbl">{editingCatId ? 'Kategori Adı' : meta.fieldLabel}</span>
              <input
                className="pr-input"
                type="text"
                inputMode={type === 'kdv' ? 'decimal' : undefined}
                value={input}
                onChange={(e) => { setInput(type === 'kdv' ? sanitizeDecimal(e.target.value) : e.target.value); setError(''); }}
                placeholder={editingCatId ? 'Kategori adını düzenleyin' : meta.placeholder}
                aria-label={meta.placeholder}
              />
            </label>
            <button type="submit" className="adm-btn pr-btn-sm" disabled={!input.trim()}>
              {editingCatId ? <><I.check size={16} stroke={2.4} /> Kaydet</> : <><I.plus size={16} stroke={2.4} /> Ekle</>}
            </button>
          </div>
          {type === 'categories' && (
            <div className="bx-fl">
              <span className="bx-fl-lbl">Üst Kategori</span>
              <SelectDropdown
                searchable
                searchPlaceholder="Üst kategori ara…"
                value={parent}
                onChange={setParent}
                options={[{ value: '', label: 'Ana Kategori' }, ...catIndex.flat.filter((c) => c.id !== editingCatId).map((c) => ({ value: String(c.id), label: c.path }))]}
                placeholder="Ana Kategori"
                ariaLabel="Üst Kategori"
              />
            </div>
          )}
          {error && <div className="adm-note is-err" role="alert"><I.alert size={18} />{error}</div>}
        </form>

        {showSearch && (
          <label className="pr-manage-search bx-search-notch is-card">
            <span className="bx-fl-lbl">Listede Ara</span>
            <I.search size={16} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Listede ara…" aria-label="Listede ara" />
            {q && (
              <button type="button" className="pr-manage-search-x" onClick={() => setQ('')} aria-label="Aramayı temizle">
                <I.x size={14} />
              </button>
            )}
          </label>
        )}

        <div className="pr-manage-list">
          {list.length === 0 && <div className="pr-manage-empty">{q ? 'Sonuç bulunamadı.' : meta.empty}</div>}

          {type === 'units' && list.map((u) => (
            <div key={u.id} className="pr-mrow">
              <InlineName value={u.name} onSave={(v) => updateUnit(u.id, v)} />
              <span className="pr-mrow-act">
                <button type="button" className="pr-icobtn is-danger" title="Sil" aria-label={`${u.name} birimini sil`} onClick={() => askConfirm(`"${u.name}" birimini silmek istiyor musunuz?`, () => deleteUnit(u.id))}><I.trash size={16} /></button>
              </span>
            </div>
          ))}

          {type === 'kdv' && list.map((k) => (
            <div key={k.id} className="pr-mrow">
              <InlineName
                value={String(parseFloat(k.oran))}
                display={`%${parseFloat(k.oran)}`}
                type="number"
                onSave={(v) => {
                  const n = parseFloat(v);
                  if (isNaN(n) || n < 0 || n > 100) { setError('Lütfen 0-100 arasında geçerli bir oran girin.'); return; }
                  if (kdvOranlari.some((x) => x.id !== k.id && parseFloat(x.oran) === n)) { setError(`%${n} oranı zaten mevcut.`); return; }
                  setError('');
                  updateKdvOrani(k.id, n);
                }}
              />
              <span className="pr-mrow-act">
                <button type="button" className="pr-icobtn is-danger" title="Sil" aria-label={`%${parseFloat(k.oran)} oranını sil`} onClick={() => askConfirm(`"%${parseFloat(k.oran)}" KDV oranını silmek istiyor musunuz?`, () => deleteKdvOrani(k.id))}><I.trash size={16} /></button>
              </span>
            </div>
          ))}

          {type === 'categories' && list.map((c) => (
            <div key={c.id} className={`pr-mrow${editingCatId === c.id ? ' is-editing' : ''}`} style={{ paddingLeft: 14 + c.level * 20 }}>
              <span className={`pr-treemark${c.level > 0 ? ' is-sub' : ''}`}>{c.level > 0 ? '↳' : <I.folder size={16} />}</span>
              <span className="pr-mrow-main">
                <b>{c.name}</b>
                {c.level > 0 && needle && <small>{c.path}</small>}
              </span>
              <IskontoEdit
                orani={c.iskontoOrani}
                tipi={c.iskontoTipi}
                onSave={(str, tip) => updateCategory(c.id, c.name, c.parentId ? String(c.parentId) : null, str, tip)}
              />
              <span className="pr-mrow-act">
                <button type="button" className="pr-icobtn" title="Düzenle" aria-label={`${c.name} kategorisini düzenle`} onClick={() => startEditCat(c)}><I.pencil size={16} /></button>
                <button type="button" className="pr-icobtn is-danger" title="Sil" aria-label={`${c.name} kategorisini sil`} onClick={() => askConfirm(`"${c.name}" kategorisini silmek istiyor musunuz?`, () => deleteCategory(c.id))}><I.trash size={16} /></button>
              </span>
            </div>
          ))}

          {type === 'markalar' && list.map((m) => (
            <div key={m.id} className="pr-mrow">
              <span className="pr-brandwrap">
                <button
                  type="button"
                  className={`pr-brandtile is-sm${m.gorsel ? ' has-img' : ''}`}
                  title="Görseli değiştirmek için tıklayın"
                  onClick={() => {
                    const el = document.createElement('input');
                    el.type = 'file'; el.accept = 'image/*';
                    el.onchange = (ev) => { const file = ev.target.files[0]; if (file) updateMarka(m.id, m.ad, URL.createObjectURL(file), file); };
                    el.click();
                  }}
                >
                  {m.gorsel ? <img src={m.gorsel} alt={m.ad} /> : <I.camera size={16} />}
                </button>
                {m.gorsel && (
                  <button type="button" className="pr-brandx" title="Görseli kaldır" aria-label="Görseli kaldır" onClick={() => askConfirm(`"${m.ad}" markasının görselini silmek istiyor musunuz?`, () => updateMarka(m.id, m.ad, null))}><I.x size={11} stroke={3} /></button>
                )}
              </span>
              <InlineName value={m.ad} className="is-grow" onSave={(v) => updateMarka(m.id, v, m.gorsel)} />
              <IskontoEdit
                orani={m.iskontoOrani}
                tipi={m.iskontoTipi}
                onSave={(str, tip) => updateMarka(m.id, m.ad, m.gorsel, null, str, tip)}
              />
              <span className="pr-mrow-act">
                <button type="button" className="pr-icobtn is-danger" title="Sil" aria-label={`${m.ad} markasını sil`} onClick={() => askConfirm(`"${m.ad}" markasını silmek istiyor musunuz?`, () => deleteMarka(m.id))}><I.trash size={16} /></button>
              </span>
            </div>
          ))}
        </div>
      </div>
    </Layer>
  );
}
