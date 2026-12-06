// Real board: the browser talks to NETPIE directly with MQTT over WebSocket (no backend).
// Topics and payloads: docs/protocol.md. Behaviour of this file: docs/web_app.md.
import type { MqttClient } from 'mqtt';
import type { Api, Bit, BoardEvent, Cause, Command, CommandError, CommandResult, EventType, Link, LiveMessage, Status } from './types';

export const DEFAULT_URL = 'wss://mqtt.netpie.io:443/mqtt';

interface Device { clientId: string; token: string; secret?: string }
export interface NetpieConfig { url: string; devices: Device[] }

/** Written by /config.js, which the server makes from its .env (deploy/README in docs/deploy.md). */
interface RawConfig { url?: string; devices?: Partial<Device>[] }
declare global { interface Window { TRIPWIRE_CONFIG?: RawConfig | null } }

/** The NETPIE keys this site was given, or null when it has none. */
export function readConfig(): NetpieConfig | null {
  const raw = window.TRIPWIRE_CONFIG;
  const devices = (raw?.devices ?? [])
    .filter((d): d is Device => !!d && typeof d.clientId === 'string' && !!d.clientId && typeof d.token === 'string' && !!d.token);
  return devices.length ? { url: raw?.url || DEFAULT_URL, devices } : null;
}

const TOPIC = {
  all: '@msg/tripwire/#',
  req: '@msg/tripwire/req',
  res: '@msg/tripwire/res',
  status: '@msg/tripwire/status',
  event: '@msg/tripwire/event',
  log: '@msg/tripwire/log',
};
const REPLY_TIMEOUT_MS = 3000;   // protocol.md §3
const OFFLINE_AFTER_MS = 15000;  // protocol.md §4
const TRIP_KEY = 'tripwire:last-trip';

const STATUS_FIELDS = ['state', 'beam', 'door', 'laser', 'muted', 'ldr', 'silenced', 'cal', 'base', 'trip', 'clear', 'stream', 'log'] as const;
const BOARD_EVENTS: EventType[] = ['READY', 'ONLINE', 'ARMED', 'DISARMED', 'TRIP'];

const store = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string | null) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* storage blocked */ } },
};

/** Request id: short letters+digits, as the ESP32 accepts (protocol.md §3). Random so several screens never clash. */
const newId = () => 'w' + Math.random().toString(36).slice(2, 9).padEnd(7, '0');
let eventSeq = 0;
const newEventId = () => `${Date.now().toString(36)}-${(eventSeq++).toString(36)}`;

export function createNetpieApi(cfg: NetpieConfig): Api {
  const listeners = new Set<(m: LiveMessage) => void>();
  const emit = (m: LiveMessage) => listeners.forEach((l) => l(m));

  // ---- what we know about the board -------------------------------------------
  let board: Omit<Status, 'online' | 'updated_at' | 'cause' | 'silenced'> & { silenced?: Bit } | null = null;
  let boardSendsSilenced = false;  // newer STM32 firmware reports `silenced` itself
  let localSilenced: Bit = 0;      // otherwise: set after our own successful SILENCE
  let online = false;
  let lastHeard = 0;
  let seenBefore = false;          // heard from the board at least once since the page opened
  let updatedAt: string | null = null;
  let lastTrip: { cause: Cause; at: string } | null = (() => {
    try { return JSON.parse(store.get(TRIP_KEY) ?? 'null'); } catch { return null; }
  })();

  const status = (): Status | null => board && {
    ...board,
    online,
    updated_at: updatedAt,
    silenced: boardSendsSilenced ? (board.silenced ?? 0) : localSilenced,
    cause: board.state === 'ALARM' ? lastTrip?.cause ?? null : null,
  };
  const emitStatus = () => { const s = status(); if (s) emit({ type: 'status', data: s }); };
  const addEvent = (type: EventType, cause?: Cause) => {
    const e: BoardEvent = { id: newEventId(), at: new Date().toISOString(), type, ...(cause ? { cause } : {}) };
    emit({ type: 'event', data: e });
    return e;
  };

  /** Any status-like fields from `status` messages and replies. */
  function applyFields(f: Record<string, unknown>) {
    if (typeof f.state !== 'string') return;
    const prevSilenced = board?.silenced;
    const next: Record<string, unknown> = { ...(board ?? {}) };
    for (const k of STATUS_FIELDS) if (k in f) next[k] = f[k];
    board = next as NonNullable<typeof board>;
    if ('silenced' in f) {
      boardSendsSilenced = true;
      if (prevSilenced === 0 && f.silenced === 1) addEvent('SILENCED');
    }
    if (board.state !== 'ALARM') {
      localSilenced = 0;
      if (lastTrip) { lastTrip = null; store.set(TRIP_KEY, null); }
    }
    lastHeard = Date.now();
    updatedAt = new Date().toISOString();
    if (!online) {
      online = true;
      if (seenBefore) addEvent('BOARD_ONLINE');
    }
    seenBefore = true;
    emitStatus();
  }

  // Only judge the board while we are connected ourselves; after a reconnect it gets a fresh 15 s.
  setInterval(() => {
    if (link !== 'online') return;
    if (online && Date.now() - lastHeard > OFFLINE_AFTER_MS) {
      online = false;
      addEvent('BOARD_OFFLINE');
      emitStatus();
    }
  }, 1000);

  // ---- requests waiting for their reply ---------------------------------------------
  const pending = new Map<string, (reply: Record<string, unknown>) => void>();

  // ---- MQTT connection ------------------------------------------------------------------
  let client: MqttClient | null = null;
  let link: Link = 'connecting';
  let deviceIdx = Math.floor(Math.random() * cfg.devices.length);
  let connectedAt = 0;
  let quickDrops: number[] = [];     // times of connections that dropped soon after connecting
  let retry: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  let stopped = false;

  const setLink = (l: Link) => { if (l !== link) { link = l; emit({ type: 'link', link: l }); } };

  function onMessage(topic: string, payload: Uint8Array) {
    let msg: Record<string, unknown>;
    try { msg = JSON.parse(new TextDecoder().decode(payload)); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    switch (topic) {
      case TOPIC.status:
        applyFields(msg);
        break;
      case TOPIC.res: {
        applyFields(msg);  // every reply carries fresh status, whoever asked
        const done = pending.get(String(msg.id));
        if (done) { pending.delete(String(msg.id)); done(msg); }
        break;
      }
      case TOPIC.event: {
        const type = msg.type as EventType;
        if (!BOARD_EVENTS.includes(type)) return;
        const cause = msg.cause === 'BEAM' || msg.cause === 'DOOR' ? msg.cause : undefined;
        const e = addEvent(type, cause);
        if (type === 'TRIP' && cause) {
          lastTrip = { cause, at: e.at };
          store.set(TRIP_KEY, JSON.stringify(lastTrip));
          if (board) { board.state = 'ALARM'; board.silenced = 0; localSilenced = 0; emitStatus(); }
        }
        if (type === 'READY' || type === 'ONLINE') void command('GET_STATUS');
        break;
      }
      case TOPIC.log:
        if (Array.isArray(msg.lines)) emit({ type: 'log', lines: msg.lines.map(String) });
        break;
    }
  }

  // mqtt.js is big, so it loads in the background after the page has painted.
  const loadMqtt = import('mqtt').then((m) => m.default);

  function connect() {
    if (stopped) return;
    loadMqtt.then(connectWith, () => { retry = setTimeout(connect, 5000); });
  }

  function connectWith(mqtt: Awaited<typeof loadMqtt>) {
    if (stopped || client) return;
    const d = cfg.devices[deviceIdx];
    const c = mqtt.connect(cfg.url, {
      clientId: d.clientId,
      username: d.token,
      password: d.secret || undefined,
      protocolVersion: 4,     // NETPIE refuses MQTT 5
      clean: true,
      keepalive: 30,
      connectTimeout: 10_000,
      reconnectPeriod: 0,     // we reconnect ourselves (see onClose)
    });
    client = c;
    c.on('connect', () => {
      connectedAt = Date.now();
      attempt = 0;
      c.subscribe(TOPIC.all, { qos: 0 }, (err) => {
        if (err) { c.end(true); return; }
        lastHeard = Date.now();
        setLink('online');
        void command('GET_STATUS');
      });
    });
    c.on('message', onMessage);
    c.on('error', () => { /* followed by close */ });
    c.on('close', () => onClose(c));
  }

  function onClose(c: MqttClient) {
    if (c !== client || stopped) return;
    client = null;
    c.removeAllListeners();
    c.end(true);
    for (const [id, done] of pending) { pending.delete(id); done({ id, ok: false, error: 'NOT_CONNECTED' }); }

    // NETPIE allows one connection per device key: a second screen with the same key kicks us off, and we kick it.
    // Several drops right after connecting = someone else uses this key. Try another key if there is one.
    const now = Date.now();
    if (connectedAt && now - connectedAt < 20_000) quickDrops = [...quickDrops.filter((t) => now - t < 60_000), now];
    connectedAt = 0;
    const conflict = quickDrops.length >= 3;
    if (cfg.devices.length > 1 && quickDrops.length >= 1) deviceIdx = (deviceIdx + 1 + Math.floor(Math.random() * (cfg.devices.length - 1))) % cfg.devices.length;
    setLink(conflict && cfg.devices.length === 1 ? 'conflict' : 'connecting');
    const delay = conflict ? 10_000 : [1000, 2000, 5000][Math.min(attempt++, 2)] + Math.random() * 1000;
    retry = setTimeout(connect, delay);
  }

  // Phones freeze background pages; reconnect at once when the page is shown again.
  const onVisible = () => {
    if (document.visibilityState !== 'visible' || client || stopped) return;
    clearTimeout(retry);
    connect();
  };

  async function command(cmd: Command, on?: Bit): Promise<CommandResult> {
    const s = status();
    if (!client?.connected || link !== 'online') return { ok: false, error: 'NOT_CONNECTED', ...(s ? { status: s } : {}) };
    if (s && !s.online && cmd !== 'GET_STATUS') return { ok: false, error: 'BOARD_OFFLINE', status: s };
    const id = newId();
    const reply = await new Promise<Record<string, unknown> | null>((resolve) => {
      const timer = setTimeout(() => { pending.delete(id); resolve(null); }, REPLY_TIMEOUT_MS);
      pending.set(id, (r) => { clearTimeout(timer); resolve(r); });
      client!.publish(TOPIC.req, JSON.stringify(on === undefined ? { id, cmd } : { id, cmd, on }), { qos: 0 });
    });
    const now = status();
    if (!reply) return { ok: false, error: 'TIMEOUT', ...(now ? { status: now } : {}) };
    if (reply.ok !== true) {
      const error = (typeof reply.error === 'string' ? reply.error : 'BAD_REQUEST') as CommandError;
      return { ok: false, error, ...(now ? { status: now } : {}) };
    }
    if (cmd === 'SILENCE' && !boardSendsSilenced && !localSilenced) { localSilenced = 1; addEvent('SILENCED'); emitStatus(); }
    const extra = { ...reply };
    delete extra.id; delete extra.ok;
    return { ...extra, ok: true, status: status()! };
  }

  return {
    command,
    subscribe(onMsg) {
      listeners.add(onMsg);
      onMsg({ type: 'link', link });
      const s = status();
      if (s) onMsg({ type: 'status', data: s });
      if (listeners.size === 1 && !client && !retry) {
        stopped = false;
        document.addEventListener('visibilitychange', onVisible);
        connect();
      }
      return () => {
        listeners.delete(onMsg);
        if (listeners.size === 0) {
          stopped = true;
          clearTimeout(retry); retry = undefined;
          document.removeEventListener('visibilitychange', onVisible);
          const c = client; client = null; c?.end(true);
        }
      };
    },
  };
}

/** For a site without NETPIE keys: shows the "not set up" state. */
export const unconfiguredApi: Api = {
  async command() { return { ok: false, error: 'NOT_CONNECTED' }; },
  subscribe(onMsg) { onMsg({ type: 'link', link: 'unconfigured' }); return () => {}; },
};
