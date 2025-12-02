export interface PlayerCardPayload {
  id: string;
  numbers: (number | 'FREE')[][];
  marked: boolean[][];
}

export interface ClassicGameSummary {
  winnerName?: string;
  payout: number;
  playerWon: boolean;
}
