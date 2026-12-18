import { useLayoutEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useToast } from "./ToastNotifications";
import { formatTimestamp } from "./format";

type DrawerHeading =
  | { request: { organization_name: string; reference: string; created_at: string }; title?: string }
  | { request?: never; title: string };

export default function AccessRequestDialog({
  request,
  title,
  eyebrow = "Request details",
  metadata,
  closeLabel = "Close request details",
  closeDisabled = false,
  onClose,
  children,
}: DrawerHeading & {
  eyebrow?: string;
  metadata?: string;
  closeLabel?: string;
  closeDisabled?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const description = metadata ?? (request ? `${request.reference} · Submitted ${formatTimestamp(request.created_at)}` : undefined);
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
      aria-describedby={description ? "access-request-dialog-reference" : undefined}
      onCancel={(event) => { event.preventDefault(); if (!closeDisabled) onClose(); }}
    >
      <div className="access-request-dialog__frame">
        <header className="access-request-dialog__header">
          <div>
            <p className="eyebrow">{eyebrow}</p>
            <h2 id="access-request-dialog-title">{title ?? request?.organization_name}</h2>
            {description && <p id="access-request-dialog-reference">{description}</p>}
          </div>
          <button ref={closeButton} type="button" className="access-request-dialog__close" onClick={onClose} aria-label={closeLabel} disabled={closeDisabled}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className="access-request-dialog__scroll">{children}</div>
        <div ref={toastHost} className="access-request-dialog__toast-host" />
      </div>
    </dialog>
  );
}
