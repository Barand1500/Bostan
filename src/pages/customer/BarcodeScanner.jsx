import { useEffect, useRef, useState } from 'react';

export default function BarcodeScanner({ onRead, onManual }) {
  const video = useRef(null);
  const [message, setMessage] = useState('Kamera açılıyor…');
  useEffect(() => {
    let stopped = false;
    let controls, stream;
    function stop() {
      stopped = true;
      controls?.stop();
      stream?.getTracks().forEach(track => track.stop());
    }
    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setMessage('Bu tarayıcıda kamera kullanılamıyor. HTTPS üzerinden açın veya barkodu elle girin.');
          return;
        }
        const { BrowserMultiFormatOneDReader } = await import('@zxing/browser');
        if (stopped) return;
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
        });
        if (stopped) return stop();
        setMessage('Barkodu yatay tutup çerçeveye yerleştirin.');
        const reader = new BrowserMultiFormatOneDReader();
        controls = await reader.decodeFromStream(stream, video.current, result => {
          if (stopped || !result) return;
          stop();
          onRead(result.getText());
        });
        if (stopped) stop();
      } catch (e) {
        if (stopped) return;
        stop();
        setMessage(e.name === 'NotAllowedError' ? 'Kamera izni verilmedi. Tarayıcıdan izin verebilir veya barkodu elle girebilirsiniz.' : 'Kamera açılamadı. Barkodu elle girebilirsiniz.');
      }
    }
    start();
    return stop;
  }, [onRead]);
  return (
    <>
      <div className="cp-camera"><video ref={video} muted playsInline /></div>
      <p className="cp-camera-msg" role="status">{message}</p>
      <button type="button" className="cp-btn cp-btn-red cp-btn-block" onClick={onManual}>Barkodu elle gir</button>
    </>
  );
}
