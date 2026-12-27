import { onPageCleanup, onPageLoad, pageSignal } from "./page-lifecycle";
import { setSurfaceVisible } from "./motion";
import { stamps, unlock, markRead, syncBook, showAward } from "./achievements";
import { awardArt } from "./award-effects";
import { achievements, highestAward } from "../data/achievements";

const paths = [
  "M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4Z M19 2v5m-2.5-2.5h5",
  "M12 6Q7 2 2 5v15q5-3 10 0 5-3 10 0V5q-5-3-10 1v14",
  "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M16 8l-2 6-6 2 2-6Z",
  "M14 10a6 6 0 1 1-6-6 6 6 0 0 1 6 6 M13 14l8 8m-4-4 3-3",
  "M2 8l10-5 10 5-10 5Z M2 12l10 5 10-5M2 16l10 5 10-5",
  "M9 15l6-6 M11 6l2-2a5 5 0 0 1 7 7l-3 3 M13 18l-2 2a5 5 0 0 1-7-7l3-3",
  "M12 22v-8L4 6 M4 11V6h5 M12 14l8-8m0 5V6h-5",
  "M3 4h18v16H3z M3 8h18M3 16h18M10 10l4 2-4 2Z M7 4v4m9-4v4M7 16v4m9-4v4",
  "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M15 15l6 6M7 10h6M10 7v6",
  "M12 2l3 7h7l-6 5 2 7-6-4-6 4 2-7-6-5h7Z",
  "M12 21C-9 7 6 0 12 7c6-7 21 0 0 14Z",
  "M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4M15 8h2",
  "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 6v6l4 2",
  "M2 3h12v13H2Z M10 16v5h12V8h-8",
  "M2 10l20-7-7 19-4-8-9-4Z M11 14L22 3",
  "M4 8V4h16v4M12 4v16M8 20h8",
  "M3 5l6-2 6 3 6-2v15l-6 2-6-3-6 2Z M9 3v15M15 6v15",
  "M19 17A9 9 0 0 1 8 4a9 9 0 1 0 11 13Z M16 3v8M12 7h8",
  "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M6 12q0-5 6-6",
  "M12 10C2 9 10 0 12 6C14 0 22 9 12 10C22 9 17 19 12 12C7 19 2 9 12 10ZM12 12v10m0-2q-6 0-7-4 6 0 7 4m0-2q5 0 6-4-5 0-6 4",
  "M3 6h18M3 12h18M3 18h18M6 3v6m12 0v6M9 15v6",
  "M2 6h9v12H2zM13 6h9v12h-9zM4 9h5m6 0h5M5 12h3m8 0h3",
  "M12 2C9 7 5 10 5 15a7 7 0 0 0 14 0c0-5-4-8-7-13ZM8 15q0 3 3 3",
  "M5 3h14M5 21h14M6 3q0 6 6 9-6 3-6 9M18 3q0 6-6 9 6 3 6 9M9 6h6",
  "M3 10V8q0-3 4-3h12l-3-3M19 5l-3 3M21 14v2q0 3-4 3H5l3 3M5 19l3-3M11 11l2-1v5",
  "M12 3v18M9 6l-7 6 7 6ZM15 6l7 6-7 6Z",
  "M12 2v20M20 12a8 6 0 1 1-16 0 8 6 0 1 1 16 0M3 3h5",
  "M7 17V6l13-3v13M7 17a3 3 0 1 1-3-3h3M20 16a3 3 0 1 1-3-3h3M7 9l13-3",
  "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-10 10 0 20 10-10 0-20",
  "M4 4h13v14H4ZM8 21h12V8M7 8h7M7 11h5",
  "M20 13a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 8v5l4 2M3 6l4-4m10 0 4 4M7 20l-2 2m12-2 2 2",
  "M4 4h16v13H4zM8 21h8m-4 0v-4M9 8l6 5m0-5-6 5",
  "M3 4h7l-2 6h7L4 21l3-8H2zM17 3h4v18h-7",
  "M3 6h17l-4-4m4 4-4 4M21 18H4l4-4m-4 4 4 4",
  "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0M10 7v10h3a2.5 2.5 0 0 0 0-5h-3 3a2.5 2.5 0 0 0 0-5Z",
  "M3 4h18v13H9l-5 4v-4H3zM7 10h1m3 0h1m3 0h1",
  "M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  "M17 8a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 16a5 5 0 1 1-10 0 5 5 0 1 1 10 0M22 16a5 5 0 1 1-10 0 5 5 0 1 1 10 0",
  "M2 12h3l2-7 4 14 3-12 3 9 2-4h3",
  "M4 13V9a8 7 0 0 1 16 0v4q0 3-4 3v5H8v-5q-4 0-4-3ZM8 10h2m4 0h2M11 18v3m2-3v3",
];
const colors = ["#1857ad,#d9ebff", "#9c4721,#ffe3c7", "#056b60,#ccf3e8", "#6f459d,#ecddff", "#ac365f,#ffdfed"];

function followStamp(heading) {
  const stage = heading.querySelector(".stamp-stage");
  let frame = 0;
  const reset = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    stage.removeAttribute("data-tilt");
    stage.style.removeProperty("--tilt-x");
    stage.style.removeProperty("--tilt-y");
    stage.style.removeProperty("--glint-x");
    stage.style.removeProperty("--glint-y");
  };
  heading.onpointerleave = heading.onpointercancel = reset;
  heading.onpointermove = (event) => {
    const level = document.documentElement.dataset.motionLevel;
    if (event.pointerType !== "mouse" || level === "reduced") return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!stage.isConnected || !stage.closest("dialog[open]:not([inert])")) return;
      // Measure the stationary stage, never the moving face.
      const box = stage.getBoundingClientRect();
      const clamp = (value) => Math.max(-1, Math.min(1, value));
      const x = clamp((event.clientX - box.left - box.width / 2) / 72);
      const y = clamp((event.clientY - box.top - box.height / 2) / 70);
      const angle = level === "rich" ? 23 : 17;
      stage.dataset.tilt = "";
      stage.style.setProperty("--tilt-x", -y * angle + "deg");
      stage.style.setProperty("--tilt-y", x * angle + "deg");
      stage.style.setProperty("--glint-x", x * 26 + "%");
      stage.style.setProperty("--glint-y", y * 25 + "%");
    });
  };
}

onPageLoad(() => {
  const root = document.querySelector(".achievement-book");
  if (!root) return;
  const $ = (s) => root.querySelector(s),
    all = (s) => [...root.querySelectorAll(s)];
  const escape = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const entries = achievements.map(({ section, name, rule, line }) => [
    section,
    escape(name),
    escape(rule),
    escape(line),
  ]);
  const key = "rhythm-archive-records-v1";
  let state = { solved: [], echo: false, tape: [] },
    filter = 0;
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(data?.solved) && Array.isArray(data.tape)) {
      state.solved = [...new Set(data.solved.filter((n) => Number.isInteger(n) && n >= 0 && n < 4))];
      state.echo = data.echo === true;
      state.tape = data.tape.slice(0, 4);
    }
  } catch {}
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {}
  }
  let book = stamps();
  function owned(id) {
    return Boolean(book[achievements[id].id]);
  }
  function grant(i) {
    unlock(achievements[i].id);
    save();
    album();
  }
  function stats(i, full = false) {
    const item = book[achievements[i].id];
    if (!item) return "";
    const count = Number.isSafeInteger(item.total) ? "已有 " + item.total.toLocaleString("zh-CN") + " 人解锁" : "";
    if (!full) return count;
    const metrics = [];
    if (count) metrics.push(`<div><dt>全站解锁</dt><dd data-ui-key="awards.unit"><b>${item.total.toLocaleString("zh-CN")}</b> 人</dd></div>`);
    if (item.position === 1) {
      metrics.push(`<div><dt>我的名次</dt><dd class="first">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6l5 4 4-7 4 7 5-4-2 11H5zM6 21h12"/></svg>
        全站首位解锁者</dd></div>`);
    } else if (Number.isSafeInteger(item.position)) {
      metrics.push(`<div><dt>我的名次</dt><dd data-ui-key="awards.rank awards.unit">第 <b>${item.position.toLocaleString("zh-CN")}</b> 位</dd></div>`);
    }
    const date = new Date(item.at).toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
    return `${metrics.length ? '<dl class="stamp-metrics">' + metrics.join("") + '</dl>' : ""}
      <div class="stamp-date"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/></svg>
      解锁于 <time>${date}</time></div>`;
  }
  function number(i) {
    return String(i === 18 ? 0 : i > 18 ? i : i + 1).padStart(2, "0");
  }
  function badge(i, inGrid = false) {
    const [ink, tint] = colors[i % colors.length].split(",");
    const palette = inGrid ? ` style="--accent:${ink};--tint:${tint}"` : "";
    return (
      `<span class="badge"${palette}><i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="` +
      paths[i] +
      '"/></svg>RA · ' +
      number(i) +
      "</i></span>"
    );
  }
  function album() {
    book = stamps();
    $("#count").textContent =
      "已收集 " +
      Object.keys(book).length +
      " / " +
      entries.length +
      " 枚邮票\n" +
      (owned(18) ? "零号唱片已归档" : "零号唱片 · 移交单 " + state.solved.length + " / 4");
    $("progress").value = Object.keys(book).length;
    $("#grid").innerHTML =
      entries
        .map(([, name], i) => {
          const got = owned(i);
          if ((filter === 1 && !got) || (filter === 2 && got)) return "";
          return got
            ? '<button class="stamp" data-i="' +
                i +
                '">' +
                badge(i, true) +
                `<strong data-ui-key="awards.${achievements[i].id}.name">` +
                name +
                "</strong><small>" +
                stats(i) +
                "</small></button>"
            : '<button type="button" class="stamp locked" data-i="' + i + '" aria-haspopup="dialog" aria-label="查看线索，未获得 ' +
                number(i) +
                '"><span class="badge"><i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V8a5 5 0 0 1 10 0v2M5 10h14v11H5zM12 14v3"/></svg>RA · ' +
                number(i) +
                "</i></span><small>未获得</small></button>";
        })
        .join("") || "<p>暂无邮票</p>";
    all("button.stamp").forEach((b) => (b.onclick = () => detail(+b.dataset.i, b)));
    all(".stars button").forEach((b) => b.classList.toggle("on", owned(17)));
  }
  const dialog = $("dialog");
  async function closeDetail() {
    if (!dialog.open || dialog.inert) return false;
    if (!(await setSurfaceVisible(dialog, false))) return false;
    dialog.close();
    dialog.hidden = false;
    return true;
  }
  $(".close").onclick = closeDetail;
  dialog.oncancel = (event) => {
    event.preventDefault();
    void closeDetail();
  };
  dialog.onclick = (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)
      void closeDetail();
  };
  onPageCleanup(() => {
    if (dialog.open) {
      void setSurfaceVisible(dialog, false, "instant");
      dialog.close();
    }
  });
  function detail(i, trigger) {
    dialog.dataset.stamp = i;
    if (!owned(i)) {
      $("#where").textContent = "RA · " + number(i) + "　/　未获得";
      const clue = document.createElement("div");
      clue.className = "center locked";
      const title = document.createElement("h2");
      title.textContent = "线索";
      const hint = document.createElement("p");
      hint.dataset.uiKey = `awards.${achievements[i].id}.hint`;
      hint.textContent = achievements[i].hint;
      clue.append(trigger.querySelector(".badge").cloneNode(true), title, hint);
      $("#detail").replaceChildren(clue);
    } else {
      renderUnlocked(i);
    }
    openDetail(trigger);
  }
  function renderUnlocked(i) {
    const [place, name, rule, line] = entries[i];
    $("#where").textContent = place + "　/　已获得";
    $("#detail").innerHTML = `
      <div class="center stamp-heading" data-award-tier="${achievements[i].tier}">
        <div class="stamp-stage">${awardArt(achievements[i].tier)}<div class="stamp-face">${badge(i)}</div></div>
        <div><span class="tier-label">${achievements[i].tier}</span>
          <h2 data-ui-key="awards.${achievements[i].id}.name">${name}</h2><p data-ui-key="awards.${achievements[i].id}.line">${line}</p>
        </div>
      </div>
      <div class="stamp-rule"><h3>达成条件</h3><p data-ui-key="awards.${achievements[i].id}.rule">${rule}</p></div>
      <div data-stamp-stats>${stats(i, true)}</div>
      ${i === 18 ? '<button class="primary" id="go">查看唱片 →</button>' : ""}`;
    const heading = $(".stamp-heading");
    heading.querySelector(".badge").insertAdjacentHTML("beforeend", '<span class="stamp-foil" aria-hidden="true"></span>');
    followStamp(heading);
    if ($("#go"))
      $("#go").onclick = async () => {
        if (!(await closeDetail())) return;
        showCase(true);
        $("#final").scrollIntoView();
      };
  }
  function openDetail(trigger) {
    const rect = trigger?.getBoundingClientRect();
    dialog.style.transformOrigin = "center";
    dialog.inert = false;
    dialog.showModal();
    if (rect) {
      const box = dialog.getBoundingClientRect();
      dialog.style.transformOrigin = `${rect.left + rect.width / 2 - box.left}px ${rect.top + rect.height / 2 - box.top}px`;
    }
    void setSurfaceVisible(dialog, true);
  }
  let star = 0;
  all(".stars button").forEach(
    (b, i) =>
      (b.onclick = () => {
        if (owned(17)) return detail(17);
        star = i === star ? star + 1 : i === 0 ? 1 : 0;
        all(".stars button").forEach((s, j) => s.classList.toggle("on", j < star));
        if (star === 3) {
          grant(17);
          detail(17);
          star = 0;
        }
      }),
  );
  all(".tabs button").forEach(
    (b, i) =>
      (b.onclick = () => {
        filter = i;
        all(".tabs button").forEach((t) => t.setAttribute("aria-pressed", String(b === t)));
        album();
      }),
  );
  const records = [
    ["Alexandrite", "onoken", "Rizline"],
    ["Alexandrite", "WAiKURO", "Arcaea"],
    ["Be There", "PSYQUI", "Arcaea / In Falsus"],
    ["Chronomia", "Lime", "Phigros / In Falsus"],
    ["Clock Paradox", "WyvernP", "Phigros / Rizline"],
    ["conflict", "siromaru + cranky", "Rizline / Arcaea"],
    ["Cryogenic", "Camellia ft. Petra Gurin", "Arcaea / Phigros / In Falsus"],
    ["Cyaegha", "USAO", "Arcaea / In Falsus"],
    ["Hydra", "James Landino X Akira Complex", "Phigros / Rizline"],
    ["Life is PIANO", "Junk", "Arcaea / Rizline"],
    ["MIRINAE", "TAK × Zekk", "In Falsus / Arcaea"],
    ["TECHNOPOLIS 2085", "PRASTIK DANCEFLOOR", "In Falsus / Phigros"],
    ["WATER", "A-39 / 沙包P", "Rizline / Phigros"],
  ];
  $("#records").innerHTML = records.map((r) => "<tr>" + r.map((t) => "<td>" + t + "</td>").join("") + "</tr>").join("");
  const tickets = [
    ["Rizline", "Arcaea", 2, 5, "退回来一颗同名的宝石。我要那首由两位曲师用加号联名的作品。"],
    ["In Falsus", "Phigros", 1, 3, "交接单上只剩五个字母：C R N M A。管理员说他只划掉了偶数位。"],
    ["Arcaea", "In Falsus", 2, 2, "镜子里，曲师在唱片背面签了名：IUQYSP。"],
    ["Phigros", "Rizline", 1, 8, "两张五字母的封面。一张的末字母，正好是另一张的第二个字母。我要末字母那一张。"],
  ];
  function norm(t) {
    return t.normalize("NFKC").trim().replace(/\s/g, "").toUpperCase();
  }
  function form(label) {
    return (
      '<form><input required aria-label="' +
      label +
      '" placeholder="' +
      label +
      '" autocomplete="off" maxlength="64"><button class="primary">核对</button></form><output role="status"></output>'
    );
  }
  function casebook() {
    $("#files").innerHTML = "";
    tickets.forEach(([from, to, hole, id, clue], i) => {
      const box = document.createElement("div"),
        answer = records[id][0];
      box.className = "sheet";
      box.innerHTML =
        "<small>移交单 " +
        "ABCD"[i] +
        "　·　第 " +
        hole +
        " 联</small><h3>" +
        from +
        " → " +
        to +
        `</h3><p class="note" data-ui-key="awards.slip.${i}">` +
        clue +
        "</p>" +
        (state.solved.includes(i)
          ? '<b class="code">✓ ' + answer + "　／　" + records[id][1] + "</b>"
          : form("填写曲名"));
      $("#files").append(box);
      if (box.querySelector("form"))
        box.querySelector("form").onsubmit = (e) => {
          e.preventDefault();
          if (norm(e.target.elements[0].value) !== norm(answer)) {
            box.querySelector("output").textContent = "没对上，再想想。";
            return;
          }
          state.solved.push(i);
          save();
          album();
          casebook();
        };
    });
    finale();
  }
  function finale() {
    const el = $("#final");
    el.classList.toggle("won", owned(18));
    if (owned(18)) {
      el.innerHTML =
        '<div style="margin:0 auto 22px;max-width:288px;background:linear-gradient(145deg,#23476a,#0c1732);border:1px solid #598897;border-radius:6px;padding:16px;box-shadow:0 10px 36px #07172c"><div style="display:flex;justify-content:space-between;font:600 12px Outfit;color:#97efe0"><span>ARCAEA　→</span> <span>IN FALSUS　↓</span></div><div class="disc"><b>ECHO</b></div><div style="display:flex;justify-content:space-between;font:600 12px Outfit;color:#97efe0"><span>↑　RIZLINE</span> <span>←　PHIGROS</span></div></div><small>隐藏成就　/　NO. 00</small><h2>第五张封面，是你</h2><p data-ui-key="awards.echo awards.cover" style="color:#b6eae9">ECHO　·　四款游戏之间，回声走完了一圈。<br>第五张没有图案，它就是你走过的路线。现在，唱片有封面了。</p><button class="ghost">收下零号邮票</button>';
      el.querySelector("button").onclick = () => {
        showCase(false);
        all(".tabs button")[0].click();
        detail(18);
      };
      return;
    }
    if (state.solved.length < 4) {
      el.textContent = "空唱片套　·　还缺 " + (4 - state.solved.length) + " 张移交单";
      return;
    }
    el.innerHTML = state.echo
      ? "<h2>A 面　ECHO</h2>" + form("B 面曲名")
      : '<h2>零号唱片</h2><p class="note" data-ui-key="awards.finalHint">四张移交单各归其位。空唱片套里，只剩一声回音。</p><div class="code">A　／　Arcaea　↻</div>' + form("唱片名");
    el.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      if (norm(e.target.elements[0].value) !== "ECHO") {
        el.querySelector("output").textContent = "没对上，再想想。";
        return;
      }
      if (state.echo) {
        grant(18);
        showAward(achievements[18], 1, () => detail(18));
      }
      else {
        state.echo = true;
        save();
      }
      finale();
      el.querySelector("input")?.focus();
    };
  }
  function showCase(active) {
    $("#rack").hidden = true;
    $("#openRack").textContent = "唱片架";
    $("#album").hidden = active;
    $("#case").hidden = !active;
    $("#switch").textContent = active ? "← 返回成就册" : owned(18) ? "查看零号唱片　→" : "调查零号唱片　→";
    if (active) casebook();
    window.scrollTo(0, 0);
  }
  $("#switch").onclick = () => showCase($("#case").hidden);
  $("#lookup").onclick = () => ($("#catalog").open = true);
  const sides = records.flatMap(([title, artist, games], id) =>
    games.split(" / ").map((game) => ({ id, title, artist, game, games: games.split(" / ") })),
  );
  let tape = state.tape.filter((i) => Number.isInteger(i) && sides[i]),
    activeGame = "",
    recent = [];
  function addTrack(i) {
    if (tape.length >= 4) return;
    tape.push(i);
    state.tape = tape;
    const tracks = tape.map((n) => sides[n]),
      ids = tracks.map((t) => t.id),
      distinct = new Set(ids).size;
    const tour = new Set(tracks.map((t) => t.game)).size === 4;
    const pair = (a, b) => ids.some((id, j) => (id === a && ids[j + 1] === b) || (id === b && ids[j + 1] === a));
    const awards = [];
    if (pair(0, 1)) awards.push(21);
    if ([12, 6, 8].every((n) => ids.includes(n))) awards.push(22);
    if (pair(3, 4)) awards.push(23);
    if (tape.length === 4) {
      const [a, b, c, d] = ids;
      if (distinct === 1) awards.push(24);
      if (a !== b && a === d && b === c) awards.push(25);
      if (distinct === 4 && tracks[0].games.some((g) => tracks.every((t) => t.games.includes(g)))) awards.push(27);
      if (tour) awards.push(28);
      if (distinct === 4 && tracks.map((t) => t.games.length).join("") === "1232") awards.push(29);
      if (tour && distinct === 4 && tracks.every((t, j) => t.games.includes(tracks[(j + 1) % 4].game))) awards.push(33);
      if (tracks.map((t) => norm(t.title)[0]).join("") === "CHAT") awards.push(35);
    }
    recent = awards.filter((n) => !owned(n));
    if (recent.length) {
      const ids = recent.map((i) => achievements[i].id);
      unlock(...ids);
      const award = highestAward(ids);
      showAward(award, recent.length, () => detail(achievements.indexOf(award)));
    }
    save();
    album();
    rack();
  }
  function removeTrack(j) {
    tape.splice(j, 1);
    state.tape = tape;
    recent = [];
    save();
    rack();
  }
  function rack() {
    $("#tape").innerHTML = Array.from({ length: 4 }, (_, j) => {
      const t = sides[tape[j]];
      return t
        ? '<button class="track" aria-label="移除 ' +
            t.title +
            '"><small>0' +
            (j + 1) +
            "　" +
            t.game +
            "　×</small><b>" +
            t.title +
            "</b><small>" +
            t.artist +
            "</small></button>"
        : '<div class="track vacant">0' + (j + 1) + "</div>";
    }).join("");
    all("button.track").forEach((b, j) => (b.onclick = () => removeTrack(j)));
    $("#awards").innerHTML = recent.map((n) => `<button class="ghost">✦ <span data-ui-key="awards.${achievements[n].id}.name">${entries[n][1]}</span>　›</button>`).join(" ");
    all("#awards button").forEach((b, j) => (b.onclick = () => detail(recent[j], b)));
    $("#sides").innerHTML = sides
      .map((t, i) =>
        activeGame && t.game !== activeGame
          ? ""
          : '<button class="record" data-track="' +
            i +
            '" ' +
            (tape.length === 4 ? "disabled" : "") +
            '><span class="mini" style="--t:' +
            colors[t.id % 5].split(",")[1] +
            '"></span><span><b>' +
            t.title +
            "</b><small>" +
            t.artist +
            " · " +
            t.game +
            "</small></span><span>＋</span></button>",
      )
      .join("");
    all(".record").forEach((b) => (b.onclick = () => addTrack(+b.dataset.track)));
    $("#empty").disabled = !tape.length;
  }
  $("#empty").onclick = () => removeTrackAll();
  function removeTrackAll() {
    tape = [];
    state.tape = [];
    recent = [];
    save();
    rack();
  }
  all("#games button").forEach(
    (b) =>
      (b.onclick = () => {
        activeGame = b.dataset.game;
        all("#games button").forEach((t) => t.setAttribute("aria-pressed", String(t === b)));
        rack();
      }),
  );
  function showRack(active) {
    showCase(false);
    $("#rack").hidden = !active;
    $("#album").hidden = active;
    $("#openRack").textContent = active ? "← 返回成就册" : "唱片架";
    if (active) rack();
  }
  $("#openRack").onclick = () => showRack($("#rack").hidden);
  $(".vinyl").onclick = () => {
    $(".vinyl").classList.toggle("back");
    if (!owned(34)) {
      grant(34);
      detail(34);
    }
  };

  markRead();
  album();
  document.addEventListener(
    "album:synced",
    () => {
      // Update counts in place so syncing never replays the entrance or loses focus.
      book = stamps();
      for (const button of all("button.stamp:not(.locked)")) {
        button.querySelector("small").textContent = stats(+button.dataset.i);
      }
      const detailStats = $("[data-stamp-stats]");
      if (dialog.open && detailStats) detailStats.innerHTML = stats(Number(dialog.dataset.stamp), true);
    },
    { signal: pageSignal() },
  );
  void syncBook();
});
