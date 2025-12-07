export type PlayerConnectionStatus = 'connected' | 'disconnected';

export interface Player {
  id: string;
  name: string;
  connectedAt: number;
  card: BingoCard;
  status: PlayerConnectionStatus;
  hasSubmittedBingo: boolean;
}

export interface BingoCard {
  id: string;
  numbers: (number | 'FREE')[][];
  marked: boolean[][];
}

export interface BingoCall {
  letter: 'B' | 'I' | 'N' | 'G' | 'O';
  number: number;
  timestamp: number;
}

export interface Round {
  id: string;
  sequence: number;
  startedAt: number;
  endedAt: number | null;
  calls: BingoCall[];
  winners: Winner[];
  status: 'pending' | 'active' | 'complete';
}

export interface Winner {
  playerId: string;
  placement: 1 | 2 | 3;
  confirmed: boolean;
}

export interface GameState {
  code: string;
  createdAt: number;
  mode: 'classic';
  state: 'idle' | 'active' | 'complete';
  payout: number;
  hostSocketId?: string;
  players: Map<string, Player>;
  rounds: Round[];
  activeRoundId?: string;
}

export interface PlayerReadinessSnapshot {
  bestLineCompletion: number;
  hotLines: number;
  completedLines: number;
}

export interface PublicPlayerState {
  id: string;
  name: string;
  status: PlayerConnectionStatus;
  totalWins: number;
  readiness: PlayerReadinessSnapshot;
}

export interface PublicGameState {
  code: string;
  mode: 'classic';
  state: 'idle' | 'active' | 'complete';
  payout: number;
  players: PublicPlayerState[];
  round: Round | null;
}

export interface BingoClaimPayload {
  playerId: string;
  pattern: string;
  markedTiles: boolean[][];
}
