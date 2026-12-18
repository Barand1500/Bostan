import { useEffect, useRef } from 'react';

/**
 * Fareye tepki veren nokta alanı (Tasarım 2.0).
 * - Fare yaklaştıkça noktalar büyür, vurgu rengine boyanır ve hafifçe itilir.
 * - Fare yokken noktalar çapraz bir dalgayla yavaşça "nefes alır".
 * - Boş alana tıklayınca halka şeklinde dalga yayılır.
 * Ebeveyn öğenin arkasını kaplar; sadece fareli ve geniş ekranlarda çalışır (telefonda pil yemesin).
 *
 * @param {string} accent  Vurgu rengi (herhangi bir CSS rengi, ör. tema değişkeninin değeri)
 * @param {string} base    Nötr nokta rengi "r,g,b" (koyu zeminde koyu gri, açık zeminde açık gri)
 */
const GAP = 24;          // noktalar arası mesafe (px)
const RADIUS = 150;      // farenin etki alanı (px)

const parseRgb = (str) => {
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(str || '');
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};

export default function DotField({ accent, base = '196,206,201', className = '' }) {
  const canvasRef = useRef(null);
  const probeRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;
    const ctx = canvas.getContext('2d');
    const media = window.matchMedia('(min-width: 861px) and (pointer: fine)');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tint = parseRgb(getComputedStyle(probeRef.current).color) || [16, 185, 129];
    const BASE = base.split(',').map(Number);

    let w = 0, h = 0, dots = [], raf = 0, running = false;
    const mouse = { x: -9999, y: -9999, tx: -9999, ty: -9999, active: false, k: 0 };
    const ripples = [];

    const resize = () => {
      const r = host.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = r.width; h = r.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dots = [];
      const ox = (w % GAP) / 2, oy = (h % GAP) / 2;
      for (let y = oy; y <= h; y += GAP) for (let x = ox; x <= w; x += GAP) dots.push({ x, y });
    };

    const draw = (t) => {
      ctx.clearRect(0, 0, w, h);
      // Fare yumuşakça takip edilir, etki yavaşça açılıp kapanır
      mouse.x += (mouse.tx - mouse.x) * 0.18;
      mouse.y += (mouse.ty - mouse.y) * 0.18;
      mouse.k += ((mouse.active ? 1 : 0) - mouse.k) * 0.08;
      for (let i = ripples.length - 1; i >= 0; i--) {
        ripples[i].r += 7;
        ripples[i].life -= 0.014;
        if (ripples[i].life <= 0) ripples.splice(i, 1);
      }

      for (const d of dots) {
        const dx = d.x - mouse.x, dy = d.y - mouse.y;
        const dist = Math.hypot(dx, dy);
        let f = dist < RADIUS ? 1 - dist / RADIUS : 0;
        f = f * f * (3 - 2 * f) * mouse.k; // yumuşak geçiş
        for (const rp of ripples) {
          const band = Math.abs(Math.hypot(d.x - rp.x, d.y - rp.y) - rp.r);
          if (band < 30) f = Math.max(f, (1 - band / 30) * rp.life);
        }
        const idle = reduce ? 0.5 : 0.5 + 0.5 * Math.sin(t * 0.0012 - (d.x + d.y) * 0.01);
        const push = dist > 0 ? (9 * f) / dist : 0;
        const radius = 0.9 + idle * 0.35 + f * 2.4;
        const alpha = Math.min(1, 0.5 + idle * 0.25 + f * 0.5);
        const r = Math.round(BASE[0] + (tint[0] - BASE[0]) * f);
        const g = Math.round(BASE[1] + (tint[1] - BASE[1]) * f);
        const b = Math.round(BASE[2] + (tint[2] - BASE[2]) * f);
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
        ctx.beginPath();
        ctx.arc(d.x + dx * push, d.y + dy * push, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const loop = (t) => { draw(t); raf = requestAnimationFrame(loop); };

    const local = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onMove = (e) => {
      const p = local(e);
      mouse.tx = p.x; mouse.ty = p.y;
      if (!mouse.active && mouse.k < 0.05) { mouse.x = p.x; mouse.y = p.y; }
      mouse.active = true;
    };
    const onLeave = () => { mouse.active = false; };
    const onDown = (e) => {
      if (e.target !== host) return; // sadece boş alana tıklanınca (form elemanlarında değil)
      const p = local(e);
      ripples.push({ x: p.x, y: p.y, r: 0, life: 1 });
    };
    const ro = new ResizeObserver(() => { if (running) { resize(); if (reduce) draw(0); } });

    const start = () => {
      if (running) return;
      running = true;
      resize();
      ro.observe(host);
      if (reduce) { draw(0); return; } // hareket hassasiyeti: sabit noktalar
      host.addEventListener('pointermove', onMove);
      host.addEventListener('pointerleave', onLeave);
      host.addEventListener('pointerdown', onDown);
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      if (!running) return;
      running = false;
      cancelAnimationFrame(raf);
      ro.unobserve(host);
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
      host.removeEventListener('pointerdown', onDown);
      ctx.clearRect(0, 0, w, h);
    };
    const sync = () => (media.matches ? start() : stop());

    sync();
    media.addEventListener('change', sync);
    return () => {
      stop();
      ro.disconnect();
      media.removeEventListener('change', sync);
    };
  }, [accent, base]);

  return (
    <>
      <canvas ref={canvasRef} className={`lx-dotfield ${className}`} aria-hidden="true" />
      {/* Vurgu rengini rgb'ye çevirmek için görünmez yardımcı */}
      <span ref={probeRef} style={{ color: accent, display: 'none' }} />
    </>
  );
}
