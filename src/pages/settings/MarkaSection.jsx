import { useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import { I } from './icons';
import { useSection, useNotify } from './registry';
import { Card, Confirm, Empty, LogoDrop, SectionHead, Spinner } from './ui';

const JSON_HEADERS = { 'Content-Type': 'application/json' };

function BrandAvatar({ marka }) {
  const [broken, setBroken] = useState(false);
  if (marka.gorsel && !broken) return <img src={marka.gorsel} alt="" onError={() => setBroken(true)} />;
  return <span>{(marka.ad || '?').charAt(0).toLocaleUpperCase('tr')}</span>;
}

/** Markalar: logo ile ekle, düzenle, sil ve sürükleyerek sırala */
export default function MarkaSection() {
  const { markalar, fetchData } = useData();
  const notify = useNotify();
  const nameRef = useRef(null);

  const base = [...(markalar || [])].sort((a, b) => (a.sira || 0) - (b.sira || 0));
  const [orderEdit, setOrderEdit] = useState(null); // id dizisi
  const [saving, setSaving] = useState(false);
  const [yeniAd, setYeniAd] = useState('');
  const [yeniLogo, setYeniLogo] = useState('');
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState(null); // { id, ad, gorsel }
  const [editBusy, setEditBusy] = useState(false);
  const [delAsk, setDelAsk] = useState(null);
  const [dragId, setDragId] = useState(null);

  const byId = new Map(base.map(m => [m.id, m]));
  const ids = orderEdit && orderEdit.length === base.length && orderEdit.every(i => byId.has(i)) ? orderEdit : base.map(m => m.id);
  const list = ids.map(i => byId.get(i));
  const dirty = ids.some((id, i) => id !== base[i]?.id);

  const move = (from, to) => {
    if (to < 0 || to >= ids.length || from === to) return;
    const arr = [...ids];
    const [item] = arr.splice(from, 1);
    arr.splice(to, 0, item);
    setOrderEdit(arr);
  };

  const saveOrder = async () => {
    setSaving(true);
    try {
      const updates = list.map((m, idx) => ({ m, idx })).filter(({ m, idx }) => (m.sira ?? -1) !== idx);
      await Promise.all(updates.map(async ({ m, idx }) => {
        const res = await fetch(`/api/markalar/${m.id}`, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ ad: m.ad, gorsel: m.gorsel || null, sira: idx }) });
        const data = await res.json();
        if (!res.ok) throw new Error(`${m.ad}: ${data.error || res.statusText}`);
      }));
      await fetchData();
      setOrderEdit(null);
      notify({ ok: true, text: 'Marka sıralaması kaydedildi.' });
    } catch (err) {
      notify({ ok: false, text: 'Sıralama kaydedilemedi: ' + err.message });
    }
    setSaving(false);
  };

  useSection('marka', {
    dirty, saving, summary: `${base.length} marka`,
    onSave: saveOrder, onDiscard: () => setOrderEdit(null),
  });

  const ekle = async () => {
    const ad = yeniAd.trim();
    if (!ad) { nameRef.current?.focus(); return; }
    setAdding(true);
    try {
      const r = await fetch('/api/markalar', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ ad, gorsel: yeniLogo || null }) });
      const data = await r.json();
      if (r.ok) { notify({ ok: true, text: 'Marka eklendi.' }); setYeniAd(''); setYeniLogo(''); await fetchData(); nameRef.current?.focus(); }
      else notify({ ok: false, text: data.error || 'Eklenemedi.' });
    } catch { notify({ ok: false, text: 'Sunucu hatası.' }); }
    setAdding(false);
  };

  const guncelle = async () => {
    if (!edit || !edit.ad.trim()) return;
    setEditBusy(true);
    try {
      const r = await fetch(`/api/markalar/${edit.id}`, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ ad: edit.ad.trim(), gorsel: edit.gorsel || null }) });
      const data = await r.json();
      if (r.ok) { notify({ ok: true, text: 'Marka güncellendi.' }); setEdit(null); await fetchData(); }
      else notify({ ok: false, text: data.error || 'Güncellenemedi.' });
    } catch { notify({ ok: false, text: 'Sunucu hatası.' }); }
    setEditBusy(false);
  };

  const sil = async () => {
    const id = delAsk.id;
    setDelAsk(null);
    try {
      const r = await fetch(`/api/markalar/${id}`, { method: 'DELETE' });
      const data = await r.json();
      if (r.ok) { notify({ ok: true, text: 'Marka silindi.' }); await fetchData(); }
      else notify({ ok: false, text: data.error || 'Silinemedi.' });
    } catch { notify({ ok: false, text: 'Sunucu hatası.' }); }
  };

  return (
    <>
      <SectionHead id="marka" icon="bookmark" title="Markalar" desc="Ürünlerinizin markaları; logolar müşteri ekranında görünür." />

      <Card className="st-addcard" title="Yeni Marka" sub="Logo isteğe bağlıdır; büyük görseller otomatik küçültülür.">
        <div className="st-brandadd" id="st-f-markaekle">
          <LogoDrop value={yeniLogo} onChange={setYeniLogo} label="Logo" onNote={notify} />
          <div className="st-addbar st-brandadd-form">
            <div className="st-addbar-f">
              <span>Marka Adı</span>
              <input ref={nameRef} className="st-input" value={yeniAd} onChange={e => setYeniAd(e.target.value)} placeholder="Örn. Bostan" aria-label="Yeni Marka Adı" onKeyDown={e => { if (e.key === 'Enter') ekle(); }} />
            </div>
            <button type="button" className="st-btn st-addbar-go" onClick={ekle} disabled={adding || !yeniAd.trim()}>
              {adding ? <Spinner size={16} /> : <I.plus size={17} />}Ekle
            </button>
          </div>
        </div>
      </Card>

      <Card title="Marka Listesi" sub={list.length ? 'Sıralamak için sürükleyin ya da okları kullanın.' : undefined}>
        {list.length === 0 ? (
          <Empty icon="bookmark" title="Henüz marka yok" text="Yukarıdan ilk markanızı ekleyin." />
        ) : (
          <ul className="st-brands" id="st-f-markasira">
            {list.map((m, idx) => (
              <li key={m.id} className={`st-br${dragId === m.id ? ' is-drag' : ''}`}
                draggable={!edit}
                onDragStart={e => { setDragId(m.id); e.dataTransfer.effectAllowed = 'move'; }}
                onDragEnter={() => { if (dragId !== null && dragId !== m.id) move(ids.indexOf(dragId), idx); }}
                onDragOver={e => e.preventDefault()}
                onDragEnd={() => setDragId(null)}>
                <span className="st-tr-grip" aria-hidden="true"><I.grip size={16} /></span>
                {edit?.id === m.id ? (
                  <>
                    <LogoDrop size="sm" value={edit.gorsel} onChange={v => setEdit(x => ({ ...x, gorsel: v }))} label="Marka logosu" onNote={notify} />
                    <input className="st-input is-cell st-br-input" autoFocus value={edit.ad} onChange={e => setEdit(x => ({ ...x, ad: e.target.value }))}
                      onKeyDown={e => { if (e.key === 'Enter') guncelle(); if (e.key === 'Escape') setEdit(null); }} aria-label="Marka adı" />
                    <button type="button" className="st-btn is-sm" onClick={guncelle} disabled={editBusy || !edit.ad.trim()} aria-label="Kaydet">{editBusy ? <Spinner size={15} /> : <I.check size={16} />}</button>
                    <button type="button" className="st-iconbtn is-sm" onClick={() => setEdit(null)} aria-label="Vazgeç"><I.x size={16} /></button>
                  </>
                ) : (
                  <>
                    <span className="st-br-logo"><BrandAvatar marka={m} /></span>
                    <span className="st-br-name is-click" onClick={() => setEdit({ id: m.id, ad: m.ad, gorsel: m.gorsel || '' })} title="Düzenlemek için tıklayın">{m.ad}</span>
                  </>
                )}
                <span className={`st-br-act${edit?.id === m.id ? ' is-hidden' : ''}`}>
                  <button type="button" className="st-iconbtn is-sm" onClick={() => move(idx, idx - 1)} disabled={idx === 0} aria-label="Yukarı taşı"><I.up size={16} /></button>
                  <button type="button" className="st-iconbtn is-sm" onClick={() => move(idx, idx + 1)} disabled={idx === list.length - 1} aria-label="Aşağı taşı"><I.down size={16} /></button>
                  <button type="button" className="st-iconbtn is-sm" onClick={() => setEdit({ id: m.id, ad: m.ad, gorsel: m.gorsel || '' })} title="Düzenle" aria-label="Düzenle"><I.edit size={16} /></button>
                  <button type="button" className="st-iconbtn is-sm is-bad" onClick={() => setDelAsk(m)} title="Sil" aria-label="Sil"><I.trash size={16} /></button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {delAsk && (
        <Confirm danger title={`"${delAsk.ad}" silinsin mi?`} confirmLabel="Evet, Sil"
          text="Bu markaya bağlı ürünler etkilenmez, yalnızca marka bağlantısı kopar."
          onConfirm={sil} onCancel={() => setDelAsk(null)} />
      )}
    </>
  );
}
