import { PRESETS } from './presets.ts';
import type {
  ColorId,
  EventReason,
  GameEvent,
  GameState,
  GameStatus,
  NewGameInput,
  Player,
  ScoreReason,
  Snapshot,
  Team,
} from './types.ts';
import { isColorId } from './types.ts';

const UNDO_LIMIT = 80;

export interface PanelMember {
  id: string;
  name: string;
  legend: string;
  color: ColorId;
  active: boolean;
}

export interface PanelModel {
  playerId: string;
  entityId: string;
  title: string;
  members: PanelMember[];
  score: number;
  color: ColorId;
  active: boolean;
  flipped: boolean;
  scored: number;
}

export interface WinnerInfo {
  entityId: string;
  seatKey: string;
  name: string;
  playerNames: string[];
  legends: string[];
}

export interface ScoreSide {
  name: string;
  score: number;
  winner: boolean;
}

function uid(): string {
  return crypto.randomUUID();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function snapshot(state: GameState): Snapshot {
  return {
    scores: { ...state.scores },
    turn: state.turn,
    activeIndex: state.activeIndex,
    events: state.events.map((event) => ({ ...event })),
    status: state.status,
    winnerId: state.winnerId,
  };
}

export function judge(state: {
  scores: Record<string, number>;
  target: number;
  players: { id: string }[];
  teams: { id: string }[];
}): string | null {
  const ids = state.teams.length > 0 ? state.teams.map((team) => team.id) : state.players.map((player) => player.id);
  let best = -Infinity;
  const leaders: string[] = [];
  for (const id of ids) {
    const score = state.scores[id] ?? 0;
    if (score > best) {
      best = score;
      leaders.length = 0;
      leaders.push(id);
    } else if (score === best) {
      leaders.push(id);
    }
  }
  if (best >= state.target && leaders.length === 1) return leaders[0] ?? null;
  return null;
}

function commit(state: GameState, patch: Partial<Omit<GameState, 'undo' | 'redo' | 'id'>>, now: number): GameState {
  const next: GameState = {
    ...state,
    ...patch,
    updatedAt: now,
    undo: [...state.undo, snapshot(state)].slice(-UNDO_LIMIT),
    redo: [],
  };
  if (next.status !== 'abandoned') {
    const winnerId = judge(next);
    if (winnerId) {
      next.status = 'won';
      next.winnerId = winnerId;
    }
  }
  return next;
}

export function playerById(state: GameState, playerId: string): Player | undefined {
  return state.players.find((player) => player.id === playerId);
}

export function entityOf(state: GameState, playerId: string): string {
  const player = playerById(state, playerId);
  if (!player) return playerId;
  return player.teamId ?? player.id;
}

export function activePlayer(state: GameState): Player {
  const id = state.turnOrder[state.activeIndex] ?? state.turnOrder[0];
  return state.players.find((player) => player.id === id) ?? state.players[0]!;
}

export function scoreOf(state: GameState, playerId: string): number {
  return state.scores[entityOf(state, playerId)] ?? 0;
}

function buildTurnOrder(players: Player[], firstIndex: number, teams: Team[]): string[] {
  const first = players[firstIndex];
  if (!first) return players.map((player) => player.id);
  if (teams.length === 0) {
    return [...players.slice(firstIndex), ...players.slice(0, firstIndex)].map((player) => player.id);
  }
  const teammate = players.find((player) => player.teamId === first.teamId && player.id !== first.id);
  const opponents = players.filter((player) => player.teamId !== first.teamId);
  const order = [first.id, opponents[0]?.id, teammate?.id, opponents[1]?.id].filter((id): id is string => Boolean(id));
  return order.length === players.length ? order : players.map((player) => player.id);
}

export function createGame(input: NewGameInput): GameState {
  const preset = PRESETS[input.mode];
  const now = input.now ?? Date.now();
  if (input.players.length !== preset.players) {
    throw new Error(`${preset.official} needs ${preset.players} players.`);
  }
  const players: Player[] = input.players.map((seat, index) => ({
    id: uid(),
    name: seat.name.trim() || `Player ${index + 1}`,
    legend: seat.legend.trim(),
    color: isColorId(seat.color) ? seat.color : (['azure', 'gold', 'crimson', 'violet'] as const)[index] ?? 'azure',
    teamId: null,
  }));
  const teams: Team[] = [];
  if (preset.teams) {
    const teamA: Team = {
      id: uid(),
      name: input.teamNames?.[0]?.trim() || 'Team A',
      playerIds: [],
    };
    const teamB: Team = {
      id: uid(),
      name: input.teamNames?.[1]?.trim() || 'Team B',
      playerIds: [],
    };
    players[0]!.teamId = teamA.id;
    players[1]!.teamId = teamA.id;
    players[2]!.teamId = teamB.id;
    players[3]!.teamId = teamB.id;
    teamA.playerIds = [players[0]!.id, players[1]!.id];
    teamB.playerIds = [players[2]!.id, players[3]!.id];
    teams.push(teamA, teamB);
  }
  const firstIndex = clamp(input.firstPlayerIndex, 0, players.length - 1);
  const scores: Record<string, number> = {};
  if (teams.length > 0) {
    for (const team of teams) scores[team.id] = 0;
  } else {
    for (const player of players) scores[player.id] = 0;
  }
  return {
    id: uid(),
    createdAt: now,
    updatedAt: now,
    mode: input.mode,
    target: clamp(Math.round(input.target), 1, 30),
    battlefields: clamp(Math.round(input.battlefields), 1, 6),
    bestOf: input.bestOf === 3 ? 3 : 1,
    seriesId: input.seriesId ?? uid(),
    players,
    teams,
    scores,
    turn: 1,
    activeIndex: 0,
    turnOrder: buildTurnOrder(players, firstIndex, teams),
    nearPlayerId: players[0]!.id,
    flip: input.mode === 'duel' && input.flip,
    events: [],
    status: 'playing',
    winnerId: null,
    undo: [],
    redo: [],
  };
}

export function conquerWouldPrompt(state: GameState, playerId: string): boolean {
  if (state.status !== 'playing') return false;
  if (!playerById(state, playerId)) return false;
  return scoreOf(state, playerId) >= state.target - 1;
}

export function scoredThisTurn(state: GameState, playerId: string): number {
  return state.events.filter(
    (event) =>
      event.kind === 'score' &&
      event.turn === state.turn &&
      event.playerId === playerId &&
      (event.reason === 'conquer' || event.reason === 'hold' || event.reason === 'draw'),
  ).length;
}

function pushScore(
  state: GameState,
  playerId: string,
  delta: number,
  reason: EventReason,
  kind: GameEvent['kind'],
  now: number,
): GameState {
  const player = playerById(state, playerId);
  if (!player || state.status !== 'playing') return state;
  const entityId = entityOf(state, playerId);
  const current = state.scores[entityId] ?? 0;
  const scoreAfter = Math.max(0, current + delta);
  if (kind === 'score' && delta !== 0 && scoreAfter === current) return state;
  const event: GameEvent = {
    id: uid(),
    t: now,
    turn: state.turn,
    playerId,
    entityId,
    kind,
    delta: scoreAfter - current,
    reason,
    scoreAfter,
  };
  return commit(
    state,
    {
      scores: { ...state.scores, [entityId]: scoreAfter },
      events: [...state.events, event],
    },
    now,
  );
}

export function applyScore(
  state: GameState,
  playerId: string,
  delta: number,
  reason: ScoreReason,
  now = Date.now(),
): GameState {
  if (!Number.isInteger(delta) || delta === 0 || reason === 'draw') return state;
  return pushScore(state, playerId, delta, reason, 'score', now);
}

export function applyDraw(state: GameState, playerId: string, now = Date.now()): GameState {
  return pushScore(state, playerId, 0, 'draw', 'score', now);
}

export function applyHolds(state: GameState, playerId: string, count: number, now = Date.now()): GameState {
  const total = clamp(Math.round(count), 0, 6);
  let next = state;
  for (let i = 0; i < total; i += 1) {
    const updated = applyScore(next, playerId, 1, 'hold', now + i);
    next = updated;
    if (next.status === 'won') break;
  }
  return next;
}

export function endTurn(state: GameState, now = Date.now()): GameState {
  if (state.status !== 'playing') return state;
  const current = activePlayer(state);
  const entityId = entityOf(state, current.id);
  const event: GameEvent = {
    id: uid(),
    t: now,
    turn: state.turn,
    playerId: current.id,
    entityId,
    kind: 'pass',
    delta: 0,
    reason: 'pass',
    scoreAfter: state.scores[entityId] ?? 0,
  };
  return commit(
    state,
    {
      events: [...state.events, event],
      activeIndex: (state.activeIndex + 1) % state.turnOrder.length,
      turn: state.turn + 1,
    },
    now,
  );
}

export function undo(state: GameState, now = Date.now()): GameState {
  const previous = state.undo[state.undo.length - 1];
  if (!previous) return state;
  return {
    ...state,
    scores: { ...previous.scores },
    turn: previous.turn,
    activeIndex: previous.activeIndex,
    events: previous.events.map((event) => ({ ...event })),
    status: previous.status,
    winnerId: previous.winnerId,
    undo: state.undo.slice(0, -1),
    redo: [...state.redo, snapshot(state)].slice(-UNDO_LIMIT),
    updatedAt: now,
  };
}

export function redo(state: GameState, now = Date.now()): GameState {
  const nextSnap = state.redo[state.redo.length - 1];
  if (!nextSnap) return state;
  return {
    ...state,
    scores: { ...nextSnap.scores },
    turn: nextSnap.turn,
    activeIndex: nextSnap.activeIndex,
    events: nextSnap.events.map((event) => ({ ...event })),
    status: nextSnap.status,
    winnerId: nextSnap.winnerId,
    undo: [...state.undo, snapshot(state)].slice(-UNDO_LIMIT),
    redo: state.redo.slice(0, -1),
    updatedAt: now,
  };
}

export function restartGame(state: GameState, now = Date.now()): GameState {
  if (state.status === 'abandoned') return state;
  const scores: Record<string, number> = {};
  for (const key of Object.keys(state.scores)) scores[key] = 0;
  return commit(
    state,
    {
      scores,
      turn: 1,
      activeIndex: 0,
      events: [],
      status: 'playing',
      winnerId: null,
    },
    now,
  );
}

export function abandonGame(state: GameState, now = Date.now()): GameState {
  if (state.status === 'abandoned') return state;
  return {
    ...state,
    status: 'abandoned',
    winnerId: null,
    undo: [],
    redo: [],
    updatedAt: now,
  };
}

export function setFlip(state: GameState, flip: boolean, now = Date.now()): GameState {
  if (state.mode !== 'duel') return state;
  return { ...state, flip, updatedAt: now };
}

export function normalize(state: GameState): GameState {
  const scores: Record<string, number> = {};
  for (const [key, value] of Object.entries(state.scores)) {
    scores[key] = Math.max(0, Math.round(Number(value) || 0));
  }
  let status: GameStatus = state.status;
  let winnerId = state.winnerId;
  if (status === 'playing') {
    winnerId = judge({ ...state, scores });
    if (winnerId) status = 'won';
  } else if (status === 'won') {
    const still = judge({ ...state, scores });
    if (!still) {
      status = 'playing';
      winnerId = null;
    } else {
      winnerId = still;
    }
  }
  return {
    ...state,
    scores,
    status,
    winnerId,
    undo: state.undo ?? [],
    redo: state.redo ?? [],
    events: state.events ?? [],
    teams: state.teams ?? [],
  };
}

export function winnerInfo(state: GameState): WinnerInfo | null {
  if (!state.winnerId) return null;
  if (state.teams.length > 0) {
    const index = state.teams.findIndex((team) => team.id === state.winnerId);
    const team = state.teams[index];
    if (!team || index < 0) return null;
    const members = team.playerIds
      .map((id) => playerById(state, id))
      .filter((player): player is Player => Boolean(player));
    return {
      entityId: team.id,
      seatKey: `team:${index}`,
      name: team.name,
      playerNames: members.map((player) => player.name),
      legends: members.map((player) => player.legend).filter((legend) => legend.length > 0),
    };
  }
  const index = state.players.findIndex((player) => player.id === state.winnerId);
  const player = state.players[index];
  if (!player || index < 0) return null;
  return {
    entityId: player.id,
    seatKey: `seat:${index}`,
    name: player.name,
    playerNames: [player.name],
    legends: player.legend ? [player.legend] : [],
  };
}

export function scoreSummary(state: GameState): ScoreSide[] {
  if (state.teams.length > 0) {
    return state.teams.map((team) => ({
      name: team.name,
      score: state.scores[team.id] ?? 0,
      winner: state.winnerId === team.id,
    }));
  }
  return state.players.map((player) => ({
    name: player.name,
    score: state.scores[player.id] ?? 0,
    winner: state.winnerId === player.id,
  }));
}

function member(state: GameState, player: Player): PanelMember {
  const active = activePlayer(state).id === player.id;
  return { id: player.id, name: player.name, legend: player.legend, color: player.color, active };
}

function panelForPlayer(state: GameState, player: Player, flipped: boolean): PanelModel {
  const active = activePlayer(state).id === player.id;
  return {
    playerId: player.id,
    entityId: entityOf(state, player.id),
    title: player.name,
    members: [member(state, player)],
    score: scoreOf(state, player.id),
    color: player.color,
    active,
    flipped,
    scored: scoredThisTurn(state, player.id),
  };
}

function panelForTeam(state: GameState, team: Team): PanelModel {
  const members = team.playerIds
    .map((id) => playerById(state, id))
    .filter((player): player is Player => Boolean(player))
    .map((player) => member(state, player));
  const actor = members.find((entry) => entry.active) ?? members[0];
  return {
    playerId: actor?.id ?? team.playerIds[0] ?? team.id,
    entityId: team.id,
    title: team.name,
    members,
    score: state.scores[team.id] ?? 0,
    color: members[0]?.color ?? 'gold',
    active: members.some((entry) => entry.active),
    flipped: false,
    scored: actor ? scoredThisTurn(state, actor.id) : 0,
  };
}

export function panelsFor(state: GameState): PanelModel[] {
  if (state.mode === 'duel' && state.flip) {
    const near = playerById(state, state.nearPlayerId) ?? state.players[0]!;
    const far = state.players.find((player) => player.id !== near.id) ?? state.players[1]!;
    return [panelForPlayer(state, far, true), panelForPlayer(state, near, false)];
  }
  if (state.teams.length > 0) return state.teams.map((team) => panelForTeam(state, team));
  return state.players.map((player) => panelForPlayer(state, player, false));
}

export function rematchInput(prev: GameState): NewGameInput {
  const nextId = prev.turnOrder[1 % prev.turnOrder.length] ?? prev.turnOrder[0];
  const firstPlayerIndex = Math.max(
    0,
    prev.players.findIndex((player) => player.id === nextId),
  );
  return {
    mode: prev.mode,
    target: prev.target,
    battlefields: prev.battlefields,
    bestOf: prev.bestOf,
    players: prev.players.map((player) => ({
      name: player.name,
      legend: player.legend,
      color: player.color,
    })),
    teamNames: prev.teams.length === 2 ? [prev.teams[0]!.name, prev.teams[1]!.name] : null,
    firstPlayerIndex,
    flip: prev.flip,
    seriesId: prev.seriesId,
  };
}

export function tableNote(state: GameState): string | null {
  if (state.turn > state.turnOrder.length) return null;
  if (state.mode === 'duel') return 'Opening round: the second player channels an extra rune.';
  return 'Opening round: the first player skips a draw. The last player channels an extra rune.';
}

export function isTiedAtTarget(state: GameState): boolean {
  if (state.status !== 'playing') return false;
  const ids = state.teams.length > 0 ? state.teams.map((team) => team.id) : state.players.map((player) => player.id);
  const qualified = ids.filter((id) => (state.scores[id] ?? 0) >= state.target);
  if (qualified.length < 2) return false;
  const top = Math.max(...qualified.map((id) => state.scores[id] ?? 0));
  return qualified.filter((id) => (state.scores[id] ?? 0) === top).length > 1;
}
