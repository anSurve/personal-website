/* Dry Days: mark each day as dry (+$10 saved) or drank ($10 spent), from
   7 December 2026. Signed-in only; days are stored per account through
   PUT/GET /progress/dry-days (see backend/src/functions/dry_days.py). */
(() => {
"use strict";

const APP = "dry-days";
const START = "2026-12-07";
const AMOUNT = 10;
const auth = window.SiteAuth;
const root = document.getElementById("app");

// ---------- Dates (always the person's local calendar day) ----------

const pad = n => String(n).padStart(2, "0");
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const todayId = () => iso(new Date());
const longDate = s => parse(s).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
const shortDate = s => parse(s).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
const money = n => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
function allDays() { const out = []; for (let d = START, t = todayId(); d <= t; d = addDays(d, 1)) out.push(d); return out; }

// ---------- State and saving ----------

const state = { status: "loading", days: {}, saved: {}, error: "", userSub: null };
let queue = {}, timer = null, saving = null;

const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const user = () => (auth && auth.isSignedIn() && auth.user()) || null;

async function load() {
  state.status = "loading"; render();
  try {
    const res = await auth.apiFetch(`/progress/${APP}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.days = { ...data.days }; state.saved = { ...data.days };
    state.status = "ready"; state.error = "";
  } catch (e) {
    state.status = "error"; state.error = "Couldn't load your days. Check your connection and try again.";
  }
  render();
}

function mark(day, status) {
  if (day < START || day > todayId()) return;
  if (status) state.days[day] = status; else delete state.days[day];
  queue[day] = status || null;
  state.error = "";
  render();
  clearTimeout(timer);
  timer = setTimeout(flush, 350); // batch quick taps into one save
}

async function flush() {
  if (saving || !Object.keys(queue).length) return;
  const changes = queue; queue = {};
  saving = (async () => {
    try {
      const res = await auth.apiFetch(`/progress/${APP}`, { method: "PUT", body: JSON.stringify({ changes }) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      state.saved = { ...data.days };
      // Keep anything tapped while this save was in flight.
      state.days = { ...data.days };
      for (const [d, s] of Object.entries(queue)) { if (s) state.days[d] = s; else delete state.days[d]; }
    } catch (e) {
      // Put the failed days back the way the server has them.
      for (const d of Object.keys(changes)) {
        if (d in queue) continue;
        if (state.saved[d]) state.days[d] = state.saved[d]; else delete state.days[d];
      }
      state.error = "That change didn't save. Check your connection and tap the day again.";
    }
  })();
  await saving; saving = null;
  render();
  if (Object.keys(queue).length) flush();
}

window.addEventListener("beforeunload", e => { if (saving || Object.keys(queue).length) { flush(); e.preventDefault(); } });

// ---------- Numbers ----------

function totals() {
  const days = allDays();
  let dry = 0, drank = 0;
  for (const d of days) { if (state.days[d] === "dry") dry++; else if (state.days[d] === "drank") drank++; }
  // Streak of dry days ending today, or yesterday if today isn't marked yet.
  let streak = 0, d = todayId();
  if (!state.days[d]) d = addDays(d, -1);
  while (d >= START && state.days[d] === "dry") { streak++; d = addDays(d, -1); }
  const open = days.filter(x => !state.days[x] && x !== todayId());
  return { dry, drank, saved: dry * AMOUNT, spent: drank * AMOUNT, net: (dry - drank) * AMOUNT, streak, open, total: days.length };
}

// ---------- Rendering ----------

const ICON = {
  dry: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  drank: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10l-1.2 9.2a3.8 3.8 0 0 1-7.6 0z"/><path d="M12 16v5M8.5 21h7"/></svg>',
};

function choiceButtons(day, size) {
  const s = state.days[day];
  return `<div class="dd-choices ${size}">
    <button type="button" class="dd-choice dry" data-day="${day}" data-set="dry" aria-pressed="${s === "dry"}">
      ${ICON.dry}<span><b>Stayed dry</b><small>+${money(AMOUNT)} saved</small></span></button>
    <button type="button" class="dd-choice drank" data-day="${day}" data-set="drank" aria-pressed="${s === "drank"}">
      ${ICON.drank}<span><b>Had a drink</b><small>${money(AMOUNT)} spent</small></span></button>
  </div>`;
}

function calendar() {
  const today = todayId();
  const first = parse(START), last = parse(today);
  const months = [];
  for (let y = last.getFullYear(), m = last.getMonth(); y > first.getFullYear() || (y === first.getFullYear() && m >= first.getMonth()); m--) {
    if (m < 0) { m = 11; y--; }
    months.push([y, m]);
  }
  const heads = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(d => `<span class="dd-wd" aria-hidden="true">${d}</span>`).join("");
  return months.map(([y, m]) => {
    const name = new Date(y, m, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const lead = (new Date(y, m, 1).getDay() + 6) % 7; // Monday first
    const count = new Date(y, m + 1, 0).getDate();
    let cells = "";
    for (let i = 0; i < lead; i++) cells += '<span class="dd-cell blank"></span>';
    for (let n = 1; n <= count; n++) {
      const id = `${y}-${pad(m + 1)}-${pad(n)}`;
      if (id < START || id > today) { cells += `<span class="dd-cell off">${n}</span>`; continue; }
      const s = state.days[id];
      const label = `${longDate(id)}: ${s === "dry" ? "dry" : s === "drank" ? "had a drink" : "not marked"}`;
      cells += `<button type="button" class="dd-cell ${s || "open"}${id === today ? " today" : ""}" data-pick="${id}" aria-label="${label}">
        <span class="n">${n}</span>${s ? ICON[s] : ""}</button>`;
    }
    return `<section class="dd-month"><h3>${name}</h3><div class="dd-grid">${heads}${cells}</div></section>`;
  }).join("");
}

function render() {
  if (!auth || !auth.enabled) {
    root.innerHTML = `<div class="dd-card dd-gate"><p>Sign-in isn't available right now, so Dry Days can't load. Please try again later.</p></div>`;
    return;
  }
  if (!user()) {
    root.innerHTML = `<div class="dd-card dd-gate">
      <h2>Sign in to track your dry days</h2>
      <p>Your days are saved to your account, so only you can see them, on any device.</p>
      <div class="dd-gate-actions">
        <button type="button" class="dd-btn primary" data-act="signin">Sign in</button>
        <button type="button" class="dd-btn" data-act="google">Continue with Google</button>
      </div></div>`;
    return;
  }
  if (state.status === "loading") { root.innerHTML = `<p class="dd-muted">Loading your days…</p>`; return; }
  if (state.status === "error") {
    root.innerHTML = `<div class="dd-card dd-gate"><p>${esc(state.error)}</p><button type="button" class="dd-btn primary" data-act="reload">Try again</button></div>`;
    return;
  }

  const t = totals(), today = todayId();
  const todayStatus = state.days[today];
  root.innerHTML = `
    ${state.error ? `<p class="dd-error" role="alert">${esc(state.error)}</p>` : ""}
    <section class="dd-card dd-today">
      <p class="dd-eyebrow">Today · ${esc(longDate(today))}</p>
      <h2>${todayStatus === "dry" ? "Nice. Another dry day." : todayStatus === "drank" ? "Logged. Tomorrow's a fresh start." : "How did today go?"}</h2>
      ${choiceButtons(today, "lg")}
      ${todayStatus ? `<button type="button" class="dd-link" data-day="${today}" data-set="">Clear today</button>` : ""}
    </section>

    <section class="dd-stats" aria-label="Totals since ${esc(longDate(START))}">
      <div class="dd-stat saved"><span class="k">Saved</span><span class="v">${money(t.saved)}</span><span class="s">${t.dry} dry ${t.dry === 1 ? "day" : "days"}</span></div>
      <div class="dd-stat spent"><span class="k">Spent</span><span class="v">${money(t.spent)}</span><span class="s">${t.drank} ${t.drank === 1 ? "day" : "days"} with a drink</span></div>
      <div class="dd-stat net ${t.net < 0 ? "neg" : ""}"><span class="k">Net</span><span class="v">${t.net < 0 ? "−" : t.net > 0 ? "+" : ""}${money(Math.abs(t.net))}</span><span class="s">saved minus spent</span></div>
      <div class="dd-stat streak"><span class="k">Dry streak</span><span class="v">${t.streak}</span><span class="s">${t.streak === 1 ? "day" : "days"} in a row</span></div>
    </section>

    ${t.open.length ? `<section class="dd-card dd-open">
      <h2>${t.open.length === 1 ? "1 day" : `${t.open.length} days`} not marked yet</h2>
      <ul>${t.open.slice().reverse().map(d => `<li><span class="dd-open-day">${esc(shortDate(d))}</span>${choiceButtons(d, "sm")}</li>`).join("")}</ul>
    </section>` : ""}

    <section class="dd-card dd-cal">
      <div class="dd-cal-head"><h2>Calendar</h2>
        <p class="dd-legend"><span class="dry">Dry</span><span class="drank">Drink</span><span class="open">Not marked</span></p></div>
      <p class="dd-muted">Tap a day to mark or change it. Tracking since ${esc(longDate(START))}.</p>
      ${calendar()}
    </section>

    <dialog class="dd-dialog" id="dayDialog" aria-labelledby="dayTitle">
      <form method="dialog">
        <h2 id="dayTitle"></h2>
        <div id="dayChoices"></div>
        <div class="dd-dialog-foot">
          <button type="button" class="dd-link" id="dayClear">Clear this day</button>
          <button class="dd-btn" value="close">Done</button>
        </div>
      </form>
    </dialog>`;
  if (openDay) showDay(openDay, true);
}

let openDay = null;
function showDay(day, keepOpen) {
  const dlg = document.getElementById("dayDialog");
  if (!dlg) return;
  openDay = day;
  document.getElementById("dayTitle").textContent = longDate(day);
  document.getElementById("dayChoices").innerHTML = choiceButtons(day, "lg");
  const clear = document.getElementById("dayClear");
  clear.hidden = !state.days[day]; clear.dataset.day = day; clear.dataset.set = "";
  if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", ""); }
  dlg.onclose = () => { openDay = null; };
  if (!keepOpen) dlg.querySelector(".dd-choice[aria-pressed=true]")?.focus();
}

// ---------- Input ----------

root.addEventListener("click", e => {
  const set = e.target.closest("[data-set]");
  if (set) {
    e.preventDefault();
    const day = set.dataset.day, want = set.dataset.set;
    // Tapping the choice that's already selected leaves it as is; use "Clear" to unmark.
    if (want && state.days[day] === want) return;
    mark(day, want || null);
    return;
  }
  const pick = e.target.closest("[data-pick]");
  if (pick) { showDay(pick.dataset.pick); return; }
  const dlg = e.target.closest("dialog");
  if (dlg && e.target === dlg) { dlg.close(); return; } // tap outside the box closes it
  const act = e.target.closest("[data-act]");
  if (!act) return;
  if (act.dataset.act === "signin") auth.signIn();
  else if (act.dataset.act === "google") auth.signIn({ provider: "Google" });
  else if (act.dataset.act === "reload") load();
});

// ---------- Start ----------

function start() {
  const u = user();
  state.userSub = u ? u.sub : null;
  state.days = {}; state.saved = {}; queue = {};
  if (u) load(); else render();
}
window.addEventListener("siteauth:change", () => { if ((user() || {}).sub !== state.userSub) start(); });
// Roll over to the new day if the page is left open past midnight.
let lastDay = todayId();
setInterval(() => { if (todayId() !== lastDay) { lastDay = todayId(); if (state.status === "ready") render(); } }, 60 * 1000);
start();
})();
