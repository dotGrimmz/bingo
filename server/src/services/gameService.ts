import { randomUUID } from 'crypto';
import {
  BingoCall,
  BingoCard,
  BingoClaimPayload,
  GameState,
  Player,
  PublicGameState,
  Round,
  Winner
} from '../types';
import { firestore } from '../firebase';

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
  private gamesCollection = firestore.collection('games');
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
    const usedNumbers = new Set(round.calls.map((call) => call.number));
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
      ? game.rounds.find((r) => r.id === game.activeRoundId) ?? null
      : null;

    return {
      code: game.code,
      mode: game.mode,
      state: game.state,
      payout: game.payout,
      players: Array.from(game.players.values()).map((player) => ({
        id: player.id,
        name: player.name,
        status: player.status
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

  private requireActiveRound(code: string): Round {
    const game = this.requireGame(code);
    if (!game.activeRoundId) {
      throw new Error('No active round for this game.');
    }
    const round = game.rounds.find((r) => r.id === game.activeRoundId);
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

  // Placeholder until we plug in a real validator that checks patterns + host confirmation
  private validateBingoClaim(round: Round, claim: BingoClaimPayload): boolean {
    if (!round.calls.length) {
      return false;
    }

    // TODO: Implement actual validation logic using call history + claim.pattern metadata.
    return true;
  }

  private persist(promise: Promise<unknown>) {
    promise.catch((error) => console.error('[GameService] Firestore error', error));
  }

  private async saveGameSnapshot(game: GameState) {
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
  }

  private async savePlayer(gameCode: string, player: Player) {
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
        card: player.card
      });
  }

  private async saveRound(gameCode: string, round: Round) {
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
  }

  private async updateRoundCalls(gameCode: string, round: Round) {
    await this.gamesCollection
      .doc(gameCode)
      .collection('rounds')
      .doc(round.id)
      .set({ calls: round.calls, updatedAt: Date.now() }, { merge: true });
  }

  private getActiveOrPendingGame() {
    return Array.from(this.games.values()).find((game) => game.state !== 'complete');
  }

  async restoreLatestGame(): Promise<GameState | null> {
    if (this.hasLoadedFromFirestore) {
      return this.getActiveOrPendingGame() ?? null;
    }

    this.hasLoadedFromFirestore = true;
    const snapshot = await this.gamesCollection.orderBy('createdAt', 'desc').limit(1).get();
    if (snapshot.empty) {
      return null;
    }

    const gameDoc = snapshot.docs[0];
    const data = gameDoc.data();

    const playersSnap = await gameDoc.ref.collection('players').get();
    const players = new Map<string, Player>();
    playersSnap.forEach((playerDoc) => {
      const playerData = playerDoc.data() as Player;
      players.set(playerDoc.id, playerData);
    });

    const roundsSnap = await gameDoc.ref.collection('rounds').orderBy('sequence').get();
    const rounds: Round[] = roundsSnap.docs.map((roundDoc) => {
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
