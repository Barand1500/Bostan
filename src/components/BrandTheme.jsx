import { useLayoutEffect } from 'react';
import { useData } from '../context/DataContext';
import { applyTheme, getCachedTheme, resolveLogoTheme } from '../utils/brandTheme';

/** Görünmez: site logosundan vurgu rengini üretip tüm sayfaya uygular. */
export default function BrandTheme() {
  const { siteSettings } = useData();
  const logo = siteSettings?.logo || '';

  useLayoutEffect(() => {
    applyTheme(getCachedTheme(logo));
    let alive = true;
    resolveLogoTheme(logo).then((vars) => { if (alive) applyTheme(vars); });
    return () => { alive = false; };
  }, [logo]);

  return null;
}
