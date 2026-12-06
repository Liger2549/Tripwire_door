// Live board state: status, events, light history, log, and running commands.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type Bit, type BoardEvent, type Command, type CommandError, type CommandResult, type LdrPoint, type Status } from '../api';

const LDR_WINDOW_MS = 2 * 60 * 1000;
const MAX_LOG_LINES = 500;

export interface Board {
  connected: boolean;          // socket to our backend is open
  status: Status | null;       // null until the first status (screen D01)
  events: BoardEvent[];
  ldr: LdrPoint[];
  log: string[];
  pending: Command | null;     // command waiting for its reply (screen D03)
  lastError: { cmd: Command; error: CommandError } | null;
  run: (cmd: Command, on?: Bit) => Promise<CommandResult>;
  clearError: () => void;
  clearLog: () => void;
}

export function useBoard(): Board {
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [events, setEvents] = useState<BoardEvent[]>([]);
  const [ldr, setLdr] = useState<LdrPoint[]>([]);
  const [log, setLog] = useState<string[]>([]);
  const [pending, setPending] = useState<Command | null>(null);
  const [lastError, setLastError] = useState<Board['lastError']>(null);
  const pendingRef = useRef(false);

  const applyStatus = useCallback((s: Status) => {
    setStatus(s);
    if (s.online && s.updated_at) {
      const at = s.updated_at;
      setLdr((xs) => {
        if (xs.length && xs[xs.length - 1].at === at) return xs;
        const cutoff = Date.now() - LDR_WINDOW_MS;
        return [...xs.filter((p) => Date.parse(p.at) >= cutoff), { at, ldr: s.ldr }];
      });
    }
  }, []);

  useEffect(() => {
    let alive = true;
    api.events(50).then((e) => alive && setEvents(e));
    api.ldr().then((p) => alive && setLdr(p));
    const close = api.subscribe((m) => {
      if (m.type === 'status') applyStatus(m.data);
      else if (m.type === 'event') setEvents((xs) => (xs.some((x) => x.id === m.data.id) ? xs : [m.data, ...xs].slice(0, 200)));
      else if (m.type === 'log') setLog((xs) => [...xs, ...m.lines].slice(-MAX_LOG_LINES));
    }, setConnected);
    return () => { alive = false; close(); };
  }, [applyStatus]);

  // An arm error stops being true once the state changes.
  useEffect(() => { if (status?.state !== 'DISARMED') setLastError(null); }, [status?.state]);

  const run = useCallback(async (cmd: Command, on?: Bit) => {
    if (pendingRef.current && cmd !== 'LOG' && cmd !== 'STREAM') return { ok: false, error: 'BAD_REQUEST' } as CommandResult;
    const tracked = cmd !== 'LOG' && cmd !== 'STREAM';
    if (tracked) { pendingRef.current = true; setPending(cmd); setLastError(null); }
    try {
      const res = await api.command(cmd, on);
      if (res.status) applyStatus(res.status);
      if (!res.ok && tracked) setLastError({ cmd, error: res.error });
      return res;
    } finally {
      if (tracked) { pendingRef.current = false; setPending(null); }
    }
  }, [applyStatus]);

  return {
    connected, status, events, ldr, log, pending, lastError, run,
    clearError: () => setLastError(null),
    clearLog: () => setLog([]),
  };
}

/** Blinks the tab title while the alarm is sounding, so it is seen from other tabs. */
export function useAlarmTitle(sounding: boolean) {
  useEffect(() => {
    document.title = 'Tripwire';
    if (!sounding) return;
    let on = false;
    const t = setInterval(() => { on = !on; document.title = on ? '⚠ ALARM — Tripwire' : 'Tripwire'; }, 1000);
    return () => { clearInterval(t); document.title = 'Tripwire'; };
  }, [sounding]);
}

/** Seconds since an ISO time, re-rendered every second. */
export function useAgo(iso: string | null | undefined) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  return iso ? Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000)) : null;
}
