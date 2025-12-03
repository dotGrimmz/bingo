import { useEffect, useState } from 'react';
import type { PlayerCardPayload } from '../types/game';

const DEVICE_STORAGE_KEY = 'player-device-id';
const SESSION_STORAGE_KEY = 'player-session';

const generateDeviceId = () => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `device-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
};

export interface PersistentPlayerSession {
  playerName: string;
  gameCode: string;
  playerId: string;
  card: PlayerCardPayload | null;
}

export function usePersistentPlayer() {
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [session, setSession] = useState<PersistentPlayerSession | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const storedId = localStorage.getItem(DEVICE_STORAGE_KEY);
    if (storedId) {
      setDeviceId(storedId);
    } else {
      const newId = generateDeviceId();
      localStorage.setItem(DEVICE_STORAGE_KEY, newId);
      setDeviceId(newId);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const storedSession = localStorage.getItem(SESSION_STORAGE_KEY);
    if (storedSession) {
      try {
        setSession(JSON.parse(storedSession));
      } catch {
        localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    }
  }, []);

  const saveSession = (next: PersistentPlayerSession) => {
    setSession(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(next));
    }
  };

  const clearSession = () => {
    setSession(null);
    if (typeof window !== 'undefined') {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  };

  return { deviceId, session, saveSession, clearSession };
}
