import { shareImageUrl, clampOffset } from "../lib/image-tools";
import { pageSignal } from "./page-lifecycle";

export function setupImageTools(root: HTMLElement, tabs: HTMLButtonElement[], select: (button: HTMLButtonElement) => void) {
  const tools = root.querySelector<HTMLElement>("[data-image-tools]");
  if (!tools) return;
  const current = () => tabs.find(tab => tab.ariaSelected === "true");
  const steps = tools.querySelectorAll<HTMLButtonElement>("[data-image-step]");
  const count = tools.querySelector<HTMLElement>("[data-image-position]");
  const copy = tools.querySelector<HTMLButtonElement>("[data-image-copy]")!;
  const status = tools.querySelector<HTMLElement>("[data-image-copy-state]")!;
  const mat = tools.querySelector<HTMLSelectElement>("[data-image-mat]");
  const compare = tools.querySelector<HTMLButtonElement>("[data-image-compare]");
  const choose = tools.querySelector<HTMLButtonElement>("[data-image-choose]");
  const downloads = () => root.querySelector<HTMLElement>("[data-download-variant]:not([hidden])");
  // Keep actions beside their subjects, outside the tablists' keyboard navigation.
  const stepGroup = tools.querySelector<HTMLElement>(".image-step");
  if (stepGroup) {
    const heading = root.querySelector("#artwork-switcher-heading");
    if (heading) heading.after(stepGroup);
    else root.querySelector(".detail-version-row")?.append(stepGroup);
  }
  const update = () => {
    const index = tabs.findIndex(tab => tab.ariaSelected === "true");
    if (count) count.textContent = `${index + 1} / ${tabs.length}`;
    for (const button of steps) button.disabled = !tabs[index + Number(button.dataset.imageStep)];
    const panel = downloads();
    if (choose) panel?.querySelector(".download-panel-heading")?.append(choose);
    if (compare) {
      compare.hidden = !panel?.querySelector('[data-download-kind="original"]') || !panel.querySelector('[data-download-kind="upscaled"]');
      const sources = root.querySelector("[data-variant-panel]:not([hidden]) .detail-source-tabs");
      if (sources) sources.after(compare);
      else tools.prepend(compare);
    }
    status.replaceChildren();
  };
  update();
  tools.hidden = false;
  root.addEventListener("rhythm-variant-change", update);
  for (const step of steps) step.addEventListener("click", () => {
    const target = tabs[tabs.findIndex(tab => tab === current()) + Number(step.dataset.imageStep)];
    if (target) select(target);
    if (step.disabled) [...steps].find(button => !button.disabled)?.focus({ preventScroll: true });
  });
  mat?.addEventListener("change", () => { root.dataset.mat = mat.value; });
  copy.addEventListener("click", async () => {
    const id = current()?.dataset.variantSelect;
    const url = shareImageUrl(location.href, id);
    try {
      await navigator.clipboard.writeText(url);
      if (current()?.dataset.variantSelect === id) status.textContent = "已复制";
    } catch {
      if (current()?.dataset.variantSelect !== id) return;
      const field = document.createElement("input");
      field.readOnly = true;
      field.value = url;
      field.setAttribute("aria-label", "请手动复制图片链接");
      status.replaceChildren(field);
      field.select();
    }
  });
  for (const button of root.querySelectorAll("[data-dialog-close]")) {
    button.addEventListener("click", () => button.closest("dialog")?.close());
  }
  const signal = pageSignal();
  choose?.addEventListener("click", async () => {
    if (choose.ariaBusy === "true") return;
    choose.ariaBusy = "true";
    try {
      const { openPicker } = await import("./image-picker");
      if (!signal.aborted) openPicker(root, tabs, select);
    } catch { status.textContent = "选图暂时不可用，请重试。"; }
    finally { choose.ariaBusy = null; if (document.activeElement === document.body) choose.focus(); }
  });
  if (compare) setupComparison(root, compare, downloads);
}

function setupComparison(root: HTMLElement, button: HTMLButtonElement, downloads: () => HTMLElement | null) {
  const dialog = root.querySelector<HTMLDialogElement>("[data-compare-dialog]")!;
  const slider = dialog.querySelector<HTMLInputElement>("[data-divider]")!;
  const stage = dialog.querySelector<HTMLElement>("[data-compare-stage]")!;
  const message = dialog.querySelector<HTMLElement>("[data-compare-status]")!;
  const images = [...stage.querySelectorAll("img")];
  const divide = () => {
    stage.style.setProperty("--division", slider.value + "%");
    slider.setAttribute("aria-valuetext", `原图 ${slider.value}%，超分版 ${100 - Number(slider.value)}%`);
  };
  slider.addEventListener("input", divide);
  let generation = 0;
  const reset = () => {
    generation++;
    for (const image of images) image.removeAttribute("src");
    stage.hidden = true;
  };
  dialog.addEventListener("close", reset);
  pageSignal().addEventListener("abort", reset, { once: true });
  button.addEventListener("click", async () => {
    const source = downloads();
    if (!source || dialog.open) return;
    const request = ++generation;
    message.textContent = "正在加载原图和超分版…";
    slider.value = "50";
    slider.disabled = true;
    divide();
    dialog.showModal();
    try {
      await Promise.all(images.map(async (image, i) => {
        const file = source.querySelector<HTMLElement>(i ? '[data-download-kind="upscaled"]' : '[data-download-kind="original"]')!;
        image.src = file.dataset.downloadUrl!;
        try { await image.decode(); }
        catch (error) {
          if (request !== generation || !file.dataset.backupUrl) throw error;
          image.src = file.dataset.backupUrl;
          await image.decode();
        }
      }));
      if (request !== generation || !dialog.open) return;
      const [first, second] = images;
      if (!first || !second || Math.abs(first.naturalWidth / first.naturalHeight - second.naturalWidth / second.naturalHeight) > 0.01) {
        message.textContent = "两张图片比例不同，请分别查看。";
        return;
      }
      message.textContent = `原图 ${first.naturalWidth} × ${first.naturalHeight}　超分版 ${second.naturalWidth} × ${second.naturalHeight}`;
      // Divide the rendered image, excluding any empty space beside it on short screens.
      stage.style.aspectRatio = `${first.naturalWidth} / ${first.naturalHeight}`;
      stage.hidden = false;
      slider.disabled = false;
    } catch {
      if (request === generation) message.textContent = "对比图加载失败，关闭后可以重试。";
    }
  });
}

export function setupZoom(lightbox: HTMLElement, image: HTMLImageElement) {
  const controls = lightbox.querySelector<HTMLElement>("[data-zoom-controls]")!;
  let scale = 1, x = 0, y = 0;
  let drag: { id: number; x: number; y: number } | undefined;
  const buttons = [...controls.querySelectorAll<HTMLButtonElement>("[data-zoom]")];
  const render = () => {
    x = clampOffset(x, image.clientWidth, scale);
    y = clampOffset(y, image.clientHeight, scale);
    image.style.transform = scale === 1 ? "" : `translate(${x}px,${y}px) scale(${scale})`;
    image.classList.toggle("is-zoomed", scale > 1);
    for (const button of buttons) {
      const direction = Number(button.dataset.zoom);
      if (!direction) button.textContent = `${scale * 100}%`;
      button.disabled = direction < 0 && scale === 1 || direction > 0 && scale === 4;
    }
  };
  const reset = () => { drag = undefined; scale = 1; render(); };
  reset();
  for (const button of buttons) button.addEventListener("click", () => {
    const direction = Number(button.dataset.zoom);
    scale = direction ? Math.min(4, Math.max(1, scale + direction * .5)) : 1;
    render();
    if (button.disabled) controls.querySelector<HTMLButtonElement>('[data-zoom="0"]')?.focus();
  });
  // While enlarged, arrows move the viewport. At 100% they navigate the list.
  lightbox.addEventListener("keydown", event => {
    if (scale === 1 || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    switch (event.key) {
      case "ArrowLeft": x += image.clientWidth / 8; break;
      case "ArrowRight": x -= image.clientWidth / 8; break;
      case "ArrowUp": y += image.clientHeight / 8; break;
      case "ArrowDown": y -= image.clientHeight / 8; break;
      default: return;
    }
    event.preventDefault();
    render();
  });
  image.draggable = false;
  image.addEventListener("pointerdown", event => {
    if (scale === 1 || !event.isPrimary || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX - x, y: event.clientY - y };
    image.setPointerCapture(event.pointerId);
  });
  image.addEventListener("pointermove", event => {
    if (!drag || drag.id !== event.pointerId) return;
    x = event.clientX - drag.x;
    y = event.clientY - drag.y;
    render();
  });
  image.addEventListener("lostpointercapture", () => { drag = undefined; });
  window.addEventListener("resize", () => { if (scale !== 1) render(); }, { signal: pageSignal() });
  return { reset, enlarged: () => scale > 1 };
}
