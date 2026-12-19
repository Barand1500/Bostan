// Giriş başarılı olunca: düğmenin olduğu yerden ışıklı, açık renkli bir daire büyüyüp ekranı kaplar,
// ortada çizilen bir onay işareti ve "Hoş geldiniz, <ad>" belirir. Bu sırada uygulama arkada açılır; sonra perde solarak kalkar.
// Perde React ağacının dışında (body'de) yaşar; böylece giriş ekranı kaldırılsa da kesintisiz devam eder.

const GROW_MS = 700;
const FADE_MS = 560;
const EASE = 'cubic-bezier(.65, 0, .2, 1)';

export function playCurtain({ x, y, name }) {
  const reach = Math.ceil(Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))) + 4;

  // Büyüyen dairenin kenarında süzülen ince vurgu halkası
  const ring = document.createElement('div');
  ring.className = 'lx-curtain-ring';
  Object.assign(ring.style, { left: `${x - reach}px`, top: `${y - reach}px`, width: `${reach * 2}px`, height: `${reach * 2}px` });
  document.body.appendChild(ring);
  const ringAnim = ring.animate(
    [{ transform: 'scale(0)', opacity: 0.9 }, { transform: 'scale(1)', opacity: 0 }],
    { duration: GROW_MS + 120, easing: EASE, fill: 'forwards' },
  );

  const el = document.createElement('div');
  el.className = 'lx-curtain';
  el.innerHTML = '<span class="lx-curtain-badge"><svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>';

  const hello = document.createElement('span');
  hello.className = 'lx-curtain-hello';
  hello.textContent = 'Hoş geldiniz';
  el.appendChild(hello);

  if (name) {
    const who = document.createElement('strong');
    who.className = 'lx-curtain-name';
    who.textContent = `${name}.`;
    el.appendChild(who);
  }
  document.body.appendChild(el);

  const grow = el.animate(
    [
      { clipPath: `circle(0px at ${x}px ${y}px)` },
      { clipPath: `circle(${reach}px at ${x}px ${y}px)` },
    ],
    { duration: GROW_MS, easing: EASE, fill: 'forwards' },
  );
  ringAnim.finished.then(() => ring.remove(), () => ring.remove());

  return {
    covered: grow.finished,
    leave() {
      const out = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'ease-out', fill: 'forwards' });
      out.finished.then(() => el.remove(), () => el.remove());
    },
  };
}
