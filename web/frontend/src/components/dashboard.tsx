// Dashboard regions (spec "Screen 2: Dashboard layout").
import { useEffect, useRef, useState } from 'react';
import type { BoardEvent, Command, LdrPoint, Status } from '../api';
import { armError, causeText, errorToast, eventText, time } from '../copy';
import type { Board } from '../hooks/useBoard';
import { Icon, type IconName } from './Icon';
import { Button, InlineAlert, SensorRow } from './ui';
import { useToast } from './Toasts';
import { testSound, useAlarmSound, type AlarmSound } from '../hooks/useAlerts';

// ---- Status hero (Figma: Status hero, State) ----
export function StatusHero({ board, waitedTooLong }: { board: Board; waitedTooLong: boolean }) {
  const { status: s, pending, run, link } = board;
  const toast = useToast();
  const lastTrip = board.events.find((e) => e.type === 'TRIP');
  const act = async (cmd: Command) => {
    const r = await run(cmd);
    // DOOR_OPEN / BEAM_BLOCKED show inline under the card (D04/D05); everything else is a toast.
    if (!r.ok && !armError[r.error]) { const t = errorToast(r.error); toast(t.tone, t.title, t.body); }
  };

  let variant = 'loading', icon: IconName = 'radio', title = 'Connecting…', desc = 'Connecting to the NETPIE cloud.';
  let actions = <Button disabled block>Arm</Button>;
  if (link === 'unconfigured') {
    variant = 'offline'; icon = 'wifi-off'; title = 'Not set up';
    desc = 'This site has no NETPIE keys yet, so it cannot reach the board. You can still try the demo board.';
    actions = <a className="btn btn--secondary btn--block" href="?mock">Open the demo board</a>;
  } else if (link === 'conflict') {
    variant = 'offline'; icon = 'wifi-off'; title = 'Connection in use';
    desc = 'Another screen is using this site\'s NETPIE key. Close the page on the other screen; this one retries every 10 seconds.';
  } else if (!s) {
    if (link === 'online' && waitedTooLong) {
      variant = 'offline'; icon = 'wifi-off'; title = 'Board not responding';
      desc = 'No status from the board yet. Check that it is powered and on WiFi.';
      actions = <Button variant="secondary" block onClick={() => act('GET_STATUS')} loading={pending === 'GET_STATUS'} loadingLabel="Asking…">Try again</Button>;
    } else if (link === 'online') {
      desc = 'Connected to the cloud. Waiting for the first status from the board.';
    }
  } else {
    const base = s.state === 'DISARMED'
      ? { v: 'disarmed', i: 'shield' as IconName, t: 'Disarmed', d: 'Sensors are monitored but the alarm will not sound.' }
      : s.state === 'ARMED'
        ? { v: 'armed', i: 'shield-check' as IconName, t: 'Armed', d: 'Breaking the beam or opening the door will sound the alarm.' }
        : s.silenced
          ? { v: 'alarm', i: 'bell-off' as IconName, t: 'Alarm · buzzer silenced', d: 'Disarm to reset the system.' }
          : { v: 'alarm', i: 'alert' as IconName, t: 'Alarm', d: causeText(s.cause, lastTrip?.at) };
    ({ v: variant, i: icon, t: title, d: desc } = base);
    const busy = !!pending;
    if (link !== 'online') {
      variant = 'offline'; icon = 'wifi-off'; title = `Last known: ${base.t}`; desc = 'Reconnecting to the cloud. Controls are paused.';
      actions = <Button disabled block>{s.state === 'DISARMED' ? 'Arm' : 'Disarm'}</Button>;
    } else if (!s.online) {
      variant = 'offline'; icon = 'wifi-off'; title = `Last known: ${base.t}`; desc = 'Controls paused until the board reconnects.';
      actions = <Button disabled block>{s.state === 'DISARMED' ? 'Arm' : 'Disarm'}</Button>;
    } else if (s.state === 'DISARMED') {
      actions = <Button block onClick={() => act('ARM')} loading={pending === 'ARM'} loadingLabel="Arming…" disabled={busy}>Arm</Button>;
    } else if (s.state === 'ARMED' || s.silenced) {
      actions = <Button block onClick={() => act('DISARM')} loading={pending === 'DISARM'} loadingLabel="Disarming…" disabled={busy}>Disarm</Button>;
    } else {
      actions = <>
        <Button variant="danger" block onClick={() => act('SILENCE')} loading={pending === 'SILENCE'} loadingLabel="Silencing…" disabled={busy}>Silence</Button>
        <Button variant="secondary" block onClick={() => act('DISARM')} loading={pending === 'DISARM'} loadingLabel="Disarming…" disabled={busy}>Disarm</Button>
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
    <section className={`card ${s && !s.online ? 'faded' : ''}`} aria-label="Light level">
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

export function Events({ events, faded, onClear }: { events: BoardEvent[]; faded?: boolean; onClear: () => void }) {
  return (
    <section className={`card row__side ${faded ? 'faded' : ''}`} aria-label="Events">
      <div className="split card__title">
        <h2 className="t-h2">Events</h2>
        {events.length > 0 && <button type="button" className="link-btn" onClick={onClear}>Clear</button>}
      </div>
      {events.length === 0
        ? <p className="t-secondary">No events yet. Events are recorded while this page is open and kept on this device.</p>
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
  const online = !!s?.online && board.link === 'online';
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
            <Button variant="secondary" disabled={!online || !!board.pending} loading={busy('BEEP')} onClick={() => tool('BEEP')}>Test board beep</Button>
          </div>
          <p className="t-caption t-secondary">Laser off, Calibrate and Laser test work only while Disarmed.</p>
          <SoundPicker />
        </div>
      )}
    </section>
  );
}

// ---- Alarm sound on this device ----
const SOUNDS: { value: AlarmSound; label: string }[] = [
  { value: 'siren', label: 'Siren' },
  { value: 'recording', label: 'Voice recording' },
];

function SoundPicker() {
  const [sound, setSound] = useAlarmSound();
  const pick = (v: AlarmSound) => { setSound(v); testSound(v); };   // play the choice once, like a ringtone picker
  return (
    <div className="sound">
      <div className="sound__header">
        <Icon name="volume" />
        <span className="t-body-strong" id="sound-label">Alarm sound on this device</span>
      </div>
      <div className="segmented" role="radiogroup" aria-labelledby="sound-label">
        {SOUNDS.map((o) => (
          <label key={o.value} className={`segmented__opt ${sound === o.value ? 'is-on' : ''}`}>
            <input type="radio" name="alarm-sound" value={o.value} checked={sound === o.value} onChange={() => pick(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
      <Button variant="secondary" onClick={() => testSound()}>Test sound</Button>
      <p className="t-caption t-secondary">Plays on this phone during an alarm, on top of the board's buzzer. Saved on this device only.</p>
    </div>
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
