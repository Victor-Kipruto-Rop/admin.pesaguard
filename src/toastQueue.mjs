function locateToast(state, id) {
  const visibleIndex = state.visible.findIndex((toast) => toast.id === id);
  if (visibleIndex >= 0) return { list: "visible", index: visibleIndex };
  const queueIndex = state.queue.findIndex((toast) => toast.id === id);
  return queueIndex >= 0 ? { list: "queue", index: queueIndex } : null;
}

export function enqueueToast(state, incoming, maxVisible) {
  const existing = [...state.visible, ...state.queue].find(
    (toast) => toast.dedupeKey === incoming.dedupeKey,
  );
  if (existing) {
    const updated = { ...incoming, id: existing.id, revision: existing.revision + 1 };
    const location = locateToast(state, existing.id);
    if (!location) return state;
    const list = [...state[location.list]];
    list[location.index] = updated;
    return { ...state, [location.list]: list };
  }
  if (state.visible.length < maxVisible) {
    return { ...state, visible: [incoming, ...state.visible] };
  }
  return { ...state, queue: [...state.queue, incoming] };
}

export function updateToast(state, id, incoming) {
  const location = locateToast(state, id);
  if (!location) return state;
  const duplicates = new Set(
    [...state.visible, ...state.queue]
      .filter((toast) => toast.id !== id && toast.dedupeKey === incoming.dedupeKey)
      .map((toast) => toast.id),
  );
  const visible = state.visible.filter((toast) => !duplicates.has(toast.id));
  const queue = state.queue.filter((toast) => !duplicates.has(toast.id));
  const updatedLocation = locateToast({ visible, queue }, id);
  if (!updatedLocation) return { visible, queue };
  const list = [...(updatedLocation.list === "visible" ? visible : queue)];
  list[updatedLocation.index] = incoming;
  return updatedLocation.list === "visible" ? { visible: list, queue } : { visible, queue: list };
}

export function dismissToast(state, id, maxVisible) {
  const queued = state.queue.some((toast) => toast.id === id);
  if (queued) return { ...state, queue: state.queue.filter((toast) => toast.id !== id) };
  const visible = state.visible.filter((toast) => toast.id !== id);
  if (visible.length === state.visible.length || state.queue.length === 0) return { ...state, visible };
  const [next, ...queue] = state.queue;
  return { visible: [next, ...visible].slice(0, maxVisible), queue };
}
