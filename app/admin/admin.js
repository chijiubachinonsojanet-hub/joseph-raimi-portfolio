// Admin back office for the portfolio. Vanilla JS, no build step.
// All user-provided text is inserted with textContent (never innerHTML).

/* ================= Utilities ================= */
const $app = document.getElementById("app");
const state = { user: null, sections: [], unread: 0, dirty: false, editor: null };

// Static icon

const ICON = {
  dashboard: '<path d="M3 13h8V3H3v10Zm0 8h8v-6H3v6Zm10 0h8V11h-8v10Zm0-18v6h8V3h-8Z"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  home: '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2V10Z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  up: '<path d="m18 15-6-6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  reply: '<path d="m9 17-5-5 5-5"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
};
const svg = (name) => {
  const span = document.createElement("span");
  span.style.display = "contents";
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name] || ""}</svg>`;
  return span.firstChild;
};

/* Tiny DOM builder: h("div", { class: "x", onclick: fn }, "text", child) */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== "list" && k !== "form") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const clear = (el) => { while (el.firstChild) el.firstChild.remove(); return el; };

async function api(method, url, body) {
  const opts = { method, credentials: "same-origin", headers: { "X-Admin-Request": "1", Accept: "application/json" } };
  if (body instanceof FormData) opts.body = body;
  else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers["Content-Type"] = "application/json"; }
  const r = await fetch(`/admin/api${url}`, opts);
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && url !== "/login" && url !== "/me") { state.dirty = false; renderLogin(); throw new Error("Your session has ended. Please sign in again."); }
  if (!r.ok) { const e = new Error(j.error || `Request failed (${r.status}).`); e.status = r.status; e.body = j; throw e; }
  return j;
}

function toast(msg, kind = "ok") {
  const t = h("div", { class: `toast toast--${kind}`, text: msg });
  document.getElementById("toasts").append(t);
  setTimeout(() => t.remove(), kind === "error" ? 6000 : 3000);
}

const when = (s) => {
  if (!s) return "";
  const d = new Date(/Z|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(" ", "T") + "Z");
  const diff = (Date.now() - d) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
  return d.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};
const bytes = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const plain = (s) => String(s ?? "").replace(/\*+/g, "").trim();

/* ================= Modals ================= */
function modal({ title, body, foot, size }) {
  const close = () => { overlay.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  const overlay = h("div", { class: "overlay", onmousedown: (e) => { if (e.target === overlay) close(); } },
    h("div", { class: `modal ${size === "sm" ? "modal--sm" : ""}`, role: "dialog", "aria-modal": "true", "aria-label": title },
      h("div", { class: "modal__head" }, h("h2", { text: title }), h("button", { class: "btn btn--ghost btn--icon", "aria-label": "Close", onclick: close }, svg("x"))),
      h("div", { class: "modal__body" }, body),
      foot ? h("div", { class: "modal__foot" }, foot) : null));
  document.body.append(overlay);
  document.addEventListener("keydown", onKey);
  setTimeout(() => (overlay.querySelector("input, button.btn--primary, button.btn--danger") || overlay.querySelector("button"))?.focus(), 30);
  return close;
}
function confirmBox(title, text, { ok = "Confirm", danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; close(); resolve(v); } };
    const close = modal({
      title, size: "sm",
      body: h("p", { style: { margin: 0, color: "var(--ink-2)" }, text }),
      foot: [h("button", { class: "btn", text: "Cancel", onclick: () => finish(false) }),
             h("button", { class: `btn ${danger ? "btn--danger" : "btn--primary"}`, text: ok, onclick: () => finish(true) })],
    });
  });
}

/* ================= Login ================= */
function renderLogin(setupNeeded = false) {
  document.body.classList.remove("side-open");
  document.querySelectorAll(".overlay, .drawer").forEach((el) => el.remove());
  state.editor = null;
  const err = h("div", { class: "alert alert--error", hidden: true });
  const email = h("input", { class: "input", type: "email", id: "l-email", autocomplete: "username", required: true });
  const pw = h("input", { class: "input", type: "password", id: "l-pw", autocomplete: "current-password", required: true });
  const btn = h("button", { class: "btn btn--primary btn--block", type: "submit", text: "Sign in", style: { height: "42px" } });
  const form = h("form", { class: "login__card", onsubmit: async (e) => {
      e.preventDefault();
      err.hidden = true; btn.disabled = true; btn.textContent = "Signing in…";
      try {
        const r = await api("POST", "/login", { email: email.value, password: pw.value });
        state.user = r;
        await start();
      } catch (ex) {
        err.textContent = ex.message; err.hidden = false; btn.disabled = false; btn.textContent = "Sign in"; pw.select();
      }
    } },
    h("div", {}, h("h2", { text: "Sign in" }), h("p", { text: "Manage the content of your portfolio." })),
    setupNeeded ? h("div", { class: "alert alert--info", text: "No admin account exists yet. Set ADMIN_EMAIL and ADMIN_PASSWORD in the server's .env file and restart it." }) : null,
    err,
    h("div", { class: "field" }, h("label", { for: "l-email", text: "Email" }), email),
    h("div", { class: "field" }, h("label", { for: "l-pw", text: "Password" }), pw),
    btn,
    h("a", { href: "/", class: "muted", style: { fontSize: "13px", textAlign: "center" }, text: "← Back to the website" }));
  clear($app).append(h("div", { class: "login" },
    h("div", { class: "login__art" },
      h("img", { src: "/assets/img/logo.png", alt: "Joseph Raimi" }),
      h("div", {}, (() => { const t = h("h1"); t.append("Your portfolio,", h("br"), h("em", { text: "your words." })); return t; })(),
        h("p", { text: "Edit pages, projects and articles, manage images, and read messages from visitors, all in one place." }))),
    h("div", { class: "login__form" }, form)));
  email.focus();
}

/* ================= Shell & routing ================= */
async function start() {
  const { sections } = await api("GET", "/schema");
  state.sections = sections;
  renderShell();
  route();
  refreshUnread();
}

function renderShell() {
  const nav = h("nav", { "aria-label": "Admin" });
  const link = (hash, icon, label, extra) => h("a", { href: hash, "data-route": hash }, svg(icon), h("span", { text: label }), extra);
  nav.append(
    link("#/", "dashboard", "Dashboard"),
    link("#/inbox", "inbox", "Inbox", h("span", { class: "badge", id: "unread", hidden: true })),
    link("#/media", "image", "Media library"));
  const groups = [...new Set(state.sections.map((s) => s.group))];
  for (const g of groups) {
    nav.append(h("div", { class: "side__group", text: g }));
    for (const s of state.sections.filter((x) => x.group === g)) nav.append(link(`#/section/${s.key}`, s.icon || "file", s.label));
  }
  const side = h("aside", { class: "side" },
    h("div", { class: "side__brand" }, h("img", { src: "/assets/img/logo.png", alt: "Joseph Raimi" }), h("span", { text: "Admin" })),
    nav,
    h("div", { class: "side__foot" },
      h("a", { href: "/", target: "_blank", rel: "noopener" }, svg("external"), h("span", { text: "View website" })),
      link("#/account", "lock", "Account"),
      h("a", { href: "#", onclick: async (e) => {
        e.preventDefault();
        if (state.dirty && !(await confirmBox("Discard changes?", "You have unsaved changes. Sign out anyway?", { ok: "Sign out", danger: true }))) return;
        await api("POST", "/logout").catch(() => {});
        state.dirty = false; renderLogin();
      } }, svg("logout"), h("span", { text: "Sign out" })),
      h("div", { class: "side__user", text: state.user?.email || "" })));
  const main = h("div", { class: "main" },
    h("header", { class: "topbar", id: "topbar" }),
    h("main", { class: "content", id: "content", tabindex: "-1" }));
  clear($app).append(h("div", { class: "shell" }, side, main));
  side.addEventListener("click", (e) => { if (e.target.closest("a")) document.body.classList.remove("side-open"); });
}

function setTop(title, sub, actions = []) {
  const top = clear(document.getElementById("topbar"));
  top.append(
    h("button", { class: "btn btn--ghost btn--icon menu-btn", "aria-label": "Menu", onclick: () => document.body.classList.toggle("side-open") }, svg("menu")),
    h("div", { class: "topbar__title" }, h("h1", { text: title }), sub ? h("p", { text: sub }) : null),
    h("div", { class: "topbar__actions" }, actions));
}

let lastHash = location.hash || "#/";
let ignoreHash = false;
window.addEventListener("hashchange", () => {
  if (ignoreHash) { ignoreHash = false; return; }
  if (state.dirty && !window.confirm("You have unsaved changes. Leave without saving?")) {
    ignoreHash = true; location.hash = lastHash; return;
  }
  state.dirty = false;
  route();
});
window.addEventListener("beforeunload", (e) => { if (state.dirty) { e.preventDefault(); e.returnValue = ""; } });
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && state.editor) { e.preventDefault(); saveEditor(); }
});

function route() {
  lastHash = location.hash || "#/";
  state.editor = null;
  document.querySelectorAll(".overlay, .drawer").forEach((el) => el.remove());
  document.querySelectorAll(".side a[data-route]").forEach((a) => a.classList.toggle("is-active", a.dataset.route === lastHash || (lastHash === "" && a.dataset.route === "#/")));
  const content = clear(document.getElementById("content"));
  content.append(h("div", { class: "boot", style: { height: "40vh" } }, h("span", { class: "spinner" })));
  const [, view, arg] = lastHash.replace(/^#/, "").split("/");
  const go = { "": viewDashboard, section: () => viewEditor(arg), inbox: viewInbox, media: viewMedia, account: viewAccount }[view || ""];
  (go || viewDashboard)().catch((e) => { clear(content).append(h("div", { class: "alert alert--error", text: e.message })); });
  window.scrollTo(0, 0);
}

async function refreshUnread() {
  try {
    const d = await api("GET", "/dashboard");
    state.unread = d.messages.unread;
    const b = document.getElementById("unread");
    if (b) { b.textContent = state.unread; b.hidden = !state.unread; }
  } catch { /* ignore */ }
}

/* ================= Dashboard ================= */
async function viewDashboard() {
  setTop("Dashboard", "Overview of your website");
  const d = await api("GET", "/dashboard");
  const content = clear(document.getElementById("content"));
  const kpi = (href, label, value, sub) => h("a", { class: "panel kpi", href }, h("small", { text: label }), h("b", { text: value }), h("span", { text: sub }));
  const sectionLabel = (k) => state.sections.find((s) => s.key === k)?.label || k;
  const hour = new Date().getHours();
  content.append(
    h("div", { class: "welcome" }, h("h2", { text: `Good ${hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}.` }),
      h("p", { text: "Pick a page on the left to edit it. Changes go live as soon as you save." })),
    h("div", { class: "kpis" },
      kpi("#/inbox", "Unread messages", d.messages.unread, `${d.messages.total} in total`),
      kpi("#/section/projects", "Projects", d.projects.published, `${d.projects.total - d.projects.published} draft(s)`),
      kpi("#/section/posts", "Published articles", d.posts.published, `${d.posts.total - d.posts.published} draft(s)`),
      kpi("#/media", "Uploaded files", d.media, "in the media library")),
    h("div", { class: "two-col" },
      h("div", { class: "panel" },
        h("div", { class: "panel__head" }, h("h2", { text: "Latest messages" }), h("a", { href: "#/inbox", class: "btn btn--sm", text: "Open inbox" })),
        d.recentMessages.length
          ? h("ul", { class: "list" }, d.recentMessages.map((m) => h("li", {},
              m.is_read ? h("span", { style: { width: "8px" } }) : h("span", { class: "dot", title: "Unread" }),
              h("div", { class: "grow" }, h("div", { class: "title", text: m.name }), h("div", { class: "sub", text: m.subject })),
              h("span", { class: "sub", text: when(m.created_at) }))))
          : h("div", { class: "empty", text: "No messages yet. They'll appear here when visitors use the contact form." })),
      h("div", { class: "grid" },
        h("div", { class: "panel" },
          h("div", { class: "panel__head" }, h("h2", { text: "Quick edit" })),
          h("div", { class: "quick" },
            ["home", "projects", "about", "posts", "settings"].map((k) => {
              const s = state.sections.find((x) => x.key === k);
              return s ? h("a", { href: `#/section/${k}` }, svg(s.icon), h("span", { text: s.label })) : null;
            }))),
        h("div", { class: "panel" },
          h("div", { class: "panel__head" }, h("h2", { text: "Recent edits" })),
          d.edits.length
            ? h("ul", { class: "list" }, d.edits.map((e) => h("li", {},
                h("div", { class: "grow" }, h("a", { class: "title", href: `#/section/${e.key}`, text: sectionLabel(e.key) }), h("div", { class: "sub", text: e.updated_by || "" })),
                h("span", { class: "sub", text: when(e.updated_at) }))))
            : h("div", { class: "empty", text: "Nothing edited yet." })))));
}

/* ================= Section editor ================= */
const openItems = new WeakMap();

function blank(fields) {
  const o = {};
  for (const f of fields) {
    if (f.type === "list") o[f.key] = [];
    else if (f.type === "group") o[f.key] = blank(f.fields);
    else if (f.type === "boolean") o[f.key] = false;
    else if (f.type === "number") o[f.key] = 0;
    else o[f.key] = "";
  }
  return o;
}

function markDirty() {
  const ed = state.editor;
  if (!ed) return;
  state.dirty = JSON.stringify(ed.data) !== ed.saved;
  const st = document.getElementById("save-state");
  const btn = document.getElementById("save-btn");
  if (st) { st.textContent = state.dirty ? "Unsaved changes" : ed.updatedText; st.classList.toggle("is-dirty", state.dirty); }
  if (btn) btn.disabled = !state.dirty;
}

async function viewEditor(key) {
  const section = state.sections.find((s) => s.key === key);
  if (!section) throw new Error("That section doesn't exist.");
  const res = await api("GET", `/content/${key}`);
  state.editor = { key, section, data: res.data || {}, saved: JSON.stringify(res.data || {}), updatedText: res.updated_by && res.updated_by !== "seed" ? `Saved ${when(res.updated_at)}` : "No changes yet" };
  setTop(section.label, section.description, [
    h("span", { class: "save-state", id: "save-state", text: state.editor.updatedText }),
    h("button", { class: "btn", title: "Version history", onclick: () => openHistory(key) }, svg("history"), h("span", { text: "History" })),
    section.url ? h("a", { class: "btn", href: section.url, target: "_blank", rel: "noopener" }, svg("external"), h("span", { text: "View" })) : null,
    h("button", { class: "btn btn--gold", id: "save-btn", disabled: true, onclick: saveEditor, title: "Save (Ctrl+S)", text: "Save changes" }),
  ]);
  renderEditorBody();
}

function renderEditorBody() {
  const ed = state.editor;
  itemHeadUpdaters.clear();
  const content = clear(document.getElementById("content"));
  content.append(renderTop(ed.section.fields, ed.data));
}

async function saveEditor() {
  const ed = state.editor;
  if (!ed || !state.dirty) return;
  const btn = document.getElementById("save-btn");
  btn.disabled = true; btn.textContent = "Saving…";
  try {
    const r = await api("PUT", `/content/${ed.key}`, { data: ed.data });
    ed.data = r.data; ed.saved = JSON.stringify(r.data); ed.updatedText = "Saved just now";
    state.dirty = false;
    renderEditorBody();
    markDirty();
    toast("Saved. Your changes are live.");
  } catch (e) {
    toast(e.message, "error");
    btn.disabled = false;
  } finally {
    btn.textContent = "Save changes";
  }
}

/* Top level: groups and lists become panels; loose fields share a panel. */
function renderTop(fields, obj) {
  const wrap = h("div");
  let loose = null;
  for (const f of fields) {
    if (f.type === "group" || f.type === "list") {
      loose = null;
      if (f.type === "group") wrap.append(renderGroup(f, obj, true));
      else wrap.append(h("section", { class: "panel fieldset" },
        h("div", { class: "fieldset__head" }, h("span", { text: f.label }), f.help ? h("span", { class: "fieldset__help", text: `· ${f.help}` }) : null),
        h("div", { class: "fieldset__body", style: { borderTop: "1px solid var(--line)" } }, renderList(f, obj, true))));
    } else {
      if (!loose) { loose = h("div", { class: "fieldset__body" }); wrap.append(h("section", { class: "panel fieldset" }, loose)); }
      loose.append(renderField(f, obj));
    }
  }
  return wrap;
}

function renderGroup(f, obj, top) {
  if (!obj[f.key] || typeof obj[f.key] !== "object") obj[f.key] = blank(f.fields);
  const body = h("div", { class: "fieldset__body" });
  for (const sub of f.fields) body.append(renderField(sub, obj[f.key]));
  const det = h("details", { class: `${top ? "panel " : ""}fieldset`, open: !f.collapsed },
    h("summary", {}, h("span", { text: f.label }), f.help ? h("span", { class: "fieldset__help", text: f.help }) : null),
    body);
  return det;
}

function renderField(f, obj) {
  if (f.type === "group") return renderGroup(f, obj, false);
  if (f.type === "list") return renderList(f, obj, false);
  const id = `f-${Math.random().toString(36).slice(2, 9)}`;
  const set = (v) => { obj[f.key] = v; markDirty(); };
  const val = obj[f.key] ?? "";
  const help = f.help ? h("div", { class: "field__help", text: f.help }) : null;
  let control;

  switch (f.type) {
    case "textarea":
      control = h("textarea", { class: "textarea", id, rows: f.rows || 3, value: val, oninput: (e) => set(e.target.value) });
      break;
    case "markdown": {
      const ta = h("textarea", { class: "textarea textarea--md", id, rows: f.rows || 8, value: val, oninput: (e) => set(e.target.value) });
      const wrapSel = (before, after = before, ph = "text") => {
        const { selectionStart: s, selectionEnd: e2, value } = ta;
        const sel = value.slice(s, e2) || ph;
        ta.setRangeText(before + sel + after, s, e2, "end");
        ta.focus(); set(ta.value);
      };
      const linePrefix = (p) => {
        const s = ta.value.lastIndexOf("\n", ta.selectionStart - 1) + 1;
        ta.setRangeText(p, s, s, "end"); ta.focus(); set(ta.value);
      };
      control = h("div", {},
        h("div", { class: "md-tools" },
          h("button", { type: "button", title: "Bold", text: "B", onclick: () => wrapSel("**") }),
          h("button", { type: "button", title: "Italic", style: { fontStyle: "italic" }, text: "I", onclick: () => wrapSel("*") }),
          h("button", { type: "button", title: "Heading", text: "H", onclick: () => linePrefix("## ") }),
          h("button", { type: "button", title: "Bulleted list", text: "•", onclick: () => linePrefix("- ") }),
          h("button", { type: "button", title: "Link", onclick: () => {
            const url = window.prompt("Link address (https://…)");
            if (url) wrapSel("[", `](${url})`, "link text");
          } }, svg("link")),
          h("span", { class: "hint", text: "Blank line = new paragraph" })),
        ta);
      break;
    }
    case "boolean":
      return h("div", { class: "field" },
        h("label", { class: "switch" },
          h("input", { type: "checkbox", checked: !!obj[f.key], onchange: (e) => { set(e.target.checked); refreshItemHeads(); } }),
          h("span", { class: "switch__track" }), h("span", { text: f.label })),
        help);
    case "number":
      control = h("input", { class: "input", id, type: "number", value: val, style: { maxWidth: "180px" }, oninput: (e) => set(e.target.value === "" ? 0 : Number(e.target.value)) });
      break;
    case "color": {
      const text = h("input", { class: "input", value: val, placeholder: "#000000", style: { maxWidth: "140px" }, oninput: (e) => { set(e.target.value); if (/^#[0-9a-f]{6}$/i.test(e.target.value)) pick.value = e.target.value; } });
      const pick = h("input", { type: "color", id, value: /^#[0-9a-f]{6}$/i.test(val) ? val : "#000000", oninput: (e) => { text.value = e.target.value; set(e.target.value); } });
      control = h("div", { class: "color" }, pick, text);
      break;
    }
    case "select":
      control = h("select", { class: "select", id, style: { maxWidth: "260px" }, onchange: (e) => set(e.target.value) },
        (f.options || []).map((o) => h("option", { value: o, text: o, selected: o === val })));
      break;
    case "image":
    case "file":
      control = mediaField(f, obj, id);
      break;
    default:
      control = h("input", {
        class: "input", id, value: val,
        type: f.type === "email" ? "email" : f.type === "url" ? "url" : "text",
        placeholder: f.type === "url" ? "https://" : f.key === "slug" ? "Created automatically from the title" : "",
        oninput: (e) => set(e.target.value),
      });
  }
  return h("div", { class: "field" }, h("label", { for: id, text: f.label }), control, help);
}

function mediaField(f, obj, id) {
  const thumb = h("div", { class: "media-thumb" });
  const input = h("input", { class: "input", id, value: obj[f.key] || "", placeholder: f.type === "image" ? "No image" : "No file", oninput: (e) => { obj[f.key] = e.target.value; paint(); markDirty(); } });
  const paint = () => {
    clear(thumb);
    const v = obj[f.key];
    thumb.classList.toggle("media-thumb--dark", !!v && /logo|cutout/i.test(v));
    if (!v) thumb.append(f.type === "image" ? "No image" : "No file");
    else if (/\.pdf$/i.test(v)) thumb.append(h("strong", { text: "PDF", style: { color: "var(--danger)" } }));
    else thumb.append(h("img", { src: v, alt: "" }));
  };
  paint();
  const setVal = (url) => { obj[f.key] = url; input.value = url; paint(); markDirty(); };
  return h("div", { class: "media-field" }, thumb,
    h("div", { class: "grow" }, input,
      h("div", { class: "row" },
        h("button", { type: "button", class: "btn btn--sm", onclick: async () => { const u = await mediaPicker(f.type); if (u) setVal(u); } }, svg("image"), h("span", { text: "Choose…" })),
        obj[f.key] ? h("button", { type: "button", class: "btn btn--sm btn--ghost", text: "Remove", onclick: (e) => { setVal(""); e.target.remove(); } }) : null)));
}

/* Lists of items */
const itemHeadUpdaters = new Set();
function refreshItemHeads() { itemHeadUpdaters.forEach((fn) => fn()); }

function renderList(f, obj, top) {
  if (!Array.isArray(obj[f.key])) obj[f.key] = [];
  const arr = obj[f.key];
  const box = h("div", { class: "list-field" });
  const rerender = () => { const n = renderList(f, obj, top); box.replaceWith(n); markDirty(); };

  if (!top) box.append(h("div", { class: "list-field__head" }, h("span", { class: "field__label", text: f.label }), f.help ? h("span", { class: "field__help", text: f.help }) : null));
  if (!arr.length) box.append(h("div", { class: "list-empty", text: "Nothing here yet." }));

  arr.forEach((item, i) => {
    if (typeof item !== "object" || item === null) arr[i] = item = {};
    const isOpen = openItems.get(item) || false;
    const title = h("span", { class: "item__title" });
    const tags = h("span", { style: { display: "flex", gap: ".3rem" } });
    const paintHead = () => {
      clear(title).append(plain(item[f.itemLabel]) || h("span", { class: "muted", text: "Untitled" }));
      clear(tags);
      if ("featured" in item && item.featured) tags.append(h("span", { class: "item__tag", text: "Home" }));
      if ("published" in item) tags.append(h("span", { class: `item__tag ${item.published ? "item__tag--ok" : ""}`, text: item.published ? "Published" : "Draft" }));
    };
    paintHead();
    itemHeadUpdaters.add(paintHead);
    const act = (icon, label, fn, cls = "") => h("button", { type: "button", class: `btn btn--ghost btn--icon ${cls}`, title: label, "aria-label": label, onclick: (e) => { e.stopPropagation(); fn(); } }, svg(icon));
    const body = h("div", { class: "item__body", hidden: !isOpen });
    if (isOpen) for (const sub of f.fields) body.append(renderField(sub, item));
    body.addEventListener("input", paintHead);
    const el = h("div", { class: `item ${isOpen ? "is-open" : ""}` },
      h("div", { class: "item__head", onclick: () => {
          const now = !openItems.get(item);
          openItems.set(item, now);
          el.classList.toggle("is-open", now);
          body.hidden = !now;
          if (now && !body.firstChild) for (const sub of f.fields) body.append(renderField(sub, item));
        } },
        h("span", { class: "item__chev" }), h("span", { class: "item__num", text: i + 1 }), title, tags,
        h("span", { class: "item__actions" },
          act("up", "Move up", () => { if (i > 0) { [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; rerender(); } }),
          act("down", "Move down", () => { if (i < arr.length - 1) { [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]]; rerender(); } }),
          act("copy", "Duplicate", () => {
            const copy = structuredClone(item);
            if ("slug" in copy) copy.slug = "";
            if ("published" in copy) copy.published = false;
            if (f.itemLabel && copy[f.itemLabel]) copy[f.itemLabel] = `${copy[f.itemLabel]} (copy)`;
            arr.splice(i + 1, 0, copy); openItems.set(copy, true); rerender();
          }),
          act("trash", "Delete", async () => {
            const name = plain(item[f.itemLabel]) || "this item";
            if (await confirmBox("Delete item?", `“${name}” will be removed when you save. You can bring it back from History.`, { ok: "Delete", danger: true })) { arr.splice(i, 1); rerender(); }
          }, "btn--danger"))),
      body);
    box.append(el);
  });

  box.append(h("button", { type: "button", class: "btn btn--sm add-btn", onclick: () => {
      const item = blank(f.fields);
      arr.push(item); openItems.set(item, true); rerender();
    } }, svg("plus"), h("span", { text: `Add ${f.label.replace(/s$/, "").toLowerCase()}` })));
  return box;
}

/* ================= History ================= */
async function openHistory(key) {
  const { revisions } = await api("GET", `/content/${key}/revisions`);
  const close = () => { drawer.remove(); backdrop.remove(); };
  const backdrop = h("div", { class: "overlay", style: { background: "rgba(15,14,12,.25)" }, onclick: close });
  const drawer = h("aside", { class: "drawer", role: "dialog", "aria-label": "Version history" },
    h("div", { class: "modal__head" }, h("h2", { text: "Version history" }), h("button", { class: "btn btn--ghost btn--icon", "aria-label": "Close", onclick: close }, svg("x"))),
    h("div", { class: "modal__body", style: { padding: 0 } },
      h("p", { class: "muted", style: { padding: "1rem 1.25rem 0", margin: 0 }, text: "Each save keeps the previous version. Load one to review it in the editor, then save to make it live again." }),
      revisions.length
        ? h("ul", { class: "list mt" }, revisions.map((r) => h("li", {},
            h("div", { class: "grow" }, h("div", { class: "title", text: when(r.created_at) }), h("div", { class: "sub", text: r.created_by === "seed" ? "Original content" : `Before a save by ${r.created_by || "unknown"}` })),
            h("button", { class: "btn btn--sm", text: "Load", onclick: async () => {
              if (state.dirty && !(await confirmBox("Replace your edits?", "Loading this version replaces your unsaved changes in the editor.", { ok: "Load version" }))) return;
              const rev = await api("GET", `/revisions/${r.id}`);
              state.editor.data = rev.data;
              renderEditorBody(); markDirty(); close();
              toast("Older version loaded. Review it, then save to make it live.");
            } }))))
        : h("div", { class: "empty", text: "No earlier versions yet. They appear after your first save." })));
  document.body.append(backdrop, drawer);
}

/* ================= Media ================= */
const UPLOAD_OK = /\.(png|jpe?g|webp|gif|pdf)$/i;
const UPLOAD_MAX = 15 * 1024 * 1024;

/* With Vercel Blob, each file goes straight from the browser to Blob storage using a
   one-file token from the server (serverless functions can't receive bodies over 4.5 MB),
   then the server checks the file's signature. Without Blob, files are posted to the server. */
async function uploadDirect(files) {
  const saved = [];
  const rejected = [];
  let put = null;
  for (const f of files) {
    if (!UPLOAD_OK.test(f.name) || f.size > UPLOAD_MAX) { rejected.push(f.name); continue; }
    const t = await api("POST", "/media/token", { name: f.name, size: f.size });
    if (!t.direct) return null; // server stores files itself
    put ||= (await import("./vendor/blob-client.js")).put;
    await put(t.pathname, f, { access: "public", token: t.token, contentType: t.contentType });
    try { saved.push(await api("POST", "/media/verify", { name: t.name })); }
    catch (e) { if (e.body?.rejected) rejected.push(f.name); else throw e; }
  }
  return { files: saved, rejected };
}

async function uploadFiles(fileList) {
  const files = [...fileList];
  let r = await uploadDirect(files);
  if (!r) {
    const fd = new FormData();
    for (const f of files) fd.append("files", f);
    r = await api("POST", "/media", fd);
  }
  if (r.rejected?.length) toast(`Skipped (not a valid file): ${r.rejected.join(", ")}`, "error");
  if (!r.files.length) throw new Error("No valid files. Allowed: PNG, JPG, WEBP, GIF, PDF (max 15 MB each).");
  toast(`${r.files.length} file(s) uploaded.`);
  return r.files;
}

function dropzone(onFiles, accept) {
  const input = h("input", { type: "file", multiple: true, accept, hidden: true, onchange: () => { if (input.files.length) onFiles(input.files); input.value = ""; } });
  const dz = h("div", { class: "dropzone",
      ondragover: (e) => { e.preventDefault(); dz.classList.add("is-over"); },
      ondragleave: () => dz.classList.remove("is-over"),
      ondrop: (e) => { e.preventDefault(); dz.classList.remove("is-over"); if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files); } },
    input,
    h("div", {}, svg("upload")),
    h("div", {}, h("strong", { text: "Drag files here" }), " or ", h("button", { type: "button", class: "btn btn--sm", text: "Browse…", onclick: () => input.click() })),
    h("div", { class: "muted", style: { fontSize: "12px", marginTop: ".35rem" }, text: "PNG, JPG, WEBP, GIF or PDF · up to 15 MB each" }));
  dz.querySelector("svg").style.cssText = "width:26px;height:26px;color:var(--gold-ink)";
  return dz;
}

function tileImg(f) {
  return h("div", { class: "tile__img" }, /\.pdf$/i.test(f.name) ? h("span", { class: "file-ico", text: "PDF" }) : h("img", { src: f.url, alt: "", loading: "lazy" }));
}

async function viewMedia() {
  setTop("Media library", "Upload and manage images and documents");
  const content = clear(document.getElementById("content"));
  let tab = "uploads";
  const grid = h("div", { class: "media-grid" });
  const tabs = h("div", { class: "tabs" });
  let files = [];
  const load = async () => { files = (await api("GET", "/media")).files; paint(); };
  const paint = () => {
    clear(tabs).append(
      h("button", { class: tab === "uploads" ? "is-active" : "", text: `Uploaded (${files.filter((f) => !f.builtIn).length})`, onclick: () => { tab = "uploads"; paint(); } }),
      h("button", { class: tab === "builtin" ? "is-active" : "", text: `Built-in (${files.filter((f) => f.builtIn).length})`, onclick: () => { tab = "builtin"; paint(); } }));
    const list = files.filter((f) => (tab === "builtin" ? f.builtIn : !f.builtIn));
    clear(grid);
    if (!list.length) grid.append(h("div", { class: "empty", style: { gridColumn: "1/-1" }, text: tab === "uploads" ? "No uploads yet. Drop files above to add some." : "No built-in files." }));
    for (const f of list) {
      grid.append(h("div", { class: "tile" }, f.builtIn ? h("span", { class: "tile__badge", text: "Built-in" }) : null, tileImg(f),
        h("div", { class: "tile__meta" }, h("span", { class: "tile__name", title: f.name, text: f.name }), h("span", { class: "tile__size", text: bytes(f.size) })),
        h("div", { class: "tile__actions" },
          h("button", { class: "btn btn--sm btn--ghost btn--icon", title: "Copy address", "aria-label": "Copy address", onclick: async () => { await navigator.clipboard.writeText(f.url); toast("Address copied."); } }, svg("link")),
          h("a", { class: "btn btn--sm btn--ghost btn--icon", href: f.url, target: "_blank", rel: "noopener", title: "Open", "aria-label": "Open" }, svg("external")),
          f.builtIn ? null : h("button", { class: "btn btn--sm btn--ghost btn--icon btn--danger", title: "Delete", "aria-label": "Delete", onclick: () => del(f) }, svg("trash")))));
    }
  };
  const del = async (f) => {
    if (!(await confirmBox("Delete file?", `“${f.name}” will be permanently deleted.`, { ok: "Delete", danger: true }))) return;
    try { await api("DELETE", `/media/${encodeURIComponent(f.name)}`); }
    catch (e) {
      if (e.status !== 409) return toast(e.message, "error");
      if (!(await confirmBox("File is in use", `${e.message} Deleting it will leave an empty image there. Delete anyway?`, { ok: "Delete anyway", danger: true }))) return;
      await api("DELETE", `/media/${encodeURIComponent(f.name)}?force=1`);
    }
    toast("File deleted."); load();
  };
  content.append(dropzone(async (fl) => { try { await uploadFiles(fl); tab = "uploads"; load(); } catch (e) { toast(e.message, "error"); } }, "image/png,image/jpeg,image/webp,image/gif,application/pdf"), tabs, grid);
  await load();
}

function mediaPicker(kind) {
  return new Promise(async (resolve) => {
    let files = [];
    let tab = "uploads";
    let chosen = null;
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; close(); resolve(v); } };
    const grid = h("div", { class: "media-grid" });
    const tabs = h("div", { class: "tabs" });
    const useBtn = h("button", { class: "btn btn--primary", text: "Use selected", disabled: true, onclick: () => done(chosen) });
    const fits = (f) => kind === "file" || !/\.pdf$/i.test(f.name);
    const paint = () => {
      clear(tabs).append(
        h("button", { class: tab === "uploads" ? "is-active" : "", text: "Uploaded", onclick: () => { tab = "uploads"; paint(); } }),
        h("button", { class: tab === "builtin" ? "is-active" : "", text: "Built-in", onclick: () => { tab = "builtin"; paint(); } }));
      const list = files.filter((f) => fits(f) && (tab === "builtin" ? f.builtIn : !f.builtIn));
      clear(grid);
      if (!list.length) grid.append(h("div", { class: "empty", style: { gridColumn: "1/-1" }, text: "No files here yet. Upload one above." }));
      for (const f of list) {
        const t = h("button", { type: "button", class: `tile ${chosen === f.url ? "is-selected" : ""}`, onclick: () => { chosen = f.url; useBtn.disabled = false; paint(); }, ondblclick: () => done(f.url) },
          tileImg(f), h("div", { class: "tile__meta" }, h("span", { class: "tile__name", text: f.name }), h("span", { class: "tile__size", text: bytes(f.size) })));
        grid.append(t);
      }
    };
    const load = async () => { files = (await api("GET", "/media")).files; paint(); };
    const close = modal({
      title: kind === "file" ? "Choose a file" : "Choose an image",
      body: [dropzone(async (fl) => {
        try { const up = await uploadFiles(fl); tab = "uploads"; chosen = up[0]?.url || null; useBtn.disabled = !chosen; await load(); } catch (e) { toast(e.message, "error"); }
      }, kind === "file" ? "image/*,application/pdf" : "image/png,image/jpeg,image/webp,image/gif"), tabs, grid],
      foot: [h("button", { class: "btn", text: "Cancel", onclick: () => done(null) }), useBtn],
    });
    // Resolve null if the modal is closed another way (Esc / backdrop).
    const obs = new MutationObserver(() => { if (!document.body.contains(grid)) { obs.disconnect(); if (!settled) { settled = true; resolve(null); } } });
    obs.observe(document.body, { childList: true });
    await load();
  });
}

/* ================= Inbox ================= */
async function viewInbox() {
  setTop("Inbox", "Messages sent through the contact form");
  const content = clear(document.getElementById("content"));
  let { messages } = await api("GET", "/messages");
  let current = null;
  const listEl = h("div", { class: "inbox__list" });
  const viewEl = h("div", { class: "inbox__view" });
  const paintList = () => {
    clear(listEl);
    if (!messages.length) listEl.append(h("div", { class: "empty", text: "No messages yet." }));
    for (const m of messages) {
      listEl.append(h("button", { class: `inbox__item ${m.is_read ? "" : "is-unread"} ${current?.id === m.id ? "is-active" : ""}`, onclick: () => open(m) },
        h("div", { class: "inbox__row" }, h("span", { class: "inbox__from", text: m.name }), h("span", { class: "inbox__date", text: when(m.created_at) })),
        h("span", { class: "inbox__subject", text: m.subject || "(no subject)" })));
    }
  };
  const paintView = () => {
    clear(viewEl);
    if (!current) { viewEl.append(h("div", { class: "empty", style: { paddingTop: "6rem" }, text: messages.length ? "Select a message to read it." : "When visitors use the contact form, their messages appear here." })); return; }
    const m = current;
    const reply = `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent("Re: " + (m.subject || "Your message"))}`;
    viewEl.append(
      h("div", { class: "row", style: { justifyContent: "space-between", flexWrap: "wrap" } },
        h("h2", { text: m.subject || "(no subject)" }),
        h("div", { class: "row" },
          h("a", { class: "btn btn--gold btn--sm", href: reply }, svg("reply"), h("span", { text: "Reply" })),
          h("button", { class: "btn btn--sm", text: "Mark unread", onclick: async () => { await api("PATCH", `/messages/${m.id}`, { is_read: 0 }); m.is_read = 0; current = null; paintList(); paintView(); refreshUnread(); } }),
          h("button", { class: "btn btn--sm btn--danger", onclick: async () => {
            if (!(await confirmBox("Delete message?", "This message will be permanently deleted.", { ok: "Delete", danger: true }))) return;
            await api("DELETE", `/messages/${m.id}`);
            messages = messages.filter((x) => x.id !== m.id); current = null; paintList(); paintView(); refreshUnread(); toast("Message deleted.");
          } }, svg("trash"), h("span", { text: "Delete" })))),
      h("dl", { class: "msg-meta" },
        h("dt", { text: "From" }), h("dd", { text: m.name }),
        h("dt", { text: "Email" }), h("dd", {}, h("a", { href: `mailto:${m.email}`, text: m.email })),
        m.company ? [h("dt", { text: "Company" }), h("dd", { text: m.company })] : null,
        h("dt", { text: "Received" }), h("dd", { text: new Date(m.created_at.replace(" ", "T") + "Z").toLocaleString() }),
        m.page ? [h("dt", { text: "Sent from" }), h("dd", { text: m.page })] : null),
      h("div", { class: "msg-body", text: m.message }));
  };
  const open = async (m) => {
    current = m;
    if (!m.is_read) { m.is_read = 1; api("PATCH", `/messages/${m.id}`, { is_read: 1 }).then(refreshUnread).catch(() => {}); }
    paintList(); paintView();
  };
  content.append(h("div", { class: "panel inbox" }, listEl, viewEl));
  paintList(); paintView();
}

/* ================= Account ================= */
async function viewAccount() {
  setTop("Account", "Sign-in details and backups");
  const content = clear(document.getElementById("content"));
  const msg = (box, text, ok) => { clear(box).append(h("div", { class: `alert ${ok ? "alert--ok" : "alert--error"}`, text })); };

  const pwBox = h("div");
  const cur = h("input", { class: "input", type: "password", id: "a-cur", autocomplete: "current-password", required: true });
  const nw = h("input", { class: "input", type: "password", id: "a-new", autocomplete: "new-password", minLength: 10, required: true });
  const nw2 = h("input", { class: "input", type: "password", id: "a-new2", autocomplete: "new-password", required: true });
  const pwForm = h("form", { class: "fieldset__body", onsubmit: async (e) => {
      e.preventDefault();
      if (nw.value !== nw2.value) return msg(pwBox, "The new passwords don't match.");
      try { await api("POST", "/account/password", { current: cur.value, next: nw.value }); pwForm.reset(); msg(pwBox, "Password changed. Other devices have been signed out.", true); }
      catch (ex) { msg(pwBox, ex.message); }
    } },
    pwBox,
    h("div", { class: "field" }, h("label", { for: "a-cur", text: "Current password" }), cur),
    h("div", { class: "field" }, h("label", { for: "a-new", text: "New password" }), nw, h("div", { class: "field__help", text: "At least 10 characters. A short phrase is easier to remember and harder to guess." })),
    h("div", { class: "field" }, h("label", { for: "a-new2", text: "Repeat new password" }), nw2),
    h("div", {}, h("button", { class: "btn btn--primary", type: "submit", text: "Change password" })));

  const emBox = h("div");
  const em = h("input", { class: "input", type: "email", id: "a-email", value: state.user?.email || "", required: true });
  const emPw = h("input", { class: "input", type: "password", id: "a-empw", autocomplete: "current-password", required: true });
  const emForm = h("form", { class: "fieldset__body", onsubmit: async (e) => {
      e.preventDefault();
      try { const r = await api("POST", "/account/email", { email: em.value, password: emPw.value }); state.user.email = r.email; emPw.value = ""; msg(emBox, "Sign-in email updated.", true); document.querySelector(".side__user").textContent = r.email; }
      catch (ex) { msg(emBox, ex.message); }
    } },
    emBox,
    h("div", { class: "field" }, h("label", { for: "a-email", text: "Sign-in email" }), em),
    h("div", { class: "field" }, h("label", { for: "a-empw", text: "Confirm with your password" }), emPw),
    h("div", {}, h("button", { class: "btn btn--primary", type: "submit", text: "Update email" })));

  content.append(
    h("section", { class: "panel fieldset" }, h("div", { class: "fieldset__head", style: { borderBottom: "1px solid var(--line)" }, text: "Change password" }), pwForm),
    h("section", { class: "panel fieldset" }, h("div", { class: "fieldset__head", style: { borderBottom: "1px solid var(--line)" }, text: "Sign-in email" }), emForm),
    h("section", { class: "panel fieldset" }, h("div", { class: "fieldset__head", style: { borderBottom: "1px solid var(--line)" }, text: "Backup" }),
      h("div", { class: "fieldset__body" },
        h("p", { style: { margin: 0, color: "var(--ink-2)" }, text: "Download a copy of all the site's text and settings as a JSON file. Uploaded images are stored separately in the server's data volume." }),
        h("div", {}, h("a", { class: "btn", href: "/admin/api/export", download: "" }, svg("download"), h("span", { text: "Download content backup" }))))));
}

/* ================= Boot ================= */
(async function boot() {
  try {
    state.user = await api("GET", "/me");
    await start();
  } catch (e) {
    renderLogin(!!e.body?.setupNeeded);
  }
})();
