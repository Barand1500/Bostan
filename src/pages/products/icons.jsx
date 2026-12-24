/* eslint-disable react-refresh/only-export-components -- yalnızca ikon bileşenlerinden oluşan nesne */
// Ürünler sayfası ikonları: tek çizgi stili, currentColor
import { A } from '../../components/admin/icons';

const S = ({ size = 20, stroke = 1.8, children, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    {children}
  </svg>
);

export const I = {
  search: (p) => <S {...p}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></S>,
  plus: (p) => <S {...p}><path d="M12 5v14M5 12h14" /></S>,
  x: (p) => <S {...p}><path d="M6 6l12 12M18 6 6 18" /></S>,
  check: (p) => <S {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></S>,
  upload: (p) => <S {...p}><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5" /><path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" /></S>,
  download: (p) => <S {...p}><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" /><path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" /></S>,
  sliders: (p) => <S {...p}><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></S>,
  chevDown: (p) => <S {...p}><path d="m6 9 6 6 6-6" /></S>,
  chevLeft: (p) => <S {...p}><path d="m15 6-6 6 6 6" /></S>,
  chevRight: (p) => <S {...p}><path d="m9 6 6 6-6 6" /></S>,
  folder: (p) => <S {...p}><path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h4l2 2.2h8A1.5 1.5 0 0 1 20.5 9.7v7.8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5v-10Z" /></S>,
  ruler: (p) => <S {...p}><path d="m4 15.5 11.5-11.5 4.5 4.5L8.5 20 4 15.5Z" /><path d="m8 11.5 2.2 2.2M11 8.5l1.6 1.6M5.8 13.7l1.6 1.6" /></S>,
  tag: (p) => <S {...p}><path d="M3.5 12.2V5.5a2 2 0 0 1 2-2h6.7l8.3 8.3a2 2 0 0 1 0 2.8l-6.4 6.4a2 2 0 0 1-2.8 0l-7.8-7.8Z" /><circle cx="8" cy="8" r="1.3" /></S>,
  percent: (p) => <S {...p}><path d="m18.5 5.5-13 13" /><circle cx="7" cy="7" r="2.3" /><circle cx="17" cy="17" r="2.3" /></S>,
  pencil: (p) => <S {...p}><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3Z" /><path d="m14 7 3 3" /></S>,
  trash: (p) => <S {...p}><path d="M4.5 7h15M10 7V4.8h4V7M6.5 7l.8 11.2a1.6 1.6 0 0 0 1.6 1.5h6.2a1.6 1.6 0 0 0 1.6-1.5L17.5 7M10 11v5M14 11v5" /></S>,
  camera: (p) => <S {...p}><path d="M4.5 8.5A1.5 1.5 0 0 1 6 7h2l1.2-2h5.6L16 7h2a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 18 19H6a1.5 1.5 0 0 1-1.5-1.5v-9Z" /><circle cx="12" cy="12.5" r="3.2" /></S>,
  box: (p) => <S {...p}><path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" /><path d="m3 8 9 5 9-5M12 13v8" /></S>,
  alert: (p) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.2M12 16.4v.1" /></S>,
  file: (p) => <S {...p}><path d="M14 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8L14 3.5Z" /><path d="M14 3.5V8h4.5M9 13h6M9 16.5h4" /></S>,
  layers: (p) => <S {...p}><path d="m12 3.5 9 4.5-9 4.5L3 8l9-4.5Z" /><path d="m3 12.5 9 4.5 9-4.5M3 16.5l9 4.5 9-4.5" /></S>,
  barcode: (p) => <S {...p}><path d="M4 6v12M7.5 6v12M11 6v12M14 6v12M17.5 6v12M20 6v12" /></S>,
  sparkle: (p) => <S {...p}><path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.8L12 18l-1.8-5.4L4.5 10.8 10.2 9 12 3.5Z" /></S>,
  info: (p) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5.2M12 7.6v.1" /></S>,
  filter: (p) => <S {...p}><path d="M4 6h16M7 12h10M10 18h4" /></S>,
  hash: (p) => <S {...p}><path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16" /></S>,
  help: A.help,
};
