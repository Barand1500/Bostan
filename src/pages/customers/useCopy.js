import { useState, useRef, useCallback } from 'react';

/** Panoya kopyalar; kısa süre "kopyalandı" durumunu (anahtar) döndürür. */
export default function useCopy() {
  const [copied, setCopied] = useState(null);
  const timer = useRef(null);
  const copy = useCallback(async (key, text) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(String(text));
    } catch {
      const ta = document.createElement('textarea');
      ta.value = String(text);
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch { /* sessizce geç */ }
      ta.remove();
    }
    setCopied(key);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 1400);
  }, []);
  return [copied, copy];
}
