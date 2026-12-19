import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';

export default function ClampText({ text, lines = 2, style, className, onDoubleClick, hint }) {
  const ref = useRef(null);
  const [tooltipPos, setTooltipPos] = useState(null);

  useEffect(() => {
    return () => setTooltipPos(null);
  }, []);

  if (!text) return null;

  const handleMouseEnter = () => {
    const el = ref.current;
    if (!el) return;
    const isTruncated = el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
    if (!isTruncated && !hint) return;
    const rect = el.getBoundingClientRect();
    const showBelow = rect.top < 120;
    const left = Math.min(Math.max(rect.left + rect.width / 2, 180), window.innerWidth - 180);
    setTooltipPos({
      left,
      top: showBelow ? rect.bottom + 8 : rect.top - 8,
      showBelow,
      isTruncated,
    });
  };

  const handleMouseLeave = () => setTooltipPos(null);

  return (
    <>
      <div
        ref={ref}
        className={className}
        onDoubleClick={onDoubleClick}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        style={{
          display: '-webkit-box',
          WebkitLineClamp: lines,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          wordBreak: 'break-word',
          maxWidth: '100%',
          ...style,
        }}
      >
        {text}
      </div>
      {tooltipPos && tooltipPos.isTruncated && createPortal(
        <div
          style={{
            position: 'fixed',
            left: `${tooltipPos.left}px`,
            top: `${tooltipPos.top}px`,
            transform: tooltipPos.showBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
            maxWidth: '340px',
            background: '#0f172a',
            color: '#f8fafc',
            padding: '10px 12px',
            borderRadius: '10px',
            fontSize: '12px',
            lineHeight: 1.45,
            fontWeight: 500,
            boxShadow: '0 14px 30px -6px rgba(15, 23, 42, 0.38)',
            zIndex: 10050,
            pointerEvents: 'none',
            wordBreak: 'break-word',
            textAlign: 'left',
          }}
        >
          <div>{text}</div>
          {hint && (
            <div style={{ marginTop: '6px', fontSize: '10px', color: '#94a3b8' }}>
              {hint}
            </div>
          )}
        </div>,
        document.body
      )}
    </>
  );
}
