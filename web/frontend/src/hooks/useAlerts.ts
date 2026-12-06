// Phone alerts while the page is open: siren (Web Audio), vibration, and keeping the screen awake.
// Browsers only allow sound after the user has touched the page once, so the first tap anywhere "unlocks" it.
import { useEffect, useState } from 'react';

let ctx: AudioContext | null = null;
const readyListeners = new Set<(ready: boolean) => void>();
const isReady = () => ctx?.state === 'running';

function unlock() {
  try {
    // iPhone: play through the silent switch, like an alarm should (Safari 17+; ignored elsewhere).
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    ctx ??= new AudioContext();
    if (ctx.state !== 'running') void ctx.resume();
    // A silent sound inside the tap is what older iOS needs to really start audio.
    const buf = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buf; src.connect(ctx.destination); src.start(0);
    ctx.onstatechange = () => readyListeners.forEach((l) => l(isReady()));
  } catch { /* no Web Audio */ }
}

/** True once sound can play. Until then the first tap or key press anywhere unlocks it. */
export function useSoundReady(): boolean {
  const [ready, setReady] = useState(isReady);
  useEffect(() => {
    readyListeners.add(setReady);
    const onGesture = () => { unlock(); setReady(isReady()); };
    window.addEventListener('pointerdown', onGesture, true);
    window.addEventListener('keydown', onGesture, true);
    return () => {
      readyListeners.delete(setReady);
      window.removeEventListener('pointerdown', onGesture, true);
      window.removeEventListener('keydown', onGesture, true);
    };
  }, []);
  return ready;
}

/** Two-tone siren. Returns a stop function. */
function startSiren(): () => void {
  if (!ctx || ctx.state !== 'running') return () => {};
  const c = ctx;
  const osc = c.createOscillator();
  osc.type = 'square';
  osc.frequency.value = 880;
  const lfo = c.createOscillator();            // switches the pitch up and down twice a second
  lfo.type = 'square';
  lfo.frequency.value = 2;
  const depth = c.createGain();
  depth.gain.value = 220;
  lfo.connect(depth).connect(osc.frequency);
  const vol = c.createGain();
  vol.gain.value = 0.18;
  osc.connect(vol).connect(c.destination);
  osc.start(); lfo.start();
  return () => {
    vol.gain.setTargetAtTime(0, c.currentTime, 0.02);
    setTimeout(() => { try { osc.stop(); lfo.stop(); } catch { /* already stopped */ } vol.disconnect(); }, 100);
  };
}

/** Plays the siren for a moment, to check the phone's volume before the demo. */
export function testSiren(ms = 1500) {
  unlock();
  const stop = startSiren();
  setTimeout(stop, ms);
}

/** Siren + vibration while `on`. Sound starts as soon as it is unlocked. */
export function useAlarmAlerts(on: boolean, soundReady: boolean) {
  useEffect(() => {
    if (!on || !soundReady) return;
    return startSiren();
  }, [on, soundReady]);

  useEffect(() => {
    if (!on || !('vibrate' in navigator)) return;   // Android only; iPhone browsers cannot vibrate
    const buzz = () => navigator.vibrate([500, 200, 500]);
    buzz();
    const t = setInterval(buzz, 1500);
    return () => { clearInterval(t); navigator.vibrate(0); };
  }, [on]);
}

/** Keeps the screen on while the page is visible, so the phone does not lock during the demo. */
export function useWakeLock() {
  useEffect(() => {
    const wl = (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock;
    if (!wl) return;
    let lock: { release(): Promise<void> } | null = null;
    let alive = true;
    const take = () => {
      if (document.visibilityState !== 'visible' || lock) return;
      wl.request('screen').then((l) => {
        if (!alive) { void l.release(); return; }
        lock = l;
        (l as unknown as EventTarget).addEventListener?.('release', () => { lock = null; });
      }).catch(() => { /* not allowed (battery saver, iframe…) */ });
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => { alive = false; document.removeEventListener('visibilitychange', take); void lock?.release(); };
  }, []);
}
