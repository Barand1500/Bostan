// Vurgu renkleri SABİT: logodan türetilmez (kullanıcı kararı: yumuşak, sabit renkler).
// Aynı değerler src/styles/tokens.css içinde de tanımlı; burası çalışma anında kökte garanti eder.
export const THEME = {
  '--bx-accent': '#4f63e0',
  '--bx-on-accent': '#ffffff',
  '--bx-accent-deep': '#3a49b8',
  '--bx-accent-soft': 'rgb(79 99 224 / .11)',
  '--bx-accent-tint': '#f1f3fe',
  '--bx-accent-glow': 'rgb(79 99 224 / .32)',
};

/** Temayı sayfanın kök elemanına yazar; tüm ekranlar aynı rengi kullanır. */
export function applyTheme(vars = THEME) {
  const style = document.documentElement.style;
  for (const [k, v] of Object.entries(vars)) style.setProperty(k, v);
}
