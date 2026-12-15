import { storyDetail, storyDetailFile } from "../lib/story-detail";
import { sitePath } from "../lib/url";
import { loadStaticData } from "./static-data";
import { onPageLoad, pageSignal, onPageCleanup } from "./page-lifecycle";
import { setSurfaceVisible } from "./motion";
import { downloadRendition } from "./download";
import type { ArcaeaStoryAtlasType } from "../../../../packages/domain/src/browse.js";

type CompactResource = {
  resourceId: string;
  route: string;
  title: string;
  subtitle?: string;
  thumb?: string;
  preview?: string;
  previewWidth?: number;
  previewHeight?: number;
  role?: string;
  canonicalResourceId?: string;
  download?: string;
  downloadBackup?: string;
  downloadFilename?: string;
  assetPaths: string[];
};
type CompactEntry = {
  id: string;
  pathId: number;
  key: string;
  textKey?: string;
  pathTitle: string;
  sectionLabel: string;
  sectionAct: number;
  subworldId?: string;
  endingLabel?: string;
  visualLabel: string;
  characterIds: number[];
  characterLabels: string[];
  relatedSongs: string[];
  unlockLabel?: string;
  staffRoll: boolean;
  storyType?: string;
  storyData?: string;
  sceneIds: string[];
  resourceIds: string[];
};
type CompactScene = {
  sceneId: string;
  textKey?: string;
  pathId?: number;
  pathTitle: string;
  sectionLabel: string;
  sectionAct: number;
  kind: string;
  displayTitle: string;
  isUnassignedCg?: boolean;
  resourceIds: string[];
};
type ClientPayload = {
  entries: CompactEntry[];
  scenes: CompactScene[];
  resources: Record<string, CompactResource>;
  subworlds: Array<{ id: string; title: string; sectionAct: number; nodeKeys: string[]; continuationKeys: string[] }>;
};
type Camera = { x: number; y: number; scale: number };
type Pointer = { x: number; y: number; startX: number; startY: number };
type Gesture = {
  pointers: Map<number, Pointer>;
  dragging: boolean;
  moved: boolean;
  pinchStart?: { distance: number; scale: number; worldX: number; worldY: number };
};
type StoryTextEntry = ArcaeaStoryAtlasType["text"]["entries"][number];
type StoryLocale = StoryTextEntry["texts"][string];
type StoryTextBlock = StoryLocale["blocks"][number];
type StoryPage = { page: number; blocks: StoryTextBlock[] };
type StorySegment =
  | { kind: "text"; text: string; pageStart: number; pageEnd: number }
  | { kind: "visual"; resource?: CompactResource; assetPath?: string; page: number };

onPageLoad(() => {
  const root = document.querySelector<HTMLElement>("[data-story-atlas-root]");
  if (root) void initialize(root);
});

async function initialize(root: HTMLElement): Promise<void> {
  const signal = pageSignal();
  const payloadNode = root.querySelector<HTMLScriptElement>("[data-story-atlas-client-index]");
  if (!payloadNode?.textContent) return;
  const payload = JSON.parse(payloadNode.textContent) as ClientPayload;
  const panels = [...root.querySelectorAll<HTMLElement>("[data-story-section-panel]")];
  const subworldPanels = [...root.querySelectorAll<HTMLElement>("[data-story-subworld-panel]")];
  const panelsContainer = root.querySelector<HTMLElement>("[data-story-panels]");
  const tabs = [...root.querySelectorAll<HTMLButtonElement>("[data-story-part-tabs] [data-story-section]")];
  const gallery = document.querySelector<HTMLElement>("[data-gallery-root]");
  const search = root.querySelector<HTMLInputElement>("[data-story-search]");
  const searchStatus = root.querySelector<HTMLElement>("[data-story-search-status]");
  const searchResults = root.querySelector<HTMLElement>("[data-story-search-results]");
  const detail = root.querySelector<HTMLElement>("[data-story-detail]");
  const detailContent = root.querySelector<HTMLElement>("[data-story-detail-content]");
  if (panels.length === 0 || !detail || !detailContent) return;

  const detailElement = detail;
  const detailContentElement = detailContent;
  const allViewPanels = [...panels, ...subworldPanels];
  const cameras = new Map<HTMLElement, Camera>();
  const gestures = new Map<HTMLElement, Gesture>();
  let activePanel = panels.find((panel) => !panel.hidden) ?? panels[0]!;
  let activeSubworldId: string | undefined;
  let subworldOriginAct: string | undefined;
  let subworldOriginScrollY: number | undefined;
  let subworldOriginFocus: HTMLElement | undefined;
  let suppressClickUntil = 0;
  let atlasPromise: Promise<ArcaeaStoryAtlasType> | undefined;
  const selectedLocale: Record<string, string> = {};
  let openEntryId: string | undefined;
  let openSceneId: string | undefined;
  let lastFocusedElement: HTMLElement | null = null;
  let modalLockCount = 0;
  let savedScrollY = 0;
  let savedBodyStyles: { position: string; top: string; width: string; overflow: string } | undefined;

  const CAMERA_MIN = 0.34;
  const CAMERA_MAX = 1.8;
  const compactCameraWidth = 900;
  const localScale = (viewport: HTMLElement): number => clamp(viewport.clientWidth / 860, 0.39, 0.78);

  function routeStart(viewport: HTMLElement, path?: HTMLElement): [number, number] | undefined {
    const region = path ?? viewport;
    const nodes = [...region.querySelectorAll<HTMLElement>("[data-story-map-entry]")];
    // Start with the earliest numbered route, with prologues before their numbered chapters.
    const prefixes = (node: HTMLElement): number[] => node.dataset.storyEntryKey?.match(/\d+/gu)?.map(Number) ?? [];
    if (!viewport.hasAttribute("data-story-subworld-viewport")) {
      nodes.sort((a, b) => {
        const [ap, an] = prefixes(a), [bp, bn] = prefixes(b);
        return (ap ?? Infinity) - (bp ?? Infinity) || (an ?? Infinity) - (bn ?? Infinity);
      });
    }
    const first = nodes[0];
    if (!first) return;
    const x = Number(first.dataset.storyX), y = Number(first.dataset.storyY);
    if (viewport.hasAttribute("data-story-subworld-viewport")) {
      const next = nodes[1];
      return next && Math.hypot(Number(next.dataset.storyX) - x, Number(next.dataset.storyY) - y) < 420
        ? [(x + Number(next.dataset.storyX)) / 2, (y + Number(next.dataset.storyY)) / 2]
        : [x, y];
    }
    const available = viewport.clientWidth / localScale(viewport) - 236;
    let endX = x;
    for (const node of nodes.slice(1)) {
      const nx = Number(node.dataset.storyX);
      const ny = Number(node.dataset.storyY);
      if (Math.abs(ny - y) > 96 || nx < x || nx - x > available) break;
      endX = nx;
    }
    return [(x + endX) / 2, y];
  }
  const DRAG_THRESHOLD = 5;
  const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
  const panelViewport = (panel: HTMLElement): HTMLElement | null => panel.querySelector<HTMLElement>("[data-story-map-viewport]");
  const panelWorld = (panel: HTMLElement): HTMLElement | null => panel.querySelector<HTMLElement>("[data-story-map-world]");
  const panelForViewport = (viewport: HTMLElement): HTMLElement | null => viewport.closest<HTMLElement>("[data-story-section-panel], [data-story-subworld-panel]");
  const gestureFor = (viewport: HTMLElement): Gesture => {
    const current = gestures.get(viewport);
    if (current) return current;
    const created: Gesture = { pointers: new Map(), dragging: false, moved: false };
    gestures.set(viewport, created);
    return created;
  };

  function cameraFor(panel: HTMLElement): Camera {
    const current = cameras.get(panel);
    if (current) return current;
    const viewport = panelViewport(panel);
    const world = panelWorld(panel);
    const initial = viewport && world ? initialCamera(viewport, world) : { x: 0, y: 0, scale: 0.78 };
    cameras.set(panel, initial);
    return initial;
  }

  function initialCamera(viewport: HTMLElement, world: HTMLElement): Camera {
    const width = Number(world.dataset.worldWidth ?? viewport.dataset.worldWidth ?? 1600);
    const height = Number(world.dataset.worldHeight ?? viewport.dataset.worldHeight ?? 900);
    const start = viewport.clientWidth < compactCameraWidth ? routeStart(viewport) : undefined;
    const scale = start ? localScale(viewport) : clamp(Number(viewport.dataset.storyInitialScale ?? 0.78), CAMERA_MIN, CAMERA_MAX);
    const focusX = start?.[0] ?? Number(viewport.dataset.storyInitialX ?? width / 2);
    const desktopHeadroom = viewport.clientWidth >= compactCameraWidth && viewport.clientHeight < 660 && !viewport.hasAttribute("data-story-subworld-viewport") ? 56 : 0;
    const focusY = start?.[1] ?? Number(viewport.dataset.storyInitialY ?? height / 2) - desktopHeadroom;
    const camera = {
      x: viewport.clientWidth / 2 - (Number.isFinite(focusX) ? focusX : width / 2) * scale,
      y: viewport.clientHeight / 2 - (Number.isFinite(focusY) ? focusY : height / 2) * scale,
      scale,
    };
    clampCamera(viewport, world, camera);
    return camera;
  }

  function renderCamera(panel: HTMLElement): void {
    const viewport = panelViewport(panel);
    const world = panelWorld(panel);
    if (!viewport || !world) return;
    const camera = cameraFor(panel);
    clampCamera(viewport, world, camera, minimumZoom(viewport, world));
    world.style.transform = "translate3d(" + camera.x + "px," + camera.y + "px,0) scale(" + camera.scale + ")";
    panel.dataset.storyCameraScale = camera.scale.toFixed(3);
  }

  function fitCamera(viewport: HTMLElement, world: HTMLElement): Camera {
    const width = Number(world.dataset.worldWidth ?? viewport.dataset.worldWidth ?? 1600);
    const height = Number(world.dataset.worldHeight ?? viewport.dataset.worldHeight ?? 900);
    const scale = overviewScale(viewport, width, height);
    const camera = { x: (viewport.clientWidth - width * scale) / 2, y: (viewport.clientHeight - height * scale) / 2, scale };
    clampCamera(viewport, world, camera, scale);
    return camera;
  }

  function overviewScale(viewport: HTMLElement, width: number, height: number): number {
    const padding = Math.min(cameraPadding(viewport), Math.min(viewport.clientWidth, viewport.clientHeight) / 4);
    return clamp(Math.min((viewport.clientWidth - padding * 2) / width, (viewport.clientHeight - padding * 2) / height), 0.01, 1.05);
  }

  function minimumZoom(viewport: HTMLElement, world: HTMLElement | null): number {
    if (!world) return CAMERA_MIN;
    const width = Number(world.dataset.worldWidth ?? viewport.dataset.worldWidth ?? 1600);
    const height = Number(world.dataset.worldHeight ?? viewport.dataset.worldHeight ?? 900);
    return Math.min(CAMERA_MIN, overviewScale(viewport, width, height));
  }

  function fitPanel(panel: HTMLElement): void {
    const viewport = panelViewport(panel);
    const world = panelWorld(panel);
    if (!viewport || !world) return;
    cameras.set(panel, fitCamera(viewport, world));
    renderCamera(panel);
  }

  function resetPanel(panel: HTMLElement): void {
    const viewport = panelViewport(panel);
    const world = panelWorld(panel);
    if (!viewport || !world) return;
    cameras.set(panel, initialCamera(viewport, world));
    renderCamera(panel);
  }

  function focusPoint(panel: HTMLElement, x: number, y: number, requestedScale?: number): void {
    const viewport = panelViewport(panel);
    if (!viewport) return;
    const camera = cameraFor(panel);
    const scale = clamp(requestedScale ?? Math.max(camera.scale, 0.92), CAMERA_MIN, CAMERA_MAX);
    camera.scale = scale;
    camera.x = viewport.clientWidth / 2 - x * scale;
    camera.y = viewport.clientHeight / 2 - y * scale;
    renderCamera(panel);
  }

  function zoomAround(panel: HTMLElement, nextScale: number, clientX?: number, clientY?: number): void {
    const viewport = panelViewport(panel);
    if (!viewport) return;
    const camera = cameraFor(panel);
    const rect = viewport.getBoundingClientRect();
    const localX = clientX === undefined ? viewport.clientWidth / 2 : clientX - rect.left;
    const localY = clientY === undefined ? viewport.clientHeight / 2 : clientY - rect.top;
    const worldX = (localX - camera.x) / camera.scale;
    const worldY = (localY - camera.y) / camera.scale;
    camera.scale = clamp(nextScale, minimumZoom(viewport, panelWorld(panel)), CAMERA_MAX);
    camera.x = localX - worldX * camera.scale;
    camera.y = localY - worldY * camera.scale;
    renderCamera(panel);
  }

  function cameraPadding(viewport: HTMLElement): number {
    return Math.max(24, Math.min(96, Math.max(viewport.clientWidth, viewport.clientHeight) * 0.12));
  }

  function clampCamera(viewport: HTMLElement, world: HTMLElement, camera: Camera, minimumScale = CAMERA_MIN): void {
    const width = Number(world.dataset.worldWidth ?? viewport.dataset.worldWidth ?? 1600);
    const height = Number(world.dataset.worldHeight ?? viewport.dataset.worldHeight ?? 900);
    const padding = cameraPadding(viewport);
    camera.scale = clamp(camera.scale, minimumScale, CAMERA_MAX);
    camera.x = clampAxis(camera.x, viewport.clientWidth, width * camera.scale, padding);
    camera.y = clampAxis(camera.y, viewport.clientHeight, height * camera.scale, padding);
  }

  function clampAxis(offset: number, viewportSize: number, scaledWorldSize: number, padding: number): number {
    if (scaledWorldSize <= viewportSize - padding * 2) return (viewportSize - scaledWorldSize) / 2;
    return clamp(offset, viewportSize - padding - scaledWorldSize, padding);
  }

  function activateLazyImages(panel: HTMLElement): void {
    for (const image of panel.querySelectorAll<HTMLImageElement>("img[data-src]")) {
      const source = image.dataset.src;
      if (!source) continue;
      image.src = source;
      delete image.dataset.src;
    }
    for (const image of panel.querySelectorAll<SVGImageElement>("image[data-href]")) {
      const href = image.getAttribute("data-href");
      if (!href || image.hasAttribute("href")) continue;
      image.addEventListener("load", () => image.previousElementSibling?.classList.add("has-texture"), { once: true });
      image.setAttribute("href", href);
    }
  }

  function activateSection(act: string): void {
    if (activeSubworldId) leaveSubworld(false);
    const panel = panels.find((candidate) => candidate.dataset.storySectionPanel === act) ?? panels[0]!;
    activePanel = panel;
    for (const candidate of panels) {
      const active = candidate === panel;
      candidate.hidden = !active;
      candidate.classList.toggle("is-active", active);
      if (active) activateLazyImages(candidate);
    }
    for (const tab of tabs) {
      const active = tab.dataset.storySection === act;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      if (active) {
        const strip = tab.parentElement;
        if (strip) {
          const tabRect = tab.getBoundingClientRect();
          const stripRect = strip.getBoundingClientRect();
          if (tabRect.left < stripRect.left) strip.scrollLeft -= stripRect.left - tabRect.left + 8;
          if (tabRect.right > stripRect.right) strip.scrollLeft += tabRect.right - stripRect.right + 8;
        }
      }
    }
    if (!cameras.has(panel)) resetPanel(panel); else renderCamera(panel);
  }

  for (const viewport of root.querySelectorAll<HTMLElement>("[data-story-map-viewport]")) {
    const panel = panelForViewport(viewport);
    if (!panel) continue;
    const capturePointer = (pointerId: number): void => {
      try { viewport.setPointerCapture(pointerId); } catch { /* synthetic events may not be capturable */ }
    };
    const releasePointer = (pointerId: number): void => {
      try { if (viewport.hasPointerCapture(pointerId)) viewport.releasePointerCapture(pointerId); } catch { /* already released */ }
    };
    viewport.addEventListener("wheel", (event) => {
      if ((!event.ctrlKey && !event.metaKey) || Math.abs(event.deltaY) < 2) return;
      event.preventDefault();
      zoomAround(panel, cameraFor(panel).scale * Math.pow(0.998, event.deltaY), event.clientX, event.clientY);
    }, { passive: false });
    viewport.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      const gesture = gestureFor(viewport);
      if (gesture.pointers.size === 0) suppressClickUntil = 0;
      gesture.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY });
      if (gesture.pointers.size === 1) {
        gesture.dragging = true;
        gesture.moved = false;
      }
      if (gesture.pointers.size === 2 && viewport.dataset.storyEngaged === "true") {
        const [first, second] = [...gesture.pointers.values()];
        if (first && second) {
          const midpoint = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
          const rect = viewport.getBoundingClientRect();
          const camera = cameraFor(panel);
          gesture.pinchStart = {
            distance: Math.hypot(first.x - second.x, first.y - second.y),
            scale: camera.scale,
            worldX: (midpoint.x - rect.left - camera.x) / camera.scale,
            worldY: (midpoint.y - rect.top - camera.y) / camera.scale,
          };
          for (const pointerId of gesture.pointers.keys()) capturePointer(pointerId);
          gesture.dragging = true;
          gesture.moved = false;
          viewport.dataset.storyPanning = "true";
        }
      }
    });
    viewport.addEventListener("pointermove", (event) => {
      const gesture = gestureFor(viewport);
      const pointer = gesture.pointers.get(event.pointerId);
      if (!pointer) return;
      const previous = { x: pointer.x, y: pointer.y };
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      const camera = cameraFor(panel);
      if (gesture.pointers.size >= 2 && gesture.pinchStart) {
        const values = [...gesture.pointers.values()];
        const first = values[0];
        const second = values[1];
        if (!first || !second) return;
        const midpoint = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
        const rect = viewport.getBoundingClientRect();
        const distance = Math.max(1, Math.hypot(first.x - second.x, first.y - second.y));
        camera.scale = clamp(gesture.pinchStart.scale * distance / Math.max(1, gesture.pinchStart.distance), minimumZoom(viewport, panelWorld(panel)), CAMERA_MAX);
        camera.x = midpoint.x - rect.left - gesture.pinchStart.worldX * camera.scale;
        camera.y = midpoint.y - rect.top - gesture.pinchStart.worldY * camera.scale;
        gesture.moved = true;
        renderCamera(panel);
        event.preventDefault();
        return;
      }
      if (gesture.pointers.size !== 1 || !gesture.dragging) return;
      const dx = event.clientX - pointer.startX;
      const dy = event.clientY - pointer.startY;
      const horizontalOnly = event.pointerType === "touch" && viewport.dataset.storyEngaged !== "true";
      if (!gesture.moved) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD || (horizontalOnly && Math.abs(dy) > Math.abs(dx))) return;
        capturePointer(event.pointerId);
        viewport.dataset.storyPanning = "true";
      }
      camera.x += gesture.moved ? event.clientX - previous.x : dx;
      if (!horizontalOnly) camera.y += gesture.moved ? event.clientY - previous.y : dy;
      gesture.moved = true;
      renderCamera(panel);
      event.preventDefault();
    }, { passive: false });
    const stopPointer = (event: PointerEvent): void => {
      const gesture = gestureFor(viewport);
      const wasMultiTouch = gesture.pointers.size > 1;
      if (!gesture.pointers.delete(event.pointerId)) return;
      if (gesture.moved && event.type !== "pointercancel") suppressClickUntil = Date.now() + 180;
      if (gesture.pointers.size < 2) delete gesture.pinchStart;
      if (wasMultiTouch && gesture.pointers.size === 1) gesture.dragging = false;
      if (gesture.pointers.size === 0) {
        delete viewport.dataset.storyPanning;
        gesture.dragging = false;
        gesture.moved = false;
      }
      releasePointer(event.pointerId);
    };
    viewport.addEventListener("pointerup", stopPointer);
    viewport.addEventListener("pointercancel", stopPointer);
    viewport.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "mouse" && gestureFor(viewport).pointers.has(event.pointerId) && !viewport.hasPointerCapture(event.pointerId)) stopPointer(event);
    });
  }

  function selectedFromUrl(): URLSearchParams {
    return new URL(window.location.href).searchParams;
  }

  function updateUrl(values: Record<string, string | undefined>): void {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(values)) {
      if (value) url.searchParams.set(key, value); else url.searchParams.delete(key);
    }
    window.history.replaceState({ ...history.state }, "", url);
  }

  function focusElement(panel: HTMLElement, element: HTMLElement, scale?: number): void {
    const x = Number(element.dataset.storyX);
    const y = Number(element.dataset.storyY);
    if (Number.isFinite(x) && Number.isFinite(y)) focusPoint(panel, x, y, scale);
  }

  function setSelection(pathId: number, key: string): void {
    for (const entry of root.querySelectorAll<HTMLElement>("[data-story-map-entry]")) {
      entry.classList.toggle("is-selected", entry.dataset.storyPathId === String(pathId) && entry.dataset.storyEntryKey === key);
    }
    for (const path of root.querySelectorAll<HTMLElement>("[data-story-map-path]")) {
      path.classList.toggle("is-focused", path.dataset.storyMapPath === String(pathId));
    }
    for (const line of root.querySelectorAll<SVGLineElement>("[data-story-link-from], [data-story-link-to]")) {
      const related = line.dataset.storyLinkFrom === key || line.dataset.storyLinkTo === key || line.dataset.storyLinkPathIds?.split(",").includes(String(pathId)) === true;
      line.classList.toggle("is-related", related);
    }
  }

  function focusPath(pathId: number, sectionAct: string, update = true): void {
    activateSection(sectionAct);
    const button = root.querySelector<HTMLButtonElement>("[data-story-path='" + CSS.escape(String(pathId)) + "'][data-story-path-section='" + CSS.escape(sectionAct) + "']");
    if (!button) return;
    for (const path of root.querySelectorAll<HTMLElement>("[data-story-map-path]")) path.classList.toggle("is-focused", path.dataset.storyMapPath === String(pathId));
    for (const line of root.querySelectorAll<SVGLineElement>("[data-story-link-path-ids]")) line.classList.toggle("is-related", line.dataset.storyLinkPathIds?.split(",").includes(String(pathId)) === true);
    const viewport = panelViewport(activePanel);
    const path = button.closest<HTMLElement>("[data-story-map-path]");
    const start = viewport && path ? routeStart(viewport, path) : undefined;
    if (viewport && start) focusPoint(activePanel, start[0], start[1], localScale(viewport));
    else focusElement(activePanel, button, 0.78);
    if (update) updateUrl({ "story-view": "game", "story-path": String(pathId), "story-entry": undefined, "story-scene": undefined, "story-subworld": undefined });
  }

  async function loadDetail(nodeKey?: string): Promise<ReturnType<typeof storyDetail> | undefined> {
    if (!nodeKey) return;
    if (atlasPromise) {
      const atlas = await atlasPromise;
      const entry = atlas.text.entries.find((candidate) => candidate.nodeKey === nodeKey);
      if (entry) return storyDetail(atlas, entry);
    }
    const url = sitePath("/data/story/arcaea/" + storyDetailFile(nodeKey), root.dataset.basePath ?? "/");
    const data = await loadStaticData<ReturnType<typeof storyDetail>>(url);
    if (data.entry.nodeKey !== nodeKey) throw new Error("Story entry mismatch");
    return data;
  }

  function ensureAtlas(): Promise<ArcaeaStoryAtlasType> {
    atlasPromise ??= loadStaticData<ArcaeaStoryAtlasType>(root.dataset.storyAtlasUrl ?? "").catch((error) => {
      atlasPromise = undefined;
      throw error;
    });
    return atlasPromise;
  }

  function element(tag: keyof HTMLElementTagNameMap, className?: string): HTMLElement {
    const node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  function textNode(tag: keyof HTMLElementTagNameMap, value: string, className?: string): HTMLElement {
    const node = element(tag, className);
    node.textContent = value;
    return node;
  }

  function lockBody(): void {
    if (modalLockCount === 0) {
      savedScrollY = window.scrollY;
      savedBodyStyles = {
        position: document.body.style.position,
        top: document.body.style.top,
        width: document.body.style.width,
        overflow: document.body.style.overflow,
      };
      document.body.style.position = "fixed";
      document.body.style.top = "-" + savedScrollY + "px";
      document.body.style.width = "100%";
      document.body.style.overflow = "hidden";
      document.body.classList.add("story-modal-open");
      document.querySelector<HTMLElement>(".site-main")?.classList.add("story-modal-context");
    }
    modalLockCount += 1;
  }

  function unlockBody(): void {
    modalLockCount = Math.max(0, modalLockCount - 1);
    if (modalLockCount > 0) return;
    const styles = savedBodyStyles;
    document.body.style.position = styles?.position ?? "";
    document.body.style.top = styles?.top ?? "";
    document.body.style.width = styles?.width ?? "";
    document.body.style.overflow = styles?.overflow ?? "";
    document.body.classList.remove("story-modal-open");
    document.querySelector<HTMLElement>(".site-main")?.classList.remove("story-modal-context");
    window.scrollTo({ top: savedScrollY, behavior: "instant" as ScrollBehavior });
    savedBodyStyles = undefined;
  }

  function normalizeAssetPath(assetPath: string | undefined): string {
    let normalized = (assetPath ?? "").split(String.fromCharCode(92)).join("/");
    while (normalized.startsWith("/")) normalized = normalized.slice(1);
    return normalized;
  }

  function resourceForAsset(assetPath: string | undefined): CompactResource | undefined {
    const normalized = normalizeAssetPath(assetPath);
    if (!normalized) return undefined;
    return Object.values(payload.resources).find((resource) => resource.assetPaths.some((path) => normalizeAssetPath(path) === normalized));
  }

  function resourcesForIds(resourceIds: string[]): CompactResource[] {
    return resourceIds.map((id) => payload.resources[id]).filter((resource): resource is CompactResource => Boolean(resource));
  }

  function pagesForText(locale: StoryLocale): StoryPage[] {
    const grouped = new Map<number, StoryTextBlock[]>();
    for (const block of locale.blocks) {
      const blocks = grouped.get(block.page) ?? [];
      blocks.push(block);
      grouped.set(block.page, blocks);
    }
    return [...grouped.entries()].sort(([left], [right]) => left - right).map(([page, blocks]) => ({ page, blocks }));
  }

  function chooseLocale(textEntry: StoryTextEntry, targetKey: string): { locale: string; text: StoryLocale } | undefined {
    const available = Object.keys(textEntry.texts);
    if (available.length === 0) return undefined;
    const preferred = selectedLocale[targetKey];
    const locale = preferred && textEntry.texts[preferred]
      ? preferred
      : ["zh-Hans", "zh-Hant", "en", "ja", "ko"].find((candidate) => textEntry.texts[candidate]) ?? available[0];
    return locale && textEntry.texts[locale] ? { locale, text: textEntry.texts[locale] } : undefined;
  }

  function buildStorySegments(locale: StoryLocale): StorySegment[] {
    const segments: StorySegment[] = [];
    const pages = pagesForText(locale);
    let textParts: string[] = [];
    let textStart = 0;
    let textEnd = 0;
    const flushText = (): void => {
      const text = textParts.join("\n\n").replace(/\n{3,}/gu, "\n\n").trim();
      if (text) segments.push({ kind: "text", text, pageStart: textStart, pageEnd: textEnd });
      textParts = [];
      textStart = 0;
      textEnd = 0;
    };
    for (const page of pages) {
      for (const block of page.blocks) {
        const text = block.text?.trim();
        if (text) {
          if (textParts.length === 0) textStart = page.page;
          textEnd = page.page;
          textParts.push(text);
        }
        if (block.kind === "display-event") {
          flushText();
          const resource = resourceForAsset(block.assetPath);
          if (resource) {
            segments.push(block.assetPath
              ? { kind: "visual", resource, assetPath: block.assetPath, page: page.page }
              : { kind: "visual", resource, page: page.page });
          }
        }
      }
      if (textParts.join("\n\n").length >= 1100) flushText();
    }
    flushText();
    return segments;
  }

  function localeLabel(locale: string): string {
    return locale === "zh-Hans" ? "简中"
      : locale === "zh-Hant" ? "繁中"
        : locale === "ja" ? "日本語"
          : locale === "ko" ? "한국어"
            : "English";
  }

  function appendLocaleSwitch(parent: HTMLElement, textEntry: StoryTextEntry, targetKey: string, activeLocale: string): void {
    const switcher = element("div", "story-locale-switch");
    switcher.setAttribute("role", "group");
    switcher.setAttribute("aria-label", "剧情语言");
    const localeOrder = ["zh-Hans", "zh-Hant", "en", "ja", "ko"];
    const locales = [
      ...localeOrder.filter((locale) => textEntry.texts[locale]),
      ...Object.keys(textEntry.texts).filter((locale) => !localeOrder.includes(locale)),
    ];
    for (const locale of locales) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.storyLocale = locale;
      button.dataset.storyLocaleTarget = targetKey;
      button.classList.toggle("is-active", locale === activeLocale);
      button.setAttribute("aria-pressed", String(locale === activeLocale));
      button.textContent = localeLabel(locale);
      switcher.append(button);
    }
    parent.append(switcher);
  }

  function appendMetaRow(parent: HTMLElement, label: string, value: string): void {
    const row = element("div", "story-detail-meta-row");
    row.append(textNode("dt", label), textNode("dd", value));
    parent.append(row);
  }

  function visualName(resource: CompactResource): string {
    return resource.subtitle ?? resource.title;
  }

  function previewImage(resource: CompactResource, thumbnail: boolean): HTMLImageElement | undefined {
    const source = thumbnail ? resource.thumb ?? resource.preview : resource.preview ?? resource.thumb;
    if (!source) return undefined;
    const image = document.createElement("img");
    image.alt = resource.title + " · " + visualName(resource);
    image.loading = "lazy";
    image.decoding = "async";
    if (!thumbnail && resource.previewWidth && resource.previewHeight) {
      image.width = resource.previewWidth;
      image.height = resource.previewHeight;
    }
    image.src = source;
    return image;
  }

  function resourceActions(resource: CompactResource): HTMLElement {
    const actions = element("div", "story-art-actions");
    const link = document.createElement("a");
    link.href = resource.route;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = "资源页 ↗";
    link.setAttribute("aria-label", visualName(resource) + " 的资源页（新标签页）");
    actions.append(link);
    if (resource.download && resource.downloadBackup && resource.downloadFilename) {
      actions.dataset.downloadPanel = "";
      const download = document.createElement("button");
      download.type = "button";
      download.className = "story-dialog-download";
      download.dataset.resourceId = resource.resourceId;
      download.dataset.downloadUrl = resource.download;
      download.dataset.backupUrl = resource.downloadBackup;
      download.dataset.downloadFilename = resource.downloadFilename;
      download.textContent = "下载原图";
      download.setAttribute("aria-label", "下载原图 " + visualName(resource));
      download.addEventListener("click", () => void downloadRendition(download));
      const status = element("span", "story-dialog-download-status");
      status.dataset.downloadStatus = "";
      status.setAttribute("role", "status");
      actions.append(download, status);
    } else if (resource.download) {
      const download = document.createElement("a");
      download.className = "story-dialog-download";
      download.dataset.statsDownload = "true";
      download.dataset.resourceId = resource.resourceId;
      download.href = resource.download;
      download.textContent = "下载原图";
      download.setAttribute("aria-label", "下载原图 " + visualName(resource));
      download.target = "_blank";
      download.rel = "noopener";
      download.referrerPolicy = "strict-origin-when-cross-origin";
      if (resource.downloadFilename) download.download = resource.downloadFilename;
      actions.append(download);
    }
    return actions;
  }

  function openArt(resource: CompactResource, source: HTMLButtonElement): void {
    if (detailElement.querySelector(".story-art-viewer[open]")) return;
    const viewer = document.createElement("dialog");
    viewer.className = "story-art-viewer";
    viewer.setAttribute("aria-label", visualName(resource));
    const close = document.createElement("button");
    close.type = "button";
    close.className = "story-detail-close";
    close.setAttribute("aria-label", "关闭大图");
    close.textContent = "×";
    close.addEventListener("click", () => viewer.close());
    const image = previewImage(resource, false);
    const status = textNode("p", "", "story-art-error");
    status.setAttribute("role", "status");
    image?.addEventListener("error", () => { status.textContent = "图片加载失败，可打开资源页查看。"; });
    viewer.append(close);
    if (image) {
      image.loading = "eager";
      viewer.append(image);
    }
    const footer = element("div", "story-art-viewer-footer");
    footer.append(textNode("strong", visualName(resource)), resourceActions(resource), status);
    viewer.append(footer);
    viewer.addEventListener("close", () => {
      viewer.remove();
      if (source.isConnected && !detailElement.inert) source.focus({ preventScroll: true });
    });
    viewer.addEventListener("keydown", (event) => event.stopPropagation());
    detailElement.append(viewer);
    viewer.showModal();
    close.focus({ preventScroll: true });
  }

  function artButton(resource: CompactResource, image: HTMLImageElement): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "story-art-trigger";
    button.setAttribute("aria-label", "查看大图 " + visualName(resource));
    button.append(image, textNode("span", "查看大图", "story-art-trigger-label"));
    button.addEventListener("click", () => openArt(resource, button));
    return button;
  }

  function resourceGroup(label: string, ids: string[]): HTMLElement | undefined {
    const items = resourcesForIds([...new Set(ids)]);
    const aliases = items.filter((item) => item.canonicalResourceId && ids.includes(item.canonicalResourceId));
    if (!items.length) return undefined;
    const group = document.createElement("details");
    group.className = "story-art-group";
    group.append(textNode("summary", label + " · " + items.length));
    group.addEventListener("toggle", () => {
      if (!group.open || group.childElementCount > 1) return;
      const list = element("ul", "story-art-list");
      for (const resource of items) {
        if (aliases.includes(resource)) continue;
        const item = element("li", "story-art-item");
        const image = previewImage(resource, true);
        if (image) item.append(artButton(resource, image));
        const body = element("div", "story-art-item-body");
        body.append(textNode("strong", visualName(resource)));
        if (resource.role) body.append(textNode("div", resource.role, "story-art-role"));
        body.append(resourceActions(resource));
        for (const alias of aliases.filter((candidate) => candidate.canonicalResourceId === resource.resourceId)) {
          body.append(textNode("div", "同图别名 · " + visualName(alias), "story-art-role"), resourceActions(alias));
        }
        item.append(body);
        list.append(item);
      }
      group.append(list);
      if (group.contains(document.activeElement)) group.scrollIntoView({ behavior: "instant", block: "start" });
    });
    return group;
  }

  function renderStoryFlow(textEntry: StoryTextEntry | undefined, nodeIds: string[], sceneIds: string[], pathIds: string[], targetKey: string, openingPath?: string): HTMLElement {
    const section = element("section", "story-dialog-story");
    const choice = textEntry ? chooseLocale(textEntry, targetKey) : undefined;
    const segments = choice ? buildStorySegments(choice.text) : [];
    const inlineIds = new Set(segments.flatMap((segment) => segment.kind === "visual" && segment.resource ? [segment.resource.resourceId] : []));
    const opening = resourceForAsset(openingPath);
    if (opening && !inlineIds.has(opening.resourceId)) {
      segments.unshift({ kind: "visual", resource: opening, page: 0 });
      inlineIds.add(opening.resourceId);
    }
    const groups = [
      resourceGroup("同节点其他画面", nodeIds.filter((id) => !inlineIds.has(id) && !sceneIds.includes(id))),
      resourceGroup("场景素材", sceneIds.filter((id) => !inlineIds.has(id))),
      resourceGroup("同路径资料", pathIds.filter((id) => !inlineIds.has(id) && !nodeIds.includes(id) && !sceneIds.includes(id))),
    ].filter((group): group is HTMLElement => Boolean(group));
    const toolbar = element("div", "story-dialog-story-toolbar");
    if (textEntry && choice) appendLocaleSwitch(toolbar, textEntry, targetKey, choice.locale);
    const related = element("section", "story-dialog-resources");
    if (groups.length) {
      const title = textNode("h4", "相关资源");
      related.append(title, ...groups);
      const jump = document.createElement("button");
      jump.className = "story-art-jump";
      jump.type = "button";
      jump.textContent = "跳到相关资源";
      jump.addEventListener("click", () => {
        related.scrollIntoView({ behavior: "instant", block: "start" });
        related.querySelector<HTMLElement>("summary")?.focus({ preventScroll: true });
      });
      toolbar.append(jump);
    }
    if (toolbar.childElementCount) section.append(toolbar);
    const flow = element("div", "story-dialog-story-flow");
    for (const segment of segments) {
      if (segment.kind === "visual") {
        const resource = segment.resource;
        const image = resource && previewImage(resource, false);
        if (!resource || !image) continue;
        const figure = element("figure", "story-dialog-inline-visual");
        figure.dataset.storyPage = String(segment.page);
        const caption = element("figcaption");
        caption.append(textNode("span", (segment.assetPath ? "剧情插图" : "开篇插图") + " · " + visualName(resource)), resourceActions(resource));
        figure.append(artButton(resource, image), caption);
        flow.append(figure);
        continue;
      }
      const article = element("article", "story-dialog-text-segment");
      article.dataset.storyPages = segment.pageStart + "-" + segment.pageEnd;
      for (const paragraph of segment.text.split(/\n{2,}/u)) {
        if (paragraph.trim()) article.append(textNode("p", paragraph.trim()));
      }
      if (article.childElementCount > 0) flow.append(article);
    }
    if (!segments.some((segment) => segment.kind === "text") && textEntry) {
      flow.prepend(textNode("p", "暂无剧情正文。", "story-dialog-empty"));
    }
    if (flow.childElementCount) section.append(flow);
    if (groups.length) section.append(related);
    return section;
  }

  function sceneKindLabel(kind: string): string {
    return kind === "path-scene" ? "相关场景" : "剧情场景";
  }

  function renderDialogHeader(key: string, title: string, summary: string, metadata: Array<[string, string]>): void {
    const summaryNode = textNode("p", summary, "story-detail-path");
    summaryNode.id = "story-detail-summary";
    summaryNode.hidden = !summary;
    const heading = textNode("h3", title);
    heading.id = "story-detail-heading";
    detailContentElement.append(
      textNode("div", key, "story-detail-eyebrow"),
      heading,
      summaryNode,
    );
    if (metadata.length > 0) {
      const details = element("dl", "story-detail-meta");
      for (const [label, value] of metadata) appendMetaRow(details, label, value);
      detailContentElement.append(details);
    }
  }

  async function renderEntryDetail(entry: CompactEntry): Promise<void> {
    const data = await loadDetail(entry.textKey);
    if (signal.aborted) return;
    if (openEntryId !== entry.id) return;
    const textEntry = data?.entry;
    const scenes = payload.scenes.filter((scene) => entry.sceneIds.includes(scene.sceneId));
    const sceneIds = scenes.filter((scene) => scene.kind === "epilogue" || scene.kind === "vn-scene")
      .flatMap((scene) => scene.resourceIds);
    const pathIds = payload.scenes.find((scene) => scene.pathId === entry.pathId && scene.isUnassignedCg)?.resourceIds ?? [];
    detailContentElement.replaceChildren();
    const metadata: Array<[string, string]> = [
      ["章节", entry.sectionLabel],
      ...(entry.characterLabels.length > 0 ? [["角色", entry.characterLabels.join(" / ")] as [string, string]] : []),
      ...(entry.relatedSongs.length > 0 ? [["相关歌曲", entry.relatedSongs.join(" / ")] as [string, string]] : []),
    ];
    const title = entry.endingLabel ?? entry.pathTitle;
    renderDialogHeader(entry.key, title, title !== entry.pathTitle ? entry.pathTitle : "", metadata);
    detailContentElement.append(renderStoryFlow(textEntry, entry.resourceIds, sceneIds, pathIds, entry.id, data?.openingPath));
  }

  async function renderSceneDetail(scene: CompactScene): Promise<void> {
    if (scene.isUnassignedCg) {
      if (openSceneId !== scene.sceneId) return;
      detailContentElement.replaceChildren();
      renderDialogHeader("档案资料", scene.pathTitle, scene.sectionLabel, []);
      const gallery = resourceGroup("路径资料", scene.resourceIds);
      if (gallery instanceof HTMLDetailsElement) {
        gallery.open = true;
        detailContentElement.append(gallery);
      }
      return;
    }
    const data = await loadDetail(scene.textKey);
    if (signal.aborted) return;
    if (openSceneId !== scene.sceneId) return;
    const textEntry = data?.entry;
    const sceneTitle = scene.displayTitle;
    const entry = textEntry ? payload.entries.find((candidate) => candidate.key === textEntry.nodeKey) : undefined;
    const metadata: Array<[string, string]> = [
      ["章节", scene.sectionLabel],
      ["路径", scene.pathTitle],
      ...(entry?.characterLabels.length ? [["角色", entry.characterLabels.join(" / ")] as [string, string]] : []),
      ...(entry?.relatedSongs.length ? [["相关歌曲", entry.relatedSongs.join(" / ")] as [string, string]] : []),
    ];
    detailContentElement.replaceChildren();
    renderDialogHeader(textEntry?.nodeKey ?? sceneKindLabel(scene.kind), sceneTitle, "路径：" + scene.pathTitle, metadata);
    detailContentElement.append(renderStoryFlow(textEntry, entry?.resourceIds ?? [], scene.resourceIds, [], scene.sceneId, data?.openingPath));
  }

  function startDialogContent(key: string, title: string, pathTitle: string): HTMLElement {
    detailContentElement.replaceChildren();
    renderDialogHeader(key, title, "路径：" + pathTitle, []);
    const status = textNode("p", "正在加载剧情…", "story-detail-error");
    status.setAttribute("role", "status");
    detailContentElement.append(status);
    return status;
  }

  function renderError(status: HTMLElement, message: string, retry: () => void): void {
    status.textContent = message;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button button-secondary";
    button.textContent = "重试";
    button.addEventListener("click", retry);
    status.after(button);
  }

  async function openEntry(entry: CompactEntry): Promise<void> {
    if (detailElement.hidden) {
      lockBody();
      const sheet = detailElement.querySelector<HTMLElement>(".story-detail-sheet");
      if (sheet) sheet.scrollTop = 0;
    }
    if (document.activeElement instanceof HTMLElement && !detailElement.contains(document.activeElement)) lastFocusedElement = document.activeElement;
    openEntryId = entry.id;
    openSceneId = undefined;
    const status = startDialogContent(entry.key, entry.endingLabel ?? entry.pathTitle, entry.pathTitle);
    void setSurfaceVisible(detailElement, true, "fade");
    root.classList.add("has-story-detail");
    root.querySelector<HTMLButtonElement>("button[data-story-detail-close]")?.focus({ preventScroll: true });
    try {
      await renderEntryDetail(entry);
    } catch {
      if (openEntryId === entry.id && status.isConnected && !signal.aborted) renderError(status, "剧情内容加载失败。", () => void openEntry(entry));
    }
  }

  async function openScene(scene: CompactScene): Promise<void> {
    if (detailElement.hidden) {
      lockBody();
      const sheet = detailElement.querySelector<HTMLElement>(".story-detail-sheet");
      if (sheet) sheet.scrollTop = 0;
    }
    if (document.activeElement instanceof HTMLElement && !detailElement.contains(document.activeElement)) lastFocusedElement = document.activeElement;
    openEntryId = undefined;
    openSceneId = scene.sceneId;
    const status = startDialogContent(sceneKindLabel(scene.kind), scene.displayTitle, scene.pathTitle);
    void setSurfaceVisible(detailElement, true, "fade");
    root.classList.add("has-story-detail");
    root.querySelector<HTMLButtonElement>("button[data-story-detail-close]")?.focus({ preventScroll: true });
    try {
      await renderSceneDetail(scene);
    } catch {
      if (openSceneId === scene.sceneId && status.isConnected && !signal.aborted) renderError(status, "剧情场景加载失败。", () => void openScene(scene));
    }
  }

  function closeDetail(update = true): void {
    if (detailElement.hidden || detailElement.inert && !signal.aborted) return;
    detailElement.querySelector<HTMLDialogElement>(".story-art-viewer[open]")?.close();
    openEntryId = undefined;
    openSceneId = undefined;
    if (update) updateUrl({ "story-entry": undefined, "story-scene": undefined });
    const complete = () => {
      root.classList.remove("has-story-detail");
      const focusTarget = lastFocusedElement;
      lastFocusedElement = null;
      unlockBody();
      // Search results collapse after opening; return to their search field
      // instead of attempting to focus a now-hidden result.
      const target = focusTarget?.isConnected && !focusTarget.closest("[hidden]") ? focusTarget : search;
      if (!signal.aborted && target && !detailElement.contains(target)) target.focus({ preventScroll: true });
    };
    if (signal.aborted) {
      void setSurfaceVisible(detailElement, false, "instant");
      complete();
    } else {
      void setSurfaceVisible(detailElement, false, "fade").then((settled) => {
        if (settled && !signal.aborted) complete();
      });
    }
  }

  function setMode(mode: "atlas" | "gallery", update = true): void {
    const atlasVisible = mode === "atlas";
    root.dataset.storyMode = mode;
    if (!atlasVisible) closeDetail();
    if (gallery) {
      gallery.hidden = atlasVisible;
      if (!atlasVisible) {
        gallery.dataset.galleryDefer = "false";
        gallery.dispatchEvent(new CustomEvent("gallery:activate"));
      }
    }
    for (const button of root.querySelectorAll<HTMLButtonElement>("[data-story-view-toggle]")) {
      const active = button.dataset.storyViewToggle === mode;
      button.classList.toggle("button-primary", active);
      button.classList.toggle("button-secondary", !active);
      button.setAttribute("aria-pressed", String(active));
    }
    if (update) updateUrl({ "story-view": atlasVisible ? "game" : "gallery" });
  }

  function hideSubworldPanel(): void {
    for (const panel of subworldPanels) panel.hidden = true;
    if (panelsContainer) panelsContainer.hidden = false;
    root.classList.remove("is-in-subworld");
  }

  function leaveSubworld(update = true): void {
    if (!activeSubworldId) return;
    const origin = subworldOriginAct ?? "2";
    const restoreScrollY = subworldOriginScrollY;
    const restoreFocus = subworldOriginFocus;
    activeSubworldId = undefined;
    subworldOriginAct = undefined;
    subworldOriginScrollY = undefined;
    subworldOriginFocus = undefined;
    hideSubworldPanel();
    activateSection(origin);
    if (restoreScrollY !== undefined) window.scrollTo({ top: restoreScrollY, behavior: "instant" });
    if (update) {
      const target = restoreFocus?.isConnected && restoreFocus.getClientRects().length
        ? restoreFocus
        : tabs.find((tab) => tab.dataset.storySection === origin);
      target?.focus({ preventScroll: true });
      updateUrl({ "story-subworld": undefined, "story-path": undefined, "story-entry": undefined, "story-scene": undefined });
    }
  }

  function focusSubworldNode(nodeKey: string): void {
    const panel = subworldPanels.find((candidate) => candidate.dataset.storySubworldPanel === activeSubworldId);
    if (!panel) return;
    const button = [...panel.querySelectorAll<HTMLButtonElement>("[data-story-subworld-node]")].find((candidate) => candidate.dataset.storyEntryKey === nodeKey);
    if (!button) return;
    setSelection(19, nodeKey);
    const viewport = panelViewport(panel);
    focusElement(panel, button, viewport ? localScale(viewport) : undefined);
  }

  function enterSubworld(subworldId: string, focusKey?: string, update = true): void {
    const source = payload.subworlds.find((subworld) => subworld.id === subworldId);
    const panel = subworldPanels.find((candidate) => candidate.dataset.storySubworldPanel === subworldId);
    if (!source || !panel) return;
    if (activeSubworldId === subworldId) {
      if (focusKey) focusSubworldNode(focusKey);
      return;
    }
    const origin = String(source.sectionAct);
    if (!activeSubworldId) {
      subworldOriginScrollY = window.scrollY;
      const focused = document.activeElement;
      subworldOriginFocus = focused instanceof HTMLElement && root.contains(focused) ? focused : undefined;
    }
    if (activeSubworldId) {
      activeSubworldId = undefined;
      subworldOriginAct = undefined;
      hideSubworldPanel();
    }
    activateSection(origin);
    activeSubworldId = subworldId;
    subworldOriginAct = origin;
    if (panelsContainer) panelsContainer.hidden = true;
    for (const candidate of subworldPanels) candidate.hidden = candidate !== panel;
    panel.hidden = false;
    root.classList.add("is-in-subworld");
    activePanel = panel;
    activateLazyImages(panel);
    if (!cameras.has(panel)) resetPanel(panel); else renderCamera(panel);
    panel.scrollIntoView({ block: "start", behavior: "instant" });
    if (focusKey) focusSubworldNode(focusKey);
    else panelViewport(panel)?.focus({ preventScroll: true });
    if (update) updateUrl({ "story-view": "game", "story-subworld": subworldId });
  }

  function focusEntryButton(pathId: number, key: string, panel: HTMLElement): HTMLButtonElement | undefined {
    return [...panel.querySelectorAll<HTMLButtonElement>("[data-story-map-entry]")].find((candidate) => candidate.dataset.storyPathId === String(pathId) && candidate.dataset.storyEntryKey === key);
  }

  function selectEntry(pathId: number, key: string, update = true, open = true, fromMap = false): void {
    const entry = payload.entries.find((candidate) => candidate.pathId === pathId && candidate.key === key)
      ?? payload.entries.find((candidate) => candidate.key === key);
    if (!entry) return;
    if (entry.subworldId) {
      enterSubworld(entry.subworldId, fromMap ? undefined : key, update);
      setSelection(entry.pathId, key);
      if (open) void openEntry(entry);
      if (update) updateUrl({ "story-path": String(entry.pathId), "story-entry": entry.key, "story-scene": undefined, "story-subworld": entry.subworldId });
      return;
    }
    activateSection(String(entry.sectionAct));
    const button = focusEntryButton(entry.pathId, entry.key, activePanel);
    setSelection(entry.pathId, entry.key);
    const viewport = panelViewport(activePanel);
    if (button && !fromMap) focusElement(activePanel, button, viewport ? localScale(viewport) : undefined);
    if (update) updateUrl({ "story-view": "game", "story-path": String(entry.pathId), "story-entry": entry.key, "story-scene": undefined, "story-subworld": undefined });
    if (open) void openEntry(entry);
  }

  function selectScene(sceneId: string, update = true): void {
    const scene = payload.scenes.find((candidate) => candidate.sceneId === sceneId);
    if (!scene) {
      if (sceneId === "unassigned-cg:5") selectEntry(5, "V-4");
      if (sceneId === "unassigned-cg:19") selectEntry(19, "E-1");
      return;
    }
    if (scene.pathId === 19 || scene.kind === "epilogue") enterSubworld("final-verdict", undefined, update);
    else activateSection(String(scene.sectionAct));
    const button = activePanel.querySelector<HTMLButtonElement>("[data-story-scene='" + CSS.escape(sceneId) + "']");
    if (button?.closest("[data-story-map-viewport]")) focusElement(activePanel, button, 0.98);
    if (update) updateUrl({ "story-view": "game", "story-path": scene.pathId === undefined ? undefined : String(scene.pathId), "story-entry": undefined, "story-scene": sceneId, "story-subworld": scene.pathId === 19 ? "final-verdict" : undefined });
    void openScene(scene);
  }

  function handleCamera(panel: HTMLElement, action: string): void {
    if (action === "zoom-in") zoomAround(panel, cameraFor(panel).scale * 1.16);
    else if (action === "zoom-out") zoomAround(panel, cameraFor(panel).scale / 1.16);
    else if (action === "fit") fitPanel(panel);
    else if (action === "initial") resetPanel(panel);
    else if (action === "engage") {
      const viewport = panelViewport(panel);
      const button = panel.querySelector<HTMLButtonElement>("[data-story-camera='engage']");
      if (!viewport || !button) return;
      const engaged = viewport.dataset.storyEngaged !== "true";
      viewport.dataset.storyEngaged = String(engaged);
      button.setAttribute("aria-pressed", String(engaged));
      button.textContent = engaged ? "完成操作" : "操作地图";
    }
  }

  function focusable(container: HTMLElement): HTMLElement[] {
    return [...container.querySelectorAll<HTMLElement>("button:not([disabled]), a[href], input, select, textarea, summary, [tabindex]:not([tabindex='-1'])")].filter((candidate) => !candidate.hidden && candidate.getClientRects().length > 0);
  }

  function activeModal(): HTMLElement | null {
    return detailElement.hidden ? null : detailElement;
  }

  root.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (event.detail > 0 && target.closest("[data-story-map-viewport]") && Date.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (target.closest("[data-story-detail-close]")) {
      event.preventDefault();
      closeDetail();
      return;
    }
    const view = target.closest<HTMLButtonElement>("[data-story-view-toggle]");
    if (view?.dataset.storyViewToggle === "atlas" || view?.dataset.storyViewToggle === "gallery") {
      event.preventDefault();
      setMode(view.dataset.storyViewToggle);
      return;
    }
    const cameraButton = target.closest<HTMLButtonElement>("[data-story-camera]");
    if (cameraButton) {
      event.preventDefault();
      const panel = cameraButton.closest<HTMLElement>("[data-story-section-panel], [data-story-subworld-panel]");
      if (panel) handleCamera(panel, cameraButton.dataset.storyCamera ?? "");
      return;
    }
    if (target.closest("[data-story-subworld-back]")) {
      event.preventDefault();
      leaveSubworld();
      return;
    }
    const tab = target.closest<HTMLButtonElement>("[data-story-part-tabs] [data-story-section]");
    if (tab?.dataset.storySection) {
      event.preventDefault();
      activateSection(tab.dataset.storySection);
      updateUrl({ "story-view": "game", "story-path": undefined, "story-entry": undefined, "story-scene": undefined, "story-subworld": undefined });
      return;
    }
    const overview = target.closest<HTMLButtonElement>("[data-story-overview-path]");
    if (overview?.dataset.storyOverviewPath && overview.dataset.storyOverviewSection) {
      event.preventDefault();
      focusPath(Number(overview.dataset.storyOverviewPath), overview.dataset.storyOverviewSection);
      return;
    }
    const portal = target.closest<HTMLButtonElement>("[data-story-portal]");
    if (portal?.dataset.storySubworld) {
      event.preventDefault();
      portal.focus({ preventScroll: true });
      enterSubworld(portal.dataset.storySubworld, undefined, true);
      return;
    }
    const node = target.closest<HTMLButtonElement>("[data-story-map-entry]");
    if (node?.dataset.storyPathId && node.dataset.storyEntryKey) {
      event.preventDefault();
      node.focus({ preventScroll: true });
      selectEntry(Number(node.dataset.storyPathId), node.dataset.storyEntryKey, true, true, true);
      return;
    }
    const avatar = target.closest<HTMLButtonElement>("[data-story-avatar]");
    if (avatar?.dataset.storyClusterPath && avatar.dataset.storySection) {
      event.preventDefault();
      for (const candidate of root.querySelectorAll<HTMLElement>("[data-story-avatar]")) candidate.classList.remove("is-cluster-focused");
      avatar.classList.add("is-cluster-focused");
      focusPath(Number(avatar.dataset.storyClusterPath), avatar.dataset.storySection);
      return;
    }
    const scene = target.closest<HTMLButtonElement>("[data-story-scene]");
    if (scene?.dataset.storyScene) {
      event.preventDefault();
      scene.focus({ preventScroll: true });
      selectScene(scene.dataset.storyScene);
      return;
    }
    const pathButton = target.closest<HTMLButtonElement>("[data-story-path]");
    if (pathButton?.dataset.storyPath && pathButton.dataset.storyPathSection) {
      event.preventDefault();
      focusPath(Number(pathButton.dataset.storyPath), pathButton.dataset.storyPathSection);
      return;
    }
    const result = target.closest<HTMLButtonElement>("[data-story-search-result]");
    if (result?.dataset.storySearchResult) {
      event.preventDefault();
      const entry = payload.entries.find((candidate) => candidate.id === result.dataset.storySearchResult);
      const sceneResult = payload.scenes.find((candidate) => candidate.sceneId === result.dataset.storySearchResult);
      if (entry) selectEntry(entry.pathId, entry.key);
      else if (sceneResult) selectScene(sceneResult.sceneId);
      if (searchResults) searchResults.hidden = true;
      return;
    }
    const locale = target.closest<HTMLElement>("[data-story-locale]");
    if (locale?.dataset.storyLocale) {
      const key = locale.dataset.storyLocaleTarget ?? openEntryId ?? openSceneId ?? "";
      if (key) selectedLocale[key] = locale.dataset.storyLocale;
      if (openEntryId || openSceneId) {
        const entry = openEntryId ? payload.entries.find((candidate) => candidate.id === openEntryId) : undefined;
        const sceneValue = openSceneId ? payload.scenes.find((candidate) => candidate.sceneId === openSceneId) : undefined;
        const sheet = detailElement.querySelector<HTMLElement>(".story-detail-scroll, .story-detail-sheet");
        const offset = sheet?.scrollTop ?? 0;
        const localeKey = locale.dataset.storyLocale;
        const render = entry ? renderEntryDetail(entry) : sceneValue ? renderSceneDetail(sceneValue) : undefined;
        void render?.then(() => {
          if (selectedLocale[key] !== localeKey || key !== (openEntryId ?? openSceneId)) return;
          detailContentElement.querySelector<HTMLElement>(`[data-story-locale="${CSS.escape(localeKey)}"]`)?.focus({ preventScroll: true });
          if (sheet) sheet.scrollTop = offset;
        });
      }
    }
  });

  async function runSearch(value: string): Promise<void> {
    if (!searchResults || !searchStatus) return;
    const query = value.normalize("NFKC").toLocaleLowerCase("en").trim();
    if (!query) {
      searchResults.hidden = true;
      searchStatus.textContent = "";
      return;
    }
    searchStatus.textContent = "正在搜索…";
    try {
      const atlas = await ensureAtlas();
      if (signal.aborted || search?.value !== value) return;
      const scriptStems = new Set(atlas.scenes.flatMap((scene) => scene.scriptStem ? [scene.scriptStem] : []));
      const indexByNode = new Map(atlas.searchIndex.map((entry) => [entry.nodeKey, entry.terms.filter((term) => !scriptStems.has(term)).join(" ")]));
      const textByNode = new Map(atlas.text.entries.map((entry) => [
        entry.nodeKey,
        Object.values(entry.texts).flatMap((locale) => locale.blocks.map((block) => block.text ?? block.assetPath ?? "")).join(" "),
      ]));
      const matches = payload.entries.filter((entry) => {
        const resources = entry.resourceIds.map((id) => payload.resources[id]).filter(Boolean).flatMap((resource) => [resource!.title, resource!.subtitle ?? ""]);
        const haystack = [
          entry.key,
          entry.pathTitle,
          entry.sectionLabel,
          entry.visualLabel,
          entry.endingLabel ?? "",
          ...entry.characterLabels,
          ...entry.relatedSongs,
          entry.unlockLabel ?? "",
          indexByNode.get(entry.key) ?? "",
          textByNode.get(entry.key) ?? "",
          ...resources,
        ].join(" ").normalize("NFKC").toLocaleLowerCase("en");
        return haystack.includes(query);
      }).slice(0, 12);
      const sceneMatches = payload.scenes.filter((scene) => [
        scene.displayTitle,
        scene.pathTitle,
        sceneKindLabel(scene.kind),
      ].join(" ").normalize("NFKC").toLocaleLowerCase("en").includes(query)).slice(0, 4);
      searchResults.replaceChildren();
      for (const entry of matches) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.storySearchResult = entry.id;
        button.append(
          textNode("strong", entry.endingLabel ?? entry.key),
          textNode("span", (entry.endingLabel ? entry.key + " · " : "") + entry.pathTitle + " / " + entry.sectionLabel),
        );
        searchResults.append(button);
      }
      for (const scene of sceneMatches) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.storySearchResult = scene.sceneId;
        button.append(textNode("strong", scene.displayTitle), textNode("span", scene.pathTitle + " / " + sceneKindLabel(scene.kind)));
        searchResults.append(button);
      }
      const count = matches.length + sceneMatches.length;
      searchResults.hidden = false;
      searchStatus.textContent = count + " 个结果";
      if (count === 0) searchResults.append(textNode("p", "没有找到匹配的剧情节点或场景。", "story-search-empty"));
    } catch {
      if (signal.aborted || search?.value !== value) return;
      searchResults.hidden = false;
      searchResults.replaceChildren(textNode("p", "搜索暂时不可用。", "story-search-empty"));
      searchStatus.textContent = "搜索不可用";
    }
  }

  let searchTimer: number | undefined;
  search?.addEventListener("input", () => {
    if (searchTimer !== undefined) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => void runSearch(search.value), 180);
  });

  function initializeFromUrl(): void {
    const params = selectedFromUrl();
    setMode(params.get("story-view") === "gallery" ? "gallery" : "atlas", false);
    if (params.get("story-view") === "gallery") return;
    const requestedPath = params.get("story-path");
    const requestedEntry = params.get("story-entry") ?? params.get("story-node") ?? params.get("story");
    const requestedScene = params.get("story-scene");
    const requestedSubworld = params.get("story-subworld");
    if (requestedScene) {
      const scene = payload.scenes.find((candidate) => candidate.sceneId === requestedScene);
      if (scene || requestedScene === "unassigned-cg:5" || requestedScene === "unassigned-cg:19") {
        selectScene(requestedScene, false);
        return;
      }
    }
    if (requestedEntry) {
      const entry = payload.entries.find((candidate) => candidate.key === requestedEntry && (requestedPath === null || candidate.pathId === Number(requestedPath)))
        ?? payload.entries.find((candidate) => candidate.key === requestedEntry);
      if (entry) {
        selectEntry(entry.pathId, entry.key, false);
        return;
      }
    }
    if (requestedSubworld) {
      enterSubworld(requestedSubworld, undefined, false);
      return;
    }
    if (requestedPath) {
      const pathId = Number(requestedPath);
      const pathButton = root.querySelector<HTMLButtonElement>("[data-story-path='" + CSS.escape(String(pathId)) + "']");
      const panel = pathButton?.closest<HTMLElement>("[data-story-section-panel]");
      if (pathButton && panel?.dataset.storySectionPanel) {
        focusPath(pathId, panel.dataset.storySectionPanel, false);
        return;
      }
    }
    const firstAct = panels[0]?.dataset.storySectionPanel ?? "0";
    activateSection(firstAct);
  }

  root.addEventListener("change", (event) => {
    if (!(event.target instanceof HTMLSelectElement) || !event.target.matches("[data-story-locate]")) return;
    const control = event.target;
    const [kind, value] = control.value.split(":");
    if (!kind || !value) return;
    const viewport = panelViewport(activePanel);
    if (kind === "path") focusPath(Number(value), activePanel.dataset.storySectionPanel ?? "0");
    if (kind === "node") focusSubworldNode(value);
    if (kind === "portal" && viewport) {
      const portal = viewport.querySelector<HTMLElement>("[data-story-portal]");
      if (portal) {
        focusElement(activePanel, portal, localScale(viewport));
        portal.focus({ preventScroll: true });
      }
    }
    control.value = "";
  });

  root.addEventListener("focusin", (event) => {
    if (!(event.target instanceof HTMLElement) || !event.target.matches("[data-story-x]:focus-visible")) return;
    const viewport = event.target.closest<HTMLElement>("[data-story-map-viewport]");
    if (!viewport) return;
    const target = event.target.getBoundingClientRect();
    const rect = viewport.getBoundingClientRect();
    if (target.left < rect.left || target.right > rect.right || target.top < rect.top || target.bottom > rect.bottom) {
      focusElement(activePanel, event.target, Math.max(localScale(viewport), cameraFor(activePanel).scale));
    }
  });

  root.addEventListener("keydown", (event) => {
    const modal = activeModal();
    if (event.key === "Escape" && modal === detailElement) {
      event.preventDefault();
      closeDetail();
      return;
    }
    if (event.key === "Escape" && panelViewport(activePanel)?.dataset.storyEngaged === "true") {
      event.preventDefault();
      handleCamera(activePanel, "engage");
      activePanel.querySelector<HTMLButtonElement>("[data-story-camera='engage']")?.focus({ preventScroll: true });
      return;
    }
    if (event.key === "Tab" && modal) {
      const elements = focusable(modal);
      if (elements.length === 0) return;
      const current = document.activeElement instanceof HTMLElement ? elements.indexOf(document.activeElement) : -1;
      const next = event.shiftKey
        ? elements[(current <= 0 ? elements.length : current) - 1]
        : elements[(current + 1) % elements.length];
      if (next) {
        event.preventDefault();
        next.focus();
      }
      return;
    }
    const tabIndex = tabs.indexOf(event.target as HTMLButtonElement);
    const tabKeys = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (tabIndex >= 0 && tabKeys.includes(event.key)) {
      event.preventDefault();
      const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (tabIndex + tabs.length + (event.key === "ArrowRight" ? 1 : -1)) % tabs.length;
      tabs[next]?.click();
      tabs[next]?.focus({ preventScroll: true });
      return;
    }
    const viewport = panelViewport(activePanel);
    if (viewport && event.target === viewport) {
      if (event.key === "Tab" && !event.shiftKey) {
        const bounds = viewport.getBoundingClientRect();
        const visible = [...viewport.querySelectorAll<HTMLButtonElement>("[data-story-map-entry]")].map((node) => ({ node, rect: node.getBoundingClientRect() }))
          .filter(({ rect }) => rect.top >= bounds.top && rect.bottom <= bounds.bottom && rect.left >= bounds.left && rect.right <= bounds.right)
          .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);
        if (visible[0]) {
          event.preventDefault();
          visible[0].node.focus({ preventScroll: true });
          return;
        }
      }
      const directions: Record<string, [number, number]> = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
      const direction = directions[event.key];
      if (direction) {
        event.preventDefault();
        const camera = cameraFor(activePanel);
        camera.x += direction[0] * 80;
        camera.y += direction[1] * 80;
        renderCamera(activePanel);
        return;
      }
      if (event.key === "Home") {
        event.preventDefault();
        resetPanel(activePanel);
        return;
      }
    }
    if ((event.key === "+" || event.key === "=" || event.key === "-" || event.key === "_") && event.target instanceof HTMLElement && event.target.closest("[data-story-map-viewport]")) {
      event.preventDefault();
      handleCamera(activePanel, event.key === "-" || event.key === "_" ? "zoom-out" : "zoom-in");
    }
  });


  window.addEventListener("resize", () => {
    for (const panel of allViewPanels) if (!panel.hidden) renderCamera(panel);
  }, { signal });

  onPageCleanup(() => { window.clearTimeout(searchTimer); closeDetail(false); });
  initializeFromUrl();
}
