import { useLayoutEffect } from 'react';
import { applyTheme } from '../utils/brandTheme';

/** Görünmez: sabit vurgu temasını tüm sayfaya uygular (renkler logoya bağlı değil). */
export default function BrandTheme() {
  useLayoutEffect(() => { applyTheme(); }, []);
  return null;
}
