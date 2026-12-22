// How many of the app's "done!" pop-ups are open. The full-screen streak celebration waits for them:
// it sits in the page, so a pop-up on top would hide it (and two at once is too much anyway).
let open = 0;
const listeners = new Set<() => void>();

export function popupOpened(): () => void {
  open += 1;
  listeners.forEach((l) => l());
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    open -= 1;
    listeners.forEach((l) => l());
  };
}
export const anyPopupOpen = () => open > 0;
export function subscribeToPopups(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
