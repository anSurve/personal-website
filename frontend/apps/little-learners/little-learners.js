/* Little Learners: fruits, shapes, letters and numbers for babies and toddlers.
   Everything runs in the browser. Names are read aloud with the browser's own
   speech (Web Speech API); nothing is stored or sent anywhere. */
(() => {
"use strict";

// ---------- Content ----------

const FRUITS = [
  ["🍎", "Apple"], ["🍌", "Banana"], ["🥭", "Mango"], ["🍇", "Grapes"],
  ["🍊", "Orange"], ["🍓", "Strawberry"], ["🍉", "Watermelon"], ["🍍", "Pineapple"],
  ["🍐", "Pear"], ["🍑", "Peach"], ["🍒", "Cherries"], ["🥝", "Kiwi"],
  ["🍋", "Lemon"], ["🫐", "Blueberries"], ["🥥", "Coconut"],
].map(([pic, name]) => ({ id: name, pic, name, say: name, find: `the ${name.toLowerCase()}`, many: /s$/.test(name) }));

// Pictures are Noto Emoji SVGs (Apache 2.0), so they stay sharp at any size and
// look the same on every device. If one can't load, the device's own emoji shows instead.
const NOTO = "https://cdn.jsdelivr.net/gh/googlefonts/noto-emoji@v2.047/svg/emoji_u";
function emo(ch) {
  const code = [...ch].map(c => c.codePointAt(0)).filter(c => c !== 0xfe0f).map(c => c.toString(16)).join("_");
  return `<img src="${NOTO}${code}.svg" alt="" draggable="false" data-e="${ch}" onerror="this.replaceWith(this.dataset.e)">`;
}

// Shapes are drawn as SVG so they look the same on every device.
const SHAPE_PATHS = {
  Circle:    '<circle cx="50" cy="50" r="40"/>',
  Square:    '<rect x="13" y="13" width="74" height="74" rx="6"/>',
  Triangle:  '<path d="M50 10 L91 84 H9 Z" stroke-linejoin="round"/>',
  Rectangle: '<rect x="5" y="25" width="90" height="50" rx="6"/>',
  Oval:      '<ellipse cx="50" cy="50" rx="44" ry="29"/>',
  Star:      '<path d="M50 6 L61.8 37.6 L95.1 38.9 L69 59.4 L77.9 91.6 L50 73 L22.1 91.6 L31 59.4 L4.9 38.9 L38.2 37.6 Z" stroke-linejoin="round"/>',
  Heart:     '<path d="M50 88 C20 68 6 50 6 32 C6 18 17 9 29 9 C38 9 46 14 50 22 C54 14 62 9 71 9 C83 9 94 18 94 32 C94 50 80 68 50 88 Z"/>',
  Diamond:   '<path d="M50 4 L88 50 L50 96 L12 50 Z" stroke-linejoin="round"/>',
  Pentagon:  '<path d="M50 7 L93 38 L76 89 H24 L7 38 Z" stroke-linejoin="round"/>',
  Hexagon:   '<path d="M27 10 H73 L96 50 L73 90 H27 L4 50 Z" stroke-linejoin="round"/>',
  Crescent:  '<path d="M64 8 A43 43 0 1 0 92 70 A35 35 0 1 1 64 8 Z"/>',
};
const SHAPE_COLORS = ["#EF4444", "#3B82F6", "#22C55E", "#F97316", "#A855F7", "#EAB308", "#EC4899", "#14B8A6", "#6366F1", "#84CC16", "#F59E0B"];
const SHAPES = Object.keys(SHAPE_PATHS).map((name, i) => ({
  id: name, name, say: name, find: `the ${name.toLowerCase()}`,
  svg: `<svg class="kl-shape" viewBox="0 0 100 100" aria-hidden="true" style="--c:${SHAPE_COLORS[i]}">${SHAPE_PATHS[name]}</svg>`,
}));

// The letter is spelled out so speech says "bee", not "b" or the word "a".
const XYLOPHONE = '<svg class="kl-xylo" viewBox="0 0 100 100" aria-hidden="true"><rect x="8" y="30" width="84" height="8" rx="3" fill="#8B5E3C"/><rect x="8" y="66" width="84" height="8" rx="3" fill="#8B5E3C"/><rect x="12" y="20" width="12" height="64" rx="4" fill="#EF4444"/><rect x="28" y="24" width="12" height="56" rx="4" fill="#F97316"/><rect x="44" y="28" width="12" height="48" rx="4" fill="#EAB308"/><rect x="60" y="32" width="12" height="40" rx="4" fill="#22C55E"/><rect x="76" y="36" width="12" height="32" rx="4" fill="#3B82F6"/><path d="M30 92 L70 8" stroke="#6B4423" stroke-width="4" stroke-linecap="round"/><circle cx="70" cy="8" r="6" fill="#A855F7"/></svg>';
const LETTER_WORDS = [
  ["A", "ay", "🍎", "Apple"], ["B", "bee", "⚽", "Ball"], ["C", "see", "🐱", "Cat"], ["D", "dee", "🐶", "Dog"],
  ["E", "ee", "🐘", "Elephant"], ["F", "eff", "🐟", "Fish"], ["G", "jee", "🍇", "Grapes"], ["H", "aitch", "🏠", "House"],
  ["I", "eye", "🍦", "Ice cream"], ["J", "jay", "🧃", "Juice"], ["K", "kay", "🪁", "Kite"], ["L", "ell", "🦁", "Lion"],
  ["M", "em", "🐒", "Monkey"], ["N", "en", "👃", "Nose"], ["O", "oh", "🐙", "Octopus"], ["P", "pee", "🐧", "Penguin"],
  ["Q", "queue", "👑", "Queen"], ["R", "are", "🌈", "Rainbow"], ["S", "ess", "☀️", "Sun"], ["T", "tee", "🐯", "Tiger"],
  ["U", "you", "☂️", "Umbrella"], ["V", "vee", "🎻", "Violin"], ["W", "double you", "🐳", "Whale"], ["X", "ex", XYLOPHONE, "Xylophone"],
  ["Y", "why", "🪀", "Yo-yo"], ["Z", "zed", "🦓", "Zebra"],
];
const LETTERS = LETTER_WORDS.map(([ch, spoken, pic, word], i) => ({
  id: ch, ch, spoken, pic, word, hue: (i * 47) % 360,
}));

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const COUNTERS = [["🐥", "chick", "chicks"], ["🐞", "ladybug", "ladybugs"], ["🐟", "fish", "fish"], ["🦋", "butterfly", "butterflies"], ["🐢", "turtle", "turtles"],
                  ["🐰", "bunny", "bunnies"], ["🐸", "frog", "frogs"], ["⭐", "star", "stars"], ["🎈", "balloon", "balloons"], ["🐝", "bee", "bees"]];
const NUMBERS = NUMBER_WORDS.slice(1).map((word, i) => ({
  id: String(i + 1), n: i + 1, word, counter: COUNTERS[i], hue: (i * 36 + 10) % 360,
}));

const TOPICS = {
  fruits:  { title: "Fruits", items: FRUITS,   color: "#FF7A6B", tile: emo("🍓") },
  shapes:  { title: "Shapes", items: SHAPES,   color: "#3CC6A0", tile: SHAPES[2].svg },
  letters: { title: "ABC",    items: LETTERS,  color: "#4FA3F7", tile: '<span class="kl-tile-glyph">Aa</span>' },
  numbers: { title: "123",    items: NUMBERS,  color: "#FFC233", tile: '<span class="kl-tile-glyph">123</span>' },
};

// What to say and what to show for each kind of item.
function zed() { return voiceLang().toLowerCase() === "en-us" ? "zee" : "zed"; }
function letterSpoken(l) { return l.ch === "Z" ? zed() : l.spoken; }
function sayFor(topic, item) {
  if (topic === "letters") return `${letterSpoken(item)}. ${letterSpoken(item)} is for ${item.word}.`;
  if (topic === "numbers") return item.word;
  return item.say;
}
function findPrompt(topic, item) {
  if (topic === "letters") return { text: `Where is ${item.ch}?`, say: `Where is the letter ${letterSpoken(item)}?` };
  if (topic === "numbers") return { text: `Where is ${item.n}?`, say: `Where is number ${item.word}?` };
  const q = `Where ${item.many ? "are" : "is"} ${item.find}?`;
  return { text: q, say: q };
}
const thatIs = item => item.many ? "Those are" : "That's";
function nameFor(topic, item) {
  if (topic === "letters") return letterSpoken(item);
  if (topic === "numbers") return item.word;
  return item.find;
}
function picHTML(topic, item, size) {
  if (topic === "fruits") return `<span class="kl-emoji ${size}" aria-hidden="true">${emo(item.pic)}</span>`;
  if (topic === "shapes") return `<span class="kl-pic ${size}">${item.svg}</span>`;
  if (topic === "letters") return `<span class="kl-letter ${size}" style="--h:${item.hue}" aria-hidden="true">${item.ch}<small>${item.ch.toLowerCase()}</small></span>`;
  return `<span class="kl-digit ${size}" style="--h:${item.hue}" aria-hidden="true">${item.n}</span>`;
}

// ---------- Sound ----------

const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
let soundOn = true;
let voice = null;
function pickVoice() {
  if (!synth) return;
  const vs = synth.getVoices().filter(v => /^en[-_]/i.test(v.lang));
  if (!vs.length) return;
  const want = (navigator.language || "en-IN").replace("_", "-").toLowerCase();
  const byLang = l => vs.filter(v => v.lang.replace("_", "-").toLowerCase() === l);
  // The visitor's own English first, then Indian or British English (which say "zed"), then any English voice.
  const mine = want.startsWith("en") ? byLang(want) : [];
  const near = byLang("en-in").concat(byLang("en-gb"));
  const list = mine.length ? mine : near.length ? near : vs;
  // Prefer the friendlier built-in voices where the browser offers them.
  voice = list.find(v => /samantha|karen|veena|rishi|google|natural/i.test(v.name)) || list.find(v => v.localService) || list[0];
}
function voiceLang() { return voice ? voice.lang.replace("_", "-") : (navigator.language || "en-IN"); }
if (synth) { pickVoice(); synth.addEventListener?.("voiceschanged", pickVoice); }

function speak(text, opts = {}) {
  if (!synth || !soundOn) { opts.onstart?.(); return; }
  if (!opts.queue) synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  if (voice) { u.voice = voice; u.lang = voice.lang; }
  u.rate = opts.rate || 0.85;
  u.pitch = 1.15;
  if (opts.onstart) u.onstart = opts.onstart;
  synth.speak(u);
}
function hush() { synth?.cancel(); }

let audio = null;
function tone(freqs, gap = 0.09, len = 0.18, type = "sine") {
  if (!soundOn) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume();
    const t0 = audio.currentTime;
    freqs.forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = type; o.frequency.value = f;
      const t = t0 + i * gap;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(audio.destination);
      o.start(t); o.stop(t + len + 0.02);
    });
  } catch (e) { /* no audio, no problem */ }
}
const pop = () => tone([660], 0, 0.12);
const cheer = () => tone([523, 659, 784, 1047], 0.1, 0.22, "triangle");
const boop = () => tone([300, 240], 0.1, 0.16, "sine");

// ---------- Helpers ----------

const $ = id => document.getElementById(id);
const view = $("view");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const timers = new Set();
function later(fn, ms) { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; }
function clearTimers() { timers.forEach(clearTimeout); timers.clear(); }
function bounce(el, cls = "bounce") { if (!el || reduceMotion) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

function confetti() {
  if (reduceMotion) return;
  const box = document.createElement("div");
  box.className = "kl-confetti";
  const bits = ["#EF4444", "#3B82F6", "#22C55E", "#EAB308", "#EC4899", "#A855F7", "#F97316"];
  for (let i = 0; i < 28; i++) {
    const s = document.createElement("i");
    s.style.left = Math.random() * 100 + "%";
    s.style.background = bits[i % bits.length];
    s.style.animationDelay = Math.random() * 0.25 + "s";
    s.style.animationDuration = 0.9 + Math.random() * 0.7 + "s";
    s.style.setProperty("--x", (Math.random() * 120 - 60) + "px");
    s.style.setProperty("--r", (Math.random() * 720 - 360) + "deg");
    box.appendChild(s);
  }
  $("stage").appendChild(box);
  setTimeout(() => box.remove(), 2000);
}

// ---------- Screens ----------

const state = { topic: null, mode: "learn", index: 0, round: null };

function setBar() {
  const t = state.topic && TOPICS[state.topic];
  $("title").textContent = t ? t.title : "Little Learners";
  $("homeBtn").hidden = !t;
  $("modes").hidden = !t;
  $("modeLearn").setAttribute("aria-selected", String(state.mode === "learn"));
  $("modeFind").setAttribute("aria-selected", String(state.mode === "find"));
  $("stage").style.setProperty("--topic", t ? t.color : "#7C83FD");
}

function renderHome() {
  view.innerHTML = `<div class="kl-home">${Object.entries(TOPICS).map(([key, t]) =>
    `<button type="button" class="kl-tile" data-topic="${key}" style="--c:${t.color}">
       <span class="kl-tile-art">${t.tile}</span><span class="kl-tile-name">${t.title}</span>
     </button>`).join("")}</div>`;
}

function renderLearn() {
  const t = TOPICS[state.topic], item = t.items[state.index];
  const label = state.topic === "letters" ? `${item.ch} is for ${item.word}`
              : state.topic === "numbers" ? `${item.n}, ${item.word}` : item.name;
  let extra = "", caption;
  if (state.topic === "letters") {
    const pic = item.pic.startsWith("<svg") ? `<span class="kl-pic sm">${item.pic}</span>` : `<span class="kl-emoji sm" aria-hidden="true">${emo(item.pic)}</span>`;
    extra = `<div class="kl-word-pic">${pic}</div>`;
    caption = `<b style="color:hsl(${item.hue} 75% 45%)">${item.word[0]}</b>${item.word.slice(1)}`;
  } else if (state.topic === "numbers") {
    extra = `<div class="kl-count" style="--cols:${Math.min(item.n, 5)}">${Array.from({ length: item.n }, () => `<span class="kl-counter in" aria-hidden="true">${emo(item.counter[0])}</span>`).join("")}</div>`;
    caption = `${item.n} ${item.n === 1 ? item.counter[1] : item.counter[2]}`;
  } else {
    caption = item.name;
  }
  view.innerHTML = `
    <div class="kl-learn ${state.topic}">
      <button type="button" class="kl-arrow prev" data-step="-1" aria-label="Previous"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
      <button type="button" class="kl-card" data-say aria-label="${label}. Tap to hear it again.">
        <span class="kl-card-main">${picHTML(state.topic, item, "lg")}${extra}</span>
        <span class="kl-caption">${caption}</span>
      </button>
      <button type="button" class="kl-arrow next" data-step="1" aria-label="Next"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
      <div class="kl-dots" aria-hidden="true">${t.items.map((_, i) => `<i class="${i === state.index ? "on" : ""}"></i>`).join("")}</div>
    </div>`;
  bounce(view.querySelector(".kl-card-main"));
}

function sayItem() {
  const t = TOPICS[state.topic], item = t.items[state.index];
  clearTimers();
  bounce(view.querySelector(".kl-card-main"));
  if (state.topic !== "numbers") { speak(sayFor(state.topic, item)); return; }
  // Numbers: say the number, then count the animals, lighting each one up in turn.
  const bits = [...view.querySelectorAll(".kl-counter")];
  bits.forEach(b => b.classList.remove("lit"));
  speak(item.word);
  const talking = soundOn && synth && synth.getVoices().length > 0;
  const step = talking ? 0 : 450;
  bits.forEach((b, i) => {
    const show = () => { bits.forEach(x => x.classList.remove("lit")); b.classList.add("lit"); };
    if (step) later(show, 500 + i * step);
    else speak(NUMBER_WORDS[i + 1], { queue: true, rate: 0.95, onstart: show });
  });
  // Clear the highlight once counting is over (or if speech never reports starting).
  later(() => bits.forEach(b => b.classList.remove("lit")), 1500 + item.n * 900);
  if (talking) speak(`${item.word} ${item.n === 1 ? item.counter[1] : item.counter[2]}!`, { queue: true });
}

function step(d) {
  const n = TOPICS[state.topic].items.length;
  state.index = (state.index + d + n) % n;
  pop();
  renderLearn();
}

function newRound(ask = false) {
  const t = TOPICS[state.topic];
  const choices = t.items.length >= 3 ? 3 : t.items.length;
  const prev = state.round && state.round.answer.id;
  const pool = t.items.filter(i => i.id !== prev);
  const answer = pool[Math.floor(Math.random() * pool.length)];
  const others = shuffle(t.items.filter(i => i.id !== answer.id)).slice(0, choices - 1);
  state.round = { answer, options: shuffle([answer, ...others]), done: false };
  renderFind(ask);
}

function renderFind(ask) {
  const { answer, options } = state.round;
  const p = findPrompt(state.topic, answer);
  view.innerHTML = `
    <div class="kl-find ${state.topic}">
      <button type="button" class="kl-prompt" data-ask>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6"/></svg>
        <span>${p.text}</span>
      </button>
      <div class="kl-options">${options.map(o =>
        `<button type="button" class="kl-option" data-id="${o.id}" aria-label="${state.topic === "letters" ? o.ch : state.topic === "numbers" ? o.n : o.name}">${picHTML(state.topic, o, "md")}</button>`).join("")}
      </div>
    </div>`;
  if (ask) later(() => speak(p.say), 250);
}

function choose(btn) {
  const r = state.round;
  if (!r || r.done) return;
  const picked = r.options.find(o => o.id === btn.dataset.id);
  if (picked.id === r.answer.id) {
    r.done = true;
    btn.classList.add("right");
    view.querySelectorAll(".kl-option").forEach(b => { if (b !== btn) b.classList.add("fade"); });
    cheer(); confetti();
    speak(`Yay! ${thatIs(r.answer)} ${nameFor(state.topic, r.answer)}!`);
    later(() => newRound(true), 2300);
  } else {
    boop();
    bounce(btn, "wiggle");
    speak(`${thatIs(picked)} ${nameFor(state.topic, picked)}. ${findPrompt(state.topic, r.answer).say}`);
  }
}

function render() {
  clearTimers(); hush();
  setBar();
  if (!state.topic) renderHome();
  else if (state.mode === "learn") renderLearn();
  else newRound();
}

// ---------- Routing (#fruits, #fruits/find) so the back button works ----------

function fromHash() {
  const [topic, mode] = location.hash.slice(1).split("/");
  state.topic = TOPICS[topic] ? topic : null;
  state.mode = mode === "find" ? "find" : "learn";
  state.index = 0; state.round = null;
  render();
  // On phones the site header pushes the stage down; bring the whole stage on screen.
  if (state.topic && innerWidth <= 640 && !document.documentElement.classList.contains("kl-playing")) {
    const top = $("stage").getBoundingClientRect().top;
    if (Math.abs(top) > 4) scrollTo({ top: scrollY + top - 6, behavior: reduceMotion ? "auto" : "smooth" });
  }
}
function go(topic, mode = "learn") {
  const h = topic ? `#${topic}${mode === "find" ? "/find" : ""}` : "";
  if (location.hash === h || (!h && !location.hash)) { fromHash(); return; }
  if (h) location.hash = h; else history.pushState(null, "", location.pathname + location.search);
  if (!h) fromHash();
}
window.addEventListener("hashchange", fromHash);
window.addEventListener("popstate", fromHash);

// ---------- Input ----------

view.addEventListener("click", e => {
  const tile = e.target.closest("[data-topic]");
  if (tile) { pop(); go(tile.dataset.topic); return; }
  const arrow = e.target.closest("[data-step]");
  if (arrow) { step(+arrow.dataset.step); return; }
  if (e.target.closest("[data-say]")) { pop(); sayItem(); return; }
  if (e.target.closest("[data-ask]")) { speak(findPrompt(state.topic, state.round.answer).say); return; }
  const opt = e.target.closest(".kl-option");
  if (opt) choose(opt);
});

// Swipe left/right on the learn card.
let swipe = null;
view.addEventListener("pointerdown", e => { if (state.mode === "learn" && state.topic) swipe = { x: e.clientX, y: e.clientY }; });
view.addEventListener("pointerup", e => {
  if (!swipe) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
  swipe = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { step(dx < 0 ? 1 : -1); suppressClick(); }
});
function suppressClick() {
  const stop = ev => { ev.stopPropagation(); ev.preventDefault(); };
  view.addEventListener("click", stop, { capture: true, once: true });
  setTimeout(() => view.removeEventListener("click", stop, { capture: true }), 400);
}

document.addEventListener("keydown", e => {
  if (!state.topic || e.altKey || e.ctrlKey || e.metaKey) return;
  if (state.mode === "learn") {
    if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
  }
});

$("homeBtn").addEventListener("click", () => { pop(); go(null); });
$("modeLearn").addEventListener("click", () => go(state.topic, "learn"));
$("modeFind").addEventListener("click", () => go(state.topic, "find"));

$("soundBtn").addEventListener("click", () => {
  soundOn = !soundOn;
  if (!soundOn) hush();
  $("soundBtn").setAttribute("aria-pressed", String(soundOn));
  $("soundBtn").setAttribute("aria-label", soundOn ? "Sound on" : "Sound off");
});

// ---------- Play mode: full screen, site hidden, hold to exit ----------

const stage = $("stage");
function enterPlay() {
  document.documentElement.classList.add("kl-playing");
  const fs = stage.requestFullscreen || stage.webkitRequestFullscreen;
  if (fs) { try { const p = fs.call(stage); p?.catch?.(() => {}); } catch (e) {} }
}
function exitPlay() {
  document.documentElement.classList.remove("kl-playing");
  if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
}
$("playBtn").addEventListener("click", () => document.documentElement.classList.contains("kl-playing") ? exitPlay() : enterPlay());
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) document.documentElement.classList.remove("kl-playing"); });

const exitBtn = $("exitPlay");
let hold = null;
const HOLD_MS = 1200;
function startHold(e) { e.preventDefault(); exitBtn.classList.add("holding"); hold = setTimeout(() => { endHold(); exitPlay(); }, HOLD_MS); }
function endHold() { clearTimeout(hold); hold = null; exitBtn.classList.remove("holding"); }
exitBtn.addEventListener("pointerdown", startHold);
["pointerup", "pointerleave", "pointercancel"].forEach(ev => exitBtn.addEventListener(ev, endHold));
exitBtn.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") exitPlay(); }); // keyboard users can leave directly
exitBtn.addEventListener("contextmenu", e => e.preventDefault());

fromHash();
})();
