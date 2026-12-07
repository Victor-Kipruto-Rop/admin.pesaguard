export interface ToastQueueItem {
  id: string;
  dedupeKey: string;
  revision: number;
  variant: "success" | "error" | "warning" | "info" | "loading";
  title: string;
  message: string;
  duration: number;
  persistent: boolean;
  dismissible: boolean;
  action?: {
    label: string;
    onClick: () => void;
    dismissOnClick?: boolean;
  };
}

export interface ToastQueueState {
  visible: ToastQueueItem[];
  queue: ToastQueueItem[];
}

export function enqueueToast(state: ToastQueueState, incoming: ToastQueueItem, maxVisible: number): ToastQueueState;
export function updateToast(state: ToastQueueState, id: string, incoming: ToastQueueItem): ToastQueueState;
export function dismissToast(state: ToastQueueState, id: string, maxVisible: number): ToastQueueState;
