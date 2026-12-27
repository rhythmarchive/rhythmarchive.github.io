// Keep non-critical URLs inert until the image is visible. Native lazy loading may fetch
// several screens ahead, including images the visitor never scrolls to.
let observer: IntersectionObserver | undefined;
const watched = new Set<HTMLImageElement>();
let cleanupQueued = false;

// The same image handles cached loads, responsive candidates and fallback retries.
// Loading decoration starts only after a real URL is assigned, never offscreen.
export function prepareImage(image: HTMLImageElement): void {
  image.dataset.imageState = "loading";
  if (image.complete && image.src && !image.dataset.viewportSrc && !image.dataset.detailSrc) settleImage(image, image.naturalWidth > 0);
}

// Try a smaller R2 preview when present before fetching its ROS copy.
async function recoverMirror(image: HTMLImageElement, src: string) {
  const smaller = image.dataset.fallbackSrc;
  const next = smaller?.startsWith("https://dl.rhythmarchive.top/objects/") && smaller !== src && image.dataset.fallbackApplied !== "true"
    ? smaller
    : (await import("../lib/site-config")).ROS_BASE_URL + new URL(src).pathname;
  if (!image.isConnected || (image.currentSrc || image.src) !== src) return;
  image.removeAttribute("srcset");
  image.dataset.fallbackApplied = "true";
  image.dataset.imageState = "loading";
  image.src = next;
}

export function settleImage(image: HTMLImageElement, loaded: boolean): void {
  if (image.hasAttribute("data-upscale-src")) return;
  const preview = image.closest?.<HTMLButtonElement>(".detail-preview-trigger");
  if (loaded) {
    if (preview?.dataset.retryLabel) {
      preview.setAttribute("aria-label", preview.dataset.retryLabel);
      delete preview.dataset.retryLabel;
      const hint = preview.querySelector(".detail-preview-hint");
      if (hint) hint.textContent = "点击查看大图";
    }
    if (image.dataset.imageState) image.dataset.imageState = "ready";
    if (image.hasAttribute("data-detail-image") && image.dataset.fallbackApplied === "true") {
      const trigger = image.closest<HTMLElement>("[data-lightbox-open]");
      if (trigger) {
        trigger.dataset.lightboxPreviewUrl = image.currentSrc || image.src;
        trigger.dataset.lightboxPreviewWidth = String(image.naturalWidth);
        trigger.dataset.lightboxPreviewHeight = String(image.naturalHeight);
        trigger.setAttribute("aria-label", `${trigger.dataset.lightboxPreviewAlt ?? image.alt} 点击查看大图（预览）`);
      }
    }
    return;
  }
  const src=image.currentSrc||image.src;
  if(src?.startsWith('https://dl.rhythmarchive.top/objects/')){void recoverMirror(image,src);return;}
  const fallback = image.dataset.fallbackSrc;
  if (fallback && image.dataset.fallbackApplied !== "true") {
    image.dataset.fallbackApplied = "true";
    image.removeAttribute("srcset");
    image.dataset.imageState = "loading";
    image.src = fallback;
    const trigger = image.closest<HTMLElement>("[data-lightbox-open]");
    if (trigger) {
      trigger.dataset.lightboxPreviewUrl = fallback;
      trigger.setAttribute("aria-label", `${trigger.dataset.lightboxPreviewAlt ?? image.alt} 点击查看大图（预览）`);
      if (image.dataset.fallbackWidth) trigger.dataset.lightboxPreviewWidth = image.dataset.fallbackWidth;
      if (image.dataset.fallbackHeight) trigger.dataset.lightboxPreviewHeight = image.dataset.fallbackHeight;
    }
  } else if (image.dataset.imageState) {
    image.dataset.imageState = "error";
    if (preview?.dataset.lightboxPreviewUrl && image.ownerDocument?.baseURI) {
      const target = new URL(preview.dataset.lightboxPreviewUrl, image.ownerDocument.baseURI);
      const failed = new URL(src, image.ownerDocument.baseURI);
      if (target.href === failed.href || target.pathname.startsWith("/objects/") && target.pathname === failed.pathname) {
        preview.dataset.retryLabel ??= preview.dataset.previewAction ?? preview.getAttribute("aria-label") ?? "点击查看大图";
        preview.setAttribute("aria-label", (preview.dataset.lightboxPreviewAlt ?? image.alt) + " 重试预览");
        const hint = preview.querySelector(".detail-preview-hint");
        if (hint) hint.textContent = "重试预览";
      }
    }
  }
}

export function loadImage(image: HTMLImageElement): void {
  const src = image.dataset.viewportSrc;
  if (!src) return;
  const srcset = image.dataset.viewportSrcset;
  prepareImage(image);
  // Configure responsive candidates before src to avoid an intermediate fetch.
  if (srcset) image.srcset = srcset;
  image.src = src;
  delete image.dataset.viewportSrc;
  delete image.dataset.viewportSrcset;
}

export function observeImage(image: HTMLImageElement): void {
  if (!image.dataset.viewportSrc) return;
  if (typeof IntersectionObserver === "undefined") {
    loadImage(image);
    return;
  }
  observer ??= new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const target = entry.target as HTMLImageElement;
      if (!target.isConnected) {
        observer!.unobserve(target);
        watched.delete(target);
        continue;
      }
      if (!entry.isIntersecting) continue;
      if (target.closest('[hidden], [data-gallery-root][aria-busy="true"], [data-browse-gallery-root][aria-busy="true"]')) continue;
      loadImage(target);
      observer!.unobserve(target);
      watched.delete(target);
    }
  });
  // A retained SSR node may have intersected while its gallery was busy. A
  // fresh observation after initialization lets it load without scrolling.
  if (watched.has(image)) observer.unobserve(image);
  observer.observe(image);
  watched.add(image);
  // Renderers register images before inserting them. Clean replaced nodes once
  // the synchronous render has finished, without retaining old search results.
  if (!cleanupQueued) {
    cleanupQueued = true;
    queueMicrotask(() => {
      cleanupQueued = false;
      for (const target of watched) {
        if (target.isConnected) continue;
        observer!.unobserve(target);
        watched.delete(target);
      }
    });
  }
}

export function observeImages(scope: ParentNode): void {
  // A parser-discovered image may already have failed before listeners attach.
  for (const image of scope.querySelectorAll<HTMLImageElement>("img[data-card-eager]:not([data-image-state])")) prepareImage(image);
  for (const image of scope.querySelectorAll<HTMLImageElement>("img[data-viewport-src]")) observeImage(image);
  for (const image of scope.querySelectorAll<HTMLImageElement>("img[data-detail-image]:not([data-detail-src])")) prepareImage(image);
}

export function resetImageObserver(): void {
  observer?.disconnect();
  watched.clear();
}

export function loadSelectedDetailImages(scope: ParentNode): void {
  for (const image of scope.querySelectorAll<HTMLImageElement>("img[data-detail-src]")) {
    if (image.closest("[hidden]")) continue;
    prepareImage(image);
    if (image.dataset.detailSrcset) image.srcset = image.dataset.detailSrcset;
    image.src = image.dataset.detailSrc!;
    delete image.dataset.detailSrc;
    delete image.dataset.detailSrcset;
  }
}
