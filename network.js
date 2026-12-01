/**
 * IT-PATH // Warstwa sieciowa Multiplayer v3 (Cross-Network Port 443 Multi-Relay)
 *
 * Architektura odporna na szkolne firewalle, CGNAT LTE/5G i blokady portów:
 * 1. NTFY HTTPS/WSS (PORT 443) — czysty WebSocket + Fetch API, ZERO zewnętrznych bibliotek,
 *    działa zawsze przez standardowy port 443 między dowolnymi sieciami (Wi-Fi / 4G / 5G).
 * 2. MQTT over WSS (Eclipse 443 + EMQX 8084 + HiveMQ 8884) — poprawione dekodowanie UTF-8 (TextDecoder).
 * 3. PeerJS WebRTC P2P (STUN Google/Cloudflare) — dodatkowy kanał bezpośredni.
 * 4. BroadcastChannel — natychmiastowy tryb lokalny (karty tej samej przeglądarki bez internetu).
 */

const NET_CONFIG = {
  TOPIC_PREFIX: "itpath_v3",
  NTFY_BASE: "https://ntfy.sh",
  NTFY_WS_BASE: "wss://ntfy.sh",
  NTFY_MARKER: "ITPATH:",
  PEER_PREFIX: "ITPATH3-",
  BC_CHANNEL: "itpath_local_lobby",
  LOCAL_PROBE_MS: 220,
  CONNECT_TIMEOUT_MS: 14000,
  MQTT_BROKERS: [
    { name: "ECLIPSE-443", url: "wss://mqtt.eclipseprojects.io:443/mqtt" },
    { name: "EMQX", url: "wss://broker.emqx.io:8084/mqtt" },
    { name: "HIVEMQ", url: "wss://broker.hivemq.com:8884/mqtt" }
  ],
  ICE_SERVERS: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" }
  ]
};

const UTF8_DECODER = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8") : null;

function generateLobbyPin() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function generateClientId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return "P-" + crypto.randomUUID().slice(0, 8).toUpperCase();
  }
  return "P-" + Math.random().toString(36).slice(2, 10).toUpperCase();
}

function decodeBinaryPayload(raw) {
  if (typeof raw === "string") return raw;
  if (UTF8_DECODER) {
    if (raw instanceof ArrayBuffer) return UTF8_DECODER.decode(new Uint8Array(raw));
    if (ArrayBuffer.isView(raw)) return UTF8_DECODER.decode(raw);
  }
  if (raw && typeof raw.toString === "function") return raw.toString();
  return "";
}

function safeJsonParse(raw) {
  try {
    const str = decodeBinaryPayload(raw);
    if (!str) return null;
    return JSON.parse(str);
  } catch (_) {
    return null;
  }
}

function ntfyPublish(topic, obj) {
  const url = `${NET_CONFIG.NTFY_BASE}/${topic}?cache=no`;
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=UTF-8" },
    body: NET_CONFIG.NTFY_MARKER + JSON.stringify(obj)
  }).catch(() => {});
}

function parseNtfyWsFrame(rawEventData) {
  const frame = safeJsonParse(rawEventData);
  if (!frame || frame.event !== "message" || typeof frame.message !== "string") {
    return null;
  }
  if (!frame.message.startsWith(NET_CONFIG.NTFY_MARKER)) return null;
  return safeJsonParse(frame.message.slice(NET_CONFIG.NTFY_MARKER.length));
}

/* =========================================================================
   HOST NETWORK CONTROLLER
   Nasłuchuje równolegle na: NTFY (443) + MQTT (443/8084/8884) + PeerJS + Local
   ========================================================================= */
class HostNetwork {
  constructor(callbacks = {}) {
    this.pin = null;
    this.destroyed = false;

    // Local BroadcastChannel
    this.bc = null;
    this.bcReady = false;

    // Primary HTTPS/WSS 443 Relay (ntfy.sh)
    this.ntfyWs = null;
    this.ntfyReady = false;
    this.ntfyReconnectTimer = null;

    // MQTT WSS Relays: brokerIdx -> { client, connected, name }
    this.mqttClients = new Map();

    // WebRTC PeerJS
    this.peer = null;
    this.peerReady = false;

    // playerId -> { transport: 'ntfy' | 'mqtt' | 'peer' | 'bc', brokerIdx?, conn? }
    this.clients = new Map();

    this.cb = {
      onReady: callbacks.onReady || (() => {}),
      onChannelUpdate: callbacks.onChannelUpdate || (() => {}),
      onStatus: callbacks.onStatus || (() => {}),
      onMessage: callbacks.onMessage || (() => {}),
      onDisconnect: callbacks.onDisconnect || (() => {})
    };
  }

  start() {
    this.destroyed = false;
    this.pin = generateLobbyPin();

    this._setupBroadcastChannel();
    this._emitStatus("reconnecting", "ŁĄCZENIE Z NETEM...");
    this.cb.onReady(this.pin, "ŁĄCZENIE Z PRZEKAŹNIKIEM 443...");

    this._setupNtfyRelay();
    this._setupMqttRelays();
    this._setupPeer();
  }

  _ntfyTopicC2H() {
    return `${NET_CONFIG.TOPIC_PREFIX}_${this.pin}_c2h`;
  }

  _ntfyTopicH2C() {
    return `${NET_CONFIG.TOPIC_PREFIX}_${this.pin}_h2c`;
  }

  _mqttTopicC2H() {
    return `${NET_CONFIG.TOPIC_PREFIX}/${this.pin}/c2h`;
  }

  _mqttTopicH2CAll() {
    return `${NET_CONFIG.TOPIC_PREFIX}/${this.pin}/h2c/all`;
  }

  _mqttTopicH2CPlayer(playerId) {
    return `${NET_CONFIG.TOPIC_PREFIX}/${this.pin}/h2c/${playerId}`;
  }

  _refreshConnectivityStatus() {
    if (this.destroyed) return;

    const channels = [];
    if (this.ntfyReady) channels.push("HTTPS-443");
    for (const entry of this.mqttClients.values()) {
      if (entry.connected) channels.push(entry.name);
    }
    if (this.peerReady) channels.push("P2P");

    if (channels.length > 0) {
      this._emitStatus("connected", "ONLINE (INTERNET)");
      this.cb.onChannelUpdate("ONLINE // " + channels.slice(0, 3).join(" + "));
    } else if (this.bcReady) {
      this._emitStatus("local", "LOCAL / OFFLINE");
      this.cb.onChannelUpdate("TYLKO LOKALNIE (SPRAWDŹ INTERNET)");
    } else {
      this._emitStatus("error", "OFFLINE");
      this.cb.onChannelUpdate("BRAK POŁĄCZENIA SIECIOWEGO");
    }
  }

  /* --- 1. Local BroadcastChannel --- */
  _setupBroadcastChannel() {
    if (typeof BroadcastChannel === "undefined") return;
    try {
      this.bc = new BroadcastChannel(NET_CONFIG.BC_CHANNEL);
      this.bcReady = true;
      this.bc.onmessage = (event) => {
        if (this.destroyed) return;
        const env = event.data;
        if (!env || env.pin !== this.pin || env.direction !== "C2H") return;

        if (env.type === "PING_HOST") {
          this.bc.postMessage({
            pin: this.pin,
            direction: "H2C",
            targetId: env.playerId,
            type: "PONG_HOST"
          });
          return;
        }

        const playerId = env.playerId;
        if (!playerId) return;

        if (env.type === "PLAYER_LEAVE") {
          this.clients.delete(playerId);
          this.cb.onDisconnect(playerId);
          return;
        }

        this.clients.set(playerId, { transport: "bc" });
        this.cb.onMessage(playerId, env.payload);
      };
    } catch (_) {
      this.bcReady = false;
    }
  }

  /* --- 2. Primary HTTPS/WSS 443 Relay (ntfy.sh) --- */
  _setupNtfyRelay() {
    if (typeof WebSocket === "undefined" || typeof fetch === "undefined") return;

    const connectWs = () => {
      if (this.destroyed) return;
      try {
        const ws = new WebSocket(`${NET_CONFIG.NTFY_WS_BASE}/${this._ntfyTopicC2H()}/ws`);
        this.ntfyWs = ws;

        ws.onopen = () => {
          if (this.destroyed) {
            try { ws.close(); } catch (_) {}
            return;
          }
          this.ntfyReady = true;
          this._refreshConnectivityStatus();
        };

        ws.onmessage = (event) => {
          if (this.destroyed) return;
          const env = parseNtfyWsFrame(event.data);
          if (!env || !env.playerId) return;

          if (env.type === "PING_HOST") {
            ntfyPublish(this._ntfyTopicH2C(), {
              targetId: env.playerId,
              type: "PONG_HOST",
              pin: this.pin
            });
            return;
          }

          if (env.type === "PLAYER_LEAVE") {
            const existing = this.clients.get(env.playerId);
            if (existing && existing.transport === "ntfy") {
              this.clients.delete(env.playerId);
              this.cb.onDisconnect(env.playerId);
            }
            return;
          }

          if (env.type === "DATA" && env.payload) {
            this.clients.set(env.playerId, { transport: "ntfy" });
            this.cb.onMessage(env.playerId, env.payload);
          }
        };

        const scheduleReconnect = () => {
          if (this.ntfyWs === ws) {
            this.ntfyReady = false;
            this._refreshConnectivityStatus();
          }
          if (!this.destroyed) {
            clearTimeout(this.ntfyReconnectTimer);
            this.ntfyReconnectTimer = setTimeout(connectWs, 2500);
          }
        };

        ws.onclose = scheduleReconnect;
        ws.onerror = () => {
          try { ws.close(); } catch (_) {}
        };
      } catch (_) {
        this.ntfyReady = false;
      }
    };

    connectWs();
  }

  /* --- 3. MQTT over WSS Relays --- */
  _setupMqttRelays() {
    if (typeof window.mqtt === "undefined" || typeof window.mqtt.connect !== "function") {
      return;
    }

    NET_CONFIG.MQTT_BROKERS.forEach((broker, brokerIdx) => {
      try {
        const client = window.mqtt.connect(broker.url, {
          clientId: `itpath_h_${this.pin}_${brokerIdx}_${Math.random().toString(16).slice(2, 7)}`,
          clean: true,
          keepalive: 30,
          reconnectPeriod: 4000,
          connectTimeout: 6000
        });

        const entry = { client, connected: false, name: broker.name };
        this.mqttClients.set(brokerIdx, entry);

        client.on("connect", () => {
          if (this.destroyed) {
            try { client.end(true); } catch (_) {}
            return;
          }
          entry.connected = true;
          client.subscribe(this._mqttTopicC2H(), { qos: 0 });
          this._refreshConnectivityStatus();
        });

        client.on("message", (_topic, rawPayload) => {
          if (this.destroyed) return;
          const env = safeJsonParse(rawPayload);
          if (!env || !env.playerId) return;

          if (env.type === "PING_HOST") {
            client.publish(
              this._mqttTopicH2CPlayer(env.playerId),
              JSON.stringify({ type: "PONG_HOST", pin: this.pin }),
              { qos: 0 }
            );
            return;
          }

          if (env.type === "PLAYER_LEAVE") {
            const existing = this.clients.get(env.playerId);
            if (existing && existing.transport === "mqtt") {
              this.clients.delete(env.playerId);
              this.cb.onDisconnect(env.playerId);
            }
            return;
          }

          if (env.type === "DATA" && env.payload) {
            this.clients.set(env.playerId, { transport: "mqtt", brokerIdx });
            this.cb.onMessage(env.playerId, env.payload);
          }
        });

        const onDown = () => {
          entry.connected = false;
          this._refreshConnectivityStatus();
        };

        client.on("offline", onDown);
        client.on("close", onDown);
        client.on("error", onDown);
      } catch (_) {}
    });
  }

  /* --- 4. WebRTC PeerJS Fallback --- */
  _setupPeer() {
    if (typeof window.Peer === "undefined") return;

    const peerId = NET_CONFIG.PEER_PREFIX + this.pin;
    try {
      this.peer = new window.Peer(peerId, {
        debug: 0,
        config: { iceServers: NET_CONFIG.ICE_SERVERS }
      });
    } catch (_) {
      return;
    }

    this.peer.on("open", () => {
      if (this.destroyed) return;
      this.peerReady = true;
      this._refreshConnectivityStatus();
    });

    this.peer.on("connection", (conn) => {
      if (this.destroyed) return;
      this._attachPeerConnection(conn);
    });

    this.peer.on("disconnected", () => {
      if (this.destroyed) return;
      this.peerReady = false;
      this._refreshConnectivityStatus();
      setTimeout(() => {
        if (!this.destroyed && this.peer && !this.peer.destroyed) {
          try { this.peer.reconnect(); } catch (_) {}
        }
      }, 2500);
    });

    this.peer.on("error", () => {
      if (this.destroyed) return;
      this.peerReady = false;
      this._refreshConnectivityStatus();
    });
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

    if (client.transport === "ntfy") {
      ntfyPublish(this._ntfyTopicH2C(), {
        targetId: playerId,
        type: "DATA",
        payload
      });
      return;
    }

    if (client.transport === "mqtt") {
      const entry = this.mqttClients.get(client.brokerIdx);
      if (entry && entry.connected) {
        try {
          entry.client.publish(
            this._mqttTopicH2CPlayer(playerId),
            JSON.stringify({ type: "DATA", payload }),
            { qos: 0 }
          );
        } catch (_) {}
      }
      return;
    }

    if (client.transport === "peer" && client.conn && client.conn.open) {
      try { client.conn.send(payload); } catch (_) {}
      return;
    }

    if (client.transport === "bc" && this.bc) {
      this.bc.postMessage({
        pin: this.pin,
        direction: "H2C",
        targetId: playerId,
        payload
      });
    }
  }

  broadcast(payload) {
    // 1. NTFY HTTPS/WSS 443 — 1 pojedyncze żądanie POST dla wszystkich graczy na tym kanale
    let hasNtfyClient = false;
    for (const c of this.clients.values()) {
      if (c.transport === "ntfy") {
        hasNtfyClient = true;
        break;
      }
    }
    if (this.ntfyReady && (hasNtfyClient || payload.type === "KICK")) {
      ntfyPublish(this._ntfyTopicH2C(), {
        targetId: "*",
        type: "DATA",
        payload
      });
    }

    // 2. MQTT WSS — 1 publikacja na każdy aktywny broker
    const serializedMqtt = JSON.stringify({ type: "DATA", payload });
    for (const entry of this.mqttClients.values()) {
      if (entry.connected) {
        try {
          entry.client.publish(this._mqttTopicH2CAll(), serializedMqtt, { qos: 0 });
        } catch (_) {}
      }
    }

    // 3. PeerJS WebRTC
    for (const client of this.clients.values()) {
      if (client.transport === "peer" && client.conn && client.conn.open) {
        try { client.conn.send(payload); } catch (_) {}
      }
    }

    // 4. Local BroadcastChannel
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
    clearTimeout(this.ntfyReconnectTimer);
    this.broadcast({ type: "KICK", reason: "Host zamknął lobby." });

    if (this.ntfyWs) {
      try { this.ntfyWs.close(); } catch (_) {}
      this.ntfyWs = null;
      this.ntfyReady = false;
    }

    for (const entry of this.mqttClients.values()) {
      try { entry.client.end(true); } catch (_) {}
    }
    this.mqttClients.clear();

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
   Wyścig transportów:
   1. Lokalna sonda BroadcastChannel (220ms)
   2. Równolegle: NTFY HTTPS-443 + MQTT (443/8084/8884) + PeerJS
      Wygrywa najszybszy kanał, który otrzyma PONG_HOST; reszta jest zamykana.
   ========================================================================= */
class PlayerNetwork {
  constructor(callbacks = {}) {
    this.playerId = generateClientId();
    this.pin = null;
    this.nick = "";
    this.transport = null; // 'bc' | 'ntfy' | 'mqtt' | 'peer'
    this.connected = false;
    this.destroyed = false;

    this.bc = null;
    this.ntfyWs = null;
    this.ntfyReconnectTimer = null;
    this.mqttClient = null;
    this.mqttBrokerName = "";
    this.peer = null;
    this.conn = null;

    this._probeMqttClients = [];
    this._probeTimers = [];
    this._connectTimer = null;

    this.cb = {
      onConnected: callbacks.onConnected || (() => {}),
      onMessage: callbacks.onMessage || (() => {}),
      onStatus: callbacks.onStatus || (() => {}),
      onError: callbacks.onError || (() => {}),
      onDisconnect: callbacks.onDisconnect || (() => {})
    };

    this._boundBeforeUnload = () => {
      this._sendLeaveSignal();
    };
    window.addEventListener("beforeunload", this._boundBeforeUnload);
  }

  _ntfyTopicC2H() {
    return `${NET_CONFIG.TOPIC_PREFIX}_${this.pin}_c2h`;
  }

  _ntfyTopicH2C() {
    return `${NET_CONFIG.TOPIC_PREFIX}_${this.pin}_h2c`;
  }

  _mqttTopicC2H() {
    return `${NET_CONFIG.TOPIC_PREFIX}/${this.pin}/c2h`;
  }

  _mqttTopicH2CAll() {
    return `${NET_CONFIG.TOPIC_PREFIX}/${this.pin}/h2c/all`;
  }

  _mqttTopicH2CMe() {
    return `${NET_CONFIG.TOPIC_PREFIX}/${this.pin}/h2c/${this.playerId}`;
  }

  _sendLeaveSignal() {
    if (!this.pin) return;
    if (this.transport === "bc" && this.bc) {
      try {
        this.bc.postMessage({
          pin: this.pin,
          direction: "C2H",
          playerId: this.playerId,
          type: "PLAYER_LEAVE"
        });
      } catch (_) {}
    } else if (this.transport === "ntfy" && navigator.sendBeacon) {
      try {
        const blob = new Blob(
          [NET_CONFIG.NTFY_MARKER + JSON.stringify({ playerId: this.playerId, type: "PLAYER_LEAVE" })],
          { type: "text/plain;charset=UTF-8" }
        );
        navigator.sendBeacon(`${NET_CONFIG.NTFY_BASE}/${this._ntfyTopicC2H()}?cache=no`, blob);
      } catch (_) {}
    } else if (this.transport === "mqtt" && this.mqttClient && this.mqttClient.connected) {
      try {
        this.mqttClient.publish(
          this._mqttTopicC2H(),
          JSON.stringify({ playerId: this.playerId, type: "PLAYER_LEAVE" }),
          { qos: 0 }
        );
      } catch (_) {}
    }
  }

  connect(pin, nick) {
    this.destroyed = false;
    this.pin = pin;
    this.nick = nick;
    this.connected = false;
    this.transport = null;

    this.cb.onStatus("reconnecting", "SZUKAM LOBBY...");

    this._probeLocalChannel().then((foundLocal) => {
      if (this.destroyed) return;
      if (foundLocal) {
        this._lockLocalConnection();
      } else {
        this._raceInternetTransports();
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

  _lockLocalConnection() {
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

  _raceInternetTransports() {
    this.cb.onStatus("reconnecting", "ŁĄCZENIE PRZEZ NET...");

    this._connectTimer = setTimeout(() => {
      if (!this.connected && !this.destroyed) {
        this._cleanupProbes(null);
        this.cb.onStatus("error", "NIE ZNALEZIONO");
        this.cb.onError(
          "Nie znaleziono aktywnego lobby o kodzie " + this.pin +
          ". Sprawdź PIN i upewnij się, że na ekranie Hosta widnieje zielony status ONLINE (INTERNET)."
        );
      }
    }, NET_CONFIG.CONNECT_TIMEOUT_MS);

    // 1. NTFY HTTPS/WSS port 443 (zawsze dostępne bez zewnętrznych bibliotek)
    this._startNtfyProbe();

    // 2. MQTT WSS (Eclipse 443, EMQX 8084, HiveMQ 8884)
    if (typeof window.mqtt !== "undefined" && typeof window.mqtt.connect === "function") {
      NET_CONFIG.MQTT_BROKERS.forEach((broker, idx) => {
        this._startMqttProbe(broker, idx);
      });
    }

    // 3. PeerJS WebRTC
    if (typeof window.Peer !== "undefined") {
      this._startPeerProbe();
    }
  }

  /* --- Probe 1: NTFY HTTPS/WSS 443 --- */
  _startNtfyProbe() {
    if (typeof WebSocket === "undefined" || typeof fetch === "undefined") return;

    const openNtfyWs = (isReconnect = false) => {
      if (this.destroyed) return;
      if (!isReconnect && this.connected) return;

      try {
        const ws = new WebSocket(`${NET_CONFIG.NTFY_WS_BASE}/${this._ntfyTopicH2C()}/ws`);
        this.ntfyWs = ws;
        let pingInterval = null;

        const sendPing = () => {
          if (this.destroyed || this.connected || ws.readyState !== WebSocket.OPEN) return;
          ntfyPublish(this._ntfyTopicC2H(), {
            playerId: this.playerId,
            type: "PING_HOST"
          });
        };

        ws.onopen = () => {
          if (this.destroyed) {
            try { ws.close(); } catch (_) {}
            return;
          }

          if (this.connected && this.transport === "ntfy") {
            this.cb.onStatus("connected", "ONLINE (443)");
            this.send({ type: "JOIN", playerId: this.playerId, nick: this.nick, rejoin: true });
            return;
          }

          if (this.connected) {
            try { ws.close(); } catch (_) {}
            return;
          }

          // Krótka zwłoka 120ms, aby subskrypcja WS po stronie serwera była aktywna przed PONG
          setTimeout(() => {
            sendPing();
            pingInterval = setInterval(sendPing, 1600);
            this._probeTimers.push(pingInterval);
          }, 120);
        };

        ws.onmessage = (event) => {
          if (this.destroyed) return;
          const env = parseNtfyWsFrame(event.data);
          if (!env) return;
          if (env.targetId !== "*" && env.targetId !== this.playerId) return;

          if (!this.connected && env.type === "PONG_HOST") {
            clearInterval(pingInterval);
            this._lockNtfyConnection(ws);
            return;
          }

          if (this.connected && this.transport === "ntfy" && env.type === "DATA" && env.payload) {
            this.cb.onMessage(env.payload);
          }
        };

        ws.onclose = () => {
          clearInterval(pingInterval);
          if (this.destroyed) return;
          if (this.connected && this.transport === "ntfy" && this.ntfyWs === ws) {
            this.cb.onStatus("reconnecting", "RECONNECTING...");
            clearTimeout(this.ntfyReconnectTimer);
            this.ntfyReconnectTimer = setTimeout(() => openNtfyWs(true), 2000);
          }
        };

        ws.onerror = () => {
          try { ws.close(); } catch (_) {}
        };
      } catch (_) {}
    };

    openNtfyWs(false);
  }

  _lockNtfyConnection(winningWs) {
    clearTimeout(this._connectTimer);
    this.transport = "ntfy";
    this.ntfyWs = winningWs;
    this.connected = true;

    this._cleanupProbes("ntfy");

    this.cb.onStatus("connected", "ONLINE (443)");
    this.send({ type: "JOIN", playerId: this.playerId, nick: this.nick });
    this.cb.onConnected("HTTPS-443");
  }

  /* --- Probe 2: MQTT WSS --- */
  _startMqttProbe(broker, idx) {
    try {
      const client = window.mqtt.connect(broker.url, {
        clientId: `itpath_p_${this.playerId}_${idx}_${Math.random().toString(16).slice(2, 6)}`,
        clean: true,
        keepalive: 25,
        reconnectPeriod: 2500,
        connectTimeout: 6000
      });

      this._probeMqttClients.push(client);
      let pingInterval = null;

      const sendPing = () => {
        if (this.destroyed || this.connected || !client.connected) return;
        try {
          client.publish(
            this._mqttTopicC2H(),
            JSON.stringify({ playerId: this.playerId, type: "PING_HOST" }),
            { qos: 0 }
          );
        } catch (_) {}
      };

      client.on("connect", () => {
        if (this.destroyed) {
          try { client.end(true); } catch (_) {}
          return;
        }

        if (this.connected && this.mqttClient === client) {
          client.subscribe([this._mqttTopicH2CMe(), this._mqttTopicH2CAll()], { qos: 0 }, () => {
            this.cb.onStatus("connected", "ONLINE (" + this.mqttBrokerName + ")");
            this.send({ type: "JOIN", playerId: this.playerId, nick: this.nick, rejoin: true });
          });
          return;
        }

        if (this.connected) {
          try { client.end(true); } catch (_) {}
          return;
        }

        client.subscribe([this._mqttTopicH2CMe(), this._mqttTopicH2CAll()], { qos: 0 }, (err) => {
          if (err || this.destroyed || this.connected) return;
          sendPing();
          pingInterval = setInterval(sendPing, 1600);
          this._probeTimers.push(pingInterval);
        });
      });

      client.on("message", (topic, rawPayload) => {
        if (this.destroyed) return;
        const env = safeJsonParse(rawPayload);
        if (!env) return;

        if (!this.connected && env.type === "PONG_HOST" && topic === this._mqttTopicH2CMe()) {
          clearInterval(pingInterval);
          this._lockMqttConnection(client, broker.name);
          return;
        }

        if (this.connected && this.mqttClient === client && env.type === "DATA" && env.payload) {
          this.cb.onMessage(env.payload);
        }
      });

      client.on("reconnect", () => {
        if (this.connected && this.mqttClient === client && !this.destroyed) {
          this.cb.onStatus("reconnecting", "RECONNECTING...");
        }
      });

      client.on("offline", () => {
        if (this.connected && this.mqttClient === client && !this.destroyed) {
          this.cb.onStatus("reconnecting", "RECONNECTING...");
        }
      });

      client.on("error", () => {
        if (!this.connected) clearInterval(pingInterval);
      });
    } catch (_) {}
  }

  _lockMqttConnection(winningClient, brokerName) {
    clearTimeout(this._connectTimer);
    this.transport = "mqtt";
    this.mqttClient = winningClient;
    this.mqttBrokerName = brokerName;
    this.connected = true;

    this._cleanupProbes(winningClient);

    this.cb.onStatus("connected", "ONLINE (" + brokerName + ")");
    this.send({ type: "JOIN", playerId: this.playerId, nick: this.nick });
    this.cb.onConnected("MQTT:" + brokerName);
  }

  /* --- Probe 3: PeerJS WebRTC --- */
  _startPeerProbe() {
    const hostPeerId = NET_CONFIG.PEER_PREFIX + this.pin;
    try {
      this.peer = new window.Peer(undefined, {
        debug: 0,
        config: { iceServers: NET_CONFIG.ICE_SERVERS }
      });
    } catch (_) {
      return;
    }

    this.peer.on("open", () => {
      if (this.destroyed || this.connected) {
        try { this.peer.destroy(); } catch (_) {}
        return;
      }

      this.conn = this.peer.connect(hostPeerId, { reliable: true });

      this.conn.on("open", () => {
        if (this.destroyed || this.connected) {
          try { this.conn.close(); } catch (_) {}
          return;
        }
        clearTimeout(this._connectTimer);
        this.transport = "peer";
        this.connected = true;
        this._cleanupProbes("peer");

        this.cb.onStatus("connected", "ONLINE (P2P)");
        this.send({ type: "JOIN", playerId: this.playerId, nick: this.nick });
        this.cb.onConnected("P2P");
      });

      this.conn.on("data", (payload) => {
        if (this.destroyed || !payload || this.transport !== "peer") return;
        this.cb.onMessage(payload);
      });

      this.conn.on("close", () => {
        if (this.destroyed || this.transport !== "peer") return;
        this.connected = false;
        this.cb.onStatus("reconnecting", "DISCONNECTED");
        this.cb.onDisconnect("Utracono połączenie z Hostem.");
      });
    });

    this.peer.on("error", () => {});
  }

  _cleanupProbes(keepTarget) {
    this._probeTimers.forEach((t) => clearInterval(t));
    this._probeTimers = [];

    if (keepTarget !== "ntfy" && this.ntfyWs) {
      const wsToClose = this.ntfyWs;
      this.ntfyWs = null;
      try { wsToClose.close(); } catch (_) {}
    }

    this._probeMqttClients.forEach((c) => {
      if (c !== keepTarget) {
        try { c.end(true); } catch (_) {}
      }
    });
    this._probeMqttClients = (keepTarget && keepTarget !== "peer" && keepTarget !== "ntfy") ? [keepTarget] : [];

    if (keepTarget !== "peer") {
      if (this.conn) {
        try { this.conn.close(); } catch (_) {}
        this.conn = null;
      }
      if (this.peer) {
        try { this.peer.destroy(); } catch (_) {}
        this.peer = null;
      }
    }
  }

  send(payload) {
    if (this.destroyed) return;

    if (this.transport === "ntfy") {
      ntfyPublish(this._ntfyTopicC2H(), {
        playerId: this.playerId,
        type: "DATA",
        payload
      });
      return;
    }

    if (this.transport === "mqtt" && this.mqttClient && this.mqttClient.connected) {
      try {
        this.mqttClient.publish(
          this._mqttTopicC2H(),
          JSON.stringify({ playerId: this.playerId, type: "DATA", payload }),
          { qos: 0 }
        );
      } catch (_) {}
      return;
    }

    if (this.transport === "peer" && this.conn && this.conn.open) {
      try { this.conn.send(payload); } catch (_) {}
      return;
    }

    if (this.transport === "bc" && this.bc) {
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
    clearTimeout(this.ntfyReconnectTimer);
    this._sendLeaveSignal();
    this._cleanupProbes(null);

    if (this.mqttClient) {
      try { this.mqttClient.end(true); } catch (_) {}
      this.mqttClient = null;
    }

    if (this.bc) {
      try { this.bc.close(); } catch (_) {}
      this.bc = null;
    }

    this.connected = false;
    window.removeEventListener("beforeunload", this._boundBeforeUnload);
    this.cb.onStatus("idle", "STANDBY");
  }
}
