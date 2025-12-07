import { randomUUID } from 'crypto';
import {
  BingoCall,
  BingoCard,
  BingoClaimPayload,
  GameState,
  Player,
  PlayerReadinessSnapshot,
  PublicGameState,
  Round,
  Winner
} from '../types.js';
import { firestore } from '../firebase.js';
import { playerRegistryService } from './playerRegistryService.js';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase-admin/firestore';

const LETTER_BUCKETS = [
  { letter: 'B' as const, min: 1, max: 15 },
  { letter: 'I' as const, min: 16, max: 30 },
  { letter: 'N' as const, min: 31, max: 45 },
  { letter: 'G' as const, min: 46, max: 60 },
  { letter: 'O' as const, min: 61, max: 75 }
];

const GAME_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export class GameService {
  private games = new Map<string, GameState>();
  private gamesCollection = firestore ? firestore.collection('games') : null;
  private firestoreDisabled = !this.gamesCollection;
  private hasLoadedFromFirestore = false;

  async createGame(hostSocketId?: string): Promise<GameState> {
    await this.restoreLatestGame();
    const existing = this.getActiveOrPendingGame();
    if (existing) {
      if (hostSocketId) {
        existing.hostSocketId = hostSocketId;
        this.persist(this.saveGameSnapshot(existing));
      }
      return existing;
    }

    const code = this.generateGameCode().toUpperCase();
    const game: GameState = {
      code,
      createdAt: Date.now(),
      mode: 'classic',
      state: 'idle',
      payout: 0,
      hostSocketId,
      players: new Map(),
      rounds: []
    };

    this.games.clear();
    this.games.set(code, game);
    await this.saveGameSnapshot(game);
    return game;
  }

  getGame(code: string): GameState | undefined {
    return this.games.get(code.toUpperCase());
  }

  joinGame(code: string, playerName: string): Player {
    const game = this.requireGame(code);
    const player: Player = {
      id: randomUUID(),
      name: playerName,
      connectedAt: Date.now(),
      status: 'connected',
      card: this.generateBingoCard(),
      hasSubmittedBingo: false
    };

    game.players.set(player.id, player);
    this.persist(this.savePlayer(game.code, player));
    return player;
  }

  startRound(code: string): Round {
    const game = this.requireGame(code);
    const round: Round = {
      id: randomUUID(),
      sequence: game.rounds.length + 1,
      calls: [],
      winners: [],
      startedAt: Date.now(),
      endedAt: null,
      status: 'active'
    };

    game.rounds.push(round);
    game.activeRoundId = round.id;
    game.state = 'active';
    this.persist(this.saveRound(game.code, round));
    this.persist(this.saveGameSnapshot(game));
    return round;
  }

  callNextNumber(code: string): BingoCall {
    this.requireGame(code);
    const round = this.requireActiveRound(code);
    const usedNumbers = new Set<number>(round.calls.map((call: BingoCall) => call.number));
    const availableNumbers = LETTER_BUCKETS.flatMap(({ min, max }) =>
      Array.from({ length: max - min + 1 }, (_, idx) => min + idx)
    ).filter((num) => !usedNumbers.has(num));

    if (!availableNumbers.length) {
      throw new Error('All numbers have been called this round.');
    }

    const number = availableNumbers[Math.floor(Math.random() * availableNumbers.length)];
    const bucket = LETTER_BUCKETS.find(({ min, max }) => number >= min && number <= max)!;

    const call: BingoCall = {
      letter: bucket.letter,
      number,
      timestamp: Date.now()
    };

    round.calls.unshift(call);
    this.persist(this.updateRoundCalls(code, round));
    return call;
  }

  submitBingo(code: string, claim: BingoClaimPayload): Winner | null {
    const game = this.requireGame(code);
    const round = this.requireActiveRound(code);
    const player = this.requirePlayer(code, claim.playerId);

    if (player.hasSubmittedBingo) {
      throw new Error('Player already submitted a bingo this round.');
    }

    const isValid = this.validateBingoClaim(round, claim);
    if (!isValid) {
      return null;
    }

    player.hasSubmittedBingo = true;

    const placement = (round.winners.length + 1) as Winner['placement'];
    const winner: Winner = {
      playerId: player.id,
      placement: placement > 3 ? 3 : placement,
      confirmed: false
    };

    round.winners.push(winner);
    this.persist(this.savePlayer(game.code, player));
    this.persist(this.saveRound(game.code, round));
    playerRegistryService.recordWin(player.name).catch((error: unknown) => {
      console.warn('[GameService] Failed to record win in registry', error);
    });
    return winner;
  }

  finishRound(code: string): Round {
    const round = this.requireActiveRound(code);
    round.endedAt = Date.now();
    round.status = 'complete';
    const game = this.requireGame(code);
    game.activeRoundId = undefined;
    game.state = 'complete';
    this.persist(this.saveRound(game.code, round));
    this.persist(this.saveGameSnapshot(game));
    return round;
  }

  getPublicState(code: string): PublicGameState {
    const game = this.requireGame(code);
    const round = game.activeRoundId
      ? game.rounds.find((r: Round) => r.id === game.activeRoundId) ?? null
      : null;
    const calledNumbers = round
      ? new Set<number>((round.calls ?? []).map((call: BingoCall) => call.number))
      : null;

    return {
      code: game.code,
      mode: game.mode,
      state: game.state,
      payout: game.payout,
      players: Array.from<Player>(game.players.values()).map((player) => ({
        id: player.id,
        name: player.name,
        status: player.status,
        totalWins: playerRegistryService.getWinsForName(player.name),
        readiness: this.calculatePlayerReadiness(player, calledNumbers)
      })),
      round: round ?? null
    };
  }

  private requireGame(code: string): GameState {
    const game = this.getGame(code);
    if (!game) {
      throw new Error(`Game ${code} not found`);
    }
    return game;
  }

  private calculatePlayerReadiness(player: Player, calledNumbers: Set<number> | null): PlayerReadinessSnapshot {
    const base: PlayerReadinessSnapshot = {
      bestLineCompletion: 0,
      hotLines: 0,
      completedLines: 0
    };
    if (!player.card || !calledNumbers || calledNumbers.size === 0) {
      return base;
    }
    const numbers = player.card.numbers;
    if (!Array.isArray(numbers) || numbers.length === 0) {
      return base;
    }

    const sequences: (number | 'FREE')[][] = [];
    const size = numbers.length;
    for (let row = 0; row < size; row++) {
      sequences.push(numbers[row]);
    }
    for (let col = 0; col < numbers[0].length; col++) {
      sequences.push(numbers.map((row) => row[col]));
    }
    const diagonalA: (number | 'FREE')[] = [];
    const diagonalB: (number | 'FREE')[] = [];
    for (let index = 0; index < size; index++) {
      diagonalA.push(numbers[index][index]);
      diagonalB.push(numbers[index][size - 1 - index]);
    }
    sequences.push(diagonalA, diagonalB);

    let bestLineCompletion = 0;
    let hotLines = 0;
    let completedLines = 0;

    const isMarked = (value: number | 'FREE') => value === 'FREE' || calledNumbers.has(value as number);

    for (const line of sequences) {
      const totalCells = line.length || 1;
      const matches = line.reduce<number>((acc, value) => acc + (isMarked(value) ? 1 : 0), 0);
      const completion = matches / totalCells;
      bestLineCompletion = Math.max(bestLineCompletion, completion);
      const missing = totalCells - matches;
      if (missing === 0) {
        completedLines += 1;
      } else if (missing === 1) {
        hotLines += 1;
      }
    }

    return {
      bestLineCompletion: Math.min(1, Number(bestLineCompletion.toFixed(3))),
      hotLines,
      completedLines
    };
  }

  private requireActiveRound(code: string): Round {
    const game = this.requireGame(code);
    if (!game.activeRoundId) {
      throw new Error('No active round for this game.');
    }
    const round = game.rounds.find((r: Round) => r.id === game.activeRoundId);
    if (!round) {
      throw new Error('Active round is missing.');
    }
    if (round.status !== 'active') {
      throw new Error('Round is not active.');
    }
    return round;
  }

  private requirePlayer(code: string, playerId: string): Player {
    const game = this.requireGame(code);
    const player = game.players.get(playerId);
    if (!player) {
      throw new Error('Player not found.');
    }
    return player;
  }

  private generateGameCode(): string {
    let code = '';
    do {
      code = Array.from({ length: 6 })
        .map(() => GAME_CODE_ALPHABET[Math.floor(Math.random() * GAME_CODE_ALPHABET.length)])
        .join('');
    } while (this.games.has(code));

    return code;
  }

  private generateBingoCard(): BingoCard {
    const numbers: (number | 'FREE')[][] = Array.from({ length: 5 }, () => Array(5).fill(0));
    LETTER_BUCKETS.forEach(({ letter, min, max }, col) => {
      const columnNumbers: number[] = [];
      while (columnNumbers.length < 5) {
        const value = Math.floor(Math.random() * (max - min + 1)) + min;
        if (!columnNumbers.includes(value)) {
          columnNumbers.push(value);
        }
      }

      for (let row = 0; row < 5; row++) {
        numbers[row][col] = row === 2 && col === 2 ? 'FREE' : columnNumbers[row];
      }
    });

    const marked = numbers.map((row, rowIndex) =>
      row.map((_, colIndex) => rowIndex === 2 && colIndex === 2)
    );

    return {
      id: randomUUID(),
      numbers,
      marked
    };
  }

  private serializeCard(card: BingoCard | null | undefined) {
    if (!card) {
      return null;
    }
    const serializeMatrix = <T>(matrix: T[][]) =>
      matrix.reduce<Record<string, T[]>>((acc, row, index) => {
        acc[index] = row.map((value) => value);
        return acc;
      }, {});
    return {
      id: card.id,
      numbers: serializeMatrix(card.numbers),
      marked: serializeMatrix(card.marked)
    };
  }

  private deserializeCard(raw: unknown): BingoCard | null {
    if (!raw || typeof raw !== 'object') {
      return null;
    }
    const candidate = raw as {
      id?: string;
      numbers?: Record<string, unknown>;
      marked?: Record<string, unknown>;
    };
    const parseMatrix = <T>(source?: Record<string, unknown>): T[][] | null => {
      if (!source) {
        return null;
      }
      return Object.keys(source)
        .sort((a, b) => Number(a) - Number(b))
        .map((key) => {
          const row = source[key];
          return Array.isArray(row) ? [...(row as T[])] : [];
        });
    };
    const numbers = parseMatrix<(number | 'FREE')>(candidate.numbers);
    const marked = parseMatrix<boolean>(candidate.marked);
    if (!candidate.id || !numbers || !marked) {
      return null;
    }
    return {
      id: candidate.id,
      numbers,
      marked
    };
  }

  // Placeholder until we plug in a real validator that checks patterns + host confirmation
  private validateBingoClaim(round: Round, claim: BingoClaimPayload): boolean {
    if (!round.calls.length) {
      return false;
    }

    // TODO: Implement actual validation logic using call history + claim.pattern metadata.
    return true;
  }

  private persist(promise?: Promise<unknown>) {
    if (!promise) return;
    promise.catch((error) => {
      console.error('[GameService] Firestore error', error);
      if (this.isAuthError(error)) {
        this.disableFirestore();
      }
    });
  }

  private async saveGameSnapshot(game: GameState) {
    if (!this.gamesCollection || this.firestoreDisabled) {
      return;
    }
    try {
      await this.gamesCollection.doc(game.code).set(
        {
          code: game.code,
          createdAt: game.createdAt,
          mode: game.mode,
          hostSocketId: game.hostSocketId ?? null,
          state: game.state,
          payout: game.payout,
          activeRoundId: game.activeRoundId ?? null,
          updatedAt: Date.now()
        },
        { merge: true }
      );
    } catch (error) {
      console.warn('[GameService] Unable to save game snapshot:', error);
      if (this.isAuthError(error)) {
        this.disableFirestore();
      }
    }
  }

  private async savePlayer(gameCode: string, player: Player) {
    if (!this.gamesCollection || this.firestoreDisabled) {
      return;
    }
    try {
      await this.gamesCollection
        .doc(gameCode)
        .collection('players')
        .doc(player.id)
        .set({
          id: player.id,
          name: player.name,
          connectedAt: player.connectedAt,
          status: player.status,
          hasSubmittedBingo: player.hasSubmittedBingo,
          card: this.serializeCard(player.card)
        });
    } catch (error) {
      console.warn('[GameService] Unable to save player:', error);
      if (this.isAuthError(error)) {
        this.disableFirestore();
      }
    }
  }

  private async saveRound(gameCode: string, round: Round) {
    if (!this.gamesCollection || this.firestoreDisabled) {
      return;
    }
    try {
      await this.gamesCollection
        .doc(gameCode)
        .collection('rounds')
        .doc(round.id)
        .set(
          {
            id: round.id,
            sequence: round.sequence,
            startedAt: round.startedAt,
            endedAt: round.endedAt ?? null,
            status: round.status,
            calls: round.calls,
            winners: round.winners
          },
          { merge: true }
        );
    } catch (error) {
      console.warn('[GameService] Unable to save round:', error);
      if (this.isAuthError(error)) {
        this.disableFirestore();
      }
    }
  }

  private async updateRoundCalls(gameCode: string, round: Round) {
    if (!this.gamesCollection || this.firestoreDisabled) {
      return;
    }
    try {
      await this.gamesCollection
        .doc(gameCode)
        .collection('rounds')
        .doc(round.id)
        .set({ calls: round.calls, updatedAt: Date.now() }, { merge: true });
    } catch (error) {
      console.warn('[GameService] Unable to update round calls:', error);
      if (this.isAuthError(error)) {
        this.disableFirestore();
      }
    }
  }

  private isAuthError(error: unknown) {
    if (!error) return false;
    const code = (error as { code?: number | string }).code;
    const message = (error as Error).message ?? '';
    return code === 16 || code === 'UNAUTHENTICATED' || message.includes('UNAUTHENTICATED');
  }

  private disableFirestore() {
    if (this.firestoreDisabled) {
      return;
    }
    console.warn('[GameService] Disabling Firestore persistence after authentication errors.');
    this.firestoreDisabled = true;
    this.gamesCollection = null;
  }

  private getActiveOrPendingGame() {
    return Array.from(this.games.values()).find((game) => game.state !== 'complete');
  }

  async restoreLatestGame(): Promise<GameState | null> {
    if (this.hasLoadedFromFirestore || !this.gamesCollection || this.firestoreDisabled) {
      this.hasLoadedFromFirestore = true;
      return this.getActiveOrPendingGame() ?? null;
    }

    try {
      const snapshot = await this.gamesCollection.orderBy('createdAt', 'desc').limit(1).get();
      this.hasLoadedFromFirestore = true;
      if (snapshot.empty) {
        return null;
      }

      const gameDoc = snapshot.docs[0];
      const data = gameDoc.data();

    const playersSnap = await gameDoc.ref.collection('players').get();
    const players = new Map<string, Player>();
    playersSnap.forEach((playerDoc: QueryDocumentSnapshot<DocumentData>) => {
      const playerData = playerDoc.data() as Record<string, unknown>;
      players.set(playerDoc.id, {
        id: String(playerData.id ?? playerDoc.id),
        name: String(playerData.name ?? 'Player'),
        connectedAt: Number(playerData.connectedAt ?? Date.now()),
        status: (playerData.status as Player['status']) ?? 'disconnected',
        hasSubmittedBingo: Boolean(playerData.hasSubmittedBingo),
        card: this.deserializeCard(playerData.card) ?? this.generateBingoCard()
      });
    });

      const roundsSnap = await gameDoc.ref.collection('rounds').orderBy('sequence').get();
      const rounds: Round[] = roundsSnap.docs.map((roundDoc: QueryDocumentSnapshot<DocumentData>) => {
        const roundData = roundDoc.data() as Round;
        return {
          ...roundData,
          calls: roundData.calls ?? [],
          winners: roundData.winners ?? []
        };
      });

      const restoredCode = (data.code as string).toUpperCase();
      const restored: GameState = {
        code: restoredCode,
        createdAt: data.createdAt,
        mode: data.mode ?? 'classic',
        state: data.state ?? 'idle',
        payout: data.payout ?? 0,
        hostSocketId: data.hostSocketId ?? undefined,
        players,
        rounds,
        activeRoundId: data.activeRoundId ?? undefined
      };

      this.games.clear();
      this.games.set(restored.code, restored);
      return restored;
    } catch (error) {
      this.hasLoadedFromFirestore = true;
      console.warn('[GameService] Falling back to in-memory storage. Firestore restore failed:', error);
      if (this.isAuthError(error)) {
        this.disableFirestore();
      }
      return this.getActiveOrPendingGame() ?? null;
    }
  }
  setPayout(code: string, amount: number): GameState {
    const game = this.requireGame(code);
    if (game.state === 'active') {
      throw new Error('Cannot update payout once round has started');
    }
    game.payout = amount;
    this.persist(this.saveGameSnapshot(game));
    return game;
  }
}

export const gameService = new GameService();
