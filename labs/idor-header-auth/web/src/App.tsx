import { FormEvent, useEffect, useState } from 'react';
import {
  fetchLeaderboard,
  fetchTrainingLogs,
  LeaderboardEntry,
  login,
  TrainingLog,
} from './api';

const TOKEN_KEY = 'training_log_token';

type View = 'logs' | 'leaderboard';

export default function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [email, setEmail] = useState('jordan.cyclist@training.invalid');
  const [password, setPassword] = useState('training123');
  const [view, setView] = useState<View>('logs');
  const [logs, setLogs] = useState<TrainingLog[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) {
      return;
    }

    setLoading(true);
    setError(null);

    const load =
      view === 'logs'
        ? fetchTrainingLogs(token).then((data) => {
            setLogs(data.logs);
            setUserId(data.user_id);
          })
        : fetchLeaderboard(token).then((data) => {
            setEntries(data.entries);
          });

    load
      .catch((err: Error) => {
        setError(err.message);
        localStorage.removeItem(TOKEN_KEY);
        setToken(null);
      })
      .finally(() => setLoading(false));
  }, [token, view]);

  async function handleLogin(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const newToken = await login(email, password);
      localStorage.setItem(TOKEN_KEY, newToken);
      setToken(newToken);
      setView('logs');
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
    setEntries([]);
    setUserId(null);
    setView('logs');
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
            <h1>{view === 'logs' ? 'My Training Logs' : 'Weekly Leaderboard'}</h1>
            {view === 'logs' ? (
              <p className="subtitle">Athlete ID {userId ?? '…'}</p>
            ) : (
              <p className="subtitle">Total minutes trained in the last 7 days.</p>
            )}
          </div>
          <div className="header-actions">
            <nav className="tabs">
              <button
                type="button"
                className={view === 'logs' ? 'tab active' : 'tab'}
                onClick={() => setView('logs')}
              >
                My logs
              </button>
              <button
                type="button"
                className={view === 'leaderboard' ? 'tab active' : 'tab'}
                onClick={() => setView('leaderboard')}
              >
                Leaderboard
              </button>
            </nav>
            <button type="button" className="secondary" onClick={handleLogout}>
              Sign out
            </button>
          </div>
        </header>

        {loading && <p className="subtitle">Loading…</p>}
        {error && <p className="error">{error}</p>}

        {!loading && view === 'logs' && logs.length === 0 && !error && (
          <p className="subtitle">No training logs yet.</p>
        )}

        {!loading && view === 'logs' && logs.length > 0 && (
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
                  <td>{typeof log.date === 'string' ? log.date.slice(0, 10) : String(log.date)}</td>
                  <td>{log.activity}</td>
                  <td>{log.duration_min} min</td>
                  <td>{log.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {!loading && view === 'leaderboard' && entries.length === 0 && !error && (
          <p className="subtitle">No leaderboard entries yet.</p>
        )}

        {!loading && view === 'leaderboard' && entries.length > 0 && (
          <table className="logs-table">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Athlete</th>
                <th>Athlete ID</th>
                <th>Minutes</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.uid}>
                  <td>{entry.rank}</td>
                  <td>{entry.display_name}</td>
                  <td className="mono">{entry.uid}</td>
                  <td>{entry.total_minutes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
