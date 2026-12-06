// Screen 1: Login (Figma frames Login / Default, Filled + focus, Loading, Error)
import { useState, type FormEvent } from 'react';
import { api, isMock } from '../api';
import { Icon } from '../components/Icon';
import { Button, InlineAlert, TextField } from '../components/ui';

export function Login({ onSignedIn }: { onSignedIn: (username: string) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setFailed(false);
    const user = await api.login(username, password).catch(() => null);
    setLoading(false);
    if (user) onSignedIn(user.username);
    else { setFailed(true); setPassword(''); }
  };

  return (
    <main className="login">
      <form className="card login__card" onSubmit={submit} noValidate>
        <div>
          <div className="login__brand">
            <Icon name="shield" size={28} />
            <h1 className="t-h1">Tripwire</h1>
          </div>
          <p className="t-secondary" style={{ marginTop: 4 }}>Sign in to control the door alarm.</p>
        </div>
        {failed && <InlineAlert tone="error">Incorrect username or password.</InlineAlert>}
        <fieldset disabled={loading}>
          <TextField label="Username" autoComplete="username" placeholder="Enter your username" required
            value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
          <TextField label="Password" type="password" autoComplete="current-password" placeholder="Enter your password" required revealable
            value={password} onChange={(e) => setPassword(e.target.value)}
            error={failed ? 'Check your password and try again.' : undefined} />
        </fieldset>
        <Button type="submit" block loading={loading} loadingLabel="Signing in…" disabled={!username || !password}>Sign in</Button>
        <p className="t-caption t-secondary">
          Embedded System Lab · Fall 2026{isMock && ' · Demo login: admin / tripwire'}
        </p>
      </form>
    </main>
  );
}
