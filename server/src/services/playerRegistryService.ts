import { randomUUID } from 'crypto';
import { firestore } from '../firebase.js';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase-admin/firestore';

interface PlayerProfile {
  id: string;
  name: string;
  totalWins: number;
  lastPlayed: number;
}

const normalize = (value: string) => value.trim().toLowerCase();

export class PlayerRegistryService {
  private players = new Map<string, PlayerProfile>();
  private lookup = new Map<string, string>();
  private collection = firestore ? firestore.collection('playerRegistry') : null;

  async initialize() {
    if (!this.collection) {
      return;
    }

    try {
      const snapshot = await this.collection.get();
      snapshot.forEach((doc: QueryDocumentSnapshot<DocumentData>) => {
        const data = doc.data() as PlayerProfile;
        this.storeProfile({
          id: doc.id,
          name: data.name,
          totalWins: data.totalWins ?? 0,
          lastPlayed: data.lastPlayed ?? Date.now()
        });
      });
      console.log('[playerRegistry] Loaded players', this.players.size);
    } catch (error) {
      console.warn('[playerRegistry] Failed to load players', error);
    }
  }

  list(): PlayerProfile[] {
    return Array.from(this.players.values()).sort((a, b) => b.totalWins - a.totalWins || a.name.localeCompare(b.name));
  }

  async addPlayer(name: string) {
    const clean = name.trim();
    if (!clean) {
      throw new Error('Name is required');
    }
    const normalized = normalize(clean);
    const existingId = this.lookup.get(normalized);
    if (existingId) {
      return this.players.get(existingId)!;
    }

    const profile: PlayerProfile = {
      id: randomUUID(),
      name: clean,
      totalWins: 0,
      lastPlayed: Date.now()
    };
    this.storeProfile(profile);
    await this.persistProfile(profile);
    return profile;
  }

  async recordWin(nameOrId: string): Promise<PlayerProfile> {
    const byId = this.players.get(nameOrId);
    if (byId) {
      byId.totalWins += 1;
      byId.lastPlayed = Date.now();
      await this.persistProfile(byId);
      return byId;
    }

    const normalized = normalize(nameOrId);
    const existingId = this.lookup.get(normalized);
    if (existingId) {
      return this.recordWin(existingId);
    }

    const profile = await this.addPlayer(nameOrId);
    profile.totalWins = 1;
    profile.lastPlayed = Date.now();
    await this.persistProfile(profile);
    return profile;
  }

  getWinsForName(name: string): number {
    if (!name.trim()) {
      return 0;
    }
    const normalized = normalize(name);
    const existingId = this.lookup.get(normalized);
    if (!existingId) {
      return 0;
    }
    return this.players.get(existingId)?.totalWins ?? 0;
  }

  private storeProfile(profile: PlayerProfile) {
    this.players.set(profile.id, profile);
    this.lookup.set(normalize(profile.name), profile.id);
  }

  private async persistProfile(profile: PlayerProfile) {
    if (!this.collection) {
      return;
    }
    try {
      await this.collection.doc(profile.id).set(profile, { merge: true });
    } catch (error) {
      console.warn('[playerRegistry] Failed to persist profile', error);
    }
  }
}

export const playerRegistryService = new PlayerRegistryService();
