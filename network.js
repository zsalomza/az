/**
 * IT-PATH // Warstwa sieciowa Multiplayer (Zero-Backend)
 * Hybryda: PeerJS (WebRTC P2P przez 6-cyfrowy PIN) + BroadcastChannel (lokalny fallback offline)
 */

const NET_CONFIG = {
  PEER_PREFIX: "ITPATH-",
  BC_CHANNEL: "itpath_local_lobby",
  LOCAL_PROBE_MS: 320,
  PEER_CONNECT_TIMEOUT_MS: 9000
};

function generateLobbyPin() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function generateClientId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return "P-" + crypto.randomUUID().slice(0, 8).toUpperCase();
  }
  return "P-" + Math.random().toString(36).slice(2, 10).toUpperCase();
}

/* =========================================================================
   HOST NETWORK CONTROLLER
   ========================================================================= */
class HostNetwork {
  constructor(callbacks = {}) {
    this.pin = null;
    this.peer = null;
    this.bc = null;
    this.peerReady = false;
    this.bcReady = false;
    this.destroyed = false;
    this.retryCount = 0;

    // playerId -> { transport: 'peer' | 'bc', conn?: DataConnection }
    this.clients = new Map();

    this.cb = {
      onReady: callbacks.onReady || (() => {}),
      onStatus: callbacks.onStatus || (() => {}),
      onMessage: callbacks.onMessage || (() => {}),
      onDisconnect: callbacks.onDisconnect || (() => {})
    };
  }

  start() {
    this.destroyed = false;
    this.pin = generateLobbyPin();
    this._setupBroadcastChannel();
    this._setupPeer();
  }

  _setupBroadcastChannel() {
    if (typeof BroadcastChannel === "undefined") return;
    try {
      this.bc = new BroadcastChannel(NET_CONFIG.BC_CHANNEL);
      this.bcReady = true;
      this.bc.onmessage = (event) => {
        if (this.destroyed) return;
        const envelope = event.data;
        if (!envelope || envelope.pin !== this.pin || envelope.direction !== "C2H") return;

        // Odpowiedź na lokalną sondę discovery (karty tej samej przeglądarki)
        if (envelope.type === "PING_HOST") {
          this.bc.postMessage({
            pin: this.pin,
            direction: "H2C",
            targetId: envelope.playerId,
            type: "PONG_HOST"
          });
          return;
        }

        const playerId = envelope.playerId;
        if (!playerId) return;

        if (envelope.type === "PLAYER_LEAVE") {
          this.clients.delete(playerId);
          this.cb.onDisconnect(playerId);
          return;
        }

        if (!this.clients.has(playerId)) {
          this.clients.set(playerId, { transport: "bc" });
        }

        this.cb.onMessage(playerId, envelope.payload);
      };
    } catch (_) {
      this.bcReady = false;
    }
  }

  _setupPeer() {
    if (typeof window.Peer === "undefined") {
      this._emitStatus("local", "LOCAL MODE (OFFLINE)");
      this.cb.onReady(this.pin, "LOCAL ONLY (BROADCAST)");
      return;
    }

    this._emitStatus("reconnecting", "CONNECTING P2P...");
    const peerId = NET_CONFIG.PEER_PREFIX + this.pin;

    try {
      this.peer = new window.Peer(peerId, {
        debug: 0
      });
    } catch (_) {
      this._emitStatus("local", "LOCAL MODE");
      this.cb.onReady(this.pin, "LOCAL ONLY (BROADCAST)");
      return;
    }

    let openedOnce = false;

    this.peer.on("open", () => {
      if (this.destroyed) return;
      openedOnce = true;
      this.peerReady = true;
      this._emitStatus("connected", "ONLINE P2P + LOCAL");
      this.cb.onReady(this.pin, "WEBRTC P2P + LOCAL CHANNEL");
    });

    this.peer.on("connection", (conn) => {
      if (this.destroyed) return;
      this._attachPeerConnection(conn);
    });

    this.peer.on("disconnected", () => {
      if (this.destroyed) return;
      this.peerReady = false;
      this._emitStatus("reconnecting", "RECONNECTING...");
      setTimeout(() => {
        if (!this.destroyed && this.peer && !this.peer.destroyed) {
          try {
            this.peer.reconnect();
          } catch (_) {
            // ignoruj, obsłuży error fallback
          }
        }
      }, 1500);
    });

    this.peer.on("error", (err) => {
      if (this.destroyed) return;

      // Kolizja wylosowanego PIN-u na serwerze sygnalizacyjnym
      if (err && err.type === "unavailable-id" && !openedOnce && this.retryCount < 3) {
        this.retryCount++;
        try { this.peer.destroy(); } catch (_) {}
        this.pin = generateLobbyPin();
        this._setupPeer();
        return;
      }

      this.peerReady = false;
      if (this.bcReady) {
        this._emitStatus("local", "LOCAL MODE (OFFLINE)");
        if (!openedOnce) {
          openedOnce = true;
          this.cb.onReady(this.pin, "LOCAL ONLY (OFFLINE FALLBACK)");
        }
      } else {
        this._emitStatus("error", "NETWORK ERROR");
      }
    });

    // Zabezpieczenie na brak odpowiedzi serwera PeerJS w sieci szkolnej bez internetu
    setTimeout(() => {
      if (!this.destroyed && !openedOnce && this.bcReady) {
        openedOnce = true;
        this._emitStatus("local", "LOCAL MODE (NO CLOUD)");
        this.cb.onReady(this.pin, "LOCAL CHANNEL (P2P PENDING)");
      }
    }, 4500);
  }

  _attachPeerConnection(conn) {
    let boundPlayerId = null;

    conn.on("data", (msg) => {
      if (this.destroyed || !msg || typeof msg !== "object") return;
      if (msg.type === "JOIN" && msg.playerId) {
        boundPlayerId = msg.playerId;
        this.clients.set(boundPlayerId, { transport: "peer", conn });
      }
      const pid = boundPlayerId || msg.playerId;
      if (pid) {
        this.cb.onMessage(pid, msg);
      }
    });

    const handleDrop = () => {
      if (!boundPlayerId) return;
      const record = this.clients.get(boundPlayerId);
      if (record && record.conn === conn) {
        this.clients.delete(boundPlayerId);
        this.cb.onDisconnect(boundPlayerId);
      }
    };

    conn.on("close", handleDrop);
    conn.on("error", handleDrop);
  }

  sendTo(playerId, payload) {
    const client = this.clients.get(playerId);
    if (!client) return;

    if (client.transport === "peer" && client.conn && client.conn.open) {
      try {
        client.conn.send(payload);
      } catch (_) {}
    } else if (client.transport === "bc" && this.bc) {
      this.bc.postMessage({
        pin: this.pin,
        direction: "H2C",
        targetId: playerId,
        payload
      });
    }
  }

  broadcast(payload) {
    // Wyślij do każdego gracza WebRTC
    for (const client of this.clients.values()) {
      if (client.transport === "peer" && client.conn && client.conn.open) {
        try {
          client.conn.send(payload);
        } catch (_) {}
      }
    }

    // Jedna transmisja po BroadcastChannel dla wszystkich lokalnych kart
    if (this.bc) {
      this.bc.postMessage({
        pin: this.pin,
        direction: "H2C",
        targetId: "*",
        payload
      });
    }
  }

  kick(playerId, reason = "Zostałeś usunięty z lobby przez Hosta.") {
    this.sendTo(playerId, { type: "KICK", reason });
    const client = this.clients.get(playerId);
    if (client && client.transport === "peer" && client.conn) {
      setTimeout(() => {
        try { client.conn.close(); } catch (_) {}
      }, 150);
    }
    this.clients.delete(playerId);
  }

  _emitStatus(state, label) {
    this.cb.onStatus(state, label);
  }

  destroy() {
    this.destroyed = true;
    this.broadcast({ type: "KICK", reason: "Host zamknął lobby." });

    for (const client of this.clients.values()) {
      if (client.conn) {
        try { client.conn.close(); } catch (_) {}
      }
    }
    this.clients.clear();

    if (this.bc) {
      try { this.bc.close(); } catch (_) {}
      this.bc = null;
    }

    if (this.peer) {
      try { this.peer.destroy(); } catch (_) {}
      this.peer = null;
    }

    this._emitStatus("idle", "STANDBY");
  }
}

/* =========================================================================
   PLAYER NETWORK CONTROLLER
   ========================================================================= */
class PlayerNetwork {
  constructor(callbacks = {}) {
    this.playerId = generateClientId();
    this.pin = null;
    this.nick = "";
    this.transport = null; // 'bc' | 'peer'
    this.peer = null;
    this.conn = null;
    this.bc = null;
    this.connected = false;
    this.destroyed = false;
    this._connectTimer = null;

    this.cb = {
      onConnected: callbacks.onConnected || (() => {}),
      onMessage: callbacks.onMessage || (() => {}),
      onStatus: callbacks.onStatus || (() => {}),
      onError: callbacks.onError || (() => {}),
      onDisconnect: callbacks.onDisconnect || (() => {})
    };

    this._boundBeforeUnload = () => {
      if (this.transport === "bc" && this.bc && this.pin) {
        this.bc.postMessage({
          pin: this.pin,
          direction: "C2H",
          playerId: this.playerId,
          type: "PLAYER_LEAVE"
        });
      }
    };
    window.addEventListener("beforeunload", this._boundBeforeUnload);
  }

  connect(pin, nick) {
    this.destroyed = false;
    this.pin = pin;
    this.nick = nick;
    this.connected = false;
    this.transport = null;

    this.cb.onStatus("reconnecting", "SZUKAM LOBBY...");

    // 1. Najpierw krótka sonda lokalna (BroadcastChannel — instant w kartach jednej przeglądarki)
    this._probeLocalChannel().then((foundLocal) => {
      if (this.destroyed) return;
      if (foundLocal) {
        this._finalizeLocalConnection();
      } else {
        this._connectViaPeerJS();
      }
    });
  }

  _probeLocalChannel() {
    return new Promise((resolve) => {
      if (typeof BroadcastChannel === "undefined") {
        resolve(false);
        return;
      }

      let resolved = false;
      try {
        this.bc = new BroadcastChannel(NET_CONFIG.BC_CHANNEL);
      } catch (_) {
        resolve(false);
        return;
      }

      const timer = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          try { this.bc.close(); } catch (_) {}
          this.bc = null;
          resolve(false);
        }
      }, NET_CONFIG.LOCAL_PROBE_MS);

      this.bc.onmessage = (event) => {
        const msg = event.data;
        if (!msg || msg.pin !== this.pin || msg.direction !== "H2C") return;
        if (msg.type === "PONG_HOST" && msg.targetId === this.playerId && !resolved) {
          resolved = true;
          clearTimeout(timer);
          resolve(true);
        }
      };

      this.bc.postMessage({
        pin: this.pin,
        direction: "C2H",
        playerId: this.playerId,
        type: "PING_HOST"
      });
    });
  }

  _finalizeLocalConnection() {
    this.transport = "bc";
    this.connected = true;

    this.bc.onmessage = (event) => {
      if (this.destroyed) return;
      const env = event.data;
      if (!env || env.pin !== this.pin || env.direction !== "H2C") return;
      if (env.targetId !== "*" && env.targetId !== this.playerId) return;
      if (env.payload) {
        this.cb.onMessage(env.payload);
      }
    };

    this.cb.onStatus("local", "LOCAL CONNECTED");
    this.send({ type: "JOIN", playerId: this.playerId, nick: this.nick });
    this.cb.onConnected("LOCAL");
  }

  _connectViaPeerJS() {
    if (typeof window.Peer === "undefined") {
      this.cb.onStatus("error", "OFFLINE");
      this.cb.onError("Brak połączenia z PeerJS i nie znaleziono lokalnego lobby o tym kodzie.");
      return;
    }

    this.cb.onStatus("reconnecting", "ŁĄCZENIE P2P...");
    const hostPeerId = NET_CONFIG.PEER_PREFIX + this.pin;

    try {
      this.peer = new window.Peer(undefined, { debug: 0 });
    } catch (_) {
      this.cb.onStatus("error", "ERROR");
      this.cb.onError("Nie udało się zainicjować WebRTC.");
      return;
    }

    this._connectTimer = setTimeout(() => {
      if (!this.connected && !this.destroyed) {
        this.destroy();
        this.cb.onStatus("error", "TIMEOUT");
        this.cb.onError("Nie znaleziono lobby o kodzie " + this.pin + ". Sprawdź PIN i upewnij się, że Host jest otwarty.");
      }
    }, NET_CONFIG.PEER_CONNECT_TIMEOUT_MS);

    this.peer.on("open", () => {
      if (this.destroyed) return;
      this.conn = this.peer.connect(hostPeerId, { reliable: true });

      this.conn.on("open", () => {
        if (this.destroyed) return;
        clearTimeout(this._connectTimer);
        this.transport = "peer";
        this.connected = true;
        this.cb.onStatus("connected", "CONNECTED");
        this.send({ type: "JOIN", playerId: this.playerId, nick: this.nick });
        this.cb.onConnected("P2P");
      });

      this.conn.on("data", (payload) => {
        if (this.destroyed || !payload) return;
        this.cb.onMessage(payload);
      });

      this.conn.on("close", () => {
        if (this.destroyed) return;
        this.connected = false;
        this.cb.onStatus("reconnecting", "DISCONNECTED");
        this.cb.onDisconnect("Utracono połączenie z Hostem.");
      });

      this.conn.on("error", () => {
        if (this.destroyed) return;
        if (!this.connected) {
          clearTimeout(this._connectTimer);
          this.cb.onStatus("error", "FAILED");
          this.cb.onError("Błąd połączenia z Hostem.");
        }
      });
    });

    this.peer.on("error", (err) => {
      if (this.destroyed) return;
      clearTimeout(this._connectTimer);
      if (!this.connected) {
        const msg = err && err.type === "peer-unavailable"
          ? "Lobby o kodzie " + this.pin + " nie istnieje lub zostało zamknięte."
          : "Błąd sieci WebRTC. Sprawdź połączenie z internetem.";
        this.cb.onStatus("error", "ERROR");
        this.cb.onError(msg);
      } else {
        this.cb.onStatus("reconnecting", "RECONNECTING...");
      }
    });
  }

  send(payload) {
    if (this.destroyed) return;
    if (this.transport === "peer" && this.conn && this.conn.open) {
      try {
        this.conn.send(payload);
      } catch (_) {}
    } else if (this.transport === "bc" && this.bc) {
      this.bc.postMessage({
        pin: this.pin,
        direction: "C2H",
        playerId: this.playerId,
        payload
      });
    }
  }

  destroy() {
    this.destroyed = true;
    clearTimeout(this._connectTimer);

    if (this.transport === "bc" && this.bc && this.pin) {
      try {
        this.bc.postMessage({
          pin: this.pin,
          direction: "C2H",
          playerId: this.playerId,
          type: "PLAYER_LEAVE"
        });
      } catch (_) {}
    }

    if (this.bc) {
      try { this.bc.close(); } catch (_) {}
      this.bc = null;
    }

    if (this.conn) {
      try { this.conn.close(); } catch (_) {}
      this.conn = null;
    }

    if (this.peer) {
      try { this.peer.destroy(); } catch (_) {}
      this.peer = null;
    }

    this.connected = false;
    window.removeEventListener("beforeunload", this._boundBeforeUnload);
    this.cb.onStatus("idle", "STANDBY");
  }
}
