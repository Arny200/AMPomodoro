const DURATIONS = {
  focus: 25 * 60,
  shortBreak: 5 * 60,
  longBreak: 15 * 60,
};

const MODE_LABELS = {
  focus: "FOCUS",
  shortBreak: "SHORT BREAK",
  longBreak: "LONG BREAK",
};

const SLOT_RANGES = [
  "00:00–05:59",
  "06:00–11:59",
  "12:00–17:59",
  "18:00–23:59",
];

const DAYS_TO_SHOW = 21;
const STORAGE_KEY = "ampomodoro_session_matrix_v1";
const THEME_KEY = "ampomodoro_theme_v1";

let currentMode = "focus";
let remainingSeconds = DURATIONS[currentMode];
let isRunning = false;
let completedPomodoros = 0;
let soundEnabled = true;
let drawerOpen = false;
let intervalId = null;
let logoTapTimer = null;
let sessionHistory = loadHistory();
let sceneAnimId = null;

const appShell = document.querySelector(".app-shell");
const drawerToggleBtn = document.getElementById("drawerToggleBtn");
const drawerBackdrop = document.getElementById("drawerBackdrop");
const detailsDrawer = document.getElementById("detailsDrawer");
const timerTapArea = document.getElementById("timerTapArea");
const timerDisplay = document.getElementById("timerDisplay");
const progressFill = document.getElementById("progressFill");
const statusLabel = document.getElementById("statusLabel");
const startPauseBtn = document.getElementById("startPauseBtn");
const resetBtn = document.getElementById("resetBtn");
const skipBtn = document.getElementById("skipBtn");
const completedCount = document.getElementById("completedCount");
const soundToggleBtn = document.getElementById("soundToggleBtn");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");
const habitGrid = document.getElementById("habitGrid");
const habitReadout = document.getElementById("habitReadout");
const clockReadout = document.getElementById("clockReadout");
const modeButtons = Array.from(document.querySelectorAll(".mode-btn"));

const themeDropdown = document.getElementById("themeDropdown");
const themeDropdownBtn = document.getElementById("themeDropdownBtn");
const themeDropdownMenu = document.getElementById("themeDropdownMenu");
const themeDropdownValue = document.getElementById("themeDropdownValue");
const themeOptions = Array.from(themeDropdownMenu.querySelectorAll(".dropdown-option"));

const spaceCanvas = document.getElementById("spaceCanvas");

const spaceState = {
  stars: Array.from({ length: 150 }, (_, i) => ({
    x: ((i * 97 + 19) % 1000) / 1000,
    y: ((i * 53 + 29) % 1000) / 1000,
    r: i % 10 === 0 ? 1.9 : 0.65 + (i % 3) * 0.45,
    twinkle: i * 0.85,
    drift: 0.00003 + (i % 4) * 0.00002,
    warm: i % 2 === 0,
  })),
};

function drawSpaceScene(ctx, w, h, t) {
  ctx.clearRect(0, 0, w, h);
  spaceState.stars.forEach((st) => {
    const sx = ((st.x + t * st.drift) % 1) * w;
    const sy = st.y * h;
    const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 0.0024 + st.twinkle));
    ctx.save();
    ctx.globalAlpha = twinkle;
    ctx.fillStyle = st.warm ? "#fed7aa" : "#fef3c7";
    ctx.beginPath();
    ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
}

function resizeCanvases() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (!spaceCanvas) return;
  spaceCanvas.width = Math.floor(window.innerWidth * dpr);
  spaceCanvas.height = Math.floor(window.innerHeight * dpr);
  const ctx = spaceCanvas.getContext("2d");
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function animateThemeScene(t) {
  const activeTheme = document.documentElement.getAttribute("data-theme");
  if (activeTheme === "space" && spaceCanvas) {
    const ctx = spaceCanvas.getContext("2d");
    if (ctx) drawSpaceScene(ctx, window.innerWidth, window.innerHeight, t);
  }
  sceneAnimId = requestAnimationFrame(animateThemeScene);
}

function applyTheme(themeValue) {
  const valid = themeOptions.some((o) => o.dataset.value === themeValue) ? themeValue : "amoled";
  document.documentElement.setAttribute("data-theme", valid);
  themeOptions.forEach((item) => {
    const selected = item.dataset.value === valid;
    item.classList.toggle("is-selected", selected);
    item.setAttribute("aria-selected", String(selected));
    const mark = item.querySelector(".option-mark");
    if (mark) mark.textContent = selected ? "ACTIVE" : "";
    if (selected) {
      themeDropdownValue.textContent = item.firstElementChild.textContent;
    }
  });
  try {
    localStorage.setItem(THEME_KEY, valid);
  } catch {
    // Ignore storage errors
  }
}

function loadTheme() {
  try {
    return localStorage.getItem(THEME_KEY) || "amoled";
  } catch {
    return "amoled";
  }
}

function loadHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveHistory() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessionHistory));
  } catch {
    // Ignore storage quota errors
  }
}

function getDateKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getSlotIndex(hour) {
  return Math.min(3, Math.max(0, Math.floor(hour / 6)));
}

function recordCompletedFocus(dateObj = new Date()) {
  const key = getDateKey(dateObj);
  const slot = getSlotIndex(dateObj.getHours());
  if (!sessionHistory[key]) {
    sessionHistory[key] = [0, 0, 0, 0];
  }
  sessionHistory[key][slot] = (sessionHistory[key][slot] || 0) + 1;
  saveHistory();
  renderHabitMatrix();
}

function getIntensityLevel(count) {
  if (!count || count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  return 3;
}

function renderHabitMatrix() {
  habitGrid.innerHTML = "";
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let dayOffset = -(DAYS_TO_SHOW - 1); dayOffset <= 0; dayOffset += 1) {
    const d = new Date(today);
    d.setDate(today.getDate() + dayOffset);
    const key = getDateKey(d);
    const shortDate = d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const daySlots = sessionHistory[key] || [0, 0, 0, 0];

    for (let slot = 0; slot < 4; slot += 1) {
      const count = daySlots[slot] || 0;
      const lvl = getIntensityLevel(count);
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = `habit-cell lvl-${lvl}`;
      const summary = `${shortDate} · ${SLOT_RANGES[slot]} · ${count} ${count === 1 ? "SESSION" : "SESSIONS"}`;
      cell.setAttribute("aria-label", summary);
      cell.dataset.summary = summary;

      cell.addEventListener("mouseenter", () => {
        habitReadout.textContent = summary.toUpperCase();
      });
      cell.addEventListener("focus", () => {
        habitReadout.textContent = summary.toUpperCase();
      });
      cell.addEventListener("click", () => {
        habitReadout.textContent = summary.toUpperCase();
      });

      habitGrid.appendChild(cell);
    }
  }
}

function formatSeconds(totalSec) {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function updateClock() {
  const now = new Date();
  clockReadout.textContent = now.toTimeString().slice(0, 8);
}

function playChime() {
  if (!soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.45);
  } catch {
    // Ignore audio errors if blocked by browser
  }
}

function setDrawer(open) {
  drawerOpen = open;
  appShell.classList.toggle("drawer-open", drawerOpen);
  drawerToggleBtn.setAttribute("aria-expanded", String(drawerOpen));
  detailsDrawer.setAttribute("aria-hidden", String(!drawerOpen));
  drawerBackdrop.setAttribute("aria-hidden", String(!drawerOpen));
  if (!drawerOpen) {
    setDropdown(false);
  }
}

function setDropdown(open) {
  themeDropdown.classList.toggle("is-open", open);
  themeDropdownBtn.setAttribute("aria-expanded", String(open));
}

async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    } else {
      await document.exitFullscreen();
    }
  } catch {
    // Ignore fullscreen errors if blocked by browser context
  }
}

function render() {
  const total = DURATIONS[currentMode];
  const formatted = formatSeconds(remainingSeconds);
  timerDisplay.textContent = formatted;
  document.title = `${formatted} — ${MODE_LABELS[currentMode]} | AMPomodoro`;

  const pct = Math.max(0, Math.min(100, (remainingSeconds / total) * 100));
  progressFill.style.width = `${pct}%`;

  appShell.classList.toggle("is-running", isRunning);
  statusLabel.textContent = isRunning ? MODE_LABELS[currentMode] : "STANDBY";
  startPauseBtn.textContent = isRunning ? "PAUSE" : "START";
  startPauseBtn.classList.toggle("is-active", isRunning);
  completedCount.textContent = String(completedPomodoros);

  modeButtons.forEach((btn) => {
    const active = btn.dataset.mode === currentMode;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", String(active));
  });
}

function pauseTimer() {
  isRunning = false;
  clearInterval(intervalId);
  intervalId = null;
  render();
}

function handleComplete() {
  pauseTimer();
  playChime();

  if (currentMode === "focus") {
    completedPomodoros += 1;
    recordCompletedFocus(new Date());
    const nextMode = completedPomodoros % 4 === 0 ? "longBreak" : "shortBreak";
    setMode(nextMode);
  } else {
    setMode("focus");
  }
}

function startTimer() {
  if (isRunning) return;
  isRunning = true;
  render();

  intervalId = setInterval(() => {
    if (remainingSeconds > 1) {
      remainingSeconds -= 1;
      render();
    } else {
      remainingSeconds = 0;
      render();
      handleComplete();
    }
  }, 1000);
}

function toggleTimer() {
  if (isRunning) pauseTimer();
  else startTimer();
}

function setMode(mode) {
  pauseTimer();
  currentMode = mode;
  remainingSeconds = DURATIONS[mode];
  render();
}

drawerToggleBtn.addEventListener("click", () => {
  clearTimeout(logoTapTimer);
  logoTapTimer = setTimeout(() => {
    setDrawer(!drawerOpen);
  }, 210);
});

drawerToggleBtn.addEventListener("dblclick", (event) => {
  event.preventDefault();
  clearTimeout(logoTapTimer);
  logoTapTimer = null;
  toggleFullscreen();
});

drawerBackdrop.addEventListener("click", () => setDrawer(false));

themeDropdownBtn.addEventListener("click", (event) => {
  event.stopPropagation();
  const isOpen = themeDropdown.classList.contains("is-open");
  setDropdown(!isOpen);
});

themeOptions.forEach((opt) => {
  opt.addEventListener("click", () => {
    applyTheme(opt.dataset.value);
    setDropdown(false);
  });
});

document.addEventListener("click", (event) => {
  if (!themeDropdown.contains(event.target)) {
    setDropdown(false);
  }
});

clearHistoryBtn.addEventListener("click", () => {
  sessionHistory = {};
  saveHistory();
  renderHabitMatrix();
  habitReadout.textContent = "HISTORY CLEARED";
});

timerTapArea.addEventListener("click", toggleTimer);
startPauseBtn.addEventListener("click", toggleTimer);

resetBtn.addEventListener("click", () => {
  pauseTimer();
  remainingSeconds = DURATIONS[currentMode];
  render();
});

skipBtn.addEventListener("click", handleComplete);

modeButtons.forEach((btn) => {
  btn.addEventListener("click", () => setMode(btn.dataset.mode));
});

soundToggleBtn.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  soundToggleBtn.textContent = soundEnabled ? "ENABLED" : "MUTED";
  soundToggleBtn.setAttribute("aria-pressed", String(soundEnabled));
});

document.addEventListener("keydown", (event) => {
  if (event.code === "Escape") {
    if (themeDropdown.classList.contains("is-open")) {
      setDropdown(false);
    } else if (drawerOpen) {
      setDrawer(false);
    }
  } else if (event.code === "Space") {
    event.preventDefault();
    toggleTimer();
  }
});

window.addEventListener("resize", resizeCanvases);
resizeCanvases();
applyTheme(loadTheme());
if (!sceneAnimId) {
  sceneAnimId = requestAnimationFrame(animateThemeScene);
}
updateClock();
setInterval(updateClock, 1000);
renderHabitMatrix();
render();
