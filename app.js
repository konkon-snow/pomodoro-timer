"use strict";

(() => {
  const PHASE = { WORK: "work", SHORT: "shortBreak", LONG: "longBreak", DONE: "done" };
  const PHASE_JA = { work: "作業", shortBreak: "短い休憩", longBreak: "長い休憩", done: "完了" };
  const DEFAULTS = { mode: "pomodoro", workMin: 25, shortMin: 5, longMin: 15, longEvery: 4, totalSets: 4, simpleMin: 25 };
  const STORE_KEY = "bartimer:settings";
  const SEG_COUNT = 20;
  const TICK_MS = 250;

  const el = (id) => document.getElementById(id);
  const body = document.body;
  const timeEl = el("time");
  const ghostEl = el("ghost");
  const barEl = el("bar");
  const phaseLabel = el("phase-label");
  const setLabel = el("set-label");
  const startBtn = el("start");
  const resetBtn = el("reset");
  const skipBtn = el("skip");
  const overlay = el("overlay");
  const overlayText = el("overlay-text");
  const announcer = el("announcer");
  const themeToggle = el("theme-toggle");
  const themeLabel = el("theme-label");
  const modePomodoroBtn = el("mode-pomodoro");
  const modeSimpleBtn = el("mode-simple");
  const restoreBtn = el("restore");
  const fieldsPomodoro = document.querySelector('[data-fields="pomodoro"]');
  const fieldsSimple = document.querySelector('[data-fields="simple"]');
  const inputs = {
    workMin: el("set-work"), shortMin: el("set-short"), longMin: el("set-long"),
    longEvery: el("set-every"), totalSets: el("set-total"), simpleMin: el("set-simple"),
  };

  const segs = [];
  for (let i = 0; i < SEG_COUNT; i++) {
    const seg = document.createElement("div");
    seg.className = "seg";
    seg.appendChild(Object.assign(document.createElement("i"), { className: "seg__fill" }));
    barEl.appendChild(seg);
    segs.push(seg);
  }

  let settings = loadSettings();
  let mode = settings.mode === "simple" ? "simple" : "pomodoro";
  const state = {
    phase: PHASE.WORK,
    completedWork: 0,
    currentSet: 1,
    lastBreak: false,
    running: false,
    totalMs: 0,
    remainingMs: 0,
    endTime: 0,
  };
  let intervalId = null;
  let wakeLock = null;
  let overlayTimer = null;

  // ---------- Persistence ----------
  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
    } catch { /* ignore corrupt storage */ }
    return { ...DEFAULTS };
  }
  function saveSettings() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch { /* ignore */ }
  }
  const clampInt = (v, min, max, fallback) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };

  // ---------- Phase model ----------
  function phaseDurationMs(phase) {
    if (mode === "simple") return Math.max(1, settings.simpleMin) * 60000;
    const min = phase === PHASE.SHORT ? settings.shortMin
      : phase === PHASE.LONG ? settings.longMin
      : settings.workMin;
    return Math.max(1, min) * 60000;
  }
  const breakAfter = (completedWork) =>
    completedWork % settings.longEvery === 0 ? PHASE.LONG : PHASE.SHORT;

  function setPhase(phase, { autoStart = false } = {}) {
    state.phase = phase;
    state.totalMs = phaseDurationMs(phase);
    state.remainingMs = state.totalMs;
    state.endTime = 0;
    state.running = false;
    body.dataset.phase = mode === "simple" ? "work" : phase;
    render();
    if (autoStart) start();
  }

  function startSession() {
    stopTicking();
    releaseWakeLock();
    state.completedWork = 0;
    state.currentSet = 1;
    state.lastBreak = false;
    setPhase(PHASE.WORK);
  }

  // ---------- Run control ----------
  function start() {
    if (state.running || state.phase === PHASE.DONE) return;
    state.running = true;
    state.endTime = Date.now() + state.remainingMs;
    startTicking();
    requestWakeLock();
    updateStartBtn();
  }
  function pause() {
    if (!state.running) return;
    state.remainingMs = Math.max(0, state.endTime - Date.now());
    state.running = false;
    stopTicking();
    releaseWakeLock();
    updateStartBtn();
  }
  function toggleStart() {
    if (state.phase === PHASE.DONE) { startSession(); start(); announce("再開しました"); return; }
    if (state.running) { pause(); announce("一時停止"); }
    else { start(); announce(`${labelFor(state.phase)}を開始`); }
  }
  function reset() {
    if (state.phase === PHASE.DONE) { startSession(); announce("リセットしました"); return; }
    pause();
    state.totalMs = state.remainingMs = phaseDurationMs(state.phase);
    state.endTime = 0;
    render();
    announce(`${labelFor(state.phase)}をリセット`);
  }
  function skip() {
    if (state.phase === PHASE.DONE) { startSession(); return; }
    const wasRunning = state.running;
    stopTicking();
    state.running = false;
    releaseWakeLock();
    if (mode === "simple") { finishSession("計測終了"); return; }
    advance(wasRunning);
  }

  function startTicking() {
    stopTicking();
    intervalId = setInterval(tick, TICK_MS);
    tick();
  }
  function stopTicking() {
    if (intervalId !== null) { clearInterval(intervalId); intervalId = null; }
  }
  function tick() {
    const remaining = state.running ? state.endTime - Date.now() : state.remainingMs;
    if (remaining <= 0) { completePhase(); return; }
    renderTime(remaining);
    renderBar(remaining / state.totalMs);
  }

  function completePhase() {
    stopTicking();
    state.running = false;
    state.remainingMs = 0;
    renderTime(0);
    renderBar(0);
    releaseWakeLock();
    if (mode === "simple") { finishSession("計測終了"); return; }
    advance(true);
  }

  // Move to the next phase in the classic Pomodoro sequence.
  function advance(autoStart) {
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

  function finishSession(message) {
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
  const labelFor = (phase) => (mode === "simple" ? "計測" : PHASE_JA[phase]);

  function render() {
    body.dataset.mode = mode;
    phaseLabel.textContent = state.phase === PHASE.DONE ? "完了" : labelFor(state.phase);
    setLabel.textContent = `SET ${Math.min(state.currentSet, settings.totalSets)} / ${settings.totalSets}`;
    const remaining = state.running ? state.endTime - Date.now() : state.remainingMs;
    renderTime(Math.max(0, remaining));
    renderBar(state.totalMs ? Math.max(0, remaining) / state.totalMs : 0);
    updateStartBtn();
  }

  function renderTime(ms) {
    const totalSec = Math.ceil(ms / 1000);
    const mm = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const ss = String(totalSec % 60).padStart(2, "0");
    const str = `${mm}:${ss}`;
    timeEl.textContent = str;
    ghostEl.textContent = str.replace(/\d/g, "8"); // unlit-segment ghost behind live digits
    updateTitle(str);
  }

  function renderBar(ratio) {
    const lit = Math.max(0, Math.min(SEG_COUNT, ratio * SEG_COUNT));
    const activeIndex = Math.ceil(lit) - 1;
    for (let i = 0; i < SEG_COUNT; i++) {
      const fill = Math.max(0, Math.min(1, lit - i));
      segs[i].style.setProperty("--fill", fill.toFixed(3));
      segs[i].classList.toggle("is-active", state.running && i === activeIndex && fill > 0);
    }
  }

  function updateTitle(str) {
    if (state.phase === PHASE.DONE) return;
    document.title = state.running
      ? `${str} ・ ${labelFor(state.phase)} — BAR TIMER`
      : "BAR TIMER — ポモドーロ・タイマー";
  }

  function updateStartBtn() {
    if (state.phase === PHASE.DONE) {
      startBtn.textContent = "もう一度";
      startBtn.setAttribute("aria-pressed", "false");
      return;
    }
    startBtn.textContent = state.running ? "一時停止" : "開始";
    startBtn.setAttribute("aria-pressed", String(state.running));
  }

  function flashOverlay(text) {
    overlayText.textContent = text;
    overlay.hidden = false;
    overlay.style.animation = "none";
    void overlay.offsetWidth; // reflow so the flash animation restarts each time
    overlay.style.animation = "";
    clearTimeout(overlayTimer);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    overlayTimer = setTimeout(() => { overlay.hidden = true; }, reduce ? 1200 : 950);
  }

  function announce(message) {
    announcer.textContent = "";
    requestAnimationFrame(() => { announcer.textContent = message; });
  }

  // ---------- Wake Lock ----------
  async function requestWakeLock() {
    if (!("wakeLock" in navigator)) return;
    try {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    } catch { /* denied or unsupported — ignore */ }
  }
  function releaseWakeLock() {
    if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
  }

  // ---------- Theme (auto / pinned-opposite two-state) ----------
  const meta = document.querySelector('meta[name="color-scheme"]');
  const darkMQ = matchMedia("(prefers-color-scheme: dark)");
  const getPinned = () => {
    const v = localStorage.getItem("color-scheme");
    return v === "light" || v === "dark" ? v : null;
  };
  function applyTheme() {
    const pinned = getPinned();
    if (pinned) document.documentElement.dataset.scheme = pinned;
    else delete document.documentElement.dataset.scheme;
    meta.content = pinned || "light dark";
    themeLabel.textContent = pinned ? (pinned === "dark" ? "ダーク" : "ライト") : "自動";
    themeToggle.setAttribute(
      "aria-label",
      pinned
        ? `テーマ: ${pinned === "dark" ? "ダーク" : "ライト"}固定（自動に戻す）`
        : `テーマ: 自動（${darkMQ.matches ? "ライト" : "ダーク"}に固定）`
    );
  }
  function toggleTheme() {
    if (getPinned()) localStorage.removeItem("color-scheme");
    else localStorage.setItem("color-scheme", darkMQ.matches ? "light" : "dark");
    applyTheme();
  }

  // ---------- Settings inputs ----------
  function syncInputs() {
    inputs.workMin.value = settings.workMin;
    inputs.shortMin.value = settings.shortMin;
    inputs.longMin.value = settings.longMin;
    inputs.longEvery.value = settings.longEvery;
    inputs.totalSets.value = settings.totalSets;
    inputs.simpleMin.value = settings.simpleMin;
  }
  function onInputChange() {
    settings.workMin = clampInt(inputs.workMin.value, 1, 199, DEFAULTS.workMin);
    settings.shortMin = clampInt(inputs.shortMin.value, 1, 199, DEFAULTS.shortMin);
    settings.longMin = clampInt(inputs.longMin.value, 1, 199, DEFAULTS.longMin);
    settings.longEvery = clampInt(inputs.longEvery.value, 1, 12, DEFAULTS.longEvery);
    settings.totalSets = clampInt(inputs.totalSets.value, 1, 20, DEFAULTS.totalSets);
    settings.simpleMin = clampInt(inputs.simpleMin.value, 1, 199, DEFAULTS.simpleMin);
    syncInputs();
    saveSettings();
    if (!state.running && state.phase !== PHASE.DONE) {
      state.totalMs = state.remainingMs = phaseDurationMs(state.phase);
      state.endTime = 0;
      render();
    }
  }
  function restoreDefaults() {
    Object.assign(settings, {
      workMin: DEFAULTS.workMin, shortMin: DEFAULTS.shortMin, longMin: DEFAULTS.longMin,
      longEvery: DEFAULTS.longEvery, totalSets: DEFAULTS.totalSets, simpleMin: DEFAULTS.simpleMin,
    });
    syncInputs();
    saveSettings();
    startSession();
    announce("推奨値に戻しました");
  }

  function setMode(next) {
    if (mode === next) return;
    mode = next;
    settings.mode = next;
    saveSettings();
    modePomodoroBtn.setAttribute("aria-pressed", String(next === "pomodoro"));
    modeSimpleBtn.setAttribute("aria-pressed", String(next === "simple"));
    fieldsPomodoro.hidden = next !== "pomodoro";
    fieldsSimple.hidden = next !== "simple";
    startSession();
  }

  // ---------- Events ----------
  function wireEvents() {
    startBtn.addEventListener("click", toggleStart);
    resetBtn.addEventListener("click", reset);
    skipBtn.addEventListener("click", skip);
    themeToggle.addEventListener("click", toggleTheme);
    restoreBtn.addEventListener("click", restoreDefaults);
    modePomodoroBtn.addEventListener("click", () => setMode("pomodoro"));
    modeSimpleBtn.addEventListener("click", () => setMode("simple"));
    darkMQ.addEventListener("change", applyTheme);
    Object.values(inputs).forEach((input) => input.addEventListener("change", onInputChange));

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && state.running) {
        requestWakeLock(); // Wake Lock auto-releases when hidden; re-acquire on return
        tick();
      }
    });

    document.addEventListener("keydown", (e) => {
      const tag = e.target && e.target.tagName;
      if (tag && /^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY|A)$/.test(tag)) return;
      if (e.key === " " || e.code === "Space") { e.preventDefault(); toggleStart(); }
      else if (e.key === "r" || e.key === "R") reset();
      else if (e.key === "s" || e.key === "S") skip();
    });
  }

  // ---------- Init ----------
  function init() {
    syncInputs();
    modePomodoroBtn.setAttribute("aria-pressed", String(mode === "pomodoro"));
    modeSimpleBtn.setAttribute("aria-pressed", String(mode === "simple"));
    fieldsPomodoro.hidden = mode !== "pomodoro";
    fieldsSimple.hidden = mode !== "simple";
    body.dataset.mode = mode;
    applyTheme();
    wireEvents();
    startSession();
  }

  init();
})();
