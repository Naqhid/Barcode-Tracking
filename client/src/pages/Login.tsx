import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { Field, notify } from '../components/ui';
import type { User } from '../types';

export default function Login({ onDone }: { onDone: (u: User) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api.post<{ token: string; user: User }>('/auth/login', { username, password });
      localStorage.setItem('token', r.token);
      onDone(r.user);
    } catch (err) {
      notify({ text: (err as Error).message, ok: false });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form className="panel w-full max-w-sm" onSubmit={submit}>
        <h2>Barcode Tracking · Sign in</h2>
        <Field label="Username">
          <input className="input" autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
        </Field>
        <Field label="Password">
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <button className="btn w-full" type="submit" disabled={busy || !username || !password}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}
