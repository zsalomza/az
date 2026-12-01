/**
 * IT-PATH // Główny silnik aplikacji (Host + Gracz + Zegar + QR + Auto-Rejoin + Web Audio API + CSV)
 */

(() => {
  "use strict";

  const LETTERS = ["A", "B", "C", "D"];
  const ANS_CLASSES = ["ans-a", "ans-b", "ans-c", "ans-d"];

  /* =========================================================================
     SYNTEZATOR DŹWIĘKU (WEB AUDIO API — ZERO PLIKÓW MP3)
     ========================================================================= */
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    _ensureCtx() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    setMuted(flag) {
      this.muted = Boolean(flag);
    }

    _tone(freq, duration, type = "square", volume = 0.08, delay = 0) {
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    click() {
      this._tone(520, 0.045, "triangle", 0.09);
    }

    tick(urgent = false) {
      this._tone(urgent ? 980 : 660, 0.055, "square", urgent ? 0.075 : 0.04);
    }

    correct() {
      this._tone(587.33, 0.11, "triangle", 0.11, 0);
      this._tone(880.0, 0.18, "triangle", 0.12, 0.09);
    }

    wrong() {
      this._tone(195, 0.14, "sawtooth", 0.08, 0);
      this._tone(145, 0.22, "sawtooth", 0.08, 0.11);
    }

    roundEnd() {
      this._tone(440, 0.12, "triangle", 0.09, 0);
      this._tone(330, 0.18, "triangle", 0.09, 0.1);
    }

    fanfare() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => {
        this._tone(n, i === 3 ? 0.42 : 0.13, "triangle", 0.12, i * 0.11);
      });
    }
  }

  /* =========================================================================
     POMOCNIKI LOGICZNE (OCENA 1-6, SHUFFLE, CSV, ESCAPE)
     ========================================================================= */
  function calculatePolishGrade(percent) {
    if (percent >= 95) return 6;
    if (percent >= 85) return 5;
    if (percent >= 70) return 4;
    if (percent >= 55) return 3;
    if (percent >= 40) return 2;
    return 1;
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function formatPin(pin) {
    if (!pin || pin.length !== 6) return "------";
    return pin.slice(0, 3) + " " + pin.slice(3);
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function escapeCsvCell(val) {
    const str = String(val ?? "");
    if (/[",\n;]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function isLocalOnlyOrigin() {
    const proto = window.location.protocol;
    const host = window.location.hostname;
    return (
      proto === "file:" ||
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1"
    );
  }

  /* =========================================================================
     STAN APLIKACJI I CACHE DOM
     ========================================================================= */
  const sound = new SoundEngine();

  const $ = (id) => document.getElementById(id);

  const views = {
    start: $("view-start"),
    hostLobby: $("view-host-lobby"),
    hostQuestion: $("view-host-question"),
    hostResult: $("view-host-result"),
    hostLeaderboard: $("view-host-leaderboard"),
    hostGameOver: $("view-host-gameover"),
    playerWait: $("view-player-wait"),
    playerQuestion: $("view-player-question"),
    playerLocked: $("view-player-locked"),
    playerFeedback: $("view-player-feedback"),
    playerGameOver: $("view-player-gameover")
  };

  const state = {
    role: null, // 'HOST' | 'PLAYER' | null
    activeView: "start",

    // Host state
    hostNet: null,
    hostPin: null,
    hostPhase: "IDLE", // IDLE | LOBBY | QUESTION | RESULT | LEADERBOARD | GAMEOVER
    players: new Map(), // playerId -> { id, nick, isBot, connected, score, lastDelta, streak, maxStreak, correctCount }
    deck: [],
    currentIndex: -1,
    currentQ: null,
    roundAnswers: new Map(), // playerId -> { optionIndex, remainingMs }
    roundTotalMs: 20000,
    roundStartPerf: 0,
    roundRafId: null,
    lastTickSec: null,
    botTimers: [],
    botBatch: 0,

    // Player state
    playerNet: null,
    playerPin: null,
    playerNick: "",
    playerRoundIndex: -1,
    playerAnswered: false,
    playerChosenIndex: null,
    playerTotalMs: 20000,
    playerStartPerf: 0,
    playerRafId: null,
    playerLastTickSec: null,
    playerCurrentOptions: []
  };

  /* =========================================================================
     UI HELPERS: WIDOKI, STATUS SIECI, TOASTY
     ========================================================================= */
  function showView(viewKey) {
    Object.entries(views).forEach(([key, el]) => {
      el.classList.toggle("is-active", key === viewKey);
    });
    state.activeView = viewKey;
    document.body.classList.toggle("is-player-playing", viewKey === "playerQuestion");
  }

  function setNetStatus(statusType, text) {
    const badge = $("net-status-badge");
    const label = $("net-status-text");
    badge.className = "status-badge status-" + statusType;
    label.textContent = text;
  }

  function showToast(message, type = "info") {
    const container = $("toast-container");
    const el = document.createElement("div");
    el.className = "toast" + (type === "error" ? " toast-error" : type === "ok" ? " toast-ok" : "");
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3400);
  }

  function toggleMute() {
    const nextMuted = !sound.muted;
    sound.setMuted(nextMuted);
    const btn = $("btn-mute");
    btn.setAttribute("aria-pressed", String(nextMuted));
    $("icon-sound-on").classList.toggle("is-hidden", nextMuted);
    $("icon-sound-off").classList.toggle("is-hidden", !nextMuted);
    $("mute-label").textContent = nextMuted ? "MUTED" : "AUDIO ON";
    if (!nextMuted) sound.click();
  }

  function resetToStart() {
    stopHostRoundTimer();
    clearBotTimers();
    stopPlayerTimer();
    closeQrModal();

    if (state.hostNet) {
      state.hostNet.destroy();
      state.hostNet = null;
    }
    if (state.playerNet) {
      state.playerNet.destroy();
      state.playerNet = null;
    }

    state.role = null;
    state.hostPin = null;
    state.hostPhase = "IDLE";
    state.players.clear();
    state.deck = [];
    state.currentIndex = -1;
    state.currentQ = null;
    state.roundAnswers.clear();
    state.botBatch = 0;

    state.playerPin = null;
    state.playerAnswered = false;
    state.playerRoundIndex = -1;

    setNetStatus("idle", "STANDBY");
    $("join-error").classList.add("is-hidden");
    $("btn-join-game").disabled = false;
    $("btn-join-game").textContent = "POŁĄCZ Z LOBBY";
    showView("start");
  }

  /* =========================================================================
     LOGIKA HOSTA + GENERATOR QR SVG
     ========================================================================= */
  function startHostLobby() {
    sound.click();
    resetToStart();
    state.role = "HOST";
    state.hostPhase = "LOBBY";

    $("host-pin-display").textContent = "------";
    $("host-channel-indicator").textContent = "INICJALIZACJA...";
    $("host-join-url").textContent = "";
    $("host-qr-slot").textContent = "GENEROWANIE QR...";
    $("btn-qr-preview").disabled = true;
    $("btn-zoom-qr").disabled = true;
    $("host-qr-warning").classList.add("is-hidden");

    renderHostRoster();
    updateHostDeckSummary();
    showView("hostLobby");

    state.hostNet = new HostNetwork({
      onReady: (pin, transportLabel) => {
        state.hostPin = pin;
        $("host-pin-display").textContent = formatPin(pin);
        $("host-channel-indicator").textContent = transportLabel;
        const shareUrl = buildShareUrl(pin);
        $("host-join-url").textContent = shareUrl;
        renderHostQr(shareUrl, pin);
        showToast("Utworzono lobby // PIN: " + formatPin(pin), "ok");
      },
      onChannelUpdate: (transportLabel) => {
        $("host-channel-indicator").textContent = transportLabel;
      },
      onStatus: (type, text) => {
        setNetStatus(type, text);
      },
      onMessage: (playerId, msg) => {
        handleHostIncoming(playerId, msg);
      },
      onDisconnect: (playerId) => {
        handleHostPlayerDisconnect(playerId);
      }
    });

    state.hostNet.start();
  }

  function buildShareUrl(pin) {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("code", pin);
      return url.toString();
    } catch (_) {
      return "?code=" + pin;
    }
  }

  function buildCrispQrSvg(url) {
    if (typeof window.qrcode !== "function") return null;
    const qr = window.qrcode(0, "M");
    qr.addData(url);
    qr.make();

    const count = qr.getModuleCount();
    const quiet = 2;
    const size = count + quiet * 2;
    let path = "";

    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) {
          path += `M${c + quiet},${r + quiet}h1v1h-1z`;
        }
      }
    }

    return (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="Kod QR lobby">` +
      `<rect width="100%" height="100%" fill="#FFFFFF"/>` +
      `<path d="${path}" fill="#0B0C0D"/>` +
      `</svg>`
    );
  }

  function renderHostQr(url, pin) {
    const slot = $("host-qr-slot");
    const modalSlot = $("qr-modal-slot");
    const previewBtn = $("btn-qr-preview");
    const zoomBtn = $("btn-zoom-qr");
    const warnEl = $("host-qr-warning");

    const svg = buildCrispQrSvg(url);
    if (!svg) {
      slot.textContent = "QR OFFLINE — WPISZ PIN";
      modalSlot.innerHTML = "";
      previewBtn.disabled = true;
      zoomBtn.disabled = true;
      return;
    }

    slot.innerHTML = svg;
    modalSlot.innerHTML = svg;
    $("qr-modal-pin").textContent = "PIN: " + formatPin(pin);
    $("qr-modal-url").textContent = url;
    previewBtn.disabled = false;
    zoomBtn.disabled = false;

    warnEl.classList.toggle("is-hidden", !isLocalOnlyOrigin());
  }

  function openQrModal() {
    if (!state.hostPin || $("btn-zoom-qr").disabled) return;
    sound.click();
    $("qr-modal").classList.remove("is-hidden");
  }

  function closeQrModal() {
    const modal = $("qr-modal");
    if (modal) modal.classList.add("is-hidden");
  }

  function handleHostIncoming(playerId, msg) {
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "JOIN") {
      // Automatyczny powrót gracza po chwilowym zerwaniu sieci (np. wygaszenie telefonu)
      if (state.players.has(playerId)) {
        const existing = state.players.get(playerId);
        existing.connected = true;
        if (state.hostPhase === "LOBBY") {
          broadcastLobbyUpdate();
        } else if (state.hostPhase === "QUESTION" && state.currentQ && !state.roundAnswers.has(playerId)) {
          const remainingMs = Math.max(1000, state.roundTotalMs - (performance.now() - state.roundStartPerf));
          state.hostNet.sendTo(playerId, {
            type: "START_QUESTION",
            roundIndex: state.currentIndex,
            totalQuestions: state.deck.length,
            category: state.currentQ.category,
            book: state.currentQ.book,
            question: state.currentQ.question,
            options: state.currentQ.options,
            durationMs: remainingMs
          });
        }
        return;
      }

      const cleanNick = String(msg.nick || "Gracz").trim().slice(0, 18) || "Gracz";

      if (state.hostPhase !== "LOBBY") {
        state.hostNet.kick(playerId, "Gra już trwa. Poczekaj na kolejną sesję.");
        return;
      }

      // Unikalność nicku
      let finalNick = cleanNick;
      const existingNicks = new Set(
        Array.from(state.players.values()).map((p) => p.nick.toLowerCase())
      );
      let suffix = 2;
      while (existingNicks.has(finalNick.toLowerCase())) {
        finalNick = cleanNick.slice(0, 15) + "_" + suffix++;
      }

      state.players.set(playerId, {
        id: playerId,
        nick: finalNick,
        isBot: false,
        connected: true,
        score: 0,
        lastDelta: 0,
        streak: 0,
        maxStreak: 0,
        correctCount: 0
      });

      sound.click();
      renderHostRoster();
      broadcastLobbyUpdate();
      return;
    }

    if (msg.type === "SUBMIT_ANSWER") {
      if (state.hostPhase !== "QUESTION") return;
      if (msg.roundIndex !== state.currentIndex) return;
      if (!state.players.has(playerId)) return;
      // Blokada ponownego wysłania odpowiedzi w tej samej rundzie
      if (state.roundAnswers.has(playerId)) return;

      const optIndex = Number(msg.optionIndex);
      if (!Number.isInteger(optIndex) || optIndex < 0 || optIndex > 3) return;

      const elapsedMs = performance.now() - state.roundStartPerf;
      const remainingMs = Math.max(0, state.roundTotalMs - elapsedMs);

      state.roundAnswers.set(playerId, {
        optionIndex: optIndex,
        remainingMs
      });

      updateLockedCounter();
      checkAllPlayersAnswered();
    }
  }

  function handleHostPlayerDisconnect(playerId) {
    const player = state.players.get(playerId);
    if (!player || player.isBot) return;

    if (state.hostPhase === "LOBBY") {
      state.players.delete(playerId);
      renderHostRoster();
      broadcastLobbyUpdate();
      showToast("Rozłączono: " + player.nick);
    } else {
      player.connected = false;
      showToast("Gracz " + player.nick + " stracił połączenie", "error");
      if (state.hostPhase === "QUESTION") {
        updateLockedCounter();
        checkAllPlayersAnswered();
      }
    }
  }

  let lobbyUpdateTimer = null;
  function broadcastLobbyUpdate() {
    if (!state.hostNet) return;
    clearTimeout(lobbyUpdateTimer);
    lobbyUpdateTimer = setTimeout(() => {
      if (!state.hostNet || state.hostPhase !== "LOBBY") return;
      const list = Array.from(state.players.values()).map((p) => ({
        id: p.id,
        nick: p.nick
      }));
      state.hostNet.broadcast({
        type: "LOBBY_UPDATE",
        pin: state.hostPin,
        count: list.length,
        players: list
      });
    }, 120);
  }

  function renderHostRoster() {
    const grid = $("host-player-grid");
    const countEl = $("host-player-count");
    const startBtn = $("btn-start-game");

    const list = Array.from(state.players.values());
    countEl.textContent = String(list.length);
    startBtn.disabled = list.length === 0;

    grid.innerHTML = "";
    if (list.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-roster mono";
      empty.textContent =
        "OCZEKIWANIE NA GRACZY — ZESKANUJ QR, WPISZ 6-CYFROWY KOD LUB DODAJ BOTY TESTOWE";
      grid.appendChild(empty);
      return;
    }

    list.forEach((p) => {
      const chip = document.createElement("div");
      chip.className = "player-chip" + (p.isBot ? " is-bot" : "");

      const nameWrap = document.createElement("div");
      nameWrap.className = "player-chip-name";

      if (p.isBot) {
        const botTag = document.createElement("span");
        botTag.className = "player-chip-bot-tag";
        botTag.textContent = "BOT";
        nameWrap.appendChild(botTag);
      }

      nameWrap.appendChild(document.createTextNode(p.nick));

      const kickBtn = document.createElement("button");
      kickBtn.className = "btn-kick";
      kickBtn.type = "button";
      kickBtn.title = "Wyrzuć gracza " + p.nick;
      kickBtn.textContent = "X";
      kickBtn.addEventListener("click", () => {
        sound.click();
        if (!p.isBot && state.hostNet) {
          state.hostNet.kick(p.id, "Usunięto z lobby przez Hosta.");
        }
        state.players.delete(p.id);
        renderHostRoster();
        broadcastLobbyUpdate();
      });

      chip.appendChild(nameWrap);
      chip.appendChild(kickBtn);
      grid.appendChild(chip);
    });
  }

  function addTestBots() {
    sound.click();
    state.botBatch++;
    const names = ["SYSADMIN", "NETOPS", "HELPDESK"];
    names.forEach((base, idx) => {
      const id = "BOT-" + state.botBatch + "-" + (idx + 1);
      const nick = state.botBatch === 1 ? base + "_BOT" : base + "_" + state.botBatch;
      state.players.set(id, {
        id,
        nick,
        isBot: true,
        connected: true,
        score: 0,
        lastDelta: 0,
        streak: 0,
        maxStreak: 0,
        correctCount: 0,
        botSkill: 0.62 + idx * 0.11
      });
    });
    renderHostRoster();
    broadcastLobbyUpdate();
    showToast("Dodano 3 boty testowe", "ok");
  }

  function getHostConfig() {
    const category = $("cfg-category").value;
    const requestedCount = Number($("cfg-count").value);
    const seconds = Number($("cfg-time").value);
    const shuffleQuestions = $("cfg-shuffle-q").checked;
    const shuffleAnswers = $("cfg-shuffle-a").checked;

    const pool = category === "ALL"
      ? QUESTIONS.slice()
      : QUESTIONS.filter((q) => q.category === category);

    const actualCount = Math.min(requestedCount, pool.length);
    return { category, requestedCount, actualCount, pool, seconds, shuffleQuestions, shuffleAnswers };
  }

  function updateHostDeckSummary() {
    const cfg = getHostConfig();
    const catLabel = cfg.category === "ALL" ? "WSZYSTKIE" : cfg.category.toUpperCase();
    $("host-deck-summary").textContent =
      `PULA AKTYWNA: ${cfg.actualCount} PYTAŃ // ${cfg.seconds}s // ${catLabel}`;
  }

  function startQuizGame() {
    if (state.players.size === 0) return;
    sound.click();
    closeQrModal();

    const cfg = getHostConfig();
    let selected = cfg.shuffleQuestions ? shuffleArray(cfg.pool) : cfg.pool.slice();
    selected = selected.slice(0, cfg.actualCount);

    state.deck = selected.map((raw) => {
      if (!cfg.shuffleAnswers) {
        return { ...raw, options: raw.options.slice() };
      }
      const indexed = raw.options.map((text, idx) => ({
        text,
        isCorrect: idx === raw.correct
      }));
      const shuffled = shuffleArray(indexed);
      return {
        ...raw,
        options: shuffled.map((item) => item.text),
        correct: shuffled.findIndex((item) => item.isCorrect)
      };
    });

    state.roundTotalMs = cfg.seconds * 1000;
    state.currentIndex = -1;

    for (const p of state.players.values()) {
      p.score = 0;
      p.lastDelta = 0;
      p.streak = 0;
      p.maxStreak = 0;
      p.correctCount = 0;
    }

    startNextQuestion();
  }

  function startNextQuestion() {
    clearBotTimers();
    stopHostRoundTimer();

    state.currentIndex++;
    if (state.currentIndex >= state.deck.length) {
      finishGame();
      return;
    }

    const q = state.deck[state.currentIndex];
    state.currentQ = q;
    state.hostPhase = "QUESTION";
    state.roundAnswers.clear();
    state.roundStartPerf = performance.now();
    state.lastTickSec = null;

    $("hq-tag").textContent = `${q.category.toUpperCase()} // BOOK ${q.book}`;
    $("hq-progress").textContent = `${pad2(state.currentIndex + 1)} / ${pad2(state.deck.length)}`;
    $("hq-question-text").textContent = q.question;

    q.options.forEach((optText, i) => {
      $("hq-opt-text-" + i).textContent = optText;
    });

    updateLockedCounter();
    showView("hostQuestion");

    state.hostNet.broadcast({
      type: "START_QUESTION",
      roundIndex: state.currentIndex,
      totalQuestions: state.deck.length,
      category: q.category,
      book: q.book,
      question: q.question,
      options: q.options,
      durationMs: state.roundTotalMs
    });

    scheduleBotAnswers(q);
    runHostRoundTimer();
  }

  function getActiveParticipantCount() {
    let active = 0;
    for (const p of state.players.values()) {
      if (p.connected || p.isBot) active++;
    }
    return active;
  }

  function updateLockedCounter() {
    const active = getActiveParticipantCount();
    const answered = state.roundAnswers.size;
    $("hq-locked-counter").textContent = `${answered} / ${active} LOCKED`;
  }

  function checkAllPlayersAnswered() {
    const active = getActiveParticipantCount();
    if (active > 0 && state.roundAnswers.size >= active) {
      setTimeout(() => {
        if (state.hostPhase === "QUESTION") {
          concludeRound();
        }
      }, 320);
    }
  }

  function scheduleBotAnswers(q) {
    clearBotTimers();
    const minDelay = 1200;
    const maxDelay = Math.max(2500, state.roundTotalMs * 0.72);

    for (const p of state.players.values()) {
      if (!p.isBot) continue;
      const delay = minDelay + Math.random() * (maxDelay - minDelay);
      const timerId = setTimeout(() => {
        if (state.hostPhase !== "QUESTION" || state.roundAnswers.has(p.id)) return;
        const willBeCorrect = Math.random() < (p.botSkill || 0.7);
        let chosen = q.correct;
        if (!willBeCorrect) {
          const wrongs = [0, 1, 2, 3].filter((i) => i !== q.correct);
          chosen = wrongs[Math.floor(Math.random() * wrongs.length)];
        }
        const elapsed = performance.now() - state.roundStartPerf;
        state.roundAnswers.set(p.id, {
          optionIndex: chosen,
          remainingMs: Math.max(0, state.roundTotalMs - elapsed)
        });
        updateLockedCounter();
        checkAllPlayersAnswered();
      }, delay);
      state.botTimers.push(timerId);
    }
  }

  function clearBotTimers() {
    state.botTimers.forEach((id) => clearTimeout(id));
    state.botTimers = [];
  }

  function runHostRoundTimer() {
    const fillEl = $("hq-timer-fill");
    const secEl = $("hq-timer-seconds");

    const step = (now) => {
      if (state.hostPhase !== "QUESTION") return;
      const elapsed = now - state.roundStartPerf;
      const remaining = Math.max(0, state.roundTotalMs - elapsed);
      const ratio = remaining / state.roundTotalMs;
      const ceilSec = Math.ceil(remaining / 1000);

      fillEl.style.transform = `scaleX(${ratio})`;
      secEl.textContent = String(ceilSec);

      const urgent = ceilSec <= 5 && ceilSec > 0;
      fillEl.classList.toggle("is-urgent", urgent);
      secEl.classList.toggle("is-urgent", urgent);

      if (urgent && state.lastTickSec !== ceilSec) {
        state.lastTickSec = ceilSec;
        sound.tick(true);
      }

      if (remaining <= 0) {
        concludeRound();
        return;
      }

      state.roundRafId = requestAnimationFrame(step);
    };

    state.roundRafId = requestAnimationFrame(step);
  }

  function stopHostRoundTimer() {
    if (state.roundRafId !== null) {
      cancelAnimationFrame(state.roundRafId);
      state.roundRafId = null;
    }
  }

  function concludeRound() {
    if (state.hostPhase !== "QUESTION") return;
    stopHostRoundTimer();
    clearBotTimers();
    state.hostPhase = "RESULT";
    sound.roundEnd();

    const q = state.currentQ;
    const counts = [0, 0, 0, 0];
    let correctHits = 0;

    for (const p of state.players.values()) {
      const submission = state.roundAnswers.get(p.id);
      if (submission) {
        counts[submission.optionIndex]++;
      }

      if (submission && submission.optionIndex === q.correct) {
        correctHits++;
        p.correctCount++;
        p.streak++;
        if (p.streak > p.maxStreak) p.maxStreak = p.streak;

        const speedRatio = Math.max(0, Math.min(1, submission.remainingMs / state.roundTotalMs));
        const speedBonus = Math.round(500 * speedRatio);
        const multiplier = Math.min(1.5, 1 + (p.streak - 1) * 0.1);
        const gained = Math.round((500 + speedBonus) * multiplier);

        p.lastDelta = gained;
        p.score += gained;
      } else {
        p.streak = 0;
        p.lastDelta = 0;
      }
    }

    const sorted = getSortedPlayers();
    const rankMap = new Map();
    sorted.forEach((p, idx) => rankMap.set(p.id, idx + 1));

    // 1 zbiorczy pakiet dla wszystkich graczy (zero limitu zapytań na przekaźniku 443)
    const perPlayer = {};
    for (const p of state.players.values()) {
      if (p.isBot) continue;
      const sub = state.roundAnswers.get(p.id);
      const isCorrect = sub && sub.optionIndex === q.correct ? 1 : 0;
      perPlayer[p.id] = [isCorrect, p.lastDelta, p.score, p.streak, rankMap.get(p.id)];
    }

    state.hostNet.broadcast({
      type: "ROUND_RESULT_ALL",
      roundIndex: state.currentIndex,
      totalPlayers: sorted.length,
      correctIndex: q.correct,
      correctText: q.options[q.correct],
      explanation: q.explanation,
      results: perPlayer
    });

    renderHostRoundResult(q, counts, correctHits);
    showView("hostResult");
  }

  function renderHostRoundResult(q, counts, correctHits) {
    const totalPlayers = Math.max(1, state.players.size);
    const accPct = Math.round((correctHits / totalPlayers) * 100);
    const maxCount = Math.max(1, ...counts);

    $("hr-tag").textContent = `${q.category.toUpperCase()} // BOOK ${q.book}`;
    $("hr-progress").textContent = `${pad2(state.currentIndex + 1)} / ${pad2(state.deck.length)}`;
    $("hr-accuracy-badge").textContent = `${accPct}% POPRAWNYCH (${correctHits}/${state.players.size})`;
    $("hr-question-recap").textContent = q.question;
    $("hr-explanation-text").textContent = `${LETTERS[q.correct]}) ${q.options[q.correct]} — ${q.explanation}`;

    for (let i = 0; i < 4; i++) {
      const col = $("hr-col-" + i);
      const bar = $("hr-bar-" + i);
      const countEl = $("hr-count-" + i);
      const card = $("hr-opt-" + i);
      const textEl = $("hr-opt-text-" + i);

      const isWinner = i === q.correct;
      countEl.textContent = String(counts[i]);
      col.classList.toggle("is-correct-col", isWinner);

      bar.style.height = "0%";
      requestAnimationFrame(() => {
        const pctHeight = counts[i] === 0 ? 0 : Math.max(10, Math.round((counts[i] / maxCount) * 100));
        bar.style.height = pctHeight + "%";
      });

      textEl.textContent = q.options[i];
      card.classList.toggle("is-correct-win", isWinner);
      card.classList.toggle("is-wrong-dim", !isWinner);
    }

    const isLast = state.currentIndex >= state.deck.length - 1;
    $("btn-host-to-leaderboard").textContent = isLast
      ? "[SPACJA] PODIUM KOŃCOWE"
      : "[SPACJA] TABELA WYNIKÓW";
  }

  function getSortedPlayers() {
    return Array.from(state.players.values()).sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
      return a.nick.localeCompare(b.nick);
    });
  }

  function showHostLeaderboard() {
    if (state.currentIndex >= state.deck.length - 1) {
      finishGame();
      return;
    }

    sound.click();
    state.hostPhase = "LEADERBOARD";

    $("hl-progress").textContent = `${pad2(state.currentIndex + 1)} / ${pad2(state.deck.length)}`;
    const listEl = $("hl-list");
    listEl.innerHTML = "";

    const top5 = getSortedPlayers().slice(0, 5);
    top5.forEach((p, idx) => {
      const row = document.createElement("div");
      row.className = "lb-row" + (idx === 0 ? " is-leader" : "");
      row.style.animationDelay = `${idx * 60}ms`;

      const rank = document.createElement("div");
      rank.className = "lb-rank";
      rank.textContent = "#" + (idx + 1);

      const nameWrap = document.createElement("div");
      nameWrap.className = "lb-name-wrap";

      const name = document.createElement("span");
      name.className = "lb-name";
      name.textContent = p.nick;
      nameWrap.appendChild(name);

      if (p.streak >= 2) {
        const streak = document.createElement("span");
        streak.className = "streak-badge";
        streak.textContent = "STREAK x" + p.streak;
        nameWrap.appendChild(streak);
      }

      const delta = document.createElement("div");
      delta.className = "lb-delta";
      delta.textContent = p.lastDelta > 0 ? `+${p.lastDelta}` : "+0";

      const score = document.createElement("div");
      score.className = "lb-score";
      score.textContent = String(p.score);

      row.appendChild(rank);
      row.appendChild(nameWrap);
      row.appendChild(delta);
      row.appendChild(score);
      listEl.appendChild(row);
    });

    showView("hostLeaderboard");
  }

  function finishGame() {
    stopHostRoundTimer();
    clearBotTimers();
    state.hostPhase = "GAMEOVER";
    sound.fanfare();

    const totalQ = Math.max(1, state.deck.length);
    const sorted = getSortedPlayers();

    [1, 2, 3].forEach((place) => {
      const slot = $("podium-" + place);
      const p = sorted[place - 1];
      const nameEl = slot.querySelector(".podium-name");
      const scoreEl = slot.querySelector(".podium-score");
      const accEl = slot.querySelector(".podium-acc");

      if (p) {
        const pct = Math.round((p.correctCount / totalQ) * 100);
        nameEl.textContent = p.nick;
        scoreEl.textContent = `${p.score} PTS`;
        accEl.textContent = `${p.correctCount}/${totalQ} (${pct}%)`;
      } else {
        nameEl.textContent = "---";
        scoreEl.textContent = "0 PTS";
        accEl.textContent = "--";
      }
    });

    const tbody = $("ho-table-body");
    tbody.innerHTML = "";

    const standingsPayload = sorted.map((p, idx) => {
      const pct = Math.round((p.correctCount / totalQ) * 100);
      const grade = calculatePolishGrade(pct);

      const tr = document.createElement("tr");

      const tdRank = document.createElement("td");
      tdRank.className = "mono";
      tdRank.textContent = "#" + (idx + 1);

      const tdNick = document.createElement("td");
      tdNick.textContent = p.nick + (p.isBot ? " [BOT]" : "");

      const tdScore = document.createElement("td");
      tdScore.className = "mono";
      tdScore.textContent = String(p.score);

      const tdHits = document.createElement("td");
      tdHits.className = "mono";
      tdHits.textContent = `${p.correctCount} / ${totalQ}`;

      const tdPct = document.createElement("td");
      tdPct.className = "mono";
      tdPct.textContent = pct + "%";

      const tdStreak = document.createElement("td");
      tdStreak.className = "mono";
      tdStreak.textContent = "x" + p.maxStreak;

      const tdGrade = document.createElement("td");
      const pill = document.createElement("span");
      pill.className = "grade-pill grade-" + grade;
      pill.textContent = String(grade);
      tdGrade.appendChild(pill);

      tr.append(tdRank, tdNick, tdScore, tdHits, tdPct, tdStreak, tdGrade);
      tbody.appendChild(tr);

      return {
        id: p.id,
        nick: p.nick,
        rank: idx + 1,
        score: p.score,
        correctCount: p.correctCount,
        totalQuestions: totalQ,
        percent: pct,
        grade
      };
    });

    const compactStandings = {};
    standingsPayload.forEach((s) => {
      compactStandings[s.id] = [s.rank, s.score, s.correctCount, s.totalQuestions, s.percent, s.grade];
    });
    state.hostNet.broadcast({
      type: "GAME_OVER",
      standingsMap: compactStandings
    });

    showView("hostGameOver");
  }

  function exportResultsCsv() {
    sound.click();
    const totalQ = Math.max(1, state.deck.length);
    const sorted = getSortedPlayers();

    const headers = [
      "Pozycja",
      "Uczen_Nick",
      "Typ",
      "Punkty",
      "Poprawne",
      "Liczba_Pytan",
      "Skutecznosc_Procent",
      "Max_Seria",
      "Sugerowana_Ocena"
    ];

    const rows = [headers.join(",")];
    sorted.forEach((p, idx) => {
      const pct = Math.round((p.correctCount / totalQ) * 100);
      const grade = calculatePolishGrade(pct);
      rows.push([
        idx + 1,
        escapeCsvCell(p.nick),
        p.isBot ? "BOT" : "UCZEN",
        p.score,
        p.correctCount,
        totalQ,
        pct + "%",
        p.maxStreak,
        grade
      ].join(","));
    });

    const csvContent = "\uFEFF" + rows.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
    a.href = url;
    a.download = `IT-PATH_wyniki_${state.hostPin || "sesja"}_${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Wyeksportowano wyniki do pliku .CSV", "ok");
  }

  function returnHostToLobby() {
    sound.click();
    state.hostPhase = "LOBBY";

    for (const [id, p] of state.players.entries()) {
      if (!p.isBot && !p.connected) {
        state.players.delete(id);
      } else {
        p.score = 0;
        p.lastDelta = 0;
        p.streak = 0;
        p.maxStreak = 0;
        p.correctCount = 0;
      }
    }

    renderHostRoster();
    broadcastLobbyUpdate();
    showView("hostLobby");
  }

  /* =========================================================================
     LOGIKA GRACZA
     ========================================================================= */
  function joinGameAsPlayer(event) {
    event.preventDefault();
    sound.click();

    const pinRaw = $("input-pin").value.replace(/\D/g, "");
    const nickRaw = $("input-nick").value.trim();
    const errBox = $("join-error");

    errBox.classList.add("is-hidden");

    if (pinRaw.length !== 6) {
      errBox.textContent = "Wpisz poprawny 6-cyfrowy kod lobby.";
      errBox.classList.remove("is-hidden");
      $("input-pin").focus();
      return;
    }

    if (nickRaw.length < 2) {
      errBox.textContent = "Wpisz swój nick (minimum 2 znaki).";
      errBox.classList.remove("is-hidden");
      $("input-nick").focus();
      return;
    }

    const joinBtn = $("btn-join-game");
    joinBtn.disabled = true;
    joinBtn.textContent = "ŁĄCZENIE...";

    if (state.playerNet) {
      state.playerNet.destroy();
    }

    state.role = "PLAYER";
    state.playerPin = pinRaw;
    state.playerNick = nickRaw.slice(0, 18);

    state.playerNet = new PlayerNetwork({
      onConnected: () => {
        joinBtn.disabled = false;
        joinBtn.textContent = "POŁĄCZ Z LOBBY";
        $("pw-pin").textContent = "PIN: " + formatPin(state.playerPin);
        $("pw-nick").textContent = state.playerNick;
        showView("playerWait");
        sound.correct();
      },
      onStatus: (type, text) => {
        setNetStatus(type, text);
      },
      onMessage: (msg) => {
        handlePlayerIncoming(msg);
      },
      onError: (msg) => {
        joinBtn.disabled = false;
        joinBtn.textContent = "POŁĄCZ Z LOBBY";
        errBox.textContent = msg;
        errBox.classList.remove("is-hidden");
        sound.wrong();
      },
      onDisconnect: (reason) => {
        showToast(reason, "error");
        if (state.activeView !== "playerGameOver") {
          setTimeout(() => {
            if (state.role === "PLAYER" && state.playerNet && !state.playerNet.connected) {
              resetToStart();
            }
          }, 2200);
        }
      }
    });

    state.playerNet.connect(state.playerPin, state.playerNick);
  }

  function handlePlayerIncoming(msg) {
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "LOBBY_UPDATE") {
      $("pw-player-count").textContent = String(msg.count || 1);
      if (Array.isArray(msg.players) && state.playerNet) {
        const me = msg.players.find((p) => p.id === state.playerNet.playerId);
        if (me) {
          state.playerNick = me.nick;
          $("pw-nick").textContent = me.nick;
        }
      }
      if (state.activeView === "playerGameOver") {
        showView("playerWait");
      }
      return;
    }

    if (msg.type === "KICK") {
      showToast(msg.reason || "Rozłączono z lobby.", "error");
      sound.wrong();
      resetToStart();
      return;
    }

    if (msg.type === "START_QUESTION") {
      // Zabezpieczenie przed duplikatem tej samej rundy po reconnect
      if (msg.roundIndex === state.playerRoundIndex && state.playerAnswered) {
        return;
      }

      stopPlayerTimer();
      state.playerRoundIndex = msg.roundIndex;
      state.playerAnswered = false;
      state.playerChosenIndex = null;
      state.playerTotalMs = msg.durationMs || 20000;
      state.playerStartPerf = performance.now();
      state.playerLastTickSec = null;
      state.playerCurrentOptions = msg.options || [];

      $("pq-progress").textContent = `${pad2(msg.roundIndex + 1)} / ${pad2(msg.totalQuestions)}`;
      $("pq-tag").textContent = `${String(msg.category).toUpperCase()} // BOOK ${msg.book}`;
      $("pq-question-mini").textContent = msg.question;

      for (let i = 0; i < 4; i++) {
        $("pq-opt-text-" + i).textContent = state.playerCurrentOptions[i] || "";
      }

      document.querySelectorAll(".p-ans-btn").forEach((btn) => {
        btn.disabled = false;
      });

      showView("playerQuestion");
      runPlayerTimer();
      return;
    }

    if (msg.type === "ROUND_RESULT" || msg.type === "ROUND_RESULT_ALL") {
      stopPlayerTimer();

      let isCorrect = Boolean(msg.isCorrect);
      let gained = msg.gained || 0;
      let totalScore = msg.totalScore || 0;
      let streak = msg.streak || 0;
      let rank = msg.rank || "-";

      if (msg.type === "ROUND_RESULT_ALL" && msg.results && state.playerNet) {
        const tuple = msg.results[state.playerNet.playerId];
        if (Array.isArray(tuple)) {
          isCorrect = Boolean(tuple[0]);
          gained = tuple[1] || 0;
          totalScore = tuple[2] || 0;
          streak = tuple[3] || 0;
          rank = tuple[4] || "-";
        }
      }

      const banner = $("pf-banner");
      banner.classList.toggle("is-correct", isCorrect);
      banner.classList.toggle("is-wrong", !isCorrect);

      $("pf-status").textContent = isCorrect ? "CORRECT" : "WRONG";
      $("pf-points").textContent = `+${gained} PTS`;
      $("pf-rank").textContent = `#${rank}`;
      $("pf-total").textContent = String(totalScore);
      $("pf-streak").textContent = `x${streak}`;
      $("pf-correct-answer").textContent =
        `${LETTERS[msg.correctIndex] || ""}) ${msg.correctText || ""}`;
      $("pf-explanation").textContent = msg.explanation || "";

      if (isCorrect) {
        sound.correct();
      } else {
        sound.wrong();
      }

      showView("playerFeedback");
      return;
    }

    if (msg.type === "GAME_OVER") {
      stopPlayerTimer();
      sound.fanfare();

      const myId = state.playerNet ? state.playerNet.playerId : null;
      let myRecord = null;
      if (msg.standingsMap && myId && Array.isArray(msg.standingsMap[myId])) {
        const [rank, score, correctCount, totalQuestions, percent, grade] = msg.standingsMap[myId];
        myRecord = { rank, score, correctCount, totalQuestions, percent, grade };
      } else if (Array.isArray(msg.standings)) {
        myRecord = msg.standings.find((s) => s.id === myId) || null;
      }

      $("po-nick").textContent = state.playerNick;
      if (myRecord) {
        $("po-rank").textContent = "#" + myRecord.rank;
        $("po-score").textContent = String(myRecord.score);
        $("po-accuracy").textContent = myRecord.percent + "%";
        $("po-grade").textContent = String(myRecord.grade);
        $("po-grade-label").textContent =
          `SUGEROWANA OCENA SZKOLNA: ${myRecord.grade} (${myRecord.correctCount}/${myRecord.totalQuestions} POPRAWNYCH)`;
      }

      showView("playerGameOver");
    }
  }

  function submitPlayerAnswer(optionIndex) {
    if (state.role !== "PLAYER" || state.playerAnswered || state.activeView !== "playerQuestion") {
      return;
    }
    state.playerAnswered = true;
    state.playerChosenIndex = optionIndex;
    sound.click();

    document.querySelectorAll(".p-ans-btn").forEach((btn) => {
      btn.disabled = true;
    });

    if (state.playerNet) {
      state.playerNet.send({
        type: "SUBMIT_ANSWER",
        roundIndex: state.playerRoundIndex,
        optionIndex
      });
    }

    const chosenBadge = $("pl-chosen-badge");
    chosenBadge.className = "chosen-summary " + ANS_CLASSES[optionIndex];
    $("pl-chosen-letter").textContent = LETTERS[optionIndex];
    $("pl-chosen-text").textContent = state.playerCurrentOptions[optionIndex] || "";

    showView("playerLocked");
  }

  function runPlayerTimer() {
    const fillEl = $("pq-timer-fill");
    const secEl = $("pq-timer-seconds");
    const lockedSecEl = $("pl-timer-seconds");

    const step = (now) => {
      if (state.activeView !== "playerQuestion" && state.activeView !== "playerLocked") {
        return;
      }
      const elapsed = now - state.playerStartPerf;
      const remaining = Math.max(0, state.playerTotalMs - elapsed);
      const ratio = remaining / state.playerTotalMs;
      const ceilSec = Math.ceil(remaining / 1000);

      fillEl.style.transform = `scaleX(${ratio})`;
      secEl.textContent = ceilSec + "s";
      lockedSecEl.textContent = ceilSec + "s";

      const urgent = ceilSec <= 5 && ceilSec > 0;
      fillEl.classList.toggle("is-urgent", urgent);
      secEl.classList.toggle("is-urgent", urgent);

      if (urgent && state.activeView === "playerQuestion" && state.playerLastTickSec !== ceilSec) {
        state.playerLastTickSec = ceilSec;
        sound.tick(false);
      }

      if (remaining > 0) {
        state.playerRafId = requestAnimationFrame(step);
      }
    };

    state.playerRafId = requestAnimationFrame(step);
  }

  function stopPlayerTimer() {
    if (state.playerRafId !== null) {
      cancelAnimationFrame(state.playerRafId);
      state.playerRafId = null;
    }
  }

  /* =========================================================================
     KOPIOWANIE LINKU LOBBY I OBSŁUGA URL (?code=XXXXXX)
     ========================================================================= */
  function copyHostJoinLink() {
    if (!state.hostPin) return;
    sound.click();
    const url = buildShareUrl(state.hostPin);

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url)
        .then(() => showToast("Skopiowano link do lobby!", "ok"))
        .catch(() => fallbackCopy(url));
    } else {
      fallbackCopy(url);
    }
  }

  function fallbackCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast("Skopiowano link do lobby!", "ok");
    } catch (_) {
      showToast("Kod PIN: " + formatPin(state.hostPin));
    }
    ta.remove();
  }

  function hydratePinFromUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const code = (params.get("code") || "").replace(/\D/g, "").slice(0, 6);
      if (code.length === 6) {
        $("input-pin").value = code;
        $("input-nick").focus();
        showToast("Wczytano kod lobby z linku: " + formatPin(code), "ok");
      }
    } catch (_) {}
  }

  /* =========================================================================
     SKRÓTY KLAWISZOWE HOSTA I GLOBALNE ZDARZENIA
     ========================================================================= */
  function handleKeyboardShortcuts(e) {
    if (e.key === "Escape" && !$("qr-modal").classList.contains("is-hidden")) {
      e.preventDefault();
      closeQrModal();
      return;
    }

    const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : "";
    const inEditable = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    if (inEditable) return;

    const key = e.key.toLowerCase();

    if (key === "m") {
      e.preventDefault();
      toggleMute();
      return;
    }

    if (state.role !== "HOST") return;

    if (key === "s" && state.hostPhase === "QUESTION") {
      e.preventDefault();
      concludeRound();
      return;
    }

    if (e.code === "Space") {
      if (state.hostPhase === "RESULT") {
        e.preventDefault();
        showHostLeaderboard();
      } else if (state.hostPhase === "LEADERBOARD") {
        e.preventDefault();
        startNextQuestion();
      }
    }
  }

  /* =========================================================================
     INICJALIZACJA EVENTÓW
     ========================================================================= */
  function bindEvents() {
    $("btn-mute").addEventListener("click", toggleMute);
    $("brand-home-btn").addEventListener("click", () => {
      if (state.activeView === "start") return;
      if (confirm("Wrócić do ekranu startowego i rozłączyć bieżącą sesję?")) {
        resetToStart();
      }
    });

    $("input-pin").addEventListener("input", (e) => {
      e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6);
    });
    $("form-join").addEventListener("submit", joinGameAsPlayer);
    $("btn-create-host").addEventListener("click", startHostLobby);

    $("btn-qr-preview").addEventListener("click", openQrModal);
    $("btn-zoom-qr").addEventListener("click", openQrModal);
    $("btn-close-qr-modal").addEventListener("click", closeQrModal);
    $("qr-modal").addEventListener("click", (e) => {
      if (e.target === $("qr-modal")) closeQrModal();
    });
    $("btn-copy-link").addEventListener("click", copyHostJoinLink);
    $("btn-add-bots").addEventListener("click", addTestBots);
    $("btn-close-lobby").addEventListener("click", resetToStart);
    $("btn-start-game").addEventListener("click", startQuizGame);
    ["cfg-count", "cfg-time", "cfg-category", "cfg-shuffle-q", "cfg-shuffle-a"].forEach((id) => {
      $(id).addEventListener("change", updateHostDeckSummary);
    });

    $("btn-host-skip-timer").addEventListener("click", concludeRound);
    $("btn-host-to-leaderboard").addEventListener("click", showHostLeaderboard);
    $("btn-host-next-question").addEventListener("click", startNextQuestion);
    $("btn-export-csv").addEventListener("click", exportResultsCsv);
    $("btn-host-play-again").addEventListener("click", returnHostToLobby);
    $("btn-host-exit").addEventListener("click", resetToStart);

    $("btn-player-leave").addEventListener("click", resetToStart);
    $("btn-player-home").addEventListener("click", resetToStart);
    document.querySelectorAll(".p-ans-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        submitPlayerAnswer(Number(btn.dataset.index));
      });
    });

    document.addEventListener("keydown", handleKeyboardShortcuts);
  }

  function init() {
    bindEvents();
    hydratePinFromUrl();
    setNetStatus("idle", "STANDBY");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
