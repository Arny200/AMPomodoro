const MODE_LABELS = {
  focus: "FOCUS",
  shortBreak: "SHORT BREAK",
  longBreak: "LONG BREAK",
};

const SLOT_COUNT = 8;
const SLOT_RANGES = [
  "00:00–02:59",
  "03:00–05:59",
  "06:00–08:59",
  "09:00–11:59",
  "12:00–14:59",
  "15:00–17:59",
  "18:00–20:59",
  "21:00–23:59",
];

const DEFAULT_THEME = "mystical";
const DAYS_TO_SHOW = 21;
const STORAGE_KEY = "ampomodoro_session_matrix_v2";
const THEME_KEY = "ampomodoro_theme_v1";
const TIMES_KEY = "ampomodoro_custom_times_v1";
const LOFI_KEY = "ampomodoro_lofi_music_v1";
const TELEMETRY_KEY = "ampomodoro_local_telemetry_v1";
const ADMIN_PASSKEY = "AMPomodoro200-Arny200";

let customTimes = loadCustomTimes();

function getDurations() {
  const workSec = Math.max(1, Number(customTimes.workMin) || 25) * 60;
  const breakSec = Math.max(1, Number(customTimes.breakMin) || 5) * 60;
  return {
    focus: workSec,
    shortBreak: breakSec,
    longBreak: breakSec * 3,
  };
}

// Display modes: "timer" | "stopwatch" | "clock"
let displayView = "timer";
let currentMode = "focus";
let remainingSeconds = getDurations().focus;
let stopwatchSeconds = 0;
let isRunning = false;
let completedPomodoros = 0;
let soundEnabled = true;
let lofiMusicEnabled = loadLofiSetting(); // Off by default on first visit
let drawerOpen = false;
let adminAuthOpen = false;
let adminUnlocked = false;
let intervalId = null;
let logoTapTimer = null;
let logoHoldTimer = null;
let logoHoldTriggered = false;
let holdTimeoutId = null;
let holdTriggered = false;
let durationAnimId = null;
let sessionHistory = loadHistory();
let telemetry = initTelemetry();
let sceneAnimId = null;

// Clean lofi hip-hop Web Audio engine (low-scratch / warm pad & soft groove)
let lofiCtx = null;
let lofiMasterGain = null;
let lofiFilter = null;
let lofiLoopTimer = null;
let lofiStep = 0;
let activeLofiNodes = [];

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
const lofiMusicBtn = document.getElementById("lofiMusicBtn");
const workMinutesInput = document.getElementById("workMinutesInput");
const breakMinutesInput = document.getElementById("breakMinutesInput");
const workDecBtn = document.getElementById("workDecBtn");
const workIncBtn = document.getElementById("workIncBtn");
const breakDecBtn = document.getElementById("breakDecBtn");
const breakIncBtn = document.getElementById("breakIncBtn");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");
const habitGrid = document.getElementById("habitGrid");
const habitReadout = document.getElementById("habitReadout");
const clockReadout = document.getElementById("clockReadout");
const modeButtons = Array.from(document.querySelectorAll(".mode-btn"));

const adminAuthModal = document.getElementById("adminAuthModal");
const adminAuthForm = document.getElementById("adminAuthForm");
const adminPasswordInput = document.getElementById("adminPasswordInput");
const adminAuthError = document.getElementById("adminAuthError");
const closeAdminAuthBtn = document.getElementById("closeAdminAuthBtn");
const adminDashboard = document.getElementById("adminDashboard");
const refreshAdminBtn = document.getElementById("refreshAdminBtn");
const lockAdminBtn = document.getElementById("lockAdminBtn");
const adminTrafficMetrics = document.getElementById("adminTrafficMetrics");
const adminClientMetrics = document.getElementById("adminClientMetrics");
const adminStorageMetrics = document.getElementById("adminStorageMetrics");
const adminEventLog = document.getElementById("adminEventLog");

const themeDropdown = document.getElementById("themeDropdown");
const themeDropdownBtn = document.getElementById("themeDropdownBtn");
const themeDropdownMenu = document.getElementById("themeDropdownMenu");
const themeDropdownValue = document.getElementById("themeDropdownValue");
const themeOptions = Array.from(themeDropdownMenu.querySelectorAll(".dropdown-option"));

const spaceCanvas = document.getElementById("spaceCanvas");
const f1Canvas = document.getElementById("f1Canvas");
const aviationCanvas = document.getElementById("aviationCanvas");

function initTelemetry() {
  const nowIso = new Date().toISOString();
  let data = {
    totalVisits: 0,
    firstVisit: nowIso,
    lastVisit: nowIso,
    initialReferrer: document.referrer || "Direct / None",
    events: [],
  };
  try {
    const raw = localStorage.getItem(TELEMETRY_KEY);
    if (raw) {
      data = { ...data, ...JSON.parse(raw) };
    }
  } catch {
    // Ignore storage parse error
  }
  data.totalVisits = (Number(data.totalVisits) || 0) + 1;
  data.lastVisit = nowIso;
  if (!data.firstVisit) data.firstVisit = nowIso;
  if (!Array.isArray(data.events)) data.events = [];
  data.events.unshift(`${new Date().toLocaleTimeString()} · Page visit #${data.totalVisits}`);
  data.events = data.events.slice(0, 35);
  try {
    localStorage.setItem(TELEMETRY_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage error
  }
  return data;
}

function recordTelemetryEvent(label) {
  const entry = `${new Date().toLocaleTimeString()} · ${label}`;
  telemetry.events = [entry, ...(telemetry.events || [])].slice(0, 35);
  telemetry.lastVisit = new Date().toISOString();
  try {
    localStorage.setItem(TELEMETRY_KEY, JSON.stringify(telemetry));
  } catch {
    // Ignore storage error
  }
  if (adminUnlocked && appShell.classList.contains("admin-dash-open")) {
    renderAdminDashboard();
  }
}

function getStorageUsageKb() {
  let bytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      const v = k ? localStorage.getItem(k) : "";
      bytes += ((k ? k.length : 0) + (v ? v.length : 0)) * 2;
    }
  } catch {
    return "N/A";
  }
  return `${(bytes / 1024).toFixed(2)} KB`;
}

function renderKvRows(container, rows) {
  container.innerHTML = rows
    .map(
      ([k, v]) =>
        `<div class="admin-kv"><span class="admin-k">${k}</span><span class="admin-v">${v}</span></div>`
    )
    .join("");
}

function renderAdminDashboard() {
  const activeTheme = document.documentElement.getAttribute("data-theme") || DEFAULT_THEME;
  renderKvRows(adminTrafficMetrics, [
    ["LOCAL VISITS", String(telemetry.totalVisits)],
    ["FIRST VISIT", new Date(telemetry.firstVisit).toLocaleString()],
    ["LAST VISIT", new Date(telemetry.lastVisit).toLocaleString()],
    ["REFERRER", telemetry.initialReferrer || "Direct / None"],
    ["ORIGIN", window.location.origin || "local"],
    ["PATHNAME", window.location.pathname || "/"],
  ]);

  renderKvRows(adminClientMetrics, [
    ["LANGUAGE", navigator.language || "unknown"],
    ["PLATFORM", navigator.platform || "unknown"],
    ["ONLINE STATUS", navigator.onLine ? "ONLINE" : "OFFLINE"],
    ["VIEWPORT", `${window.innerWidth} × ${window.innerHeight}`],
    ["SCREEN", `${window.screen.width} × ${window.screen.height}`],
    ["PIXEL RATIO", String(window.devicePixelRatio || 1)],
    ["USER AGENT", navigator.userAgent || "unknown"],
  ]);

  renderKvRows(adminStorageMetrics, [
    ["ACTIVE THEME", activeTheme.toUpperCase()],
    ["SESSION VIEW", displayView.toUpperCase()],
    ["POMODORO MODE", currentMode.toUpperCase()],
    ["CUSTOM WORK / BREAK", `${customTimes.workMin}m / ${customTimes.breakMin}m`],
    ["COMPLETED FOCUS", String(completedPomodoros)],
    ["LOFI AUDIO", lofiMusicEnabled ? "ON" : "OFF"],
    ["LOCALSTORAGE SIZE", getStorageUsageKb()],
  ]);

  adminEventLog.innerHTML = (telemetry.events || [])
    .map((ev) => `<div class="admin-event-item">${ev}</div>`)
    .join("");
}

function openAdminAuth() {
  setDrawer(false);
  adminAuthOpen = true;
  adminAuthError.textContent = "";
  adminPasswordInput.value = "";
  appShell.classList.add("admin-auth-open");
  appShell.classList.remove("admin-dash-open");
  adminAuthModal.setAttribute("aria-hidden", "false");
  setTimeout(() => adminPasswordInput.focus(), 60);
}

function closeAdminOverlays() {
  adminAuthOpen = false;
  appShell.classList.remove("admin-auth-open", "admin-dash-open");
  adminAuthModal.setAttribute("aria-hidden", "true");
  adminDashboard.setAttribute("aria-hidden", "true");
}

function openAdminDashboard() {
  adminAuthOpen = false;
  adminUnlocked = true;
  appShell.classList.remove("admin-auth-open");
  appShell.classList.add("admin-dash-open");
  adminAuthModal.setAttribute("aria-hidden", "true");
  adminDashboard.setAttribute("aria-hidden", "false");
  renderAdminDashboard();
  recordTelemetryEvent("Admin dashboard unlocked");
}

adminAuthForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (adminPasswordInput.value === ADMIN_PASSKEY) {
    adminAuthError.textContent = "";
    openAdminDashboard();
  } else {
    adminAuthError.textContent = "INVALID PASSKEY";
  }
});

closeAdminAuthBtn.addEventListener("click", () => {
  closeAdminOverlays();
});

refreshAdminBtn.addEventListener("click", () => {
  renderAdminDashboard();
});

lockAdminBtn.addEventListener("click", () => {
  adminUnlocked = false;
  closeAdminOverlays();
});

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

const f1State = {
  streaks: Array.from({ length: 28 }, (_, i) => ({
    x: ((i * 71 + 7) % 100) / 100,
    y: ((i * 37 + 9) % 100) / 100,
    len: 90 + ((i * 67) % 190),
    speed: 0.0006 + (i % 5) * 0.00022,
    phase: i * 1.1,
    hot: i % 3 === 0,
  })),
};

const aviationState = {
  waypoints: Array.from({ length: 55 }, (_, i) => ({
    x: ((i * 83 + 11) % 1000) / 1000,
    y: ((i * 61 + 23) % 1000) / 1000,
    r: i % 11 === 0 ? 1.8 : 0.8 + (i % 3) * 0.35,
    driftX: 0.00004 + (i % 3) * 0.00002,
    phase: i * 0.6,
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

function drawF1Scene(ctx, w, h, t) {
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.strokeStyle = "rgba(248, 113, 113, 0.055)";
  ctx.lineWidth = 1;
  const spacing = 72;
  const offset = (t * 0.04) % spacing;
  for (let x = -spacing + offset; x < w + spacing; x += spacing) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x - h * 0.14, h);
    ctx.stroke();
  }
  ctx.restore();

  f1State.streaks.forEach((s) => {
    const sx = (((s.x + t * s.speed) % 1.3) - 0.18) * w;
    const sy = s.y * h;
    const alpha = 0.16 + 0.24 * (0.5 + 0.5 * Math.sin(t * 0.0032 + s.phase));
    const grad = ctx.createLinearGradient(sx, sy, sx + s.len, sy);
    if (s.hot) {
      grad.addColorStop(0, "transparent");
      grad.addColorStop(0.7, `rgba(239, 68, 68, ${alpha})`);
      grad.addColorStop(1, "rgba(251, 146, 60, 0.05)");
    } else {
      grad.addColorStop(0, "transparent");
      grad.addColorStop(0.75, `rgba(254, 202, 202, ${alpha * 0.55})`);
      grad.addColorStop(1, "transparent");
    }
    ctx.strokeStyle = grad;
    ctx.lineWidth = s.hot ? 2.1 : 1.1;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + s.len, sy);
    ctx.stroke();
  });
}

function drawAviationScene(ctx, w, h, t) {
  ctx.clearRect(0, 0, w, h);

  aviationState.waypoints.forEach((pt) => {
    const px = ((pt.x + t * pt.driftX) % 1) * w;
    const py = pt.y * h;
    const alpha = 0.22 + 0.45 * (0.5 + 0.5 * Math.sin(t * 0.002 + pt.phase));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pt.r > 1.6 ? "#fde68a" : "#7dd3fc";
    ctx.beginPath();
    ctx.arc(px, py, pt.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  const progress = ((t * 0.000045) % 1.15) - 0.08;
  const p0x = w * 0.08;
  const p0y = h * 0.84;
  const p1x = w * 0.52;
  const p1y = h * 0.46;
  const p2x = w * 0.94;
  const p2y = h * 0.18;

  const inv = 1 - progress;
  const ax = inv * inv * p0x + 2 * inv * progress * p1x + progress * progress * p2x;
  const ay = inv * inv * p0y + 2 * inv * progress * p1y + progress * progress * p2y;
  const dx = 2 * inv * (p1x - p0x) + 2 * progress * (p2x - p1x);
  const dy = 2 * inv * (p1y - p0y) + 2 * progress * (p2y - p1y);
  const angle = Math.atan2(dy, dx);

  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(angle);

  const trail = ctx.createLinearGradient(-150, 0, -14, 0);
  trail.addColorStop(0, "rgba(186, 230, 253, 0)");
  trail.addColorStop(1, "rgba(224, 242, 254, 0.35)");
  ctx.strokeStyle = trail;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-150, 0);
  ctx.lineTo(-14, 0);
  ctx.stroke();

  ctx.fillStyle = "rgba(224, 242, 254, 0.68)";
  ctx.beginPath();
  ctx.moveTo(22, 0);
  ctx.lineTo(-8, -3.5);
  ctx.lineTo(-22, -17);
  ctx.lineTo(-16, -3);
  ctx.lineTo(-24, -1.5);
  ctx.lineTo(-30, -9);
  ctx.lineTo(-25, 0);
  ctx.lineTo(-30, 9);
  ctx.lineTo(-24, 1.5);
  ctx.lineTo(-16, 3);
  ctx.lineTo(-22, 17);
  ctx.lineTo(-8, 3.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function resizeCanvases() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  [spaceCanvas, f1Canvas, aviationCanvas].forEach((canvas) => {
    if (!canvas) return;
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    const ctx = canvas.getContext("2d");
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  });
}

function animateThemeScene(t) {
  const activeTheme = document.documentElement.getAttribute("data-theme");
  if (activeTheme === "space" && spaceCanvas) {
    const ctx = spaceCanvas.getContext("2d");
    if (ctx) drawSpaceScene(ctx, window.innerWidth, window.innerHeight, t);
  } else if (activeTheme === "formula1" && f1Canvas) {
    const ctx = f1Canvas.getContext("2d");
    if (ctx) drawF1Scene(ctx, window.innerWidth, window.innerHeight, t);
  } else if (activeTheme === "aviation" && aviationCanvas) {
    const ctx = aviationCanvas.getContext("2d");
    if (ctx) drawAviationScene(ctx, window.innerWidth, window.innerHeight, t);
  }
  sceneAnimId = requestAnimationFrame(animateThemeScene);
}

/* Smooth, low-scratch theme-tailored Lofi Hip-Hop synthesizer */
const LOFI_THEMES = {
  amoled: {
    stepMs: 400,
    filterHz: 780,
    chords: [
      [130.81, 155.56, 196.0, 233.08],
      [174.61, 207.65, 261.63, 311.13],
      [103.83, 130.81, 155.56, 196.0],
      [116.54, 146.83, 174.61, 220.0],
    ],
    bass: [65.41, 87.31, 51.91, 58.27],
    leadNotes: [392.0, 466.16, 523.25, 392.0, 311.13],
  },
  ambience: {
    stepMs: 390,
    filterHz: 940,
    chords: [
      [146.83, 174.61, 220.0, 261.63],
      [110.0, 130.81, 164.81, 196.0],
      [130.81, 164.81, 196.0, 246.94],
      [98.0, 123.47, 146.83, 174.61],
    ],
    bass: [73.42, 55.0, 65.41, 49.0],
    leadNotes: [440.0, 523.25, 587.33, 493.88, 392.0],
  },
  mystical: {
    stepMs: 410,
    filterHz: 880,
    chords: [
      [164.81, 196.0, 246.94, 293.66],
      [110.0, 130.81, 164.81, 220.0],
      [130.81, 164.81, 196.0, 246.94],
      [123.47, 146.83, 185.0, 220.0],
    ],
    bass: [82.41, 55.0, 65.41, 61.74],
    leadNotes: [493.88, 587.33, 659.25, 523.25, 392.0],
  },
  space: {
    stepMs: 420,
    filterHz: 820,
    chords: [
      [110.0, 138.59, 164.81, 207.65],
      [146.83, 185.0, 220.0, 277.18],
      [123.47, 155.56, 185.0, 233.08],
      [164.81, 207.65, 246.94, 311.13],
    ],
    bass: [55.0, 73.42, 61.74, 82.41],
    leadNotes: [415.3, 493.88, 554.37, 440.0, 369.99],
  },
  formula1: {
    stepMs: 355,
    filterHz: 860,
    chords: [
      [116.54, 146.83, 174.61, 220.0],
      [87.31, 103.83, 130.81, 155.56],
      [103.83, 130.81, 155.56, 196.0],
      [98.0, 116.54, 146.83, 174.61],
    ],
    bass: [58.27, 43.65, 51.91, 49.0],
    leadNotes: [349.23, 440.0, 466.16, 392.0, 311.13],
  },
  aviation: {
    stepMs: 385,
    filterHz: 980,
    chords: [
      [138.59, 164.81, 207.65, 246.94],
      [185.0, 220.0, 277.18, 329.63],
      [123.47, 155.56, 185.0, 233.08],
      [164.81, 207.65, 246.94, 311.13],
    ],
    bass: [69.3, 92.5, 61.74, 82.41],
    leadNotes: [415.3, 493.88, 622.25, 554.37, 440.0],
  },
};

function stopLofiMusic() {
  clearInterval(lofiLoopTimer);
  lofiLoopTimer = null;
  activeLofiNodes.forEach((n) => {
    try {
      if (typeof n.stop === "function") n.stop();
      if (typeof n.disconnect === "function") n.disconnect();
    } catch {
      // Ignore already stopped nodes
    }
  });
  activeLofiNodes = [];
}

function triggerSoftKick(ctx, dest, time) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(95, time);
  osc.frequency.exponentialRampToValueAtTime(42, time + 0.16);

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(0.16, time + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.25);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.26);
}

function triggerSoftPulse(ctx, dest, time, freq = 220) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, time);

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(0.024, time + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.15);
}

function triggerRhodesChord(ctx, dest, time, freqs, durationSec) {
  freqs.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    sub.type = "triangle";
    osc.frequency.setValueAtTime(freq, time);
    sub.frequency.setValueAtTime(freq, time);
    osc.detune.setValueAtTime((idx - 1.5) * 3.5, time);

    const peak = 0.045 / freqs.length;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + durationSec);

    osc.connect(gain);
    sub.connect(gain);
    gain.connect(dest);

    osc.start(time);
    sub.start(time);
    osc.stop(time + durationSec + 0.03);
    sub.stop(time + durationSec + 0.03);
  });
}

function triggerLofiMelodyNote(ctx, dest, time, freq, durationSec) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, time);

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(0.026, time + 0.035);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + durationSec);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + durationSec + 0.03);
}

function startLofiMusic(themeName) {
  stopLofiMusic();
  if (!lofiMusicEnabled) return;

  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!lofiCtx) lofiCtx = new AudioCtx();
    if (lofiCtx.state === "suspended") {
      lofiCtx.resume();
    }

    const cfg = LOFI_THEMES[themeName] || LOFI_THEMES.mystical;
    const now = lofiCtx.currentTime;

    const master = lofiCtx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(0.65, now + 0.6);

    const lp = lofiCtx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(cfg.filterHz, now);
    lp.Q.setValueAtTime(0.65, now);

    lp.connect(master);
    master.connect(lofiCtx.destination);
    lofiMasterGain = master;
    lofiFilter = lp;
    activeLofiNodes.push(master, lp);

    lofiStep = 0;
    const stepSec = cfg.stepMs / 1000;

    const tickGroove = () => {
      if (!lofiMusicEnabled || !lofiCtx || !lofiFilter) return;
      const tNow = lofiCtx.currentTime;
      const bar = Math.floor(lofiStep / 8) % cfg.chords.length;
      const beatInBar = lofiStep % 8;

      if (beatInBar === 0) {
        triggerRhodesChord(lofiCtx, lofiFilter, tNow, cfg.chords[bar], stepSec * 7.8);
        triggerLofiMelodyNote(lofiCtx, lofiFilter, tNow + stepSec * 0.2, cfg.bass[bar], stepSec * 3.6);
      } else if (beatInBar === 5) {
        triggerLofiMelodyNote(lofiCtx, lofiFilter, tNow, cfg.bass[bar] * 1.5, stepSec * 2.2);
      }

      if (beatInBar === 0 || beatInBar === 4) {
        triggerSoftKick(lofiCtx, lofiFilter, tNow);
      }

      if (beatInBar === 2 || beatInBar === 6) {
        triggerSoftPulse(lofiCtx, lofiFilter, tNow, cfg.chords[bar][1]);
      }

      if (beatInBar === 1 || beatInBar === 4 || beatInBar === 7) {
        const note = cfg.leadNotes[(lofiStep + bar) % cfg.leadNotes.length];
        triggerLofiMelodyNote(lofiCtx, lofiFilter, tNow, note, stepSec * 1.7);
      }

      lofiStep += 1;
    };

    tickGroove();
    lofiLoopTimer = setInterval(tickGroove, cfg.stepMs);
  } catch {
    // Ignore audio context errors if blocked
  }
}

function updateLofiButtonUI() {
  lofiMusicBtn.textContent = lofiMusicEnabled ? "ON" : "OFF";
  lofiMusicBtn.setAttribute("aria-pressed", String(lofiMusicEnabled));
}

function toggleLofiMusic() {
  lofiMusicEnabled = !lofiMusicEnabled;
  try {
    localStorage.setItem(LOFI_KEY, String(lofiMusicEnabled));
  } catch {
    // Ignore storage errors
  }
  updateLofiButtonUI();
  recordTelemetryEvent(`Lofi music ${lofiMusicEnabled ? "enabled" : "disabled"}`);
  if (lofiMusicEnabled) {
    startLofiMusic(document.documentElement.getAttribute("data-theme") || DEFAULT_THEME);
  } else {
    stopLofiMusic();
  }
}

function loadLofiSetting() {
  try {
    return localStorage.getItem(LOFI_KEY) === "true";
  } catch {
    return false;
  }
}

function applyTheme(themeValue) {
  const valid = themeOptions.some((o) => o.dataset.value === themeValue) ? themeValue : DEFAULT_THEME;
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
  if (lofiMusicEnabled) {
    startLofiMusic(valid);
  }
}

function loadTheme() {
  try {
    return localStorage.getItem(THEME_KEY) || DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

function loadCustomTimes() {
  try {
    const raw = localStorage.getItem(TIMES_KEY);
    if (!raw) return { workMin: 25, breakMin: 5 };
    const parsed = JSON.parse(raw);
    return {
      workMin: Math.max(1, Math.min(180, Number(parsed.workMin) || 25)),
      breakMin: Math.max(1, Math.min(90, Number(parsed.breakMin) || 5)),
    };
  } catch {
    return { workMin: 25, breakMin: 5 };
  }
}

function saveCustomTimes() {
  try {
    localStorage.setItem(TIMES_KEY, JSON.stringify(customTimes));
  } catch {
    // Ignore storage errors
  }
}

function syncCustomTimeInputs() {
  workMinutesInput.value = String(customTimes.workMin);
  breakMinutesInput.value = String(customTimes.breakMin);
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
  return Math.min(SLOT_COUNT - 1, Math.max(0, Math.floor(hour / 3)));
}

function recordCompletedFocus(dateObj = new Date()) {
  const key = getDateKey(dateObj);
  const slot = getSlotIndex(dateObj.getHours());
  if (!sessionHistory[key]) {
    sessionHistory[key] = Array(SLOT_COUNT).fill(0);
  }
  sessionHistory[key][slot] = (sessionHistory[key][slot] || 0) + 1;
  saveHistory();
  renderHabitMatrix();
  recordTelemetryEvent(`Focus session completed (${completedPomodoros})`);
}

function getIntensityLevel(count) {
  if (!count || count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 2) return 2;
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
    const daySlots = sessionHistory[key] || Array(SLOT_COUNT).fill(0);

    for (let slot = 0; slot < SLOT_COUNT; slot += 1) {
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

function formatClockHMS(dateObj = new Date()) {
  return dateObj.toTimeString().slice(0, 8);
}

function updateClock() {
  const nowStr = formatClockHMS(new Date());
  clockReadout.textContent = nowStr;
  if (displayView === "clock") {
    timerDisplay.textContent = nowStr;
    document.title = `${nowStr} - AMPomodoro`;
  }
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
  if (open) {
    closeAdminOverlays();
  }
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

function pauseActiveLoop() {
  isRunning = false;
  clearInterval(intervalId);
  intervalId = null;
}

function switchToTimerView() {
  displayView = "timer";
  render();
}

function switchToStopwatchView() {
  displayView = "stopwatch";
  pauseActiveLoop();
  stopwatchSeconds = 0;
  isRunning = true;
  render();
  intervalId = setInterval(() => {
    stopwatchSeconds += 1;
    render();
  }, 1000);
}

function switchToClockView() {
  displayView = "clock";
  pauseActiveLoop();
  render();
  updateClock();
}

function render() {
  const durations = getDurations();
  appShell.classList.toggle("is-clock-view", displayView === "clock");
  appShell.classList.toggle("is-stopwatch-view", displayView === "stopwatch");

  if (displayView === "clock") {
    const nowStr = formatClockHMS(new Date());
    timerDisplay.textContent = nowStr;
    document.title = `${nowStr} - AMPomodoro`;
    appShell.classList.remove("is-running");
    statusLabel.textContent = "CLOCK · HOLD FOR TIMER";
    startPauseBtn.textContent = "START";
    startPauseBtn.classList.remove("is-active");
    completedCount.textContent = String(completedPomodoros);
    return;
  }

  if (displayView === "stopwatch") {
    const swFormatted = formatSeconds(stopwatchSeconds);
    timerDisplay.textContent = swFormatted;
    document.title = `${swFormatted} - AMPomodoro`;
    progressFill.style.width = "100%";
    appShell.classList.toggle("is-running", isRunning);
    statusLabel.textContent = isRunning ? "STOPWATCH · 2X FOR TIMER" : "STOPWATCH PAUSED";
    startPauseBtn.textContent = isRunning ? "PAUSE" : "START";
    startPauseBtn.classList.toggle("is-active", isRunning);
    completedCount.textContent = String(completedPomodoros);
    return;
  }

  const total = durations[currentMode];
  const formatted = formatSeconds(remainingSeconds);
  timerDisplay.textContent = formatted;
  document.title = `${formatted} - AMPomodoro`;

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
  pauseActiveLoop();
  render();
}

function handleComplete() {
  pauseActiveLoop();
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
  if (displayView === "clock") {
    displayView = "timer";
  }
  isRunning = true;
  render();

  intervalId = setInterval(() => {
    if (displayView === "stopwatch") {
      stopwatchSeconds += 1;
      render();
      return;
    }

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
  pauseActiveLoop();
  displayView = "timer";
  currentMode = mode;
  remainingSeconds = getDurations()[mode];
  render();
}

function animateDurationChange(targetSeconds) {
  cancelAnimationFrame(durationAnimId);
  const startVal = remainingSeconds;
  const delta = targetSeconds - startVal;
  if (delta === 0) {
    render();
    return;
  }
  const durationMs = 260;
  const startTime = performance.now();

  const step = (now) => {
    const t = Math.min(1, (now - startTime) / durationMs);
    const eased = 1 - Math.pow(1 - t, 3);
    remainingSeconds = Math.round(startVal + delta * eased);
    render();
    if (t < 1) {
      durationAnimId = requestAnimationFrame(step);
    } else {
      remainingSeconds = targetSeconds;
      render();
    }
  };

  durationAnimId = requestAnimationFrame(step);
}

function applyCustomTimeChanges() {
  const wVal = Math.max(1, Math.min(180, parseInt(workMinutesInput.value, 10) || 25));
  const bVal = Math.max(1, Math.min(90, parseInt(breakMinutesInput.value, 10) || 5));
  customTimes = { workMin: wVal, breakMin: bVal };
  saveCustomTimes();
  syncCustomTimeInputs();

  pauseActiveLoop();
  displayView = "timer";
  const targetSec = getDurations()[currentMode];
  animateDurationChange(targetSec);
  recordTelemetryEvent(`Updated durations: work ${wVal}m, break ${bVal}m`);
}

function stepWorkMinutes(delta) {
  customTimes.workMin = Math.max(1, Math.min(180, customTimes.workMin + delta));
  syncCustomTimeInputs();
  applyCustomTimeChanges();
}

function stepBreakMinutes(delta) {
  customTimes.breakMin = Math.max(1, Math.min(90, customTimes.breakMin + delta));
  syncCustomTimeInputs();
  applyCustomTimeChanges();
}

workDecBtn.addEventListener("click", () => stepWorkMinutes(-1));
workIncBtn.addEventListener("click", () => stepWorkMinutes(1));
breakDecBtn.addEventListener("click", () => stepBreakMinutes(-1));
breakIncBtn.addEventListener("click", () => stepBreakMinutes(1));
workMinutesInput.addEventListener("change", applyCustomTimeChanges);
breakMinutesInput.addEventListener("change", applyCustomTimeChanges);

function beginHoldTimer() {
  holdTriggered = false;
  clearTimeout(holdTimeoutId);
  holdTimeoutId = setTimeout(() => {
    holdTriggered = true;
    if (displayView === "clock") {
      switchToTimerView();
    } else {
      switchToClockView();
    }
  }, 450);
}

function cancelHoldTimer() {
  clearTimeout(holdTimeoutId);
  holdTimeoutId = null;
}

timerTapArea.addEventListener("pointerdown", () => {
  beginHoldTimer();
});

timerTapArea.addEventListener("pointerup", () => {
  cancelHoldTimer();
});

timerTapArea.addEventListener("pointerleave", () => {
  cancelHoldTimer();
});

timerTapArea.addEventListener("pointercancel", () => {
  cancelHoldTimer();
});

timerTapArea.addEventListener("click", () => {
  if (holdTriggered) {
    holdTriggered = false;
    return;
  }

  if (displayView === "clock") {
    return;
  }

  if (displayView === "stopwatch") {
    toggleTimer();
    return;
  }

  toggleTimer();
});

timerTapArea.addEventListener("dblclick", (event) => {
  event.preventDefault();
  cancelHoldTimer();
  holdTriggered = false;
  if (displayView === "stopwatch") {
    pauseActiveLoop();
    switchToTimerView();
  } else {
    switchToStopwatchView();
  }
});

// Logo 5-second hold opens Admin Password Gate; single tap toggles drawer; double tap toggles fullscreen
drawerToggleBtn.addEventListener("pointerdown", () => {
  logoHoldTriggered = false;
  clearTimeout(logoHoldTimer);
  logoHoldTimer = setTimeout(() => {
    logoHoldTriggered = true;
    clearTimeout(logoTapTimer);
    logoTapTimer = null;
    openAdminAuth();
  }, 5000);
});

drawerToggleBtn.addEventListener("pointerup", () => {
  clearTimeout(logoHoldTimer);
  logoHoldTimer = null;
});

drawerToggleBtn.addEventListener("pointerleave", () => {
  clearTimeout(logoHoldTimer);
  logoHoldTimer = null;
});

drawerToggleBtn.addEventListener("pointercancel", () => {
  clearTimeout(logoHoldTimer);
  logoHoldTimer = null;
});

drawerToggleBtn.addEventListener("click", () => {
  if (logoHoldTriggered) {
    logoHoldTriggered = false;
    return;
  }
  clearTimeout(logoTapTimer);
  logoTapTimer = setTimeout(() => {
    setDrawer(!drawerOpen);
  }, 210);
});

drawerToggleBtn.addEventListener("dblclick", (event) => {
  event.preventDefault();
  clearTimeout(logoHoldTimer);
  clearTimeout(logoTapTimer);
  logoTapTimer = null;
  if (!logoHoldTriggered) {
    toggleFullscreen();
  }
});

drawerBackdrop.addEventListener("click", () => {
  if (adminAuthOpen || appShell.classList.contains("admin-dash-open")) {
    closeAdminOverlays();
  } else {
    setDrawer(false);
  }
});

themeDropdownBtn.addEventListener("click", (event) => {
  event.stopPropagation();
  const isOpen = themeDropdown.classList.contains("is-open");
  setDropdown(!isOpen);
});

themeOptions.forEach((opt) => {
  opt.addEventListener("click", () => {
    applyTheme(opt.dataset.value);
    setDropdown(false);
    recordTelemetryEvent(`Theme switched to ${opt.dataset.value}`);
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
  recordTelemetryEvent("Session matrix history cleared");
});

startPauseBtn.addEventListener("click", toggleTimer);

resetBtn.addEventListener("click", () => {
  pauseActiveLoop();
  if (displayView === "stopwatch") {
    stopwatchSeconds = 0;
  } else {
    displayView = "timer";
    remainingSeconds = getDurations()[currentMode];
  }
  render();
});

skipBtn.addEventListener("click", () => {
  if (displayView === "stopwatch") {
    pauseActiveLoop();
    switchToTimerView();
    return;
  }
  handleComplete();
});

modeButtons.forEach((btn) => {
  btn.addEventListener("click", () => setMode(btn.dataset.mode));
});

soundToggleBtn.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  soundToggleBtn.textContent = soundEnabled ? "ENABLED" : "MUTED";
  soundToggleBtn.setAttribute("aria-pressed", String(soundEnabled));
});

lofiMusicBtn.addEventListener("click", toggleLofiMusic);

document.addEventListener("keydown", (event) => {
  if (event.code === "Escape") {
    if (adminAuthOpen || appShell.classList.contains("admin-dash-open")) {
      closeAdminOverlays();
    } else if (themeDropdown.classList.contains("is-open")) {
      setDropdown(false);
    } else if (drawerOpen) {
      setDrawer(false);
    }
  } else if (event.code === "Space") {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === "INPUT") return;
    event.preventDefault();
    toggleTimer();
  }
});

window.addEventListener("resize", resizeCanvases);
resizeCanvases();
syncCustomTimeInputs();
updateLofiButtonUI();
applyTheme(loadTheme());
if (!sceneAnimId) {
  sceneAnimId = requestAnimationFrame(animateThemeScene);
}
updateClock();
setInterval(updateClock, 1000);
renderHabitMatrix();
render();
