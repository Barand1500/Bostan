import { useRef, useState } from 'react';
import { I } from './icons';
import { useSection, useNotify } from './registry';
import { Card, Confirm, SectionHead, Spinner } from './ui';

const SON_YEDEK_KEY = 'st-son-yedek';
const readSon = () => { try { return Number(localStorage.getItem(SON_YEDEK_KEY)) || 0; } catch { return 0; } };

function gecen(ts, now) {
  if (!ts) return null;
  const gun = Math.floor((now - ts) / 86400000);
  if (gun <= 0) return 'bugün';
  if (gun === 1) return 'dün';
  return `${gun} gün önce`;
}

/** SQL yedeği indirme ve (tehlikeli bölgede) yedekten geri yükleme */
export default function YedekSection() {
  const notify = useNotify();
  const fileRef = useRef(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [confirm, setConfirm] = useState(null); // { sql }
  const [over, setOver] = useState(false);
  const [son, setSon] = useState(readSon);
  const [now, setNow] = useState(() => Date.now());

  useSection('yedek', { summary: son ? `Son yedek ${gecen(son, now)}` : 'SQL yedeği' });

  const indir = async () => {
    setBackupBusy(true);
    try {
      const r = await fetch('/api/backup-sql');
      if (!r.ok) throw new Error(`Sunucu hatası: ${r.status}`);
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bostan_yedek_${new Date().toISOString().slice(0, 10)}.sql`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      const stamp = Date.now();
      try { localStorage.setItem(SON_YEDEK_KEY, String(stamp)); } catch { /* yok say */ }
      setSon(stamp);
      setNow(stamp);
    } catch (e) {
      notify({ ok: false, text: 'SQL indirilemedi: ' + (e.message || '') });
    }
    setBackupBusy(false);
  };

  const dosyaAl = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const sql = ev.target.result;
      if (!sql || !sql.includes('-- Bostan Manav SQL Yedeği')) {
        notify({ ok: false, text: 'Geçersiz SQL dosyası. Yalnızca bu sistemden alınan .sql yedekleri yüklenebilir.' });
        return;
      }
      setConfirm({ sql, ad: file.name });
    };
    reader.readAsText(file, 'utf-8');
  };

  const geriYukle = async () => {
    const c = confirm;
    setConfirm(null);
    setRestoreBusy(true);
    try {
      const r = await fetch('/api/restore-sql', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: c.sql });
      const json = await r.json().catch(() => null);
      if (r.ok && json?.success) {
        notify({ ok: true, text: 'Veriler başarıyla geri yüklendi. Sayfa yenilenecek…' });
        setTimeout(() => window.location.reload(), 2000);
      } else notify({ ok: false, text: json?.error || `Geri yükleme başarısız (HTTP ${r.status}).` });
    } catch { notify({ ok: false, text: 'Sunucuya bağlanılamadı.' }); }
    setRestoreBusy(false);
  };

  const eski = son && now - son > 7 * 86400000;

  return (
    <>
      <SectionHead id="yedek" icon="database" title="Yedekleme" desc="Tüm verilerinizin güvenli bir kopyasını alın." />

      <Card info={{ tone: 'info', text: 'İpucu: yedek dosyasını bilgisayarınızın dışında (bulut, harici disk) da saklayın.' }} title="Yedek Al" sub="Tablolar, görseller ve tüm veriler tek bir SQL dosyasında. Sunucu taşıma ve güvenlik için önerilir.">
        <div className="st-backup" id="st-f-yedekindir">
          <div>
            <b>{son ? `Bu tarayıcıdan son yedek: ${gecen(son, now)}` : 'Henüz Yedek Almadınız'}</b>
            <p>{!son ? 'Düzenli yedek almak, olası bir sorunda her şeyi geri getirmenizi sağlar.' : eski ? 'Bir haftadan uzun süredir yedek almadınız; yenisini indirmeniz önerilir.' : 'Güncel görünüyor.'}</p>
          </div>
          <button type="button" className="st-btn" onClick={indir} disabled={backupBusy}>
            {backupBusy ? <Spinner size={16} /> : <I.download size={18} />}SQL Yedeğini İndir
          </button>
        </div>
      </Card>

      <Card title="Tehlikeli Bölge" tone="danger" className="st-danger">
        <div className="st-danger-row is-col" id="st-f-yedekyukle">
          <div>
            <b>Yedekten Geri Yükle</b>
            <p>Seçtiğiniz yedek mevcut tüm verilerin üzerine yazılır ve geri alınamaz. Yönetici hesabı korunur.</p>
          </div>
          <input ref={fileRef} type="file" accept=".sql" hidden onChange={e => { dosyaAl(e.target.files[0]); e.target.value = ''; }} />
          <button type="button" className={`st-dropzone${over ? ' is-over' : ''}`} disabled={restoreBusy}
            onClick={() => fileRef.current?.click()}
            onDragOver={e => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={e => { e.preventDefault(); setOver(false); dosyaAl(e.dataTransfer.files?.[0]); }}>
            {restoreBusy ? <Spinner size={22} /> : <I.upload size={24} />}
            <b>{restoreBusy ? 'Geri yükleniyor…' : '.sql yedek dosyasını seçin ya da buraya bırakın'}</b>
            <small>Yalnızca bu sistemden alınmış yedekler kabul edilir.</small>
          </button>
        </div>
      </Card>

      {confirm && (
        <Confirm danger title="Geri Yükleme Onayı" confirmLabel="Evet, Geri Yükle"
          text={`"${confirm.ad}" içindeki verilerle tüm mevcut veriler değiştirilecek. Bu işlem geri alınamaz; yönetici hesabı korunur.`}
          onConfirm={geriYukle} onCancel={() => setConfirm(null)} />
      )}
    </>
  );
}
