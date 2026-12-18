import { useLayoutEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useToast } from "./ToastNotifications";
import { formatTimestamp } from "./format";

export default function AccessRequestDialog({ request, onClose, children }: {
  request: { organization_name: string; reference: string; created_at: string };
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const toastHost = useRef<HTMLDivElement>(null);
  const { setToastHost } = useToast();

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    closeButton.current?.focus({ preventScroll: true });
    setToastHost(toastHost.current);
    return () => {
      setToastHost(null);
      element.close();
    };
  }, [setToastHost]);

  return (
    <dialog
      ref={dialog}
      className="access-request-dialog"
      aria-labelledby="access-request-dialog-title"
      aria-describedby="access-request-dialog-reference"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <div className="access-request-dialog__frame">
        <header className="access-request-dialog__header">
          <div>
            <p className="eyebrow">Request details</p>
            <h2 id="access-request-dialog-title">{request.organization_name}</h2>
            <p id="access-request-dialog-reference">{request.reference} · Submitted {formatTimestamp(request.created_at)}</p>
          </div>
          <button ref={closeButton} type="button" className="access-request-dialog__close" onClick={onClose} aria-label="Close request details">
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className="access-request-dialog__scroll">{children}</div>
        <div ref={toastHost} className="access-request-dialog__toast-host" />
      </div>
    </dialog>
  );
}
