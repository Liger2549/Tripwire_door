// Real API: talks to the Rust backend (docs/web_api.md). Used with `npm run dev:real`.
import type { Api, Bit, Command, CommandResult, ServerMessage } from './types';

async function json<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

export const httpApi: Api = {
  async login(username, password) {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
      credentials: 'include',
    });
    return res.ok ? json(res) : null;
  },
  async logout() {
    await fetch('/api/logout', { method: 'POST', credentials: 'include' });
  },
  async me() {
    const res = await fetch('/api/me', { credentials: 'include' });
    return res.ok ? json(res) : null;
  },
  async events(limit = 50) {
    const res = await fetch(`/api/events?limit=${limit}`, { credentials: 'include' });
    return res.ok ? json(res) : [];
  },
  async ldr() {
    const res = await fetch('/api/ldr', { credentials: 'include' });
    return res.ok ? json(res) : [];
  },
  async command(cmd: Command, on?: Bit): Promise<CommandResult> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000); // backend answers within 3 s; this is a safety net
    try {
      const res = await fetch('/api/commands', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(on === undefined ? { cmd } : { cmd, on }),
        credentials: 'include',
        signal: ctrl.signal,
      });
      return await json<CommandResult>(res);
    } catch {
      return { ok: false, error: 'TIMEOUT' };
    } finally {
      clearTimeout(timer);
    }
  },
  subscribe(onMessage, onOpenChange) {
    let ws: WebSocket | null = null;
    let closed = false;
    let attempt = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const delays = [1000, 2000, 5000];
    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${proto}://${location.host}/api/ws`);
      ws.onopen = () => { attempt = 0; onOpenChange(true); };
      ws.onmessage = (e) => {
        try { onMessage(JSON.parse(e.data as string) as ServerMessage); } catch { /* ignore bad frames */ }
      };
      ws.onclose = () => {
        onOpenChange(false);
        if (closed) return;
        retry = setTimeout(connect, delays[Math.min(attempt++, delays.length - 1)]);
      };
    };
    connect();
    return () => { closed = true; clearTimeout(retry); ws?.close(); };
  },
};
