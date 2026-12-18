const $ = (s) => document.querySelector(s),
  main = $("#main"),
  modal = $("#modal");
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (x) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        x
      ],
  );
const icon = (name, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyphs[name]}</svg>`;
const btn = (label, ic, fn, cls = "") =>
  `<button class="${cls}" onclick="${fn}" title="${esc(label)}" aria-label="${esc(label)}">${icon(ic)}${cls.includes("square") ? "" : esc(label)}</button>`;
modal.addEventListener("close", () => {
  if ($("#toast")) document.body.append($("#toast"));
});
let state,
  papers = [],
  profile,
  section = "library",
  selected = [],
  sortBy = "recent",
  term = "",
  timer,
  revision = 0;
const paper = (id) => papers.find((p) => p.id === id);
function toast(msg) {
  (modal.open ? modal : document.body).append($("#toast"));
  $("#toast").textContent = msg;
  $("#toast").classList.add("show");
  clearTimeout(timer);
  timer = setTimeout(() => $("#toast").classList.remove("show"), 4700);
}
async function api(route, body) {
  const options =
    body === undefined
      ? {}
      : {
          method: "POST",
          ...(body instanceof FormData
            ? { body }
            : {
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
              }),
        };
  const res = await fetch("/api/" + route, options);
  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    throw Error(error.detail || "Request failed. Try again.");
  }
  return res.json();
}
window.addEventListener("unhandledrejection", (event) =>
  toast(event.reason.message),
);
function popup(title, body, wide = false) {
  if ($("#toast")) document.body.append($("#toast"));
  modal.className = wide ? "wide" : "";
  modal.innerHTML = `<div class="between"><h2>${esc(title)}</h2>${btn("Close", "x", "modal.close()", "square")}</div>${body}`;
  if (!modal.open) modal.showModal();
}
function cover(n) {
  let curves = "",
    palettes = [
      ["#d1e7df", "#267567"],
      ["#fae1cb", "#c36738"],
      ["#e3dff6", "#7364a2"],
      ["#dce9f7", "#45698e"],
      ["#f3e9bf", "#947022"],
    ];
  const [bg, ink] = palettes[n % 5];
  for (let j = 0; j < 54; j++) {
    let d = "",
      t = j / 53;
    for (let k = 0; k <= 145; k++) {
      let u = k / 145,
        x = u * 360,
        y;
      if (n % 3 === 0)
        y =
          76 +
          68 * t -
          78 * Math.exp(-(((u - 0.35 - 0.38 * t) / 0.24) ** 2)) +
          15 * Math.sin(u * 7 + t * 4);
      if (n % 3 === 1) {
        let a = u * Math.PI * 2,
          r = 54 + 32 * Math.cos(a * 2 + t * 3);
        x = 183 + (r + 32) * Math.cos(a + t * 2.5) + 95 * (t - 0.5);
        y = 66 + 0.7 * r * Math.sin(a + t * 2.5) + 36 * (0.5 - t);
      }
      if (n % 3 === 2)
        y =
          64 +
          80 * (t - 0.5) +
          38 * Math.sin(5 * u + 3 * t + 1.2) +
          21 * Math.sin(10 * u - 2 * t);
      d += (k ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1);
    }
    curves += '<path d="' + d + '"/>';
  }
  return `<svg class="cover" viewBox="0 0 360 130" preserveAspectRatio="xMidYMid slice" style="background:${bg}" fill="none" stroke="${ink}" stroke-width=".85">${curves}</svg>`;
}
const arts = Array.from({ length: 5 }, (_, i) => cover(i));
const navs = {
  library: ["My library", "library"],
  saved: ["Saved papers", "bookmark"],
  discover: ["Discover", "compass"],
  chat: ["Ask Folio", "messages-square"],
  compare: ["Compare papers", "columns-2"],
  review: ["Literature review", "notebook-pen"],
  gaps: ["Research gaps", "lightbulb"],
  cite: ["Citations", "quote"],
};
const logo =
  '<svg width="33" height="35" viewBox="0 0 36 36" fill="currentColor"><path d="M2 5Q10 4 16 11V33Q11 27 2 26Z"/><path d="M19 11Q23 5 33 3V10Q23 12 19 18ZM19 21Q24 15 33 13V20Q24 22 19 28Z"/></svg>';
function frame() {
  const links = (keys) =>
    keys
      .map((k) =>
        btn(
          navs[k][0],
          navs[k][1],
          `go('${k}')`,
          section === k ? "active" : "",
        ),
      )
      .join("");
  $("#side").innerHTML =
    `<div class="brand" onclick="go('library')">${logo}Folio</div>
 <nav><small>Workspace</small>${links(["library", "saved", "discover"])}<small>Research tools</small>${links(["chat", "compare", "review", "gaps", "cite"])}</nav>
 <div class="bottom">${btn("Research profile", "settings-2", "settings()")}
 <button class="account" onclick="account()"><b>${esc(profile.name.slice(0, 1).toUpperCase())}</b><span>${esc(profile.name)}<em>${profile.email ? "Manage account" : "Sign in or register"}</em></span>${icon("chevron-right", 16)}</button></div>`;
  $("#bar").innerHTML =
    `${btn("Toggle sidebar", "panel-left", "document.body.classList.toggle('toggle')", "square")}<span class="crumb">Workspace</span>${icon("chevron-right", 14)}<strong>${navs[section][0]}</strong><button class="search" onclick="searchBox()">${icon("search", 16)} Search papers <kbd>⌘ K</kbd></button>`;
}
async function refresh() {
  state = await api("state");
  papers = state.papers;
  profile = state.profile;
  selected = selected.filter((id) => paper(id));
  frame();
}
function go(next, ids) {
  section = next;
  term = "";
  revision++;
  if (ids) selected = ids;
  if (innerWidth <= 800) document.body.classList.remove("toggle");
  if (modal.open) modal.close();
  frame();
  window.scrollTo(0, 0);
  if (["library", "saved"].includes(section)) library();
  else if (section === "discover") discover();
  else tools();
}
const byline = (p) =>
  p.authors
    ? p.authors.split(",")[0] + (p.authors.includes(",") ? " et al." : "")
    : "Unknown author";
const star = (p) =>
  btn(
    p.starred ? "Unsave paper" : "Save paper",
    "bookmark",
    `event.stopPropagation();save(${p.id})`,
    "square star " + (p.starred ? "marked" : ""),
  );
async function save(id) {
  await api("paper/" + id, { starred: paper(id).starred ? 0 : 1 });
  await refresh();
  library();
}
const heading = (title, sub, action = "") =>
  `<div class="title between"><div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div>${action}</div>`;
function library() {
  const saved = section === "saved",
    list = papers.filter((p) => !saved || p.starred);
  main.innerHTML =
    heading(
      navs[section][0],
      saved
        ? "Papers you bookmarked for later."
        : "Your papers, notes and research in one place.",
      btn("Add papers", "plus", "addDialog()", "primary"),
    ) +
    (!saved && list.length
      ? `<h2>Recently added</h2><div class="cards">${list
          .slice(0, 3)
          .map(
            (p, i) =>
              `<article><button class="card" onclick="details(${p.id})">${arts[i]}<div><strong>${esc(p.title)}</strong><span>${esc(byline(p))} <i>·</i> ${esc(p.year || "n.d.")}</span></div></button>${star(p)}</article>`,
          )
          .join("")}</div>`
      : "") +
    `<div class="between listhead"><h2>${saved ? "Saved" : "All papers"} <small class="count">${list.length}</small></h2><label class="sort">${icon("arrow-down-wide-narrow", 16)}<select aria-label="Sort papers" onchange="sortBy=this.value;rows()"><option value="recent">Newest first</option><option value="old">Oldest first</option><option value="name">Title A–Z</option><option value="year">Year published</option></select></label></div><div id="rows"></div>`;
  $(".sort select").value = sortBy;
  rows();
}
function rows() {
  let list = papers.filter((p) => section !== "saved" || p.starred);
  if (sortBy === "old") list.reverse();
  if (sortBy === "name") list.sort((a, b) => a.title.localeCompare(b.title));
  if (sortBy === "year") list.sort((a, b) => b.year.localeCompare(a.year));
  $("#rows").innerHTML = list.length
    ? `<div class="table"><div class="row head"><input aria-label="Select up to five" type="checkbox" ${list.slice(0, 5).every((p) => selected.includes(p.id)) ? "checked" : ""} onchange="selected=this.checked?[${list.slice(0, 5).map((p) => p.id)}]:[];rows()"><span>Paper title</span><span>Author</span><span>Year</span><span></span></div>
 ${list.map((p) => `<div class="row"><input type="checkbox" aria-label="Select ${esc(p.title)}" ${selected.includes(p.id) ? "checked" : ""} onchange="toggleId(${p.id});rows()"><button class="rowtitle" onclick="details(${p.id})"><b>${icon("file-text", 17)}</b><strong>${esc(p.title)}</strong></button><span>${esc(byline(p))}</span><span>${esc(p.year || "—")}</span><div class="actions">${star(p)}${btn("Paper details", "ellipsis", `details(${p.id})`, "square")}</div></div>`).join("")}</div>` +
      (selected.length
        ? `<div class="selection">${selected.length} selected ${btn("Ask Folio", "sparkles", "go('chat')")}${selected.length > 1 ? btn("Compare", "columns-2", "go('compare')") : ""}${btn("Clear", "x", "selected=[];rows()", "square")}</div>`
        : "")
    : `<div class="empty">${icon("book-open", 32)}<h2>${section === "saved" ? "No saved papers yet" : "Start your library"}</h2><p>${section === "saved" ? "Use the bookmark on a paper to save it here." : "Upload a PDF or import a paper from arXiv."}</p>${section === "saved" ? btn("My library", "library", "go('library')") : btn("Add papers", "plus", "addDialog()", "primary")}</div>`;
}
function toggleId(id) {
  if (selected.includes(id)) selected = selected.filter((x) => x !== id);
  else if (selected.length < 5) selected.push(id);
  else toast("Select up to five papers.");
}
function searchBox() {
  popup(
    "Search your library",
    '<input id="find" placeholder="Search by title, author or year" oninput="matches(this.value)"><div id="matches"></div>',
  );
  matches("");
  $("#find").focus();
}
function matches(q) {
  $("#matches").innerHTML =
    papers
      .filter((p) =>
        (p.title + p.authors + p.year).toLowerCase().includes(q.toLowerCase()),
      )
      .map(
        (p) =>
          `<button class="match" onclick="details(${p.id})">${icon("file-text")}${esc(p.title)}</button>`,
      )
      .join("") || "<p>No matching papers.</p>";
}
document.onkeydown = (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    searchBox();
  }
};
function addDialog() {
  popup(
    "Add papers",
    `<label class="drop">${icon("upload", 28)}<strong>Choose PDFs or drop files here</strong><p>Up to 25 MB and 250 pages per paper</p><input type="file" accept=".pdf" multiple onchange="upload(this.files)"></label>
 <form onsubmit="event.preventDefault();importIds([this.ref.value.trim().split('/').pop().replace('.pdf','')])"><label>Import from arXiv<input required name="ref" placeholder="arXiv ID or abstract URL"></label><button class="primary">Import paper</button></form>
 <button onclick="importIds(['2005.14165','2106.09685','2005.11401','1810.04805','1706.03762'])">Load five example papers</button><p>PDFs are stored on this computer. Scanned PDFs need OCR first.</p>`,
  );
  const zone = $(".drop");
  zone.ondragover = (e) => e.preventDefault();
  zone.ondrop = (e) => {
    e.preventDefault();
    upload(e.dataTransfer.files);
  };
}
async function batch(items, job) {
  const failures = [];
  for (const [i, item] of Array.from(items).entries()) {
    popup(
      "Adding papers",
      `<p>Indexing paper ${i + 1} of ${items.length}…</p>`,
    );
    try {
      await job(item);
    } catch (e) {
      failures.push((item.name || item) + ": " + e.message);
    }
  }
  await refresh();
  go("library", []);
  if (failures.length)
    popup(
      "Some papers could not be added",
      failures.map((s) => "<p>" + esc(s) + "</p>").join(""),
    );
  else toast("Library updated");
}
function upload(files) {
  return batch([...files], (file) => {
    let d = new FormData();
    d.append("file", file);
    return api("upload", d);
  });
}
function importIds(ids) {
  return batch(ids, (ref) => api("arxiv", { ref }));
}
const field = (name, label, val = "", type = "text") =>
  `<label>${label}<input name="${name}" type="${type}" value="${esc(val)}"></label>`;
function details(id) {
  const p = paper(id);
  popup(
    "Paper details",
    `<h3>${esc(p.title)}</h3><p>${esc(p.authors)} · ${esc(p.year)} · ${p.pages} pages</p>
 <div class="wrap"><a class="button" target="_blank" href="/api/paper/${id}">${icon("book-open")} Open PDF</a>${btn("Ask Folio", "sparkles", `go('chat',[${id}])`, "primary")}${btn("Cite", "quote", `go('cite',[${id}])`)}</div>
 <form onsubmit="event.preventDefault();saveDetails(${id},this)">
 <label>My notes<textarea rows="5" name="notes" placeholder="Key findings, questions or ideas…">${esc(p.notes)}</textarea></label>
 <details><summary>Edit citation details</summary>${field("title", "Title", p.title)}${field("authors", "Authors, separated by commas", p.authors)}${field("year", "Year", p.year)}</details>
 <div class="between">${btn("Delete paper", "trash-2", `event.preventDefault();removePaper(${id})`, "danger")}<button class="primary">Save changes</button></div></form>`,
  );
}
const values = (form) => Object.fromEntries(new FormData(form));
async function saveDetails(id, form) {
  const data = values(form);
  if (!data.title.trim()) return toast("Enter a title");
  await api("paper/" + id, data);
  await refresh();
  go(section);
  toast("Saved");
}
async function removePaper(id) {
  if (!confirm("Delete this paper, its notes and associated chats?")) return;
  await api("paper/" + id, { delete: true });
  await refresh();
  go("library");
}
function settings() {
  popup(
    "Research profile",
    `<p>Folio uses these preferences to tailor explanations and suggest papers.</p><form onsubmit="event.preventDefault();saveProfile(this)">
 ${field("name", "Name", profile.name)}<label>Experience level<select name="level">${["Beginner", "Intermediate", "Advanced"].map((l) => `<option ${l === profile.level ? "selected" : ""}>${l}</option>`).join("")}</select></label>
 ${field("interests", "Research interests", profile.interests)}
 <label>Research goal<textarea name="goal" rows="3" placeholder="What are you trying to learn or build?">${esc(profile.goal)}</textarea></label>
 <button class="primary">Save profile</button></form>`,
  );
}
async function saveProfile(f) {
  await api("profile", values(f));
  await refresh();
  go(section);
  toast("Profile updated");
}
function account(register = false) {
  popup(
    profile.email
      ? "Your account"
      : register
        ? "Create a local account"
        : "Sign in",
    profile.email
      ? `<p>${esc(profile.email)}</p>${btn("Sign out", "log-out", "auth('logout')")}`
      : `<p>Guest papers are shared on this computer. A local account starts with a separate, empty library.</p><form onsubmit="event.preventDefault();auth('${register ? "register" : "login"}',this)">${field("email", "Email", "", "email")}${field("password", "Password (8+ characters)", "", "password")}<button class="primary">${register ? "Create account" : "Sign in"}</button></form><button onclick="account(${!register})">${register ? "Already registered? Sign in" : "Create a local account"}</button>`,
  );
}
async function auth(action, f) {
  await api("account/" + action, f ? values(f) : {});
  location.reload();
}
function discover() {
  main.innerHTML =
    heading(
      "Discover papers",
      "Search OpenAlex by topic or explore your research interests.",
      btn("Edit interests", "settings-2", "settings()"),
    ) +
    `<form class="inline" onsubmit="event.preventDefault();lookup(this.q.value)"><input name="q" id="topic" required maxlength="220" value="${esc(profile.interests.slice(0, 220))}" placeholder="Search a topic, e.g. retrieval augmented generation"><button class="primary">${icon("search")} Search</button></form><div id="results"></div>`;
  const topic =
    profile.interests || papers[0]?.title || "large language models";
  $("#results").innerHTML =
    `<h2>Suggested search</h2><button class="match" onclick="$('#topic').value=this.innerText;lookup(this.innerText)">${esc(topic.slice(0, 180))}</button><p>Only the submitted search text goes to OpenAlex.</p>`;
}
const safeUrl = (u) => (/^https?:\/\//i.test(u) ? esc(u) : "#");
function importAction(h) {
  const match = [h.url, h.pdf]
    .join(" ")
    .match(/arxiv(?:\.org\/(?:abs|pdf)\/|\.)(\d{4}\.\d{4,5})/i);
  if (!match) return btn("Add PDF", "plus", "addDialog()");
  const id = match[1];
  const existing = papers.find((p) => p.url.endsWith("/" + id));
  return existing
    ? btn("In library", "check", `details(${existing.id})`)
    : btn("Import arXiv PDF", "plus", `importIds(['${id}'])`);
}
function recommend(hits) {
  const terms = (text) =>
    new Set(text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []);
  const topics = terms(profile.interests + " " + profile.goal);
  const saved = terms(
    papers
      .filter((p) => p.starred)
      .map((p) => p.title)
      .join(" "),
  );
  const ignore = new Set([
    "this",
    "that",
    "with",
    "from",
    "into",
    "using",
    "your",
    "about",
    "understand",
    "learning",
  ]);
  for (const h of hits) {
    h.matches = [...terms(h.title)].filter(
      (t) => !ignore.has(t) && (topics.has(t) || saved.has(t)),
    );
    h.score = h.matches.reduce((a, t) => a + (topics.has(t) ? 2 : 1), 0);
  }
  return hits.sort((a, b) => b.score - a.score);
}
async function lookup(q) {
  const box = $("#results");
  box.textContent = "Searching OpenAlex…";
  try {
    const hits = await api("discover?q=" + encodeURIComponent(q));
    box.innerHTML =
      recommend(hits)
        .map(
          (h) =>
            `<section><h3>${esc(h.title)}</h3>${h.score ? `<p class="reason">Matches your profile or saved papers · ${esc(h.matches.slice(0, 4).join(", "))}</p>` : ""}<p>${esc(h.authors)} · ${esc(h.year)}</p><div class="wrap"><a class="button" href="${safeUrl(h.url)}" target="_blank" rel="noreferrer">View publication ${icon("external-link", 15)}</a>${h.pdf ? `<a class="button" href="${safeUrl(h.pdf)}" target="_blank" rel="noreferrer">Open access ${icon("external-link", 15)}</a>` : ""}${importAction(h)}</div></section>`,
        )
        .join("") || "No papers found.";
  } catch (e) {
    box.textContent = e.message;
  }
}
const instructions = {
  chat: "Ask questions and check the supporting pages.",
  compare:
    "Compare methods, datasets, results and limitations across two to five papers.",
  gaps: "Explore reported limitations and possible follow-up experiments.",
  review: "Draft a literature review grounded in your selected papers.",
  cite: "Create draft citations from your paper metadata. Verify author names and dates before submitting.",
};
const prompts = {
  summary: "Summarize the main findings",
  compare: "Compare selected papers",
  gaps: "Identify research gaps",
  review: "Draft literature review",
};
function tools() {
  main.innerHTML =
    heading(
      navs[section][0],
      instructions[section],
      btn("Add papers", "plus", "addDialog()"),
    ) +
    `<div class="toolgrid"><div class="picker"><div class="between"><h3>Sources</h3><span>${selected.length} / 5</span></div>${papers.map((p) => `<label><input type="checkbox" onchange="toggleId(${p.id});tools()" ${selected.includes(p.id) ? "checked" : ""}>${esc(p.title)}</label>`).join("") || "<p>Add a PDF to get started.</p>"}</div><div id="work"></div></div>`;
  const rev = ++revision;
  if (!selected.length || (section === "compare" && selected.length < 2)) {
    $("#work").innerHTML =
      `<div class="empty">${icon(navs[section][1], 32)}<h2>Select ${section === "compare" ? "two or more papers" : "a paper"} to begin</h2></div>`;
    return;
  }
  if (section === "cite") {
    citations();
    return;
  }
  $("#work").innerHTML =
    `<div class="between"><button onclick="settings()">${icon("settings-2")}${esc(profile.level)}</button>${btn("Clear history", "trash-2", "clearHistory()", "square")}</div>
 <form id="ask" onsubmit="event.preventDefault();ask('chat')"><textarea id="question" maxlength="2500" rows="3" placeholder="Ask a question about these papers…"></textarea><div class="between"><button type="button" onclick="ask('${section === "chat" ? "summary" : section}')">${icon("sparkles")}${prompts[section] || "Summarize"}</button><button class="primary">${icon("send-horizontal")} Ask</button></div></form>
 <p class="fine">Requests send selected excerpts, recent chat and research preferences to ${esc(state.model)}. Check claims against the linked pages.</p><div id="messages"></div>`;
  $("#question").onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!$("#ask button").disabled) ask("chat");
    }
  };
  api("history", { ids: selected }).then((data) => {
    if (rev === revision)
      $("#messages").innerHTML = data.reverse().map(message).join("");
  });
}
async function clearHistory() {
  if (confirm("Clear chat for this combination of papers?")) {
    await api("history", { ids: selected, clear: true });
    tools();
  }
}
function message(r) {
  let body = esc(r.answer)
    .replace(/\[(\d+(?:,\s*\d+)+)\]/g, (_, group) =>
      group
        .split(",")
        .map((n) => "[" + n.trim() + "]")
        .join(" "),
    )
    .replace(/\[(\d+)\]/g, (m, n) => {
      const a = r.sources[n - 1];
      return a
        ? `<a class="ref" target="_blank" title="${esc(a.title)} · page ${a.page}" href="/api/paper/${a.pid}#page=${a.page}">${m}</a>`
        : m;
    })
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  body = body.replace(/(?:^\|.*\|[ \t]*(?:\n|$)){3,}/gm, (block) => {
    const lines = block.trim().split("\n");
    if (!/^\|[\s:|-]+\|$/.test(lines[1])) return block;
    return (
      '<div class="matrix"><table>' +
      lines
        .filter((_, i) => i !== 1)
        .map((line, i) => {
          const tag = i ? "td" : "th";
          return (
            "<tr>" +
            line
              .trim()
              .slice(1, -1)
              .split("|")
              .map((s) => "<" + tag + ">" + s.trim() + "</" + tag + ">")
              .join("") +
            "</tr>"
          );
        })
        .join("") +
      "</table></div>"
    );
  });
  return `<section class="answer"><h3>${esc(r.question)}</h3>${r.notice ? `<p class="warning">${esc(r.notice)}</p>` : ""}<div class="prose">${body}</div><details><summary>Source passages (${r.sources.length})</summary>${r.sources.map((a, i) => `<p><a target="_blank" href="/api/paper/${a.pid}#page=${a.page}">[${i + 1}] ${esc(a.title)} · p. ${a.page}</a></p>${esc(a.text)}`).join("")}</details><button onclick="copy(this.parentNode.querySelector('.prose').innerText)">${icon("copy", 15)} Copy answer</button></section>`;
}
async function ask(task) {
  const question =
    task === "chat"
      ? $("#question").value.trim()
      : prompts[task] +
        ($("#question").value.trim()
          ? " — " + $("#question").value.trim()
          : "");
  if (!question) return toast("Enter a question.");
  const rev = revision,
    form = $("#ask");
  form.querySelectorAll("button,textarea").forEach((b) => (b.disabled = true));
  form.insertAdjacentHTML(
    "beforebegin",
    '<p id="pending">Reading selected papers…</p>',
  );
  try {
    const r = await api("ask", { ids: selected, question, task });
    if (rev === revision) {
      $("#messages").insertAdjacentHTML("afterbegin", message(r));
      $("#question").value = "";
      $("#messages").firstChild.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  } finally {
    form
      .querySelectorAll("button,textarea")
      .forEach((b) => (b.disabled = false));
    if (rev === revision) $("#pending")?.remove();
  }
}
async function copy(s) {
  await navigator.clipboard.writeText(s);
  toast("Copied");
}
function citations() {
  $("#work").innerHTML =
    `<select aria-label="Citation format" id="format" onchange="formatCites()"><option>APA</option><option>IEEE</option><option>BibTeX</option></select><div id="citations"></div><button onclick="downloadCites()">${icon("download")} Export citations</button>`;
  formatCites();
}
function formatCites() {
  $("#citations").innerHTML = selected
    .map((id, i) => {
      const p = paper(id),
        year = p.year || "n.d.",
        author = p.authors || "Unknown author",
        url = p.url || "";
      const names = author.split(",").map((a) => a.trim().split(/\s+/));
      const initials = (a) =>
        a
          .slice(0, -1)
          .map((x) => x[0] + ".")
          .join(" ");
      const apa = names.map((a) =>
        a.length > 1 ? a.at(-1) + ", " + initials(a) : a[0],
      );
      const ieee = names.map((a) => (initials(a) + " " + a.at(-1)).trim());
      const join = (a, and) =>
        a.length < 2
          ? a[0]
          : a.slice(0, -1).join(", ") + ", " + and + " " + a.at(-1);
      const formats = {
        APA: `${join(apa, "&")} (${year}). ${p.title}. ${url ? "arXiv. " + url : ""}`,
        IEEE: `[${i + 1}] ${join(ieee, "and")}, “${p.title},” ${year}. ${url}`,
        BibTeX: `@misc{paper${id},\n  title = {${p.title}},\n  author = {${author.split(", ").join(" and ")}},\n  year = {${year}},\n  url = {${url}}\n}`,
      };
      return `<section><div class="prose">${esc(formats[$("#format").value])}</div><button onclick="copy(this.previousElementSibling.innerText)">${icon("copy")} Copy</button></section>`;
    })
    .join("");
}
refresh()
  .then(() => go("library"))
  .catch((e) => {
    main.innerHTML =
      "<p>" +
      esc(e.message) +
      "</p><button onclick=\"auth('logout')\">Return to guest library</button>";
  });

function downloadCites() {
  const content = [...document.querySelectorAll("#citations .prose")]
    .map((node) => node.innerText)
    .join("\n\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
  a.download =
    $("#format").value === "BibTeX" ? "references.bib" : "references.txt";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
