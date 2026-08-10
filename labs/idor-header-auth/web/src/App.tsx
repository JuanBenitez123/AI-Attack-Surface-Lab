import { FormEvent, useEffect, useState } from 'react';
import { fetchTrainingLogs, login, TrainingLog } from './api';

const TOKEN_KEY = 'training_log_token';

export default function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [email, setEmail] = useState('jordan.cyclist@training.invalid');
  const [password, setPassword] = useState('training123');
  const [logs, setLogs] = useState<TrainingLog[]>([]);
  const [userId, setUserId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) {
      return;
    }

    setLoading(true);
    fetchTrainingLogs(token)
      .then((data) => {
        setLogs(data.logs);
        setUserId(data.user_id);
        setError(null);
      })
      .catch((err: Error) => {
        setError(err.message);
        localStorage.removeItem(TOKEN_KEY);
        setToken(null);
      })
      .finally(() => setLoading(false));
  }, [token]);

  async function handleLogin(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const newToken = await login(email, password);
      localStorage.setItem(TOKEN_KEY, newToken);
      setToken(newToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  function handleLogout() {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setLogs([]);
    setUserId(null);
  }

  if (!token) {
    return (
      <main className="page">
        <section className="card">
          <h1>Training Log</h1>
          <p className="subtitle">Sign in to view your training history.</p>
          <form onSubmit={handleLogin} className="form">
            <label>
              Email
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </label>
            {error && <p className="error">{error}</p>}
            <button type="submit" disabled={loading}>
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        </section>
      </main>
    );
  }

  return (
    <main className="page">
      <section className="card wide">
        <header className="header">
          <div>
            <h1>My Training Logs</h1>
            <p className="subtitle">User ID {userId ?? '…'}</p>
          </div>
          <button type="button" className="secondary" onClick={handleLogout}>
            Sign out
          </button>
        </header>

        {loading && <p className="subtitle">Loading…</p>}
        {error && <p className="error">{error}</p>}

        {!loading && logs.length === 0 && !error && (
          <p className="subtitle">No training logs yet.</p>
        )}

        {!loading && logs.length > 0 && (
          <table className="logs-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Activity</th>
                <th>Duration</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td>{log.date}</td>
                  <td>{log.activity}</td>
                  <td>{log.duration_min} min</td>
                  <td>{log.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
