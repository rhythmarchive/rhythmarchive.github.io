import { onPageCleanup, onPageLoad, pageSignal } from "./page-lifecycle";

onPageLoad(() => {
  const root = document.querySelector<HTMLElement>("[data-giscus-shell]");
  if (!root) return;
  const { dataset } = root;
  const button = root.querySelector<HTMLButtonElement>("[data-giscus-retry]")!;
  const container = root.querySelector<HTMLElement>("[data-giscus-container]")!;
  const status = root.querySelector<HTMLElement>("[data-giscus-status]")!;
  const statusPanel = root.querySelector<HTMLElement>("[data-giscus-status-panel]")!;
  const signal = pageSignal();
  let script: HTMLScriptElement | undefined;
  let timeout: number | undefined;
  let frame: HTMLIFrameElement | undefined;
  let loading = false;
  let widget = settings();

  function settings() {
    const preference = document.documentElement.dataset.theme;
    return {
      theme: preference === "dark" || preference === "light" ? preference : "preferred_color_scheme",
      lang: document.documentElement.dataset.uiLanguage === "en" ? "en" : dataset.giscusLang ?? "zh-CN",
    };
  }

  function syncSettings() {
    const next = settings();
    const target = frame?.contentWindow;
    if (loading || !target || (widget.theme === next.theme && widget.lang === next.lang)) return;
    target.postMessage({ giscus: { setConfig: next } }, "https://giscus.app");
    widget = next;
  }

  function fail() {
    window.clearTimeout(timeout);
    loading = false;
    frame = undefined;
    script?.remove();
    container.replaceChildren();
    dataset.giscusState = "error";
    button.removeAttribute("aria-disabled");
    status.textContent = "留言区加载失败。可以重试，或前往 GitHub 讨论区。";
    button.hidden = false;
  }

  const observer = new MutationObserver(() => {
    const next = container.querySelector<HTMLIFrameElement>("iframe.giscus-frame");
    if (!loading || !next || next === frame) return;
    frame = next;
    frame.title = "留言区";
  });
  observer.observe(container, { childList: true, subtree: true });

  // An iframe load also fires on a blocked widget. Wait for the widget to render.
  window.addEventListener("message", (event) => {
    if (!loading || !frame || event.origin !== "https://giscus.app" || event.source !== frame.contentWindow) return;
    if (!(event.data?.giscus?.resizeHeight > 0)) return;
    window.clearTimeout(timeout);
    loading = false;
    dataset.giscusState = "ready";
    status.textContent = "";
    container.inert = false;
    if (document.activeElement === button) container.focus({ preventScroll: true });
    statusPanel.hidden = true;
    syncSettings();
  }, { signal });

  function load() {
    if (loading) return;
    loading = true;
    dataset.giscusState = "loading";
    container.inert = true;
    status.textContent = "正在加载留言区…";
    button.setAttribute("aria-disabled", "true");
    script = document.createElement("script");
    script.src = "https://giscus.app/client.js";
    script.async = true;
    script.crossOrigin = "anonymous";
    widget = settings();
    for (const [key, value] of Object.entries(dataset)) {
      if (!key.startsWith("giscus") || key === "giscusShell" || key === "giscusState" || value === undefined) continue;
      const attribute = key.slice(6).replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
      script.setAttribute(`data${attribute}`, value);
    }
    Object.assign(script.dataset, widget);
    script.addEventListener("error", fail, { once: true, signal });
    timeout = window.setTimeout(fail, 12_000);
    container.append(script);
  }
  button.addEventListener("click", load, { signal });
  load();
  window.addEventListener("rhythm-theme-change", syncSettings, { signal });
  const language = new MutationObserver(syncSettings);
  language.observe(document.documentElement, { attributeFilter: ["data-ui-language"] });
  onPageCleanup(() => {
    observer.disconnect();
    language.disconnect();
    window.clearTimeout(timeout);
  });
});
