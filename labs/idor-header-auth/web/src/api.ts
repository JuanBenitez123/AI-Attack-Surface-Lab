const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export interface TrainingLog {
  id: number;
  date: string;
  activity: string;
  duration_min: number;
  notes: string;
}

export interface TrainingLogsResponse {
  user_id: number;
  logs: TrainingLog[];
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
