import { useEffect, useState } from 'react';
import { api } from './api';
import { Dashboard } from './pages/Dashboard';
import { Login } from './pages/Login';

export function App() {
  const [user, setUser] = useState<string | null | undefined>(undefined); // undefined = checking session
  useEffect(() => { api.me().then((u) => setUser(u?.username ?? null)).catch(() => setUser(null)); }, []);
  if (user === undefined) return null;
  if (!user) return <Login onSignedIn={setUser} />;
  return <Dashboard username={user} onSignOut={async () => { await api.logout(); setUser(null); }} />;
}
