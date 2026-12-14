import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

export default function ExamModal({ title, subtitle, onClose, children, wide = false }) {
  const dialog = useRef(null);
  const titleId = useId();
  const closeHandler = useRef(onClose);
  closeHandler.current = onClose;

  useEffect(() => {
    const element = dialog.current;
    const previousFocus = document.activeElement;
    element.showModal();
    return () => {
      if (element.open) element.close();
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  return <dialog ref={dialog} className={`exam-modal ${wide ? 'exam-modal-wide' : ''}`}
    aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); event.stopPropagation(); closeHandler.current(); }}>
    <div className="exam-modal-layout">
      <header className="exam-modal-header">
        <div className="exam-modal-title-block"><p className="exam-modal-eyebrow">Bài kiểm tra</p>
          <h2 id={titleId}>{title}</h2>{subtitle && <p className="exam-modal-subtitle">{subtitle}</p>}</div>
        <button type="button" className="exam-modal-close" aria-label="Đóng cửa sổ" onClick={onClose} autoFocus><X size={21} aria-hidden="true" /></button>
      </header>
      <div className="exam-modal-body">{children}</div>
    </div>
  </dialog>;
}
