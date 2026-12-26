import { dominantTone, palette } from "../lib/palette";
import { pageSignal } from "./page-lifecycle";
import { abortScope } from "../lib/abort";

const tones = new WeakMap<HTMLImageElement, { src: string; tone: number }>();

async function analyze(image: HTMLImageElement, signal: AbortSignal) {
  const src = image.currentSrc;
  const cached = tones.get(image);
  if (cached?.src === src) return cached.tone;
  // Only the exact preview that is already on screen. No original or gallery request.
  const response = await fetch(src, { cache: "force-cache", mode: "cors", credentials: "omit", signal });
  if (!response.ok) return;
  const bitmap = await createImageBitmap(await response.blob(), { resizeWidth: 24, resizeHeight: 24 });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 24;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(bitmap, 0, 0, 24, 24);
    const tone = dominantTone(ctx.getImageData(0, 0, 24, 24).data);
    if (tone !== undefined) tones.set(image, { src, tone });
    return tone;
  } finally { bitmap.close(); }
}

export async function groupByColor(dialog: HTMLDialogElement) {
  const status = dialog.querySelector<HTMLElement>("[data-color-status]")!;
  const buttons = dialog.querySelector<HTMLElement>("[data-color-filters]")!;
  const results = dialog.querySelector<HTMLElement>("[data-color-results]")!;
  const controller = new AbortController();
  const page = pageSignal();
  const { signal, dispose } = abortScope([page, controller.signal], 12_000);
  dialog.addEventListener("close", () => {
    controller.abort();
  }, { once: true });
  const images = [...document.querySelectorAll<HTMLImageElement>("[data-search-results] .resource-card-media img")]
    .filter(img => img.currentSrc && img.complete && img.naturalWidth && img.isConnected && img.getClientRects().length).slice(-36);
  const matches: { link: HTMLAnchorElement; tone: number; index: number }[] = [];
  try {
    let cursor = 0;
    await Promise.all(Array.from({ length: 3 }, async () => {
      while (!signal.aborted && cursor < images.length) {
        const index = cursor++;
        const image = images[index]!;
        const parent = image.closest<HTMLAnchorElement>(".resource-card-link");
        if (!parent) continue;
        const tone = await analyze(image, signal).catch(() => undefined);
        if (tone === undefined || signal.aborted) continue;
        const link = document.createElement("a");
        link.href = parent.href;
        const id = parent.closest<HTMLElement>("[data-resource-card]")?.dataset.resourceId;
        if (id) link.dataset.resourceId = id;
        const preview = new Image();
        preview.alt = "";
        preview.src = image.currentSrc;
        link.append(preview, parent.querySelector("h3")?.textContent ?? image.alt);
        matches.push({ link, tone, index });
      }
    }));
  } finally { dispose(); }
  if (controller.signal.aborted || page.aborted || !dialog.open || !dialog.isConnected) return;
  matches.sort((a, b) => a.index - b.index);
  if (!matches.length) {
    status.textContent = images.length ? "暂时无法读取预览图的颜色，请稍后再试。" : "还没有加载好的预览图。";
    return;
  }
  const show = (tone: number) => {
    for (const button of buttons.querySelectorAll("button")) button.ariaPressed = String(Number(button.value) === tone);
    const visible = matches.filter(item => tone < 0 || item.tone === tone);
    status.textContent = `显示 ${visible.length} 张，已分析 ${matches.length} / ${images.length} 张`;
    results.replaceChildren(...visible.map(item => item.link));
  };
  for (let index = -1; index < palette.length; index++) {
    if (index >= 0 && !matches.some(item => item.tone === index)) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.value = String(index);
    button.textContent = palette[index]?.[0] ?? "全部";
    if (index >= 0) button.style.setProperty("--swatch", palette[index]![1]);
    button.addEventListener("click", () => show(index));
    buttons.append(button);
  }
  show(-1);
}
