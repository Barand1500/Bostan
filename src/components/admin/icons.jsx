/* eslint-disable react-refresh/only-export-components -- yalnızca ikon bileşenlerinden oluşan nesne */
/* Yönetim paneli ikonları — tek çizgi stili, currentColor */
const S = ({ size = 20, stroke = 1.9, children, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    {children}
  </svg>
);

export const A = {
  dashboard: (p) => <S {...p}><rect x="3.5" y="3.5" width="7" height="8" rx="2" /><rect x="13.5" y="3.5" width="7" height="5" rx="2" /><rect x="13.5" y="11.5" width="7" height="9" rx="2" /><rect x="3.5" y="14.5" width="7" height="6" rx="2" /></S>,
  box: (p) => <S {...p}><path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" /><path d="m3 8 9 5 9-5M12 13v8" /></S>,
  users: (p) => <S {...p}><circle cx="9" cy="8" r="3.4" /><path d="M2.5 20c.6-3.6 3.2-5.6 6.5-5.6s5.9 2 6.5 5.6" /><path d="M16 4.8a3.2 3.2 0 0 1 0 6.4M18 14.6c2 .6 3.2 2.4 3.5 5" /></S>,
  shield: (p) => <S {...p}><path d="M12 3 4.5 6v5.5c0 4.5 3.1 8.2 7.5 9.5 4.4-1.3 7.5-5 7.5-9.5V6L12 3Z" /><path d="m9 12 2.2 2.2L15.5 10" /></S>,
  sliders: (p) => <S {...p}><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" /><circle cx="15" cy="6" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="17" cy="18" r="2" /></S>,
  help: (p) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5M12 16.6v.1" /></S>,
  user: (p) => <S {...p}><circle cx="12" cy="8" r="3.6" /><path d="M4.5 20c.7-4 3.5-6 7.5-6s6.8 2 7.5 6" /></S>,
  key: (p) => <S {...p}><circle cx="8" cy="15" r="4" /><path d="m11 12 8.5-8.5M16 7l2.5 2.5M14 9l2 2" /></S>,
  out: (p) => <S {...p}><path d="M9 4H5.5A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20H9M15 8l4 4-4 4M19 12H9" /></S>,
  eye: (p) => <S {...p}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" /></S>,
  eyeOff: (p) => <S {...p}><path d="M3 3l18 18M10.6 5.7A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.8M6.5 7.2C3.9 9 2.5 12 2.5 12S6 18.5 12 18.5c1.4 0 2.7-.4 3.8-.9M9.9 9.9a2.8 2.8 0 0 0 4 4" /></S>,
  x: (p) => <S {...p}><path d="M6 6l12 12M18 6 6 18" /></S>,
  check: (p) => <S {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></S>,
  alert: (p) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.2M12 16.4v.1" /></S>,
  mail: (p) => <S {...p}><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></S>,
  receipt: (p) => <S {...p}><path d="M6 3.5h12v17l-2.4-1.6-2.3 1.6-2.3-1.6-2.3 1.6L6 20.5v-17Z" /><path d="M9.5 8h5M9.5 11.5h5M9.5 15h3" /></S>,
  chev: (p) => <S {...p}><path d="m9 6 6 6-6 6" /></S>,
};
