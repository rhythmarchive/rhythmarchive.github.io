export type BookmarkMethod = { id: string; text: string; keys?: readonly [string, string] };

export const generalBookmarkMethod: BookmarkMethod = {
  id: "general", text: "在浏览器菜单中选择添加书签或收藏。",
};

const embeddedBookmarkMethod: BookmarkMethod = {
  id: "embedded", text: "用常用浏览器打开这页，再添加书签。",
};

export function bookmarkMethod(ua: string, touchPoints: number, platformHint = ""): BookmarkMethod {
  const embedded = /MicroMessenger|\bQQ\/|bili[_-]?app|biliint|bilibili|\bbili\/|BiliDroid|BiliLink|Weibo|AlipayClient|ByteDanceWebview|douyin|;\s*wv\b|Android.*Version\/4\.0.*Chrome\//i;
  if (embedded.test(ua)) return embeddedBookmarkMethod;

  const iosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|GSA/i.test(ua);
  const appleMobile = iosBrowser || /iPad|iPhone|iPod/i.test(ua) || (/Macintosh/i.test(ua) && touchPoints > 1);
  const safariVersion = ua.match(/Version\/(\d+).*Safari\//i)?.[1];
  if (appleMobile) {
    if (/CriOS\//i.test(ua)) return { id: "chrome-ios", text: "在 Chrome 的「更多」菜单里选「添加到书签」。" };
    if (/FxiOS\//i.test(ua)) return { id: "firefox-ios", text: "打开 Firefox 菜单，选择添加书签。" };
    if (iosBrowser) return generalBookmarkMethod;
    if (safariVersion && !/Chrome\/|Chromium\//i.test(ua)) {
      return Number(safariVersion) >= 26
        ? { id: "safari-ios", text: "在 Safari 的页面菜单里选「将书签添加至」。" }
        : { id: "safari-ios", text: "打开 Safari 的共享菜单，选择「添加书签」。" };
    }
    return /AppleWebKit/i.test(ua) && !/\bSafari\//i.test(ua) ? embeddedBookmarkMethod : generalBookmarkMethod;
  }

  if (/Android/i.test(ua) || platformHint === "Android") {
    if (/Firefox\//i.test(ua)) return { id: "firefox-android", text: "打开 Firefox 菜单，轻点「为页面添加书签」。" };
    if (/Chrome\//i.test(ua) && !/EdgA|SamsungBrowser|OPR|MQQBrowser|UCBrowser|HuaweiBrowser|MiuiBrowser/i.test(ua)) {
      return { id: "chrome-android", text: "打开 Chrome 的「更多」菜单，轻点书签星标。" };
    }
    return generalBookmarkMethod;
  }

  if (safariVersion && /Macintosh/i.test(ua)) {
    return { id: "safari-mac", text: "在 Safari 的共享菜单中选择添加书签。" };
  }
  const desktopBrowser = /Chrome\/|Chromium\/|Firefox\/|Edg\//i.test(ua) && !/MQQBrowser|UCBrowser/i.test(ua);
  if (desktopBrowser && /Macintosh/i.test(ua)) return { id: "mac-keys", text: "按", keys: ["⌘", "D"] };
  if (desktopBrowser && /Windows NT|CrOS/i.test(ua)) return { id: "ctrl-keys", text: "按", keys: ["Ctrl", "D"] };
  if (desktopBrowser && /Linux|X11/i.test(ua) && touchPoints < 2 && !/Mobile|Tablet/i.test(ua)) {
    return { id: "ctrl-keys", text: "按", keys: ["Ctrl", "D"] };
  }
  return generalBookmarkMethod;
}
