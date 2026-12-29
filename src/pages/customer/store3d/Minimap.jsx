import { useEffect, useRef, useState } from 'react';
import { DIM, rectW, toLocal, toWorld } from './layout';
import { FONT } from './art';
import { renkOf } from './canli';

/*
 * Mağaza planı (Google Haritalar gibi): koridorlar, numaraları, kasa, giriş; mavi nokta ve bakış konisi sensin.
 * Yol tarifi varsa çizgi ve iğne de görünür. Tıklanan yere yürünür; büyük haritada koridora tıklayınca o koridora.
 * Canlı mağazada öteki müşteriler kendi renkleriyle nokta; büyük haritada adlarıyla.
 */
export default function Minimap({ layout, engRef, big = false, hiRef, onPick, onAisle, className = '' }) {
  const ref = useRef(null);
  // Ekran dönünce ya da pencere büyüyünce plan yeniden ölçülüp çizilir
  const [box, setBox] = useState('');
  useEffect(() => {
    const c = ref.current;
    if (!c || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setBox(`${c.clientWidth}x${c.clientHeight}`));
    ro.observe(c);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const c = ref.current;
    if (!c || !box || !c.clientWidth || !c.clientHeight) return undefined; // gizliyken (kasada) çizilmez
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = c.clientWidth;
    const H = c.clientHeight;
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    const ctx = c.getContext('2d');
    const { bounds, aisles, checkout } = layout;
    const pad = big ? 26 : 12;
    const minX = bounds.minX;
    const minZ = bounds.minZ;
    const ww = bounds.maxX - bounds.minX;
    const wd = 3.5 - bounds.minZ;
    const s = Math.min((W - pad * 2) / ww, (H - pad * 2) / wd);
    const ox = (W - ww * s) / 2;
    const oy = (H - wd * s) / 2;
    const map = (x, z) => [ox + (x - minX) * s, oy + (z - minZ) * s];
    c.mapInv = (px, py) => ({ x: (px - ox) / s + minX, z: (py - oy) / s + minZ });
    // Manav çarşısı (street.js): tezgah, sokağın yanındaki dikdörtgen (box); önündeki şerit de sayılır
    const street = !!layout.street;
    const near = (q, x, z) => (street
      ? x > Math.min(q.box.x0, q.xc) - 0.3 && x < Math.max(q.box.x1, q.xc) + 0.3 && z < q.zf + 0.3 && z > q.zb - 0.3
      : (([lx, lz]) => Math.abs(lx - q.xc) < DIM.PITCH / 2 && lz < q.zf + 0.8 && lz > q.zb - 0.4)(toLocal(q, x, z)));
    c.aisleAt = (px, py) => {
      const { x, z } = c.mapInv(px, py);
      const a = aisles.find(q => near(q, x, z));
      return a ? a.idx : -1;
    };

    // Durağan katman bir kez çizilir
    const st = document.createElement('canvas');
    st.width = c.width;
    st.height = c.height;
    const g = st.getContext('2d');
    g.scale(dpr, dpr);
    const [fx0, fz0] = map(bounds.minX, bounds.minZ);
    const [fx1, fz1] = map(bounds.maxX, 0);
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#cdd5ee';
    g.lineWidth = 1.5;
    g.beginPath();
    g.roundRect(fx0, fz0, fx1 - fx0, fz1 - fz0, big ? 14 : 8);
    g.fill();
    g.stroke();
    // çarşıda binalar (yürünmeyen bloklar) açık gri
    if (street) {
      g.fillStyle = '#eef1f7';
      layout.solids.forEach(sd => {
        if (sd.kind !== 'stall' && sd.kind !== 'wall') return;
        const [a0, b0] = map(sd.x0, sd.z0);
        const [a1, b1] = map(sd.x1, Math.min(0, sd.z1));
        g.fillRect(a0, b0, a1 - a0, b1 - b0);
      });
    }
    // giriş boşluğu
    const gate = street ? layout.street.S.GATE : DIM.DOOR_W;
    const [dx0] = map(-gate / 2, 0);
    const [dx1] = map(gate / 2, 0);
    g.fillStyle = '#ffffff';
    g.fillRect(dx0, fz1 - 2, dx1 - dx0, 4);
    g.fillStyle = '#4f63e0';
    g.beginPath();
    g.moveTo((dx0 + dx1) / 2, fz1 + 3);
    g.lineTo((dx0 + dx1) / 2 - 5, fz1 + 10);
    g.lineTo((dx0 + dx1) / 2 + 5, fz1 + 10);
    g.closePath();
    g.fill();
    aisles.forEach(a => {
      // çarşıda tezgah tek dikdörtgen; markette reyonun iki rafı (Stüdyo'da döndürülmüş olabilir: dünyadaki dikdörtgenler)
      const rects = street ? [{ x0: a.box.x0, x1: a.box.x1, z0: a.zb, z1: a.zf }] : a.shelfRects;
      g.fillStyle = '#dfe4f2';
      rects.forEach(rc => { const [x0, z0] = map(rc.x0, rc.z0); const [x1, z1] = map(rc.x1, rc.z1); g.fillRect(x0, z0, x1 - x0, z1 - z0); });
      const [cx, cz] = street ? map((a.box.x0 + a.box.x1) / 2, (a.zb + a.zf) / 2) : map((a.foot.x0 + a.foot.x1) / 2, (a.foot.z0 + a.foot.z1) / 2);
      if (big) {
        // Büyük haritada koridorun ağzında numara rozeti; adlar yandaki listede
        const r = Math.max(8, Math.min(12, s * DIM.AISLE_W * 0.36));
        g.fillStyle = '#ffffff';
        g.strokeStyle = '#cdd5ee';
        g.lineWidth = 1.2;
        const [bx, by] = street ? [cx, cz] : map(...toWorld(a, a.xc, a.zf - (r + 3) / s));
        g.beginPath(); g.arc(bx, by, r, 0, Math.PI * 2); g.fill(); g.stroke();
        g.fillStyle = '#2f3fb8';
        g.font = `800 ${Math.round(r * 1.05)}px ${FONT}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(a.num), bx, by + 0.5);
      } else if (s * DIM.AISLE_W > 13) {
        g.fillStyle = '#5b6485';
        g.font = `800 ${Math.min(10, s * DIM.AISLE_W * 0.55)}px ${FONT}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(a.num), cx, cz);
      }
    });
    const [kx0, kz0] = map(checkout.x - checkout.w / 2, checkout.z - checkout.d / 2);
    const [kx1, kz1] = map(checkout.x + checkout.w / 2, checkout.z + checkout.d / 2);
    g.fillStyle = '#4f63e0';
    g.fillRect(kx0, kz0, kx1 - kx0, Math.max(3, kz1 - kz0));
    if (big) {
      g.font = `800 12px ${FONT}`;
      g.textAlign = 'center';
      g.fillText('Kasa', (kx0 + kx1) / 2, kz0 - 8);
    }

    let raf = 0;
    let last = 0;
    const draw = (now) => {
      raf = requestAnimationFrame(draw);
      if (now - last < (big ? 33 : 66)) return;
      last = now;
      const eng = engRef.current;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(st, 0, 0);
      ctx.scale(dpr, dpr);
      // Listede üstüne gelinen ya da bulunduğun reyon vurgulanır
      const hi = hiRef?.current ?? -1;
      const here = eng ? eng.curAisle : -1;
      for (const [i, col] of [[here, 'rgba(79, 99, 224, 0.10)'], [hi, 'rgba(79, 99, 224, 0.22)']]) {
        const a = i >= 0 ? aisles[i] : null;
        if (!a) continue;
        const rc = street ? { x0: Math.min(a.box.x0, a.xc), x1: Math.max(a.box.x1, a.xc), z0: a.zb, z1: a.zf } : rectW(a, { x0: a.xc - DIM.AISLE_W / 2, x1: a.xc + DIM.AISLE_W / 2, z0: a.zb, z1: a.zf });
        const [x0, z0] = map(rc.x0, rc.z0);
        const [x1, z1] = map(rc.x1, rc.z1);
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.roundRect(x0 + 1, z0, x1 - x0 - 2, z1 - z0, 4); ctx.fill();
      }
      if (!eng) return;
      const route = eng.getRoute();
      if (route && route.length > 1) {
        ctx.strokeStyle = '#4f63e0';
        ctx.lineWidth = big ? 4 : 3;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        route.forEach((p, i) => { const [x, y] = map(p.x, p.z); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
        ctx.stroke();
        const end = route[route.length - 1];
        const [ex, ey] = map(end.x, end.z);
        ctx.fillStyle = '#4f63e0';
        ctx.beginPath(); ctx.arc(ex, ey, big ? 7 : 5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(ex, ey, big ? 3 : 2, 0, Math.PI * 2); ctx.fill();
      }
      const people = eng.o?.room?.people;
      if (people?.size) {
        for (const q of people.values()) {
          if (typeof q.x !== 'number') continue;
          const [qx, qy] = map(q.x, Math.min(q.z, 3.2));
          ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.arc(qx, qy, big ? 7 : 5.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = renkOf(q.g);
          ctx.beginPath(); ctx.arc(qx, qy, big ? 5 : 4, 0, Math.PI * 2); ctx.fill();
          if (big) {
            const name = String(q.ad || '').split(/\s+/)[0];
            ctx.font = `800 11px ${FONT}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.lineWidth = 3;
            ctx.strokeStyle = 'rgba(255,255,255,0.92)';
            ctx.strokeText(name, qx, qy - 9);
            ctx.fillStyle = '#1d2140';
            ctx.fillText(name, qx, qy - 9);
          }
        }
      }
      const pose = eng.getPose();
      const [px, py] = map(pose.x, Math.min(pose.z, 3.2));
      const ang = Math.atan2(-Math.cos(pose.yaw), -Math.sin(pose.yaw));
      const R = big ? 46 : 30;
      const grad = ctx.createRadialGradient(px, py, 2, px, py, R);
      grad.addColorStop(0, 'rgba(79, 99, 224, 0.42)');
      grad.addColorStop(1, 'rgba(79, 99, 224, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.arc(px, py, R, ang - 0.6, ang + 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(px, py, big ? 8 : 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4f63e0';
      ctx.beginPath(); ctx.arc(px, py, big ? 5.5 : 4.5, 0, Math.PI * 2); ctx.fill();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [layout, engRef, big, hiRef, box]);

  const click = (e) => {
    const c = ref.current;
    if (!c?.mapInv) return;
    const r = c.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    if (big) {
      const i = c.aisleAt(px, py);
      if (i >= 0) { onAisle?.(i); return; }
    }
    const { x, z } = c.mapInv(px, py);
    onPick?.(x, z);
  };

  return <canvas ref={ref} className={`s3-map-canvas ${className}`} onClick={click} aria-label="Mağaza haritası" role="img" />;
}
