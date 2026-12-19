/* Arka plan: logo renginde çok yumuşak, yavaşça süzülen ışık lekeleri ve silik nokta dokusu. Yalnızca transform animasyonu (ucuz). */
export default function Backdrop() {
  return (
    <div className="lx-bg" aria-hidden="true">
      <span className="lx-dots" />
      <span className="lx-blob lx-blob-a"><i /></span>
      <span className="lx-blob lx-blob-b"><i /></span>
      <span className="lx-blob lx-blob-c"><i /></span>
    </div>
  );
}
