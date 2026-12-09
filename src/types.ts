export const PALETTE = [
  { id: 'azure', label: 'Azure', hex: '#4c8dff' },
  { id: 'gold', label: 'Gold', hex: '#e2b657' },
  { id: 'crimson', label: 'Crimson', hex: '#ef5d4c' },
  { id: 'violet', label: 'Violet', hex: '#b08cff' },
  { id: 'emerald', label: 'Emerald', hex: '#3dbe8b' },
  { id: 'rose', label: 'Rose', hex: '#f472b6' },
] as const;

export type ColorId = (typeof PALETTE)[number]['id'];

export type ModeId = 'duel' | 'skirmish' | 'war' | 'magma';

export type ScoreReason = 'conquer' | 'hold' | 'adjust' | 'other' | 'draw';

export type EventReason = ScoreReason | 'pass';

export type GameStatus = 'playing' | 'won' | 'abandoned';

export interface Player {
  id: string;
  name: string;
  legend: string;
  color: ColorId;
  teamId: string | null;
}

export interface Team {
  id: string;
  name: string;
  playerIds: string[];
}

export interface GameEvent {
  id: string;
  t: number;
  turn: number;
  playerId: string;
  entityId: string;
  kind: 'score' | 'pass';
  delta: number;
  reason: EventReason;
  scoreAfter: number;
}

export interface Snapshot {
  scores: Record<string, number>;
  turn: number;
  activeIndex: number;
  events: GameEvent[];
  status: GameStatus;
  winnerId: string | null;
}

export interface GameState {
  id: string;
  createdAt: number;
  updatedAt: number;
  mode: ModeId;
  target: number;
  battlefields: number;
  bestOf: 1 | 3;
  seriesId: string;
  players: Player[];
  teams: Team[];
  scores: Record<string, number>;
  turn: number;
  activeIndex: number;
  turnOrder: string[];
  nearPlayerId: string;
  flip: boolean;
  events: GameEvent[];
  status: GameStatus;
  winnerId: string | null;
  undo: Snapshot[];
  redo: Snapshot[];
}

export interface SeriesGame {
  gameId: string;
  seatKey: string;
  winnerName: string;
  playerNames: string[];
  at: number;
}

export interface Series {
  id: string;
  mode: ModeId;
  bestOf: 1 | 3;
  targetWins: number;
  createdAt: number;
  games: SeriesGame[];
  status: 'active' | 'complete';
  winnerName: string | null;
  winnerNames: string[];
}

export interface Settings {
  haptics: boolean;
  promptHolds: boolean;
  flipDuel: boolean;
  wakeLock: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  haptics: true,
  promptHolds: true,
  flipDuel: true,
  wakeLock: true,
};

export interface SeatDraft {
  name: string;
  legend: string;
  color: ColorId;
}

export interface SetupDraft {
  mode: ModeId;
  target: number;
  battlefields: number;
  bestOf: 1 | 3;
  firstIndex: number;
  flip: boolean;
  teamNames: [string, string];
  players: SeatDraft[];
}

export interface NewGameInput {
  mode: ModeId;
  target: number;
  battlefields: number;
  bestOf: 1 | 3;
  players: SeatDraft[];
  teamNames: [string, string] | null;
  firstPlayerIndex: number;
  flip: boolean;
  seriesId?: string;
  now?: number;
}

export function isColorId(value: unknown): value is ColorId {
  return typeof value === 'string' && PALETTE.some((entry) => entry.id === value);
}

export function colorHex(id: ColorId): string {
  return PALETTE.find((entry) => entry.id === id)?.hex ?? PALETTE[0].hex;
}
