if (
  ["http://127.0.0.1:5174", "http://localhost:5174"].includes(
    location.origin
  ) &&
  window === window.top
) {
  const script = document.createElement("script");
  script.src = chrome.runtime.getURL("provider.js");
  script.onload = () => script.remove();
  (document.head || document.documentElement).appendChild(script);
  const inflight = new Set<string>();
  window.addEventListener("message", (event) => {
    const m = event.data;
    if (
      event.source !== window ||
      event.origin !== location.origin ||
      m?.channel !== "bunny-dapp-request" ||
      typeof m.id !== "string" ||
      m.id.length > 64 ||
      typeof m.method !== "string" ||
      JSON.stringify(m).length > 4000 ||
      inflight.has(m.id) ||
      inflight.size >= 8
    )
      return;
    inflight.add(m.id);
    const respond = (response: Record<string, unknown>) => {
      inflight.delete(m.id);
      window.postMessage(
        { channel: "bunny-dapp-response", id: m.id, ...response },
        location.origin
      );
    };
    try {
      chrome.runtime.sendMessage(
        { channel: "bunny-dapp", method: m.method, params: m.params || {} },
        (response) => {
          try {
            const error = chrome.runtime.lastError;
            respond(
              error
                ? {
                    ok: false,
                    error:
                      "Bunny Wallet vừa được cập nhật. Tải lại trang Bank rồi kết nối lại.",
                  }
                : response || {
                    ok: false,
                    error: "Bunny background unavailable",
                  }
            );
          } catch {
            respond({
              ok: false,
              error: "Reload BunnyWalletUI và tải lại trang Bank.",
            });
          }
        }
      );
    } catch {
      respond({
        ok: false,
        error:
          "Bunny Wallet vừa được reload. Tải lại trang Bank rồi kết nối lại.",
      });
    }
  });
}
