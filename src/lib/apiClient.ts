const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "";

console.log("[API] Base URL", API_BASE_URL);
async function request<T>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<T> {
  console.log("[API] Request", {
    url: input.toString(),
    method: init?.method ?? "GET",
    body: init?.body
  });
  const res = await fetch(input, init);
  console.log("[API] Response", { url: res.url, status: res.status });
  if (!res.ok) {
    const message = await res.text();
    throw new Error(message || `Request failed with status ${res.status}`);
  }
  if (res.status === 204) {
    return {} as T;
  }
  return res.json() as Promise<T>;
}

function postJson<T>(path: string, body?: unknown, options?: RequestInit) {
  return request<T>(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
    body: JSON.stringify(body ?? {}),
    ...options,
  });
}

export interface PublicPlayer {
  id: string;
  name: string;
  status: "connected" | "disconnected";
  totalWins: number;
  readiness: {
    bestLineCompletion: number;
    hotLines: number;
    completedLines: number;
  };
}

export interface WinnerSummary {
  playerId: string;
  placement: 1 | 2 | 3;
}

export interface PlayerRegistryProfile {
  id: string;
  name: string;
  totalWins: number;
  lastPlayed: number;
}

export interface GameStateResponse {
  code: string;
  mode: "classic";
  state: "idle" | "active" | "complete";
  payout: number;
  players: PublicPlayer[];
  round: {
    id: string;
    status: "pending" | "active" | "complete";
    calls: BingoCallResponse[];
    winners: WinnerSummary[];
  } | null;
}

export interface CreateGameResponse {
  code: string;
}

export interface BingoCallResponse {
  letter: "B" | "I" | "N" | "G" | "O";
  number: number;
  timestamp: number;
}

export function getGameState(code: string = 'ACTIVE') {
  const target = code.toUpperCase() === 'ACTIVE' ? 'live' : code.toUpperCase();
  return request<GameStateResponse>(`${API_BASE_URL}/games/${target}`);
}

export function createGame() {
  return postJson<CreateGameResponse>(`${API_BASE_URL}/games`);
}

export function startRound(code: string) {
  return postJson(`${API_BASE_URL}/games/${code}/start`);
}

export function callNextNumber(code: string) {
  return postJson<BingoCallResponse>(`${API_BASE_URL}/games/${code}/call`);
}

export function finishRound(code: string) {
  return postJson(`${API_BASE_URL}/games/${code}/end`);
}

export function updateGamePayout(code: string, amount: number) {
  return postJson<{ payout: number }>(`${API_BASE_URL}/games/${code}/payout`, { amount });
}

export function getRegistryPlayers() {
  return request<PlayerRegistryProfile[]>(`${API_BASE_URL}/players`);
}

export function createRegistryPlayer(name: string) {
  return postJson<PlayerRegistryProfile>(`${API_BASE_URL}/players`, { name });
}
