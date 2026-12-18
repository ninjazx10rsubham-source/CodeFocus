(() => {
  const STATE_KEY = "codefocus_rpg_state_v1";
  const CIRCUMFERENCE = 2 * Math.PI * 94;

  const TITLES = ["Apprentice", "Builder", "Flow Hacker", "Architect", "Grandmaster"];

  function todayKey() {
    return new Date().toISOString().slice(0, 10);
  }

  function defaultState() {
    return {
      xp: 30,
      sessions: 1,
      focusMinutes: 25,
      habits: [
        { id: "h-1", title: "Write clean code for 30 mins", streak: 2, lastDone: "" },
        { id: "h-2", title: "Push at least 1 commit to GitHub", streak: 1, lastDone: "" },
        { id: "h-3", title: "Read technical docs / article", streak: 0, lastDone: "" }
      ],
      activity: {
        [todayKey()]: 1
      }
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      return raw ? { ...defaultState(), ...JSON.parse(raw) } : defaultState();
    } catch {
      return defaultState();
    }
  }

  let state = loadState();
  let mode = "focus";
  let durationSec = 25 * 60;
  let remainingSec = durationSec;
  let timerId = null;

  let audioCtx = null;
  let noiseNode = null;
  let gainNode = null;

  const els = {
    levelBadge: document.getElementById("levelBadge"),
    xpText: document.getElementById("xpText"),
    xpFill: document.getElementById("xpFill"),
    modeBtns: document.querySelectorAll(".mode-btn"),
    ringProgress: document.getElementById("ringProgress"),
    timeDisplay: document.getElementById("timeDisplay"),
    modeLabel: document.getElementById("modeLabel"),
    startPauseBtn: document.getElementById("startPauseBtn"),
    resetTimerBtn: document.getElementById("resetTimerBtn"),
    ambientSelect: document.getElementById("ambientSelect"),
    sessionsDone: document.getElementById("sessionsDone"),
    focusMinutes: document.getElementById("focusMinutes"),
    habitForm: document.getElementById("habitForm"),
    habitInput: document.getElementById("habitInput"),
    habitList: document.getElementById("habitList"),
    heatmapGrid: document.getElementById("heatmapGrid"),
    streakSummary: document.getElementById("streakSummary")
  };

  function saveState() {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  }

  function addActivity(points = 1) {
    const key = todayKey();
    state.activity[key] = (state.activity[key] || 0) + points;
  }

  function awardXp(amount) {
    state.xp += amount;
    saveState();
    renderXp();
  }

  function renderXp() {
    const level = Math.floor(state.xp / 100) + 1;
    const progress = state.xp % 100;
    const title = TITLES[Math.min(level - 1, TITLES.length - 1)];

    els.levelBadge.textContent = `LVL ${level} · ${title}`;
    els.xpText.textContent = `${progress} / 100 XP`;
    els.xpFill.style.width = `${progress}%`;
    els.sessionsDone.textContent = String(state.sessions);
    els.focusMinutes.textContent = `${state.focusMinutes}m`;
  }

  function renderTimer() {
    const mins = Math.floor(remainingSec / 60);
    const secs = remainingSec % 60;
    els.timeDisplay.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

    const ratio = durationSec > 0 ? (durationSec - remainingSec) / durationSec : 0;
    els.ringProgress.style.strokeDasharray = String(CIRCUMFERENCE);
    els.ringProgress.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - ratio));
  }

  function playChime() {
    try {
      const ctx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      audioCtx = ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.25);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.8);
    } catch {
      // Ignore audio errors if blocked by browser autoplay policy
    }
  }

  function stopAmbient() {
    if (noiseNode) {
      try {
        noiseNode.stop();
        noiseNode.disconnect();
      } catch {
        // Ignore stop errors
      }
      noiseNode = null;
    }
    if (gainNode) {
      gainNode.disconnect();
      gainNode = null;
    }
  }

  function startAmbient(type) {
    stopAmbient();
    if (type === "off") return;

    const ctx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    audioCtx = ctx;
    if (ctx.state === "suspended") ctx.resume();

    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    let b0 = 0, b1 = 0, b2 = 0, lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      if (type === "pink") {
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.96300 * b1 + white * 0.2965164;
        b2 = 0.57000 * b2 + white * 1.0526913;
        data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.08;
      } else {
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 0.8;
      }
    }

    noiseNode = ctx.createBufferSource();
    noiseNode.buffer = buffer;
    noiseNode.loop = true;

    gainNode = ctx.createGain();
    gainNode.gain.value = 0.25;

    noiseNode.connect(gainNode);
    gainNode.connect(ctx.destination);
    noiseNode.start();
  }

  function toggleTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
      els.startPauseBtn.textContent = "Resume";
      return;
    }

    els.startPauseBtn.textContent = "Pause";
    timerId = setInterval(() => {
      remainingSec--;
      renderTimer();

      if (remainingSec <= 0) {
        clearInterval(timerId);
        timerId = null;
        els.startPauseBtn.textContent = "Start Focus";
        playChime();

        if (mode === "focus") {
          state.sessions += 1;
          state.focusMinutes += Math.round(durationSec / 60);
          addActivity(1);
          awardXp(40);
          renderHeatmap();
        } else {
          awardXp(10);
        }
        remainingSec = durationSec;
        renderTimer();
      }
    }, 1000);
  }

  function switchMode(nextMode, mins) {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    mode = nextMode;
    durationSec = mins * 60;
    remainingSec = durationSec;
    els.startPauseBtn.textContent = "Start";
    els.modeLabel.textContent =
      nextMode === "focus" ? "Deep Focus (+40 XP)" : "Recharge Break (+10 XP)";
    renderTimer();
  }

  function renderHabits() {
    const today = todayKey();
    els.habitList.innerHTML = "";

    if (state.habits.length === 0) {
      const li = document.createElement("li");
      li.className = "muted";
      li.textContent = "Add your first daily quest above.";
      els.habitList.appendChild(li);
      return;
    }

    state.habits.forEach((h) => {
      const isDoneToday = h.lastDone === today;
      const li = document.createElement("li");
      li.className = "habit-item";

      const label = document.createElement("label");
      label.className = "habit-left";

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = isDoneToday;
      cb.addEventListener("change", () => {
        if (cb.checked && h.lastDone !== today) {
          h.lastDone = today;
          h.streak += 1;
          addActivity(1);
          awardXp(15);
        } else if (!cb.checked && h.lastDone === today) {
          h.lastDone = "";
          h.streak = Math.max(0, h.streak - 1);
          state.xp = Math.max(0, state.xp - 15);
        }
        saveState();
        renderXp();
        renderHabits();
        renderHeatmap();
      });

      const title = document.createElement("span");
      title.className = `habit-title ${isDoneToday ? "done" : ""}`;
      title.textContent = h.title;

      label.append(cb, title);

      const meta = document.createElement("div");
      meta.className = "habit-meta";

      const streakSpan = document.createElement("span");
      streakSpan.textContent = `Streak: ${h.streak}d`;

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "del-btn";
      delBtn.textContent = "×";
      delBtn.addEventListener("click", () => {
        state.habits = state.habits.filter((item) => item.id !== h.id);
        saveState();
        renderHabits();
      });

      meta.append(streakSpan, delBtn);
      li.append(label, meta);
      els.habitList.appendChild(li);
    });
  }

  function renderHeatmap() {
    els.heatmapGrid.innerHTML = "";
    const today = new Date();
    const todayCount = state.activity[todayKey()] || 0;
    els.streakSummary.textContent = `Today: ${todayCount} actions`;

    for (let i = 27; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const count = state.activity[key] || 0;

      const cell = document.createElement("div");
      cell.className = "heat-cell";
      if (count >= 4) cell.classList.add("heat-3");
      else if (count >= 2) cell.classList.add("heat-2");
      else if (count >= 1) cell.classList.add("heat-1");
      cell.title = `${key}: ${count} completed actions`;
      els.heatmapGrid.appendChild(cell);
    }
  }

  function bindEvents() {
    els.modeBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        els.modeBtns.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        switchMode(btn.dataset.mode, Number(btn.dataset.mins));
      });
    });

    els.startPauseBtn.addEventListener("click", toggleTimer);
    els.resetTimerBtn.addEventListener("click", () => {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
      remainingSec = durationSec;
      els.startPauseBtn.textContent = "Start Focus";
      renderTimer();
    });

    els.ambientSelect.addEventListener("change", () => {
      startAmbient(els.ambientSelect.value);
    });

    els.habitForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const title = els.habitInput.value.trim();
      if (!title) return;
      state.habits.push({
        id: `h-${Date.now()}`,
        title,
        streak: 0,
        lastDone: ""
      });
      els.habitInput.value = "";
      saveState();
      renderHabits();
    });
  }

  bindEvents();
  renderXp();
  renderTimer();
  renderHabits();
  renderHeatmap();
})();
