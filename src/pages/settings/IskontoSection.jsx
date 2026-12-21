import { useState } from 'react';
import { useData } from '../../context/DataContext';
import { I } from './icons';
import { ISKONTO_LABELS, parseIskontoSirasi } from './helpers';
import { useSection, useNotify } from './registry';
import { Card, Confirm, SectionHead } from './ui';

/** Bir üründe birden fazla iskonto varsa hangisinin önce uygulanacağını belirler */
export default function IskontoSection() {
  const { siteSettings, updateSiteSettings } = useData();
  const notify = useNotify();
  const base = parseIskontoSirasi(siteSettings?.iskonto_sirasi);
  const [edit, setEdit] = useState(null);
  const [ask, setAsk] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragFrom, setDragFrom] = useState(null);
  const order = edit || base;
  const dirty = !!edit && edit.some((k, i) => k !== base[i]);

  const move = (from, to) => {
    if (to < 0 || to >= order.length || from === to) return;
    const arr = [...order];
    const [item] = arr.splice(from, 1);
    arr.splice(to, 0, item);
    setEdit(arr);
  };

  const save = async () => {
    setAsk(false);
    setSaving(true);
    const result = await updateSiteSettings({ iskonto_sirasi: JSON.stringify(order) });
    setSaving(false);
    if (result.success) { setEdit(null); notify({ ok: true, text: 'İndirim sıralaması kaydedildi.' }); }
    else notify({ ok: false, text: result.error || 'Kaydedilemedi.' });
  };

  useSection('iskonto', {
    dirty, saving,
    summary: base.map(k => ISKONTO_LABELS[k].short).join(' › '),
    onSave: () => setAsk(true), onDiscard: () => setEdit(null),
  });

  return (
    <>
      <SectionHead id="iskonto" icon="layers" title="İndirim Öncelik Sırası" desc="Birden fazla iskonto tanımlıysa hangisi önce uygulansın?" />

      <Card className="st-iskonto" title="Sıralama" sub="Sürükleyin ya da okları kullanın. Sistem yukarıdan aşağıya bakar; ilk bulunan iskonto uygulanır.">
        <ol className="st-steps" id="st-f-iskonto">
          <li className="st-step is-fixed">
            <span className="st-step-no">1</span>
            <span className="st-step-ico"><I.star size={20} /></span>
            <div><b>Özel Fiyat Listesi</b><p>Müşteriye atanmış fiyat listesi her zaman en yüksek önceliktedir.</p></div>
            <span className="st-tag"><I.lock size={13} />Sabit</span>
          </li>
          {order.map((key, idx) => {
            const info = ISKONTO_LABELS[key];
            const Ic = I[info.icon];
            return (
              <li key={key} className={`st-step${dragFrom === idx ? ' is-drag' : ''}`}
                draggable
                onDragStart={e => { setDragFrom(idx); e.dataTransfer.effectAllowed = 'move'; }}
                onDragEnter={() => { if (dragFrom !== null && dragFrom !== idx) { move(dragFrom, idx); setDragFrom(idx); } }}
                onDragOver={e => e.preventDefault()}
                onDragEnd={() => setDragFrom(null)}>
                <span className="st-step-no">{idx + 2}</span>
                <span className="st-step-grip" aria-hidden="true"><I.grip size={18} /></span>
                <span className="st-step-ico"><Ic size={20} /></span>
                <div><b>{info.label}</b><p>{info.desc}</p></div>
                <div className="st-step-arrows">
                  <button type="button" className="st-iconbtn is-sm" onClick={() => move(idx, idx - 1)} disabled={idx === 0} aria-label={`${info.label} yukarı`}><I.up size={17} /></button>
                  <button type="button" className="st-iconbtn is-sm" onClick={() => move(idx, idx + 1)} disabled={idx === order.length - 1} aria-label={`${info.label} aşağı`}><I.down size={17} /></button>
                </div>
              </li>
            );
          })}
        </ol>
        <p className="st-flow">
          <I.info size={16} />
          <span>Önce <b>özel fiyat listesi</b>, yoksa {order.map((k, i) => <span key={k}>{i > 0 && (i === order.length - 1 ? ', en son ' : ', sonra ')}<b>{ISKONTO_LABELS[k].short.toLocaleLowerCase('tr')}</b></span>)} iskontosuna bakılır.</span>
        </p>
      </Card>

      {ask && (
        <Confirm icon="layers" title="Sıralama kaydedilsin mi?" confirmLabel="Evet, Kaydet"
          text="Bu değişiklik müşteri portalındaki tüm fiyat görüntülemelerini anında etkiler. Mevcut siparişler değişmez."
          onConfirm={save} onCancel={() => setAsk(false)}>
          <ol className="st-confirm-list">
            {order.map((k, i) => <li key={k}><em>{i + 2}</em>{ISKONTO_LABELS[k].label}</li>)}
          </ol>
        </Confirm>
      )}
    </>
  );
}
