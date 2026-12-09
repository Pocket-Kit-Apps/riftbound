import { winnerInfo } from './engine.ts';
import { PRESETS } from './presets.ts';
import type { GameState, ModeId, Series } from './types.ts';

export interface StatRow {
  name: string;
  wins: number;
  played: number;
}

export interface ModeCount {
  mode: ModeId;
  label: string;
  count: number;
}

export interface Stats {
  games: number;
  abandoned: number;
  modes: ModeCount[];
  players: StatRow[];
  legends: StatRow[];
  matches: StatRow[];
}

interface Bucket {
  name: string;
  wins: number;
  played: number;
}

function bump(map: Map<string, Bucket>, name: string, field: 'wins' | 'played'): void {
  const key = name.trim().toLowerCase();
  if (!key) return;
  const current = map.get(key) ?? { name: name.trim(), wins: 0, played: 0 };
  current[field] += 1;
  current.name = name.trim();
  map.set(key, current);
}

function rows(map: Map<string, Bucket>): StatRow[] {
  return [...map.values()].sort((a, b) => b.wins - a.wins || b.played - a.played || a.name.localeCompare(b.name));
}

export function computeStats(games: GameState[], seriesList: Series[]): Stats {
  const players = new Map<string, Bucket>();
  const legends = new Map<string, Bucket>();
  const matches = new Map<string, Bucket>();
  const modeCounts = new Map<ModeId, number>();
  let won = 0;
  let abandoned = 0;
  for (const game of games) {
    if (game.status === 'abandoned') {
      abandoned += 1;
      continue;
    }
    if (game.status !== 'won') continue;
    won += 1;
    modeCounts.set(game.mode, (modeCounts.get(game.mode) ?? 0) + 1);
    const info = winnerInfo(game);
    const winnerKeys = new Set((info?.playerNames ?? []).map((name) => name.trim().toLowerCase()));
    const legendWinners = new Set((info?.legends ?? []).map((name) => name.trim().toLowerCase()));
    for (const player of game.players) {
      bump(players, player.name, 'played');
      if (winnerKeys.has(player.name.trim().toLowerCase())) bump(players, player.name, 'wins');
      if (player.legend.trim()) {
        bump(legends, player.legend, 'played');
        if (legendWinners.has(player.legend.trim().toLowerCase())) bump(legends, player.legend, 'wins');
      }
    }
  }
  for (const series of seriesList) {
    if (series.bestOf !== 3 || series.status !== 'complete') continue;
    const names = series.winnerNames.length > 0 ? series.winnerNames : series.winnerName ? [series.winnerName] : [];
    for (const name of names) bump(matches, name, 'wins');
  }
  const modes = [...modeCounts.entries()]
    .map(([mode, count]) => ({ mode, label: PRESETS[mode].official, count }))
    .sort((a, b) => b.count - a.count);
  return {
    games: won,
    abandoned,
    modes,
    players: rows(players),
    legends: rows(legends),
    matches: rows(matches),
  };
}
