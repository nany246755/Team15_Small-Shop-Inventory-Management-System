import { useEffect, useRef } from 'react';

export default function Modal({ label, onClose, onCancel, children }) {
  const dialog = useRef(null);
  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);
  return (
    <dialog ref={dialog} onClose={onClose} onCancel={onCancel} aria-label={label} className="dialog m-auto max-h-[calc(100dvh-1.5rem)] w-[min(34rem,calc(100%-1.5rem))] overflow-y-auto rounded-2xl bg-white text-midnight">
      {children}
    </dialog>
  );
}
