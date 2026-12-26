import { useEffect, useRef } from 'react';
import './Dialog.css';

// The site's pop-up: a native <dialog>, so Escape and keeping keyboard focus inside come built in.
// It closes with Escape, a click on the dimmed area around it, or `open` turning false, and then
// puts focus back where it was (usually the button that opened it).
export default function Dialog({ open, onClose, labelledBy, className = '', children }) {
  const ref = useRef(null);
  const returnTo = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) {
      returnTo.current = document.activeElement;
      dialog.showModal();
    } else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`dialog ${className}`}
      aria-labelledby={labelledBy}
      onClose={() => { onClose(); returnTo.current?.focus?.(); }}
      // The dialog itself has no padding, so a click on it (not its inner box) is a click outside.
      onClick={click => { if (click.target === click.currentTarget) ref.current.close(); }}
    >
      {open && <div className="dialog__inner">{children}</div>}
    </dialog>
  );
}
