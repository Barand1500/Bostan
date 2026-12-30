/*
 * Tarayıcının ses tanıması (Web Speech API) için küçük kanca. Türkçe, ara sonuçlu (söylenirken yazıya döner).
 * Mikrofon akışını ayrıca açmaz (getUserMedia): Android Chrome'da ikisi aynı anda mikrofonu paylaşamıyor.
 * Ses, tarayıcının ses tanıma hizmetinde yazıya çevrilir (Chrome'da Google, Safari'de Apple); sunucumuza ses gitmez.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
export const speechSupported = !!SR;

const ERRORS = {
  'not-allowed': 'Mikrofon izni verilmedi. Adres çubuğundaki kilit simgesinden izin verebilirsiniz.',
  'service-not-allowed': 'Bu tarayıcıda ses tanıma kapalı. Siparişi yazarak da girebilirsiniz.',
  'audio-capture': 'Mikrofon bulunamadı.',
  network: 'Ses tanıma için internet bağlantısı gerekiyor.',
  'no-speech': 'Ses duyulmadı. Mikrofona dokunup tekrar söyleyin.',
  'language-not-supported': 'Bu tarayıcıda Türkçe ses tanıma yok. Siparişi yazarak girebilirsiniz.',
};

/*
 * Kesinleşen parçaları birleştirir. Android Chrome sürekli modda bazen aynı cümleyi büyüyerek tekrar gönderir
 * ("10", "10 koli", "10 koli yağ"): yeni parça öncekiyle başlıyorsa öncekinin yerine geçer.
 */
function joinFinals(results) {
  const out = [];
  let mid = '';
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    const t = String(r[0]?.transcript || '').trim();
    if (!t) continue;
    if (!r.isFinal) { mid += (mid ? ' ' : '') + t; continue; }
    const last = out[out.length - 1];
    if (last && t.toLocaleLowerCase('tr-TR').startsWith(last.toLocaleLowerCase('tr-TR'))) out[out.length - 1] = t;
    else out.push(t);
  }
  return { fin: out.join(' '), mid };
}

/**
 * onText(fin, mid, ended): dinleme sürerken kesinleşen (fin) ve henüz kesinleşmemiş (mid) metin;
 * dinleme bitince ended = true ile son kez çağrılır.
 * state: 'idle' | 'listening' | 'hearing' (konuşma duyuluyor)
 */
export default function useSpeech(onText) {
  const [state, setState] = useState('idle');
  const [error, setError] = useState(null);
  const recRef = useRef(null);
  const textRef = useRef(onText);
  useEffect(() => { textRef.current = onText; });

  const stop = useCallback(() => { recRef.current?.stop(); }, []);

  const start = useCallback(() => {
    if (!SR) return;
    recRef.current?.abort();
    const rec = new SR();
    rec.lang = 'tr-TR';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    let last = { fin: '', mid: '' };
    rec.onstart = () => { setError(null); setState('listening'); };
    rec.onspeechstart = () => setState('hearing');
    rec.onspeechend = () => setState(s => (s === 'hearing' ? 'listening' : s));
    rec.onresult = (e) => {
      last = joinFinals(e.results);
      textRef.current?.(last.fin, last.mid, false);
    };
    rec.onerror = (e) => {
      if (e.error !== 'aborted') setError(ERRORS[e.error] || 'Ses tanınamadı. Tekrar deneyin.');
    };
    rec.onend = () => {
      if (recRef.current !== rec) return;
      recRef.current = null;
      setState('idle');
      // Kesinleşmeden kalan son parça da metne katılır (Safari son sözü kesinleştirmeden bitirebiliyor)
      textRef.current?.([last.fin, last.mid].filter(Boolean).join(' '), '', true);
    };
    recRef.current = rec;
    try { rec.start(); } catch { /* önceki oturum kapanmadan çağrıldı; onend sonrası yeniden denenir */ }
  }, []);

  useEffect(() => () => {
    const r = recRef.current;
    recRef.current = null;
    r?.abort();
  }, []);

  return { supported: speechSupported, state, error, start, stop };
}
