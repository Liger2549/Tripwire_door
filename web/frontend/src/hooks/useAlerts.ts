// Phone alerts while the page is open: alarm sound (Web Audio), vibration, and keeping the screen awake.
// Browsers only allow sound after the user has touched the page once, so the first tap anywhere "unlocks" it.
import { useEffect, useState } from 'react';

/** Which sound this device plays during an alarm: the built-in siren or the team's voice recording. */
export type AlarmSound = 'siren' | 'recording';
const SOUND_KEY = 'tripwire:sound';
const RECORDING_URL = '/sounds/alarm-recording.mp3';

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
    if (sound === 'recording') void loadRecording();
  } catch { /* no Web Audio */ }
}

// ---- Sound choice (kept on this device) ----
let sound: AlarmSound = (() => {
  try { return localStorage.getItem(SOUND_KEY) === 'recording' ? 'recording' : 'siren'; } catch { return 'siren'; }
})();
const soundListeners = new Set<(s: AlarmSound) => void>();

function setSound(s: AlarmSound) {
  sound = s;
  try { localStorage.setItem(SOUND_KEY, s); } catch { /* storage blocked */ }
  soundListeners.forEach((l) => l(s));
}

/** The alarm sound chosen on this device, and a setter that remembers it. */
export function useAlarmSound(): [AlarmSound, (s: AlarmSound) => void] {
  const [s, set] = useState(sound);
  useEffect(() => { soundListeners.add(set); return () => { soundListeners.delete(set); }; }, []);
  return [s, setSound];
}

// ---- The recording: fetched and decoded once, after the first tap ----
interface Clip { buf: AudioBuffer; start: number; end: number }
let clip: Promise<Clip | null> | null = null;

function loadRecording(): Promise<Clip | null> {
  if (!ctx) return Promise.resolve(null);
  const c = ctx;
  clip ??= fetch(RECORDING_URL)
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })
    .then((bytes) => c.decodeAudioData(bytes))
    .then((buf) => {
      // Skip the quiet lead-in and tail so the loop repeats the voice with a short pause.
      const data = buf.getChannelData(0);
      let first = 0, last = data.length - 1;
      while (first < last && Math.abs(data[first]) < 0.01) first++;
      while (last > first && Math.abs(data[last]) < 0.01) last--;
      const start = Math.max(0, first / buf.sampleRate - 0.05);
      const end = Math.min(buf.duration, last / buf.sampleRate + 0.4);
      return end > start ? { buf, start, end } : { buf, start: 0, end: buf.duration };
    })
    .catch(() => { clip = null; return null; });   // try again next time; the siren plays meanwhile
  return clip;
}

/** Plays the recording (looped, or once). Falls back to the siren if it cannot load. Returns a stop function. */
function startRecording(loop: boolean): () => void {
  if (!ctx || ctx.state !== 'running') return () => {};
  const c = ctx;
  const vol = c.createGain();
  vol.gain.value = 0.9;
  vol.connect(c.destination);
  let stopped = false;
  let src: AudioBufferSourceNode | null = null;
  let fallback: (() => void) | null = null;
  void loadRecording().then((cl) => {
    if (stopped) return;
    if (!cl) { fallback = startSiren(); return; }
    src = c.createBufferSource();
    src.buffer = cl.buf;
    src.loop = loop;
    src.loopStart = cl.start;
    src.loopEnd = cl.end;
    src.connect(vol);
    if (loop) src.start(0, cl.start);
    else src.start(0, cl.start, cl.end - cl.start);
  });
  return () => {
    stopped = true;
    fallback?.();
    vol.gain.setTargetAtTime(0, c.currentTime, 0.02);
    setTimeout(() => { try { src?.stop(); } catch { /* already stopped */ } vol.disconnect(); }, 100);
  };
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

function startSound(s: AlarmSound): () => void {
  return s === 'recording' ? startRecording(true) : startSiren();
}

let stopTest: (() => void) | null = null;

/** Plays the chosen sound once (the siren for 1.5 s), to check the phone's volume before the demo. */
export function testSound(s: AlarmSound = sound) {
  unlock();
  stopTest?.();
  const stop = s === 'recording' ? startRecording(false) : startSiren();
  const t = setTimeout(stop, s === 'recording' ? 8000 : 1500);
  stopTest = () => { clearTimeout(t); stop(); };
}

/** Alarm sound + vibration while `on`. Sound starts as soon as it is unlocked. */
export function useAlarmAlerts(on: boolean, soundReady: boolean) {
  const [s] = useAlarmSound();
  useEffect(() => {
    if (!on || !soundReady) return;
    stopTest?.();
    return startSound(s);
  }, [on, soundReady, s]);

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
