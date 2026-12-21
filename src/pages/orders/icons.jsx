/* eslint-disable react-refresh/only-export-components -- yalnızca ikon bileşenleri */
/* Siparişler sayfası ikonları (kabuk/müşteri ikonlarıyla aynı çizgi stili) */
import { I as Base } from '../customers/icons';

const S = ({ size = 18, stroke = 1.9, children, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    {children}
  </svg>
);

export const I = {
  ...Base,
  wa: (p) => <S {...p}><path d="M4 20l1.2-4A8.2 8.2 0 1 1 8.2 19L4 20Z" /><path d="M9.3 8.8c.3 2.2 2.6 4.6 5 5.2l1.1-1.3-1.8-1-.8.6c-.8-.3-1.6-1.1-1.9-1.9l.6-.8-1-1.8-1.2 1Z" /></S>,
  print: (p) => <S {...p}><path d="M7 9V4h10v5M7 17H5a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 5 9h14a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 19 17h-2" /><rect x="7" y="14" width="10" height="6.5" rx="1.5" /></S>,
  refresh: (p) => <S {...p}><path d="M20 11a8 8 0 0 0-14.3-4.2L4 9M4 4v5h5M4 13a8 8 0 0 0 14.3 4.2L20 15M20 20v-5h-5" /></S>,
  bag: (p) => <S {...p}><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 8V6.5a3 3 0 0 1 6 0V8" /></S>,
  clock: (p) => <S {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></S>,
  note: (p) => <S {...p}><path d="M5 4.5h14v11l-4.5 4.5H5v-15.5Z" /><path d="M14.5 20v-4.5H19M8.5 9h7M8.5 12.5h4" /></S>,
  up: (p) => <S {...p}><path d="m6 15 6-6 6 6" /></S>,
  send: (p) => <S {...p}><path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5 21 3Z" /></S>,
  inbox: (p) => <S {...p}><path d="M3.5 13.5 6 5.5h12l2.5 8M3.5 13.5V18a1.5 1.5 0 0 0 1.5 1.5h14a1.5 1.5 0 0 0 1.5-1.5v-4.5M3.5 13.5H8l1 2.5h6l1-2.5h4.5" /></S>,
};
