// Mock backend + board, so the UI works with no hardware and no Rust server.
// Behaves like docs/web_api.md and the STM32 rules in docs/protocol.md.
// Login: admin / tripwire
import type {
  Api, Bit, BoardEvent, Cause, Command, CommandResult, EventType, LdrPoint, ServerMessage, Status,
} from './types';

const USER = 'admin';
const PASSWORD = 'tripwire';
const SESSION_KEY = 'tripwire:mock-session';
const ALARM_ON_LOAD_KEY = 'tripwire:mock-alarm-on-load';

const store = {
  get(k: string) { try { return sessionStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { sessionStorage.setItem(k, v); } catch { /* storage blocked */ } },
  del(k: string) { try { sessionStorage.removeItem(k); } catch { /* storage blocked */ } },
};

// ---- simulated hardware ---------------------------------------------------
const hw = {
  doorOpen: false,
  handInBeam: false,
  offline: false,
  dropReplies: false,
};

const board = {
  state: 'DISARMED' as Status['state'],
  laser: 1 as Bit,
  muted: 0 as Bit,
  silenced: 0 as Bit,
  cause: null as Cause | null,
  stream: 0 as Bit,
  log: 0 as Bit,
  base: 40,
  trip: 300,
  clear: 200,
  updatedAt: new Date().toISOString(),
};

if (store.get(ALARM_ON_LOAD_KEY)) {
  store.del(ALARM_ON_LOAD_KEY);
  board.state = 'ALARM'; // tripped while nobody had the page open: cause unknown
}

const beam = (): Bit => (hw.handInBeam || !board.laser ? 1 : 0);
const ldr = () => (beam() ? 780 + Math.round(Math.random() * 60) : 34 + Math.round(Math.random() * 10));

function status(): Status {
  return {
    online: !hw.offline,
    updated_at: board.updatedAt,
    state: board.state,
    beam: beam(),
    door: hw.doorOpen ? 1 : 0,
    laser: board.laser,
    muted: board.muted,
    ldr: ldr(),
    silenced: board.silenced,
    cause: board.state === 'ALARM' ? board.cause : null,
    cal: 1, base: board.base, trip: board.trip, clear: board.clear,
    stream: board.stream, log: board.log,
  };
}

// ---- events, light history, listeners --------------------------------------
let nextId = 1;
const events: BoardEvent[] = [];
const ldrHistory: LdrPoint[] = [];
const listeners = new Set<(m: ServerMessage) => void>();

const emit = (m: ServerMessage) => listeners.forEach((l) => l(m));

function addEvent(type: EventType, cause?: Cause) {
  const e: BoardEvent = { id: nextId++, at: new Date().toISOString(), type, ...(cause ? { cause } : {}) };
  events.unshift(e);
  emit({ type: 'event', data: e });
}

function log(line: string) {
  if (board.log) emit({ type: 'log', lines: [line] });
}

function pushStatus() {
  if (!hw.offline) board.updatedAt = new Date().toISOString();
  const s = status();
  ldrHistory.push({ at: s.updated_at ?? new Date().toISOString(), ldr: s.ldr });
  while (ldrHistory.length > 120) ldrHistory.shift();
  emit({ type: 'status', data: s });
  if (board.stream && !hw.offline) log(`S state=${s.state} beam=${s.beam} door=${s.door} ldr=${s.ldr}`);
}

function checkTrip() {
  if (board.state !== 'ARMED') return;
  const cause: Cause | null = hw.doorOpen ? 'DOOR' : beam() ? 'BEAM' : null;
  if (!cause) return;
  board.state = 'ALARM';
  board.cause = cause;
  board.silenced = 0;
  log(`!!! ALARM - ${cause === 'DOOR' ? 'door opened' : 'beam broken'} !!!`);
  addEvent('TRIP', cause);
}

// Started on first use, so importing this file in real mode has no side effects.
let started = false;
function start() {
  if (started) return;
  started = true;
  for (let i = 0; i < 60; i++) ldrHistory.push({ at: new Date(Date.now() - (60 - i) * 2000).toISOString(), ldr: 34 + Math.round(Math.random() * 10) });
  if (board.state !== 'ALARM') { addEvent('READY'); addEvent('ONLINE'); } // after an unseen trip the page starts with no history
  setInterval(() => { if (!hw.offline) { checkTrip(); pushStatus(); } }, 1000);
}

// ---- controls for the dev panel ---------------------------------------------
export const mockControls = {
  get hw() { return { ...hw }; },
  setDoorOpen(v: boolean) { hw.doorOpen = v; log(`door ${v ? 'OPEN' : 'CLOSED'}`); checkTrip(); pushStatus(); },
  setHandInBeam(v: boolean) { hw.handInBeam = v; checkTrip(); pushStatus(); },
  setOffline(v: boolean) {
    hw.offline = v;
    // the real backend waits 15 s before saying offline; the mock says it at once
    addEvent(v ? 'BOARD_OFFLINE' : 'BOARD_ONLINE');
    emit({ type: 'status', data: status() });
  },
  setDropReplies(v: boolean) { hw.dropReplies = v; },
  reloadWithAlarm() { store.set(ALARM_ON_LOAD_KEY, '1'); location.reload(); },
};

// ---- API --------------------------------------------------------------------
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let queue: Promise<unknown> = Promise.resolve();

function ok(extra: Record<string, unknown> = {}): CommandResult {
  return { ok: true, status: status(), ...extra };
}
function fail(error: Exclude<CommandResult, { ok: true }>['error']): CommandResult {
  return { ok: false, error, status: status() };
}

function run(cmd: Command, on?: Bit): CommandResult | Promise<CommandResult> {
  const needsOn = ['LASER', 'MUTE', 'STREAM', 'LOG'].includes(cmd);
  if (needsOn && on !== 0 && on !== 1) return fail('BAD_ARG');
  log(`[ESP32] REQ,${nextId},${cmd}${on === undefined ? '' : ',' + on}`);
  switch (cmd) {
    case 'GET_STATUS': return ok();
    case 'ARM':
      if (board.state !== 'DISARMED') return ok();
      if (hw.doorOpen) return fail('DOOR_OPEN');
      if (beam()) return fail('BEAM_BLOCKED');
      board.state = 'ARMED';
      log('>>> ARMED - break the beam or open the door to trigger <<<');
      addEvent('ARMED');
      return ok();
    case 'DISARM':
      if (board.state !== 'DISARMED') { board.state = 'DISARMED'; board.silenced = 0; board.cause = null; log('>>> DISARMED <<<'); addEvent('DISARMED'); }
      return ok();
    case 'SILENCE':
      if (board.state !== 'ALARM') return fail('NOT_IN_ALARM');
      if (!board.silenced) { board.silenced = 1; log('Buzzer silenced (still in ALARM).'); addEvent('SILENCED'); }
      return ok();
    case 'LASER':
      if (on === 0 && board.state !== 'DISARMED') return fail('NOT_DISARMED');
      board.laser = on!;
      return ok();
    case 'MUTE': board.muted = on!; return ok();
    case 'BEEP': return ok();
    case 'CALIBRATE':
      if (board.state !== 'DISARMED') return fail('NOT_DISARMED');
      board.base = ldr();
      log(`Calibrated: base=${board.base}`);
      return ok({ base: board.base });
    case 'LASER_TEST':
      if (board.state !== 'DISARMED') return fail('NOT_DISARMED');
      return sleep(1000).then(() => {
        if (hw.handInBeam) { log('Laser test: span too small -> BAD aim'); return fail('BAD_AIM'); }
        log('Laser test: on=812 off=37 span=775 -> GOOD. Thresholds set (trip=300 clear=200)');
        board.trip = 300; board.clear = 200;
        return ok({ on: 812, off: 37, span: 775, trip: 300, clear: 200 });
      });
    case 'STREAM': board.stream = on!; return ok();
    case 'LOG': board.log = on!; if (on) log('Log on'); return ok();
    default: return fail('UNKNOWN_CMD');
  }
}

export const mockApi: Api = {
  async login(username, password) {
    await sleep(600);
    if (username !== USER || password !== PASSWORD) return null;
    store.set(SESSION_KEY, username);
    return { username };
  },
  async logout() { store.del(SESSION_KEY); },
  async me() { const u = store.get(SESSION_KEY); return u ? { username: u } : null; },
  async events(limit = 50) { start(); return events.slice(0, limit); },
  async ldr() { start(); return [...ldrHistory]; },
  command(cmd, on) {
    // One request at a time, like the UART link: later commands wait for earlier ones.
    const job = queue.then(async (): Promise<CommandResult> => {
      if (hw.offline) { await sleep(150); return { ok: false, error: 'BOARD_OFFLINE' }; }
      if (hw.dropReplies) { await sleep(3000); return { ok: false, error: 'TIMEOUT' }; }
      await sleep(250 + Math.random() * 250); // network + UART round trip
      const res = await run(cmd, on);
      pushStatus();
      return res;
    });
    queue = job.catch(() => undefined);
    return job;
  },
  subscribe(onMessage, onOpenChange) {
    start();
    const t = setTimeout(() => { listeners.add(onMessage); onOpenChange(true); onMessage({ type: 'status', data: status() }); }, 700);
    return () => { clearTimeout(t); listeners.delete(onMessage); onOpenChange(false); };
  },
};
