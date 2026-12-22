import type { SavedSession } from '../types/squat';

const STORAGE_KEY = 'formrig_sessions_v1';

export function loadSavedSessions(): SavedSession[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as SavedSession[];
  } catch {
    return [];
  }
}

export function saveSessions(sessions: SavedSession[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions.slice(0, 50)));
  } catch {
    // Storage quota or privacy mode fallback — ignore silently.
  }
}

export function deleteSavedSession(id: string): SavedSession[] {
  const next = loadSavedSessions().filter((s) => s.id !== id);
  saveSessions(next);
  return next;
}
