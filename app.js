const DURATIONS = {
  focus: 25 * 60,
  shortBreak: 5 * 60,
  longBreak: 15 * 60,
};

const MODE_LABELS = {
  focus: { eyebrow: "FOCUS INTERVAL", title: "Focus" },
  shortBreak: { eyebrow: "SHORT RECOVERY", title: "Short Break" },
  longBreak: { eyebrow: "LONG RECOVERY", title: "Long Break" },
};

let currentMode = "focus";
let remainingSeconds = DURATIONS[currentMode];
let isRunning = false;
let completedPomodoros = 0;
let soundEnabled = true;
let intervalId = null;

const timerDisplay = document.getElementById("timerDisplay");
const progressFill = document.getElementById("progressFill");
const startPauseBtn = document.getElementById("startPauseBtn");
const resetBtn = document.getElementById("resetBtn");
const skipBtn = document.getElementById("skipBtn");
const modeEyebrow = document.getElementById("modeEyebrow");
const sessionBadge = document.getElementById("sessionBadge");
const completedCount = document.getElementById("completedCount");
const soundToggleBtn = document.getElementById("soundToggleBtn");
const statusDot = document.getElementById("statusDot");
const clockReadout = document.getElementById("clockReadout");
const modeButtons = Array.from(document.querySelectorAll(".mode-btn"));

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
    // Ignore audio errors if blocked by browser autoplay rules
  }
}

function render() {
  const total = DURATIONS[currentMode];
  const formatted = formatSeconds(remainingSeconds);
  timerDisplay.textContent = formatted;
  document.title = `${formatted} — ${MODE_LABELS[currentMode].title} | AMPomodoro`;

  const pct = Math.max(0, Math.min(100, (remainingSeconds / total) * 100));
  progressFill.style.width = `${pct}%`;

  modeEyebrow.textContent = MODE_LABELS[currentMode].eyebrow;
  sessionBadge.textContent = isRunning ? "ACTIVE" : "STANDBY";
  startPauseBtn.textContent = isRunning ? "Pause" : "Start";
  statusDot.classList.toggle("is-running", isRunning);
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

function setMode(mode) {
  pauseTimer();
  currentMode = mode;
  remainingSeconds = DURATIONS[mode];
  render();
}

startPauseBtn.addEventListener("click", () => {
  if (isRunning) pauseTimer();
  else startTimer();
});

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
  soundToggleBtn.textContent = soundEnabled ? "Enabled" : "Muted";
  soundToggleBtn.setAttribute("aria-pressed", String(soundEnabled));
});

updateClock();
setInterval(updateClock, 1000);
render();
