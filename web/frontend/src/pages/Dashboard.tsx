// Screen 2: Dashboard (Figma frames D01–D12)
import { useState } from 'react';
import { isMock } from '../api';
import { causeText } from '../copy';
import { Events, LightLevel, LogDrawer, Maintenance, Sensors, StatusHero } from '../components/dashboard';
import { DevPanel } from '../components/DevPanel';
import { Icon } from '../components/Icon';
import { ToastProvider } from '../components/Toasts';
import { Banner, Button, ConnectionPill } from '../components/ui';
import { useAgo, useAlarmTitle, useBoard } from '../hooks/useBoard';

export function Dashboard({ username, onSignOut }: { username: string; onSignOut: () => void }) {
  const board = useBoard();
  const [logOpen, setLogOpen] = useState(false);
  const s = board.status;
  const ago = useAgo(s?.updated_at);
  const sounding = !!s?.online && s.state === 'ALARM' && !s.silenced;
  useAlarmTitle(sounding);

  const pill = !board.connected || !s
    ? <ConnectionPill status="connecting" label="Connecting…" />
    : s.online
      ? <ConnectionPill status="online" label={`Online · updated ${ago ?? 0}s ago`} />
      : <ConnectionPill status="offline" label={`Offline · no update for ${Math.max(ago ?? 15, 15)}s`} />;

  const lastTrip = board.events.find((e) => e.type === 'TRIP');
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
        {pill}
        <div className="topbar__user">
          <span className="t-secondary">{username}</span>
          <Button variant="secondary" onClick={onSignOut}>Sign out</Button>
        </div>
      </header>
      {banner}
      <main className="content">
        <div className="row">
          <StatusHero board={board} />
          <Sensors status={s} />
        </div>
        <div className="row">
          <LightLevel points={board.ldr} status={s} />
          <Events events={board.events} faded={!!s && !s.online} />
        </div>
        <Maintenance board={board} logOpen={logOpen} onToggleLog={() => setLogOpen((o) => !o)} />
      </main>
      {logOpen && <LogDrawer board={board} onClose={() => setLogOpen(false)} />}
      {isMock && <DevPanel />}
    </ToastProvider>
  );
}
