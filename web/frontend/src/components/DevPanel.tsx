// Only in mock mode: flips the simulated hardware so every screen state can be shown without a board.
import { useState } from 'react';
import { mockControls } from '../api/mock';

export function DevPanel() {
  const [hw, setHw] = useState(mockControls.hw);
  const toggle = (key: keyof typeof hw, fn: (v: boolean) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    fn(e.target.checked);
    setHw((h) => ({ ...h, [key]: e.target.checked }));
  };
  return (
    <details className="dev">
      <summary>Mock board (demo controls)</summary>
      <label><input type="checkbox" checked={hw.doorOpen} onChange={toggle('doorOpen', mockControls.setDoorOpen)} /> Door open</label>
      <label><input type="checkbox" checked={hw.handInBeam} onChange={toggle('handInBeam', mockControls.setHandInBeam)} /> Hand in the laser beam</label>
      <label><input type="checkbox" checked={hw.offline} onChange={toggle('offline', mockControls.setOffline)} /> Board offline</label>
      <label><input type="checkbox" checked={hw.dropReplies} onChange={toggle('dropReplies', mockControls.setDropReplies)} /> Board stops replying (timeout)</label>
      <button type="button" onClick={mockControls.reloadWithAlarm}>Reload: alarm went off while page was closed</button>
    </details>
  );
}
