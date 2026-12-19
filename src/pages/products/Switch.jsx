// Stok durumu anahtarı (VAR / YOK)
export default function Switch({ on, onChange, label, showLabel = true, onText = 'Var', offText = 'Yok' }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={`pr-switch${on ? ' is-on' : ''}`}
      onClick={(e) => { e.stopPropagation(); onChange(!on); }}
    >
      <span className="pr-switch-track"><i /></span>
      {showLabel && <b>{on ? onText : offText}</b>}
    </button>
  );
}
