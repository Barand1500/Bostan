import { useCallback, useEffect, useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import { I } from './icons';
import { KUR_TURU_LABEL, formatKur, formatSonGuncelleme } from './helpers';
import { useSection, useNotify } from './registry';
import { Card, Confirm, Empty, SectionHead, Select, Spinner } from './ui';

const KUR_TIPI_OPTS = [{ value: 'manuel', label: 'Manuel' }, { value: 'api', label: 'TCMB (Otomatik)', short: 'TCMB' }];
const KUR_TURU_OPTS = Object.entries(KUR_TURU_LABEL).map(([value, label]) => ({ value, label }));

const BOS_FORM = { ad: '', kisa_ad: '', sembol: '', kur_tipi: 'manuel', kur: '', kur_turu: 'doviz_satis' };
const JSON_HEADERS = { 'Content-Type': 'application/json' };
const COLS = 'minmax(150px,1.6fr) 96px 84px 150px 150px 130px 118px';

function hesapla(prev, field, val, tcmb) {
  const u = { ...prev, [field]: val };
  if (['kur_tipi', 'kisa_ad', 'kur_turu'].includes(field) && u.kur_tipi === 'api' && u.kisa_ad) {
    const k = tcmb[u.kisa_ad.toUpperCase()]?.[u.kur_turu || 'doviz_satis'];
    if (k) u.kur = String(k);
  }
  return u;
}

/** Excel gibi satır: hücreler doğrudan girdi; Enter kaydeder, Esc vazgeçer */
function EditCells({ d, set, tcmbVal, onEnter, onEsc, focusField, errs = {} }) {
  const key = (e) => { if (e.key === 'Enter') { e.preventDefault(); onEnter(); } else if (e.key === 'Escape') onEsc?.(); };
  const ref = (f) => (el) => { if (el && focusField === f && !el.dataset.focused) { el.dataset.focused = '1'; el.focus(); } };
  const api = d.kur_tipi === 'api';
  return (
    <>
      <label className="st-c" data-l="Ad"><input ref={ref('ad')} className={`st-input is-cell${errs.ad ? ' is-err' : ''}`} value={d.ad} onChange={e => set('ad', e.target.value)} onKeyDown={key} placeholder="Örn. Amerikan Doları" aria-label="Ad" /></label>
      <label className="st-c" data-l="Kısa Ad"><input ref={ref('kisa_ad')} className={`st-input is-cell${errs.kisa_ad ? ' is-err' : ''}`} value={d.kisa_ad} onChange={e => set('kisa_ad', e.target.value.toUpperCase())} onKeyDown={key} placeholder="USD" maxLength={10} aria-label="Kısa Ad" /></label>
      <label className="st-c" data-l="Sembol"><input ref={ref('sembol')} className={`st-input is-cell${errs.sembol ? ' is-err' : ''}`} value={d.sembol} onChange={e => set('sembol', e.target.value)} onKeyDown={key} placeholder="$" maxLength={5} aria-label="Sembol" /></label>
      <div className="st-c" data-l="Kur Tipi">
        <Select innerRef={ref('kur_tipi')} className="is-cell" value={d.kur_tipi} onChange={v => set('kur_tipi', v)} onKeyDown={key} options={KUR_TIPI_OPTS} ariaLabel="Kur Tipi" />
      </div>
      <div className="st-c" data-l="Kur Türü">
        <Select className="is-cell" value={d.kur_turu} onChange={v => set('kur_turu', v)} onKeyDown={key} options={KUR_TURU_OPTS} disabled={!api} ariaLabel="Kur Türü" />
      </div>
      <label className="st-c" data-l="Kur (₺)">
        <input ref={ref('kur')} className={`st-input is-cell${errs.kur ? ' is-err' : ''}`} type="number" min="0" step="0.01" inputMode="decimal" disabled={api}
          value={api ? (tcmbVal ? String(tcmbVal) : d.kur) : d.kur} onChange={e => set('kur', e.target.value)} onKeyDown={key} placeholder={api ? 'Otomatik' : '35.00'} aria-label="Kur" />
      </label>
    </>
  );
}

/** Döviz kurları: üstte satır içi ekleme, hücreye tıklayarak düzenleme; manuel ya da TCMB */
export default function ParaBirimiSection() {
  const { products, fetchData } = useData();
  const notify = useNotify();
  const [list, setList] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [tcmb, setTcmb] = useState({});
  const [tcmbLoading, setTcmbLoading] = useState(false);
  const [rowBusy, setRowBusy] = useState({});
  const [allBusy, setAllBusy] = useState(false);
  const [add, setAdd] = useState({ ...BOS_FORM });
  const [addTried, setAddTried] = useState(false);
  const [addBusy, setAddBusy] = useState(false);
  const [edit, setEdit] = useState(null); // { draft, focus }
  const [editBusy, setEditBusy] = useState(false);
  const [delAsk, setDelAsk] = useState(null);
  const addRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/para-birimleri');
      const data = await r.json();
      if (Array.isArray(data)) setList(data);
    } catch { /* sessiz */ }
    setLoaded(true);
  }, []);
  useEffect(() => {
    let live = true;
    fetch('/api/para-birimleri').then(r => r.json()).then(data => { if (live && Array.isArray(data)) setList(data); }).catch(() => {}).finally(() => { if (live) setLoaded(true); });
    return () => { live = false; };
  }, []);

  const cekTcmb = async () => {
    setTcmbLoading(true);
    try {
      const r = await fetch('/api/tcmb-kur');
      const data = await r.json();
      if (data && typeof data === 'object' && !data.error) {
        // Eski düz biçim ({ USD: 38.8 }) ve yeni iç içe biçim ({ USD: { doviz_alis, ... } }) birlikte desteklenir
        const normalized = {};
        for (const [kod, val] of Object.entries(data)) {
          if (typeof val === 'number' && val > 0) normalized[kod] = { doviz_alis: val, doviz_satis: val, efektif_alis: val, efektif_satis: val };
          else if (val && typeof val === 'object') normalized[kod] = val;
        }
        setTcmb(normalized);
        return normalized;
      }
    } catch { /* sessiz */ }
    finally { setTcmbLoading(false); }
    return {};
  };
  const tcmbKur = (src, kisa, turu) => src[String(kisa || '').toUpperCase()]?.[turu || 'doviz_satis'] || null;

  const validate = (d) => {
    const e = {};
    if (!d.ad.trim()) e.ad = 'Ad zorunludur.';
    if (!d.kisa_ad.trim()) e.kisa_ad = 'Kısa ad zorunludur.';
    else if (list.some(p => p.id !== d.id && String(p.kisa_ad || '').toUpperCase() === d.kisa_ad.trim().toUpperCase())) e.kisa_ad = `"${d.kisa_ad.trim().toUpperCase()}" zaten ekli.`;
    if (!d.sembol.trim()) e.sembol = 'Sembol zorunludur.';
    if (d.kur_tipi === 'manuel' && (!d.kur || isNaN(parseFloat(d.kur)) || parseFloat(d.kur) <= 0)) e.kur = 'Geçerli bir kur girin (0\'dan büyük).';
    return e;
  };

  const kaydet = async (d, id) => {
    let kurDegeri = d.kur;
    if (d.kur_tipi === 'api') {
      let src = tcmb;
      if (Object.keys(src).length === 0) src = await cekTcmb();
      kurDegeri = tcmbKur(src, d.kisa_ad, d.kur_turu) || (id ? d.kur : 1);
    }
    const r = await fetch(id ? `/api/para-birimleri/${id}` : '/api/para-birimleri', { method: id ? 'PUT' : 'POST', headers: JSON_HEADERS, body: JSON.stringify({ ...d, id, kur: kurDegeri }) });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || (id ? 'Kaydedilemedi.' : 'Eklenemedi.'));
    await load();
    fetchData();
    return data;
  };

  const ekle = async () => {
    setAddTried(true);
    const errs = validate(add, true);
    if (Object.keys(errs).length) { addRef.current?.querySelector('input')?.focus(); return; }
    setAddBusy(true);
    try {
      const data = await kaydet(add, null);
      notify({ ok: true, text: `${data.ad || add.ad} eklendi.` });
      setAdd({ ...BOS_FORM }); setAddTried(false);
      addRef.current?.querySelector('input')?.focus();
    } catch (e) { notify({ ok: false, text: e.message === 'Failed to fetch' ? 'Sunucuya bağlanılamadı.' : e.message }); }
    setAddBusy(false);
  };

  const duzenleBaslat = (pb, focus = 'ad') => {
    if (pb.id === 1) return;
    setEdit({ focus, draft: { ad: pb.ad || '', kisa_ad: pb.kisa_ad || '', sembol: pb.sembol || '', kur_tipi: pb.kur_tipi || 'manuel', kur: String(parseFloat(pb.kur) || ''), kur_turu: pb.kur_turu || 'doviz_satis', id: pb.id } });
    if (pb.kur_tipi === 'api' && Object.keys(tcmb).length === 0) cekTcmb();
  };
  const duzenleKaydet = async () => {
    const errs = validate(edit.draft, false);
    if (Object.keys(errs).length) { notify({ ok: false, text: Object.values(errs)[0] }); return; }
    setEditBusy(true);
    try {
      await kaydet(edit.draft, edit.draft.id);
      notify({ ok: true, text: `${edit.draft.ad} güncellendi.` });
      setEdit(null);
    } catch (e) { notify({ ok: false, text: e.message === 'Failed to fetch' ? 'Sunucuya bağlanılamadı.' : e.message }); }
    setEditBusy(false);
  };

  const setAddField = (f, v) => { if (f === 'kur_tipi' && v === 'api' && Object.keys(tcmb).length === 0) cekTcmb(); setAdd(p => hesapla(p, f, v, tcmb)); };
  const setEditField = (f, v) => { if (f === 'kur_tipi' && v === 'api' && Object.keys(tcmb).length === 0) cekTcmb(); setEdit(p => ({ ...p, draft: hesapla(p.draft, f, v, tcmb) })); };

  const tumunuGuncelle = async () => {
    const apiList = list.filter(p => p.kur_tipi === 'api');
    if (apiList.length === 0) { notify({ ok: false, text: 'Güncellenecek TCMB tipi para birimi yok.' }); return; }
    setAllBusy(true);
    await cekTcmb();
    let hatalar = 0;
    for (const pb of apiList) {
      try { const r = await fetch(`/api/para-birimleri/${pb.id}/guncelle-api`, { method: 'PUT' }); if (!r.ok) hatalar++; } catch { hatalar++; }
    }
    await load();
    fetchData();
    setAllBusy(false);
    if (hatalar === 0) notify({ ok: true, text: `${apiList.length} para biriminin kuru güncellendi.` });
    else notify({ ok: false, text: `${apiList.length - hatalar}/${apiList.length} para birimi güncellendi. ${hatalar} hata oluştu.` });
  };

  const satirGuncelle = async (pb) => {
    setRowBusy(p => ({ ...p, [pb.id]: true }));
    try {
      const r = await fetch(`/api/para-birimleri/${pb.id}/guncelle-api`, { method: 'PUT' });
      const data = await r.json();
      if (!r.ok) notify({ ok: false, text: data.error || 'Güncellenemedi.' });
      else { await load(); fetchData(); notify({ ok: true, text: `${pb.ad} kuru güncellendi: ${formatKur(data.kur)} ₺` }); }
    } catch { notify({ ok: false, text: 'Sunucuya bağlanılamadı.' }); }
    setRowBusy(p => ({ ...p, [pb.id]: false }));
  };

  const silSor = (pb) => setDelAsk({
    id: pb.id,
    ad: pb.ad || pb.kisa_ad,
    kullananSayi: products.filter(p => Number(p.para_birimi_id) === Number(pb.id) || (Array.isArray(p.fiyatlar) && p.fiyatlar.some(f => Number(f.para_birimi_id) === Number(pb.id)))).length,
  });
  const silOnayla = async () => {
    const { id } = delAsk;
    setDelAsk(null);
    try {
      const r = await fetch(`/api/para-birimleri/${id}`, { method: 'DELETE' });
      const data = await r.json();
      if (!r.ok) { notify({ ok: false, text: data.error || 'Silinemedi.' }); return; }
      await load();
      fetchData();
      notify({ ok: true, text: 'Para birimi silindi.' });
    } catch { notify({ ok: false, text: 'Sunucuya bağlanılamadı.' }); }
  };

  const apiSayisi = list.filter(p => p.kur_tipi === 'api').length;
  const sonGuncelleme = list.filter(p => p.kur_tipi === 'api' && p.son_guncelleme).sort((a, b) => new Date(b.son_guncelleme) - new Date(a.son_guncelleme))[0]?.son_guncelleme;
  const ilkDoviz = list.find(p => p.id !== 1);
  useSection('para', { summary: loaded ? `${list.length} para birimi${ilkDoviz ? ` · ${ilkDoviz.kisa_ad} ${formatKur(ilkDoviz.kur)}` : ''}` : '' });

  const addErr = addTried ? validate(add, true) : {};
  const addTcmbVal = add.kur_tipi === 'api' ? tcmbKur(tcmb, add.kisa_ad, add.kur_turu) : null;
  const editTcmbVal = edit && edit.draft.kur_tipi === 'api' ? tcmbKur(tcmb, edit.draft.kisa_ad, edit.draft.kur_turu) : null;
  // TCMB durumu: satır içi uyarı yerine kartın sağ üstündeki "i" rozetinde gösterilir
  const tcmbInfo = (d, val) => {
    if (d.kur_tipi !== 'api') return null;
    if (val) return { tone: 'info', text: `1 ${d.kisa_ad.toUpperCase()} = ${formatKur(val)} ₺ (TCMB)` };
    if (tcmbLoading) return { tone: 'info', text: 'TCMB kurları çekiliyor…' };
    if (Object.keys(tcmb).length === 0) return { tone: 'bad', text: 'TCMB kurları alınamadı; kaydederken tekrar denenecek.' };
    if (!d.kisa_ad) return { tone: 'info', text: 'Kısa adı yazınca güncel kur görünür.' };
    if (!tcmb[d.kisa_ad.toUpperCase()]) return { tone: 'bad', text: `"${d.kisa_ad}" TCMB listesinde yok.` };
    return null;
  };
  const addErrs = Object.values(addErr);
  const cardInfo = addErrs.length ? { tone: 'bad', text: addErrs[0] } : (tcmbInfo(add, addTcmbVal) || (edit ? tcmbInfo(edit.draft, editTcmbVal) : null));

  return (
    <>
      <SectionHead id="para" icon="coins" title="Para Birimleri ve Kurlar" desc="Ürün fiyatlarını döviz cinsinden girin; kur ile otomatik çevrilsin."
        actions={(
          <button type="button" className="st-btn is-soft is-sm" onClick={tumunuGuncelle} disabled={allBusy || apiSayisi === 0} id="st-f-kurguncelle">
            {allBusy ? <Spinner size={16} /> : <I.refresh size={16} />}Kurları Güncelle
          </button>
        )} />

      <Card className="st-tblcard" info={cardInfo} title="Tanımlı Para Birimleri" sub={sonGuncelleme ? `Son kur güncellemesi: ${formatSonGuncelleme(sonGuncelleme)}` : 'Satıra tıklayarak düzenleyin; üstteki satırdan yenisini ekleyin (Enter ile ekle, Tab ile ilerle).'}>
        <div className="st-tbl" style={{ '--cols': COLS }}>
          <div className="st-tbl-head">
            <span>Ad</span><span>Kısa Ad</span><span>Sembol</span><span>Kur Tipi</span><span>Kur Türü</span><span>Kur (₺)</span><span />
          </div>

          <div className="st-tbl-row is-add" ref={addRef}>
            <EditCells d={add} set={setAddField} tcmbVal={addTcmbVal} onEnter={ekle} errs={addErr} />
            <div className="st-c st-c-act">
              <button type="button" className="st-btn is-sm" onClick={ekle} disabled={addBusy}>{addBusy ? <Spinner size={15} /> : <I.plus size={16} />}Ekle</button>
            </div>
          </div>
          {!loaded ? <div className="st-skel"><i /><i /></div> : list.length === 0 ? (
            <Empty icon="coins" title="Henüz para birimi yok" text="Yukarıdaki satırdan Dolar, Euro gibi bir para birimi ekleyin." />
          ) : list.map(pb => {
            const base = pb.id === 1;
            const editing = edit && edit.draft.id === pb.id;
            if (editing) {
              return (
                <div key={pb.id} className="st-tbl-row is-editing">
                  <EditCells d={edit.draft} set={setEditField} tcmbVal={editTcmbVal} focusField={edit.focus} onEnter={duzenleKaydet} onEsc={() => setEdit(null)} />
                  <div className="st-c st-c-act">
                    <button type="button" className="st-btn is-sm" onClick={duzenleKaydet} disabled={editBusy} aria-label="Kaydet">{editBusy ? <Spinner size={15} /> : <I.check size={16} />}</button>
                    <button type="button" className="st-iconbtn is-sm" onClick={() => setEdit(null)} aria-label="Vazgeç"><I.x size={16} /></button>
                  </div>
                </div>
              );
            }
            const cell = (f, l, content, cls = '') => (
              <span className={`st-c ${base ? '' : 'is-click'} ${cls}`} data-l={l} onClick={() => duzenleBaslat(pb, f)}>{content}</span>
            );
            return (
              <div key={pb.id} className="st-tbl-row">
                {cell('ad', 'Ad', <><i className="st-pb-sym">{pb.sembol}</i><b>{pb.ad || pb.kisa_ad}</b></>, 'st-c-name')}
                {cell('kisa_ad', 'Kısa Ad', pb.kisa_ad)}
                {cell('sembol', 'Sembol', pb.sembol)}
                {cell('kur_tipi', 'Kur Tipi', base ? <span className="st-tag">Ana Birim</span> : <em className={pb.kur_tipi === 'api' ? 'st-pill is-api' : 'st-pill'}>{pb.kur_tipi === 'api' ? 'TCMB Otomatik' : 'Manuel'}</em>)}
                {cell('kur_tipi', 'Kur Türü', base || pb.kur_tipi !== 'api' ? '—' : (KUR_TURU_LABEL[pb.kur_turu] || 'Döviz Satış'))}
                {cell('kur', 'Kur (₺)', base ? '—' : <b className="st-num">{formatKur(pb.kur)} ₺</b>)}
                <span className="st-c st-c-act">
                  {!base && pb.kur_tipi === 'api' && (
                    <button type="button" className="st-iconbtn is-sm" onClick={() => satirGuncelle(pb)} disabled={rowBusy[pb.id]} title="Kuru şimdi güncelle" aria-label="Kuru güncelle">
                      {rowBusy[pb.id] ? <Spinner size={16} /> : <I.refresh size={17} />}
                    </button>
                  )}
                  {!base && <button type="button" className="st-iconbtn is-sm is-bad" onClick={() => silSor(pb)} title="Sil" aria-label="Sil"><I.trash size={17} /></button>}
                </span>
              </div>
            );
          })}
        </div>
      </Card>

      {delAsk && (
        <Confirm danger title={`"${delAsk.ad}" silinsin mi?`} confirmLabel="Evet, Sil"
          text={delAsk.kullananSayi > 0
            ? `Bu para birimini kullanan ${delAsk.kullananSayi} ürün var. Silerseniz bu ürünler otomatik olarak Türk Lirası'na geçer; sonra kontrol etmeyi unutmayın.`
            : 'Bu para birimini kullanan ürün yok, güvenle silebilirsiniz.'}
          onConfirm={silOnayla} onCancel={() => setDelAsk(null)} />
      )}
    </>
  );
}
