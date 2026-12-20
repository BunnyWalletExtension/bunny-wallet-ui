const event = "bunny:positions";

export function positionsChanged() {
  window.dispatchEvent(new Event(event));
  // No position or wallet details leave the tab. Polling remains the fallback.
  try {
    const channel = new BroadcastChannel(event);
    channel.postMessage("refresh");
    channel.close();
  } catch {}
}

export function watchPositions(refresh: () => void) {
  const onVisible = () => {
    if (document.visibilityState === "visible") refresh();
  };
  window.addEventListener(event, refresh);
  document.addEventListener("visibilitychange", onVisible);
  let channel: BroadcastChannel | undefined;
  try {
    channel = new BroadcastChannel(event);
    channel.onmessage = refresh;
  } catch {}
  return () => {
    window.removeEventListener(event, refresh);
    document.removeEventListener("visibilitychange", onVisible);
    channel?.close();
  };
}
