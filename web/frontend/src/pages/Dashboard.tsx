// The only screen (Figma frames D01–D12, laid out mobile-first). Anyone with the link can use it: no login.
import { useEffect, useState } from 'react';
import { isMock } from '../api';
import { causeText } from '../copy';
import { AlarmOverlay, SoundBar } from '../components/alarm';
import { Events, LightLevel, LogDrawer, Maintenance, Sensors, StatusHero } from '../components/dashboard';
import { DevPanel } from '../components/DevPanel';
import { Icon } from '../components/Icon';
import { ToastProvider } from '../components/Toasts';
import { Banner, ConnectionPill } from '../components/ui';
import { useAlarmAlerts, useSoundReady, useWakeLock } from '../hooks/useAlerts';
import { FIRST_STATUS_WAIT_MS, useAlarmTitle, useBoard, useNow } from '../hooks/useBoard';

export function Dashboard() {
  const board = useBoard();
  const [logOpen, setLogOpen] = useState(false);
  const now = useNow();
  const s = board.status;
  const ago = s?.updated_at ? Math.max(0, Math.round((now - Date.parse(s.updated_at)) / 1000)) : null;
  const waitedTooLong = board.link === 'online' && !s && now - board.linkSince > FIRST_STATUS_WAIT_MS;

  // Alerts: siren + vibration + blinking title while the buzzer is sounding.
  const sounding = board.link === 'online' && !!s?.online && s.state === 'ALARM' && !s.silenced;
  const soundReady = useSoundReady();
  useAlarmTitle(sounding);
  useAlarmAlerts(sounding, soundReady);
  useWakeLock();

  // The full-screen alarm comes back for every new trip, even after "Show dashboard".
  const lastTrip = board.events.find((e) => e.type === 'TRIP');
  const tripKey = lastTrip?.id ?? 'unknown';
  const [hiddenFor, setHiddenFor] = useState<string | null>(null);
  useEffect(() => { if (!sounding) setHiddenFor(null); }, [sounding]);
  const showOverlay = sounding && hiddenFor !== tripKey;

  const pill = board.link === 'unconfigured' ? <ConnectionPill status="offline" label="Not set up" />
    : board.link === 'conflict' ? <ConnectionPill status="offline" label="Key in use elsewhere" />
      : board.link !== 'online' ? <ConnectionPill status="connecting" label={s ? 'Reconnecting…' : 'Connecting…'} />
        : !s ? <ConnectionPill status={waitedTooLong ? 'offline' : 'connecting'} label={waitedTooLong ? 'Board not responding' : 'Waiting for board…'} />
          : s.online ? <ConnectionPill status="online" label={`Online · ${ago ?? 0}s ago`} />
            : <ConnectionPill status="offline" label={`Offline · ${Math.max(ago ?? 15, 15)}s`} />;

  let banner = null;
  if (s && !s.online) banner = <Banner tone="offline">Board offline — no update for 15 seconds. Showing last known state.</Banner>;
  else if (s?.state === 'ALARM') {
    banner = <Banner tone="alarm">{s.silenced
      ? 'ALARM — buzzer silenced. Disarm to reset the system.'
      : s.cause ? `ALARM — ${causeText(s.cause, lastTrip?.at)}` : 'ALARM — triggered before you opened this page'}</Banner>;
  }

  return (
    <ToastProvider aboveLog={logOpen}>
      <header className="topbar">
        <div className="topbar__logo"><Icon name="shield" size={24} /><span className="t-h2">Tripwire</span></div>
        {isMock && <span className="mock-badge" title="Simulated board, not the real hardware">Demo board</span>}
        {pill}
      </header>
      {banner}
      {!soundReady && board.link !== 'unconfigured' && <SoundBar />}
      <main className={`content ${logOpen ? 'content--log' : ''}`}>
        <div className="row">
          <StatusHero board={board} waitedTooLong={waitedTooLong} />
          <Sensors status={s} />
        </div>
        <div className="row">
          <Events events={board.events} faded={!!s && !s.online} onClear={board.clearEvents} />
          <LightLevel points={board.ldr} status={s} />
        </div>
        <Maintenance board={board} logOpen={logOpen} onToggleLog={() => setLogOpen((o) => !o)} />
        <p className="footer t-caption t-secondary">Embedded System Lab · Fall 2026 · STM32 + ESP32-S3 + NETPIE</p>
      </main>
      {logOpen && <LogDrawer board={board} onClose={() => setLogOpen(false)} />}
      {isMock && <DevPanel />}
      {showOverlay && <AlarmOverlay board={board} onHide={() => setHiddenFor(tripKey)} />}
    </ToastProvider>
  );
}
