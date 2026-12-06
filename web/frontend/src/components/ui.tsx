// Small components that match the Figma component sets one to one.
import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { Icon, type IconName } from './Icon';

// ---- Button (Figma: Button, Type × State) ----
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger';
  loading?: boolean;
  loadingLabel?: string;
  block?: boolean;
  ref?: Ref<HTMLButtonElement>;
};
export function Button({ variant = 'primary', loading, loadingLabel = 'Working…', block, children, disabled, className = '', ...rest }: ButtonProps) {
  return (
    <button {...rest} className={`btn btn--${variant} ${block ? 'btn--block' : ''} ${className}`}
      disabled={disabled || loading} aria-busy={loading || undefined}>
      {loading ? <><Icon name="loader" className="spin" />{loadingLabel}</> : children}
    </button>
  );
}

// ---- Connection pill (Figma: Connection pill, Status) ----
export function ConnectionPill({ status, label }: { status: 'connecting' | 'online' | 'offline'; label: string }) {
  return (
    <span className={`pill pill--${status}`} role="status">
      <span className="pill__dot" aria-hidden="true" />{label}
    </span>
  );
}

// ---- Sensor row (Figma: Sensor row, Value) ----
export function SensorRow({ icon, label, value, attention }: { icon: IconName; label: string; value: string; attention?: boolean }) {
  return (
    <div className={`sensor ${attention ? 'sensor--attention' : ''}`}>
      <Icon name={icon} />
      <span className="sensor__label">{label}</span>
      <span className="sensor__value">{value}</span>
    </div>
  );
}

// ---- Banner (Figma: Banner, Tone) ----
export function Banner({ tone, children }: { tone: 'alarm' | 'offline'; children: ReactNode }) {
  return (
    <div className={`banner banner--${tone}`} role={tone === 'alarm' ? 'alert' : 'status'}>
      <Icon name={tone === 'alarm' ? 'alert' : 'wifi-off'} />
      <span>{children}</span>
    </div>
  );
}

// ---- Inline alert (Figma: Inline alert, Tone) ----
export function InlineAlert({ tone, children }: { tone: 'error' | 'warning'; children: ReactNode }) {
  return (
    <div className={`alert alert--${tone}`} role="alert">
      <Icon name="alert" />
      <span>{children}</span>
    </div>
  );
}
