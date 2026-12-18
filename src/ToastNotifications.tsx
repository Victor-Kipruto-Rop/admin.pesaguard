import { createContext, useCallback, useContext, useEffect, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, GripVertical, Info, LoaderCircle, X } from "lucide-react";
import {
  dismissToast as dismissQueuedToast,
  enqueueToast,
  updateToast as updateQueuedToast,
  type ToastQueueItem,
  type ToastQueueState,
} from "./toastQueue.mjs";

export type ToastVariant = "success" | "error" | "warning" | "info" | "loading";

export interface ToastAction {
  label: string;
  onClick: () => void;
  dismissOnClick?: boolean;
}

export interface ToastOptions {
  eventId?: string;
  duration?: number;
  persistent?: boolean;
  dismissible?: boolean;
  action?: ToastAction;
}

export interface ToastInput extends ToastOptions {
  variant: ToastVariant;
  title?: string;
  message: string;
}

export interface ToastUpdate {
  variant?: ToastVariant;
  title?: string;
  message?: string;
  duration?: number;
  persistent?: boolean;
  dismissible?: boolean;
  action?: ToastAction | null;
  eventId?: string;
}

interface ToastContextValue {
  setToastHost: (host: HTMLElement | null) => void;
  notifyToast: (input: ToastInput) => string;
  notifyLoading: (title: string, message: string, options?: ToastOptions) => string;
  updateToast: (id: string, update: ToastUpdate) => void;
  dismiss: (id: string) => void;
  dismissAll: () => void;
  notifySuccess: (message: string, eventId?: string) => string;
  notifyError: (message: string, eventId?: string) => string;
  notifyWarning: (message: string, eventId?: string) => string;
  notifyInfo: (message: string, eventId?: string) => string;
}

interface ToastNotification extends ToastQueueItem {}

const TOAST_DURATION_MS: Record<ToastVariant, number> = {
  success: 4000,
  error: 6000,
  warning: 6000,
  info: 5000,
  loading: 0,
};
const MAX_VISIBLE_TOASTS = 1;
const TOAST_EXIT_DURATION_MS = 180;
const unsafeErrorDetails = /\b(?:backend|cors|api|internal|stack[\s_-]?trace|traceback|exception|typeerror|referenceerror|syntaxerror)\b|\b(?:http\s*)?[45]\d{2}\b|https?:\/\/|\bwww\.|(?:^|\s)at\s+[\w./:-]+\s+\(|(?:^|\s)\/(?:api|internal|v\d+)(?:\/|\b)/i;
const fallbackMessages: Record<ToastVariant, string> = {
  success: "Action completed.",
  error: "Something went wrong. Please try again.",
  warning: "Please review the highlighted information.",
  info: "Please try again in a moment.",
  loading: "Processing is still in progress.",
};
const defaultTitles: Record<ToastVariant, string> = {
  success: "Success",
  error: "Action failed",
  warning: "Attention required",
  info: "Information",
  loading: "Processing",
};

const ToastContext = createContext<ToastContextValue | null>(null);

function safeMessage(message: string, variant: ToastVariant): string {
  const normalized = message.replace(/\s+/g, " ").trim();
  if (!normalized || (variant === "error" && unsafeErrorDetails.test(normalized))) {
    return fallbackMessages[variant];
  }
  return normalized;
}

function normalizedTitle(title: string | undefined, variant: ToastVariant): string {
  return title?.replace(/\s+/g, " ").trim() || defaultTitles[variant];
}

function identityFor(variant: ToastVariant, title: string, message: string, eventId?: string): string {
  return eventId ? `event:${eventId}` : `message:${variant}:${title}:${message}`;
}

function makeNotification(input: ToastInput, id: string, revision = 0): ToastNotification {
  const title = normalizedTitle(input.title, input.variant);
  const message = safeMessage(input.message, input.variant);
  const duration = Number.isFinite(input.duration) && input.duration !== undefined && input.duration >= 0
    ? input.duration
    : TOAST_DURATION_MS[input.variant];
  return {
    id,
    dedupeKey: identityFor(input.variant, title, message, input.eventId),
    revision,
    variant: input.variant,
    title,
    message,
    duration,
    persistent: input.persistent ?? (input.variant === "loading" || duration === 0),
    dismissible: input.dismissible ?? true,
    action: input.action,
  };
}

function ToastItem({ toast, onDismiss }: { toast: ToastNotification; onDismiss: (id: string) => void }) {
  const [pointerInside, setPointerInside] = useState(false);
  const [focused, setFocused] = useState(false);
  const [documentHidden, setDocumentHidden] = useState(false);
  const [closing, setClosing] = useState(false);
  const remainingMs = useRef(toast.duration);
  const startedAt = useRef(0);
  const lastRevision = useRef(toast.revision);
  const card = useRef<HTMLLIElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number; width: number; height: number; id: number } | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const paused = pointerInside || focused || documentHidden || dragging;

  useEffect(() => {
    const resetOffset = () => { drag.current = null; setDragging(false); setOffset({ x: 0, y: 0 }); };
    window.addEventListener("resize", resetOffset);
    return () => window.removeEventListener("resize", resetOffset);
  }, []);

  function startDrag(event: PointerEvent<HTMLSpanElement>) {
    if (event.button !== 0 || !event.isPrimary || !card.current) return;
    const bounds = card.current.getBoundingClientRect();
    drag.current = { id: event.pointerId, x: event.clientX - bounds.left, y: event.clientY - bounds.top,
      left: bounds.left - offset.x, top: bounds.top - offset.y, width: bounds.width, height: bounds.height };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }

  function moveDrag(event: PointerEvent<HTMLSpanElement>) {
    const state = drag.current;
    if (!state || state.id !== event.pointerId) return;
    const edge = 8;
    const left = Math.max(edge, Math.min(event.clientX - state.x, window.innerWidth - state.width - edge));
    const top = Math.max(edge, Math.min(event.clientY - state.y, window.innerHeight - state.height - edge));
    setOffset({ x: left - state.left, y: top - state.top });
  }

  function stopDrag() {
    drag.current = null;
    setDragging(false);
  }

  useEffect(() => {
    const updateVisibility = () => setDocumentHidden(document.visibilityState === "hidden");
    updateVisibility();
    document.addEventListener("visibilitychange", updateVisibility);
    return () => document.removeEventListener("visibilitychange", updateVisibility);
  }, []);

  useEffect(() => {
    if (lastRevision.current !== toast.revision) {
      remainingMs.current = toast.duration;
      lastRevision.current = toast.revision;
    }
    if (toast.persistent || toast.variant === "loading" || paused || closing) return;
    startedAt.current = Date.now();
    const timeout = window.setTimeout(() => setClosing(true), remainingMs.current);
    return () => {
      window.clearTimeout(timeout);
      remainingMs.current = Math.max(0, remainingMs.current - (Date.now() - startedAt.current));
    };
  }, [closing, paused, toast.duration, toast.persistent, toast.revision, toast.variant]);

  useEffect(() => {
    if (!closing) return;
    const timeout = window.setTimeout(() => onDismiss(toast.id), TOAST_EXIT_DURATION_MS);
    return () => window.clearTimeout(timeout);
  }, [closing, onDismiss, toast.id]);

  function resumeAfterFocus(event: FocusEvent<HTMLLIElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
  }

  const Icon = toast.variant === "loading"
    ? LoaderCircle
    : toast.variant === "error" || toast.variant === "warning"
      ? AlertTriangle
      : toast.variant === "success" ? CheckCircle2 : Info;
  const isUrgent = toast.variant === "error";

  return (
    <li
      ref={card}
      style={{ translate: `${offset.x}px ${offset.y}px` }}
      className={`toast-notice toast-notice--${toast.variant}${closing ? " is-closing" : ""}`}
      role={isUrgent ? "alert" : "status"}
      aria-live={isUrgent ? "assertive" : "polite"}
      aria-atomic="true"
      aria-busy={toast.variant === "loading" || undefined}
      onPointerEnter={() => setPointerInside(true)}
      onPointerLeave={() => setPointerInside(false)}
      onFocus={() => setFocused(true)}
      onBlur={resumeAfterFocus}
    >
      <span className={`toast-notice__grip${dragging ? " is-dragging" : ""}`} aria-hidden="true"
        onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={stopDrag}
        onPointerCancel={stopDrag} onLostPointerCapture={stopDrag}>
        <Icon className={`toast-notice__icon${toast.variant === "loading" ? " is-spinning" : ""}`} size={18} />
        <GripVertical size={13} />
      </span>
      <div className="toast-notice__body">
        <strong className="toast-notice__title">{toast.title}</strong>
        <p className="toast-notice__message">{toast.message}</p>
        {toast.action && (
          <button
            className="toast-notice__action"
            type="button"
            onClick={() => {
              toast.action?.onClick();
              if (toast.action?.dismissOnClick !== false) setClosing(true);
            }}
          >
            {toast.action.label}
          </button>
        )}
      </div>
      {toast.dismissible && (
        <button
          className="toast-notice__close"
          type="button"
          aria-label="Dismiss notification"
          onClick={() => setClosing(true)}
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [queueState, setQueueState] = useState<ToastQueueState>({ visible: [], queue: [] });
  const [toastHost, setToastHost] = useState<HTMLElement | null>(null);
  const queueRef = useRef(queueState);
  const nextId = useRef(0);

  const commit = useCallback((update: (current: ToastQueueState) => ToastQueueState) => {
    const next = update(queueRef.current);
    queueRef.current = next;
    setQueueState(next);
  }, []);

  const notifyToast = useCallback((input: ToastInput) => {
    const title = normalizedTitle(input.title, input.variant);
    const message = safeMessage(input.message, input.variant);
    const dedupeKey = identityFor(input.variant, title, message, input.eventId);
    const existing = [...queueRef.current.visible, ...queueRef.current.queue]
      .find((toast) => toast.dedupeKey === dedupeKey);
    const id = existing?.id ?? `pg-toast-${++nextId.current}`;
    const incoming = makeNotification(input, id, existing?.revision ?? 0);
    commit((current) => enqueueToast(current, incoming, MAX_VISIBLE_TOASTS));
    return id;
  }, [commit]);

  const notifyLoading = useCallback((title: string, message: string, options?: ToastOptions) =>
    notifyToast({ ...options, variant: "loading", title, message, persistent: true }), [notifyToast]);
  const notifySuccess = useCallback((message: string, eventId?: string) =>
    notifyToast({ variant: "success", message, eventId }), [notifyToast]);
  const notifyError = useCallback((message: string, eventId?: string) =>
    notifyToast({ variant: "error", message, eventId }), [notifyToast]);
  const notifyWarning = useCallback((message: string, eventId?: string) =>
    notifyToast({ variant: "warning", message, eventId }), [notifyToast]);
  const notifyInfo = useCallback((message: string, eventId?: string) =>
    notifyToast({ variant: "info", message, eventId }), [notifyToast]);

  const updateToast = useCallback((id: string, update: ToastUpdate) => {
    const currentToast = [...queueRef.current.visible, ...queueRef.current.queue]
      .find((toast) => toast.id === id);
    if (!currentToast) return;
    const variant = update.variant ?? currentToast.variant;
    const title = normalizedTitle(update.title ?? currentToast.title, variant);
    const message = safeMessage(update.message ?? currentToast.message, variant);
    const duration = update.duration
      ?? (update.variant ? TOAST_DURATION_MS[variant] : currentToast.duration);
    const incoming: ToastNotification = {
      ...currentToast,
      dedupeKey: identityFor(variant, title, message, update.eventId),
      revision: currentToast.revision + 1,
      variant,
      title,
      message,
      duration,
      persistent: update.persistent ?? (update.variant ? variant === "loading" || duration === 0 : currentToast.persistent),
      dismissible: update.dismissible ?? currentToast.dismissible,
      action: update.action === null ? undefined : update.action ?? currentToast.action,
    };
    commit((state) => updateQueuedToast(state, id, incoming));
  }, [commit]);

  const dismiss = useCallback((id: string) => {
    commit((current) => dismissQueuedToast(current, id, MAX_VISIBLE_TOASTS));
  }, [commit]);
  const dismissAll = useCallback(() => {
    commit(() => ({ visible: [], queue: [] }));
  }, [commit]);

  const contextValue = {
    setToastHost,
    notifyToast,
    notifyLoading,
    updateToast,
    dismiss,
    dismissAll,
    notifySuccess,
    notifyError,
    notifyWarning,
    notifyInfo,
  };

  const notifications = (
    <ol className="toast-viewport" aria-label="Notifications" aria-live="off">
      {queueState.visible.map((toast) => <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />)}
    </ol>
  );

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      {toastHost ? createPortal(notifications, toastHost) : notifications}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within ToastProvider.");
  return context;
}

/** Report a page or action outcome without repeating it on every render. */
export function useToastOutcome({ error, success, info }: { error?: string; success?: string; info?: string }) {
  const { notifyError, notifySuccess, notifyInfo } = useToast();
  useEffect(() => {
    if (error) notifyError(error);
    else if (success) notifySuccess(success);
    else if (info) notifyInfo(info);
  }, [error, success, info, notifyError, notifySuccess, notifyInfo]);
}
