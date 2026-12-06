// Toast (Figma: Toast, Tone). Success and Timeout hide after 4 s; Error stays until closed.
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';

export type ToastTone = 'success' | 'error' | 'timeout';
interface ToastItem { id: number; tone: ToastTone; title: string; body?: string }

const Ctx = createContext<(tone: ToastTone, title: string, body?: string) => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children, aboveLog }: { children: ReactNode; aboveLog?: boolean }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const next = useRef(1);
  const close = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const push = useCallback((tone: ToastTone, title: string, body?: string) => {
    const id = next.current++;
    setItems((xs) => [...xs.slice(-2), { id, tone, title, body }]);
    if (tone !== 'error') setTimeout(() => close(id), 4000);
  }, [close]);
  const icon = { success: 'check', error: 'alert', timeout: 'wifi-off' } as const;
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className={`toasts ${aboveLog ? 'toasts--above-log' : ''}`} aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast toast--${t.tone}`} role={t.tone === 'error' ? 'alert' : 'status'}>
            <Icon name={icon[t.tone]} />
            <div className="toast__text">
              <span className="t-body-strong">{t.title}</span>
              {t.body && <span className="t-secondary">{t.body}</span>}
            </div>
            <button className="toast__close" onClick={() => close(t.id)} aria-label="Dismiss"><Icon name="x" size={16} /></button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
