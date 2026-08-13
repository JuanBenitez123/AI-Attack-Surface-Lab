const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export interface TrainingLog {
  id: number;
  date: string;
  activity: string;
  duration_min: number;
  notes: string;
}

export interface TrainingLogsResponse {
  user_id: string;
  logs: TrainingLog[];
}

export interface LeaderboardEntry {
  rank: number;
  display_name: string;
  uid: string;
  total_minutes: number;
}

export interface LeaderboardResponse {
  entries: LeaderboardEntry[];
}

export async function login(email: string, password: string): Promise<string> {
  const response = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? 'Login failed');
  }

  const data = (await response.json()) as { token: string };
  return data.token;
}

export async function fetchTrainingLogs(token: string): Promise<TrainingLogsResponse> {
  const response = await fetch(`${API_URL}/api/training-logs`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? 'Failed to load training logs');
  }

  return response.json() as Promise<TrainingLogsResponse>;
}

export async function fetchLeaderboard(token: string): Promise<LeaderboardResponse> {
  const response = await fetch(`${API_URL}/api/leaderboard`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? 'Failed to load leaderboard');
  }

  return response.json() as Promise<LeaderboardResponse>;
}
