// Live board state: cloud link, status, events, light history, log, and running commands.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, isMock, type Bit, type BoardEvent, type Command, type CommandError, type CommandResult, type LdrPoint, type Link, type Status } from '../api';

const LDR_WINDOW_MS = 2 * 60 * 1000;
const MAX_LOG_LINES = 500;
const MAX_EVENTS = 100;
const EVENTS_KEY = isMock ? 'tripwire:mock-events' : 'tripwire:events';
/** With the cloud connected, how long to wait for the first status before calling the board offline. */
export const FIRST_STATUS_WAIT_MS = 15_000;

function loadEvents(): BoardEvent[] {
  try {
    const xs = JSON.parse(localStorage.getItem(EVENTS_KEY) ?? '[]');
    return Array.isArray(xs) ? xs.filter((e) => e && typeof e.id === 'string' && typeof e.at === 'string').slice(0, MAX_EVENTS) : [];
  } catch { return []; }
}
function saveEvents(xs: BoardEvent[]) {
  try { localStorage.setItem(EVENTS_KEY, JSON.stringify(xs.slice(0, MAX_EVENTS))); } catch { /* storage full or blocked */ }
}

export interface Board {
  link: Link;                  // this page's connection to NETPIE
  linkSince: number;           // when `link` last changed (ms)
  status: Status | null;       // null until the first status from the board
  events: BoardEvent[];        // newest first, kept on this device
  ldr: LdrPoint[];
  log: string[];
  pending: Command | null;     // command waiting for its reply (screen D03)
  lastError: { cmd: Command; error: CommandError } | null;
  run: (cmd: Command, on?: Bit) => Promise<CommandResult>;
  clearError: () => void;
  clearLog: () => void;
  clearEvents: () => void;
}

export function useBoard(): Board {
  const [link, setLink] = useState<Link>('connecting');
  const [linkSince, setLinkSince] = useState(() => Date.now());
  const [status, setStatus] = useState<Status | null>(null);
  const [events, setEvents] = useState<BoardEvent[]>(loadEvents);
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

  useEffect(() => api.subscribe((m) => {
    if (m.type === 'link') { setLink(m.link); setLinkSince(Date.now()); }
    else if (m.type === 'status') applyStatus(m.data);
    else if (m.type === 'event') setEvents((xs) => (xs.some((x) => x.id === m.data.id) ? xs : [m.data, ...xs].slice(0, MAX_EVENTS)));
    else if (m.type === 'log') setLog((xs) => [...xs, ...m.lines].slice(-MAX_LOG_LINES));
  }), [applyStatus]);

  useEffect(() => saveEvents(events), [events]);

  // An arm error stops being true once the state changes.
  useEffect(() => { if (status?.state !== 'DISARMED') setLastError(null); }, [status?.state]);

  const run = useCallback(async (cmd: Command, on?: Bit) => {
    const tracked = cmd !== 'LOG' && cmd !== 'STREAM';
    if (pendingRef.current && tracked) return { ok: false, error: 'BAD_REQUEST' } as CommandResult;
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
    link, linkSince, status, events, ldr, log, pending, lastError, run,
    clearError: () => setLastError(null),
    clearLog: () => setLog([]),
    clearEvents: () => setEvents([]),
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

/** Re-renders every second; returns Date.now(). */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  return now;
}

/** Seconds since an ISO time, re-rendered every second. */
export function useAgo(iso: string | null | undefined) {
  const now = useNow();
  return iso ? Math.max(0, Math.round((now - Date.parse(iso)) / 1000)) : null;
}
