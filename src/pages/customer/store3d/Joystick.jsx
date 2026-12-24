import { useRef, useState } from 'react';

/** Telefonda yürüme çubuğu: başparmakla sürükle; yukarı ileri, yanlara yan adım */
export default function Joystick({ onMove }) {
  const ref = useRef(null);
  const [knob, setKnob] = useState({ x: 0, y: 0, on: false });
  const R = 40;

  const update = (e) => {
    const r = ref.current.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
    setKnob({ x: dx, y: dy, on: true });
    onMove(dx / R, -dy / R);
  };
  const end = () => { setKnob({ x: 0, y: 0, on: false }); onMove(0, 0); };

  return (
    <div
      ref={ref} className={`s3-stick${knob.on ? ' is-on' : ''}`} role="slider" aria-label="Yürüme çubuğu" aria-valuenow={0}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); update(e); }}
      onPointerMove={(e) => { if (knob.on) update(e); }}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <span className="s3-stick-ring" />
      <span className="s3-stick-knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
    </div>
  );
}
