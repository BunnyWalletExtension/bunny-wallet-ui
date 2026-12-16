// Some extensions annotate the server HTML before React checks it in development.
// Normalize only their known markers, including those on Next's hidden divs.
if (process.env.NODE_ENV === "development") {
  function clearExtensionMarkers() {
    document.querySelectorAll('div[bis_skin_checked="1"]').forEach(node => node.removeAttribute("bis_skin_checked"));
  }

  clearExtensionMarkers();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", clearExtensionMarkers, { once: true });
  }
}
