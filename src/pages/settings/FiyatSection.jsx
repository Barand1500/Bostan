import { useEffect, useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import { I } from './icons';
import { formatTarih } from './helpers';
import { useSection, useNotify } from './registry';
import { Card, Confirm, Empty, SectionHead, Spinner } from './ui';

const JSON_HEADERS = { 'Content-Type': 'application/json' };
const COLS = 'minmax(180px,2fr) 168px 168px 130px 130px 100px';
const gun = (v) => (v ? String(v).slice(0, 10) : '');

function durumu(ft) {
  const bas = gun(ft.baslangic_tarihi);
  const bit = gun(ft.bitis_tarihi);
  const bugun = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  if (!bas && !bit) return { text: 'Süresiz', tone: 'mute' };
  if (bas && bugun < bas) return { text: 'Yakında', tone: 'warn' };
  if (bit && bugun > bit) return { text: 'Süresi Doldu', tone: 'bad' };
  return { text: 'Aktif', tone: 'ok' };
}

function Cells({ d, set, onEnter, onEsc, focusField, errs = {} }) {
  const key = (e) => { if (e.key === 'Enter') { e.preventDefault(); onEnter(); } else if (e.key === 'Escape') onEsc?.(); };
  const ref = (f) => (el) => { if (el && focusField === f && !el.dataset.focused) { el.dataset.focused = '1'; el.focus(); } };
  return (
    <>
      <label className="st-c" data-l="Tanım Adı"><input ref={ref('ad')} className={`st-input is-cell${errs.ad ? ' is-err' : ''}`} value={d.ad} disabled={!!d.varsayilan} onChange={e => set('ad', e.target.value)} onKeyDown={key} placeholder="Örn. Toptan" aria-label="Tanım Adı" /></label>
      <label className="st-c" data-l="Başlangıç"><input ref={ref('bas')} className="st-input is-cell" type="date" value={d.bas} onChange={e => set('bas', e.target.value)} onKeyDown={key} aria-label="Başlangıç" /></label>
      <label className="st-c" data-l="Bitiş"><input ref={ref('bit')} className={`st-input is-cell${errs.bit ? ' is-err' : ''}`} type="date" min={d.bas || undefined} value={d.bit} onChange={e => set('bit', e.target.value)} onKeyDown={key} aria-label="Bitiş" /></label>
    </>
  );
}

function hatalar(d) {
  const e = {};
  if (!d.ad.trim()) e.ad = 'Ad zorunludur.';
  if (d.bas && d.bit && d.bit < d.bas) e.bit = 'Bitiş tarihi başlangıçtan önce olamaz.';
  return e;
}

/** Müşterilere atanan fiyat grupları (Toptan, Bayi…): satır içi ekleme ve düzenleme */
export default function FiyatSection() {
  const { fetchData } = useData();
  const notify = useNotify();
  const [list, setList] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [add, setAdd] = useState({ ad: '', bas: '', bit: '' });
  const [addTried, setAddTried] = useState(false);
  const [addBusy, setAddBusy] = useState(false);
  const [edit, setEdit] = useState(null); // { draft, focus }
  const [editBusy, setEditBusy] = useState(false);
  const [delAsk, setDelAsk] = useState(null);
  const addRef = useRef(null);

  useEffect(() => {
    fetch('/api/fiyat-tanimlari').then(r => (r.ok ? r.json() : [])).then(data => {
      if (Array.isArray(data)) setList(data);
    }).catch(() => {}).finally(() => setLoaded(true));
  }, []);

  useSection('fiyat', { summary: loaded ? (list.length ? `${list.length} fiyat tanımı` : 'Tanım yok') : '' });

  const focusAdd = () => addRef.current?.querySelector('input')?.focus();

  const ekle = async () => {
    setAddTried(true);
    if (Object.keys(hatalar(add)).length) { focusAdd(); return; }
    setAddBusy(true);
    try {
      const r = await fetch('/api/fiyat-tanimlari', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ ad: add.ad.trim(), baslangic_tarihi: add.bas || null, bitis_tarihi: add.bit || null }) });
      if (r.ok) {
        const fresh = await fetch('/api/fiyat-tanimlari').then(x => (x.ok ? x.json() : []));
        setList(Array.isArray(fresh) ? fresh : []);
        notify({ ok: true, text: 'Fiyat tanımı eklendi.' });
        setAdd({ ad: '', bas: '', bit: '' }); setAddTried(false);
        focusAdd();
      } else {
        const errData = await r.json().catch(() => ({}));
        notify({ ok: false, text: errData.error || 'Eklenemedi.' });
      }
    } catch { notify({ ok: false, text: 'Kaydedilemedi.' }); }
    setAddBusy(false);
  };

  const duzenleBaslat = (ft, focus) => {
    if (Number(ft.varsayilan) === 1 && focus === 'ad') return;
    setEdit({ focus, draft: { id: ft.id, ad: ft.ad, varsayilan: Number(ft.varsayilan) === 1, bas: gun(ft.baslangic_tarihi), bit: gun(ft.bitis_tarihi) } });
  };
  const duzenleKaydet = async () => {
    const e = hatalar(edit.draft);
    if (Object.keys(e).length) { notify({ ok: false, text: Object.values(e)[0] }); return; }
    const d = edit.draft;
    setEditBusy(true);
    const body = { ad: d.ad.trim(), baslangic_tarihi: d.bas || null, bitis_tarihi: d.bit || null };
    try {
      const r = await fetch(`/api/fiyat-tanimlari/${d.id}`, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify(body) });
      if (r.ok) { setList(prev => prev.map(x => (x.id === d.id ? { ...x, ...body } : x))); notify({ ok: true, text: 'Fiyat tanımı güncellendi.' }); setEdit(null); }
      else {
        const errData = await r.json().catch(() => ({}));
        notify({ ok: false, text: errData.error || 'Güncellenemedi.' });
      }
    } catch { notify({ ok: false, text: 'Kaydedilemedi.' }); }
    setEditBusy(false);
  };

  const sil = async () => {
    const ft = delAsk;
    setDelAsk(null);
    try {
      const r = await fetch(`/api/fiyat-tanimlari/${ft.id}`, { method: 'DELETE' });
      if (r.ok) { setList(prev => prev.filter(x => x.id !== ft.id)); await fetchData(); notify({ ok: true, text: 'Fiyat tanımı silindi.' }); }
      else notify({ ok: false, text: 'Silinemedi.' });
    } catch { notify({ ok: false, text: 'Sunucuya bağlanılamadı.' }); }
  };

  const addErrs = addTried ? hatalar(add) : {};
  const addErr = Object.values(addErrs)[0] || '';

  return (
    <>
      <SectionHead id="fiyat" icon="tag" title="Fiyat Tanımları" desc="Müşteri gruplarına özel fiyat listeleri: Toptan, Bayi, VIP gibi." />

      <Card className="st-tblcard" info={addErr ? { tone: 'bad', text: addErr } : null} title="Tanımlar" sub="Satıra tıklayarak düzenleyin; üstteki satırdan yenisini ekleyin (Enter ile ekle). Tarih vermezseniz tanım süresiz geçerli olur.">
        <div className="st-tbl" style={{ '--cols': COLS }} id="st-f-fiyatekle">
          <div className="st-tbl-head"><span>Tanım Adı</span><span>Başlangıç</span><span>Bitiş</span><span>Durum</span><span>Kullanan Müşteri</span><span /></div>

          <div className="st-tbl-row is-add" ref={addRef}>
            <Cells d={add} set={(f, v) => setAdd(p => ({ ...p, [f]: v }))} onEnter={ekle} errs={addErrs} />
            <span className="st-c" data-l="Durum"><em className="st-pill">Yeni</em></span>
            <span className="st-c" data-l="Müşteri">—</span>
            <div className="st-c st-c-act">
              <button type="button" className="st-btn is-sm" onClick={ekle} disabled={addBusy}>{addBusy ? <Spinner size={15} /> : <I.plus size={16} />}Ekle</button>
            </div>
          </div>

          {!loaded ? <div className="st-skel"><i /><i /></div> : list.length === 0 ? (
            <Empty icon="tag" title="Henüz fiyat tanımı yok" text="Yukarıdaki satıra bir ad yazıp Enter'a basın; sonra Müşteriler sayfasından müşterilere atayın." />
          ) : list.map(ft => {
            if (edit && edit.draft.id === ft.id) {
              return (
                <div key={ft.id} className="st-tbl-row is-editing">
                  <Cells d={edit.draft} set={(f, v) => setEdit(p => ({ ...p, draft: { ...p.draft, [f]: v } }))} focusField={edit.focus} onEnter={duzenleKaydet} onEsc={() => setEdit(null)} />
                  <span className="st-c" data-l="Durum">—</span>
                  <span className="st-c" data-l="Müşteri"><b>{ft.kullanan_sayi ?? 0}</b></span>
                  <div className="st-c st-c-act">
                    <button type="button" className="st-btn is-sm" onClick={duzenleKaydet} disabled={editBusy} aria-label="Kaydet">{editBusy ? <Spinner size={15} /> : <I.check size={16} />}</button>
                    <button type="button" className="st-iconbtn is-sm" onClick={() => setEdit(null)} aria-label="Vazgeç"><I.x size={16} /></button>
                  </div>
                </div>
              );
            }
            const d = durumu(ft);
            const isDef = Number(ft.varsayilan) === 1;
            return (
              <div key={ft.id} className="st-tbl-row">
                <span className={`st-c st-c-name${isDef ? '' : ' is-click'}`} data-l="Tanım Adı" onClick={() => !isDef && duzenleBaslat(ft, 'ad')}><i className="st-pb-sym"><I.tag size={16} /></i><b>{ft.ad}</b></span>
                <span className="st-c is-click" data-l="Başlangıç" onClick={() => duzenleBaslat(ft, 'bas')}>{formatTarih(ft.baslangic_tarihi) || <em className="st-dim">—</em>}</span>
                <span className="st-c is-click" data-l="Bitiş" onClick={() => duzenleBaslat(ft, 'bit')}>{formatTarih(ft.bitis_tarihi) || <em className="st-dim">—</em>}</span>
                <span className="st-c" data-l="Durum"><span className={`st-badge is-${isDef ? 'ok' : d.tone}`}>{isDef ? 'Varsayılan' : d.text}</span></span>
                <span className="st-c" data-l="Müşteri"><b className="st-num">{isDef ? 'Tümü' : (ft.kullanan_sayi ?? 0)}</b></span>
                <span className="st-c st-c-act">{!isDef && <button type="button" className="st-iconbtn is-sm is-bad" onClick={() => setDelAsk(ft)} title="Sil" aria-label={`${ft.ad} sil`}><I.trash size={17} /></button>}</span>
              </div>
            );
          })}
        </div>
      </Card>

      {delAsk && (
        <Confirm danger title={`"${delAsk.ad}" silinsin mi?`} confirmLabel="Evet, sil"
          text={`Silindiğinde bu tanıma atanmış tüm müşterilerin fiyat tipi temizlenir${delAsk.kullanan_sayi ? ` (${delAsk.kullanan_sayi} müşteri)` : ''}.`}
          onConfirm={sil} onCancel={() => setDelAsk(null)} />
      )}
    </>
  );
}
