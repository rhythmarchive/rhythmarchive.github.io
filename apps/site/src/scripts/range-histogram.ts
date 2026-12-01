import { pageSignal } from "./page-lifecycle";
import { histogramBins, type RangeHistogram } from "../lib/range-histogram";
import { formatRangeValue } from "../lib/numeric-range";
import { reconcileList } from "./motion";

export function updateRangeHistogram(control: HTMLElement, data: RangeHistogram): void {
  const histogram = control.querySelector<HTMLElement>("[data-range-histogram]");
  const layer = histogram?.querySelector<HTMLElement>("[data-histogram-bars]");
  if (!histogram || !layer) return;
  const peak = Math.max(...data.counts, 1);
  histogram.dataset.updated = "true";
  const bars = histogramBins(data).map(({ count, low, high, left, right }, index) => {
    const bar = document.createElement("span");
    Object.assign(bar.dataset, { index: String(index), count: String(count), low: String(low), high: String(high), right: String(right) });
    bar.style.cssText = `--l:${left}%;--w:${right - left}%;--h:${Math.max(count / peak, count > 0 ? .08 : 0)}`;
    return bar;
  });
  reconcileList(layer, bars, (bar) => bar.dataset.index, true);
  const tip = histogram.querySelector<HTMLElement>(".range-histogram-tip");
  if (tip) delete tip.dataset.visible;
  histogram.dispatchEvent(new Event("histogramchange"));
}

// Tap a bar to pick that bucket, drag across bars to pick a span, tap the only
// selected bar again to clear. Values are written to the existing range sliders
// and announced with their own input event, so each gallery keeps one filter path.
export function enhanceRangeHistograms(root: HTMLElement): void {
  const signal = pageSignal();
  for (const histogram of root.querySelectorAll<HTMLElement>("[data-range-histogram]")) {
    const control = histogram.closest<HTMLElement>(".filter-range-control");
    const [minSlider, maxSlider] = control ? [...control.querySelectorAll<HTMLInputElement>('input[type="range"]')] : [];
    if (!control || !minSlider || !maxSlider) continue;
    const min = Number(control.dataset.rangeMin), max = Number(control.dataset.rangeMax);
    let bars: HTMLElement[] = [];
    const readAxis = () => {
      bars = [...histogram.querySelectorAll<HTMLElement>("[data-index]:not([data-motion-ghost])")];
    };
    const tip = document.createElement("span");
    tip.className = "range-histogram-tip";
    histogram.append(tip);
    const low = (index: number) => Number(bars[index]?.dataset.low ?? min);
    const high = (index: number) => Number(bars[index]?.dataset.high ?? max);
    const format = (value: number) => formatRangeValue(value, Number(control.dataset.rangeDecimals ?? 0));
    const bucketAt = (clientX: number) => {
      const rect = histogram.getBoundingClientRect();
      const position = (clientX - rect.left) / rect.width * 100;
      const index = bars.findIndex((bar) => position < Number(bar.dataset.right));
      return index < 0 ? bars.length - 1 : index;
    };
    const showTip = (from: number, to: number) => {
      const count = bars.filter((bar) => Number(bar.dataset.index) >= from && Number(bar.dataset.index) <= to).reduce((total, bar) => total + Number(bar.dataset.count), 0);
      tip.textContent = `${format(low(from))}–${format(high(to))}${from === to ? ` · ${count} 项` : ""}`;
      // Keep the whole label inside the (often narrow, scroll-clipped) filter column.
      const width = histogram.clientWidth, half = tip.offsetWidth / 2;
      const center = ((low(from) + high(to)) / 2 - min) / (max - min);
      tip.style.setProperty("--x", `${Math.min(width - half, Math.max(half, center * width))}px`);
      tip.dataset.visible = "true";
    };
    const sync = () => {
      readAxis();
      const lo = Number(minSlider.value), hi = Number(maxSlider.value);
      const filtered = lo > min || hi < max;
      histogram.toggleAttribute("data-filtered", filtered);
      for (const bar of bars) {
        const index = Number(bar.dataset.index);
        bar.toggleAttribute("data-active", !filtered || (high(index) >= lo && low(index) <= hi));
      }
    };
    const apply = (from: number, to: number) => {
      minSlider.value = String(low(Math.min(from, to)));
      maxSlider.value = String(high(Math.max(from, to)));
      maxSlider.dispatchEvent(new Event("input", { bubbles: true }));
      sync();
    };
    let anchor: number | undefined, moved = false, wasOnly = false;
    histogram.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !bars.length) return;
      anchor = bucketAt(event.clientX);
      moved = false;
      wasOnly = Number(minSlider.value) === low(anchor) && Number(maxSlider.value) === high(anchor);
      histogram.setPointerCapture(event.pointerId);
      histogram.dataset.dragging = "true";
      showTip(anchor, anchor);
    }, { signal });
    histogram.addEventListener("pointermove", (event) => {
      const bucket = bucketAt(event.clientX);
      if (anchor === undefined) { showTip(bucket, bucket); return; }
      if (bucket !== anchor) moved = true;
      if (!moved) return;
      apply(anchor, bucket);
      showTip(Math.min(anchor, bucket), Math.max(anchor, bucket));
    }, { signal });
    const end = (cancelled: boolean) => {
      if (anchor === undefined) return;
      if (!cancelled && !moved && !wasOnly) apply(anchor, anchor);
      if (!cancelled && !moved && wasOnly) {
        minSlider.value = String(min);
        maxSlider.value = String(max);
        maxSlider.dispatchEvent(new Event("input", { bubbles: true }));
        sync();
      }
      anchor = undefined;
      delete histogram.dataset.dragging;
      maxSlider.dispatchEvent(new Event("change", { bubbles: true }));
    };
    histogram.addEventListener("pointerup", () => end(false), { signal });
    histogram.addEventListener("pointercancel", () => end(true), { signal });
    histogram.addEventListener("pointerleave", () => { if (anchor === undefined) delete tip.dataset.visible; }, { signal });
    histogram.addEventListener("lostpointercapture", () => { end(true); delete tip.dataset.visible; }, { signal });
    // Reset, URL restore and slider/keyboard edits all rewrite the control's range variables.
    histogram.addEventListener("histogramchange", sync, { signal });
    const observer = new MutationObserver(sync);
    observer.observe(control, { attributes: true, attributeFilter: ["style", "data-range-min", "data-range-max"] });
    signal.addEventListener("abort", () => observer.disconnect(), { once: true });
    sync();
  }
}
