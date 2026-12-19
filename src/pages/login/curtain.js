// Giriş başarılı olunca: düğmenin olduğu yerden vurgu renginde bir daire büyüyüp ekranı kaplar,
// "Hoş geldiniz, <ad>" yazar. Bu sırada uygulama arkada açılır; sonra perde solarak kalkar.
// Perde React ağacının dışında (body'de) yaşar; böylece giriş ekranı kaldırılsa da kesintisiz devam eder.

const GROW_MS = 640;
const FADE_MS = 520;

export function playCurtain({ x, y, name }) {
  const el = document.createElement('div');
  el.className = 'lg-curtain';

  const hello = document.createElement('span');
  hello.textContent = 'Hoş geldiniz';
  el.appendChild(hello);

  if (name) {
    const who = document.createElement('strong');
    who.textContent = `${name}.`;
    el.appendChild(who);
  }
  document.body.appendChild(el);

  const reach = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const grow = el.animate(
    [
      { clipPath: `circle(0px at ${x}px ${y}px)` },
      { clipPath: `circle(${Math.ceil(reach) + 4}px at ${x}px ${y}px)` },
    ],
    { duration: GROW_MS, easing: 'cubic-bezier(.7, 0, .2, 1)', fill: 'forwards' },
  );

  return {
    covered: grow.finished,
    leave() {
      const out = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'ease-out', fill: 'forwards' });
      out.finished.then(() => el.remove(), () => el.remove());
    },
  };
}
