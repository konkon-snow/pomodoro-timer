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
const SEG_COUNT = 20;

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
const timeEl = must("time");
const barEl = must("bar");
const phaseLabel = must("phase-label");
const setLabel = must("set-label");
const startBtn = must("start");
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
function reset(): void {
  if (state.phase === PHASE.DONE) { startSession(); announce("リセットしました"); return; }
  pause();
  state.totalMs = state.remainingMs = phaseDurationMs(state.phase);
  state.endTime = 0;
  render();
  announce(`${PHASE_JA[state.phase]}をリセット`);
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
  phaseLabel.textContent = "完了";
  updateStartBtn();
  flashOverlay(message);
  announce(message);
  document.title = "完了 — BAR TIMER";
}

// ---------- Rendering ----------
function render(): void {
  phaseLabel.textContent = state.phase === PHASE.DONE ? "完了" : PHASE_JA[state.phase];
  setLabel.textContent = `SET ${Math.min(state.currentSet, settings.totalSets)} / ${settings.totalSets}`;
  const remaining = state.running ? state.endTime - Date.now() : state.remainingMs;
  renderTime(Math.max(0, remaining));
  renderBar(state.totalMs ? Math.max(0, remaining) / state.totalMs : 0);
  updateStartBtn();
}

function renderTime(ms: number): void {
  const totalSec = Math.ceil(ms / 1000);
  const mm = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const ss = String(totalSec % 60).padStart(2, "0");
  const str = `${mm}:${ss}`;
  timeEl.textContent = str;
  updateTitle(str);
}

function renderBar(ratio: number): void {
  const lit = Math.max(0, Math.min(SEG_COUNT, ratio * SEG_COUNT));
  const activeIndex = Math.ceil(lit) - 1;
  for (let i = 0; i < SEG_COUNT; i++) {
    const fill = Math.max(0, Math.min(1, lit - i));
    segs[i].style.setProperty("--fill", fill.toFixed(3));
    segs[i].classList.toggle("is-active", state.running && i === activeIndex && fill > 0);
  }
}

function updateTitle(str: string): void {
  if (state.phase === PHASE.DONE) return;
  document.title = state.running
    ? `${str} ・ ${PHASE_JA[state.phase]} — BAR TIMER`
    : "BAR TIMER — ポモドーロ・タイマー";
}

function updateStartBtn(): void {
  if (state.phase === PHASE.DONE) {
    startBtn.textContent = "もう一度";
    startBtn.setAttribute("aria-pressed", "false");
    return;
  }
  startBtn.textContent = state.running ? "一時停止" : "開始";
  startBtn.setAttribute("aria-pressed", String(state.running));
}

function flashOverlay(text: string): void {
  overlayText.textContent = text;
  overlay.hidden = false;
  overlay.style.animation = "none";
  void overlay.offsetWidth; // reflow so the flash animation restarts each time
  overlay.style.animation = "";
  if (overlayTimer !== null) clearTimeout(overlayTimer);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  overlayTimer = setTimeout(() => { overlay.hidden = true; }, reduce ? 1200 : 950);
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
