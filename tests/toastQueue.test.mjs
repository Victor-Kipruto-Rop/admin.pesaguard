import assert from "node:assert/strict";
import test from "node:test";
import { dismissToast, enqueueToast, updateToast } from "../src/toastQueue.mjs";

function toast(id, dedupeKey = `event:${id}`, overrides = {}) {
  return {
    id: String(id),
    dedupeKey,
    revision: 0,
    variant: "info",
    title: "Information",
    message: `Notification ${id}`,
    duration: 5000,
    persistent: false,
    dismissible: true,
    ...overrides,
  };
}

const emptyState = () => ({ visible: [], queue: [] });

test("duplicate event IDs update a visible toast and reset its revision", () => {
  const first = toast(1, "event:payment-1");
  const previous = enqueueToast(emptyState(), first, 3);
  const updated = enqueueToast(previous, toast(2, "event:payment-1", {
    variant: "success",
    message: "Payment completed",
  }), 3);

  assert.deepEqual(updated.visible, [{
    ...first,
    variant: "success",
    message: "Payment completed",
    revision: 1,
  }]);
  assert.equal(updated.queue.length, 0);
});

test("new notifications stack newest first and queue beyond the visible limit", () => {
  const first = enqueueToast(emptyState(), toast(1), 2);
  const second = enqueueToast(first, toast(2), 2);
  const third = enqueueToast(second, toast(3), 2);

  assert.deepEqual(second.visible.map((item) => item.id), ["2", "1"]);
  assert.deepEqual(third.visible.map((item) => item.id), ["2", "1"]);
  assert.deepEqual(third.queue.map((item) => item.id), ["3"]);
});

test("dismissing a visible toast promotes the oldest queued notification", () => {
  const state = {
    visible: [toast(2), toast(1)],
    queue: [toast(3), toast(4)],
  };
  const next = dismissToast(state, "1", 2);

  assert.deepEqual(next.visible.map((item) => item.id), ["3", "2"]);
  assert.deepEqual(next.queue.map((item) => item.id), ["4"]);
});

test("loading notifications update in place without losing their identity", () => {
  const loading = toast(1, "event:report-1", {
    variant: "loading",
    title: "Generating report",
    message: "Preparing data",
    persistent: true,
    duration: 0,
  });
  const state = enqueueToast(emptyState(), loading, 3);
  const success = { ...loading, variant: "success", title: "Report ready", message: "Download is ready", persistent: false, duration: 4000, revision: 1 };

  assert.deepEqual(updateToast(state, loading.id, success).visible, [success]);
});
