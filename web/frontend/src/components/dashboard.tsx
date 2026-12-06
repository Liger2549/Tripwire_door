// Dashboard regions (spec "Screen 2: Dashboard layout").
import { useEffect, useRef, useState } from 'react';
import type { BoardEvent, Command, LdrPoint, Status } from '../api';
import { armError, causeText, errorToast, eventText, time } from '../copy';
import type { Board } from '../hooks/useBoard';
import { Icon, type IconName } from './Icon';
import { Button, InlineAlert, SensorRow } from './ui';
import { useToast } from './Toasts';

// ---- Status hero (Figma: Status hero, State) ----
export function StatusHero({ board }: { board: Board }) {
  const { status: s, pending, run } = board;
  const toast = useToast();
  const lastTrip = board.events.find((e) => e.type === 'TRIP');
  const act = async (cmd: Command) => {
    const r = await run(cmd);
    // DOOR_OPEN / BEAM_BLOCKED show inline under the card (D04/D05); everything else is a toast.
    if (!r.ok && !armError[r.error]) { const t = errorToast(r.error); toast(t.tone, t.title, t.body); }
  };

  let variant = 'loading', icon: IconName = 'radio', title = 'Connecting…', desc = 'Waiting for the first status from the board.';
  let actions = <Button disabled>Arm</Button>;
  if (s) {
    const base = s.state === 'DISARMED'
      ? { v: 'disarmed', i: 'shield' as IconName, t: 'Disarmed', d: 'Sensors are monitored but the alarm will not sound.' }
      : s.state === 'ARMED'
        ? { v: 'armed', i: 'shield-check' as IconName, t: 'Armed', d: 'Breaking the beam or opening the door will sound the alarm.' }
        : s.silenced
          ? { v: 'alarm', i: 'bell-off' as IconName, t: 'Alarm · buzzer silenced', d: 'Disarm to reset the system.' }
          : { v: 'alarm', i: 'alert' as IconName, t: 'Alarm', d: causeText(s.cause, lastTrip?.at) };
    ({ v: variant, i: icon, t: title, d: desc } = base);
    if (!s.online) {
      variant = 'offline'; icon = 'wifi-off'; title = `Last known: ${base.t}`; desc = 'Controls paused until the board reconnects.';
      actions = <Button disabled>{s.state === 'DISARMED' ? 'Arm' : 'Disarm'}</Button>;
    } else if (s.state === 'DISARMED') {
      actions = <Button onClick={() => act('ARM')} loading={pending === 'ARM'} loadingLabel="Arming…" disabled={!!pending}>Arm</Button>;
    } else if (s.state === 'ARMED' || s.silenced) {
      actions = <Button onClick={() => act('DISARM')} loading={pending === 'DISARM'} loadingLabel="Disarming…" disabled={!!pending}>Disarm</Button>;
    } else {
      actions = <>
        <Button variant="danger" onClick={() => act('SILENCE')} loading={pending === 'SILENCE'} loadingLabel="Silencing…" disabled={!!pending}>Silence</Button>
        <Button variant="secondary" onClick={() => act('DISARM')} loading={pending === 'DISARM'} loadingLabel="Disarming…" disabled={!!pending}>Disarm</Button>
      </>;
    }
  }
  const armErr = board.lastError?.cmd === 'ARM' && armError[board.lastError.error] ? board.lastError.error : null;
  return (
    <div className="row__main">
      <section className={`hero hero--${variant}`} aria-live="polite">
        <div className="hero__heading">
          <Icon name={icon} size={36} />
          <h1 className="t-display">{title}</h1>
        </div>
        <p>{desc}</p>
        <div className="hero__actions">{actions}</div>
      </section>
      {armErr && <InlineAlert tone="error">{armError[armErr]}</InlineAlert>}
      {s?.online && s.state === 'ALARM' && !s.cause && (
        <InlineAlert tone="warning">Check the door and the laser path before you disarm.</InlineAlert>
      )}
    </div>
  );
}

// ---- Sensors card ----
export function Sensors({ status: s }: { status: Status | null }) {
  const dash = '—';
  const buzzer = !s ? dash : s.state === 'ALARM' && s.silenced ? 'Silenced' : s.state === 'ALARM' && !s.muted ? 'Sounding' : s.muted ? 'Muted' : 'Off';
  const faded = s && !s.online;
  return (
    <section className={`card row__side ${faded ? 'faded' : ''}`} aria-label="Sensors">
      <h2 className="t-h2 card__title">{faded ? 'Sensors · last known' : 'Sensors'}</h2>
      <div className="sensors">
        <SensorRow icon="door" label="Door" value={!s ? dash : s.door ? 'Open' : 'Closed'} attention={!!s?.door} />
        <SensorRow icon="zap" label="Laser beam" value={!s ? dash : s.beam ? 'Blocked' : 'Clear'} attention={!!s?.beam} />
        <SensorRow icon="zap" label="Laser" value={!s ? dash : s.laser ? 'On' : 'Off'} />
        <SensorRow icon="bell-off" label="Buzzer" value={buzzer} attention={buzzer === 'Sounding'} />
      </div>
    </section>
  );
}

// ---- Light level chart ----
export function LightLevel({ points, status: s }: { points: LdrPoint[]; status: Status | null }) {
  const W = 820, H = 180, MAX = 1000, WINDOW = 120_000;
  const now = Date.now();
  const x = (at: string) => W - ((now - Date.parse(at)) / WINDOW) * W;
  const y = (v: number) => H - (Math.min(v, MAX) / MAX) * H;
  const trip = s?.trip ?? 300, clear = s?.clear ?? 200;
  const line = points.filter((p) => now - Date.parse(p.at) <= WINDOW).map((p) => `${x(p.at).toFixed(1)},${y(p.ldr).toFixed(1)}`).join(' ');
  return (
    <section className={`card ${s && !s.online ? 'faded' : ''}`} style={{ flex: '999 1 560px', minWidth: 0 }} aria-label="Light level">
      <div className="split card__title">
        <h2 className="t-h2">Light level</h2>
        <span className="t-caption t-secondary">{s ? `Now ${s.ldr} · last 2 min` : 'Waiting for data'}</span>
      </div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
        aria-label={`Light sensor reading over the last 2 minutes. Trip threshold ${trip}, clear threshold ${clear}.`}>
        <line x1="0" x2={W} y1={y(trip)} y2={y(trip)} stroke="var(--color-state-alarm)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        <line x1="0" x2={W} y1={y(clear)} y2={y(clear)} stroke="var(--color-text-secondary)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} stroke="var(--color-border-default)" vectorEffect="non-scaling-stroke" />
        {line && <polyline points={line} fill="none" stroke="var(--color-text-primary)" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="legend t-caption" style={{ marginTop: 12 }}>
        <span>— LDR reading (0–4095, chart shows 0–1000)</span>
        <span style={{ color: 'var(--color-state-alarm)' }}>- - Trip threshold {trip}</span>
        <span className="t-secondary">- - Clear threshold {clear}</span>
      </div>
    </section>
  );
}

// ---- Event history ----
const eventLook = (e: BoardEvent): { cls: string; icon: IconName } =>
  e.type === 'ARMED' ? { cls: 'armed', icon: 'shield-check' }
    : e.type === 'DISARMED' ? { cls: 'disarmed', icon: 'shield' }
      : e.type === 'TRIP' ? { cls: 'trip', icon: 'alert' }
        : e.type === 'SILENCED' ? { cls: 'system', icon: 'bell-off' }
          : e.type === 'BOARD_OFFLINE' ? { cls: 'system', icon: 'wifi-off' }
            : { cls: 'system', icon: 'radio' };

export function Events({ events, faded }: { events: BoardEvent[]; faded?: boolean }) {
  return (
    <section className={`card row__side ${faded ? 'faded' : ''}`} aria-label="Events">
      <h2 className="t-h2 card__title">Events</h2>
      {events.length === 0
        ? <p className="t-secondary">No events yet. Events appear here while this page is open.</p>
        : (
          <ul className="events">
            {events.slice(0, 20).map((e) => {
              const look = eventLook(e);
              return (
                <li key={e.id} className={`event event--${look.cls}`}>
                  <time className="event__time" dateTime={e.at}>{time(e.at)}</time>
                  <Icon name={look.icon} />
                  <span className="event__msg">{eventText(e)}</span>
                </li>
              );
            })}
          </ul>
        )}
    </section>
  );
}

// ---- Maintenance panel ----
export function Maintenance({ board, logOpen, onToggleLog }: { board: Board; logOpen: boolean; onToggleLog: () => void }) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const s = board.status;
  const online = !!s?.online;
  const disarmed = s?.state === 'DISARMED';
  const need = 'Disarm first to use this.';
  const tool = async (cmd: Command, on?: 0 | 1, ok?: [string, string]) => {
    const r = await board.run(cmd, on);
    if (r.ok && ok) toast('success', ok[0], ok[1]);
    if (!r.ok) { const t = errorToast(r.error); toast(t.tone, t.title, t.body); }
  };
  const busy = (c: Command) => board.pending === c;
  return (
    <section className={`card ${s && !online ? 'faded' : ''}`} aria-label="Maintenance">
      <div className="maint__header">
        <Icon name="wrench" />
        <div className="maint__title">
          <div className="t-body-strong">Maintenance</div>
          <div className="t-caption t-secondary">Laser, calibration and test tools</div>
        </div>
        <Button variant="secondary" onClick={onToggleLog} aria-pressed={logOpen}>{logOpen ? 'Close log' : 'Open log'}</Button>
        <Button variant="secondary" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="maint-tools">{open ? 'Hide tools' : 'Show tools'}</Button>
      </div>
      {open && (
        <div className="maint__tools" id="maint-tools">
          <div className="maint__actions">
            <Button variant="secondary" disabled={!online || (!!s?.laser && !disarmed) || !!board.pending} title={s?.laser && !disarmed ? need : undefined}
              loading={busy('LASER')} onClick={() => tool('LASER', s?.laser ? 0 : 1)}>{s?.laser ? 'Turn laser off' : 'Turn laser on'}</Button>
            <Button variant="secondary" disabled={!online || !disarmed || !!board.pending} title={!disarmed ? need : undefined}
              loading={busy('CALIBRATE')} onClick={() => tool('CALIBRATE', undefined, ['Calibrated', 'Beam-clear level saved.'])}>Calibrate</Button>
            <Button variant="secondary" disabled={!online || !disarmed || !!board.pending} title={!disarmed ? need : undefined}
              loading={busy('LASER_TEST')} loadingLabel="Testing…" onClick={() => tool('LASER_TEST', undefined, ['Laser aim is good', 'Thresholds updated.'])}>Laser test</Button>
            <Button variant="secondary" disabled={!online || !!board.pending} loading={busy('MUTE')}
              onClick={() => tool('MUTE', s?.muted ? 0 : 1)}>{s?.muted ? 'Unmute buzzer' : 'Mute buzzer'}</Button>
            <Button variant="secondary" disabled={!online || !!board.pending} loading={busy('BEEP')} onClick={() => tool('BEEP')}>Test beep</Button>
          </div>
          <p className="t-caption t-secondary">Laser off, Calibrate and Laser test work only while Disarmed.</p>
        </div>
      )}
    </section>
  );
}

// ---- Log drawer (sends LOG on while open) ----
export function LogDrawer({ board, onClose }: { board: Board; onClose: () => void }) {
  const [stream, setStream] = useState(false);
  const ref = useRef<HTMLPreElement>(null);
  const { run } = board;
  useEffect(() => {
    run('LOG', 1);
    return () => { run('LOG', 0); run('STREAM', 0); };
  }, [run]);
  useEffect(() => { ref.current?.scrollTo({ top: ref.current.scrollHeight }); }, [board.log.length]);
  return (
    <section className="log" aria-label="Board log">
      <div className="log__header">
        <Icon name="terminal" />
        <span className="t-body-strong" style={{ flex: 1 }}>Board log</span>
        <label className="switch">
          <input type="checkbox" checked={stream} onChange={(e) => { setStream(e.target.checked); run('STREAM', e.target.checked ? 1 : 0); }} />
          Live status line
        </label>
        <Button variant="secondary" onClick={board.clearLog}>Clear</Button>
        <Button variant="secondary" onClick={onClose}>Close</Button>
      </div>
      <pre className="log__lines" ref={ref} aria-live="off">
        {board.log.length ? board.log.join('\n') : 'Waiting for log lines from the board…'}
      </pre>
    </section>
  );
}
