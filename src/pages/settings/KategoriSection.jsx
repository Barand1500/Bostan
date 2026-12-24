import { useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import { foldTr } from '../../utils/turkishSearch';
import { I } from './icons';
import { buildTree, descendantIds, kategoriYolu } from './helpers';
import { useSection, useNotify } from './registry';
import { Card, Confirm, Empty, ParentPicker, SectionHead, Spinner } from './ui';

const JSON_HEADERS = { 'Content-Type': 'application/json' };

/** Kategori ağacı: ekle, düzenle, sil, aynı seviyede sürükleyerek sırala */
export default function KategoriSection() {
  const { categories, fetchData } = useData();
  const notify = useNotify();
  const nameRef = useRef(null);

  const [siraEdit, setSiraEdit] = useState({}); // id -> yeni sıra
  const [saving, setSaving] = useState(false);
  const [yeniAd, setYeniAd] = useState('');
  const [yeniUst, setYeniUst] = useState(null);
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState(null); // { id, ad, parentId }
  const [editBusy, setEditBusy] = useState(false);
  const [delAsk, setDelAsk] = useState(null);
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [dragId, setDragId] = useState(null);

  const raw = (categories || []).map(k => ({ id: k.id, ad: k.kategori_adi || k.name || '', sira: k.sira || 0, parentId: k.parentId || null }));
  const local = raw.map(k => (k.id in siraEdit ? { ...k, sira: siraEdit[k.id] } : k));
  const tree = buildTree(local);
  const dirty = raw.some(k => k.id in siraEdit && siraEdit[k.id] !== k.sira);
  const typed = yeniAd.trim();
  const needle = foldTr(typed);
  const isDup = typed !== '' && local.some(k => k.ad.trim().toLocaleLowerCase('tr-TR') === typed.toLocaleLowerCase('tr-TR') && (k.parentId || null) === (yeniUst || null));

  // Arama varsa tüm eşleşenleri (kapalı üstlerin altındakiler dahil) göster; yoksa üst kategorisi kapalı olanları gizle
  const visible = [];
  if (needle) {
    for (const k of tree) {
      if (foldTr(kategoriYolu(local, k.id)).includes(needle)) visible.push(k);
    }
  } else {
    let hideBelow = null;
    for (const k of tree) {
      if (hideBelow !== null && k.depth > hideBelow) continue;
      hideBelow = null;
      visible.push(k);
      if (collapsed.has(k.id) && k.childCount > 0) hideBelow = k.depth;
    }
  }

  const idSet = new Set(local.map(k => k.id));
  const effParent = (k) => (k.parentId && idSet.has(k.parentId) ? k.parentId : null);
  const siblingsOf = (id) => {
    const me = local.find(k => k.id === id);
    if (!me) return [];
    const p = effParent(me);
    return tree.filter(k => effParent(k) === p);
  };

  const applyOrder = (ids) => {
    setSiraEdit(prev => {
      const out = { ...prev };
      ids.forEach((id, i) => {
        const orig = raw.find(r => r.id === id);
        if (orig && orig.sira === i) delete out[id]; else out[id] = i;
      });
      return out;
    });
  };

  const reorder = (id, targetId) => {
    if (id === targetId) return;
    const sib = siblingsOf(id);
    if (!sib.some(k => k.id === targetId)) {
      notify({ ok: false, text: 'Yalnızca aynı seviyedeki kategoriler arasında sıralama yapılabilir. Seviye değiştirmek için düzenleyip üst kategori seçin.' });
      return;
    }
    const ids = sib.map(k => k.id);
    const from = ids.indexOf(id);
    const to = ids.indexOf(targetId);
    ids.splice(from, 1);
    ids.splice(to, 0, id);
    applyOrder(ids);
  };

  const step = (id, dir) => {
    const ids = siblingsOf(id).map(k => k.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    applyOrder(ids);
  };

  const saveOrder = async () => {
    setSaving(true);
    try {
      const changed = local.filter(k => k.id in siraEdit && siraEdit[k.id] !== (raw.find(r => r.id === k.id)?.sira));
      await Promise.all(changed.map(async (kat) => {
        const res = await fetch(`/api/kategoriler/${kat.id}`, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ kategori_adi: kat.ad, ust_kategori_id: kat.parentId || null, sira: kat.sira }) });
        const data = await res.json();
        if (!res.ok) throw new Error(`${kat.ad}: ${data.error || res.statusText}`);
      }));
      await fetchData();
      setSiraEdit({});
      notify({ ok: true, text: 'Kategori sıralaması kaydedildi.' });
    } catch (err) {
      notify({ ok: false, text: 'Sıralama kaydedilemedi: ' + err.message });
    }
    setSaving(false);
  };

  useSection('kategori', {
    dirty, saving, summary: `${raw.length} kategori`,
    onSave: saveOrder, onDiscard: () => setSiraEdit({}),
  });

  const ekle = async () => {
    const ad = yeniAd.trim();
    if (!ad) { nameRef.current?.focus(); return; }
    if (isDup) { notify({ ok: false, text: `"${ad}" adlı kategori bu seviyede zaten var.` }); return; }
    setAdding(true);
    try {
      const r = await fetch('/api/kategoriler', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ kategori_adi: ad, ust_kategori_id: yeniUst }) });
      const data = await r.json();
      if (r.ok) {
        notify({ ok: true, text: yeniUst ? 'Alt kategori eklendi.' : 'Kategori eklendi.' });
        setYeniAd('');
        await fetchData();
        nameRef.current?.focus();
      } else notify({ ok: false, text: data.error || 'Eklenemedi.' });
    } catch { notify({ ok: false, text: 'Sunucu hatası.' }); }
    setAdding(false);
  };

  const guncelle = async () => {
    if (!edit || !edit.ad.trim()) return;
    if (edit.parentId === edit.id) { notify({ ok: false, text: 'Kategori kendi üst kategorisi olamaz.' }); return; }
    if (edit.parentId && descendantIds(local, edit.id).has(edit.parentId)) {
      notify({ ok: false, text: 'Bir kategori, kendi alt kategorilerinden birinin altına taşınamaz.' });
      return;
    }
    setEditBusy(true);
    try {
      const r = await fetch(`/api/kategoriler/${edit.id}`, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ kategori_adi: edit.ad.trim(), ust_kategori_id: edit.parentId || null }) });
      const data = await r.json();
      if (r.ok) { notify({ ok: true, text: 'Kategori güncellendi.' }); setEdit(null); await fetchData(); }
      else notify({ ok: false, text: data.error || 'Güncellenemedi.' });
    } catch { notify({ ok: false, text: 'Sunucu hatası.' }); }
    setEditBusy(false);
  };

  const sil = async () => {
    const id = delAsk.id;
    const removedSet = descendantIds(local, id);
    removedSet.add(id);
    setDelAsk(null);
    try {
      const r = await fetch(`/api/kategoriler/${id}`, { method: 'DELETE' });
      const data = await r.json();
      if (r.ok) {
        if (yeniUst && removedSet.has(yeniUst)) setYeniUst(null);
        notify({ ok: true, text: 'Kategori silindi.' });
        await fetchData();
      } else notify({ ok: false, text: data.error || 'Silinemedi.' });
    } catch { notify({ ok: false, text: 'Sunucu hatası.' }); }
  };

  const altEkle = (k) => {
    setYeniUst(k.id);
    nameRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(() => nameRef.current?.focus(), 250);
  };

  const toggle = (id) => setCollapsed(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <>
      <SectionHead id="kategori" icon="folder" title="Kategoriler" desc="Ürünleri gruplandırın; alt kategorilerle istediğiniz kadar derinleşin." />

      <Card className="st-addcard" title="Kategori Ara / Ekle" sub={isDup ? 'Bu isimde kategori zaten var.' : yeniUst ? 'Seçili kategorinin altına eklenecek.' : 'Yazarak arayın veya Enter ile yeni kategori ekleyin.'}>
        <div className="st-addbar" id="st-f-kategoriekle">
          <div className="st-addbar-f is-combo">
            <span>Kategori Ara / Ekle</span>
            <I.search size={16} className="st-addbar-ico" />
            <input ref={nameRef} className="st-input" value={yeniAd} onChange={e => setYeniAd(e.target.value)} placeholder="Ara veya yeni yaz (Örn. Meyve)" aria-label="Kategori Ara veya Ekle" onKeyDown={e => { if (e.key === 'Enter') ekle(); }} />
            {yeniAd && (
              <button type="button" className="st-addbar-clr" onClick={() => { setYeniAd(''); nameRef.current?.focus(); }} aria-label="Temizle"><I.x size={14} /></button>
            )}
          </div>
          <div className="st-addbar-f">
            <span>Üst Kategori</span>
            <ParentPicker items={local} value={yeniUst} onChange={setYeniUst} />
          </div>
          <button type="button" className="st-btn st-addbar-go" onClick={ekle} disabled={adding || !typed || isDup}>
            {adding ? <Spinner size={16} /> : <I.plus size={17} />}Ekle
          </button>
        </div>
      </Card>

      <Card className="st-tree-card" title="Kategori Ağacı" sub={needle ? `${visible.length} / ${tree.length} kategori gösteriliyor` : tree.length ? 'Aynı seviyedeki kategorileri oklarla (masaüstünde sürükleyerek) sıralayın.' : undefined}>
        {tree.length === 0 ? (
          <Empty icon="folder" title="Henüz kategori yok" text="Yukarıdan ilk kategorinizi ekleyin." />
        ) : visible.length === 0 ? (
          <Empty icon="search" title="Sonuç bulunamadı" text={`"${typed}" ile eşleşen kategori yok. Ekle düğmesiyle oluşturabilirsiniz.`} />
        ) : (
          <ul className="st-tree" id="st-f-siralama">
            {visible.map(k => (
              <li key={k.id} className={`st-tr${dragId === k.id ? ' is-drag' : ''}`} style={{ '--d': needle ? 0 : k.depth }}
                draggable={!edit}
                onDragStart={e => { setDragId(k.id); e.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={e => e.preventDefault()}
                onDrop={() => { if (dragId !== null) reorder(dragId, k.id); setDragId(null); }}
                onDragEnd={() => setDragId(null)}>
                {k.childCount > 0
                  ? <button type="button" className={`st-tr-chev${collapsed.has(k.id) ? '' : ' is-open'}`} onClick={() => toggle(k.id)} aria-label={collapsed.has(k.id) ? 'Aç' : 'Kapat'}><I.chev size={16} /></button>
                  : <span className="st-tr-chev is-none" />}
                <span className="st-tr-grip" aria-hidden="true"><I.grip size={16} /></span>
                <span className="st-tr-ico"><I.folder size={18} /></span>
                {edit?.id === k.id ? (
                  <span className="st-tr-edit">
                    <input className="st-input is-cell" autoFocus value={edit.ad} onChange={e => setEdit(x => ({ ...x, ad: e.target.value }))}
                      onKeyDown={e => { if (e.key === 'Enter') guncelle(); if (e.key === 'Escape') setEdit(null); }} aria-label="Kategori adı" />
                    <ParentPicker compact items={local} value={edit.parentId} onChange={v => setEdit(x => ({ ...x, parentId: v }))}
                      excludeIds={new Set([edit.id, ...descendantIds(local, edit.id)])} emptyLabel="Ana kategori" />
                    <button type="button" className="st-btn is-sm" onClick={guncelle} disabled={editBusy || !edit.ad.trim()} aria-label="Kaydet">{editBusy ? <Spinner size={15} /> : <I.check size={16} />}</button>
                    <button type="button" className="st-iconbtn is-sm" onClick={() => setEdit(null)} aria-label="Vazgeç"><I.x size={16} /></button>
                  </span>
                ) : (
                  <span className="st-tr-name is-click" onClick={() => setEdit({ id: k.id, ad: k.ad, parentId: k.parentId || null })} title="Düzenlemek için tıklayın">{k.ad}</span>
                )}
                {k.childCount > 0 && edit?.id !== k.id && <span className="st-tr-count">{k.childCount} alt</span>}
                <span className={`st-tr-act${edit?.id === k.id ? ' is-hidden' : ''}`}>
                  <button type="button" className="st-iconbtn is-sm" onClick={() => step(k.id, -1)} aria-label="Yukarı taşı"><I.up size={16} /></button>
                  <button type="button" className="st-iconbtn is-sm" onClick={() => step(k.id, 1)} aria-label="Aşağı taşı"><I.down size={16} /></button>
                  <button type="button" className="st-iconbtn is-sm" onClick={() => altEkle(k)} title="Alt kategori ekle" aria-label="Alt kategori ekle"><I.plus size={16} /></button>
                  <button type="button" className="st-iconbtn is-sm" onClick={() => setEdit({ id: k.id, ad: k.ad, parentId: k.parentId || null })} title="Düzenle" aria-label="Düzenle"><I.edit size={16} /></button>
                  <button type="button" className="st-iconbtn is-sm is-bad" onClick={() => setDelAsk(k)} title="Sil" aria-label="Sil"><I.trash size={16} /></button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {delAsk && (
        <Confirm danger title={`"${delAsk.ad}" silinsin mi?`} confirmLabel="Evet, Sil"
          text="Silinen kategoriye bağlı ürünler etkilenmez, yalnızca kategori bağlantısı kopar."
          onConfirm={sil} onCancel={() => setDelAsk(null)} />
      )}
    </>
  );
}
