// Phone alerts: the full-screen alarm and the "tap to turn on sound" bar.
import { useEffect, useRef } from 'react';
import type { Command } from '../api';
import { causeText, errorToast } from '../copy';
import type { Board } from '../hooks/useBoard';
import { Icon } from './Icon';
import { useToast } from './Toasts';
import { Button } from './ui';

/** Covers the screen while the alarm is sounding. "Show dashboard" hides it until the next trip. */
export function AlarmOverlay({ board, onHide }: { board: Board; onHide: () => void }) {
  const toast = useToast();
  const s = board.status;
  const lastTrip = board.events.find((e) => e.type === 'TRIP');
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  const act = async (cmd: Command) => {
    const r = await board.run(cmd);
    if (!r.ok) { const t = errorToast(r.error); toast(t.tone, t.title, t.body); }
  };
  const busy = !!board.pending;
  return (
    <div className="alarm" role="alertdialog" aria-modal="true" aria-labelledby="alarm-title" aria-describedby="alarm-desc">
      <div className="alarm__body">
        <Icon name="alert" size={72} className="alarm__icon" />
        <h1 id="alarm-title" className="alarm__title">ALARM</h1>
        <p id="alarm-desc" className="alarm__desc">{causeText(s?.cause ?? null, lastTrip?.at)}</p>
      </div>
      <div className="alarm__actions">
        <Button ref={first} variant="secondary" block className="alarm__silence" onClick={() => act('SILENCE')}
          loading={board.pending === 'SILENCE'} loadingLabel="Silencing…" disabled={busy}>
          <Icon name="bell-off" />Silence buzzer
        </Button>
        <Button variant="secondary" block className="alarm__disarm" onClick={() => act('DISARM')}
          loading={board.pending === 'DISARM'} loadingLabel="Disarming…" disabled={busy}>
          Disarm
        </Button>
        <button type="button" className="alarm__hide" onClick={onHide}>Show dashboard</button>
      </div>
    </div>
  );
}

/** Shown until the first tap: phones block sound until the user has touched the page. */
export function SoundBar() {
  return (
    <div className="soundbar" role="note">
      <Icon name="volume" />
      <span>Tap anywhere to turn on the alarm sound on this device.</span>
    </div>
  );
}
