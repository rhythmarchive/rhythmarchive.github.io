import type { achievements } from "../data/achievements";
import { isAchievementId } from "@rhythm-archive/domain/achievement-ids.js";
import { getBrowserStatsClient } from "../lib/stats-client";
import { onPageLoad } from "./page-lifecycle";
import { setSurfaceVisible } from "./motion";

const key = "rhythm-archive-achievements-v1";
type Stamp = { at: number; position?: number; total?: number };
type Book = Record<number, Stamp>;
let memory: Book = {};
let retired: Book = {};
let seen = 0;
let lastRead = 0;
let timer: number | undefined;
let inflight: Promise<void> | undefined;

export function stamps(): Book {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const data = JSON.parse(raw);
      if (data && typeof data === "object") {
        memory = {};
        retired = {};
        for (const [key, stamp] of Object.entries(data as Book)) {
          const id = Number(key);
          if (String(id) !== key || !Number.isSafeInteger(stamp?.at)) continue;
          if (isAchievementId(id)) memory[id] = stamp;
          else if (id >= 0 && id < 36) retired[id] = stamp;
        }
      }
    }
  } catch {
    /* private browsing */
  }
  return memory;
}

function store(book: Book) {
  memory = book;
  try {
    localStorage.setItem(key, JSON.stringify({ ...retired, ...book }));
  } catch {
    /* session only */
  }
  navigation();
}

export function markRead() {
  seen = Date.now();
  try {
    localStorage.setItem(key + "-seen", String(seen));
  } catch {}
  navigation();
}

function navigation() {
  const link = document.querySelector<HTMLAnchorElement>("[data-album-link]");
  if (!link) return;
  const list = Object.values(stamps());
  link.hidden = !list.length;
  try {
    seen = Number(localStorage.getItem(key + "-seen")) || seen;
  } catch {}
  const unread = list.some((item) => item.at > seen);
  link.classList.toggle("has-stamp", unread);
  document.querySelector(".site-menu-toggle")?.classList.toggle("has-stamp", unread);
}

let hide: number;
function dismissToast(toast: HTMLAnchorElement) {
  clearTimeout(hide);
  toast.onclick = null;
  void setSurfaceVisible(toast, false);
}

export function showAward(award: (typeof achievements)[number] | undefined, count: number, showDetail?: () => void) {
  const toast = document.querySelector<HTMLAnchorElement>("[data-stamp-toast]");
  if (!toast) return;
  const label = count > 1 ? `一次解锁 ${count} 个成就` : count ? "新成就" : "隐藏成就";
  toast.querySelector("small")!.textContent = label;
  const tier = award?.tier;
  if (tier) toast.dataset.awardTier = tier;
  else delete toast.dataset.awardTier;
  // A second unlock can arrive while the first notification is still visible.
  const previous = toast.querySelector(".award-medal")!;
  const medal = previous.cloneNode(false) as HTMLElement;
  medal.append(previous.querySelector("svg")!.cloneNode(true));
  previous.replaceWith(medal);
  toast.querySelector(".award-salute")?.remove();
  if (tier) {
    void import("./award-effects").then(({ awardArt, salute }) => {
      if (medal.isConnected && !toast.hidden && !toast.inert) {
        medal.insertAdjacentHTML("beforeend", awardArt(tier));
        toast.insertAdjacentHTML("beforeend", salute(tier));
      }
    }).catch(() => { /* Keep the base trophy if the optional effects cannot load. */ });
  }
  const name = toast.querySelector("strong")!;
  name.dataset.uiKey = award ? `awards.${award.id}.name` : "awards.saved";
  name.textContent = award?.name ?? "成就已记录";
  toast.querySelector("[data-stamp-action]")!.textContent = showDetail ? "查看详情 →" : "查看成就册 →";
  toast.onclick = (event) => {
    dismissToast(toast);
    if (showDetail) {
      event.preventDefault();
      showDetail();
    }
  };
  void setSurfaceVisible(toast, true);
  const delay = () => {
    clearTimeout(hide);
    hide = window.setTimeout(() => {
      if (!toast.matches(":hover, :focus")) dismissToast(toast);
    }, 7000);
  };
  toast.onfocus = toast.onpointerenter = () => clearTimeout(hide);
  toast.onblur = toast.onpointerleave = delay;
  delay();
}

export function unlock(...ids: number[]) {
  const book = stamps();
  const fresh = ids.filter((id) => !book[id]);
  for (const id of fresh) book[id] = { at: Date.now() };
  if (fresh.length) {
    store(book);
    schedule();
  }
  if (document.querySelector(".achievement-book")) {
    markRead();
    return;
  }
  if (!fresh.length && !ids.includes(0)) return;
  void import("../data/achievements").then(({ highestAward }) => {
    const award = highestAward(fresh.length ? fresh : [0]);
    showAward(award, fresh.length);
  }).catch(() => showAward(undefined, fresh.length));
}

function schedule() {
  if (timer !== undefined) return;
  timer = window.setTimeout(() => {
    timer = undefined;
    void syncBook(false);
  }, 80);
}

export async function syncBook(read = true): Promise<void> {
  if (inflight) {
    await inflight;
    return syncBook(read);
  }
  const book = stamps();
  const all = Object.keys(book).map(Number);
  const pending = all.filter((id) => !book[id]?.position);
  if (!all.length || (!pending.length && (!read || Date.now() - lastRead < 60_000))) return;
  const api = document.documentElement.dataset.statsApiUrl;
  if (!api) return;
  const visitorId = getBrowserStatsClient().getVisitorId();
  if (!visitorId) return;
  const ids = read ? all : pending;
  inflight = (async () => {
    try {
      const response = await fetch(api.replace(/\/$/, "") + "/v1/achievements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "omit",
        keepalive: true,
        body: JSON.stringify({ visitorId, ids, pending }),
      });
      if (!response.ok) return;
      const data = await response.json();
      if (!data.ok || !Array.isArray(data.achievements)) return;
      const current = stamps();
      for (const { id, position, total } of data.achievements) {
        const stamp = current[id];
        if (
          stamp &&
          ids.includes(id) &&
          Number.isSafeInteger(position) &&
          position > 0 &&
          Number.isSafeInteger(total) &&
          total >= position
        ) {
          stamp.position = position;
          stamp.total = total;
        }
      }
      if (ids.length === all.length) lastRead = Date.now();
      store(current);
      document.dispatchEvent(new Event("album:synced"));
    } catch {
      /* Pending entries retry when the album opens. */
    }
  })();
  try {
    await inflight;
  } finally {
    inflight = undefined;
  }
}

export function registerAchievements() {
  onPageLoad(navigation);
  document.addEventListener("astro:before-swap", () => {
    // The notification persists across navigation, but rack details belong to this page.
    if (!document.querySelector(".achievement-book")) return;
    const toast = document.querySelector<HTMLAnchorElement>("[data-stamp-toast]");
    if (!toast) return;
    clearTimeout(hide);
    toast.onclick = null;
    void setSurfaceVisible(toast, false, "instant");
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
    const toast = document.querySelector<HTMLAnchorElement>("[data-stamp-toast]:not([hidden])");
    if (toast) dismissToast(toast);
  });
  window.addEventListener("storage", (event) => {
    if (!event.key || event.key.startsWith(key)) {
      if (!event.key || (event.key === key && !event.newValue)) memory = {};
      navigation();
    }
  });
  window.addEventListener("pageshow", navigation);
  window.addEventListener("pagehide", () => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
      void syncBook(false);
    }
  });
}
