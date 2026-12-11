import { useSyncExternalStore } from "react";

const CHANGED = "test:location";
/** What the hook reports; like Next's, it can trail `window.location`. */
let current = window.location.search;

for (const method of ["pushState", "replaceState"] as const) {
  const original = window.history[method].bind(window.history);
  window.history[method] = (...args) => {
    original(...args);
    current = window.location.search;
    window.dispatchEvent(new Event(CHANGED));
  };
}

function subscribe(notify: () => void) {
  window.addEventListener(CHANGED, notify);
  return () => window.removeEventListener(CHANGED, notify);
}

/** Stands in for `next/navigation`: like Next's router, it follows `window.history` calls. */
export function useSearchParams() {
  const search = useSyncExternalStore(subscribe, () => current);
  return new URLSearchParams(search);
}
