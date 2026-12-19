import { createContext, useContext, useEffect, useState } from 'react';

/**
 * Bölümler (firma, sipariş, kategoriler…) kendi durumlarını kendileri tutar;
 * sayfa ise yalnızca "kaydedilmemiş mi / kaydediliyor mu / özet" bilgisini bilir.
 * Böylece alttaki yüzen Kaydet çubuğu ve gezgindeki noktalar tek yerden yönetilir.
 */
export const SettingsCtx = createContext(null);

export function useSettingsCtx() {
  return useContext(SettingsCtx);
}

/** Bölümü kaydeder: { dirty, saving, summary, onSave, onDiscard } */
export function useSection(id, { dirty = false, saving = false, summary = '', onSave, onDiscard }) {
  const { setMeta, setHandlers } = useContext(SettingsCtx);
  useEffect(() => {
    setHandlers(id, { onSave, onDiscard });
  });
  useEffect(() => {
    setMeta(id, { dirty, saving, summary });
  }, [id, dirty, saving, summary, setMeta]);
}

export function useNotify() {
  return useContext(SettingsCtx).notify;
}

/** CSS medya sorgusunu izler */
export function useMedia(query) {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}
