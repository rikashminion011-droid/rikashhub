// Runs inside the app before each My Hub page. It only joins the page to the phone; the page itself comes from the website.
(() => {
  if (window.top !== window || window.__hubBack) return;
  const hub = () => window.Capacitor?.Plugins?.Hub;

  // The phone's Back button closes an open pop-up or menu before it leaves the page.
  window.__hubBack = () => {
    const open = [...document.querySelectorAll("[data-open]")].some((e) => /^(dialog|alertdialog|menu|listbox)$/.test(e.getAttribute("role") ?? ""));
    if (!open) return false;
    const target = document.activeElement ?? document.body;
    target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true, cancelable: true }));
    return true;
  };

  // Files the page makes itself have a "blob:" address, which only the page can read.
  const isMade = (a) => a.hasAttribute("download") && a.href.startsWith("blob:");
  async function saveMade(a) {
    const name = a.download || "My Hub file";
    const blob = await (await fetch(a.href)).blob();
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    await hub().saveFile({ name, mime: blob.type.split(";")[0] || "application/octet-stream", data });
  }
  const save = (a) => void saveMade(a).catch((error) => console.error("[app] could not save the file", error));
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (isMade(this)) save(this);
    else click.call(this);
  };
  addEventListener(
    "click",
    (event) => {
      const a = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!a) return;
      if (isMade(a)) {
        event.preventDefault();
        save(a);
      } else if (a.target === "_blank" && a.origin === location.origin && !a.hasAttribute("download")) {
        // The website opens these in a second tab to keep unsaved rows. The app has one page at a time, so it asks.
        if (!confirm("Open this page? Anything you have not saved on this page will be lost.")) {
          event.preventDefault();
          event.stopPropagation();
        }
      }
    },
    true,
  );

  // The bars at the top and bottom of the phone take the page's colour, in light and dark.
  let last = "";
  function paintBars() {
    if (!document.body) return;
    const color = getComputedStyle(document.body).backgroundColor;
    // Any colour format becomes red, green and blue by drawing one dot of it.
    const dot = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (!dot || color === last) return;
    dot.fillStyle = "#fff";
    dot.fillRect(0, 0, 1, 1);
    dot.fillStyle = color;
    dot.fillRect(0, 0, 1, 1);
    const [red, green, blue] = dot.getImageData(0, 0, 1, 1).data;
    last = color;
    void hub()?.setBars({ red, green, blue }).catch(() => {});
  }
  addEventListener("DOMContentLoaded", () => {
    paintBars();
    new MutationObserver(paintBars).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
  });
  addEventListener("load", paintBars);
  document.addEventListener("visibilitychange", () => {
    last = "";
    paintBars();
  });
})();
