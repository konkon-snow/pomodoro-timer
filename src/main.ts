type Phase = "work" | "shortBreak" | "longBreak" | "done";

interface Settings {
  workMin: number;
  shortMin: number;
  longMin: number;
  longEvery: number;
  totalSets: number;
}

interface TimerState {
  phase: Phase;
  completedWork: number;
  currentSet: number;
  lastBreak: boolean;
  running: boolean;
  totalMs: number;
  remainingMs: number;
  endTime: number;
}

const PHASE = { WORK: "work", SHORT: "shortBreak", LONG: "longBreak", DONE: "done" } as const;
const PHASE_LABEL: Record<Phase, string> = {
  work: "Work", shortBreak: "Short Break", longBreak: "Long Break", done: "Done",
};
const DEFAULTS: Settings = { workMin: 25, shortMin: 5, longMin: 15, longEvery: 4, totalSets: 4 };
const STORE_KEY = "bartimer:settings";
const APP_TITLE = "Pomodoro Timer";
const SEG_COUNT = 20;
const MS_PER_MIN = 60000;

// VBT20 rainbow: the 20 segments interpolate through 4 anchor hues (red → yellow →
// green → blue), which naturally produces the orange/cyan mid-tones seen on the real
// device. Each anchor carries a light/dark pair so the bar stays vivid in both themes.
// Keep these anchors in sync with --bar-red/-yellow/-green/-blue in styles.css.
const BAR_ANCHORS: { h: number; light: [number, number]; dark: [number, number] }[] = [
  { h: 29,  light: [0.625, 0.235], dark: [0.685, 0.225] }, // red   (left, stays last)
  { h: 92,  light: [0.83, 0.165],  dark: [0.87, 0.17] },   // yellow
  { h: 150, light: [0.73, 0.19],   dark: [0.79, 0.19] },   // green
  { h: 255, light: [0.58, 0.18],   dark: [0.66, 0.185] },  // blue  (right, empties first)
];
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
function segColor(i: number): string {
  const p = (i / (SEG_COUNT - 1)) * (BAR_ANCHORS.length - 1);
  const k = Math.min(BAR_ANCHORS.length - 2, Math.floor(p));
  const f = p - k;
  const a = BAR_ANCHORS[k];
  const b = BAR_ANCHORS[k + 1];
  const h = lerp(a.h, b.h, f).toFixed(1);
  const cl = `oklch(${lerp(a.light[0], b.light[0], f).toFixed(3)} ${lerp(a.light[1], b.light[1], f).toFixed(3)} ${h})`;
  const cd = `oklch(${lerp(a.dark[0], b.dark[0], f).toFixed(3)} ${lerp(a.dark[1], b.dark[1], f).toFixed(3)} ${h})`;
  return `light-dark(${cl}, ${cd})`;
}

// Inline icons (Font Awesome Free 6, solid — CC BY 4.0).
const svgIcon = (viewBox: string, d: string): string =>
  `<svg class="icon" viewBox="${viewBox}" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
const ICON = {
  play: svgIcon("0 0 384 512", "M73 39c-14.8-9.1-33.4-9.4-48.5-.9S0 62.6 0 80L0 432c0 17.4 9.4 33.4 24.5 41.9s33.7 8.1 48.5-.9L361 297c14.3-8.7 23-24.2 23-41s-8.7-32.2-23-41L73 39z"),
  pause: svgIcon("0 0 320 512", "M48 64C21.5 64 0 85.5 0 112L0 400c0 26.5 21.5 48 48 48l32 0c26.5 0 48-21.5 48-48l0-288c0-26.5-21.5-48-48-48L48 64zm192 0c-26.5 0-48 21.5-48 48l0 288c0 26.5 21.5 48 48 48l32 0c26.5 0 48-21.5 48-48l0-288c0-26.5-21.5-48-48-48l-32 0z"),
  again: svgIcon("0 0 512 512", "M386.3 160L336 160c-17.7 0-32 14.3-32 32s14.3 32 32 32l128 0c17.7 0 32-14.3 32-32l0-128c0-17.7-14.3-32-32-32s-32 14.3-32 32l0 51.2L414.4 97.6c-87.5-87.5-229.3-87.5-316.8 0s-87.5 229.3 0 316.8s229.3 87.5 316.8 0c12.5-12.5 12.5-32.8 0-45.3s-32.8-12.5-45.3 0c-62.5 62.5-163.8 62.5-226.3 0s-62.5-163.8 0-226.3s163.8-62.5 226.3 0L386.3 160z"),
  work: svgIcon("0 0 576 512", "M249.6 471.5c10.8 3.8 22.4-4.1 22.4-15.5l0-377.4c0-4.2-1.6-8.4-5-11C247.4 52 202.4 32 144 32C93.5 32 46.3 45.3 18.1 56.1C6.8 60.5 0 71.7 0 83.8L0 454.1c0 11.9 12.8 20.2 24.1 16.5C55.6 460.1 105.5 448 144 448c33.9 0 79 14 105.6 23.5zm76.8 0C353 462 398.1 448 432 448c38.5 0 88.4 12.1 119.9 22.6c11.3 3.8 24.1-4.6 24.1-16.5l0-370.3c0-12.1-6.8-23.3-18.1-27.6C529.7 45.3 482.5 32 432 32c-58.4 0-103.4 20-123 35.6c-3.3 2.6-5 6.8-5 11L304 456c0 11.4 11.7 19.3 22.4 15.5z"),
  shortBreak: svgIcon("0 0 512 512", "M88 0C74.7 0 64 10.7 64 24c0 38.9 23.4 59.4 39.1 73.1l1.1 1C120.5 112.3 128 119.9 128 136c0 13.3 10.7 24 24 24s24-10.7 24-24c0-38.9-23.4-59.4-39.1-73.1l-1.1-1C119.5 47.7 112 40.1 112 24c0-13.3-10.7-24-24-24zM32 192c-17.7 0-32 14.3-32 32L0 416c0 53 43 96 96 96l192 0c53 0 96-43 96-96l16 0c61.9 0 112-50.1 112-112s-50.1-112-112-112l-48 0L32 192zm352 64l16 0c26.5 0 48 21.5 48 48s-21.5 48-48 48l-16 0 0-96zM224 24c0-13.3-10.7-24-24-24s-24 10.7-24 24c0 38.9 23.4 59.4 39.1 73.1l1.1 1C232.5 112.3 240 119.9 240 136c0 13.3 10.7 24 24 24s24-10.7 24-24c0-38.9-23.4-59.4-39.1-73.1l-1.1-1C231.5 47.7 224 40.1 224 24z"),
  longBreak: svgIcon("0 0 640 512", "M64 160C64 89.3 121.3 32 192 32l256 0c70.7 0 128 57.3 128 128l0 33.6c-36.5 7.4-64 39.7-64 78.4l0 48-384 0 0-48c0-38.7-27.5-71-64-78.4L64 160zM544 272c0-20.9 13.4-38.7 32-45.3c5-1.8 10.4-2.7 16-2.7c26.5 0 48 21.5 48 48l0 176c0 17.7-14.3 32-32 32l-32 0c-17.7 0-32-14.3-32-32L96 448c0 17.7-14.3 32-32 32l-32 0c-17.7 0-32-14.3-32-32L0 272c0-26.5 21.5-48 48-48c5.6 0 11 1 16 2.7c18.6 6.6 32 24.4 32 45.3l0 48 0 32 32 0 384 0 32 0 0-32 0-48z"),
  set: svgIcon("0 0 576 512", "M264.5 5.2c14.9-6.9 32.1-6.9 47 0l218.6 101c8.5 3.9 13.9 12.4 13.9 21.8s-5.4 17.9-13.9 21.8l-218.6 101c-14.9 6.9-32.1 6.9-47 0L45.9 149.8C37.4 145.8 32 137.3 32 128s5.4-17.9 13.9-21.8L264.5 5.2zM476.9 209.6l53.2 24.6c8.5 3.9 13.9 12.4 13.9 21.8s-5.4 17.9-13.9 21.8l-218.6 101c-14.9 6.9-32.1 6.9-47 0L45.9 277.8C37.4 273.8 32 265.3 32 256s5.4-17.9 13.9-21.8l53.2-24.6 152 70.2c23.4 10.8 50.4 10.8 73.8 0l152-70.2zm-152 198.2l152-70.2 53.2 24.6c8.5 3.9 13.9 12.4 13.9 21.8s-5.4 17.9-13.9 21.8l-218.6 101c-14.9 6.9-32.1 6.9-47 0L45.9 405.8C37.4 401.8 32 393.3 32 384s5.4-17.9 13.9-21.8l53.2-24.6 152 70.2c23.4 10.8 50.4 10.8 73.8 0z"),
  lightbulb: svgIcon("0 0 384 512", "M272 384c9.6-31.9 29.5-59.1 49.2-86.2c0 0 0 0 0 0c5.2-7.1 10.4-14.2 15.4-21.4c19.8-28.5 31.4-63 31.4-100.3C368 78.8 289.2 0 192 0S16 78.8 16 176c0 37.3 11.6 71.9 31.4 100.3c5 7.2 10.2 14.3 15.4 21.4c0 0 0 0 0 0c19.8 27.1 39.7 54.4 49.2 86.2l160 0zM192 512c44.2 0 80-35.8 80-80l0-16-160 0 0 16c0 44.2 35.8 80 80 80zM112 176c0 8.8-7.2 16-16 16s-16-7.2-16-16c0-61.9 50.1-112 112-112c8.8 0 16 7.2 16 16s-7.2 16-16 16c-44.2 0-80 35.8-80 80z"),
  moon: svgIcon("0 0 384 512", "M223.5 32C100 32 0 132.3 0 256S100 480 223.5 480c60.6 0 115.5-24.2 155.8-63.4c5-4.9 6.3-12.5 3.1-18.7s-10.1-9.7-17-8.5c-9.8 1.7-19.8 2.6-30.1 2.6c-96.9 0-175.5-78.8-175.5-176c0-65.8 36-123.1 89.3-153.3c6.1-3.5 9.2-10.5 7.7-17.3s-7.3-11.9-14.3-12.5c-6.3-.5-12.6-.8-19-.8z"),
  autoTheme: svgIcon("0 0 512 512", "M448 256c0-106-86-192-192-192l0 384c106 0 192-86 192-192zM0 256a256 256 0 1 1 512 0A256 256 0 1 1 0 256z"),
};
const PHASE_ICON: Record<Phase, string> = {
  work: ICON.work, shortBreak: ICON.shortBreak, longBreak: ICON.longBreak, done: ICON.again,
};

function must<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}
function pick<T extends Element>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`Missing element ${selector}`);
  return node;
}

const body = document.body;
const timeMm = must("time-mm");
const timeSs = must("time-ss");
const barEl = must("bar");
const phaseLabel = must("phase-label");
const setLabel = must("set-label");
const startBtn = must("start");
const startIcon = must("start-icon");
const startLabel = must("start-label");
const resetBtn = must<HTMLButtonElement>("reset");
const skipBtn = must<HTMLButtonElement>("skip");
const announcer = must("announcer");
const themeToggle = must("theme-toggle");
const themeIcon = must("theme-icon");
const restoreBtn = must("restore");
const saveBtn = must("save");
const tipsOpenBtn = must("tips-open");
const tipsCloseBtn = must("tips-close");
const tipsDialog = must<HTMLDialogElement>("tips-dialog");
const settingsOpenBtn = must("settings-open");
const settingsCloseBtn = must("settings-close");
const settingsDialog = must<HTMLDialogElement>("settings-dialog");
const inputs = {
  workMin: must<HTMLInputElement>("set-work"),
  shortMin: must<HTMLInputElement>("set-short"),
  longMin: must<HTMLInputElement>("set-long"),
  longEvery: must<HTMLInputElement>("set-every"),
  totalSets: must<HTMLInputElement>("set-total"),
};

const segs: HTMLDivElement[] = [];
for (let i = 0; i < SEG_COUNT; i++) {
  const seg = document.createElement("div");
  seg.className = "seg";
  seg.style.setProperty("--seg-color", segColor(i));
  const fill = document.createElement("i");
  fill.className = "seg__fill";
  seg.appendChild(fill);
  barEl.appendChild(seg);
  segs.push(seg);
}

let settings: Settings = loadSettings();
const state: TimerState = {
  phase: PHASE.WORK,
  completedWork: 0,
  currentSet: 1,
  lastBreak: false,
  running: false,
  totalMs: 0,
  remainingMs: 0,
  endTime: 0,
};
let timerId: ReturnType<typeof setTimeout> | null = null;
let wakeLock: WakeLockSentinel | null = null;

// ---------- Persistence ----------
function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch { /* ignore corrupt storage */ }
  return { ...DEFAULTS };
}
function saveSettings(): void {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch { /* ignore */ }
}
const clampInt = (v: string, min: number, max: number, fallback: number): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

// ---------- Phase model ----------
function phaseDurationMs(phase: Phase): number {
  const min = phase === PHASE.SHORT ? settings.shortMin
    : phase === PHASE.LONG ? settings.longMin
    : settings.workMin;
  return Math.max(1, min) * MS_PER_MIN;
}
const breakAfter = (completedWork: number): Phase =>
  completedWork % settings.longEvery === 0 ? PHASE.LONG : PHASE.SHORT;

function setPhase(phase: Phase, { autoStart = false }: { autoStart?: boolean } = {}): void {
  state.phase = phase;
  state.totalMs = phaseDurationMs(phase);
  state.remainingMs = state.totalMs;
  state.endTime = 0;
  state.running = false;
  body.dataset.phase = phase;
  render();
  if (autoStart) start();
}

function startSession(): void {
  stopTicking();
  releaseWakeLock();
  state.completedWork = 0;
  state.currentSet = 1;
  state.lastBreak = false;
  setPhase(PHASE.WORK);
}

// ---------- Run control ----------
function start(): void {
  if (state.running || state.phase === PHASE.DONE) return;
  state.running = true;
  state.endTime = Date.now() + state.remainingMs;
  startTicking();
  requestWakeLock();
  updateStartBtn();
}
function pause(): void {
  if (!state.running) return;
  state.remainingMs = Math.max(0, state.endTime - Date.now());
  state.running = false;
  stopTicking();
  releaseWakeLock();
  updateStartBtn();
}
function toggleStart(): void {
  if (state.phase === PHASE.DONE) { startSession(); start(); announce("Restarted"); return; }
  if (state.running) { pause(); announce("Paused"); }
  else { start(); announce(`${PHASE_LABEL[state.phase]} started`); }
}
// 「リセット」はセッション全体（セット数・フェーズ）を最初に戻す。停止中のみ実行可。
function reset(): void {
  if (state.running) return;
  startSession();
  announce("Reset");
}
function skip(): void {
  if (state.phase === PHASE.DONE) return; // 「次」が無いので何もしない
  const wasRunning = state.running;
  stopTicking();
  state.running = false;
  releaseWakeLock();
  advance(wasRunning);
}

function startTicking(): void {
  stopTicking();
  scheduleTick();
}
function stopTicking(): void {
  if (timerId !== null) { clearTimeout(timerId); timerId = null; }
}
// Re-render once per visible second, realigning to the wall clock each time so the
// countdown advances in exact one-second steps instead of drifting on a fixed interval.
function scheduleTick(): void {
  const endTime = state.endTime;
  tick();
  // completePhase() during tick() can auto-start the next phase (new endTime),
  // which begins its own chain — bail out here to avoid double-scheduling.
  if (!state.running || state.endTime !== endTime) return;
  const remaining = state.endTime - Date.now();
  const delay = remaining % 1000 || 1000;
  timerId = setTimeout(scheduleTick, delay);
}
// 実行中は終了時刻からの逆算、停止中は保持した残り時間。
function currentRemaining(): number {
  return state.running ? state.endTime - Date.now() : state.remainingMs;
}
function tick(): void {
  const remaining = currentRemaining();
  if (remaining <= 0) { completePhase(); return; }
  renderTime(remaining);
  renderBar(remaining / state.totalMs);
}

function completePhase(): void {
  stopTicking();
  state.running = false;
  state.remainingMs = 0;
  renderTime(0);
  renderBar(0);
  releaseWakeLock();
  advance(true);
}

// Move to the next phase in the classic Pomodoro sequence.
function advance(autoStart: boolean): void {
  if (state.phase === PHASE.WORK) {
    state.completedWork += 1;
    const isFinal = state.completedWork >= settings.totalSets;
    const brk = breakAfter(state.completedWork);
    state.lastBreak = isFinal;
    state.currentSet = Math.min(state.completedWork + 1, settings.totalSets);
    announce(`Work done. Starting ${PHASE_LABEL[brk]}`);
    setPhase(brk, { autoStart });
  } else {
    if (state.lastBreak) { finishSession("All sets complete — well done"); return; }
    announce("Break over. Back to work");
    setPhase(PHASE.WORK, { autoStart });
  }
}

function finishSession(message: string): void {
  stopTicking();
  releaseWakeLock();
  state.phase = PHASE.DONE;
  state.running = false;
  state.remainingMs = 0;
  body.dataset.phase = "done";
  renderTime(0);
  renderBar(0);
  phaseLabel.innerHTML = PHASE_ICON.done + "<span>Done</span>";
  updateStartBtn();
  announce(message);
  document.title = `Done — ${APP_TITLE}`;
}

// ---------- Rendering ----------
function render(): void {
  const label = state.phase === PHASE.DONE ? "Done" : PHASE_LABEL[state.phase];
  phaseLabel.innerHTML = PHASE_ICON[state.phase] + `<span>${label}</span>`;
  setLabel.innerHTML = ICON.set + `<span>SET ${Math.min(state.currentSet, settings.totalSets)} / ${settings.totalSets}</span>`;
  const remaining = currentRemaining();
  renderTime(Math.max(0, remaining));
  renderBar(state.totalMs ? Math.max(0, remaining) / state.totalMs : 0);
  updateStartBtn();
}

function renderTime(ms: number): void {
  const totalSec = Math.ceil(ms / 1000);
  const mm = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const ss = String(totalSec % 60).padStart(2, "0");
  timeMm.textContent = mm;
  timeSs.textContent = ss;
  updateTitle(`${mm}:${ss}`);
  updateBarAria(ms, `${mm}:${ss}`);
}

// Expose the countdown on the progressbar (remaining %, plus a human-readable valuetext).
// Not a live region, so screen readers read it on focus rather than every second.
function updateBarAria(ms: number, label: string): void {
  const pct = state.totalMs ? Math.round(Math.max(0, Math.min(1, ms / state.totalMs)) * 100) : 0;
  barEl.setAttribute("aria-valuenow", String(pct));
  barEl.setAttribute("aria-valuetext", state.phase === PHASE.DONE ? "Complete" : `${label} remaining`);
}

function renderBar(ratio: number): void {
  const lit = Math.max(0, Math.min(SEG_COUNT, ratio * SEG_COUNT));
  for (let i = 0; i < SEG_COUNT; i++) {
    // Light from the left so the blue (right) end empties first and red (left) stays last.
    const fill = Math.max(0, Math.min(1, lit - i));
    segs[i].style.setProperty("--fill", fill.toFixed(3));
  }
}

function updateTitle(str: string): void {
  if (state.phase === PHASE.DONE) return;
  document.title = state.running ? `${str} · ${PHASE_LABEL[state.phase]} — ${APP_TITLE}` : APP_TITLE;
}

function updateStartBtn(): void {
  body.classList.toggle("is-running", state.running);
  resetBtn.disabled = state.running; // リセットは停止中のみ許可
  skipBtn.disabled = state.phase === PHASE.DONE; // Done には「次」が無いので無効化
  let icon: string;
  let label: string;
  if (state.phase === PHASE.DONE) { icon = ICON.again; label = "Restart"; }
  else if (state.running) { icon = ICON.pause; label = "Pause"; }
  else { icon = ICON.play; label = "Start"; }
  startIcon.innerHTML = icon;
  startLabel.textContent = label;
  startBtn.setAttribute("aria-pressed", String(state.running));
}

function announce(message: string): void {
  announcer.textContent = "";
  requestAnimationFrame(() => { announcer.textContent = message; });
}

// ---------- Wake Lock ----------
async function requestWakeLock(): Promise<void> {
  if (!("wakeLock" in navigator)) return;
  try {
    wakeLock = await navigator.wakeLock.request("screen");
    wakeLock.addEventListener("release", () => { wakeLock = null; });
  } catch { /* denied or unsupported — ignore */ }
}
function releaseWakeLock(): void {
  if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
}

// ---------- Theme (auto / pinned-opposite two-state) ----------
const meta = pick<HTMLMetaElement>('meta[name="color-scheme"]');
const darkMQ = matchMedia("(prefers-color-scheme: dark)");
const getPinned = (): "light" | "dark" | null => {
  const v = localStorage.getItem("color-scheme");
  return v === "light" || v === "dark" ? v : null;
};
function applyTheme(): void {
  const pinned = getPinned();
  if (pinned) document.documentElement.dataset.scheme = pinned;
  else delete document.documentElement.dataset.scheme;
  meta.content = pinned || "light dark";
  themeIcon.innerHTML = pinned ? (pinned === "dark" ? ICON.moon : ICON.lightbulb) : ICON.autoTheme;
  themeToggle.setAttribute(
    "aria-label",
    pinned
      ? `Theme: ${pinned === "dark" ? "Dark" : "Light"} (switch to auto)`
      : `Theme: Auto (switch to ${darkMQ.matches ? "Light" : "Dark"})`,
  );
}
function toggleTheme(): void {
  if (getPinned()) localStorage.removeItem("color-scheme");
  else localStorage.setItem("color-scheme", darkMQ.matches ? "light" : "dark");
  applyTheme();
}

// ---------- Settings inputs ----------
function fillInputs(values: Settings): void {
  inputs.workMin.value = String(values.workMin);
  inputs.shortMin.value = String(values.shortMin);
  inputs.longMin.value = String(values.longMin);
  inputs.longEvery.value = String(values.longEvery);
  inputs.totalSets.value = String(values.totalSets);
}
function syncInputs(): void {
  fillInputs(settings);
}
// Commit the edited inputs on explicit Save (no live apply), persist, and re-derive the
// current phase's duration when idle. Close before announcing: the live region sits
// outside the dialog, so it's inert while the modal is open.
function applySettings(): void {
  settings.workMin = clampInt(inputs.workMin.value, 1, 199, DEFAULTS.workMin);
  settings.shortMin = clampInt(inputs.shortMin.value, 1, 199, DEFAULTS.shortMin);
  settings.longMin = clampInt(inputs.longMin.value, 1, 199, DEFAULTS.longMin);
  settings.longEvery = clampInt(inputs.longEvery.value, 1, 12, DEFAULTS.longEvery);
  settings.totalSets = clampInt(inputs.totalSets.value, 1, 20, DEFAULTS.totalSets);
  syncInputs();
  saveSettings();
  if (!state.running && state.phase !== PHASE.DONE) {
    state.totalMs = state.remainingMs = phaseDurationMs(state.phase);
    state.endTime = 0;
    render();
  }
  settingsDialog.close();
  announce("Saved");
}
// Restore only fills the inputs with defaults; nothing is committed until Save.
function restoreDefaults(): void {
  fillInputs(DEFAULTS);
  announce("Restored defaults — press Save to apply");
}

// ---------- Dialogs ----------
// Safari lacks the `closedby` attribute; emulate light-dismiss by detecting backdrop clicks.
function wireDialogLightDismiss(dialog: HTMLDialogElement): void {
  if ("closedBy" in HTMLDialogElement.prototype) return;
  dialog.addEventListener("click", (e) => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    const inside = r.top <= e.clientY && e.clientY <= r.top + r.height
      && r.left <= e.clientX && e.clientX <= r.left + r.width;
    if (!inside) dialog.close();
  });
}

// ---------- Events ----------
function wireEvents(): void {
  startBtn.addEventListener("click", toggleStart);
  resetBtn.addEventListener("click", reset);
  skipBtn.addEventListener("click", skip);
  themeToggle.addEventListener("click", toggleTheme);
  saveBtn.addEventListener("click", applySettings);
  restoreBtn.addEventListener("click", restoreDefaults);
  tipsOpenBtn.addEventListener("click", () => tipsDialog.showModal());
  tipsCloseBtn.addEventListener("click", () => tipsDialog.close());
  settingsOpenBtn.addEventListener("click", () => { syncInputs(); settingsDialog.showModal(); });
  settingsCloseBtn.addEventListener("click", () => settingsDialog.close());
  wireDialogLightDismiss(tipsDialog);
  wireDialogLightDismiss(settingsDialog);
  darkMQ.addEventListener("change", applyTheme);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && state.running) {
      requestWakeLock(); // Wake Lock auto-releases when hidden; re-acquire on return
      startTicking();    // realign the countdown after background throttling
    }
  });

  document.addEventListener("keydown", (e) => {
    if (tipsDialog.open || settingsDialog.open) return; // let the modal handle its own keys (Esc closes it)
    const target = e.target;
    const tag = target instanceof HTMLElement ? target.tagName : "";
    if (/^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY|A)$/.test(tag)) return;
    if (e.key === " " || e.code === "Space" || e.key === "Enter") { e.preventDefault(); toggleStart(); }
    else if (e.key === "r" || e.key === "R") reset();
    else if (e.key === "s" || e.key === "S") skip();
  });
}

// ---------- Init ----------
function init(): void {
  syncInputs();
  applyTheme();
  wireEvents();
  startSession();
  body.classList.add("ready");
}

init();
