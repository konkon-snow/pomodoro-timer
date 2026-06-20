import "./styles.css";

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
const PHASE_JA: Record<Phase, string> = {
  work: "作業", shortBreak: "短い休憩", longBreak: "長い休憩", done: "完了",
};
const DEFAULTS: Settings = { workMin: 25, shortMin: 5, longMin: 15, longEvery: 4, totalSets: 4 };
const STORE_KEY = "bartimer:settings";
const APP_TITLE = "ポモドーロ・タイマー";
const SEG_COUNT = 20;

// Inline icons (Font Awesome Free 6, solid — CC BY 4.0).
const svgIcon = (viewBox: string, d: string): string =>
  `<svg class="icon" viewBox="${viewBox}" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
const ICON = {
  play: svgIcon("0 0 384 512", "M73 39c-14.8-9.1-33.4-9.4-48.5-.9S0 62.6 0 80L0 432c0 17.4 9.4 33.4 24.5 41.9s33.7 8.1 48.5-.9L361 297c14.3-8.7 23-24.2 23-41s-8.7-32.2-23-41L73 39z"),
  pause: svgIcon("0 0 320 512", "M48 64C21.5 64 0 85.5 0 112L0 400c0 26.5 21.5 48 48 48l32 0c26.5 0 48-21.5 48-48l0-288c0-26.5-21.5-48-48-48L48 64zm192 0c-26.5 0-48 21.5-48 48l0 288c0 26.5 21.5 48 48 48l32 0c26.5 0 48-21.5 48-48l0-288c0-26.5-21.5-48-48-48l-32 0z"),
  again: svgIcon("0 0 512 512", "M386.3 160L336 160c-17.7 0-32 14.3-32 32s14.3 32 32 32l128 0c17.7 0 32-14.3 32-32l0-128c0-17.7-14.3-32-32-32s-32 14.3-32 32l0 51.2L414.4 97.6c-87.5-87.5-229.3-87.5-316.8 0s-87.5 229.3 0 316.8s229.3 87.5 316.8 0c12.5-12.5 12.5-32.8 0-45.3s-32.8-12.5-45.3 0c-62.5 62.5-163.8 62.5-226.3 0s-62.5-163.8 0-226.3s163.8-62.5 226.3 0L386.3 160z"),
  work: svgIcon("0 0 512 512", "M184 48l144 0c4.4 0 8 3.6 8 8l0 40L176 96l0-40c0-4.4 3.6-8 8-8zm-56 8l0 40L64 96C28.7 96 0 124.7 0 160l0 96 192 0 128 0 192 0 0-96c0-35.3-28.7-64-64-64l-64 0 0-40c0-30.9-25.1-56-56-56L184 0c-30.9 0-56 25.1-56 56zM512 288l-192 0 0 32c0 17.7-14.3 32-32 32l-64 0c-17.7 0-32-14.3-32-32l0-32L0 288 0 416c0 35.3 28.7 64 64 64l384 0c35.3 0 64-28.7 64-64l0-128z"),
  shortBreak: svgIcon("0 0 512 512", "M88 0C74.7 0 64 10.7 64 24c0 38.9 23.4 59.4 39.1 73.1l1.1 1C120.5 112.3 128 119.9 128 136c0 13.3 10.7 24 24 24s24-10.7 24-24c0-38.9-23.4-59.4-39.1-73.1l-1.1-1C119.5 47.7 112 40.1 112 24c0-13.3-10.7-24-24-24zM32 192c-17.7 0-32 14.3-32 32L0 416c0 53 43 96 96 96l192 0c53 0 96-43 96-96l16 0c61.9 0 112-50.1 112-112s-50.1-112-112-112l-48 0L32 192zm352 64l16 0c26.5 0 48 21.5 48 48s-21.5 48-48 48l-16 0 0-96zM224 24c0-13.3-10.7-24-24-24s-24 10.7-24 24c0 38.9 23.4 59.4 39.1 73.1l1.1 1C232.5 112.3 240 119.9 240 136c0 13.3 10.7 24 24 24s24-10.7 24-24c0-38.9-23.4-59.4-39.1-73.1l-1.1-1C231.5 47.7 224 40.1 224 24z"),
  longBreak: svgIcon("0 0 640 512", "M64 160C64 89.3 121.3 32 192 32l256 0c70.7 0 128 57.3 128 128l0 33.6c-36.5 7.4-64 39.7-64 78.4l0 48-384 0 0-48c0-38.7-27.5-71-64-78.4L64 160zM544 272c0-20.9 13.4-38.7 32-45.3c5-1.8 10.4-2.7 16-2.7c26.5 0 48 21.5 48 48l0 176c0 17.7-14.3 32-32 32l-32 0c-17.7 0-32-14.3-32-32L96 448c0 17.7-14.3 32-32 32l-32 0c-17.7 0-32-14.3-32-32L0 272c0-26.5 21.5-48 48-48c5.6 0 11 1 16 2.7c18.6 6.6 32 24.4 32 45.3l0 48 0 32 32 0 384 0 32 0 0-32 0-48z"),
  set: svgIcon("0 0 576 512", "M264.5 5.2c14.9-6.9 32.1-6.9 47 0l218.6 101c8.5 3.9 13.9 12.4 13.9 21.8s-5.4 17.9-13.9 21.8l-218.6 101c-14.9 6.9-32.1 6.9-47 0L45.9 149.8C37.4 145.8 32 137.3 32 128s5.4-17.9 13.9-21.8L264.5 5.2zM476.9 209.6l53.2 24.6c8.5 3.9 13.9 12.4 13.9 21.8s-5.4 17.9-13.9 21.8l-218.6 101c-14.9 6.9-32.1 6.9-47 0L45.9 277.8C37.4 273.8 32 265.3 32 256s5.4-17.9 13.9-21.8l53.2-24.6 152 70.2c23.4 10.8 50.4 10.8 73.8 0l152-70.2zm-152 198.2l152-70.2 53.2 24.6c8.5 3.9 13.9 12.4 13.9 21.8s-5.4 17.9-13.9 21.8l-218.6 101c-14.9 6.9-32.1 6.9-47 0L45.9 405.8C37.4 401.8 32 393.3 32 384s5.4-17.9 13.9-21.8l53.2-24.6 152 70.2c23.4 10.8 50.4 10.8 73.8 0z"),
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
const resetBtn = must("reset");
const skipBtn = must("skip");
const overlay = must("overlay");
const overlayText = must("overlay-text");
const announcer = must("announcer");
const themeToggle = must("theme-toggle");
const themeLabel = must("theme-label");
const restoreBtn = must("restore");
const tipsOpenBtn = must("tips-open");
const tipsCloseBtn = must("tips-close");
const tipsDialog = must<HTMLDialogElement>("tips-dialog");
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
let overlayTimer: ReturnType<typeof setTimeout> | null = null;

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
  return Math.max(1, min) * 60000;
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
  if (state.phase === PHASE.DONE) { startSession(); start(); announce("再開しました"); return; }
  if (state.running) { pause(); announce("一時停止"); }
  else { start(); announce(`${PHASE_JA[state.phase]}を開始`); }
}
// 「リセット」はセッション全体（セット数・フェーズ）を最初に戻す。
function reset(): void {
  startSession();
  announce("リセットしました");
}
function skip(): void {
  if (state.phase === PHASE.DONE) { startSession(); return; }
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
function tick(): void {
  const remaining = state.running ? state.endTime - Date.now() : state.remainingMs;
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
    flashOverlay(brk === PHASE.LONG ? "作業終了 — 長い休憩へ" : "作業終了 — 休憩へ");
    announce(`作業終了。${PHASE_JA[brk]}へ移ります`);
    setPhase(brk, { autoStart });
  } else {
    if (state.lastBreak) { finishSession("全セット完了 — おつかれさまでした"); return; }
    flashOverlay("休憩終了 — 作業へ");
    announce("休憩終了。作業へ戻ります");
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
  phaseLabel.innerHTML = PHASE_ICON.done + "<span>完了</span>";
  updateStartBtn();
  flashOverlay(message);
  announce(message);
  document.title = `完了 — ${APP_TITLE}`;
}

// ---------- Rendering ----------
function render(): void {
  const label = state.phase === PHASE.DONE ? "完了" : PHASE_JA[state.phase];
  phaseLabel.innerHTML = PHASE_ICON[state.phase] + `<span>${label}</span>`;
  setLabel.innerHTML = ICON.set + `<span>SET ${Math.min(state.currentSet, settings.totalSets)} / ${settings.totalSets}</span>`;
  const remaining = state.running ? state.endTime - Date.now() : state.remainingMs;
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
}

function renderBar(ratio: number): void {
  const lit = Math.max(0, Math.min(SEG_COUNT, ratio * SEG_COUNT));
  for (let i = 0; i < SEG_COUNT; i++) {
    // Light from the right so the green (high) end empties first and red (low) stays last.
    const fill = Math.max(0, Math.min(1, lit - (SEG_COUNT - 1 - i)));
    segs[i].style.setProperty("--fill", fill.toFixed(3));
  }
}

function updateTitle(str: string): void {
  if (state.phase === PHASE.DONE) return;
  document.title = state.running ? `${str} ・ ${PHASE_JA[state.phase]} — ${APP_TITLE}` : APP_TITLE;
}

function updateStartBtn(): void {
  body.classList.toggle("is-running", state.running);
  let icon: string;
  let label: string;
  if (state.phase === PHASE.DONE) { icon = ICON.again; label = "もう一度"; }
  else if (state.running) { icon = ICON.pause; label = "一時停止"; }
  else { icon = ICON.play; label = "開始"; }
  startIcon.innerHTML = icon;
  startLabel.textContent = label;
  startBtn.setAttribute("aria-pressed", String(state.running));
}

function flashOverlay(text: string): void {
  overlayText.textContent = text;
  overlay.hidden = false;
  // Restart the flash by toggling the class with a reflow — single, idempotent flash.
  overlay.classList.remove("is-flashing");
  void overlay.offsetWidth;
  overlay.classList.add("is-flashing");
  if (overlayTimer !== null) clearTimeout(overlayTimer);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  overlayTimer = setTimeout(() => {
    overlay.hidden = true;
    overlay.classList.remove("is-flashing");
  }, reduce ? 1200 : 950);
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
  themeLabel.textContent = pinned ? (pinned === "dark" ? "ダーク" : "ライト") : "自動";
  themeToggle.setAttribute(
    "aria-label",
    pinned
      ? `テーマ: ${pinned === "dark" ? "ダーク" : "ライト"}固定（自動に戻す）`
      : `テーマ: 自動（${darkMQ.matches ? "ライト" : "ダーク"}に固定）`,
  );
}
function toggleTheme(): void {
  if (getPinned()) localStorage.removeItem("color-scheme");
  else localStorage.setItem("color-scheme", darkMQ.matches ? "light" : "dark");
  applyTheme();
}

// ---------- Settings inputs ----------
function syncInputs(): void {
  inputs.workMin.value = String(settings.workMin);
  inputs.shortMin.value = String(settings.shortMin);
  inputs.longMin.value = String(settings.longMin);
  inputs.longEvery.value = String(settings.longEvery);
  inputs.totalSets.value = String(settings.totalSets);
}
function onInputChange(): void {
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
}
function restoreDefaults(): void {
  Object.assign(settings, {
    workMin: DEFAULTS.workMin, shortMin: DEFAULTS.shortMin, longMin: DEFAULTS.longMin,
    longEvery: DEFAULTS.longEvery, totalSets: DEFAULTS.totalSets,
  });
  syncInputs();
  saveSettings();
  startSession();
  announce("推奨値に戻しました");
}

// ---------- Tips dialog ----------
// Safari lacks the `closedby` attribute; emulate light-dismiss by detecting backdrop clicks.
function wireTipsLightDismiss(): void {
  if ("closedBy" in HTMLDialogElement.prototype) return;
  tipsDialog.addEventListener("click", (e) => {
    if (e.target !== tipsDialog) return;
    const r = tipsDialog.getBoundingClientRect();
    const inside = r.top <= e.clientY && e.clientY <= r.top + r.height
      && r.left <= e.clientX && e.clientX <= r.left + r.width;
    if (!inside) tipsDialog.close();
  });
}

// ---------- Events ----------
function wireEvents(): void {
  startBtn.addEventListener("click", toggleStart);
  resetBtn.addEventListener("click", reset);
  skipBtn.addEventListener("click", skip);
  themeToggle.addEventListener("click", toggleTheme);
  restoreBtn.addEventListener("click", restoreDefaults);
  tipsOpenBtn.addEventListener("click", () => tipsDialog.showModal());
  tipsCloseBtn.addEventListener("click", () => tipsDialog.close());
  wireTipsLightDismiss();
  darkMQ.addEventListener("change", applyTheme);
  Object.values(inputs).forEach((input) => input.addEventListener("change", onInputChange));

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && state.running) {
      requestWakeLock(); // Wake Lock auto-releases when hidden; re-acquire on return
      startTicking();    // realign the countdown after background throttling
    }
  });

  document.addEventListener("keydown", (e) => {
    if (tipsDialog.open) return; // let the modal handle its own keys (Esc closes it)
    const target = e.target;
    const tag = target instanceof HTMLElement ? target.tagName : "";
    if (/^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY|A)$/.test(tag)) return;
    if (e.key === " " || e.code === "Space") { e.preventDefault(); toggleStart(); }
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
}

init();
